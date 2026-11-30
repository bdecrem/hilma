import XCTest
@testable import OlaKit

/// OLA-569: which pictures a turn shows inline under its answer.
final class TurnPicturesTests: XCTestCase {
  let t0 = Date(timeIntervalSince1970: 1_794_870_000)

  func write(_ path: String, _ id: String, status: Step.Status = .done, icon: StepIcon = .write) -> Step {
    Step(id: id, tool: icon == .write ? "write" : "edit", words: Words(icon: icon, verb: "Wrote", object: path), status: status, started: t0)
  }

  func turn(_ steps: [Step], changed: [String]? = nil, running: Bool = false) -> Turn {
    var t = Turn(id: "t", request: "chart it", at: t0, status: running ? .working : .done, steps: steps, answer: "Done.", ended: running ? nil : t0.addingTimeInterval(60))
    t.changed = changed
    return t
  }

  func testOnlyPicturesOfThisTurn() {
    let t = turn([write("charts/a.png", "1"), write("notes.md", "2"), write("table.csv", "3"), write("page.html", "4"), write("photo.JPG", "5"), write("x.heic", "6")])
    XCTAssertEqual(TurnPictures.pick(t).shown.map(\.target), ["charts/a.png", "photo.JPG", "x.heic"])
    XCTAssertEqual(TurnPictures.pick(t).more, [])
  }

  func testDotFoldersNeverShow() {
    let t = turn([write(".shots/check.png", "1"), write("a/.cache/b.png", "2"), write(".hidden.png", "3"), write("ok.gif", "4")])
    XCTAssertEqual(TurnPictures.pick(t).shown.map(\.target), ["ok.gif"])
    XCTAssertFalse(TurnPictures.isPicture("/abs/a.png"))
    XCTAssertFalse(TurnPictures.isPicture("https://x.y/a.png"))
  }

  func testPNGOverSVGOfTheSameName() {
    let t = turn([], changed: ["charts/trust.svg", "charts/trust.png", "charts/trust.csv", "drawing.svg"])
    XCTAssertEqual(TurnPictures.pick(t).shown.map(\.target), ["charts/trust.png", "drawing.svg"])
  }

  func testShellMadeFilesFromTheRecord() {
    // The chart skill draws with a shell command: only the record knows (On this Mac).
    let t = turn([], changed: ["charts/t.png", "charts/t.svg", "charts/t.csv", ".shots/look.png"])
    XCTAssertEqual(TurnPictures.pick(t).shown.map(\.target), ["charts/t.png"])
  }

  func testCapOfThreeAndTheRest() {
    let t = turn((1...5).map { write("c\($0).png", "\($0)") } + [write("notes.md", "9")])
    let p = TurnPictures.pick(t)
    XCTAssertEqual(p.shown.map(\.target), ["c1.png", "c2.png", "c3.png"])
    XCTAssertEqual(p.more.map(\.target), ["c4.png", "c5.png"])
    XCTAssertEqual(TurnPictures.moreWords(2), "and 2 more pictures")
    XCTAssertEqual(TurnPictures.moreWords(1), "and 1 more picture")
    // Closed: the rows keep everything not drawn; open: the two join the pictures.
    XCTAssertEqual(TurnPictures.rows(t, pick: p, expanded: false).map(\.target), ["c4.png", "c5.png", "notes.md"])
    XCTAssertEqual(TurnPictures.rows(t, pick: p, expanded: true).map(\.target), ["notes.md"])
  }

  func testMoreFromTheRecordGetRows() {
    let t = turn([], changed: (1...4).map { "r\($0).png" })
    let p = TurnPictures.pick(t)
    XCTAssertEqual(TurnPictures.rows(t, pick: p, expanded: false).map(\.target), ["r4.png"])
  }

  func testWhileRunningAPictureShowsOnceItsStepIsDone() {
    let t = turn([write("a.png", "1"), write("b.png", "2", status: .running)], running: true)
    XCTAssertEqual(TurnPictures.pick(t).shown.map(\.target), ["a.png"])
  }

  func testChangedFileCounts() {
    let t = turn([write("a.webp", "1", icon: .change)])
    XCTAssertEqual(TurnPictures.pick(t).shown.map(\.target), ["a.webp"])
  }

  func testCloudFilesByTime() {
    let first = turn([])
    var second = turn([])
    second.at = t0.addingTimeInterval(120)
    second.ended = t0.addingTimeInterval(180)
    let times: [String: Date] = [
      "charts/a.png": t0.addingTimeInterval(30),
      "charts/a.svg": t0.addingTimeInterval(30),
      "late.png": t0.addingTimeInterval(150),
      "old.png": t0.addingTimeInterval(-600),
    ]
    let a = TurnPictures.madeDuring(times, turn: first, next: second.at)
    XCTAssertEqual(a, ["charts/a.png", "charts/a.svg"])
    XCTAssertEqual(TurnPictures.pick(first, also: a).shown.map(\.target), ["charts/a.png"])
    XCTAssertEqual(TurnPictures.madeDuring(times, turn: second, next: nil), ["late.png"])
    // A running turn waits for its end (the list is read when it ends).
    XCTAssertEqual(TurnPictures.madeDuring(times, turn: turn([], running: true), next: nil), [])
  }

  func testFixtures() {
    let p = Fixture.pictures.conversations["s1"]!.turns[0]
    XCTAssertEqual(TurnPictures.pick(p).shown.map(\.target), ["charts/trust-by-age.png"])
    XCTAssertFalse(Fixture.pictures.fileData["charts/trust-by-age.png"]!.isEmpty)
    let c = Fixture.picturesCloud
    let ct = c.conversations["s1"]!.turns[0]
    XCTAssertEqual(TurnPictures.pick(ct, also: TurnPictures.madeDuring(c.fileTimes, turn: ct, next: nil)).shown.map(\.target), ["charts/trust-by-age.png"])
  }
}
