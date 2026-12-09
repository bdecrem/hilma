import OlaKit
import SwiftUI

/// The iPhone's one type scale and one spacing scale (build 54). Bart: "the iPhone ola app feels ugly
/// and non-designed ... make the rest of the app feel elegant and beautiful and modern."
///
/// Type is the system's text styles, so Dynamic Type scales every line:
///   large title (the home's "Ola"), headline 17 semibold (a screen's one title, a card's question),
///   body 17 (a row's name, what Ola writes, the box), subheadline 15 (a row's second line, quiet
///   buttons), footnote 13 (times, section headers).
/// Space is `Space` (Theme.swift): 4, 8, 12, 16, 24, 32, nothing else.
/// Color: the palette's neutrals, one accent (the icon's navy), orange only for what needs the person
/// or is in flight.
enum PhoneType {
  static let title = Font.headline
  static let body = Font.body
  static let second = Font.subheadline
  static let small = Font.footnote
}

extension Ola {
  /// The person's own words: the accent laid thin over the page, so it is navy-tinted in both modes
  /// and follows a dark style's accent.
  static var bubble: Color { action.opacity(0.16) }
}

/// "Today", "Yesterday", "Earlier": the home list's groups when only one place is set up.
enum DayGroup: Int, CaseIterable, Identifiable {
  case today, yesterday, earlier
  var id: Int { rawValue }
  var title: String {
    switch self {
    case .today: "Today"
    case .yesterday: "Yesterday"
    case .earlier: "Earlier"
    }
  }
  static func of(_ d: Date, now: Date = .now) -> DayGroup {
    let c = Calendar.current
    if c.isDate(d, inSameDayAs: now) { return .today }
    if let y = c.date(byAdding: .day, value: -1, to: now), c.isDate(d, inSameDayAs: y) { return .yesterday }
    return .earlier
  }
}

/// A plain section header: footnote, secondary, sentence case.
struct PhoneHeader: View {
  var text: String
  var body: some View {
    Text(text).font(PhoneType.small.weight(.medium)).foregroundStyle(Ola.ink2).textCase(nil)
  }
}

/// The time at the right of a row: today a time, this week a weekday, else a date.
func rowTime(_ d: Date, now: Date = .now) -> String {
  let c = Calendar.current
  if c.isDate(d, inSameDayAs: now) { return d.formatted(date: .omitted, time: .shortened) }
  if let days = c.dateComponents([.day], from: c.startOfDay(for: d), to: c.startOfDay(for: now)).day, days < 7 {
    return days == 1 ? "Yesterday" : d.formatted(.dateTime.weekday(.abbreviated))
  }
  return d.formatted(.dateTime.month(.abbreviated).day())
}
