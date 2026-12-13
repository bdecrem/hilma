import SwiftUI

/// The "sevens" card picture: both hands over a keyboard, playing C7, F7 and G7 a bar each in
/// time with the drums behind the card. The chord's name is large, the next one beside it; four
/// squares count the bar; the pressed keys are lit; on the 4 the next chord's keys get a small
/// blue mark, then both hands slide over (the right hand's fingers lean to their new keys).
/// Bart, 2026-12-13: "we need to explain this better ... replace that explainer with the
/// animation ... and MINIMAL words". The drawings are `SevensArt`.
struct SevensFigure: View {
    let state: LessonState
    var compact = false

    /// The picture's own units: a white key is 29.5 wide, F2 to C5, the hands' boxes over it.
    private static let box = CGRect(x: -12, y: -76, width: 584, height: 296)
    private static let low = 41, high = 72
    private static let whiteW: CGFloat = 29.5
    private static let slide = Animation.timingCurve(0.3, 0.7, 0.2, 1, duration: 0.34)

    var body: some View {
        let chords = SevensArt.chords
        let index = ((state.bar % chords.count) + chords.count) % chords.count
        let chord = chords[index], next = chords[(index + 1) % chords.count]
        let beat = max(0, min(3, state.beat))
        let soon = beat == 3
        return VStack(alignment: .leading, spacing: compact ? 4 : 8) {
            HStack(alignment: .firstTextBaseline, spacing: compact ? 10 : 14) {
                Text(chord.name)
                    .font(.custom("IM_FELL_English_Italic", fixedSize: compact ? 36 : 52))
                    .foregroundStyle(Palette.text)
                Text("then \(next.name)")
                    .font(.chordName(compact ? 15 : 18))
                    .foregroundStyle(soon ? Palette.cue : Palette.muted)
                Spacer(minLength: 8)
                HStack(spacing: 5) {
                    ForEach(0..<4, id: \.self) { i in
                        Rectangle().fill(i == beat ? Palette.cue : Palette.line).frame(width: 10, height: 10)
                    }
                }
                .accessibilityHidden(true)
            }
            GeometryReader { g in
                let s = g.size.width / Self.box.width
                let at: (CGPoint) -> CGSize = { CGSize(width: ($0.x - Self.box.minX) * s, height: ($0.y - Self.box.minY) * s) }
                ZStack(alignment: .topLeading) {
                    keyboard(now: Set([chord.left] + chord.right),
                             soon: soon ? Set([next.left] + next.right).subtracting([chord.left] + chord.right) : [],
                             scale: s)
                    PosedHand(pose: SevensArt.left, scale: s)
                        .offset(at(chord.leftAt))
                        .animation(Self.slide, value: index)
                    ZStack(alignment: .topLeading) {
                        ForEach(Array(chords.enumerated()), id: \.offset) { i, c in
                            PosedHand(pose: c.rightPose, scale: s)
                                .opacity(i == index ? 1 : 0)
                                .animation(.linear(duration: 0.24), value: index)
                        }
                    }
                    .offset(at(chord.rightAt))
                    .animation(Self.slide, value: index)
                }
                .frame(width: g.size.width, height: g.size.height, alignment: .topLeading)
            }
            .aspectRatio(Self.box.width / Self.box.height, contentMode: .fit)
            .frame(maxWidth: compact ? .infinity : 720)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Both hands over the keyboard, playing \(chord.name)")
        }
    }

    /// The keys from F2 to C5 under a brass rail: the chord's keys lit, the next chord's marked.
    private func keyboard(now: Set<Int>, soon: Set<Int>, scale s: CGFloat) -> some View {
        Canvas { ctx, _ in
            ctx.scaleBy(x: s, y: s)
            ctx.translateBy(x: -Self.box.minX, y: -Self.box.minY)
            let isBlack: (Int) -> Bool = { [1, 3, 6, 8, 10].contains($0 % 12) }
            let whites = (Self.low...Self.high).filter { !isBlack($0) }
            let top: CGFloat = -60
            ctx.fill(Path(CGRect(x: 0, y: top - 6, width: CGFloat(whites.count) * Self.whiteW, height: 4)), with: .color(Palette.rail))
            for (i, note) in whites.enumerated() {
                let key = CGRect(x: CGFloat(i) * Self.whiteW, y: top, width: Self.whiteW, height: 190)
                ctx.fill(Path(key), with: .color(now.contains(note) ? Palette.signal : Palette.whiteKey))
                ctx.stroke(Path(key), with: .color(Palette.keyEdge), lineWidth: 1.4)
                if soon.contains(note) {
                    ctx.fill(Path(CGRect(x: key.minX + 5, y: 114, width: 19.5, height: 9)), with: .color(Palette.cue))
                }
            }
            for note in Self.low...Self.high where isBlack(note) {
                // A black key sits over the line between the white keys either side of it.
                let line = CGFloat(whites.firstIndex(of: note + 1) ?? 0) * Self.whiteW
                let key = CGRect(x: line - 8.85, y: top, width: 17.7, height: 130)
                ctx.fill(Path(key), with: .color(now.contains(note) ? Palette.signal : Palette.ebony))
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
