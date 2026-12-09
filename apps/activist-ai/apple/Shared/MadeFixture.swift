import Foundation
import OlaKit

/// Made-up things, a published page, a publish plan and a project's settings, for the screenshots.
@MainActor
enum MadeFixture {
  static let list = MadeList(JSON.parse(#"""
  {"things": [
    {"id": "1", "kind": "site", "title": "Rents by street", "file": "rents/index.html", "pages": 3, "visibility": "private", "byline": {"madeBy": "ola", "when": "2026-12-08T17:42:00Z", "from": ["rents.csv"]}},
    {"id": "2", "kind": "site", "title": "Tenant meeting flyer", "file": "flyer.html", "pages": 1, "visibility": "private", "byline": {"madeBy": "you", "when": "2026-12-03T10:00:00Z", "from": []}},
    {"id": "3", "kind": "chart", "title": "Evictions by month", "file": "charts/evictions.png", "byline": {"madeBy": "ola", "when": "2026-12-07T10:00:00Z", "from": ["evictions.csv"]}},
    {"id": "4", "kind": "table", "title": "Landlords with the most filings", "file": "landlords.csv", "byline": {"madeBy": "ola", "when": "2026-12-06T10:00:00Z", "from": ["court-records.csv"]}},
    {"id": "5", "kind": "filedoc", "title": "Letter to the council", "file": "letter.pdf", "format": "PDF", "byline": {"madeBy": "group", "who": "Dana, Ruth and Ola", "when": "2026-11-28T10:00:00Z", "from": []}},
    {"id": "6", "kind": "source", "title": "Rent stabilization ordinance", "file": "sources/ordinance.html", "format": "page", "byline": {"madeBy": "ola", "when": "2026-12-02T10:00:00Z", "from": []}}
  ],
  "links": [{"label": "Housing court tracker", "url": "https://tracker.example.org/", "note": "The court records site the group used before Ola"}]}
  """#)!)
  static let site = SiteStatus(published: .init(url: "https://sites.ola.cx/pagoda/", page: nil, folder: "rents"), canPublish: true, configured: true, acceptableUse: "Only what you have the right to publish. Ola takes down anything unlawful or meant to harm.")
  static let plan = SitePlan.from(JSON.parse(#"""
  {"url": "https://sites.ola.cx/pagoda/", "page": "rents/index.html",
   "items": [{"path": "rents/index.html", "as": "index.html", "size": 14200, "uploaded": false}, {"path": "rents/streets.json", "as": "streets.json", "size": 88000, "uploaded": false}, {"path": "rents/map.png", "as": "map.png", "size": 412000, "uploaded": true}],
   "leftOut": [{"path": "rents/.notes.md", "why": "hidden"}], "warnings": [], "total": 514200, "fingerprint": "made-up", "published": {"url": "https://sites.ola.cx/pagoda/"}, "acceptableUse": "Only what you have the right to publish. Ola takes down anything unlawful or meant to harm."}
  """#)!, selection: ["page": "rents/index.html"])
  static let settings = ProjectSettings(
    hosted: CloudFallbackInfo(enabled: true, configured: true, canChange: true, provider: "Together AI", used: 0.42, cap: 20, reported: true),
    claude: CloudFallbackInfo(enabled: false, configured: true, canChange: true, unit: "tokens", used: 0, cap: 1_000_000, reported: true),
    stretch: .suggest, stretchTo: .hosted, owner: true,
    web: WebAccess(always: true, changedBy: "Bart", changedAt: Date().addingTimeInterval(-3 * 86400), provider: "Brave Search"), canWrite: true,
    disk: DiskUse(total: 20_000_000_000, free: 17_600_000_000, files: 1_800_000_000, data: 420_000_000, ola: 180_000_000, uploaded: 1_500_000_000, maxUpload: 2_000_000_000))
}
