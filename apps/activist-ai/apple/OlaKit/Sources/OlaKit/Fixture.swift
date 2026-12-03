import Foundation
import CoreGraphics
import ImageIO

/// Made-up sessions for screenshots and previews (the `-OlaFixture <name>` launch argument).
/// Everything here is invented: people, numbers, files.
public struct Fixture: Sendable {
  public var connection: OlaStore.Connection = .open
  public var sessions: [SessionInfo]
  public var running: Set<String> = []
  public var unseen: Set<String> = []
  public var conversations: [String: Conversation] = [:]
  public var models: [ModelInfo] = [ModelInfo(providerID: "ola", modelID: "general", name: "General")]
  public var files: [String: [FileEntry]] = [:]
  public var selected: String?
  public var claudeOn = false
  /// The hosted open model, set up and on (the provider's name), and the card on screen.
  public var hostedOn = false
  public var hostedProvider: String?
  public var suggestion: StretchSuggestion?
  /// The last reply's first line per session, for the sessions list.
  public var previews: [String: String] = [
    "s1": "48 people answered, and 31 of them want to keep volunteering next spring.",
    "s2": "The page is ready in court-watch/index.html.",
    "s3": "I listed 64 terms with a plain definition for each.",
    "s4": "All 212 dates now use the same format.",
    "s5": "The second draft is shorter and keeps every promise.",
  ]
  /// Made-up file contents, for the pictures shown inline.
  public var fileData: [String: Data] = [:]
  /// The cloud's list of when each file Ola made last changed (OLA-569).
  public var fileTimes: [String: Date] = [:]
  /// A cloud project's earlier turns, loaded above the conversation (OLA-598).
  public var earlier: [Turn] = []

  static let dir = "/Users/admin/ola-bart"
  static let t0 = Date(timeIntervalSince1970: 1_794_870_000)

  static func t(_ s: Double) -> Date { t0.addingTimeInterval(s) }

  static let sessionList: [SessionInfo] = [
    SessionInfo(id: "s1", title: "Volunteer survey totals", created: t(-600), updated: t(110), directory: dir),
    SessionInfo(id: "s2", title: "Court-watch page, first draft", created: t(-90_000), updated: t(-3_000), directory: dir),
    SessionInfo(id: "s3", title: "Glossary of crop terms", created: t(-200_000), updated: t(-86_000), directory: dir),
    SessionInfo(id: "s4", title: "Clean up the hearing dates", created: t(-400_000), updated: t(-300_000), directory: dir),
    SessionInfo(id: "s5", title: "Compare two drafts of the letter", created: t(-700_000), updated: t(-600_000), directory: dir),
  ]

  static let projectFiles: [FileEntry] = [
    FileEntry(path: "court-watch/", isDirectory: true),
    FileEntry(path: "check.py", isDirectory: false),
    FileEntry(path: "survey.csv", isDirectory: false),
    FileEntry(path: "summary.md", isDirectory: false),
    FileEntry(path: "totals.py", isDirectory: false),
  ]

  static let answer = """
  **48 people answered, and 31 of them want to keep volunteering next spring.** I dropped 8 rows that \
  were exact repeats, so the totals below count each person once.

  | City | People | Hours |
  |---|---:|---:|
  | Oakland | 21 | 164 |
  | Fresno | 15 | 98 |
  | Stockton | 12 | 71 |

  Two things to know before you use these numbers:

  - Three people left the hours blank. I counted them as people but not as hours.
  - "Stockton" was also spelled "Stokton" four times; I treated those as the same city.

  The program that made the totals is in `totals.py`. To run it again on a new export:

  ```python
  python3 totals.py survey.csv --out summary.md
  ```
  """

  static func doneTurn() -> Turn {
    Turn(id: "u1", request: "Go through survey.csv and tell me how many people want to keep volunteering, by city. Write it up in summary.md.", at: t(0), status: .done, steps: [
      Step(id: "c1", tool: "glob", words: Words(icon: .look, verb: "Looked through", object: "the project folder"), result: "4 files", status: .done, input: "{\n  \"pattern\" : \"*\"\n}", output: "survey.csv\ncheck.py", started: t(2), ended: t(3)),
      Step(id: "c2", tool: "read", words: Words(icon: .read, verb: "Read", object: "survey.csv"), result: "57 lines", status: .done, input: "{\n  \"path\" : \"survey.csv\"\n}", started: t(4), ended: t(5)),
      Step(id: "c3", tool: "shell", words: Words(icon: .run, verb: "Ran a short program", object: ""), status: .failed, error: "The program stopped with an error (exit code 1).", input: "python3 -c \"import csv; print(len(list(csv.reader(open('survey.csv')))))\"", output: "Traceback (most recent call last):\n  UnicodeDecodeError: 'utf-8' codec can't decode byte 0xe9", started: t(8), ended: t(10)),
      Step(id: "c4", tool: "write", words: Words(icon: .write, verb: "Wrote", object: "totals.py"), status: .done, input: "{\n  \"path\" : \"totals.py\"\n}", started: t(30), ended: t(41)),
      Step(id: "c5", tool: "shell", words: Words(icon: .run, verb: "Ran", object: "totals.py"), result: "printed 48 people, 31 yes", status: .done, input: "python3 totals.py survey.csv --out summary.md", output: "48 people, 31 yes", started: t(60), ended: t(62)),
      Step(id: "c6", tool: "write", words: Words(icon: .write, verb: "Wrote", object: "summary.md"), status: .done, input: "{\n  \"path\" : \"summary.md\"\n}", started: t(80), ended: t(96)),
    ], answer: answer, notes: ["The file is not UTF-8. I will read it as Latin-1 and try again."], ended: t(108))
  }

  static func workingTurn() -> Turn {
    Turn(id: "u2", request: "Now make a small chart of hours by city and save it as chart.html.", at: t(200), status: .working, steps: [
      Step(id: "d1", tool: "read", words: Words(icon: .read, verb: "Read", object: "summary.md"), result: "18 lines", status: .done, started: t(203), ended: t(204)),
      Step(id: "d2", tool: "write", words: Words(icon: .write, verb: "Wrote", object: "chart.html"), status: .waiting, input: "{\n  \"path\" : \"chart.html\"\n}", started: t(210)),
    ], notes: [])
  }

  static let pendingApproval = Approval(id: "p1", sessionID: "s1", action: "edit", title: "Ola wants to write a file", items: [
    ApprovalItem(label: "Make a new file: chart.html", detail: "@@ -0,0 +1,24 @@\n+<!doctype html>\n+<title>Hours by city</title>\n+<style>body { font: 15px system-ui; }</style>\n+<svg viewBox=\"0 0 320 120\">\n+  <rect x=\"0\" y=\"10\" width=\"164\" height=\"24\"/>\n+  <rect x=\"0\" y=\"46\" width=\"98\" height=\"24\"/>\n+  <rect x=\"0\" y=\"82\" width=\"71\" height=\"24\"/>\n+</svg>", isCommand: false),
  ], stepID: "d2")

  /// A finished session, open on the Mac.
  public static var main: Fixture {
    var f = Fixture(sessions: sessionList)
    f.conversations["s1"] = Conversation(sessionID: "s1", directory: dir, turns: [doneTurn()])
    f.unseen = ["s3"]
    f.running = ["s2"]
    f.files[""] = projectFiles
    f.selected = "s1"
    return f
  }

  /// The same session, now working, with an approval waiting.
  public static var approval: Fixture {
    var f = main
    f.conversations["s1"] = Conversation(sessionID: "s1", directory: dir, turns: [doneTurn(), workingTurn()], approval: pendingApproval)
    f.running = ["s1", "s2"]
    return f
  }

  /// A new, empty session.
  public static var empty: Fixture {
    var f = main
    f.selected = nil
    return f
  }

  /// The machine does not answer.
  public static var unreachable: Fixture {
    var f = main
    f.connection = .lost(since: t(-40), why: "Could not connect to the server.")
    return f
  }

  /// Reactions on Bart's messages: ✅ (finished, no marker), a Claude turn, 🙏 for a thank-you
  /// (no reply at all), and 👀 on the one that is running.
  public static var reactions: Fixture {
    var f = main
    var first = doneTurn()
    first.answer = "[[ola:react done]]\n" + answer
    let claude = Turn(id: "c1", request: "Add a line for Fresno's average hours per person.", at: t(140), status: .done, steps: [
      Step(id: "k1", tool: "read", words: Words(icon: .read, verb: "Read", object: "summary.md"), result: "18 lines", status: .done, started: t(142), ended: t(143)),
      Step(id: "k2", tool: "edit", words: Words(icon: .change, verb: "Changed", object: "summary.md"), status: .done, started: t(150), ended: t(152)),
    ], answer: "Fresno's 15 people gave 98 hours, about **6.5 hours each**. I added that line under the table in `summary.md`.", ended: t(160), engine: .claude)
    let thanks = Turn(id: "u3", request: "This is great, thank you!", at: t(200), status: .done, answer: "[[ola:react thanks]]", ended: t(203))
    var working = workingTurn()
    working.id = "u4"
    working.at = t(260)
    f.conversations["s1"] = Conversation(sessionID: "s1", directory: dir, turns: [first, claude, thanks, working])
    f.running = ["s1"]
    f.claudeOn = true
    return f
  }

  static let catSVG = """
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#f6e9cf"/>\
  <circle cx="160" cy="120" r="56" fill="#2b3a6e"/><polygon points="112,86 124,40 146,74" fill="#2b3a6e"/><polygon points="208,86 196,40 174,74" fill="#2b3a6e"/>\
  <circle cx="140" cy="112" r="8" fill="#f5efe4"/><circle cx="180" cy="112" r="8" fill="#f5efe4"/><path d="M150 138 q10 10 20 0" stroke="#e8704a" stroke-width="4" fill="none"/>\
  <path d="M60 170 q20 -30 40 0 M220 170 q20 -30 40 0" stroke="#e9b44c" stroke-width="5" fill="none"/></svg>
  """

  /// What a run delivered: two pictures inline (a PNG chart and an SVG drawing), then a page, a
  /// table and the deployed site as View items.
  public static var results: Fixture {
    var f = main
    let t = Turn(id: "r1", request: "Draw the hours by city as a chart, draw a dancing cat for the page, and deploy it.", at: t(300), status: .done, steps: [
      Step(id: "v1", tool: "write", words: Words(icon: .write, verb: "Wrote", object: "chart.png"), status: .done, started: t(301), ended: t(302)),
      Step(id: "v2", tool: "write", words: Words(icon: .write, verb: "Wrote", object: "cat.svg"), status: .done, started: t(303), ended: t(304)),
      Step(id: "v3", tool: "write", words: Words(icon: .write, verb: "Wrote", object: "site/index.html"), status: .done, started: t(305), ended: t(306)),
      Step(id: "v4", tool: "edit", words: Words(icon: .change, verb: "Changed", object: "totals.csv"), status: .done, started: t(307), ended: t(308)),
      Step(id: "v5", tool: "shell", words: Words(icon: .run, verb: "Ran", object: "npx"), result: "4 lines of output", status: .done, input: "npx vercel deploy --prod --yes", output: "Production: https://dancing-cat.vercel.app [4s]", started: t(309), ended: t(330)),
    ], answer: "[[ola:react done]]\nThe chart and the cat are in the project, and the page is live.", ended: t(331))
    f.conversations["s1"] = Conversation(sessionID: "s1", directory: dir, turns: [t])
    f.running = []
    f.fileData = ["cat.svg": Data(catSVG.utf8), "chart.png": chartPNG()]
    return f
  }

  /// A small bar chart drawn with Core Graphics, as PNG.
  static func chartPNG() -> Data {
    let w = 640, h = 360
    guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return Data() }
    ctx.setFillColor(CGColor(red: 0.97, green: 0.94, blue: 0.89, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
    let bars: [(Double, CGColor)] = [(164, CGColor(red: 0.17, green: 0.23, blue: 0.43, alpha: 1)), (98, CGColor(red: 0.91, green: 0.71, blue: 0.30, alpha: 1)), (71, CGColor(red: 0.91, green: 0.44, blue: 0.29, alpha: 1))]
    for (i, b) in bars.enumerated() {
      ctx.setFillColor(b.1)
      ctx.fill(CGRect(x: 80 + i * 180, y: 40, width: 120, height: Int(b.0 * 1.7)))
    }
    guard let img = ctx.makeImage() else { return Data() }
    let out = NSMutableData()
    guard let dest = CGImageDestinationCreateWithData(out, "public.png" as CFString, 1, nil) else { return Data() }
    CGImageDestinationAddImage(dest, img, nil)
    CGImageDestinationFinalize(dest)
    return out as Data
  }

  /// Both fallbacks: an Ola reply, the same request answered by the hosted open model, one by
  /// Claude, and the stretch card for a long build Ola has not started on.
  public static var fallbacks: Fixture {
    var f = main
    let ola = Turn(id: "f1", request: "How many people in survey.csv want to keep volunteering?", at: t(0), status: .done, steps: [
      Step(id: "g1", tool: "read", words: Words(icon: .read, verb: "Read", object: "survey.csv"), result: "57 lines", status: .done, started: t(2), ended: t(3)),
    ], answer: "[[ola:react done]]\n**31 of the 48 people** want to keep volunteering next spring.", ended: t(9))
    let hosted = Turn(id: "f2", request: "Read all of minutes-2019-2026.txt and list every promise the board made, with the date.", at: t(60), status: .done, steps: [
      Step(id: "h1", tool: "read", words: Words(icon: .read, verb: "Read", object: "minutes-2019-2026.txt"), result: "41,280 lines", status: .done, started: t(62), ended: t(70)),
      Step(id: "h2", tool: "write", words: Words(icon: .write, verb: "Wrote", object: "promises.md"), status: .done, started: t(150), ended: t(152)),
    ], answer: "[[ola:react done]]\nThe board made **23 promises** in those years; 9 were kept by their own date. The list, with dates and the meeting each came from, is in `promises.md`.", ended: t(160), engine: .hosted)
    let claude = Turn(id: "f3", request: "Turn promises.md into a one-page handout.", at: t(220), status: .done, steps: [
      Step(id: "k1", tool: "read", words: Words(icon: .read, verb: "Read", object: "promises.md"), result: "31 lines", status: .done, started: t(222), ended: t(223)),
      Step(id: "k2", tool: "write", words: Words(icon: .write, verb: "Wrote", object: "handout.html"), status: .done, started: t(230), ended: t(236)),
    ], answer: "[[ola:react done]]\nThe handout is in `handout.html`: the 23 promises in a table, the 14 not kept in bold.", ended: t(240), engine: .claude)
    f.conversations["s1"] = Conversation(sessionID: "s1", directory: dir, turns: [ola, hosted, claude])
    f.running = []
    f.claudeOn = true
    f.hostedOn = true
    f.hostedProvider = "Made-up Cloud"
    let build = "Build the tenants' union site: 1. a home page 2. a page per building 3. the survey results 4. a sign-up form 5. a calendar 6. a map 7. a page of rights 8. a contact page"
    f.suggestion = StretchSuggestion(id: "st1", sessionID: "s1", request: build, reason: .longBuild, target: .hosted, offers: [.hosted, .claude], turnID: nil)
    return f
  }

  /// A cloud project with three sessions shown as its one conversation (OLA-598): the session used
  /// last ("s1") with its turn, and above it, already scrolled to, the turns of the two older ones.
  public static var oneConversation: Fixture {
    var f = main
    f.sessions = [
      SessionInfo(id: "s1", title: "Volunteer survey totals", created: t(-600), updated: t(110), directory: dir),
      SessionInfo(id: "s2", title: "Court-watch page, first draft", created: t(-90_000), updated: t(-3_000), directory: dir),
      SessionInfo(id: "s3", title: "Glossary of crop terms", created: t(-200_000), updated: t(-86_000), directory: dir),
    ]
    f.unseen = []
    f.running = []
    f.earlier = [
      Turn(id: "e1", request: "Make a glossary of the crop terms in the grant report, with a plain definition for each.", at: t(-200_000), status: .done, steps: [
        Step(id: "e1a", tool: "read", words: Words(icon: .read, verb: "Read", object: "grant-report.md"), result: "212 lines", status: .done, started: t(-199_990), ended: t(-199_989)),
        Step(id: "e1b", tool: "write", words: Words(icon: .write, verb: "Wrote", object: "glossary.md"), status: .done, started: t(-199_950), ended: t(-199_940)),
      ], answer: "[[ola:react done]]\nI listed 64 terms with a plain definition for each, in `glossary.md`.", ended: t(-199_930)),
      Turn(id: "e2", request: "Draft a one-page court-watch page: what we watch, when, and how to join.", at: t(-90_000), status: .done, steps: [
        Step(id: "e2a", tool: "write", words: Words(icon: .write, verb: "Wrote", object: "court-watch/index.html"), status: .done, started: t(-89_980), ended: t(-89_960)),
      ], answer: "[[ola:react done]]\nThe page is ready in `court-watch/index.html`: three short sections and a sign-up link.", ended: t(-89_950)),
    ]
    return f
  }

  public static func named(_ name: String) -> Fixture {
    switch name {
    case "one-conversation": return oneConversation
    case "fallbacks": return fallbacks
    case "ask-claude":
      // Bart, 2026-11-17: "hey can you use claude code for this next thing?": the Claude card.
      var f = fallbacks
      var s = StretchSuggestion(id: "st2", sessionID: "s1", request: "hey can you use claude code for this next thing?", reason: .asked, target: .claude, offers: [.claude], turnID: nil)
      s.nextOnly = true
      f.suggestion = s
      return f
    case "results": return results
    case "pictures": return pictures
    case "pictures-more": return picturesMore
    case "pictures-cloud": return picturesCloud
    case "reactions": return reactions
    case "approval": return approval
    case "publish":
      // A cloud publish once the front desk has looked at the files (OLA-325): the website's lines.
      var f = approval
      var c = f.conversations["s1"]!
      var a = Approval(.object(["id": "per_pub", "sessionID": "s1", "action": "shell", "resources": ["ola-publish site --files index.html,fonts/Bowlby.woff2,photo.jpg"]]), dir: dir, cloudProject: "tenants")
      let plan: JSON = ["url": "https://sites.ola.cx/tenants/", "items": [["as": "index.html", "size": 4200], ["as": "fonts/Bowlby.woff2", "size": 31000], ["as": "photo.jpg", "size": 1250000, "uploaded": true]], "total": 1285200, "leftOut": [".ola-notes.md"], "warnings": [], "acceptableUse": "Publish only what your group may share: no one\u{2019}s private details, nothing you do not have the rights to. Ola takes down pages that break this.", "fingerprint": "ab12", "published": false]
      a.card = a.card.flatMap { Cards.withPlan($0, plan: plan) }
      c.approval = a
      f.conversations["s1"] = c
      return f
    case "question":
      // Ola asks which words the page should carry (OLA-301), with three choices.
      var f = approval
      var c = f.conversations["s1"]!
      c.approval = nil
      c.question = Question(id: "frm_1", sessionID: "s1", fields: [Question.Field(key: "q0", title: "Page", text: "What should the page say?", options: [
        Question.Option(value: "Bart", label: "Bart", description: "Just the name, large"),
        Question.Option(value: "Hello, Bart", label: "Hello, Bart"),
        Question.Option(value: "Bart's page", label: "Bart\u{2019}s page", description: "A title with a short line under it"),
      ])])
      f.conversations["s1"] = c
      return f
    case "empty": return empty
    case "unreachable": return unreachable
    case "empty-list":
      var f = Fixture(sessions: [])
      f.selected = nil
      return f
    case "notset":
      var f = Fixture(sessions: [])
      f.connection = .notSetUp
      return f
    default: return main
    }
  }
}
