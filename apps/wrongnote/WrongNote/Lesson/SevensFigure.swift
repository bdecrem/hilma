import SwiftUI

/// The "sevens" card picture: both hands over a keyboard, one bar of the form at a time, and it
/// waits. The chord's name is large, the next one beside it; twelve squares count the bars. The
/// keys to press are lit; the ones held right turn green, a key outside the chord red. With all
/// four down the bar is ticked off and the next chord's keys get a small blue mark; when the
/// hands lift, both drawn hands slide to the next chord (the right hand's fingers lean to their
/// new keys). After the last bar the card goes on by itself.
/// Bart, 2026-12-13: "replace that explainer with the animation ... and MINIMAL words", then
/// "let me do it step by step and play along ... it shows the hands and waits for me to play the
/// chord correctly, then the next one ... through all twelve". The drawings are `SevensArt`.
struct SevensFigure: View {
    let state: LessonState
    var compact = false
    /// Over the chart of a step that plays with the band: the hands on the chord of the bar
    /// being played, the next bar's keys marked on the 4, no names or squares (the chart has them).
    var follows = false
    @Environment(\.lessonControls) private var controls
    /// The bar being asked for, and whether its chord has been played (the hands not yet lifted).
    @State private var index = 0
    @State private var hit = false
    @State private var finished = false

    /// The picture's own units: a white key is 29.5 wide, F2 to C5, the hands' boxes over it.
    private static let box = CGRect(x: -12, y: -76, width: 584, height: 296)
    private static let low = 41, high = 72
    private static let whiteW: CGFloat = 29.5
    private static let slide = Animation.timingCurve(0.3, 0.7, 0.2, 1, duration: 0.34)

    /// The form's bars as the drawn chords (the form says C, F, G; the drawings are C7, F7, G7).
    private var bars: [Int] {
        let all = SevensArt.chords
        let named = state.form.compactMap { bar in all.firstIndex { $0.name.hasPrefix(bar.chord) } }
        return named.count == state.form.count && !named.isEmpty ? named : Array(all.indices)
    }

    /// Played right: the root as the lowest key held, the right hand's three keys above it, in
    /// any octave, and no key outside the chord.
    static func played(_ chord: SevensArt.Chord, held: Set<Int>) -> Bool {
        let notes = held.sorted()
        guard notes.count >= 4, let lowest = notes.first, lowest % 12 == chord.left % 12 else { return false }
        let want = Set(chord.right.map { $0 % 12 })
        let above = Set(notes.dropFirst().map { $0 % 12 })
        return want.isSubset(of: above) && above.isSubset(of: want.union([chord.left % 12]))
    }

    var body: some View {
        let chords = SevensArt.chords
        let bars = self.bars
        let at = follows ? ((state.bar % bars.count) + bars.count) % bars.count : min(index, bars.count - 1)
        let hit = follows ? max(0, min(3, state.beat)) == 3 : self.hit
        let chord = chords[bars[at]]
        let next = at + 1 < bars.count ? chords[bars[at + 1]] : follows ? chords[bars[0]] : nil
        let pose = bars[at]
        let held = state.pressedNotes
        let classes = Set(([chord.left] + chord.right).map { $0 % 12 })
        return VStack(alignment: .leading, spacing: compact ? 4 : 8) {
            if !follows {
            HStack(alignment: .firstTextBaseline, spacing: compact ? 10 : 14) {
                Text(chord.name)
                    .font(.custom("IM_FELL_English_Italic", fixedSize: compact ? 36 : 52))
                    .foregroundStyle(Palette.text)
                if let next {
                    Text("then \(next.name)")
                        .font(.chordName(compact ? 15 : 18))
                        .foregroundStyle(hit ? Palette.cue : Palette.muted)
                }
                Spacer(minLength: 8)
                // The bars, four to a line of the blues: played, this one, still to come.
                HStack(spacing: compact ? 6 : 10) {
                    ForEach(Array(stride(from: 0, to: bars.count, by: 4)), id: \.self) { start in
                        HStack(spacing: 4) {
                            ForEach(start..<min(start + 4, bars.count), id: \.self) { i in
                                Rectangle()
                                    .fill(i < at || (i == at && hit) ? Palette.signal : i == at ? Palette.cue : Palette.line)
                                    .frame(width: 10, height: 10)
                            }
                        }
                    }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Bar \(at + 1) of \(bars.count)")
            }
            }
            GeometryReader { g in
                let s = g.size.width / Self.box.width
                let place: (CGPoint) -> CGSize = { CGSize(width: ($0.x - Self.box.minX) * s, height: ($0.y - Self.box.minY) * s) }
                let now = Set([chord.left] + chord.right)
                ZStack(alignment: .topLeading) {
                    keyboard(now: now,
                             right: now.filter { n in held.contains { $0 % 12 == n % 12 } },
                             wrong: held.filter { !classes.contains($0 % 12) },
                             soon: hit ? Set((next.map { [$0.left] + $0.right }) ?? []).subtracting(now) : [],
                             scale: s)
                    PosedHand(pose: SevensArt.left, scale: s)
                        .offset(place(chord.leftAt))
                        .animation(Self.slide, value: at)
                    ZStack(alignment: .topLeading) {
                        ForEach(Array(chords.enumerated()), id: \.offset) { i, c in
                            PosedHand(pose: c.rightPose, scale: s)
                                .opacity(i == pose ? 1 : 0)
                                .animation(.linear(duration: 0.24), value: pose)
                        }
                    }
                    .offset(place(chord.rightAt))
                    .animation(Self.slide, value: at)
                }
                .frame(width: g.size.width, height: g.size.height, alignment: .topLeading)
            }
            .aspectRatio(Self.box.width / Self.box.height, contentMode: .fit)
            .frame(maxWidth: compact ? .infinity : 720)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Both hands over the keyboard, on \(chord.name)")
        }
        .onChange(of: held) { _, held in
            guard !finished, !follows else { return }
            let ok = Self.played(chord, held: held)
            if ok, !self.hit {
                self.hit = true
            } else if self.hit, !ok {
                // The hands lifted: on to the next bar, or past the last one, which ends the part.
                self.hit = false
                if at + 1 < bars.count {
                    index = at + 1
                } else {
                    finished = true
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { controls.continueCard() }
                }
            }
        }
    }

    /// The keys from F2 to C5 under a brass rail: the chord's keys lit (green once held), a held
    /// key outside the chord red, the next chord's keys marked.
    private func keyboard(now: Set<Int>, right: Set<Int>, wrong: Set<Int>, soon: Set<Int>, scale s: CGFloat) -> some View {
        Canvas { ctx, _ in
            ctx.scaleBy(x: s, y: s)
            ctx.translateBy(x: -Self.box.minX, y: -Self.box.minY)
            let isBlack: (Int) -> Bool = { [1, 3, 6, 8, 10].contains($0 % 12) }
            let whites = (Self.low...Self.high).filter { !isBlack($0) }
            let tint: (Int) -> Color? = { wrong.contains($0) ? Palette.bad : right.contains($0) ? Palette.good : now.contains($0) ? Palette.signal : nil }
            let top: CGFloat = -60
            ctx.fill(Path(CGRect(x: 0, y: top - 6, width: CGFloat(whites.count) * Self.whiteW, height: 4)), with: .color(Palette.rail))
            for (i, note) in whites.enumerated() {
                let key = CGRect(x: CGFloat(i) * Self.whiteW, y: top, width: Self.whiteW, height: 190)
                ctx.fill(Path(key), with: .color(tint(note) ?? Palette.whiteKey))
                ctx.stroke(Path(key), with: .color(Palette.keyEdge), lineWidth: 1.4)
                if soon.contains(note) {
                    ctx.fill(Path(CGRect(x: key.minX + 5, y: 114, width: 19.5, height: 9)), with: .color(Palette.cue))
                }
            }
            for note in Self.low...Self.high where isBlack(note) {
                // A black key sits over the line between the white keys either side of it.
                let line = CGFloat(whites.firstIndex(of: note + 1) ?? 0) * Self.whiteW
                let key = CGRect(x: line - 8.85, y: top, width: 17.7, height: 130)
                ctx.fill(Path(key), with: .color(tint(note) ?? Palette.ebony))
                if soon.contains(note) {
                    ctx.fill(Path(CGRect(x: key.minX + 3, y: 56, width: 11.7, height: 8)), with: .color(Palette.cue))
                }
            }
        }
    }
}

/// One drawing of the hand from `SevensArt`, in its 240 × 200 box at a scale: the hand filled
/// with the ground, the fingers that are down filled `signal` inside it, the line, the numbers.
private struct PosedHand: View {
    let pose: SevensArt.Pose
    let scale: CGFloat

    var body: some View {
        Canvas { ctx, _ in
            ctx.scaleBy(x: scale, y: scale)
            let line = SVGPath.path(pose.outline)
            var hand = line
            hand.closeSubpath()
            ctx.fill(hand, with: .color(Palette.ground))
            ctx.drawLayer { layer in
                layer.clip(to: hand)
                for pad in pose.pads { layer.fill(SVGPath.path(pad), with: .color(Palette.signal)) }
            }
            ctx.stroke(line, with: .color(Palette.text), style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            for (finger, x, y, on) in pose.numbers {
                ctx.draw(Text("\(finger)").font(.fingerNumber(15)).foregroundColor(on ? Palette.ground : Palette.muted),
                         at: CGPoint(x: x, y: y), anchor: .center)
            }
        }
        .frame(width: 240 * scale, height: 200 * scale)
        .clipped()
    }
}

/// An SVG path of absolute M, L, C and Z commands as a `Path`.
private enum SVGPath {
    static func path(_ d: String) -> Path {
        var path = Path()
        var command: Character = "M"
        var numbers: [CGFloat] = []
        var token = ""
        func flushNumber() {
            if let v = Double(token) { numbers.append(CGFloat(v)) }
            token = ""
        }
        func flushCommand() {
            flushNumber()
            var i = 0
            switch command {
            case "M":
                if numbers.count >= 2 { path.move(to: CGPoint(x: numbers[0], y: numbers[1])) }
            case "L":
                while i + 1 < numbers.count { path.addLine(to: CGPoint(x: numbers[i], y: numbers[i + 1])); i += 2 }
            case "C":
                while i + 5 < numbers.count {
                    path.addCurve(to: CGPoint(x: numbers[i + 4], y: numbers[i + 5]),
                                  control1: CGPoint(x: numbers[i], y: numbers[i + 1]),
                                  control2: CGPoint(x: numbers[i + 2], y: numbers[i + 3]))
                    i += 6
                }
            case "Z":
                path.closeSubpath()
            default:
                break
            }
            numbers = []
        }
        for ch in d {
            if ch.isLetter {
                flushCommand()
                command = ch
            } else if ch == " " || ch == "," {
                flushNumber()
            } else if ch == "-" && !token.isEmpty {
                flushNumber()
                token = "-"
            } else {
                token.append(ch)
            }
        }
        flushCommand()
        return path
    }
}
