import SwiftUI

/// What XP adds up to (Bart, 2026-12-17: "xp for rank ... a tray with 3 cards filled in and 3
/// more still blank"). Six ranks along a bluesman's road, each a handbill printed the way the
/// song covers are (`CoverPrinter`): the room you play in grows as the XP does. The rank is the
/// player's mark in the app (in place of an avatar, Bart, the same day): its bill sits by the XP
/// in the Map's header, and a tap there opens the tray (`RankTray`).
struct Rank: Identifiable {
    let n: Int
    let name: String
    /// XP from which this rank is held.
    let xp: Int
    /// The room, in a line, for the tray.
    let line: String
    let bill: CoverBill
    var id: Int { n }

    /// Every bill uses a cut the covers already have, on a stock and a layout of its own, so it
    /// is never mistaken for a song.
    static let all: [Rank] = [
        Rank(n: 1, name: "The Porch", xp: 0, line: "Playing for whoever walks by",
             bill: CoverBill(stock: 0x9A7F5E, title: "The Porch", cut: "cut-crossroads",
                             pieces: [.word("THE PORCH", .gothic), .gap(0.04), .cut(focus: 0.55, least: 0.6)])),
        Rank(n: 2, name: "Juke Joint", xp: 500, line: "A room, a crowd, a lamp in the window",
             bill: CoverBill(stock: 0x8E4A36, title: "Juke Joint", cut: "cut-lantern",
                             pieces: [.cut(focus: 0.5, least: 0.7), .gap(0.04), .band("JUKE JOINT", .gothic)])),
        Rank(n: 3, name: "Rent Party", xp: 1_500, line: "Somebody's front room, the rent paid by dawn",
             bill: CoverBill(stock: 0xA5843A, title: "Rent Party", cut: "cut-duo",
                             pieces: [.word("RENT PARTY", .slab), .gap(0.04), .cut()])),
        Rank(n: 4, name: "Chitlin' Circuit", xp: 3_500, line: "A different town every night",
             bill: CoverBill(stock: 0x6C7884, title: "Chitlin' Circuit", cut: "cut-rails",
                             pieces: [.word("CHITLIN'", .slab, fill: 0.78), .gap(0.025), .word("CIRCUIT", .slab, fill: 0.78),
                                      .gap(0.04), .cut(focus: 0.55, least: 0.6)])),
        Rank(n: 5, name: "Maxwell Street", xp: 7_000, line: "Sunday morning, the whole market listening",
             bill: CoverBill(stock: 0x9A6762, title: "Maxwell Street", cut: "cut-stoptime",
                             pieces: [.band("MAXWELL ST.", .gothic), .gap(0.04), .cut(focus: 0.5, least: 0.6)])),
        Rank(n: 6, name: "Chess Records", xp: 12_000, line: "2120 South Michigan. The tape is rolling",
             bill: CoverBill(stock: 0xAC6A3C, title: "Chess Records", cut: "cut-amp",
                             pieces: [.star(0.07), .gap(0.03), .word("CHESS", .slab, fill: 0.62), .gap(0.02),
                                      .word("RECORDS", .slab), .gap(0.04), .cut()])),
    ]

    /// The rank held at `xp`, and the next one (nil at the top).
    static func of(_ xp: Int) -> (now: Rank, next: Rank?) {
        let i = all.lastIndex { $0.xp <= xp } ?? 0
        return (all[i], i + 1 < all.count ? all[i + 1] : nil)
    }

    /// 0...1 of the way from this rank to the next.
    static func progress(_ xp: Int) -> Double {
        let (now, next) = of(xp)
        guard let next else { return 1 }
        return min(1, max(0, Double(xp - now.xp) / Double(next.xp - now.xp)))
    }
}

/// A rank's bill, printed. `inked` below 1 is the bill on the press: the bare stock, and the
/// print only as far down as the XP has come (the next rank's card in the tray).
struct RankBill: View {
    let rank: Rank
    var inked: Double = 1

    var body: some View {
        GeometryReader { g in
            let s = min(g.size.width, g.size.height)
            let seed = CoverPrinter.seed("rank-\(rank.n)")
            ZStack(alignment: .top) {
                Canvas { ctx, _ in
                    CoverPrinter(bill: CoverBill(stock: rank.bill.stock, title: rank.name, cut: nil, pieces: []),
                                 snipe: nil, seed: seed, wear: CoverPrinter.wear).print(&ctx, side: s)
                }
                if inked > 0 {
                    Canvas { ctx, _ in
                        CoverPrinter(bill: rank.bill, snipe: nil, seed: seed, wear: CoverPrinter.wear).print(&ctx, side: s)
                    }
                    .mask(alignment: .top) { Rectangle().frame(height: s * inked) }
                }
                if inked > 0 && inked < 1 {
                    // Where the roller is: a thin wet edge of ink.
                    Rectangle().fill(CoverPrinter.ink.opacity(0.55)).frame(height: max(1, s * 0.012))
                        .offset(y: s * inked - max(1, s * 0.012) / 2)
                }
            }
            .frame(width: s, height: s)
            .clipShape(RoundedRectangle(cornerRadius: Radius.card))
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

/// The player's rank in the Map's header, where the bare XP was: the rank's bill, small, and the
/// XP. A tap opens the tray.
struct RankBadge: View {
    let xp: Int
    let action: () -> Void

    var body: some View {
        let rank = Rank.of(xp).now
        Button(action: action) {
            HStack(spacing: 8) {
                RankBill(rank: rank).frame(width: 30, height: 30)
                Text("\(xp.formatted()) XP")
                    .dataLabel(11, weight: .semibold)
                    .foregroundStyle(Palette.text)
                    .monospacedDigit()
            }
            .fixedSize()
            .padding(.leading, 4)
            .padding(.trailing, 10)
            .padding(.vertical, 4)
            .background(RoundedRectangle(cornerRadius: Radius.control).fill(Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: Radius.control).strokeBorder(Palette.line, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(rank.name), \(xp) XP")
        .accessibilityHint("Shows your rank and what is next")
    }
}

/// The tray: the six bills in a printer's job case, the ones you hold printed, the next on the
/// press as far as your XP has come, the rest bare compartments. Over it the rank you hold and
/// what the next one takes; under it today's boost.
struct RankTray: View {
    let app: AppModel
    let compact: Bool
    let close: () -> Void

    var body: some View {
        if compact {
            content
                .background(Palette.ground.ignoresSafeArea())
        } else {
            ZStack {
                Palette.ground.opacity(0.75).ignoresSafeArea()
                    .onTapGesture(perform: close)
                    .accessibilityHidden(true)
                content
                    .frame(width: 760)
                    .background(Palette.ground)
                    .clipShape(RoundedRectangle(cornerRadius: Radius.card))
                    .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Palette.line, lineWidth: 1))
            }
        }
    }

    private var content: some View {
        let xp = app.progress.xp
        let (now, next) = Rank.of(xp)
        let boost = app.progress.boost()
        return VStack(alignment: .leading, spacing: compact ? 18 : 22) {
            HStack(alignment: .firstTextBaseline) {
                Text("Your rank").dataLabel(11, weight: .semibold).textCase(.uppercase).foregroundStyle(Palette.muted)
                Spacer()
                Button(action: close) {
                    Image(systemName: "xmark").font(.system(size: 14, weight: .semibold)).foregroundStyle(Palette.muted)
                        .frame(width: 32, height: 32).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .keyboardShortcut(.cancelAction)
                .accessibilityLabel("Close")
            }
            VStack(alignment: .leading, spacing: 6) {
                Text(now.name).screenTitle(compact ? 40 : 52).foregroundStyle(Palette.text)
                Text(now.line).voice(compact ? 17 : 19).foregroundStyle(Palette.muted)
            }

            tray(xp: xp)

            VStack(alignment: .leading, spacing: 10) {
                if let next {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text((next.xp - xp).formatted()).font(.display(compact ? 30 : 36)).monospacedDigit().foregroundStyle(Palette.signal)
                        Text("XP to \(next.name)").dataLabel(12, weight: .semibold).textCase(.uppercase).foregroundStyle(Palette.text)
                    }
                    Rail(progress: Rank.progress(xp))
                    Text("\(xp.formatted()) of \(next.xp.formatted()) XP").dataLabel(11).foregroundStyle(Palette.muted).monospacedDigit()
                } else {
                    Text("Every rank is yours. \(xp.formatted()) XP.").bodyText(16).foregroundStyle(Palette.text)
                }
            }

            Hairline()

            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(boost.label).font(.display(compact ? 26 : 30)).monospacedDigit()
                    .foregroundStyle(boost.played > 1 ? Palette.signal : Palette.muted)
                Text(boostLine(boost)).bodyText(compact ? 14 : 15).foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(compact ? 20 : 32)
    }

    private func boostLine(_ b: ProgressStore.Boost) -> String {
        if b.played == 0 { return "on all XP today. Play a lesson or a song and every day you play adds 0.1, up to ×2." }
        let days = b.played == 1 ? "1 day" : "\(b.played) days"
        let top = b.multiplier >= 2 ? "That's the most it goes." : "Every day you play adds 0.1, up to ×2."
        return "on all XP today. You played \(days) of the last \(ProgressStore.boostWindow). \(top)"
    }

    /// The job case: six compartments in a row on the Mac, two rows of three on the phone.
    private func tray(xp: Int) -> some View {
        let (now, _) = Rank.of(xp)
        let progress = Rank.progress(xp)
        let columns = Array(repeating: GridItem(.flexible(), spacing: 0), count: compact ? 3 : 6)
        return LazyVGrid(columns: columns, spacing: 0) {
            ForEach(Rank.all) { r in
                compartment(r, held: r.n <= now.n, onPress: r.n == now.n + 1, progress: progress)
            }
        }
        .background(Palette.panel)
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Palette.line, lineWidth: 1))
    }

    private func compartment(_ r: Rank, held: Bool, onPress: Bool, progress: Double) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Group {
                if held {
                    RankBill(rank: r)
                } else if onPress {
                    RankBill(rank: r, inked: progress)
                } else {
                    ZStack {
                        RoundedRectangle(cornerRadius: Radius.card)
                            .strokeBorder(Palette.line, style: StrokeStyle(lineWidth: 1, dash: [3, 4]))
                        Text("\(r.n)").font(.display(compact ? 26 : 30)).foregroundStyle(Palette.line)
                    }
                    .aspectRatio(1, contentMode: .fit)
                }
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(held || onPress ? r.name : "Rank \(r.n)")
                    .dataLabel(11, weight: .semibold)
                    .foregroundStyle(held ? Palette.text : Palette.muted)
                    .lineLimit(1).minimumScaleFactor(0.8)
                Text(held ? "Held" : "\(r.xp.formatted()) XP")
                    .dataLabel(10)
                    .foregroundStyle(held ? Palette.signal : Palette.muted)
                    .monospacedDigit()
            }
            .frame(height: 30, alignment: .topLeading)
        }
        .padding(compact ? 10 : 12)
        .overlay(alignment: .trailing) { Rectangle().fill(Palette.line).frame(width: 1) }
        .overlay(alignment: .bottom) { Rectangle().fill(Palette.line).frame(height: 1) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(held ? "\(r.name), held" : onPress ? "\(r.name), next, at \(r.xp) XP" : "Rank \(r.n), at \(r.xp) XP")
    }
}

/// A brass rail filled as far as `progress`, over an empty one.
private struct Rail: View {
    let progress: Double

    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Rectangle().fill(Palette.line)
                Rectangle().fill(Palette.signal).frame(width: g.size.width * progress)
            }
        }
        .frame(height: 4)
        .accessibilityHidden(true)
    }
}

// MARK: Stars on the map

extension AppModel {
    /// The song whose full combo puts a gold star on a map level (Bart, 2026-12-17: "Fc should
    /// get me a gold star on that level"): the level's last song goal, or, for a level of
    /// lessons, the last song of its last lesson (level 1: Tutwiler Sevens).
    func starSong(level n: Int) -> (song: String, part: String, difficulty: String)? {
        guard let level = plan.levels.first(where: { $0.n == n }), let last = level.items.last else { return nil }
        switch last.kind {
        case .song:
            guard let s = last.song, let p = last.part, let d = last.difficulty else { return nil }
            return (s, p, d)
        case .lesson:
            guard let code = last.module, let g = module(code).songGoals.last?.goal else { return nil }
            return (g.name, g.part, g.difficulty)
        default:
            return nil
        }
    }

    /// nil: the level has no song to star it; else whether its song has a full combo.
    func starred(level n: Int) -> Bool? {
        guard let s = starSong(level: n) else { return nil }
        return progress.fullCombo(song: s.song, part: s.part, difficulty: s.difficulty)
    }
}
