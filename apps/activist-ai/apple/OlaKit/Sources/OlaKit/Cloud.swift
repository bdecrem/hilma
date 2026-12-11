import Foundation

/// The cloud runtime (OLA-150, 2026-11-19). Bart: "one user bart and he's an admin, and he has local
/// sessions on a Mac that the connected phones also see, and cloud sessions that I can see from the
/// website or the apps." The apps' Cloud is the person's own projects on `app.ola.cx`, the same
/// conversations the website shows, reached with this device's account sign-in (a name and a
/// password, `AccountAPI.login`): no machine address, no second password, no Tailscale. The front
/// desk's routes for it are `/api/device/projects` and `/api/device/w/<project>/...`
/// (`../frontdesk/server.mjs`, deviceCloud), with the web's own membership checks.
///
/// A `ServerConfig` with `account: true` is a project's opencode through those routes: its `url` is
/// `<base>/api/device/w/<project>/oc` and its `password` the device's key, sent as a Bearer token.
public struct CloudProject: Equatable, Hashable, Sendable, Identifiable {
  public var slug: String
  public var name: String
  public var team: String
  public var role: String
  /// When the project last changed, as the server orders the list (OLA-593); nil from an older server.
  public var changedAt: Date?
  public var id: String { slug }
  public init(slug: String, name: String, team: String = "", role: String = "owner", changedAt: Date? = nil) {
    self.slug = slug
    self.name = name
    self.team = team
    self.role = role
    self.changedAt = changedAt
  }
}

public enum OlaCloud {
  /// The project the apps' Cloud shows (its slug), remembered on this device.
  public static let projectKey = "ola.cloud.project"
  nonisolated(unsafe) public static var defaults: UserDefaults = .standard

  public static var chosen: String? {
    get { defaults.string(forKey: projectKey) }
    set { defaults.set(newValue, forKey: projectKey) }
  }

  /// The names of the person's projects by address, as the server last listed them: what a project's
  /// one conversation is called (OLA-598) before the list has been asked for again.
  public static var names: [String: String] {
    get { defaults.dictionary(forKey: "ola.cloud.projectNames") as? [String: String] ?? [:] }
    set { defaults.set(newValue, forKey: "ola.cloud.projectNames") }
  }

  /// The person's role in each project by address (owner, member, viewer), as the server last listed
  /// them: a viewer's project shows no request box, as on the website.
  public static var roles: [String: String] {
    get { defaults.dictionary(forKey: "ola.cloud.projectRoles") as? [String: String] ?? [:] }
    set { defaults.set(newValue, forKey: "ola.cloud.projectRoles") }
  }

  /// A project's opencode through the front desk, as this device.
  public static func config(token: String, project: String, base: URL = AccountAPI.configured) -> ServerConfig {
    var s = base.absoluteString
    if s.hasSuffix("/") { s.removeLast() }
    let slug = project.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-"))) ?? project
    return ServerConfig(url: URL(string: "\(s)/api/device/w/\(slug)/oc")!, password: token, account: true)
  }

  /// The project a cloud config is for (nil for any other config).
  public static func project(of c: ServerConfig?) -> String? {
    guard let c, c.account else { return nil }
    let parts = c.url.path.split(separator: "/")
    guard let i = parts.firstIndex(of: "w"), i + 1 < parts.count, i > 0, parts[i - 1] == "device" else { return nil }
    return String(parts[i + 1])
  }

  /// The person's projects, as the website lists them (by name).
  public static func projects(_ s: AccountSession, api: AccountAPI = AccountAPI()) async throws -> [CloudProject] {
    var r = URLRequest(url: api.url("/api/device/projects"))
    r.setValue("Bearer \(s.token)", forHTTPHeaderField: "Authorization")
    r.setValue("application/json", forHTTPHeaderField: "Accept")
    let (d, _) = try await api.send(r, signedIn: true)
    guard let j = JSON.parse(d) else { throw AccountError.badReply }
    let list = parse(j)
    names = Dictionary(list.map { ($0.slug, $0.name) }, uniquingKeysWith: { a, _ in a })
    roles = Dictionary(list.map { ($0.slug, $0.role) }, uniquingKeysWith: { a, _ in a })
    return list
  }

  /// Which of the person's projects have their computer on now (the orange dot, as on the website):
  /// each one's address, and whether Ola is working in it. Empty from a server that cannot say.
  public static func on(_ s: AccountSession, api: AccountAPI = AccountAPI()) async -> [String: Bool] {
    var r = URLRequest(url: api.url("/api/device/projects/on"))
    r.setValue("Bearer \(s.token)", forHTTPHeaderField: "Authorization")
    r.setValue("application/json", forHTTPHeaderField: "Accept")
    guard let (d, _) = try? await api.send(r, signedIn: true), let j = JSON.parse(d) else { return [:] }
    return parseOn(j)
  }

  /// Turns a project's computer off, as the website's "Turn off" does. false when the server said no.
  public static func turnOff(_ s: AccountSession, project: String, api: AccountAPI = AccountAPI()) async -> Bool {
    var r = URLRequest(url: api.url("/api/device/projects/off"))
    r.httpMethod = "POST"
    r.setValue("Bearer \(s.token)", forHTTPHeaderField: "Authorization")
    r.setValue("application/json", forHTTPHeaderField: "Content-Type")
    r.httpBody = JSON.object(["slug": .string(project)]).data
    guard let (d, _) = try? await api.send(r, signedIn: true), let j = JSON.parse(d) else { return false }
    return j["ok"].bool == true
  }

  /// Turns a project's computer on: the yes to the dot by its name (Bart, Dec 9), as the website's
  /// wake. A start can take a while; the app server says "waking" and this asks again each second,
  /// for up to two minutes. Owners and members only: a reader hears the server's own sentence.
  public static func turnOn(_ s: AccountSession, project: String, api: AccountAPI = AccountAPI()) async -> Result<Void, CloudProblem> {
    let fallback = "Ola\u{2019}s computer could not start your project just now. Nothing was changed. Try again in a minute."
    for _ in 0..<120 {
      var r = URLRequest(url: api.url("/api/device/projects/wake"))
      r.httpMethod = "POST"
      r.timeoutInterval = 60
      r.setValue("Bearer \(s.token)", forHTTPHeaderField: "Authorization")
      r.setValue("application/json", forHTTPHeaderField: "Content-Type")
      r.httpBody = JSON.object(["slug": .string(project)]).data
      let watch = NoCredentials()
      guard let (d, res) = try? await api.session.data(for: r, delegate: watch), let h = res as? HTTPURLResponse else {
        return .failure(CloudProblem(watch.refusal != nil ? signedOutWords : "Ola didn\u{2019}t answer. Try again in a moment."))
      }
      switch wakeAnswer(d, status: h.statusCode, fallback: fallback) {
      case .on: return .success(())
      case .waking: try? await Task.sleep(nanoseconds: 1_000_000_000)
      case .refused(let words): return .failure(CloudProblem(words))
      }
    }
    return .failure(CloudProblem(fallback))
  }

  enum WakeAnswer: Equatable { case on, waking, refused(String) }
  /// One answer of the wake: on, still waking (ask again), or no in the server's words.
  static func wakeAnswer(_ d: Data, status: Int, fallback: String) -> WakeAnswer {
    if (200..<300).contains(status) { return .on }
    if status == 503, JSON.parse(d)?["error"].string == "waking" { return .waking }
    return .refused(problem(d, status: status, fallback: fallback))
  }

  /// "+": a new project, made at once with no name; its first request names it (the website's rule,
  /// Dec 7). Admins only: the server says no to anyone else.
  public static func newProject(_ s: AccountSession, api: AccountAPI = AccountAPI()) async -> Result<CloudProject, CloudProblem> {
    switch await change(s, "/api/device/projects", [:], fallback: "The project could not be made. Nothing was added.", api: api) {
    case .success(let j):
      guard !j["slug"].str.isEmpty else { return .failure(CloudProblem("The project could not be made. Nothing was added.")) }
      return .success(CloudProject(slug: j["slug"].str, name: j["name"].string ?? j["slug"].str, role: "owner", changedAt: Date()))
    case .failure(let p): return .failure(p)
    }
  }

  /// Rename: the project's new name, as the server kept it. Its owner only.
  public static func rename(_ s: AccountSession, project: String, to name: String, api: AccountAPI = AccountAPI()) async -> Result<String, CloudProblem> {
    let r = await change(s, "/api/device/projects/rename", ["slug": .string(project), "name": .string(name)], fallback: "The name could not be changed. Try again in a moment.", api: api)
    return r.map { $0["name"].string ?? name }
  }

  /// Delete: the project, its files, its conversation and any pages it published, for everyone. Its owner only.
  public static func delete(_ s: AccountSession, project: String, api: AccountAPI = AccountAPI()) async -> Result<Void, CloudProblem> {
    await change(s, "/api/device/projects/delete", ["slug": .string(project)], fallback: "The project could not be deleted. It is still here.", api: api).map { _ in () }
  }

  /// One POST of the projects' column; on a refusal, the server's own sentence (as the website shows it).
  static func change(_ s: AccountSession, _ path: String, _ body: [String: JSON], fallback: String, api: AccountAPI) async -> Result<JSON, CloudProblem> {
    var r = URLRequest(url: api.url(path))
    r.httpMethod = "POST"
    r.setValue("Bearer \(s.token)", forHTTPHeaderField: "Authorization")
    r.setValue("application/json", forHTTPHeaderField: "Content-Type")
    r.httpBody = JSON.object(body).data
    let watch = NoCredentials()
    guard let (d, res) = try? await api.session.data(for: r, delegate: watch), let h = res as? HTTPURLResponse else {
      return .failure(CloudProblem(watch.refusal != nil ? signedOutWords : "Ola didn\u{2019}t answer. Try again in a moment."))
    }
    if (200..<300).contains(h.statusCode), let j = JSON.parse(d) { return .success(j) }
    return .failure(CloudProblem(problem(d, status: h.statusCode, fallback: fallback)))
  }

  static let signedOutWords = "You are signed out. Sign in again."

  /// What to show for a refusal: the server's sentence, else the fallback (a 401 is a sign-out).
  static func problem(_ d: Data, status: Int, fallback: String) -> String {
    if status == 401 { return signedOutWords }
    let m = JSON.parse(d)?["message"].string ?? ""
    return m.isEmpty ? fallback : m
  }

  static func parseOn(_ j: JSON) -> [String: Bool] {
    Dictionary(j["on"].array.compactMap { p in p["slug"].str.isEmpty ? nil : (p["slug"].str, p["working"].bool ?? false) }, uniquingKeysWith: { a, _ in a })
  }

  static func parse(_ j: JSON) -> [CloudProject] {
    j["projects"].array.compactMap { p in
      let slug = p["slug"].str
      guard !slug.isEmpty else { return nil }
      let f = ISO8601DateFormatter()
      f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
      return CloudProject(slug: slug, name: p["name"].string ?? slug, team: p["team"].str, role: p["role"].string ?? "member", changedAt: p["changedAt"].string.flatMap(f.date(from:)))
    }
  }

  /// The project to show: the remembered one while it is still the person's, else the first.
  public static func pick(_ list: [CloudProject], remembered: String? = OlaCloud.chosen) -> CloudProject? {
    list.first { $0.slug == remembered } ?? list.first
  }

  /// The cloud config for a signed-in account, without the network: the remembered project, if any.
  /// Reads the Keychain (once per launch).
  public static func saved(base: URL = AccountAPI.configured) -> ServerConfig? {
    guard let project = chosen, let s = AccountKeeper.session else { return nil }
    return config(token: s.token, project: project, base: base)
  }

  /// Asks the server for the person's projects, picks one (and remembers it), and gives its config:
  /// nil when the person has no project yet.
  public static func resolve(_ s: AccountSession, api: AccountAPI = AccountAPI()) async throws -> (config: ServerConfig?, projects: [CloudProject]) {
    let list = try await projects(s, api: api)
    guard let p = pick(list) else {
      chosen = nil
      return (nil, list)
    }
    chosen = p.slug
    return (config(token: s.token, project: p.slug, base: api.base), list)
  }

  /// What the Cloud says when the account has no project on Ola yet.
  public static let noProject = "Your account has no project on Ola yet. Make one on app.ola.cx, or ask Ola\u{2019}s team."
}

/// A change to a project the server said no to, in its own words.
public struct CloudProblem: Error, Equatable, Sendable {
  public var text: String
  public init(_ text: String) { self.text = text }
}

/// "Lots of permissions" in the cloud is the conversation's autonomy, as on the website (the front
/// desk turns it into opencode's rules and answers web steps itself under it, `web/server/proxy.mjs`
/// permissionsFor): `go` under Lots, `ask` under Ask before each step. The apps send their runtime's
/// switch with a new conversation, and again before a request when it has changed.
public enum CloudAutonomy {
  public static func word(_ lots: Bool) -> String { lots ? "go" : "ask" }
}
