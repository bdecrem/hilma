import Foundation
import XCTest
@testable import OlaKit

/// Bart, Dec 8: "all 3 apps should not turn on a VM just by looking at it. they just have some
/// cached conversation history and turn on when the user engages by typing." The apps' own store
/// against the live app server and a made-up project (web/look-app-walk.mjs makes both and sets
/// OLA_LIVE_BASE, OLA_LIVE_TOKEN, OLA_LIVE_SLUG, OLA_LIVE_SIGNAL); skipped without them.
@MainActor
final class LookLiveTests: XCTestCase {
  func testLookingLeavesItOffAndTypingTurnsItOn() async throws {
    let env = ProcessInfo.processInfo.environment
    guard let base = env["OLA_LIVE_BASE"], let token = env["OLA_LIVE_TOKEN"], let slug = env["OLA_LIVE_SLUG"], let signal = env["OLA_LIVE_SIGNAL"] else { throw XCTSkip("no live project given") }
    func isOn() async -> Bool {
      var r = URLRequest(url: URL(string: "\(base)/api/device/projects/on")!)
      r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
      guard let (d, _) = try? await URLSession.shared.data(for: r), let j = JSON.parse(d) else { return true }
      return j["on"].array.contains { $0["slug"].str == slug }
    }
    func rest(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1_000_000_000)) }
    func say(_ s: String) { print("LOOK-LIVE \(s)") }
    let store = OlaStore(config: ServerConfig(url: URL(string: "\(base)/api/device/w/\(slug)/oc")!, password: token, account: true))
    func ask(_ text: String) async -> String {
      let before = store.conversation?.turns.count ?? 0
      await store.send(text)
      for _ in 0..<150 {
        await rest(2)
        if let c = store.conversation, c.turns.count > before, let t = c.turns.last, !t.isRunning { return "\(t.status) \"\(t.answer.prefix(40))\"" }
      }
      return "no answer in 5 minutes"
    }

    // 1. The app is open on a project whose computer is off.
    store.start()
    await rest(15)
    let looked = await isOn()
    say("1 open for 15 s: connection \(store.connection), on \(looked), problem \(store.problem?.text ?? "none")")
    XCTAssertFalse(looked, "looking turned it on")
    XCTAssertEqual(store.connection, OlaStore.Connection.open)
    XCTAssertNil(store.problem)

    // 2. A request turns it on and is answered.
    let first = await ask("Reply with only the word ready.")
    let typed = await isOn()
    say("2 after a request: \(first), on \(typed), problem \(store.problem?.text ?? "none")")
    XCTAssertTrue(typed)
    XCTAssertTrue(first.hasPrefix("done"), first)

    // 3. Turned off (by the walk, as the website's Turn off does) with the app still open: it
    // stays off, and the conversation is still on screen.
    FileManager.default.createFile(atPath: signal, contents: Data())
    for _ in 0..<60 { if await !isOn() { break }; await rest(2) }
    await rest(40)
    await store.catchUp()   // the app comes to the front
    await rest(10)
    let stayed = await isOn()
    say("3 off for 50 s with the app open: on \(stayed), connection \(store.connection), turns shown \(store.conversation?.turns.count ?? 0), problem \(store.problem?.text ?? "none")")
    XCTAssertFalse(stayed, "it came back on by itself")
    XCTAssertEqual(store.connection, OlaStore.Connection.open)
    XCTAssertEqual(store.conversation?.turns.count, 1)
    XCTAssertNil(store.problem)

    // 4. The next request turns it on again and lands in the same conversation.
    let second = await ask("What is 2 plus 3? Reply with only the number.")
    say("4 after a second request: \(second), on \(await isOn()), turns shown \(store.conversation?.turns.count ?? 0), sessions \(store.sessions.filter { $0.parentID == nil }.count)")
    XCTAssertTrue(second.hasPrefix("done"), second)
    XCTAssertTrue(second.contains("5"), "the second answer is not the second request's: \(second)")
    XCTAssertEqual(store.conversation?.turns.count, 2)
    XCTAssertEqual(store.sessions.filter { $0.parentID == nil }.count, 1)
  }
}
