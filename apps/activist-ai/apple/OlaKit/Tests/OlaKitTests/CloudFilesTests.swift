import Foundation
import XCTest
@testable import OlaKit

/// Add files, Delete and "This was wrong" in the apps (Dec 8): the website's routes, rules and words.
final class CloudFilesTests: XCTestCase {
  let cloud = OpenCodeClient(OlaCloud.config(token: "made-up-pass", project: "tenants-ab12", base: URL(string: "https://app.ola.cx")!))

  func testWhatGoesInPieces() {
    XCTAssertFalse(CloudFiles.goesInPieces(name: "survey.csv", size: 2_000_000))
    XCTAssertTrue(CloudFiles.goesInPieces(name: "scans.pdf", size: 8 * 1024 * 1024 + 1))
    XCTAssertTrue(CloudFiles.goesInPieces(name: "minutes.ZIP", size: 10))
    XCTAssertTrue(CloudFiles.goesInPieces(name: "votes.sqlite3", size: 10))
  }

  func testAnUploadIsTheWebsitesRouteAndNeverALook() {
    let r = cloud.uploadRequest(name: "rent a+b.csv", replace: true)
    XCTAssertEqual(r.httpMethod, "POST")
    XCTAssertEqual(r.url?.absoluteString, "https://app.ola.cx/api/device/w/tenants-ab12/api/files?name=rent%20a%2Bb.csv&replace=1")
    XCTAssertNil(r.value(forHTTPHeaderField: "x-ola-look"), "adding a file is the person acting: it may turn the computer on")
    XCTAssertEqual(r.value(forHTTPHeaderField: "Content-Type"), "application/octet-stream")
    XCTAssertEqual(r.value(forHTTPHeaderField: "Authorization"), "Bearer made-up-pass")
    XCTAssertEqual(cloud.uploadRequest(name: "a.csv", replace: false).url?.query, "name=a.csv")
  }

  func testDeleteAndMarksAddresses() {
    let d = cloud.request("DELETE", "/project/api/files/\(OpenCodeClient.encoded("reports/June notes.md"))", look: false)
    XCTAssertEqual(d.url?.absoluteString, "https://app.ola.cx/api/device/w/tenants-ab12/api/files/reports/June%20notes.md")
    XCTAssertNil(d.value(forHTTPHeaderField: "x-ola-look"))
    // Reading the marks is a look: it never turns the project's computer on.
    let g = cloud.request("GET", "/project/api/wrong", query: [URLQueryItem(name: "conversation", value: "ses_a")])
    XCTAssertEqual(g.url?.absoluteString, "https://app.ola.cx/api/device/w/tenants-ab12/api/wrong?conversation=ses_a")
    XCTAssertEqual(g.value(forHTTPHeaderField: "x-ola-look"), "1")
  }

  func testATakenNameIsAskedAboutAndOtherRefusalsKeepTheServersWords() throws {
    let url = URL(string: "https://app.ola.cx/x")!
    let conflict = HTTPURLResponse(url: url, statusCode: 409, httpVersion: nil, headerFields: nil)!
    XCTAssertThrowsError(try OpenCodeClient.reply(Data(#"{"error":"exists","message":"There is already a file called a.csv."}"#.utf8), conflict)) {
      XCTAssertEqual($0 as? FileExists, FileExists(message: "There is already a file called a.csv."))
    }
    let big = HTTPURLResponse(url: url, statusCode: 413, httpVersion: nil, headerFields: nil)!
    XCTAssertThrowsError(try OpenCodeClient.reply(Data(#"{"error":"too_large","message":"That file is larger than 50 MB, the most Ola accepts."}"#.utf8), big)) {
      XCTAssertEqual(CloudFiles.words($0), "That file is larger than 50 MB, the most Ola accepts.")
    }
    XCTAssertEqual(CloudFiles.words(OlaError.unreachable("offline")), CloudFiles.unreachable)
    let ok = HTTPURLResponse(url: url, statusCode: 201, httpVersion: nil, headerFields: nil)!
    XCTAssertEqual(try OpenCodeClient.reply(Data(#"{"path":"a.csv","size":3}"#.utf8), ok)["path"].str, "a.csv")
  }

  func testTheWebsitesWordsAfterAnUpload() {
    XCTAssertNil(CloudFiles.note(JSON.parse(#"{"path":"a.csv","size":3}"#)!))
    XCTAssertEqual(CloudFiles.note(JSON.parse(#"{"path":"minutes.zip","unpacked":{"folder":"minutes","files":12,"renamed":1,"skipped":2}}"#)!),
                   "minutes.zip was unpacked into the folder minutes: 12 files, one name made plain, 2 hidden files left out. Ola reads the documents in it now; scanned pages take longer.")
    XCTAssertEqual(CloudFiles.note(JSON.parse(#"{"path":"votes.db","attached":{"alias":"votes","tables":3}}"#)!),
                   "votes.db is now in Data as three tables named votes.\u{2026}, read-only. It was checked and is whole.")
    XCTAssertEqual(CloudFiles.sent(["a.csv", "b.pdf"]), "a.csv, b.pdf are now on Ola\u{2019}s computer.")
    XCTAssertNil(CloudFiles.sent([]))
    XCTAssertEqual(CloudFiles.bytes(4_200_000), "4.2 MB")
    XCTAssertEqual(CloudFiles.bytes(180_400), "180 KB")
  }

  func testWhichTurnsCanBeMarkedWrong() {
    var t = Turn(id: "msg_01JX", request: "Count the votes", at: .now, status: .done, answer: "12")
    XCTAssertTrue(WrongWords.offered(t))
    t.engine = .hosted
    XCTAssertTrue(WrongWords.offered(t))
    t.engine = .claude
    XCTAssertFalse(WrongWords.offered(t))
    XCTAssertFalse(WrongWords.offered(Turn(id: "msg_01JX", request: "x", at: .now, status: .working)))
    XCTAssertFalse(WrongWords.offered(Turn(id: "local-123.4", request: "x", at: .now, status: .done)))
    XCTAssertFalse(WrongWords.offered(Turn(id: "msg/../x", request: "x", at: .now, status: .done)))
  }

  @MainActor
  func testOnlyACloudProjectThePersonMayChangeOffersThem() {
    let local = OlaStore(config: ServerConfig(url: URL(string: "http://127.0.0.1:4310")!, password: "x"))
    XCTAssertFalse(local.mayChangeFiles)
    let mine = OlaStore(config: OlaCloud.config(token: "made-up-pass", project: "tenants-ab12", base: URL(string: "https://app.ola.cx")!))
    mine.projectRoles = ["tenants-ab12": "member"]
    XCTAssertTrue(mine.mayChangeFiles)
    mine.projectRoles = ["tenants-ab12": "viewer"]
    XCTAssertFalse(mine.mayChangeFiles)
    XCTAssertFalse(mine.offersWrong(Turn(id: "msg_01JX", request: "x", at: .now, status: .done)))
  }
}
