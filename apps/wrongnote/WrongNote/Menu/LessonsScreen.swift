import SwiftUI

/// Lessons: the first tab. What to play tonight, then the path: the year's first three months
/// as one numbered list. The band keeps playing underneath (the strip at the bottom).
struct LessonsScreen: View {
    let app: AppModel
    @Environment(\.horizontalSizeClass) private var sizeClass

    var body: some View {
        let compact = sizeClass == .compact
        let path = LessonPath.bundled
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 16) {
                wordMark(compact: compact)
                StaffLines()
                    .frame(maxWidth: .infinity)
                TransportButton(symbol: "gearshape", lit: false, size: compact ? 34 : 36, label: "Settings") {
                    app.route = .settings
                }
            }
            .padding(.top, compact ? 8 : 24)

            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Tonight(app: app, compact: compact)
                        .padding(.top, compact ? 22 : 34)
                        .padding(.bottom, compact ? 26 : 38)

                    HStack(alignment: .firstTextBaseline) {
                        Text(path.title)
                            .font(.display(compact ? 22 : 26))
                            .textCase(.uppercase)
                            .foregroundStyle(Palette.text)
                        Spacer(minLength: 8)
                        Text(path.months)
                            .dataLabel(11)
                            .foregroundStyle(Palette.muted)
                    }
                    .padding(.bottom, 10)
                    Hairline()
                    ForEach(path.lessons) { row in
                        PathRow(app: app, row: row, tonight: app.tonight?.n == row.n, compact: compact)
                        Hairline()
                    }
                }
                .padding(.bottom, 16)
            }
            .scrollBounceBehavior(.basedOnSize)

            Spacer(minLength: 12)
            if let player = app.player {
                NowPlayingStrip(player: player)
            }
            TabBar(app: app)
                .padding(.top, 10)
                .padding(.bottom, compact ? 4 : 20)
        }
        .padding(.horizontal, compact ? 16 : 40)
        .frame(maxWidth: compact ? .infinity : 820, alignment: .leading)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.ground.ignoresSafeArea())
    }
}

/// Tonight: the lesson you are on, said the way the room would say it, one button to play it,
/// the warm-up beside it, and the streak.
struct Tonight: View {
    let app: AppModel
    let compact: Bool

    var body: some View {
        let path = LessonPath.bundled
        let row = app.tonight
        let streak = app.progress.streak()
        VStack(alignment: .leading, spacing: compact ? 18 : 22) {
            HStack(alignment: .top, spacing: 24) {
                VStack(alignment: .leading, spacing: compact ? 8 : 10) {
                    Text(row?.title ?? "Every lesson played")
                        .voice(compact ? 38 : 54)
                        .foregroundStyle(Palette.text)
                        .lineLimit(2)
                        .minimumScaleFactor(0.7)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(row?.line ?? "The rest of the year is not written yet. Any lesson plays again, and every song is under Songs.")
                        .bodyText(compact ? 15 : 17)
                        .foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    if let row { Text(where_(row)).dataLabel(11).foregroundStyle(Palette.muted).padding(.top, 2) }
                }
                Spacer(minLength: 0)
                if !compact { streakView(streak) }
            }
            HStack(spacing: 10) {
                if let row {
                    PrimaryButton(title: app.progress.practicedToday ? "Play on" : "Play") { app.play(row) }
                }
                QuietButton(title: "Warm up") { app.openModule(path.warmup) }
                Spacer(minLength: 0)
                if compact { streakView(streak) }
            }
        }
        .accessibilityElement(children: .contain)
    }

    /// "Lesson 3 of 11 · part 1 of 2 · 10 to 14 days".
    private func where_(_ row: LessonPath.Row) -> String {
        guard let code = row.code else { return row.days }
        let p = app.moduleProgress(app.module(code))
        return "Lesson \(row.number) of 11 · part \(min(p.done + 1, p.count)) of \(p.count) · \(row.days)"
    }

    private func streakView(_ streak: Int) -> some View {
        VStack(alignment: .trailing, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("\(streak)")
                    .font(.display(compact ? 30 : 44))
                    .monospacedDigit()
                    .foregroundStyle(streak > 0 ? Palette.signal : Palette.muted)
                Text(streak == 1 ? "day" : "days")
                    .dataLabel(11, weight: .semibold)
                    .foregroundStyle(Palette.muted)
            }
            WeekLEDs(days: Set(app.progress.snapshot.days))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(streak) day streak")
    }
}

/// One lesson on the path: its number, its name, the curriculum's line, and where it stands.
/// A row, not a card: the list is ruled, like a set list.
struct PathRow: View {
    let app: AppModel
    let row: LessonPath.Row
    let tonight: Bool
    let compact: Bool

    var body: some View {
        let written = row.code != nil
        let progress = row.code.map { app.moduleProgress(app.module($0)) }
        let done = progress.map { $0.done >= $0.count } ?? false
        HStack(alignment: .center, spacing: compact ? 12 : 18) {
            Text(row.number)
                .font(.display(compact ? 26 : 32))
                .monospacedDigit()
                .foregroundStyle(done ? Palette.signal : tonight ? Palette.text : Palette.muted)
                .frame(width: compact ? 44 : 62, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) {
                Text(row.title)
                    .voice(compact ? 21 : 25)
                    .foregroundStyle(written ? Palette.text : Palette.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Text(row.line)
                    .bodyText(compact ? 12 : 13)
                    .foregroundStyle(Palette.muted)
                    .lineLimit(2)
            }
            Spacer(minLength: 8)
            Text(state(progress, done: done))
                .dataLabel(10, weight: .semibold)
                .foregroundStyle(done ? Palette.signal : tonight ? Palette.text : Palette.muted)
                .fixedSize()
            if written {
                Image(systemName: "chevron.right")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Palette.muted)
            }
        }
        .padding(.vertical, compact ? 12 : 14)
        .contentShape(Rectangle())
        .onTapGesture { if let code = row.code { app.openModule(code) } }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(written ? .isButton : [])
    }

    private func state(_ p: (done: Int, count: Int)?, done: Bool) -> String {
        guard let p else { return "Not written yet" }
        if done { return "Done" }
        return p.done == 0 ? row.days : "\(p.done) of \(p.count)"
    }
}

/// One lesson: code, title, what it is, and where you are in it.
struct LessonRow: View {
    let entry: LessonEntry
    let app: AppModel
    var compact = false

    private var status: EntryStatus { app.status(entry) }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Radius.card)
        let enabled = status.open
        HStack(alignment: .center, spacing: compact ? 14 : 20) {
            Text(entry.code)
                .font(.display(compact ? 40 : 52))
                .foregroundStyle(enabled ? Palette.text : Palette.muted)
                .frame(width: compact ? 58 : 76, alignment: .leading)
            VStack(alignment: .leading, spacing: 6) {
                Text(entry.title)
                    .font(.display(compact ? 24 : 30))
                    .textCase(.uppercase)
                    .foregroundStyle(enabled ? Palette.text : Palette.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Text(entry.meta)
                    .bodyText(14)
                    .foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                statusLine
            }
            Spacer(minLength: 0)
            if enabled {
                Image(systemName: "chevron.right")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Palette.muted)
            }
        }
        .padding(compact ? 16 : 22)
        .background(shape.fill(Palette.panel))
        .overlay(shape.strokeBorder(Palette.line, lineWidth: 1))
        .contentShape(shape)
        .onTapGesture { app.start(entry) }
        .contextMenu {
            if enabled && entry.module { Button("Start over") { app.restart(lesson: entry.code) } }
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(enabled ? .isButton : [])
    }

    @ViewBuilder private var statusLine: some View {
        switch status {
        case .new:
            label("New", lit: true)
        case .inProgress(let n, let of):
            label("Lesson \(n) of \(of)", lit: true)
        case .done(let tempo):
            label(tempo > 0 ? "Done · \(tempo) bpm" : "Done", lit: false)
        case .game(let kind, let level):
            label("Level \(level) · \(kind.levels[level - 1].title)", lit: true)
        case .quizNew:
            label("New · find your level", lit: true)
        case .quizToday(let level):
            label("\(level.title) · today's five", lit: true)
        case .quizDone(let level):
            label("\(level.title) · done today", lit: false)
        case .locked(let after):
            label("After \(after)", lit: false)
        case .soon:
            label("Coming soon", lit: false)
        case .module(let done, let of):
            label("\(done) of \(of) lessons", lit: done < of)
        }
    }

    private func label(_ text: String, lit: Bool) -> some View {
        HStack(spacing: 8) {
            LED(lit: lit, size: 7)
            Text(text)
                .dataLabel(11)
                .foregroundStyle(lit ? Palette.text : Palette.muted)
        }
        .padding(.top, 2)
    }
}

/// The band under the menu: what's playing, play/pause, the tempo.
extension LessonsScreen {
    @ViewBuilder func wordMark(compact: Bool) -> some View {
        if Skin.current.typeface == .takt {
            // Takt's word mark: the display face in capitals, in ink, beside the staff.
            Text("Wrong Note")
                .font(.display(compact ? 40 : 52))
                .textCase(.uppercase)
                .foregroundStyle(Palette.text)
                .lineLimit(1)
                .fixedSize()
        } else {
            Text("Wrong Note")
                .font(.custom("BarlowCondensed-SemiBold", fixedSize: compact ? 15 : 17))
                .textCase(.uppercase)
                .tracking((compact ? 15 : 17) * 0.32)
                .foregroundStyle(Palette.signal)
                .lineLimit(1)
                .fixedSize()
        }
    }
}

/// The Learn header's line, "the beat. find it." (`TaglineText`): hidden while the
/// launch's entry flies here (`Tagline`), then there for good. The etymology on hover (Mac).
struct HeaderTagline: View {
    let size: CGFloat
    private var tagline: Tagline { Tagline.shared }

    var body: some View {
        TaglineText(size: size)
            .fixedSize()
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { tagline.slot = $0; tagline.slotSize = size }
            .opacity(tagline.phase == .landed ? 1 : 0)
            .help("takt: the beat. From Latin tactus, \u{201C}touch.\u{201D}")
            .accessibilityLabel("takt: the beat. Find it.")
    }
}

/// Hidden when Settings → Sound → Band on the menu is off (Bart, 2026-11-07: off means no band on
/// the menus and no card for it either).
struct NowPlayingStrip: View {
    let player: Player
    @AppStorage("menuMusic") private var menuMusic = true

    var body: some View {
        if menuMusic { strip }
    }

    private var strip: some View {
        let shape = RoundedRectangle(cornerRadius: Radius.card)
        return HStack(spacing: 12) {
            LED(lit: player.playing)
            VStack(alignment: .leading, spacing: 2) {
                Text("The band")
                    .dataLabel(11)
                    .foregroundStyle(Palette.muted)
                Text(player.audio.band.name)
                    .bodyText(15, weight: .semibold)
                    .foregroundStyle(Palette.text)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            TransportButton(symbol: player.playing ? "pause.fill" : "play.fill", lit: player.playing, size: 34,
                            label: player.playing ? "Pause" : "Play", action: player.togglePlay)
            Text("\(player.tempo)")
                .font(.display(28))
                .monospacedDigit()
                .foregroundStyle(Palette.text)
            Text("BPM")
                .dataLabel(11)
                .foregroundStyle(Palette.muted)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(shape.fill(Palette.panel))
        .overlay(shape.strokeBorder(Palette.line, lineWidth: 1))
    }
}

/// The last seven days, oldest first: lit = practiced.
struct WeekLEDs: View {
    let days: Set<String>

    var body: some View {
        let cal = Calendar.current
        let week = (0..<7).reversed().map { ProgressStore.day(cal.date(byAdding: .day, value: -$0, to: Date())!) }
        HStack(spacing: 5) {
            ForEach(week, id: \.self) { d in LED(lit: days.contains(d), size: 9) }
        }
        .accessibilityLabel("\(week.filter(days.contains).count) of the last 7 days practiced")
    }
}

/// Learn | Stage | Map, at the bottom of all three.
struct TabBar: View {
    let app: AppModel

    var body: some View {
        HStack(spacing: 0) {
            tab("Lessons", symbol: "list.bullet", route: .lessons)
            tab("Songs", symbol: "music.note.list", route: .stage)
            tab("Map", symbol: "map", route: .map)
        }
        .background(RoundedRectangle(cornerRadius: Radius.card).fill(Palette.panel))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Palette.line, lineWidth: 1))
    }

    private func tab(_ title: String, symbol: String, route: Route) -> some View {
        let on = app.route == route
        return Button { app.route = route } label: {
            HStack(spacing: 8) {
                Image(systemName: symbol).font(.system(size: 14, weight: .semibold))
                Text(title).dataLabel(12, weight: .semibold)
            }
            .foregroundStyle(on ? Palette.signal : Palette.muted)
            .frame(maxWidth: .infinity)
            .frame(height: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? [.isSelected] : [])
    }
}

/// XP, small, beside the account's gear: what the player has earned (`ProgressStore.xp`).
struct XPLabel: View {
    let xp: Int

    var body: some View {
        Text("\(xp.formatted()) XP")
            .dataLabel(11, weight: .semibold)
            .foregroundStyle(Palette.muted)
            .monospacedDigit()
            .fixedSize()
            .accessibilityLabel("\(xp) XP")
    }
}
