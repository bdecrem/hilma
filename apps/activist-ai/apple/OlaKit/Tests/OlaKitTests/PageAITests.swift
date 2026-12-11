import Foundation
import XCTest
@testable import OlaKit

/// AI in pages Ola builds, in the apps' page view (Dec 9): the page's ola/ai/ goes to the app server
/// as this device in a cloud project; a project on this Mac hears a plain refusal, never a hang.
final class PageAITests: XCTestCase {
  func testTheAIAddressBesideAPage() {
    XCTAssertTrue(PageAIReply.isAIPath("ola/ai"))
    XCTAssertTrue(PageAIReply.isAIPath("ola/ai/"))
    XCTAssertTrue(PageAIReply.isAIPath("tenants/summarize/ola/ai/"))
    XCTAssertFalse(PageAIReply.isAIPath("ola/ai.html"))
    XCTAssertFalse(PageAIReply.isAIPath("tenants/cola/ai"))
    XCTAssertFalse(PageAIReply.isAIPath("ola/ai/x"))
  }

  func testACloudProjectAsksTheAppServerAsThisDevice() {
    let cloud = OpenCodeClient(OlaCloud.config(token: "made-up-pass", project: "tenants-ab12", base: URL(string: "https://app.ola.cx")!))
    let r = cloud.pageAIRequest(Data(#"{"prompt":"hi"}"#.utf8))
    XCTAssertEqual(r.httpMethod, "POST")
    XCTAssertEqual(r.url?.absoluteString, "https://app.ola.cx/api/device/w/tenants-ab12/api/page-ai")
    XCTAssertEqual(r.value(forHTTPHeaderField: "Authorization"), "Bearer made-up-pass")
    XCTAssertNil(r.value(forHTTPHeaderField: "x-ola-look"))
    XCTAssertEqual(r.httpBody, Data(#"{"prompt":"hi"}"#.utf8))
  }

  func testAProjectOnThisMacIsRefusedInPlainWords() async {
    let local = OpenCodeClient(ServerConfig(url: URL(string: "http://127.0.0.1:9")!, password: "x"))
    let nothing = await local.pageAI(Data("{}".utf8))
    XCTAssertNil(nothing)
    let j = JSON.parse(PageAIReply.notHere.body)
    XCTAssertEqual(PageAIReply.notHere.status, 501)
    XCTAssertEqual(j?["message"].string, "AI in this page works when the project is in Ola’s cloud. This project is on this Mac.")
    XCTAssertEqual(JSON.parse(PageAIReply.failed.body)?["message"].string, "The AI could not answer just now. Try again in a minute.")
  }

  /// Web search in a page (Dec 9): ola/search/ beside it goes to /api/page-search the same way.
  func testTheSearchAddressGoesToPageSearch() {
    XCTAssertTrue(PageAIReply.isSearchPath("ola/search/"))
    XCTAssertTrue(PageAIReply.isSearchPath("news/ola/search"))
    XCTAssertFalse(PageAIReply.isSearchPath("ola/searches"))
    XCTAssertFalse(PageAIReply.isAIPath("ola/search/"))
    let cloud = OpenCodeClient(OlaCloud.config(token: "made-up-pass", project: "tenants-ab12", base: URL(string: "https://app.ola.cx")!))
    XCTAssertEqual(cloud.pageAIRequest(Data("{}".utf8), search: true).url?.absoluteString, "https://app.ola.cx/api/device/w/tenants-ab12/api/page-search")
    XCTAssertEqual(JSON.parse(PageAIReply.searchNotHere.body)?["message"].string, "Web search in this page works when the project is in Ola’s cloud. This project is on this Mac.")
  }
}
