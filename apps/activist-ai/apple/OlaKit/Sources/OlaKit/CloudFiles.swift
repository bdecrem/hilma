import Foundation

/// Adding and deleting a cloud project's files, and "This was wrong", in the apps (Bart, Dec 8: the
/// apps should do what the website does). The website's own routes through the device pass
/// (`../frontdesk/server.mjs` deviceCloud), so the limits, the refusals and their sentences are the
/// app server's; the words here are the website's (web/src/components/FilesView.tsx, Drawer.tsx).
/// Every one of these is the person acting, so none carries the look mark: each turns the
/// project's computer on, as on the website. Only reading the marks is a look.
public enum CloudFiles {
  /// Files above this size go in pieces (resumable, with progress); so do zips and databases, which
  /// the app server unpacks or adds to Data (web/src/lib/api.ts PIECE_THRESHOLD, goesInPieces).
  public static let pieceThreshold = 8 * 1024 * 1024
  public static func goesInPieces(name: String, size: Int) -> Bool {
    size > pieceThreshold || ["zip", "db", "sqlite", "sqlite3"].contains((name as NSString).pathExtension.lowercased())
  }

  /// "one file", "three tables", "12 files": the website's count (web/src/lib/format.ts).
  public static func count(_ n: Int, _ one: String, _ many: String? = nil) -> String {
    let words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
    return "\(n < 10 ? words[n] : n.formatted()) \(n == 1 ? one : many ?? one + "s")"
  }

  /// "180 KB", "4.2 MB": the website's sizes (web/src/lib/format.ts bytes).
  public static func bytes(_ n: Int) -> String {
    if n < 1000 { return "\(n) bytes" }
    if n < 1_000_000 { return "\(Int((Double(n) / 1000).rounded())) KB" }
    if n < 1_000_000_000 { return String(format: "%.1f MB", Double(n) / 1_000_000) }
    return String(format: "%.1f GB", Double(n) / 1_000_000_000)
  }

  /// What the app server did with a file after it arrived: unpacked a zip, added a database to Data,
  /// or why it did not (FilesView.tsx noteOf). nil for a plain file.
  public static func note(_ r: JSON) -> String? {
    if let refused = r["refused"].string { return refused }
    let path = r["path"].str
    let u = r["unpacked"]
    if !u.isNull {
      var s = "\(path) was unpacked into the folder \(u["folder"].str): \(count(u["files"].int ?? 0, "file"))"
      if let n = u["renamed"].int, n > 0 { s += ", \(count(n, "name")) made plain" }
      if let n = u["skipped"].int, n > 0 { s += ", \(n) hidden \(n == 1 ? "file" : "files") left out" }
      return s + ". Ola reads the documents in it now; scanned pages take longer."
    }
    let a = r["attached"]
    if !a.isNull { return "\(path) is now in Data as \(count(a["tables"].int ?? 0, "table")) named \(a["alias"].str).\u{2026}, read-only. It was checked and is whole." }
    return nil
  }

  /// After a choice of files: which of them arrived.
  public static func sent(_ names: [String]) -> String? {
    names.isEmpty ? nil : "\(names.joined(separator: ", ")) \(names.count == 1 ? "is" : "are") now on Ola\u{2019}s computer."
  }
  public static func sending(_ name: String) -> String { "Sending \(name) to Ola\u{2019}s computer\u{2026}" }
  public static func notSent(_ name: String, _ why: String) -> String { "\(name) was not sent. \(why)" }
  public static func replaceQuestion(_ name: String) -> String { "There is already a file called \(name) on Ola\u{2019}s computer. Replace it with this one?" }

  /// Delete, with its confirmation, as the website asks.
  public static func deleteTitle(_ path: String) -> String { "Delete \(path)?" }
  public static let deleteNotice = "It is removed from Ola\u{2019}s computer, and Ola can no longer read it. This cannot be undone. Your own copy, if you have one, is not touched."
  public static func deleteButton(_ path: String) -> String { "Delete \(path)" }
  public static let keep = "Keep it"
  public static func deleted(_ path: String) -> String { "\(path) is deleted from Ola\u{2019}s computer." }

  /// The website's line when the app server does not answer at all (web/src/lib/api.ts UNREACHABLE).
  public static let unreachable = "Ola\u{2019}s computer did not answer. Check your connection; nothing was changed."

  /// What to show for a failed change: the app server's own sentence, else the website's words.
  public static func words(_ error: Error) -> String {
    switch error {
    case let e as FileExists: return e.message
    case OlaError.unauthorized: return OlaCloud.signedOutWords
    case OlaError.unreachable: return unreachable
    case OlaError.server(let code, let m): return m.isEmpty ? (code == 404 ? "That is no longer there." : "Ola\u{2019}s computer could not do that.") : m
    default: return "Ola\u{2019}s computer could not do that."
    }
  }
}

/// The app server already has a file of that name (409 `exists`): the person is asked whether to replace it.
public struct FileExists: Error, Equatable {
  public var message: String
}

/// "This was wrong" under an answer of Ola's (OLA-235, the website's WrongMark), word for word.
public enum WrongWords {
  public static let ask = "This was wrong"
  public static let title = "Keep this as a test for Ola?"
  public static let body = "Ola\u{2019}s team will read your request and this answer, here on Ola\u{2019}s computer, to make a test that Ola has to pass after every update. Nothing else from this project is kept, and you can undo it."
  public static let why = "What was wrong? (optional)"
  public static let yes = "Yes, keep it as a test"
  public static let notNow = "Not now"
  public static let kept = "Kept as a test. Ola\u{2019}s team will add it to the requests Ola is checked against after every update."
  public static let undo = "Undo"
  public static let failed = "That did not reach Ola\u{2019}s computer. Try again."

  /// A turn the mark can be put on, as the website decides it: an opencode turn (not Claude's, not
  /// one only this device knows), finished, with an id the app server takes.
  public static func offered(_ t: Turn) -> Bool {
    guard t.engine != .claude, !t.isRunning, t.status != .sending, !t.id.hasPrefix("local-"), !t.id.hasPrefix("claude-") else { return false }
    return (1...80).contains(t.id.count) && t.id.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "_" || $0 == "-") }
  }
}

extension OpenCodeClient {
  /// One file in one request (the website's `upload`), for a file under the piece threshold.
  func uploadRequest(name: String, replace: Bool) -> URLRequest {
    var q = [URLQueryItem(name: "name", value: name)]
    if replace { q.append(URLQueryItem(name: "replace", value: "1")) }
    var r = request("POST", "/project/api/files", query: q, timeout: 300, look: false)
    r.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
    return r
  }

  /// Bytes to the app server, its reply read as `send` reads one; a 409 `exists` is `FileExists`.
  func sendBytes(_ r: URLRequest, _ body: Data) async throws -> JSON {
    let data: Data
    let response: URLResponse
    do {
      (data, response) = try await http.upload(for: r, from: body)
    } catch {
      throw OlaError.unreachable(error.localizedDescription)
    }
    return try Self.reply(data, response)
  }

  static func reply(_ data: Data, _ response: URLResponse) throws -> JSON {
    if (response as? HTTPURLResponse)?.statusCode == 409, let j = JSON.parse(data), j["error"].string == "exists" {
      throw FileExists(message: j["message"].string ?? "There is already a file of that name.")
    }
    let (d, _) = try checked(data, response)
    return JSON.parse(d) ?? .null
  }

  /// Adds one file to the cloud project. `replace`: the person said yes to replacing one of the same name.
  public func upload(name: String, data: Data, replace: Bool = false) async throws -> JSON {
    guard config.account else { throw OlaError.badReply("only in a cloud project") }
    return try await sendBytes(uploadRequest(name: name, replace: replace), data)
  }

  /// A large file, a zip or a database in pieces (the website's `uploadLarge`): started, sent piece by
  /// piece from where the app server says it has, and finished. `read(offset, length)` gives the
  /// file's bytes; `progress` hears how much has arrived. A dropped piece is asked about and sent again.
  public func uploadInPieces(name: String, size: Int, replace: Bool = false, read: @escaping (Int, Int) throws -> Data, progress: @escaping (Int) -> Void = { _ in }) async throws -> JSON {
    guard config.account else { throw OlaError.badReply("only in a cloud project") }
    var start = request("POST", "/project/api/uploads", body: ["name": .string(name), "size": .number(Double(size)), "replace": .bool(replace)], look: false)
    start.timeoutInterval = 120
    let s = try await sendBytes(start, start.httpBody ?? Data())
    guard let id = s["id"].string, var have = s["have"].int, let chunk = s["chunk"].int, chunk > 0 else { throw OlaError.badReply("no upload id") }
    progress(have)
    var tries = 0
    while have < size {
      var put = request("PUT", "/project/api/uploads/\(id)", query: [URLQueryItem(name: "offset", value: String(have))], timeout: 300, look: false)
      put.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
      do {
        let piece = try read(have, min(chunk, size - have))
        have = try await sendBytes(put, piece)["have"].int ?? have
        tries = 0
      } catch {
        // A dropped connection or a busy machine: ask how much arrived, and go on from there.
        let again: Bool
        switch error {
        case OlaError.unreachable: again = true
        case OlaError.server(let code, _): again = code == 409 || code == 429 || code >= 500
        default: again = false
        }
        guard again, tries < 8 else { throw error }
        tries += 1
        try await Task.sleep(nanoseconds: UInt64(min(30, 1 << tries)) * 1_000_000_000)
        if let h = try? await json("GET", "/project/api/uploads/\(id)", look: false)["have"].int { have = h }
        continue
      }
      progress(have)
    }
    var finish = request("POST", "/project/api/uploads/\(id)/finish", body: [:], look: false)
    finish.timeoutInterval = 300
    return try await sendBytes(finish, finish.httpBody ?? Data())
  }

  /// Deletes one of the cloud project's files (the website's Delete).
  public func deleteFile(_ path: String) async throws {
    guard config.account else { throw OlaError.badReply("only in a cloud project") }
    try await send("DELETE", "/project/api/files/\(Self.encoded(path))", look: false)
  }

  static func encoded(_ path: String) -> String {
    path.split(separator: "/").map { $0.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-._~"))) ?? String($0) }.joined(separator: "/")
  }

  // MARK: "This was wrong" (OLA-235)

  /// Which turns of a conversation this person kept as a test. A look: it never turns the computer on.
  public func wrongMarks(session: String) async throws -> [String] {
    guard config.account else { return [] }
    return try await json("GET", "/project/api/wrong", query: [URLQueryItem(name: "conversation", value: session)])["marked"].array.compactMap(\.string)
  }

  /// The person's yes: that request and Ola's answer are kept on Ola's computer as a test.
  public func markWrong(session: String, turn: String, why: String) async throws {
    guard config.account else { throw OlaError.badReply("only in a cloud project") }
    try await send("POST", "/project/api/wrong", body: ["conversation": .string(session), "turn": .string(turn), "why": .string(why), "yes": .bool(true)], look: false)
  }

  /// Undo: the mark and its words are deleted.
  public func unmarkWrong(session: String, turn: String) async throws {
    guard config.account else { throw OlaError.badReply("only in a cloud project") }
    try await send("DELETE", "/project/api/wrong", body: ["conversation": .string(session), "turn": .string(turn)], look: false)
  }
}
