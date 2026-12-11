import XCTest
@testable import OlaKit

final class CloudOnTests: XCTestCase {
  /// The server's answer, as app.ola.cx sent it on Dec 8.
  func testParsesWhichProjectsAreOn() {
    let j = JSON.parse(Data(#"{"on":[{"slug":"dot-check-fa345a","working":false},{"slug":"studio","working":true}]}"#.utf8))!
    XCTAssertEqual(OlaCloud.parseOn(j), ["dot-check-fa345a": false, "studio": true])
    XCTAssertEqual(OlaCloud.parseOn(JSON.parse(Data("{}".utf8))!), [:])
  }

  /// A refusal of the projects' column shows the server's own sentence, as the website does.
  func testShowsTheServersOwnWordsForARefusal() {
    let owner = Data(#"{"error":"owner_only","message":"Only this project’s owner can delete it."}"#.utf8)
    XCTAssertEqual(OlaCloud.problem(owner, status: 403, fallback: "x"), "Only this project\u{2019}s owner can delete it.")
    XCTAssertEqual(OlaCloud.problem(Data("{\"error\":\"not_found\"}".utf8), status: 404, fallback: "The project could not be deleted. It is still here."), "The project could not be deleted. It is still here.")
    XCTAssertEqual(OlaCloud.problem(Data("<html>".utf8), status: 502, fallback: "f"), "f")
    XCTAssertEqual(OlaCloud.problem(Data(), status: 401, fallback: "f"), OlaCloud.signedOutWords)
  }

  /// The role comes with the list; a viewer's project has no request box. Nothing else is read-only.
  func testAViewersProjectIsReadOnly() {
    let j = JSON.parse(Data(#"{"projects":[{"slug":"tenants-ab12","name":"Made-up tenants","role":"viewer"},{"slug":"notes-cd34","name":"Notes","role":"owner"}]}"#.utf8))!
    let roles = Dictionary(uniqueKeysWithValues: OlaCloud.parse(j).map { ($0.slug, $0.role) })
    XCTAssertEqual(roles, ["tenants-ab12": "viewer", "notes-cd34": "owner"])
    XCTAssertTrue(OlaStore.readOnly(config: OlaCloud.config(token: "made-up", project: "tenants-ab12"), roles: roles))
    XCTAssertFalse(OlaStore.readOnly(config: OlaCloud.config(token: "made-up", project: "notes-cd34"), roles: roles))
    XCTAssertFalse(OlaStore.readOnly(config: OlaCloud.config(token: "made-up", project: "unknown-ef56"), roles: roles))
    XCTAssertFalse(OlaStore.readOnly(config: nil, roles: roles))
  }

  /// The dot's "Turn On" (Dec 9): on, waking (asked again), or no in the server's words.
  func testReadsTheWakesAnswer() {
    XCTAssertEqual(OlaCloud.wakeAnswer(Data(#"{"ok":true}"#.utf8), status: 200, fallback: "f"), .on)
    XCTAssertEqual(OlaCloud.wakeAnswer(Data(#"{"error":"waking","message":"Waking your project…"}"#.utf8), status: 503, fallback: "f"), .waking)
    XCTAssertEqual(OlaCloud.wakeAnswer(Data(#"{"error":"machine_busy","message":"Ola’s computer is running as many projects as it can just now. Try again in a few minutes."}"#.utf8), status: 503, fallback: "f"), .refused("Ola\u{2019}s computer is running as many projects as it can just now. Try again in a few minutes."))
    XCTAssertEqual(OlaCloud.wakeAnswer(Data(#"{"error":"read_only","message":"You can read this project, but not turn its computer on. Ask its owner."}"#.utf8), status: 403, fallback: "f"), .refused("You can read this project, but not turn its computer on. Ask its owner."))
  }
}
