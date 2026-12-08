import XCTest
@testable import OlaKit

final class CloudOnTests: XCTestCase {
  /// The server's answer, as app.ola.cx sent it on Dec 8.
  func testParsesWhichProjectsAreOn() {
    let j = JSON.parse(Data(#"{"on":[{"slug":"dot-check-fa345a","working":false},{"slug":"studio","working":true}]}"#.utf8))!
    XCTAssertEqual(OlaCloud.parseOn(j), ["dot-check-fa345a": false, "studio": true])
    XCTAssertEqual(OlaCloud.parseOn(JSON.parse(Data("{}".utf8))!), [:])
  }
}
