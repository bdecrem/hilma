import Foundation

/// Made by Ola, Publish and a cloud project's Settings in the apps (Bart, Dec 8: the apps should do
/// what the website does). The website's own routes through the device pass (`../frontdesk/server.mjs`
/// deviceCloud) and the website's words (web/src/components/Things.tsx, PublishSheet.tsx,
/// Settings.tsx, WebSetting.tsx). Reading the list, what is published and the settings is a look:
/// with the project's computer off the app server answers from what it kept, and the computer stays
/// off. Publishing, taking down and changing a setting are the person acting.

/// One thing Ola made (a page, a chart, a table, a document), or one it downloaded (a source).
public struct MadeThing: Identifiable, Equatable, Sendable {
  public var id: String
  /// The website's kinds: site, dashboard, chart, image, table, document, filedoc, source.
  public var kind: String
  public var title: String
  /// The project's file behind it, when there is one.
  public var file: String?
  public var byline: String
  /// When it last changed (a source: when it was downloaded).
  public var when: Date?
  public var beingMade: Bool
  /// A source's or a Word/PDF file's format ("page", "PDF", "file", "Word").
  public var format: String?
  /// A page's: how many pages, private or public, the folders that are its publish copies.
  public var pages: Int?
  public var visibility: String?
  public var copies: [String]

  public init(id: String, kind: String, title: String, file: String? = nil, byline: String = "Ola", beingMade: Bool = false, format: String? = nil, pages: Int? = nil, visibility: String? = nil, copies: [String] = []) {
    self.id = id
    self.kind = kind
    self.title = title
    self.file = file
    self.byline = byline
    self.beingMade = beingMade
    self.format = format
    self.pages = pages
    self.visibility = visibility
    self.copies = copies
  }

  init?(_ j: JSON, now: Date) {
    guard !j["id"].str.isEmpty, !j["kind"].str.isEmpty else { return nil }
    id = j["id"].str
    kind = j["kind"].str
    title = j["title"].string ?? j["file"].string ?? j["id"].str
    file = j["file"].string
    byline = MadeWords.byline(j["byline"], now: now)
    when = MadeWords.isoDate(j["byline"]["when"].str)
    beingMade = j["state"].string == "being-made"
    format = j["format"].string
    pages = j["pages"].int
    visibility = j["visibility"].string
    copies = j["copies"].array.compactMap(\.string)
  }

  /// A page that can be put on the web: an HTML file (the website's rule for its Publish).
  public var publishable: Bool {
    kind == "site" && (file.map { $0.lowercased().hasSuffix(".html") || $0.lowercased().hasSuffix(".htm") } ?? false)
  }
}

/// What the project's people already use elsewhere (the Almanac, a law library): opens at its address.
public struct ProjectLink: Identifiable, Equatable, Sendable {
  public var label: String
  public var url: URL
  public var note: String?
  public var id: String { url.absoluteString }
  public init(label: String, url: URL, note: String? = nil) {
    self.label = label
    self.url = url
    self.note = note
  }
}

/// The project's "Made by Ola" (GET /api/project): what Ola made by kind, apart from what it
/// downloaded, and the links elsewhere.
public struct MadeList: Equatable, Sendable {
  public var things: [MadeThing]
  public var sources: [MadeThing]
  public var links: [ProjectLink]
  /// Read while the project's computer was off: as it was at the last stop.
  public var off: Bool

  public init(things: [MadeThing] = [], sources: [MadeThing] = [], links: [ProjectLink] = [], off: Bool = false) {
    self.things = things
    self.sources = sources
    self.links = links
    self.off = off
  }

  public init(_ j: JSON, now: Date = Date()) {
    let all = j["things"].array.compactMap { MadeThing($0, now: now) }
    things = all.filter { $0.kind != "source" }
    sources = all.filter { $0.kind == "source" }
    links = j["links"].array.compactMap { l in
      guard let u = URL(string: l["url"].str), u.scheme == "https", !l["label"].str.isEmpty else { return nil }
      return ProjectLink(label: l["label"].str, url: u, note: l["note"].string)
    }
    off = j["off"].bool == true
  }

  public var isEmpty: Bool { things.isEmpty && sources.isEmpty && links.isEmpty }

  /// The website's groups, in order (Things.tsx THING_GROUPS); a kind with nothing in it is left out.
  public static let groupOrder: [(key: String, title: String, kinds: [String])] = [
    ("pages", "Pages", ["site", "dashboard"]),
    ("charts", "Charts and images", ["chart", "image"]),
    ("tables", "Tables", ["table"]),
    ("documents", "Documents", ["document", "filedoc"]),
  ]
  public struct Group: Identifiable, Equatable, Sendable {
    public var key: String
    public var title: String
    public var things: [MadeThing]
    public var id: String { key }
  }
  public var groups: [Group] {
    Self.groupOrder.map { g in Group(key: g.key, title: g.title, things: things.filter { g.kinds.contains($0.kind) }) }.filter { !$0.things.isEmpty }
  }
}

/// What of the project is on the public web (GET /api/site), and whether this person may publish.
public struct SiteStatus: Equatable, Sendable {
  public struct Published: Equatable, Sendable {
    public var url: String
    public var page: String?
    public var folder: String?
    public init(url: String, page: String? = nil, folder: String? = nil) {
      self.url = url
      self.page = page
      self.folder = folder
    }
  }
  public var published: Published?
  public var canPublish: Bool
  public var configured: Bool
  public var acceptableUse: String?

  public init(published: Published? = nil, canPublish: Bool = false, configured: Bool = false, acceptableUse: String? = nil) {
    self.published = published
    self.canPublish = canPublish
    self.configured = configured
    self.acceptableUse = acceptableUse
  }

  public init(_ j: JSON) {
    let p = j["published"]
    published = p["url"].string.map { Published(url: $0, page: p["page"].string, folder: p["folder"].string) }
    canPublish = j["canPublish"].bool == true
    configured = j["configured"].bool == true
    acceptableUse = j["acceptableUse"].string
  }

  /// Publish is offered: the owner, on a server that can publish (the website's canPublish).
  public var offersPublish: Bool { canPublish && configured }

  /// A page's public address when it, its folder, or its publish copy is what is published (App.tsx publishedFor).
  public func address(of file: String?, copies: [String] = []) -> String? {
    guard let s = published, let file else { return nil }
    if s.folder == "" { return s.url }
    if s.page == file { return s.url }
    if let f = s.folder, !f.isEmpty, file.hasPrefix(f + "/") || copies.contains(f) { return s.url }
    return nil
  }
}

/// The list a publish yes would put online, with the website's sheet's lines (the app server's look,
/// drawn by cards.mjs publishWithPlan as the conversation's publish card is).
public struct SitePlan: Equatable, Sendable {
  public var card: PublishCard
  public var url: String
  public var count: Int
  /// The address already shows something: the yes says "again".
  public var again: Bool
  /// What the project's address shows now, when it shows anything.
  public var publishedURL: String?
  /// `{page}` or `{folder}`, as asked.
  public var selection: JSON

  public static func from(_ j: JSON, selection: JSON) -> SitePlan? {
    let n = j["items"].array.count
    let again = !j["published"].isNull
    let base: JSON = ["kind": "publish", "runtime": "cloud", "title": .string(PublishWords.title(again: again)), "lede": .string(PublishWords.lede(files: n)), "address": "", "heading": .null, "files": [], "yes": "", "no": .string(PublishWords.cancel), "always": false]
    guard let start = PublishCard(base), let card = Cards.withPlan(start, plan: j), card.fingerprint != nil else { return nil }
    return SitePlan(card: card, url: j["url"].str, count: n, again: again, publishedURL: j["published"]["url"].string, selection: selection)
  }
}

/// After the yes: where it is, whether the host shows it yet, whether it was there before.
public struct SiteDone: Equatable, Sendable {
  public var url: String
  public var live: Bool
  public var again: Bool
}

/// The website's words for the things (Things.tsx).
public enum MadeWords {
  public static let tab = "Made by Ola"
  public static let nothing = "Nothing yet."
  public static let sources = "Sources"
  public static let sourcesLede = "What Ola downloaded from the web to read. Ola did not make these."
  public static let elsewhere = "Also yours"
  public static let elsewhereLede = "Made for this work before Ola. Each one stays at its own address."
  public static let beingMade = "Being made"
  public static let open = "Open"
  public static let publish = "Publish"
  public static let published = "Published"

  /// "Ola · 3:04 pm · from rents.csv and leases.pdf" (Things.tsx byline).
  public static func byline(_ b: JSON, now: Date = Date()) -> String {
    let by: String
    switch b["madeBy"].str {
    case "bart": by = "Built by Bart with you"
    case "you": by = "Made by you with Ola"
    case "group": by = b["who"].string ?? "Made together"
    default: by = "Ola"
    }
    var parts = [by]
    if b["madeBy"].str != "bart", let w = isoDate(b["when"].str) { parts.append(when(w, now: now)) }
    let from = b["from"].array.compactMap(\.string)
    if !from.isEmpty { parts.append("from \(from.joined(separator: " and "))") }
    return parts.joined(separator: " \u{00B7} ")
  }

  /// "3:04 pm" today, "Dec 8" this year, "Dec 8, 2025" before (format.ts when).
  public static func when(_ d: Date, now: Date = Date()) -> String {
    let cal = Calendar.current
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US")
    if cal.isDate(d, inSameDayAs: now) {
      f.dateFormat = "h:mm a"
      return f.string(from: d).replacingOccurrences(of: "AM", with: "am").replacingOccurrences(of: "PM", with: "pm")
    }
    f.dateFormat = cal.component(.year, from: d) == cal.component(.year, from: now) ? "MMM d" : "MMM d, yyyy"
    return f.string(from: d)
  }

  static func isoDate(_ s: String) -> Date? {
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let d = f.date(from: s) { return d }
    f.formatOptions = [.withInternetDateTime]
    return f.date(from: s)
  }

  /// A source's line: "Downloaded Dec 2 · a web page" (Things.tsx Sources).
  public static func source(_ t: MadeThing, now: Date = Date()) -> String {
    let kind = t.format == "page" ? "a web page" : t.format == "PDF" ? "a PDF" : "a file"
    return "Downloaded " + (t.when.map { when($0, now: now) + " " } ?? "") + "\u{00B7} " + kind
  }

  /// A page's line: "One page · Public at sites.ola.cx/…", or private (Things.tsx Site).
  public static func site(_ t: MadeThing, published: String?) -> String {
    let n = t.pages ?? 1
    let count = n == 1 ? "One page" : "\(n) pages"
    if let published { return "\(count) \u{00B7} Public at \(short(published))" }
    return "\(count) \u{00B7} " + (t.visibility == "private" ? "Private: only the people in this project can open it. It is not on the public web." : "Public")
  }

  public static func short(_ u: String) -> String {
    u.replacingOccurrences(of: #"^https?://"#, with: "", options: .regularExpression)
  }

  /// The address as a person reads it (Things.tsx shortAddress).
  public static func shortAddress(_ u: URL) -> String {
    var s = short(u.absoluteString)
    if s.hasPrefix("www.") { s.removeFirst(4) }
    if s.hasSuffix("/") { s.removeLast() }
    return s
  }
}

/// The website's publish sheet, word for word (PublishSheet.tsx).
public enum PublishWords {
  public static func title(again: Bool) -> String { again ? "Publish again" : "Publish to the web" }
  public static func lede(files n: Int) -> String {
    n == 1
      ? "This file will be public: anyone with the address can open it, and search engines may find it. Nothing else in the project leaves Ola\u{2019}s computer."
      : "These files will be public: anyone with the address can open them, and search engines may find them. Nothing else in the project leaves Ola\u{2019}s computer."
  }
  public static let thisPage = "This page and what it uses"
  public static func everything(_ folder: String) -> String { "Everything in \(folder)/" }
  public static let looking = "Looking at the files and checking them for passwords and private data\u{2026}"
  public static let publishing = "Publishing\u{2026}"
  public static func done(_ d: SiteDone) -> String {
    (d.again ? "Published again. " : "Published. ") + "It is at \(MadeWords.short(d.url))" + (d.live ? "." : ". The host is still putting it up; it shows within a minute or two.")
  }
  public static let gone = "Taken down. The address now says nothing is published there."
  public static let unpublish = "Unpublish"
  public static let sure = "Yes, take it down now"
  public static let takingDown = "Taking it down\u{2026}"
  public static let cancel = "Cancel"
  public static let close = "Close"
  public static let failed = "That did not work. Nothing was published."
  public static let copy = "Copy Address"

  /// The folder a page is in, when it is in one ("reports" for reports/index.html).
  public static func folder(of page: String) -> String? {
    guard let i = page.lastIndex(of: "/") else { return nil }
    return String(page[..<i])
  }
}

// MARK: a cloud project's Settings (Settings.tsx, WebSetting.tsx)

/// One fallback as the app server describes it (hosted.mjs / claude.mjs info).
public struct CloudFallbackInfo: Equatable, Sendable {
  public var enabled: Bool
  public var configured: Bool
  public var canChange: Bool
  public var unavailable: String?
  public var provider: String?
  public var unit: String
  public var used: Double
  public var cap: Double
  public var reported: Bool

  public init(enabled: Bool = false, configured: Bool = false, canChange: Bool = false, unavailable: String? = nil, provider: String? = nil, unit: String = "usd", used: Double = 0, cap: Double = 0, reported: Bool = false) {
    self.enabled = enabled
    self.configured = configured
    self.canChange = canChange
    self.unavailable = unavailable
    self.provider = provider
    self.unit = unit
    self.used = used
    self.cap = cap
    self.reported = reported
  }

  init(_ j: JSON) {
    enabled = j["enabled"].bool == true
    configured = j["configured"].bool == true
    canChange = j["canChange"].bool == true
    unavailable = j["unavailable"].string
    provider = j["provider"].string
    unit = j["month"]["unit"].string ?? "usd"
    used = j["month"]["used"].double ?? 0
    cap = j["month"]["cap"].double ?? 0
    reported = j["month"]["reported"].bool == true
  }

  /// The switch can be pressed: the owner, and one that is off only where it can run.
  public var switchable: Bool { canChange && (enabled || configured) }

  /// "This month": "$0.03 of $20.00", or a share on Bart's subscription; "Not known just now."
  public var monthLine: String {
    guard reported else { return "Not known just now." }
    if unit == "usd" { return "\(SettingsWords.money(used)) of \(SettingsWords.money(cap))" }
    let pct = cap > 0 ? used / cap * 100 : 100
    return (pct > 0 && pct < 1 ? "Less than 1%" : "\(min(100, Int(pct.rounded())))%") + " of this month\u{2019}s share used"
  }
}

/// Web search and downloads (web.mjs settings).
public struct WebAccess: Equatable, Sendable {
  public var always: Bool
  public var changedBy: String?
  public var changedAt: Date?
  public var provider: String
  public init(always: Bool = false, changedBy: String? = nil, changedAt: Date? = nil, provider: String = "a search service") {
    self.always = always
    self.changedBy = changedBy
    self.changedAt = changedAt
    self.provider = provider
  }
  init(_ j: JSON) {
    always = j["always"].bool == true
    changedBy = j["changedBy"].string
    changedAt = j["changedAt"].string.flatMap(MadeWords.isoDate)
    provider = j["provider"].string ?? "a search service"
  }
}

/// The room the project takes on its machine (GET /api/disk).
public struct DiskUse: Equatable, Sendable {
  public var total: Int
  public var free: Int
  public var files: Int
  public var data: Int
  public var ola: Int
  public var uploaded: Int
  public var maxUpload: Int
  public init(total: Int, free: Int, files: Int, data: Int, ola: Int, uploaded: Int, maxUpload: Int) {
    self.total = total
    self.free = free
    self.files = files
    self.data = data
    self.ola = ola
    self.uploaded = uploaded
    self.maxUpload = maxUpload
  }
  init?(_ j: JSON) {
    guard let t = j["total"].int else { return nil }
    total = t
    free = j["free"].int ?? 0
    files = j["files"].int ?? 0
    data = j["data"].int ?? 0
    ola = j["ola"].int ?? 0
    uploaded = j["uploaded"].int ?? 0
    maxUpload = j["maxUpload"].int ?? 0
  }
  public var used: Int { files + data + ola }
}

/// A cloud project's Settings as the website's page shows them.
public struct ProjectSettings: Equatable, Sendable {
  public var hosted: CloudFallbackInfo
  public var claude: CloudFallbackInfo
  public var stretch: StretchMode
  public var stretchTo: Fallback
  /// The project's owner: the fallbacks and the stretch are theirs to change.
  public var owner: Bool
  public var web: WebAccess?
  /// Owners and members may change web search and downloads.
  public var canWrite: Bool
  /// nil: "Not known just now." (the computer is off, or it did not answer).
  public var disk: DiskUse?

  public init(hosted: CloudFallbackInfo = .init(), claude: CloudFallbackInfo = .init(), stretch: StretchMode = .suggest, stretchTo: Fallback = .hosted, owner: Bool = false, web: WebAccess? = nil, canWrite: Bool = false, disk: DiskUse? = nil) {
    self.hosted = hosted
    self.claude = claude
    self.stretch = stretch
    self.stretchTo = stretchTo
    self.owner = owner
    self.web = web
    self.canWrite = canWrite
    self.disk = disk
  }

  /// From GET /api/fallback, /api/settings and /api/disk (any of the last two may be missing).
  public init(fallback f: JSON, settings s: JSON?, disk d: JSON?) {
    hosted = CloudFallbackInfo(f["hosted"])
    claude = CloudFallbackInfo(f["claude"])
    stretch = StretchMode(rawValue: f["stretch"].str) ?? .suggest
    stretchTo = Fallback(rawValue: f["stretchTo"].str) ?? .hosted
    owner = f["canChange"].bool == true
    web = s.map { WebAccess($0["web"]) }
    canWrite = ["owner", "member"].contains(s?["role"].string ?? "")
    disk = d.flatMap(DiskUse.init)
  }

  public func info(_ f: Fallback) -> CloudFallbackInfo { f == .claude ? claude : hosted }

  /// The switches that are on, the hosted model first (Settings.tsx onList).
  public var on: [Fallback] { [Fallback.hosted, .claude].filter { info($0).enabled } }
  /// Either is set up on this machine: the stretch choice is shown.
  public var setUp: Bool { claude.configured || hosted.configured }
  /// The stretch choices offered: Hand it over only while a switch is on.
  public var stretchChoices: [StretchMode] { StretchMode.allCases.filter { $0 != .handover || !on.isEmpty } }
  /// The choice shown: Hand it over with every switch off reads as Suggest.
  public var shownStretch: StretchMode { stretch == .handover && on.isEmpty ? .suggest : stretch }
  public var provider: String { hosted.provider ?? "an outside company" }

  /// Where a request handed over goes, in words (Settings.tsx handTo).
  public var handTo: String {
    let to = on.contains(stretchTo) ? stretchTo : on.first
    return to == .claude ? "Claude" : "the hosted open model at \(provider)"
  }
}

/// The website's Settings words, word for word.
public enum SettingsWords {
  public static func money(_ n: Double) -> String { "$" + String(format: "%.2f", n) }

  public static let hostedName = "Fallback to a hosted open model"
  public static let claudeName = "Fallback to Claude"
  public static func say(_ f: Fallback, on: Bool, provider: String) -> String {
    if !on { return "Off. Everything you ask is done by Ola, on this machine." }
    return f == .claude ? "On. You can hand a request to Claude, which runs outside this machine." : "On. You can hand a request to an open model at \(provider), which runs outside this machine."
  }
  public static let ownerOnly = "Only the project\u{2019}s owner can turn this on or off."
  public static let thisMonth = "This month"
  public static let whenUsed = "When the month\u{2019}s share is used"
  public static func whenUsedText(_ f: Fallback) -> String {
    f == .claude ? "Claude stops taking requests from this project until the first of next month. Ola keeps working." : "The hosted open model stops taking requests from this project until the first of next month. Ola keeps working."
  }
  public static let whatLeaves = "What leaves this machine"
  public static func whatLeavesText(_ f: Fallback, provider: String) -> String {
    f == .claude
      ? "Only for a request handed to Claude: the request, and the parts of your files Claude reads to answer it. Each one is marked \u{201C}Claude, outside this machine\u{201D}."
      : "Only for a request handed to it: the request, this conversation so far, and the parts of your files it reads, to \(provider). Each one is marked \u{201C}Hosted open model, outside this machine\u{201D}."
  }
  public static func confirmTitle(_ f: Fallback) -> String { f == .claude ? "Turn on Fallback to Claude?" : "Turn on Fallback to a hosted open model?" }
  public static let claudeConsent = "When this is on, you can hand a request to Claude Code, run with Anthropic\u{2019}s Claude. Your request, and the parts of your files Claude reads to answer it, leave this machine and go to Anthropic. It is off unless you turn it on. Every use is marked, and you can turn it off at any time."
  public static func hostedConsent(_ provider: String) -> String {
    "When this is on, you can hand a request to an open model that runs at \(provider), an outside company, instead of on this machine. Your request, and the parts of your files Ola reads to answer it, leave this machine and go to \(provider). It is off unless you turn it on. Every use is marked, and you can turn it off at any time."
  }
  public static func consent(_ f: Fallback, provider: String) -> String { f == .claude ? claudeConsent : hostedConsent(provider) }
  public static let turnOn = "Turn it on"
  public static let notNow = "Not now"

  public static let stretch = "When a request looks like a stretch"
  public static func stretchHint(_ m: StretchMode, handTo: String) -> String {
    switch m {
    case .suggest: "Ola says so in the conversation, and you choose: hand it over this once, always, or not now."
    case .handover: "The request goes to \(handTo), marked, with one sentence of why."
    case .never: "Ola keeps working on its own and never asks."
    }
  }
  public static let whereItGoes = "Where it goes"
  public static func goesTo(_ f: Fallback) -> String { f == .claude ? "Claude" : "The hosted open model" }

  public static let webName = "Search and download without asking"
  public static func webSay(_ w: WebAccess, now: Date = Date()) -> String {
    guard w.always else { return "Off. Ola asks before each web search or download. When it asks, you can allow it once or say Always in this project." }
    let who = w.changedBy.map { "\($0) chose this" } ?? "Chosen"
    let at = w.changedAt.map { " " + MadeWords.when($0, now: now) } ?? ""
    return "On. Ola may search the web and download documents for this project without asking. \(who)\(at). Every search and download still shows in the conversation."
  }
  public static let webWho = "Owners and members of this project can change this."
  public static func webFacts(_ w: WebAccess) -> [(String, String)] {
    [
      ("What leaves this machine", "The words of a search, sent to \(w.provider). For a download, a request for that one address. To look up a paper, the reference, sent to Crossref and Unpaywall. Nothing from your files is sent."),
      ("What Ola keeps", "Each document it downloads, under Files in sources, and in Data with its address and the date, so it can cite it."),
      ("What is written down", "That a search or download happened, and the site\u{2019}s name. Never the words you searched for."),
    ]
  }

  public static let room = "Room for this project"
  public static let roomUnknown = "Not known just now."
  public static func roomLine(_ d: DiskUse) -> String { "\(CloudFiles.bytes(d.used)) used of \(CloudFiles.bytes(d.total)). \(CloudFiles.bytes(d.free)) free." }
  public static func roomFacts(_ d: DiskUse) -> [(String, String)] {
    [
      ("Files", "\(CloudFiles.bytes(d.files)), of which you uploaded \(CloudFiles.bytes(d.uploaded))"),
      ("Data", "\(CloudFiles.bytes(d.data)): the project\u{2019}s database, with the text of every document"),
      ("Ola\u{2019}s own notes", "\(CloudFiles.bytes(d.ola)): conversations, pages it has shown you, unfinished uploads"),
      ("Largest upload", "\(CloudFiles.bytes(d.maxUpload)) at once; a large file goes in pieces and can carry on after a dropped connection"),
    ]
  }

  public static let failed = "The change did not reach Ola\u{2019}s computer. Nothing was changed."
  public static let loading = "Loading the settings\u{2026}"
}

extension OpenCodeClient {
  /// Made by Ola, its sources and the links elsewhere (the website's GET /api/project). A look.
  public func projectMade() async throws -> MadeList {
    guard config.account else { return MadeList() }
    return MadeList(try await json("GET", "/project/api/project"))
  }

  /// What of the project is published, and whether this person may publish (GET /api/site). A look.
  public func siteStatus() async throws -> SiteStatus {
    guard config.account else { return SiteStatus() }
    return SiteStatus(try await json("GET", "/project/api/site"))
  }

  /// The owner's yes for exactly the list shown (POST /api/site/publish).
  public func publishSite(_ plan: SitePlan) async throws -> SiteDone {
    guard config.account, let fp = plan.card.fingerprint else { throw OlaError.badReply("only in a cloud project") }
    var body = plan.selection.object
    body["fingerprint"] = .string(fp)
    body["confirm"] = .bool(true)
    let j = try await json("POST", "/project/api/site/publish", body: .object(body), look: false)
    return SiteDone(url: j["url"].string ?? plan.url, live: j["live"].bool ?? true, again: j["again"].bool == true)
  }

  /// Unpublish: what the project has on the web is taken down (POST /api/site/unpublish).
  public func unpublishSite() async throws {
    guard config.account else { throw OlaError.badReply("only in a cloud project") }
    try await send("POST", "/project/api/site/unpublish", body: [:], look: false)
  }

  /// The project's Settings: the fallbacks and the stretch, web search, the room (looks). The room
  /// is not known while the computer is off; a missing part is left out, never guessed.
  public func projectSettings() async throws -> ProjectSettings {
    guard config.account else { throw OlaError.badReply("only in a cloud project") }
    let f = try await json("GET", "/project/api/fallback")
    let s = try? await json("GET", "/project/api/settings")
    let d = try? await json("GET", "/project/api/disk")
    return ProjectSettings(fallback: f, settings: s, disk: d)
  }

  /// Turns one fallback on (with the consent the person read) or off (POST /api/hosted|claude/settings).
  public func setFallback(_ f: Fallback, on: Bool) async throws {
    let body: JSON = on ? ["enabled": true, "consent": true] : ["enabled": false]
    try await send("POST", f == .claude ? "/project/api/claude/settings" : "/project/api/hosted/settings", body: body, look: false)
  }

  /// "When a request looks like a stretch" and where it goes (POST /api/fallback/settings).
  public func setStretch(_ m: StretchMode? = nil, to f: Fallback? = nil) async throws {
    var body: [String: JSON] = [:]
    if let m { body["stretch"] = .string(m.rawValue) }
    if let f { body["stretchTo"] = .string(f.rawValue) }
    try await send("POST", "/project/api/fallback/settings", body: .object(body), look: false)
  }

  /// "Search and download without asking" (POST /api/settings/web).
  public func setWebAlways(_ on: Bool) async throws {
    try await send("POST", "/project/api/settings/web", body: ["always": .bool(on)], look: false)
  }
}
