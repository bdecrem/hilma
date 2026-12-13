import SwiftUI

/// In the pads' place between steps: a step's intro waiting for Start, or Lesson complete with
/// the next step's intro under it. The band keeps playing behind it; Start restarts it from the
/// top with the count-in.
struct StepPanel: View {
    let state: LessonState
    @Environment(\.lessonControls) private var controls
    @Environment(\.horizontalSizeClass) private var sizeClass

    init?(state: LessonState) {
        guard state.intro != nil || state.complete != nil || state.octave != nil else { return nil }
        self.state = state
    }

    var body: some View {
        let compact = sizeClass == .compact
        let shape = RoundedRectangle(cornerRadius: Radius.card)
        // Scrolls when the intro is taller than the pads' box (the Mac's Lesson complete).
        ScrollView {
        VStack(alignment: .leading, spacing: compact ? 10 : 14) {
            if let o = state.octave {
                OctavePanel(octave: o, pressed: state.pressedNotes, compact: compact)
            } else if let c = state.complete {
                HStack(spacing: 10) {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: compact ? 22 : 28, weight: .semibold))
                    Text(c.next != nil ? "Part complete" : state.moduleSong != nil ? "Parts complete" : "Lesson complete")
                        .screenTitle(compact ? 28 : 40)
                        .textCase(.uppercase)
                }
                .foregroundStyle(Palette.good)
                Text("Part \(c.number) · \(c.done)")
                    .dataLabel(compact ? 11 : 13, weight: .semibold)
                    .foregroundStyle(Palette.muted)
                if c.next == nil || state.moduleSong != nil {
                    Text(state.moduleSong.map { state.moduleSongInvite ?? "You can play the progression. Now play it in the song: \($0), with the whole band." }
                         ?? "That's every part of \(state.moduleTitle).")
                        .bodyText(compact ? 15 : 18, weight: .semibold)
                        .foregroundStyle(Palette.text)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let card = c.card {
                    Text(card)
                        .bodyText(compact ? 15 : 18, weight: .semibold)
                        .foregroundStyle(Palette.text)
                        .fixedSize(horizontal: false, vertical: true)
                }
                StaffLines(spacing: 3)
                    .padding(.vertical, compact ? 2 : 6)
                if let n = c.next {
                    Text("Next · Part \(n.number) of \(n.count)")
                        .dataLabel(11)
                        .foregroundStyle(Palette.muted)
                    about(n, compact: compact, titleSize: compact ? 22 : 30, hand: false)
                }
                // The two buttons side by side where they fit, else one under the other.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 10) { completeButtons(c) }
                    VStack(alignment: .leading, spacing: 8) { completeButtons(c) }
                }
            } else if let i = state.intro {
                Text(state.stageJam ? "Stage · \(state.moduleTitle) · Jam" : i.jam ? "\(state.moduleTitle) · Play · after part \(i.number)" : "\(state.moduleTitle) · Part \(i.number) of \(i.count)")
                    .dataLabel(11)
                    .foregroundStyle(Palette.muted)
                about(i, compact: compact, titleSize: compact ? 28 : 40, hand: true)
                // Start, and beside it Show me: watch it played first, then start.
                HStack(spacing: 10) {
                    PrimaryButton(title: i.jam ? "Play" : "Start", action: controls.beginStep)
                    if state.canDemo {
                        QuietButton(title: "Show me first", action: controls.showMe)
                    }
                }
                .padding(.top, 4)
            }
        }
        .padding(compact ? 16 : 24)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        }
        .scrollBounceBehavior(.basedOnSize)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(shape.fill(Palette.panel))
        .overlay(shape.strokeBorder(Palette.line, lineWidth: 1))
    }

    @ViewBuilder
    private func completeButtons(_ c: LessonEngine.Complete) -> some View {
        if let song = state.moduleSong {
            PrimaryButton(title: "Play \(song)", action: controls.playSong)
            if let n = c.next { QuietButton(title: "Part \(n.number) · \(n.title)", action: controls.nextStep) }
        } else if let n = c.next {
            PrimaryButton(title: "Start part \(n.number) · \(n.title)", action: controls.nextStep)
        }
        QuietButton(title: controls.backTitle, action: controls.back)
    }

    @ViewBuilder
    private func about(_ s: LessonEngine.StepInfo, compact: Bool, titleSize: CGFloat, hand: Bool) -> some View {
        Text(s.title)
            .screenTitle(titleSize)
            .textCase(.uppercase)
            .foregroundStyle(Palette.text)
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: "flag.checkered").font(.system(size: 11, weight: .semibold))
            Text("Goal · \(s.goal)").dataLabel(11, weight: .semibold)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(Palette.signal)
        if let about = s.about {
            Text(about)
                .bodyText(compact ? 14 : 17)
                .foregroundStyle(Palette.text)
                .fixedSize(horizontal: false, vertical: true)
        }
        if !s.hands.isEmpty {
            // Both hands: the left on the left, the right on the right, each with its fingers
            // and the key under each.
            HStack(alignment: .top, spacing: compact ? 14 : 36) {
                ForEach(Array(s.hands.enumerated()), id: \.offset) { _, h in
                    HStack(alignment: .center, spacing: compact ? 10 : 16) {
                        if hand {
                            HandView(lit: Set(h.fingers), right: h.right)
                                .frame(width: compact ? 80 : 124, height: compact ? 66 : 104)
                        }
                        VStack(alignment: .leading, spacing: compact ? 6 : 8) {
                            Text((h.right ? "Right hand" : "Left hand") + " · " + h.when)
                                .dataLabel(10)
                                .foregroundStyle(Palette.muted)
                                .fixedSize()
                            HStack(spacing: compact ? 8 : 12) {
                                ForEach(Array(zip(h.fingers, h.keys).enumerated()), id: \.offset) { _, pair in
                                    VStack(spacing: 4) {
                                        FingerBadge(finger: pair.0, onFill: false)
                                        Text(pair.1)
                                            .bodyText(compact ? 12 : 14, weight: .semibold)
                                            .foregroundStyle(Palette.text)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            .padding(.top, compact ? 0 : 4)
        } else if !s.fingering.isEmpty {
            // A run: the hand, and the fingers in playing order.
            HStack(alignment: .center, spacing: compact ? 14 : 24) {
                if hand {
                    HandView(lit: Set(s.fingering), right: s.rightHand)
                        .frame(width: compact ? 96 : 140, height: compact ? 80 : 116)
                }
                VStack(alignment: .leading, spacing: 6) {
                    Text(s.rightHand ? "Right hand · fingering" : "Left hand · fingering")
                        .dataLabel(10)
                        .foregroundStyle(Palette.muted)
                    // Two octaves is 15 fingers, the pentatonic over two 21: on the phone, rows of eight.
                    let perRow = compact ? 8 : s.fingering.count
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(Array(stride(from: 0, to: s.fingering.count, by: max(1, perRow))), id: \.self) { start in
                            HStack(spacing: 4) {
                                ForEach(start..<min(start + perRow, s.fingering.count), id: \.self) { i in
                                    FingerBadge(finger: s.fingering[i], onFill: false)
                                }
                            }
                        }
                    }
                }
            }
            .padding(.top, compact ? 0 : 4)
        } else if !s.fingers.isEmpty {
            // The hand drawing on an intro; Lesson complete keeps just the legend, so its
            // buttons stay in view.
            HStack(alignment: .center, spacing: compact ? 14 : 28) {
                if hand {
                    HandView(lit: Set(s.fingers.map(\.finger)), right: s.rightHand)
                        .frame(width: compact ? 96 : 140, height: compact ? 80 : 116)
                }
                VStack(alignment: .leading, spacing: compact ? 6 : 10) {
                    ForEach(Array(s.fingers.enumerated()), id: \.offset) { _, f in
                        HStack(spacing: 10) {
                            FingerBadge(finger: f.finger, onFill: false)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(HandDiagram.name(f.finger))
                                    .bodyText(compact ? 13 : 15, weight: .semibold)
                                    .foregroundStyle(Palette.text)
                                Text([f.tone, f.when].filter { !$0.isEmpty }.joined(separator: " · "))
                                    .dataLabel(10)
                                    .foregroundStyle(Palette.muted)
                            }
                        }
                    }
                }
            }
            .padding(.top, compact ? 0 : 4)
        }
    }
}

/// The step stopped because the notes were right and the octave wrong: which way to go, and a
/// keyboard wide enough for both places. Red is where the hand was, the outline where the notes
/// are, the lit key where the step starts; playing that key (or touching it) starts again.
struct OctavePanel: View {
    let octave: LessonEngine.OctaveOff
    let pressed: Set<Int>
    let compact: Bool
    @Environment(\.lessonControls) private var controls

    var body: some View {
        let n = abs(octave.octaves)
        let home = octave.played.map { $0 - 12 * octave.octaves }
        let all = octave.played + home + [octave.start]
        // Whole octaves, C to B, around both places.
        let low = all.min()! - all.min()! % 12
        let high = all.max()! - all.max()! % 12 + 11
        let name = String(Key.name(octave.start).prefix { !$0.isNumber && $0 != "-" })
        VStack(alignment: .leading, spacing: compact ? 10 : 16) {
            Text("\(n == 1 ? "One octave" : "\(n) octaves") \(octave.octaves > 0 ? "lower" : "higher")")
                .screenTitle(compact ? 30 : 44)
                .textCase(.uppercase)
                .foregroundStyle(Palette.signal)
            Text("Right notes, wrong place. Play the lit \(name) to start again.")
                .bodyText(compact ? 15 : 18, weight: .semibold)
                .foregroundStyle(Palette.text)
                .fixedSize(horizontal: false, vertical: true)
            VStack(spacing: 4) {
                GeometryReader { geo in
                    let layout = KeyboardStrip.Layout(low: low, high: high, size: geo.size)
                    let from = Self.center(octave.played, layout), to = Self.center(home, layout)
                    let y = geo.size.height / 2, head: CGFloat = 9, dir: CGFloat = to > from ? 1 : -1
                    Path { p in
                        p.move(to: CGPoint(x: from, y: y))
                        p.addLine(to: CGPoint(x: to, y: y))
                        p.move(to: CGPoint(x: to - dir * head, y: y - head * 0.7))
                        p.addLine(to: CGPoint(x: to, y: y))
                        p.addLine(to: CGPoint(x: to - dir * head, y: y + head * 0.7))
                    }
                    .stroke(Palette.text, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
                    Circle().fill(Palette.bad).frame(width: 8, height: 8).position(x: from, y: y)
                }
                .frame(height: 22)
                .accessibilityHidden(true)
                KeyboardStrip(low: low, high: high, now: [octave.start], next: Set(home).subtracting([octave.start]),
                              pressed: pressed, wrong: Set(octave.played), keyCaps: false)
                    .frame(height: compact ? 84 : 120)
            }
            HStack(spacing: 10) {
                PrimaryButton(title: "Start again", action: controls.beginStep)
                QuietButton(title: controls.backTitle, action: controls.back)
            }
        }
        .accessibilityElement(children: .contain)
    }

    /// The middle of a group of keys, in the strip's x.
    private static func center(_ notes: [Int], _ layout: KeyboardStrip.Layout) -> CGFloat {
        let xs = notes.map { n -> CGFloat in
            if KeyboardStrip.isBlack(n) { return layout.blackX(n) + layout.blackWidth / 2 }
            return (CGFloat(layout.whites.firstIndex(of: n) ?? 0) + 0.5) * layout.white
        }
        return (xs.min()! + xs.max()!) / 2
    }
}

/// Finger names the piano way: 1 thumb … 5 pinky (the drawing is `HandView`, in Hands.swift).
enum HandDiagram {
    static func name(_ finger: Int) -> String {
        ["", "Thumb (1)", "Index (2)", "Middle (3)", "Ring (4)", "Pinky (5)"][max(0, min(5, finger))]
    }
}

/// A finger number in a circle: on a key, and in the intro's legend.
struct FingerBadge: View {
    let finger: Int
    /// On the `signal`-filled key: ink circle, so it reads on orange.
    let onFill: Bool

    var body: some View {
        Text("\(finger)")
            .font(.system(size: 12, weight: .bold, design: .rounded))
            .foregroundStyle(onFill ? Palette.signal : Palette.cue)
            .frame(width: 22, height: 22)
            .background(Circle().fill(onFill ? Palette.blackKey : Palette.ground))
            .overlay(Circle().strokeBorder(onFill ? Palette.blackKey : Palette.cue, lineWidth: 1.5))
    }
}
