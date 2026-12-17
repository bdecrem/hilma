import SwiftUI

/// What the play screen shows above the keys, for a lesson's step and for a song alike
/// (public/design/wrong-note/curriculum.md, "Play screen UI"):
///
/// 1. **The chord chart.** One box a bar, four bars a row, so a twelve-bar blues is three rows.
///    It never moves: the bar being played is lit, and under each chord name the bar's rhythm
///    is drawn and lights with the click. A dot is a chord you hit and let go; a bar joined
///    into one long pill is a chord you play once and hold.
/// 2. **The melody**, the way a MIDI clip looks: a note is a bar, higher notes sit higher,
///    longer notes are longer. The strip scrolls: its line stands one bar in from the left,
///    the bar just played behind it and three bars ahead, each bar's chord over it, across the
///    end of the chart into what comes next (Bart, 2026-12-16: it showed four bars and then
///    nothing of bar 5, "this makes the app basically unuseable"; it had moved a row at a time).
/// 3. **Both at once**: the melody's strip sits right under the chord rows; the chart's line
///    walks the row being played, the strip's stands still and the notes come to it.
///
/// No notes fall. `PlayChart` is the picture's data; `ChartView` draws it.
struct PlayChart: Equatable {
    /// How the first chord of a bar landed, when it was not on time.
    enum Mark: Equatable {
        case early, late, missed

        var word: String {
            switch self {
            case .early: "Early"
            case .late: "Late"
            case .missed: "Missed"
            }
        }
    }

    struct Bar: Equatable {
        var chord: String
        /// The beats (0-based, fractions allowed) where you play in this bar. Nil: the bar's
        /// four beats are drawn as they are (a melody's chart: the chords are the band's).
        var onsets: [Double]? = nil
        var mark: Mark? = nil
    }

    struct Note: Equatable, Identifiable {
        let id: Int
        /// MIDI note (C4 = 60).
        let key: Int
        /// In beats, from the chart's first bar (before it: the bar before; past its end: the
        /// next section, or the chorus round again).
        let start: Double
        let length: Double
        var finger: Int? = nil
        var missed = false
    }

    /// The bars on screen: a chorus, or a song's section.
    var bars: [Bar] = []
    /// The bar being played, as an index into `bars`; nil before the count-in ends.
    var current: Int? = nil
    /// Where the music is inside that bar, in beats.
    var beat = 0.0
    var beatsPerBar = 4
    /// "Verse · bars 13 to 24 of 49" on a song; empty on a lesson.
    var caption = ""
    /// The melody around the line: the bar before it and the bars after; nil when the hands
    /// play chords only.
    var roll: [Note]? = nil
    /// Where the strip's line is, in beats from the chart's first bar.
    var rollNow = 0.0
    /// Every key the strip's part plays: named in the gutter.
    var rollPlayed: Set<Int> = []
    /// The bars the strip shows, each bar's first beat (from the chart's first bar) and chord.
    var rollBars: [RollBar] = []
    /// The strip's lowest and highest key.
    var rollKeys: ClosedRange<Int> = 60...72
    /// A lesson step whose keys are not a run's: the lowest and the highest key it asks for, so
    /// the keyboard under the chart can reach both hands (`LessonState.Run.keyboard(span:)`).
    var span: ClosedRange<Int>? = nil
    /// A picture drawn over the chart while the step plays (`Lesson.Step.figure` on a play step:
    /// "hands", the hands on the shape being played).
    var figure: String? = nil
    /// The shapes the hands play (`HandsFigure`): a Find it card's walk, the hands over the bars
    /// of a step with figure `hands`, a song's chord part when its shapes fit the hands.
    var hands: HandWalk? = nil

    struct RollBar: Equatable {
        let start: Double
        let chord: String
    }

    static let barsPerRow = 4
    /// The strip: bars on screen, and bars behind its line.
    static let rollBarsShown = 4
    static let rollLead = 1

    var rows: Int { max(1, (bars.count + Self.barsPerRow - 1) / Self.barsPerRow) }
    var row: Int { (current ?? 0) / Self.barsPerRow }
    /// Beats from the start of the row being played.
    var rowBeat: Double { Double((current ?? 0) % Self.barsPerRow * beatsPerBar) + beat }

    /// A bar's rhythm as the spans to draw: each onset runs to the next one, or to the bar's end.
    static func spans(_ onsets: [Double], beats: Int) -> [(start: Double, length: Double)] {
        let sorted = Array(Set(onsets.map { ($0 * 4).rounded() / 4 })).sorted()
        return sorted.enumerated().map { i, s in (s, (i + 1 < sorted.count ? sorted[i + 1] : Double(beats)) - s) }
    }

    /// A key's name the way the blues spells it: flats.
    static func name(_ key: Int) -> String {
        ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"][((key % 12) + 12) % 12]
    }
}

/// The chart's position read from the transport every frame (`LiveLessonScreen`): only the
/// chart redraws per frame, not the whole screen around it.
struct LiveChart {
    var playing = false
    var chart: (() -> PlayChart)?
}

private struct LiveChartKey: EnvironmentKey {
    static let defaultValue = LiveChart()
}

extension EnvironmentValues {
    var liveChart: LiveChart {
        get { self[LiveChartKey.self] }
        set { self[LiveChartKey.self] = newValue }
    }
}

struct ChartView: View {
    let chart: PlayChart
    var compact = false
    @Environment(\.liveChart) private var live

    var body: some View {
        // Two layers (Bart, 2026-12-12: skips and freezes while playing): the chart, its names
        // and the strip are drawn again only when something on them changes (the beat held to
        // the quarter, which is as fine as a dot lights), and only the moving line every frame.
        // Drawn whole every frame, the chart took most of the main thread.
        VStack(alignment: .leading, spacing: compact ? 6 : 10) {
            if !chart.caption.isEmpty {
                Text(chart.caption)
                    .dataLabel(compact ? 10 : 11)
                    .foregroundStyle(Palette.muted)
            }
            if let now = live.chart {
                TimelineView(.animation(paused: !live.playing)) { _ in layers(now()) }
            } else {
                layers(chart)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    private func layers(_ chart: PlayChart) -> some View {
        var still = chart
        still.beat = (chart.beat * 4).rounded(.down) / 4
        // The strip moves every frame: it is drawn with the line, not with the still chart.
        still.rollNow = 0
        still.roll = chart.roll.map { _ in [] }
        still.rollBars = []
        return ZStack {
            ChartCanvas(chart: still, compact: compact, lineOnly: false).equatable()
            ChartCanvas(chart: chart, compact: compact, lineOnly: true)
        }
    }

    private var spoken: String {
        guard let i = chart.current, chart.bars.indices.contains(i) else { return "The chord chart" }
        let next = i + 1 < chart.bars.count ? ", then \(chart.bars[i + 1].chord)" : ""
        return "Bar \(i + 1) of \(chart.bars.count): \(chart.bars[i].chord)\(next)"
    }
}

/// One layer of the chart: everything but the line, or the line alone.
private struct ChartCanvas: View, Equatable {
    let chart: PlayChart
    var compact = false
    let lineOnly: Bool

    var body: some View {
        Canvas { ctx, size in draw(&ctx, size) }
    }

    private func draw(_ ctx: inout GraphicsContext, _ size: CGSize) {
        let per = PlayChart.barsPerRow
        let rows = CGFloat(chart.rows)
        let hasRoll = chart.roll != nil
        // The strip's key names stand in a gutter at the left; the chart keeps the same gutter,
        // so a bar of the chart sits exactly over its four beats of the strip.
        let gutter: CGFloat = hasRoll ? (compact ? 28 : 40) : 0
        let width = size.width - gutter
        let barW = width / CGFloat(per)
        let gap: CGFloat = hasRoll ? (compact ? 12 : 18) : 0
        // Chords alone: three tall rows. With the melody: the rows go small (they are the band's
        // then) and the strip takes the room they leave, so a lane is tall enough to read.
        let rowH: CGFloat = hasRoll ? min(compact ? 42 : 56, size.height * 0.5 / rows) : min(size.height / rows, compact ? 96 : 150)
        let rollH: CGFloat = hasRoll ? min(compact ? 220 : 440, size.height - rowH * rows - gap) : 0
        let block = rowH * rows + gap + rollH
        let top = max(0, (size.height - block) / 2)
        let beats = CGFloat(chart.beatsPerBar)
        let beatW = width / (CGFloat(per) * beats)
        let rollY = top + rowH * rows + gap

        if lineOnly {
            // The strip under the chords, moving, and its line; then the chart's line.
            if let notes = chart.roll {
                roll(&ctx, notes, x: gutter, y: rollY, width: width, height: rollH, beatW: beatW)
            }
            guard chart.current != nil else { return }
            // Chords alone: the line starts a bar on its first dot and reaches the next bar line
            // as the bar ends, so on every click it stands on that beat's dot (2026-12-12: the
            // dots were packed at the left of the bar and the line crossed the whole bar, so by
            // beat 4 the line was well past its dot). With the strip, the line follows the
            // strip's beats.
            let cx: CGFloat
            if hasRoll {
                cx = gutter + CGFloat(chart.rowBeat) * beatW
            } else {
                let b = min(per - 1, max(0, Int(chart.rowBeat / Double(chart.beatsPerBar))))
                let inBar = CGFloat(chart.rowBeat) - CGFloat(b) * beats
                let lead = dotLead
                cx = gutter + CGFloat(b) * barW + lead + inBar * (barW - lead) / beats
            }
            let rowY = top + CGFloat(chart.row) * rowH
            line(&ctx, x: cx, from: rowY + 4, to: rowY + rowH - 6, width: 2, dash: [])
            return
        }

        for r in 0..<chart.rows {
            let y = top + CGFloat(r) * rowH
            // With the melody under it, only the row being played is at full strength.
            let rowDim = hasRoll && r != chart.row
            var row = ctx
            row.opacity = rowDim ? 0.35 : 1
            rule(&row, from: CGPoint(x: gutter, y: y + rowH - 4), to: CGPoint(x: size.width, y: y + rowH - 4), width: 1)
            for b in 0..<per {
                let i = r * per + b
                let bx = gutter + CGFloat(b) * barW
                rule(&row, from: CGPoint(x: bx, y: y + 6), to: CGPoint(x: bx, y: y + rowH - 10), width: 1.5)
                guard i < chart.bars.count else { continue }
                bar(&row, chart.bars[i], index: i, x: bx, y: y, width: barW, height: rowH, small: hasRoll)
            }
            rule(&row, from: CGPoint(x: size.width - 0.75, y: y + 6), to: CGPoint(x: size.width - 0.75, y: y + rowH - 10), width: 1.5)
        }

        guard chart.roll != nil else { return }
        lanes(&ctx, x: gutter, y: rollY, width: width, height: rollH)
    }

    /// Chords alone: how far into its bar the first beat's dot is centered (under the chord's
    /// name), which is where the line starts the bar.
    private var dotLead: CGFloat { compact ? 13.5 : 20.5 }

    /// One bar of the chart: the chord's name, how its first chord landed, and its rhythm.
    private func bar(_ ctx: inout GraphicsContext, _ bar: PlayChart.Bar, index i: Int, x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat, small: Bool) {
        let now = chart.current == i
        let past = chart.current.map { i < $0 } ?? false
        var c = ctx
        if past { c.opacity *= 0.7 }
        if now {
            let lit = Path(roundedRect: CGRect(x: x + 3, y: y + 2, width: width - 6, height: height - 10), cornerRadius: 5)
            c.fill(lit, with: .color(Palette.cueWash))
            c.stroke(lit, with: .color(Palette.cue), lineWidth: 1.5)
        }
        let nameSize = min(height * 0.42, small ? (compact ? 19 : 24) : (compact ? 28 : 46))
        let inset: CGFloat = compact ? 10 : 16
        c.draw(Text(bar.chord).font(.chordName(nameSize)).foregroundColor(past ? Palette.muted : Palette.text),
               at: small ? CGPoint(x: x + inset, y: y + (height - 8) / 2) : CGPoint(x: x + inset, y: y + 10), anchor: small ? .leading : .topLeading)
        if let mark = bar.mark, !small || !compact {
            let s: CGFloat = compact ? 10 : 12
            c.draw(Text(mark.word.uppercased()).font(.chartLabel(s, weight: .semibold)).tracking(s * 0.1).foregroundColor(Palette.bad),
                   at: CGPoint(x: x + width - (compact ? 8 : 12), y: y + (small ? 7 : 14)), anchor: .topTrailing)
        }

        // The rhythm: a dot a hit, a pill a chord held. Lit in blue as the click reaches it in
        // the bar being played, brass once the bar is behind you, an outline while it is ahead.
        // Tall rows: under the chord name. Small rows (a melody is on screen): on the name's
        // line, after it.
        let r: CGFloat = small ? 3 : (compact ? 3.5 : 4.5)
        // Tall rows: a beat's dot is centered where the line stands on that beat (`dotLead`).
        let dotX = small ? x + inset + nameSize * 2.3 : x + dotLead - r
        let step = small ? min(compact ? 16 : 22, (x + width - inset - dotX) / CGFloat(chart.beatsPerBar))
                         : (width - dotLead) / CGFloat(chart.beatsPerBar)
        let dotY = small ? y + (height - 8) / 2 : y + height - (compact ? 20 : 28)
        let spans = PlayChart.spans(bar.onsets ?? (0..<chart.beatsPerBar).map(Double.init), beats: chart.beatsPerBar)
        for s in spans {
            let lit = past || (now && s.start <= chart.beat + 0.001)
            let color = now && lit ? Palette.cue : Palette.signal
            let sx = dotX + CGFloat(s.start) * step
            let shape: Path
            if s.length > 1.01 {
                shape = Path(roundedRect: CGRect(x: sx, y: dotY - r, width: CGFloat(s.length) * step - (step - 2 * r), height: 2 * r), cornerRadius: r)
            } else {
                // A hit shorter than a beat (a push) is a smaller dot.
                let rr = s.length < 0.99 ? r * 0.72 : r
                shape = Path(ellipseIn: CGRect(x: sx + r - rr, y: dotY - rr, width: 2 * rr, height: 2 * rr))
            }
            if lit {
                c.fill(shape, with: .color(color))
            } else {
                c.stroke(shape, with: .color(Palette.muted.opacity(0.8)), lineWidth: 1.2)
            }
        }
    }

    /// The strip's lanes, a lane a key, and the names of the keys it plays and of every C, in
    /// the gutter: they stand still (the still layer).
    private func lanes(_ ctx: inout GraphicsContext, x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat) {
        let lo = chart.rollKeys.lowerBound, hi = chart.rollKeys.upperBound
        let laneH = height / CGFloat(hi - lo + 1)
        for key in lo...hi {
            let ly = y + CGFloat(hi - key) * laneH
            ctx.fill(Path(CGRect(x: x, y: ly, width: width, height: laneH)), with: .color(KeyboardStrip.isBlack(key) ? Palette.lane : Palette.panel))
            if laneH >= 9, chart.rollPlayed.contains(key) || key % 12 == 0 {
                let s = min(compact ? 11 : 13, laneH * 1.05)
                ctx.draw(Text(PlayChart.name(key)).font(.chartLabel(s)).foregroundColor(chart.rollPlayed.contains(key) ? Palette.text : Palette.muted),
                         at: CGPoint(x: x - 8, y: ly + laneH / 2), anchor: .trailing)
            }
        }
    }

    /// The strip's moving part: a line a beat, each bar's chord at its top, a note a bar, and the
    /// line that stands one bar in. The window runs from a bar before the line to three after.
    private func roll(_ ctx: inout GraphicsContext, _ notes: [PlayChart.Note], x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat, beatW: CGFloat) {
        let lo = chart.rollKeys.lowerBound, hi = chart.rollKeys.upperBound
        let laneH = height / CGFloat(hi - lo + 1)
        let bpb = Double(chart.beatsPerBar)
        let lead = Double(PlayChart.rollLead) * bpb
        let pos = chart.rollNow
        let from = pos - lead
        let shown = Double(PlayChart.rollBarsShown) * bpb
        let px: (Double) -> CGFloat = { x + CGFloat($0 - from) * beatW }
        var c = ctx
        c.clip(to: Path(CGRect(x: x, y: y, width: width, height: height)))
        for b in Int(from.rounded(.down))...Int((from + shown).rounded(.up)) {
            let onBar = (b % chart.beatsPerBar + chart.beatsPerBar) % chart.beatsPerBar == 0
            let gx = px(Double(b))
            var p = Path()
            p.move(to: CGPoint(x: gx, y: y))
            p.addLine(to: CGPoint(x: gx, y: y + height))
            c.stroke(p, with: .color(onBar ? Palette.muted.opacity(0.45) : Palette.line), lineWidth: onBar ? 1.5 : 1)
        }
        // The bar's chord in its top lane (a key of air above the highest note: `lanes`).
        let label = min(compact ? 11 : 13, max(9, laneH * 0.95))
        for bar in chart.rollBars where bar.start + bpb > from && bar.start < from + shown {
            let ahead = bar.start + bpb > pos
            c.draw(Text(bar.chord).font(.chartLabel(label, weight: .semibold)).foregroundColor(ahead ? Palette.text : Palette.muted),
                   at: CGPoint(x: px(bar.start) + 6, y: y + min(laneH, 18) / 2 + 2), anchor: .leading)
        }
        for n in notes where chart.rollKeys.contains(n.key) && n.start + n.length > from && n.start < from + shown {
            let playing = n.start <= pos && pos < n.start + n.length
            let done = n.start + n.length <= pos
            let rect = CGRect(x: px(n.start) + 1.5, y: y + CGFloat(hi - n.key) * laneH + 1.5,
                              width: max(4, CGFloat(n.length) * beatW - 3), height: max(3, laneH - 3))
            let shape = Path(roundedRect: rect, cornerRadius: min(3, rect.height / 2))
            // Ahead: ivory. Sounding: blue. Behind you: gone grey, or red when it went by unplayed.
            let fill: Color = playing ? Palette.cue : done ? (n.missed ? Palette.bad.opacity(0.75) : Palette.muted.opacity(0.55)) : Palette.ivory
            c.fill(shape, with: .color(fill))
            if playing { c.stroke(shape, with: .color(Palette.onCue.opacity(0.7)), lineWidth: 1.2) }
            if let f = n.finger, f > 0, rect.width >= 13, rect.height >= 11 {
                let s = min(12, rect.height * 0.95)
                c.draw(Text("\(f)").font(.fingerNumber(s)).foregroundColor(playing ? Palette.onCue : Palette.blackKey),
                       at: CGPoint(x: rect.minX + 4, y: rect.midY), anchor: .leading)
            }
        }
        // The line: one bar in, where the notes are played.
        guard chart.current != nil else { return }
        line(&c, x: x + CGFloat(lead) * beatW, from: y, to: y + height, width: 2, dash: [])
    }

    private func rule(_ ctx: inout GraphicsContext, from a: CGPoint, to b: CGPoint, width: CGFloat) {
        var p = Path()
        p.move(to: a)
        p.addLine(to: b)
        ctx.stroke(p, with: .color(Palette.line), lineWidth: width)
    }

    private func line(_ ctx: inout GraphicsContext, x: CGFloat, from y0: CGFloat, to y1: CGFloat, width: CGFloat, dash: [CGFloat], opacity: Double = 1) {
        var p = Path()
        p.move(to: CGPoint(x: x, y: y0))
        p.addLine(to: CGPoint(x: x, y: y1))
        ctx.stroke(p, with: .color(Palette.cue.opacity(opacity)), style: StrokeStyle(lineWidth: width, lineCap: .round, dash: dash))
    }
}
