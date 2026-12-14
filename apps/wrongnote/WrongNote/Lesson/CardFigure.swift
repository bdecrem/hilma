import SwiftUI

/// A card's picture (`Lesson.Step.figure`), moving with the band that plays behind the card:
/// - `form`: the twelve bars as three lines of four, each with its numeral and chord, the bar
///   being played filled, its beats counted in dots. A chord keeps one color everywhere.
/// - `chords`: each chord of the form on a small keyboard, its keys and fingers from the
///   card's pattern; the chord of the bar being played is lit, the others outlined.
/// - `keys`: one keyboard a group of the card's `keys`, side by side: the left hand's chord
///   beside the right hand's scale, the one key that differs lit in each (2026-12-10, the C
///   module: major chords under a minor melody, said out loud).
/// - `find`: Find it, the hands over one keyboard on the card's own pattern, shape by shape,
///   waiting for each (`HandsFigure`; it replaced lesson 2's own 7-chord drawings, 2026-12-13).
/// Built 2026-12-08 for "Blues Chord Progressions: Slow Burn" (Bart: "an illustration /
/// explanation ... animated cards ... that explains the structure of blues, and then the
/// specific chords in this song").
struct CardFigure: View {
    let kind: String
    let state: LessonState
    var compact = false
    @Environment(\.lessonControls) private var controls

    var body: some View {
        switch kind {
        case "form": FormFigure(state: state, compact: compact)
        case "chords": ChordsFigure(state: state, compact: compact)
        case "keys": KeysFigure(state: state, compact: compact)
        case "find":
            if let walk = state.chart.hands {
                HandsFigure(walk: walk, held: state.pressedNotes, compact: compact, done: controls.continueCard)
                    .id(walk.id)
            }
        default: EmptyView()
        }
    }

    /// One color a chord, by its numeral: the I plain, the IV in `cue`, the V in `signal`.
    static func color(_ numeral: String) -> Color {
        switch numeral.uppercased() {
        case "IV": return Palette.cue
        case "V": return Palette.signal
        default: return Palette.text
        }
    }
}

private struct FormFigure: View {
    let state: LessonState
    let compact: Bool

    /// What each line of a twelve-bar blues does, when the form is one.
    private var lines: [String]? {
        guard state.form.map({ $0.numeral.uppercased() }) == ["I", "I", "I", "I", "IV", "IV", "I", "I", "V", "IV", "I", "V"] else { return nil }
        return ["Line 1 · four bars at home, on the I",
                "Line 2 · two bars away on the IV, two back home",
                "Line 3 · the V, the IV, home, and the V turns it around"]
    }

    var body: some View {
        let gap: CGFloat = compact ? 5 : 10
        let rows = max(1, (state.form.count + 3) / 4)
        let label: CGFloat = lines == nil ? 0 : (compact ? 14 : 20)
        // A label over each line, then its four bars.
        let cell: CGFloat = compact ? 38 : 88
        return VStack(alignment: .leading, spacing: gap) {
                ForEach(0..<rows, id: \.self) { row in
                    VStack(alignment: .leading, spacing: 3) {
                        if let lines, row < lines.count {
                            Text(lines[row])
                                .dataLabel(compact ? 9 : 11, weight: .semibold)
                                .foregroundStyle(row == state.bar / 4 ? Palette.text : Palette.muted)
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                                .frame(height: label - 3)
                        }
                        HStack(spacing: gap) {
                            ForEach(0..<4, id: \.self) { col in
                                let i = row * 4 + col
                                if i < state.form.count {
                                    Cell(number: i + 1, bar: state.form[i], now: i == state.bar, beat: state.beat, height: cell)
                                }
                            }
                        }
                    }
                }
            }
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("The form: " + state.form.map(\.numeral).joined(separator: ", "))
    }

    private struct Cell: View {
        let number: Int
        let bar: FormBar
        let now: Bool
        let beat: Int
        let height: CGFloat

        var body: some View {
            let shape = RoundedRectangle(cornerRadius: Radius.control)
            let color = CardFigure.color(bar.numeral)
            let ink = now ? Palette.ground : color
            ZStack {
                shape.fill(now ? color : Palette.ground)
                shape.strokeBorder(color.opacity(now ? 1 : 0.55), lineWidth: 1.5)
                HStack(alignment: .center, spacing: 6) {
                    Text(bar.numeral)
                        .font(.display(height * 0.52))
                        .foregroundStyle(ink)
                    Text(bar.chord)
                        .dataLabel(max(9, height * 0.2), weight: .semibold)
                        .foregroundStyle(now ? Palette.ground : Palette.muted)
                    Spacer(minLength: 0)
                    VStack(alignment: .trailing, spacing: 4) {
                        Text("\(number)")
                            .dataLabel(9)
                            .foregroundStyle(now ? Palette.ground : Palette.muted)
                        // The bar being played counts its beats.
                        HStack(spacing: 3) {
                            ForEach(0..<4, id: \.self) { b in
                                Circle()
                                    .fill(now && b <= beat ? Palette.ground : (now ? Palette.ground.opacity(0.3) : Color.clear))
                                    .frame(width: 5, height: 5)
                            }
                        }
                    }
                }
                .padding(.horizontal, height * 0.16)
            }
            .frame(height: height)
            .frame(maxWidth: .infinity)
        }
    }
}

private struct ChordsFigure: View {
    let state: LessonState
    let compact: Bool

    private static func white(_ n: Int) -> Bool { [0, 2, 4, 5, 7, 9, 11].contains(((n % 12) + 12) % 12) }

    var body: some View {
        let sounding = state.form.indices.contains(state.bar) ? state.form[state.bar].chord : ""
        HStack(alignment: .top, spacing: compact ? 8 : 16) {
            ForEach(state.cardChords, id: \.name) { chord in
                column(chord, now: chord.name == sounding)
            }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }

    private func column(_ chord: LessonState.CardChord, now: Bool) -> some View {
        let keys = chord.keys.keys.sorted()
        // A window of white keys a step or two either side of the chord.
        var low = (keys.first ?? 48) - 2, high = (keys.last ?? 60) + 2
        if !Self.white(low) { low -= 1 }
        if !Self.white(high) { high += 1 }
        let color = CardFigure.color(chord.numeral)
        let shape = RoundedRectangle(cornerRadius: Radius.card)
        return VStack(alignment: .leading, spacing: compact ? 4 : 8) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(chord.numeral)
                    .font(.display(compact ? 24 : 34))
                    .foregroundStyle(color)
                Text(chord.name)
                    .font(.display(compact ? 24 : 34))
                    .foregroundStyle(Palette.text)
                Spacer(minLength: 0)
            }
            Text(keys.map { LessonEngine.spell($0, in: chord.name) }.joined(separator: "  "))
                .dataLabel(compact ? 10 : 12, weight: .semibold)
                .foregroundStyle(Palette.muted)
            KeyboardStrip(low: low, high: high, now: now ? Set(keys) : [], next: now ? [] : Set(keys), fingers: chord.keys, keyCaps: false)
                .frame(height: compact ? 64 : 150)
                .allowsHitTesting(false)
        }
        .padding(compact ? 8 : 12)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(shape.fill(Palette.ground))
        .overlay(shape.strokeBorder(now ? color : Palette.line, lineWidth: now ? 2 : 1))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(chord.numeral), \(chord.name): " + keys.map { LessonEngine.spell($0, in: chord.name) }.joined(separator: " "))
    }
}

/// Keyboards side by side, each a group of the card's `keys`: a word for what it is, the line
/// under it, the note names, and the keys with their fingers. The keys in `mark` are lit and
/// their names are in `signal`; the others are outlined.
private struct KeysFigure: View {
    let state: LessonState
    let compact: Bool

    private static func white(_ n: Int) -> Bool { [0, 2, 4, 5, 7, 9, 11].contains(((n % 12) + 12) % 12) }

    var body: some View {
        HStack(alignment: .top, spacing: compact ? 8 : 16) {
            ForEach(Array(state.cardKeys.enumerated()), id: \.offset) { _, group in
                column(group)
            }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }

    private func column(_ group: Lesson.KeyGroup) -> some View {
        let keys = group.notes.sorted()
        let mark = Set(group.mark ?? [])
        // A window of white keys a step either side of the group, the same rule as the chords'.
        var low = (keys.first ?? 48) - 2, high = (keys.last ?? 60) + 2
        if !Self.white(low) { low -= 1 }
        if !Self.white(high) { high += 1 }
        let fingers = Dictionary(zip(group.notes, group.fingers ?? []), uniquingKeysWith: { a, _ in a })
        let shape = RoundedRectangle(cornerRadius: Radius.card)
        return VStack(alignment: .leading, spacing: compact ? 4 : 8) {
            Text(group.title)
                .font(.display(compact ? 24 : 34))
                .foregroundStyle(Palette.text)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(group.line)
                .bodyText(compact ? 11 : 14, weight: .semibold)
                .foregroundStyle(Palette.muted)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            HStack(spacing: compact ? 8 : 12) {
                ForEach(keys, id: \.self) { key in
                    Text(Key.letter(key, flats: group.sharps != true))
                        .dataLabel(compact ? 11 : 14, weight: .semibold)
                        .foregroundStyle(mark.contains(key) ? Palette.signal : Palette.muted)
                }
            }
            KeyboardStrip(low: low, high: high, now: mark, next: Set(keys).subtracting(mark), fingers: fingers, keyCaps: false)
                .frame(height: compact ? 64 : 124)
                .allowsHitTesting(false)
        }
        .padding(compact ? 8 : 12)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(shape.fill(Palette.ground))
        .overlay(shape.strokeBorder(Palette.line, lineWidth: 1))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(group.title), \(group.line): " + keys.map { Key.letter($0, flats: group.sharps != true) }.joined(separator: " "))
    }
}
