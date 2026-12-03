import Foundation
import XCTest
@testable import OlaKit

/// OLA-598: a cloud project is one conversation. Bart, Dec 2: "it should just be one conversation
/// that i can scroll through all the way to the beginning." A fake project behind the device route
/// with three root sessions and one helper session, read four messages a page.
@MainActor
final class OneConversationTests: XCTestCase {
  final class Fake: @unchecked Sendable {
    let lock = NSLock()
    /// Session id -> (parent, created, updated, messages oldest first).
    var sessions: [(id: String, parent: String?, created: Double, updated: Double, messages: [JSON])] = []
    var messageReads: [String: Int] = [:]
    var prompts: [String] = []
    var created = 0
  }

  nonisolated static let t0 = 1_794_870_000_000.0

  /// A turn as opencode stores it: the request, a reply, the end. `compaction` puts opencode's own
  /// shortening of the history between two replies.
  nonisolated static func turn(_ id: String, at: Double, compaction: Bool = false) -> [JSON] {
    var out: [JSON] = [
      ["id": .string("\(id)-u"), "type": "user", "text": .string("Request \(id)"), "time": ["created": .number(at)]],
      ["id": .string("\(id)-a"), "type": "assistant", "time": ["created": .number(at + 1)], "content": [["type": "text", "text": .string("First reply to \(id)")]]],
    ]
    if compaction {
      out.append(["id": .string("\(id)-c"), "type": "compaction", "status": "completed", "reason": "auto", "summary": "What was said so far, shortened.", "time": ["created": .number(at + 2)]])
      out.append(["id": .string("\(id)-b"), "type": "assistant", "time": ["created": .number(at + 3)], "content": [["type": "text", "text": .string("Answer to \(id)")]]])
    }
    out.append(["id": .string("\(id)-i"), "type": "idle", "outcome": "succeeded", "time": ["created": .number(at + 4)]])
    return out
  }

  func makeServer(_ f: Fake) async throws -> (MiniHTTPServer, ServerConfig) {
    let s = try MiniHTTPServer(host: "127.0.0.1", port: 0) { req, res in
      let base = "/api/device/w/pagoda/oc"
      guard req.path.hasPrefix(base) else { return await res.json(404, "no") }
      let path = String(req.path.dropFirst(base.count))
      func json(_ j: JSON) async { await res.send(200, j.data) }
      func q(_ name: String) -> String? {
        (req.query ?? "").split(separator: "&").compactMap { p -> String? in
          let kv = p.split(separator: "=", maxSplits: 1)
          return kv.count == 2 && kv[0] == name ? String(kv[1]) : nil
        }.first
      }
      func info(_ x: (id: String, parent: String?, created: Double, updated: Double, messages: [JSON])) -> JSON {
        var o: [String: JSON] = ["id": .string(x.id), "title": .string("Session \(x.id)"), "time": ["created": .number(x.created), "updated": .number(x.updated)], "location": ["directory": "/w"]]
        if let p = x.parent { o["parentID"] = .string(p) }
        return .object(o)
      }
      let list = f.lock.withLock { f.sessions }
      let parts = path.split(separator: "/").map(String.init)
      switch (req.method, path) {
      case ("GET", "/api/event"):
        _ = await res.head(200, ["Content-Type": "text/event-stream"])
        _ = await res.write(Data("data: {\"type\":\"server.connected\",\"data\":{}}\n\n".utf8))
        while await res.write(Data(": heartbeat\n\n".utf8)) { try? await Task.sleep(nanoseconds: 300_000_000) }
        res.end()
      case ("GET", "/api/session"): await json(["data": .array(list.map(info))])
      case ("POST", "/api/session"):
        let id = f.lock.withLock { () -> String in
          f.created += 1
          let id = "N\(f.created)"
          f.sessions.append((id, nil, Self.t0 + 5000, Self.t0 + 5000, []))
          return id
        }
        await json(["data": ["id": .string(id), "title": "New", "time": ["created": .number(Self.t0 + 5000), "updated": .number(Self.t0 + 5000)], "location": ["directory": "/w"]]])
      case ("GET", "/api/session/active"): await json(["data": [:]])
      default:
        guard parts.count >= 3, parts[0] == "api", parts[1] == "session", let x = list.first(where: { $0.id == parts[2] }) else { return await res.json(404, "no") }
        if parts.count == 3 { return req.method == "GET" ? await json(["data": info(x)]) : await json(["data": info(x)]) }
        switch parts[3] {
        case "permission", "form": await json(["data": []])
        case "prompt":
          f.lock.withLock { f.prompts.append(x.id) }
          await json(.null)
        case "message":
          f.lock.withLock { f.messageReads[x.id, default: 0] += 1 }
          let newest = Array(x.messages.reversed())
          let limit = Int(q("limit") ?? "200") ?? 200
          let from = Int(q("cursor") ?? "0") ?? 0
          let page = Array(newest[min(from, newest.count)..<min(from + limit, newest.count)])
          let next: JSON = from + limit < newest.count ? .string(String(from + limit)) : .null
          await json(["data": .array(page), "cursor": ["previous": .null, "next": next]])
        default: await res.json(404, "no")
        }
      }
    }
    let port = try await s.start()
    return (s, OlaCloud.config(token: "t", project: "pagoda", base: URL(string: "http://127.0.0.1:\(port)")!))
  }

  /// A: two turns, long ago. B: one turn. K: a helper session inside C (changed last, never shown).
  /// C: four turns, used last of the conversations, a compaction in its second.
  func project() -> Fake {
    let f = Fake()
    let t = Self.t0
    f.sessions = [
      ("A", nil, t, t + 200, Self.turn("a1", at: t + 10) + Self.turn("a2", at: t + 100)),
      ("B", nil, t + 300, t + 400, Self.turn("b1", at: t + 310)),
      ("K", "C", t + 650, t + 2000, Self.turn("k1", at: t + 660)),
      ("C", nil, t + 500, t + 1000, Self.turn("c1", at: t + 510) + Self.turn("c2", at: t + 600, compaction: true) + Self.turn("c3", at: t + 700) + Self.turn("c4", at: t + 800)),
    ]
    return f
  }

  func wait(_ what: String, _ ok: @escaping () -> Bool) async throws {
    var done = ok()
    var n = 0
    while !done, n < 100 {
      try await Task.sleep(nanoseconds: 50_000_000)
      done = ok()
      n += 1
    }
    XCTAssertTrue(done, what)
  }

  func shown(_ store: OlaStore) -> [String] { (store.earlier + (store.conversation?.turns ?? [])).map(\.request) }

  /// The sessions stitched into one conversation in time order, older parts read only on demand.
  func testOneConversationScrollsToTheFirstRequest() async throws {
    let f = project()
    let (server, config) = try await makeServer(f)
    defer { server.stop() }
    let store = OlaStore(config: config)
    store.pageSize = 4
    store.start()
    try await wait("opens on the root session used last, not the helper") { store.selectedID == "C" && store.conversation?.turns.isEmpty == false }
    XCTAssertEqual(shown(store), ["Request c4"], "the newest part only")
    XCTAssertTrue(store.hasEarlier)
    XCTAssertEqual(f.lock.withLock { f.messageReads["A"] ?? 0 } + f.lock.withLock { f.messageReads["B"] ?? 0 }, 0, "older sessions are not read up front")

    await store.loadEarlier()
    XCTAssertEqual(shown(store), ["Request c3", "Request c4"], "one older part")
    XCTAssertEqual(f.lock.withLock { f.messageReads["B"] ?? 0 }, 0)
    var guardCount = 0
    while store.hasEarlier, guardCount < 20 { await store.loadEarlier(); guardCount += 1 }
    XCTAssertEqual(shown(store), ["Request a1", "Request a2", "Request b1", "Request c1", "Request c2", "Request c3", "Request c4"],
                   "every turn of every conversation, in time order, the helper session left out")
    XCTAssertFalse(store.hasEarlier)
    // The turn cut across pages and shortened by opencode in its middle is one whole turn.
    let c2 = store.earlier.first { $0.request == "Request c2" }
    XCTAssertEqual(c2?.answer, "Answer to c2")
    XCTAssertEqual(c2?.status, .done)
    XCTAssertTrue(store.earlier.allSatisfy { $0.status == .done }, "no turn left hanging at a page edge")
    XCTAssertEqual(store.sessions.count, 4, "the list itself is unchanged underneath")
  }

  /// A request goes to the conversation used last; nothing is created.
  func testRequestGoesToTheConversationUsedLast() async throws {
    let f = project()
    let (server, config) = try await makeServer(f)
    defer { server.stop() }
    let store = OlaStore(config: config)
    store.start()
    try await wait("connected") { store.selectedID == "C" }
    // "New session" in a cloud project is the same conversation.
    store.newSession()
    XCTAssertEqual(store.selectedID, "C")
    await store.sendToOla("one more thing")
    XCTAssertEqual(f.lock.withLock { f.prompts }, ["C"])
    XCTAssertEqual(f.lock.withLock { f.created }, 0, "no second conversation")
  }

  /// A project with no conversation yet gets one, once; the next request continues it.
  func testAProjectWithNoneGetsOneOnce() async throws {
    let f = Fake()
    let (server, config) = try await makeServer(f)
    defer { server.stop() }
    let store = OlaStore(config: config)
    store.start()
    try await wait("connected") { store.connection == .open }
    await store.sendToOla("first")
    await store.sendToOla("second")
    XCTAssertEqual(f.lock.withLock { f.created }, 1)
    XCTAssertEqual(f.lock.withLock { f.prompts }, ["N1", "N1"])
  }

  /// opencode's own shortening of a long history (auto compaction): never a turn, an empty bubble
  /// or an error, and the turns around it stay whole, in history and on the stream.
  func testCompactionIsNotATurn() {
    let history = (Self.turn("x1", at: 10) + Self.turn("x2", at: 100, compaction: true) + Self.turn("x3", at: 200)).reversed()
    let turns = Conversation.turns(fromMessages: Array(history), directory: nil)
    XCTAssertEqual(turns.map(\.request), ["Request x1", "Request x2", "Request x3"])
    XCTAssertEqual(turns.map(\.answer), ["First reply to x1", "Answer to x2", "First reply to x3"])
    XCTAssertTrue(turns.allSatisfy { $0.status == .done && $0.error == nil })

    var c = Conversation(sessionID: "s", turns: [Turn(id: "t", request: "go on", at: .now, status: .working, answer: "Half")])
    for type in ["session.compaction.started", "session.compaction.delta", "session.compaction.ended", "session.compaction.failed"] {
      c.apply(["type": .string(type), "data": ["sessionID": "s", "delta": "summary text", "text": "summary text", "error": ["message": "too long"]]])
    }
    XCTAssertEqual(c.turns.count, 1)
    XCTAssertEqual(c.turns[0].answer, "Half")
    XCTAssertEqual(c.turns[0].status, .working)
    XCTAssertNil(c.turns[0].error)
  }
}
