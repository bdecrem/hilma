import Foundation
import XCTest
@testable import OlaKit

/// OLA-94: an update of Ola's server restarts its front desk, which ends every event stream; the
/// new one answers within a second. The apps must reopen the stream at once and not show the
/// connection as lost for that blip, but still show it lost when the server stays gone.
@MainActor
final class RestartBlipTests: XCTestCase {
  final class Fake: @unchecked Sendable {
    let lock = NSLock()
    var streams = 0
    /// Streams after the first are refused (the server stays gone).
    var down = false
  }

  func makeFake(_ f: Fake) async throws -> (MiniHTTPServer, ServerConfig) {
    let s = try MiniHTTPServer(host: "127.0.0.1", port: 0) { req, res in
      func json(_ j: JSON) async { await res.send(200, j.data) }
      switch req.path {
      case "/api/info": await json(["version": "2.3.0"])
      case "/api/session": await json(["data": []])
      case "/api/session/active": await json(["data": .object([:])])
      case "/api/model", "/api/model/default": await json(["data": []])
      case "/api/event":
        let (n, down) = f.lock.withLock { () -> (Int, Bool) in f.streams += 1; return (f.streams, f.down) }
        if n > 1 && down { await res.json(502, "gone"); return }
        _ = await res.head(200, ["Content-Type": "text/event-stream"])
        _ = await res.write(Data("data: {\"type\":\"server.connected\",\"data\":{}}\n\n".utf8))
        if n == 1 {
          // The restart: the first stream ends shortly after it opened.
          try? await Task.sleep(nanoseconds: 400_000_000)
          res.end()
          return
        }
        while true {
          try? await Task.sleep(nanoseconds: 300_000_000)
          if !(await res.write(Data(": heartbeat\n\n".utf8))) { break }
        }
        res.end()
      default: await res.json(404, "no")
      }
    }
    let port = try await s.start()
    return (s, ServerConfig(url: URL(string: "http://127.0.0.1:\(port)")!, password: "pw"))
  }

  func testRestartIsNotShownAsLost() async throws {
    let f = Fake()
    let (server, config) = try await makeFake(f)
    defer { server.stop() }
    let store = OlaStore(config: config)
    store.start()
    for _ in 0..<50 where store.connection != .open { try await Task.sleep(nanoseconds: 50_000_000) }
    XCTAssertEqual(store.connection, .open)
    // Across the drop and for a while after: never lost, and the stream reopened within a second.
    var everLost = false
    let t0 = Date()
    var reopened: TimeInterval?
    while Date().timeIntervalSince(t0) < 3 {
      if case .lost = store.connection { everLost = true }
      if reopened == nil, f.lock.withLock({ f.streams }) >= 2 { reopened = Date().timeIntervalSince(t0) }
      try await Task.sleep(nanoseconds: 20_000_000)
    }
    XCTAssertFalse(everLost, "a one-second restart is not shown as lost")
    XCTAssertNotNil(reopened)
    XCTAssertLessThan(reopened ?? 99, 1.5, "the stream reopened at once")
    XCTAssertEqual(store.connection, .open)
    await store.stop()
  }

  func testServerThatStaysGoneIsShownLost() async throws {
    let f = Fake()
    f.down = true
    let (server, config) = try await makeFake(f)
    defer { server.stop() }
    let store = OlaStore(config: config)
    store.lostAfter = 1
    store.start()
    for _ in 0..<50 where store.connection != .open { try await Task.sleep(nanoseconds: 50_000_000) }
    var lostAt: TimeInterval?
    let t0 = Date()
    while Date().timeIntervalSince(t0) < 4, lostAt == nil {
      if case .lost = store.connection { lostAt = Date().timeIntervalSince(t0) }
      try await Task.sleep(nanoseconds: 50_000_000)
    }
    XCTAssertNotNil(lostAt, "shown lost once the server stays gone past lostAfter")
    await store.stop()
  }
}
