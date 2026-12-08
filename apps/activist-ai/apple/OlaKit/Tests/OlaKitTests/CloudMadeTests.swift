import Foundation
import XCTest
@testable import OlaKit

/// Made by Ola, Publish and a cloud project's Settings in the apps (Dec 8): the website's routes,
/// rules and words, read from made-up answers of the app server.
final class CloudMadeTests: XCTestCase {
  let cloud = OpenCodeClient(OlaCloud.config(token: "made-up-pass", project: "tenants-ab12", base: URL(string: "https://app.ola.cx")!))
  let now = ISO8601DateFormatter().date(from: "2026-12-08T20:00:00Z")!

  func testTheListByKindApartFromSourcesAndLinks() {
    let j = JSON.parse(#"""
    {"off": true, "role": "owner",
     "things": [
       {"id": "t1", "kind": "site", "title": "Rents by street", "file": "rents/index.html", "state": "ready", "pages": 1, "visibility": "private", "byline": {"madeBy": "ola", "when": "2025-03-02T10:00:00Z", "from": ["rents.csv", "leases.pdf"]}},
       {"id": "t2", "kind": "table", "title": "Evictions", "file": "evictions.csv", "state": "being-made", "byline": {"madeBy": "you", "when": "2026-12-01T10:00:00Z", "from": []}},
       {"id": "t3", "kind": "source", "title": "City code", "file": "sources/code.html", "format": "page", "byline": {"madeBy": "ola", "when": "2026-12-01T10:00:00Z", "from": []}},
       {"id": "t4", "kind": "filedoc", "title": "Letter", "file": "letter.pdf", "format": "PDF", "byline": {"madeBy": "bart", "when": "2026-12-01T10:00:00Z", "from": []}}
     ],
     "links": [{"label": "Made-up almanac", "url": "https://almanac.example.org/", "note": "A library"}, {"label": "Plain", "url": "http://plain.example.org/"}]}
    """#)!
    let m = MadeList(j, now: now)
    XCTAssertTrue(m.off)
    XCTAssertEqual(m.groups.map(\.title), ["Pages", "Tables", "Documents"])
    XCTAssertEqual(m.sources.map(\.title), ["City code"])
    XCTAssertEqual(MadeWords.source(m.sources[0], now: now), "Downloaded Dec 1 \u{00B7} a web page")
    XCTAssertEqual(m.links.map(\.label), ["Made-up almanac"], "only an https link is shown, as the app server only keeps those")
    XCTAssertEqual(MadeWords.shortAddress(m.links[0].url), "almanac.example.org")
    let page = m.things[0]
    XCTAssertTrue(page.publishable)
    XCTAssertFalse(m.things[1].publishable)
    XCTAssertTrue(m.things[1].beingMade)
    XCTAssertEqual(page.byline, "Ola \u{00B7} Mar 2, 2025 \u{00B7} from rents.csv and leases.pdf")
    XCTAssertEqual(m.things[2].byline, "Built by Bart with you")
    XCTAssertEqual(MadeWords.site(page, published: nil), "One page \u{00B7} Private: only the people in this project can open it. It is not on the public web.")
    XCTAssertEqual(MadeWords.site(page, published: "https://sites.ola.cx/tenants-ab12/"), "One page \u{00B7} Public at sites.ola.cx/tenants-ab12/")
  }

  func testWhichPageIsPublished() {
    let s = SiteStatus(JSON.parse(#"{"published": {"url": "https://sites.ola.cx/t/", "page": null, "folder": "rents"}, "canPublish": true, "configured": true, "acceptableUse": "Made-up rules."}"#)!)
    XCTAssertTrue(s.offersPublish)
    XCTAssertEqual(s.address(of: "rents/index.html"), "https://sites.ola.cx/t/")
    XCTAssertNil(s.address(of: "other/index.html"))
    XCTAssertEqual(s.address(of: "draft.html", copies: ["rents"]), "https://sites.ola.cx/t/", "its publish copy is what is published")
    XCTAssertFalse(SiteStatus(JSON.parse(#"{"published": null, "canPublish": true, "configured": false}"#)!).offersPublish, "no Publish on a server that cannot publish")
  }

  func testThePlanHasTheSheetsLinesAndItsYes() throws {
    let plan = JSON.parse(#"""
    {"url": "https://sites.ola.cx/tenants-ab12/", "page": "rents/index.html",
     "items": [{"path": "rents/index.html", "as": "index.html", "size": 2048, "uploaded": false}, {"path": "rents/map.png", "as": "map.png", "size": 120000, "uploaded": true}],
     "leftOut": [{"path": "rents/.notes", "why": "hidden"}], "warnings": ["A made-up warning."], "total": 122048, "fingerprint": "abc123", "published": null, "acceptableUse": "Made-up rules."}
    """#)!
    let p = try XCTUnwrap(SitePlan.from(plan, selection: ["page": "rents/index.html"]))
    XCTAssertEqual(p.card.title, "Publish to the web")
    XCTAssertEqual(p.card.addressLine, "The address: sites.ola.cx/tenants-ab12/")
    XCTAssertEqual(p.card.heading, "two files will be public, 122 KB")
    XCTAssertEqual(p.card.files, ["index.html", "map.png"])
    XCTAssertEqual(p.card.fileNotes, ["2 KB", "120 KB \u{00B7} added by your group"])
    XCTAssertEqual(p.card.leftOut, "Left out: one hidden or working file.")
    XCTAssertEqual(p.card.warnings, ["A made-up warning."])
    XCTAssertEqual(p.card.yes, "Publish these two files")
    XCTAssertEqual(p.card.fingerprint, "abc123")
    XCTAssertFalse(p.again)
    XCTAssertTrue(p.card.lede.hasPrefix("These files will be public"))
    XCTAssertEqual(PublishWords.folder(of: "rents/index.html"), "rents")
    XCTAssertNil(PublishWords.folder(of: "index.html"))
    XCTAssertEqual(PublishWords.done(SiteDone(url: "https://sites.ola.cx/t/", live: false, again: true)), "Published again. It is at sites.ola.cx/t/. The host is still putting it up; it shows within a minute or two.")
  }

  func testReadingIsALookAndChangingIsNot() {
    let read = cloud.request("GET", "/project/api/project")
    XCTAssertEqual(read.url?.absoluteString, "https://app.ola.cx/api/device/w/tenants-ab12/api/project")
    XCTAssertEqual(read.value(forHTTPHeaderField: "x-ola-look"), "1", "opening the list never turns the computer on")
    XCTAssertEqual(cloud.request("GET", "/project/api/disk").value(forHTTPHeaderField: "x-ola-look"), "1")
    let publish = cloud.request("POST", "/project/api/site/publish", body: ["page": "index.html", "fingerprint": "abc", "confirm": true], look: false)
    XCTAssertEqual(publish.url?.absoluteString, "https://app.ola.cx/api/device/w/tenants-ab12/api/site/publish")
    XCTAssertNil(publish.value(forHTTPHeaderField: "x-ola-look"))
  }

  func testSettingsAsTheWebsiteShowsThem() {
    let f = JSON.parse(#"""
    {"canChange": false, "stretch": "handover", "stretchTo": "claude",
     "hosted": {"enabled": false, "configured": true, "canChange": false, "provider": "Made-up Cloud", "month": {"unit": "usd", "used": 0.034, "cap": 20, "reported": true}},
     "claude": {"enabled": false, "configured": true, "canChange": false, "month": {"unit": "tokens", "used": 1000, "cap": 1000000, "reported": true}}}
    """#)!
    let s = ProjectSettings(fallback: f, settings: JSON.parse(#"{"web": {"always": true, "changedBy": "Nell", "changedAt": "2026-12-08T18:05:00Z", "provider": "Made-up Search"}, "role": "member"}"#), disk: nil)
    XCTAssertFalse(s.owner)
    XCTAssertTrue(s.canWrite)
    XCTAssertNil(s.disk)
    XCTAssertEqual(s.stretchChoices, [.suggest, .never], "Hand it over only while a switch is on")
    XCTAssertEqual(s.shownStretch, .suggest)
    XCTAssertEqual(s.hosted.monthLine, "$0.03 of $20.00")
    XCTAssertEqual(s.claude.monthLine, "Less than 1% of this month\u{2019}s share used")
    XCTAssertFalse(s.hosted.switchable)
    XCTAssertTrue(SettingsWords.webSay(s.web!, now: now).hasPrefix("On. Ola may search the web and download documents for this project without asking. Nell chose this "))
    XCTAssertEqual(SettingsWords.say(.hosted, on: true, provider: s.provider), "On. You can hand a request to an open model at Made-up Cloud, which runs outside this machine.")
    let d = ProjectSettings(fallback: f, settings: nil, disk: JSON.parse(#"{"total": 10000000000, "free": 8000000000, "files": 1500000000, "data": 400000000, "ola": 100000000, "uploaded": 900000000, "maxUpload": 2000000000}"#))
    XCTAssertEqual(SettingsWords.roomLine(d.disk!), "2.0 GB used of 10.0 GB. 8.0 GB free.")
  }
}
