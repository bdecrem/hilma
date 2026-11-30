import Foundation

/// Which pictures a turn shows inline, under its answer (OLA-569). Only files THIS turn made or
/// changed, and only pictures; the views draw what this returns and nothing else.
///
/// Where a turn's files come from, in the order they were made:
/// 1. its own write and change steps (as soon as each step is done, so while it is still running);
/// 2. the project's record of who changed which file (`Turn.changed`, On this Mac: a chart drawn by a
///    shell command is there, once the turn ended);
/// 3. `also`: files the caller knows this turn made (the cloud: the project's file list, by the time
///    each file last changed, `madeDuring`).
public enum TurnPictures {
  /// How many pictures show inline; the rest wait behind "and N more pictures".
  public static let limit = 3
  public static let extensions: Set<String> = ["png", "jpg", "jpeg", "gif", "webp", "heic", "svg"]

  public struct Pick: Equatable, Sendable {
    /// Shown inline, at most `limit`.
    public var shown: [ResultItem]
    /// The pictures past the limit: "and 2 more pictures" shows them too.
    public var more: [ResultItem]
    public init(shown: [ResultItem] = [], more: [ResultItem] = []) { self.shown = shown; self.more = more }
  }

  /// A picture a person may see inline: a relative path, a picture's extension, and no folder (or
  /// file) whose name starts with "." (Ola's own working pictures, `.shots/`).
  public static func isPicture(_ path: String) -> Bool {
    guard !path.isEmpty, !path.hasPrefix("/"), !path.contains("://") else { return false }
    let parts = path.split(separator: "/")
    guard !parts.isEmpty, !parts.contains(where: { $0.hasPrefix(".") }) else { return false }
    return extensions.contains((path as NSString).pathExtension.lowercased())
  }

  public static func pick(_ turn: Turn, also: [String] = []) -> Pick {
    let fromSteps = ResultItem.derive(turn).filter { $0.kind != .site }.map(\.target)
    var seen = Set<String>()
    let paths = (fromSteps + (turn.changed ?? []) + also).filter { isPicture($0) && seen.insert($0).inserted }
    // A PNG (or any picture that is not SVG) and an SVG of the same name made in one turn: the chart
    // skill saves both; one picture shows, not the same chart twice.
    let raster = Set(paths.filter { !isSVG($0) }.map(base))
    let pictures = paths.filter { !isSVG($0) || !raster.contains(base($0)) }.map { ResultItem(kind: .image, target: $0) }
    return Pick(shown: Array(pictures.prefix(limit)), more: Array(pictures.dropFirst(limit)))
  }

  /// The rows under the pictures: what the run made, as before, less what is drawn inline. A picture
  /// past the limit that only the record or the file list knows gets a row too, so it can be opened.
  public static func rows(_ turn: Turn, pick: Pick, expanded: Bool) -> [ResultItem] {
    let inline = Set((expanded ? pick.shown + pick.more : pick.shown).map(\.target))
    var rows = ResultItem.derive(turn).filter { !inline.contains($0.target) }
    if !expanded {
      for p in pick.more where !rows.contains(where: { $0.target == p.target }) { rows.append(p) }
    }
    return rows
  }

  /// "and 2 more pictures"
  public static func moreWords(_ n: Int) -> String { "and \(n) more \(n == 1 ? "picture" : "pictures")" }

  /// The cloud has no record of which turn changed a file, but its file list says when each file last
  /// changed: a file Ola made (not one the person uploaded) that changed while this turn ran belongs
  /// to it. A later turn that changes it again takes it (the earlier one then shows it no more,
  /// unless a write step of its own names it).
  public static func madeDuring(_ files: [String: Date], turn: Turn, next: Date?, slack: TimeInterval = 3) -> [String] {
    guard !turn.isRunning, let end = turn.ended else { return [] }
    let from = turn.at.addingTimeInterval(-slack)
    var to = end.addingTimeInterval(slack)
    if let next { to = min(to, next) }
    return files.filter { $0.value >= from && $0.value <= to }.sorted { ($0.value, $0.key) < ($1.value, $1.key) }.map(\.key)
  }

  static func isSVG(_ p: String) -> Bool { (p as NSString).pathExtension.lowercased() == "svg" }
  static func base(_ p: String) -> String { (p as NSString).deletingPathExtension }
}
