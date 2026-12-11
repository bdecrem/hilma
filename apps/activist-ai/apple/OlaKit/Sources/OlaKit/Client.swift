import Foundation

/// Where Bart's opencode is and the password for it (Basic auth, user `opencode`).
public struct ServerConfig: Equatable, Sendable {
  public var url: URL
  public var password: String
  /// The phone, paired with the Mac app: `password` is the pairing secret, sent as a Bearer token
  /// to the Mac app's relay, which adds the real credentials.
  public var viaMac: Bool
  public var macName: String?
  /// The cloud (OLA-150): one of the person's projects through the front desk's device routes
  /// (`OlaCloud`, `<base>/api/device/w/<project>/oc`); `password` is this device's Ola account key,
  /// sent as a Bearer token. The same conversations the website shows.
  public var account: Bool
  /// The folder an engine on this Mac works in (LocalServer), so a folder with no sessions yet is
  /// named rightly (OLA-341); nil for the machine, the phone and the cloud.
  public var folder: String?
  public init(url: URL, password: String, viaMac: Bool = false, macName: String? = nil, account: Bool = false) {
    self.url = url
    self.password = password
    self.viaMac = viaMac
    self.macName = macName
    self.account = account
  }
  /// The mini's Tailscale name. Its address, http://100.95.51.98:4310, answers too, but App
  /// Transport Security cannot be told to allow plain HTTP to an IP address: in the simulator the
  /// IP was refused and the name worked. On the Studio, change it in the connect sheet.
  /// The cloud project this config reaches (`<base>/api/device/w/<project>/oc`), nil elsewhere. Its
  /// pages are published at sites.ola.cx/<project>/ (frontdesk/chatpublish.mjs uses the slug).
  public var cloudProject: String? {
    guard account else { return nil }
    let p = url.pathComponents
    guard let i = p.firstIndex(of: "w"), i > 0, p[i - 1] == "device", i + 1 < p.count else { return nil }
    let s = p[i + 1].removingPercentEncoding ?? p[i + 1]
    return s.isEmpty ? nil : s
  }
  public static let defaultAddress = "http://admins-mac-mini.tailde799a.ts.net:4310"
}

public enum OlaError: Error, Equatable, LocalizedError {
  /// The password was refused.
  case unauthorized
  /// Nothing answered: the machine is off, asleep, or not on Tailscale.
  case unreachable(String)
  /// The server answered with an error.
  case server(Int, String)
  case badReply(String)

  public var errorDescription: String? {
    switch self {
    case .unauthorized: return "The machine refused the password."
    case .unreachable: return "The machine did not answer. Is it on, and is this device on Tailscale?"
    case .server(let code, let message): return message.isEmpty ? "The machine answered with an error (\(code))." : message
    case .badReply: return "The machine sent something this app did not understand."
    }
  }

  /// The raw detail behind "Show details".
  public var detail: String {
    switch self {
    case .unauthorized: return "401"
    case .unreachable(let s): return s
    case .server(let code, let m): return "\(code) \(m)"
    case .badReply(let s): return s
    }
  }
}

public struct SessionInfo: Identifiable, Equatable, Sendable, Hashable {
  public var id: String
  public var title: String
  public var created: Date
  public var updated: Date
  public var directory: String?
  /// The session this one was started from (a helper Ola ran inside a request), nil for a
  /// conversation of its own. A cloud project's one conversation is a root session (OLA-598).
  public var parentID: String?

  public init(id: String, title: String, created: Date, updated: Date, directory: String? = nil, parentID: String? = nil) {
    self.id = id
    self.title = title
    self.created = created
    self.updated = updated
    self.directory = directory
    self.parentID = parentID
  }

  init(_ j: JSON) {
    id = j["id"].str
    let t = j["title"].str
    title = t.isEmpty ? "New session" : t
    created = j["time"]["created"].date ?? .now
    updated = j["time"]["updated"].date ?? created
    directory = j["location"]["directory"].string
    parentID = j["parentID"].string.flatMap { $0.isEmpty ? nil : $0 }
  }
}

public struct FileEntry: Identifiable, Equatable, Sendable, Hashable {
  public var path: String
  public var isDirectory: Bool
  public var id: String { path }
  public var name: String {
    let trimmed = path.hasSuffix("/") ? String(path.dropLast()) : path
    return trimmed.split(separator: "/").last.map(String.init) ?? trimmed
  }
  public init(path: String, isDirectory: Bool) {
    self.path = path
    self.isDirectory = isDirectory
  }
}

public struct ModelInfo: Identifiable, Equatable, Sendable, Hashable {
  public var providerID: String
  public var modelID: String
  public var name: String
  public var id: String { "\(providerID)/\(modelID)" }
  public init(providerID: String, modelID: String, name: String) {
    self.providerID = providerID
    self.modelID = modelID
    self.name = name
  }
}

/// opencode 2.3.0's V2 HTTP API, the routes the apps use. Every call is async and throws OlaError.
public final class OpenCodeClient: @unchecked Sendable {
  public let config: ServerConfig
  let http: URLSession
  private let streamSession: URLSession

  public init(_ config: ServerConfig) {
    self.config = config
    let c = URLSessionConfiguration.ephemeral
    c.timeoutIntervalForRequest = 20
    c.waitsForConnectivity = false
    c.httpCookieStorage = nil
    http = URLSession(configuration: c)
    let s = URLSessionConfiguration.ephemeral
    // opencode sends a heartbeat on the event stream; this much silence means the line is gone.
    s.timeoutIntervalForRequest = 75
    s.timeoutIntervalForResource = 60 * 60 * 24 * 7
    streamSession = URLSession(configuration: s)
  }

  var authorization: String {
    config.viaMac || config.account ? "Bearer \(config.password)" : "Basic " + Data("opencode:\(config.password)".utf8).base64EncodedString()
  }

  /// The bytes of a GET (the Mac relay's own routes).
  public func raw(_ path: String) async throws -> Data { try await send("GET", path).0 }

  /// A POST to the Mac app's own routes (push token, what the phone is looking at).
  public func post(_ path: String, _ body: JSON) async throws { try await send("POST", path, body: body) }

  /// Any GET, for checks.
  public func get(_ path: String) async throws -> JSON { try await json("GET", path) }

  /// What the Mac app says about itself (only through its relay).
  public func hello() async throws -> JSON { try await json("GET", "/ola/hello") }

  /// A path starting `/project/` is the cloud project's own (beside its `/oc`: its files).
  func url(_ path: String, _ query: [URLQueryItem] = []) -> URL {
    var c = URLComponents(url: config.url, resolvingAgainstBaseURL: false)!
    var base = c.percentEncodedPath.hasSuffix("/") ? String(c.percentEncodedPath.dropLast()) : c.percentEncodedPath
    var path = path
    if config.account, path.hasPrefix("/project/"), base.hasSuffix("/oc") {
      base.removeLast(3)
      path.removeFirst("/project".count)
    }
    c.percentEncodedPath = base + path
    if !query.isEmpty {
      c.queryItems = query
      // A "+" left as it is reads as a space on the server (URLSearchParams): a file called
      // "a+b.csv" would arrive as "a b.csv".
      c.percentEncodedQuery = c.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
    }
    return c.url!
  }

  /// `look`: a read made only to show a cloud project says so (the website's x-ola-look). With the
  /// project's computer off the app server answers it from what it kept at the last stop, and the
  /// computer stays off (Bart, Dec 8: "all 3 apps should not turn on a VM just by looking at it").
  /// A request, an answer, or a file the person opens goes without the mark and turns it on.
  func request(_ method: String, _ path: String, query: [URLQueryItem] = [], body: JSON? = nil, timeout: TimeInterval? = nil, look: Bool = true) -> URLRequest {
    var r = URLRequest(url: url(path, query))
    r.httpMethod = method
    if config.account, method == "GET", look { r.setValue("1", forHTTPHeaderField: "x-ola-look") }
    r.setValue(authorization, forHTTPHeaderField: "Authorization")
    r.setValue("application/json", forHTTPHeaderField: "Accept")
    if let timeout { r.timeoutInterval = timeout }
    if let body {
      r.httpBody = body.data
      r.setValue("application/json", forHTTPHeaderField: "Content-Type")
    }
    return r
  }

  @discardableResult
  func send(_ method: String, _ path: String, query: [URLQueryItem] = [], body: JSON? = nil, look: Bool = true) async throws -> (Data, HTTPURLResponse) {
    let data: Data
    let response: URLResponse
    do {
      (data, response) = try await http.data(for: request(method, path, query: query, body: body, look: look))
    } catch {
      throw OlaError.unreachable(error.localizedDescription)
    }
    return try Self.checked(data, response)
  }

  /// A reply as `send` reads it: a 401 is `unauthorized`, any other refusal the server's own sentence.
  static func checked(_ data: Data, _ response: URLResponse) throws -> (Data, HTTPURLResponse) {
    guard let res = response as? HTTPURLResponse else { throw OlaError.badReply("no HTTP response") }
    if res.statusCode == 401 { throw OlaError.unauthorized }
    if !(200..<300).contains(res.statusCode) {
      let j = JSON.parse(data)
      let message = j?["message"].string ?? j?["error"]["message"].string ?? j?["data"]["message"].string ?? ""
      throw OlaError.server(res.statusCode, message)
    }
    return (data, res)
  }

  func json(_ method: String, _ path: String, query: [URLQueryItem] = [], body: JSON? = nil, look: Bool = true) async throws -> JSON {
    let (data, _) = try await send(method, path, query: query, body: body, look: look)
    if data.isEmpty { return .null }
    guard let j = JSON.parse(data) else { throw OlaError.badReply(String(decoding: data.prefix(200), as: UTF8.self)) }
    return j
  }

  // MARK: server

  /// `GET /api/info`: the version, and proof the password works.
  public func info() async throws -> JSON { try await json("GET", "/api/info") }

  // MARK: sessions

  /// The sessions, the one used last first. `pages`: how many pages of `limit` to follow
  /// (`cursor.next`); a cloud project's one conversation reaches back through all of them (OLA-598).
  public func sessions(limit: Int = 100, pages: Int = 1, look: Bool = true) async throws -> [SessionInfo] {
    var out: [SessionInfo] = []
    var cursor: String?
    for _ in 0..<max(1, pages) {
      var q = [URLQueryItem(name: "limit", value: String(limit))]
      if let cursor { q.append(URLQueryItem(name: "cursor", value: cursor)) }
      let j = try await json("GET", "/api/session", query: q, look: look)
      out += j["data"].array.map(SessionInfo.init)
      guard j["data"].array.count == limit, let next = j["cursor"]["next"].string else { break }
      cursor = next
    }
    var seen = Set<String>()
    return out.filter { seen.insert($0.id).inserted }.sorted { $0.updated > $1.updated }
  }

  public func session(_ id: String) async throws -> SessionInfo {
    SessionInfo(try await json("GET", "/api/session/\(id)")["data"])
  }

  /// `autonomy` is the cloud's "Lots of permissions" for the new conversation (CloudAutonomy), as
  /// the website sends it; the front desk turns it into the rules. Sent only to the cloud.
  public func createSession(title: String? = nil, autonomy: String? = nil) async throws -> SessionInfo {
    var body: [String: JSON] = [:]
    if let title { body["title"] = .string(title) }
    if let autonomy, config.account { body["metadata"] = ["autonomy": .string(autonomy)] }
    return SessionInfo(try await json("POST", "/api/session", body: .object(body))["data"])
  }

  /// The cloud: a conversation's "Lots of permissions" changed (`go` or `ask`), as the website does.
  public func setAutonomy(_ id: String, _ autonomy: String) async throws {
    try await send("PATCH", "/api/session/\(id)", body: ["metadata": ["autonomy": .string(autonomy)]])
  }

  public func rename(_ id: String, to title: String) async throws {
    try await send("PATCH", "/api/session/\(id)", body: ["title": .string(title)])
  }

  public func deleteSession(_ id: String) async throws {
    try await send("DELETE", "/api/session/\(id)")
  }

  /// The ids of sessions running right now.
  public func active() async throws -> Set<String> {
    Set(try await json("GET", "/api/session/active")["data"].object.keys)
  }

  public func prompt(_ id: String, text: String) async throws {
    try await send("POST", "/api/session/\(id)/prompt", body: ["text": .string(text)])
  }

  public func interrupt(_ id: String) async throws {
    try await send("POST", "/api/session/\(id)/interrupt", body: [:])
  }

  /// The stored history, newest first (opencode's order).
  public func messages(_ id: String, pages: Int = 5) async throws -> [JSON] {
    // opencode serves at most 200 a page; older pages follow cursor.next.
    var out: [JSON] = []
    var cursor: String?
    for _ in 0..<pages {
      var q = [URLQueryItem(name: "limit", value: "200")]
      if let cursor { q.append(URLQueryItem(name: "cursor", value: cursor)) }
      let j = try await json("GET", "/api/session/\(id)/message", query: q)
      out += j["data"].array
      guard j["data"].array.count == 200, let next = j["cursor"]["next"].string else { break }
      cursor = next
    }
    return out
  }

  /// One page of the stored history, newest first, and the cursor to the page before it (nil at
  /// the session's first message). A cloud project's conversation loads its past this way, as the
  /// person scrolls up (OLA-598).
  public func messagePage(_ id: String, cursor: String? = nil, limit: Int = 200) async throws -> (messages: [JSON], older: String?) {
    var q = [URLQueryItem(name: "limit", value: String(limit))]
    if let cursor { q.append(URLQueryItem(name: "cursor", value: cursor)) }
    let j = try await json("GET", "/api/session/\(id)/message", query: q)
    let page = j["data"].array
    return (page, page.count < limit ? nil : j["cursor"]["next"].string)
  }

  public func pendingPermissions(_ id: String) async throws -> [JSON] {
    let j = try await json("GET", "/api/session/\(id)/permission")
    return j["data"].isNull ? j.array : j["data"].array
  }

  /// Ola's questions waiting in a session (opencode's `question` tool raises a form; OLA-301).
  public func pendingForms(_ id: String) async throws -> [JSON] {
    let j = try await json("GET", "/api/session/\(id)/form")
    return j["data"].isNull ? j.array : j["data"].array
  }

  /// The person's answer to one of Ola's questions: one value per field.
  public func answerForm(session: String, form: String, answer: [String: JSON]) async throws {
    try await send("POST", "/api/session/\(session)/form/\(form)/reply", body: ["answer": .object(answer)])
  }

  public enum Decision: String, Sendable { case once, always, reject }

  /// `fingerprint`: a publish yes in a cloud project, for exactly the list the card showed (the
  /// front desk's look, `sitePreview`); the front desk then publishes that list (OLA-325).
  public func reply(session: String, request: String, decision: Decision, fingerprint: String? = nil) async throws {
    var body: [String: JSON] = ["decision": .string(decision.rawValue)]
    if let fingerprint { body["fingerprint"] = .string(fingerprint) }
    try await send("POST", "/api/session/\(session)/permission/\(request)/reply", body: .object(body))
  }

  /// The cloud: the front desk's look at the files a publish yes would put online (the website's
  /// `GET /api/site/preview`): the list, sizes, what is left out, warnings, the list's fingerprint.
  /// `sel`: the publish card's `{page}` or `{folder}`.
  public func sitePreview(_ sel: JSON) async throws -> JSON {
    guard config.account else { throw OlaError.badReply("only in a cloud project") }
    let q = sel["page"].string.map { [URLQueryItem(name: "page", value: $0)] } ?? sel["folder"].string.map { [URLQueryItem(name: "folder", value: $0)] } ?? []
    return try await json("GET", "/project/api/site/preview", query: q)
  }

  /// The cloud: a big build's summary with its plan, for its yes card (OLA-575; the front desk's
  /// `GET /api/device/w/<project>/api/build-plan?id=`, the website's own route).
  public func buildPlan(_ id: String) async throws -> BuildPlanCard? {
    guard config.account else { return nil }
    let j = try await json("GET", "/project/api/build-plan", query: [URLQueryItem(name: "id", value: id)])
    return BuildPlanCard(build: j["build"])
  }

  /// The cloud: a page's own address, already let in (OLA-579; the front desk's
  /// `GET /api/device/w/<project>/api/open-link`, OLA-576): a one-time link to
  /// `https://<project>.ola-app.cx/_ola/enter?t=…`, good for 60 seconds, that sets the app's access
  /// cookie in the browser it is opened in. nil when the front desk has no apps domain (404): the
  /// caller then opens the page as before.
  public func openLink(_ path: String) async throws -> URL? {
    guard config.account else { return nil }
    do {
      let j = try await json("GET", "/project/api/open-link", query: [URLQueryItem(name: "path", value: path)])
      guard let s = j["url"].string, let u = URL(string: s), u.scheme == "https" || u.scheme == "http" else { throw OlaError.badReply("no link") }
      return u
    } catch OlaError.server(404, _) {
      return nil
    }
  }

  /// AI in a page Ola built, opened in the apps' own page view (Dec 9): the page's POST to `ola/ai/`,
  /// its body as it is, passed on as this device (`POST /api/device/w/<project>/api/page-ai`, the app
  /// server's pageai.mjs, the preview's caps). The answer comes back as it is, any status, so the page
  /// shows its own words for a limit or busy. A cloud project only; nil elsewhere.
  /// `search`: the page's POST to `ola/search/` instead (`/api/page-search`, pagesearch.mjs).
  public func pageAI(_ body: Data, search: Bool = false) async -> PageAIReply? {
    guard config.account else { return nil }
    do {
      let (data, response) = try await http.data(for: pageAIRequest(body, search: search))
      guard let res = response as? HTTPURLResponse else { return search ? .searchFailed : .failed }
      return PageAIReply(status: res.statusCode, body: data, retryAfter: res.value(forHTTPHeaderField: "Retry-After"))
    } catch {
      return search ? .searchFailed : .failed
    }
  }

  func pageAIRequest(_ body: Data, search: Bool = false) -> URLRequest {
    var r = URLRequest(url: url(search ? "/project/api/page-search" : "/project/api/page-ai"))
    r.httpMethod = "POST"
    r.setValue(authorization, forHTTPHeaderField: "Authorization")
    r.setValue("application/json", forHTTPHeaderField: "Accept")
    r.setValue("text/plain", forHTTPHeaderField: "Content-Type")
    r.httpBody = body
    // The app server waits up to 2 minutes for the model, after the page line's queue.
    r.timeoutInterval = 150
    return r
  }

  // MARK: models

  /// Models the server offers through Ola's gateway (the config allows no other provider).
  public func models() async throws -> [ModelInfo] {
    // The cloud's model is the project's (the website offers no choice either).
    if config.account { return [] }
    return try await json("GET", "/api/model")["data"].array.map {
      ModelInfo(providerID: $0["providerID"].str, modelID: $0["id"].str, name: $0["name"].string ?? $0["id"].str)
    }
  }

  /// The ids of the plugins the engine has loaded and is running (`GET /api/plugin`).
  public func activePlugins() async throws -> [String] {
    if config.account { return [] }
    return try await json("GET", "/api/plugin")["data"].array.filter { $0["state"]["status"].string == "active" }.map { $0["id"].str }
  }

  public func defaultModel() async throws -> ModelInfo? {
    if config.account { return nil }
    let d = try await json("GET", "/api/model/default")["data"]
    return d.isNull ? nil : ModelInfo(providerID: d["providerID"].str, modelID: d["id"].str, name: d["name"].string ?? d["id"].str)
  }

  public func switchModel(_ id: String, to model: ModelInfo) async throws {
    try await send("POST", "/api/session/\(id)/model", body: ["model": ["providerID": .string(model.providerID), "id": .string(model.modelID)]])
  }

  // MARK: the cloud project's fallbacks (OLA-337)

  /// `GET /api/fallback` of a cloud project: its hosted open model, the picked choices, its owner.
  public func fallbackInfo() async throws -> JSON {
    guard config.account else { throw OlaError.badReply("only in a cloud project") }
    return try await json("GET", "/project/api/fallback")
  }

  /// One request handed to the hosted open model or a picked choice in a cloud project: the front
  /// desk switches the conversation to it, sends the request, and switches it back when it ends.
  public func hostedRun(session: String, request: String, model: String, once: Bool) async throws {
    guard config.account else { throw OlaError.badReply("only in a cloud project") }
    let body: JSON = ["request": .string(request), "conversation": .string(session), "model": .string(model), "once": .bool(once)]
    _ = try await json("POST", "/project/api/hosted/run", body: body)
  }

  // MARK: files of the project

  public func files(in path: String? = nil) async throws -> [FileEntry] {
    // The cloud: the website's list of the project's files, one folder of it.
    if config.account { return Self.folder(try await json("GET", "/project/api/files")["files"].array.map { $0["path"].str }, path ?? "") }
    let q = path.map { [URLQueryItem(name: "path", value: $0)] } ?? []
    return try await json("GET", "/api/fs/list", query: q)["data"].array.map {
      FileEntry(path: $0["path"].str, isDirectory: $0["type"].str == "directory")
    }
    .sorted { ($0.isDirectory ? 0 : 1, $0.name.lowercased()) < ($1.isDirectory ? 0 : 1, $1.name.lowercased()) }
  }

  /// The cloud only: when each file Ola made last changed, from the same list of the project's files
  /// (the person's uploads left out). Which pictures a turn made, for the ones shown inline (OLA-569).
  public func madeFileTimes() async throws -> [String: Date] {
    guard config.account else { return [:] }
    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    var out: [String: Date] = [:]
    for f in try await json("GET", "/project/api/files")["files"].array where f["origin"].str != "uploaded" {
      if let d = iso.date(from: f["modified"].str) { out[f["path"].str] = d }
    }
    return out
  }

  /// A file's bytes, relative to the project folder.
  /// `look`: a picture shown in the conversation, not a file the person opened; with the cloud
  /// project's computer off it is not read, and the computer stays off.
  public func read(_ path: String, look: Bool = false) async throws -> Data {
    let encoded = path.split(separator: "/").map { $0.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? String($0) }.joined(separator: "/")
    // The cloud: the website's own download of one of the project's files.
    if config.account { return try await send("GET", "/project/api/files/\(encoded)", look: look).0 }
    return try await send("GET", "/api/fs/read/\(encoded)").0
  }

  /// One folder's entries from the website's flat list of the project's files: the files in it and
  /// the folders under it, as opencode's own list gives them.
  static func folder(_ paths: [String], _ dir: String) -> [FileEntry] {
    let prefix = dir.isEmpty ? "" : (dir.hasSuffix("/") ? dir : dir + "/")
    var out: [String: FileEntry] = [:]
    for p in paths where p.hasPrefix(prefix) && p.count > prefix.count {
      let rest = p.dropFirst(prefix.count)
      if let slash = rest.firstIndex(of: "/") {
        let d = prefix + rest[..<slash]
        out[d] = FileEntry(path: d, isDirectory: true)
      } else {
        out[p] = FileEntry(path: p, isDirectory: false)
      }
    }
    return out.values.sorted { ($0.isDirectory ? 0 : 1, $0.name.lowercased()) < ($1.isDirectory ? 0 : 1, $1.name.lowercased()) }
  }

  // MARK: the event stream

  /// opencode's events as they happen (`GET /api/event`, server-sent events). Ends or throws when
  /// the connection goes; the caller reconnects. `onHeartbeat` sees every line, events or not.
  public func events(onHeartbeat: @escaping @Sendable () -> Void = {}) -> AsyncThrowingStream<JSON, Error> {
    let req = request("GET", "/api/event", timeout: config.viaMac || config.account ? 45 : 75)
    let session = streamSession
    return AsyncThrowingStream { continuation in
      let task = Task {
        do {
          let (bytes, response) = try await session.bytes(for: req)
          if let res = response as? HTTPURLResponse {
            if res.statusCode == 401 { throw OlaError.unauthorized }
            if res.statusCode != 200 { throw OlaError.server(res.statusCode, "event stream") }
          }
          for try await line in bytes.lines {
            onHeartbeat()
            guard line.hasPrefix("data:") else { continue }
            let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
            if let ev = JSON.parse(payload) { continuation.yield(ev) }
          }
          continuation.finish()
        } catch let e as OlaError {
          continuation.finish(throwing: e)
        } catch {
          continuation.finish(throwing: OlaError.unreachable(error.localizedDescription))
        }
      }
      continuation.onTermination = { _ in task.cancel() }
    }
  }
}
