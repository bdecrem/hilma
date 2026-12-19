import Foundation

/// The play screen's chart (`PlayChart`), built each frame from where the music is: a song's
/// section from the game, a lesson's chorus from the step being played.
extension Player {
    /// A song: the section being played, twelve bars at most at a time. Taking the chords, each
    /// bar carries the rhythm you play and how its first chord landed; taking the melody, the
    /// chart is the band's and the row being played has its notes in the strip under it.
    func songChart(_ game: GameEngine, tick: Double, bar: Int) -> PlayChart {
        let song = game.song
        let tpb = game.ticksPerBeat, tpBar = game.ticksPerBar
        let starts = song.meta.sections.map(\.bar).sorted()
        let sectionStart = starts.last { $0 <= bar } ?? 0
        let sectionEnd = starts.first { $0 > bar } ?? song.bars
        let start = sectionStart + (bar - sectionStart) / 12 * 12
        let end = max(start + 1, min(sectionEnd, start + 12, song.bars))
        var bars = (start..<end).map { PlayChart.Bar(chord: song.chord(atBar: $0)) }
        let notes = game.notes(from: Double(start * tpBar), to: Double(end * tpBar) - 0.5)

        var chart = PlayChart()
        chart.caption = "\(song.section(atBar: bar)) · bars \(start + 1) to \(end) of \(song.bars)"
        // Before the count ends nothing is lit; in practice the bar held is.
        let counting = countIn != nil && !practice
        chart.current = counting ? nil : bar - start
        chart.beat = max(0, min(Double(game.ticksPerBar) / Double(tpb), tick / Double(tpb) - Double(bar * tpBar / tpb)))

        if game.part == .chords {
            chart.hands = songHands(game, notes: notes, start: start, end: end)
            for b in start..<end {
                let mine = notes.filter { $0.note.t / tpBar == b }
                bars[b - start].onsets = mine.map { Double($0.note.t - b * tpBar) / Double(tpb) }
                guard let first = mine.map(\.note.t).min() else { continue }
                let landed = mine.filter { $0.note.t == first }.map(\.status)
                bars[b - start].mark = landed.contains(.hit(.early)) ? .early : landed.contains(.hit(.late)) ? .late
                    : landed.allSatisfy { $0 == .missed } ? .missed : nil
            }
        } else {
            // The strip scrolls (`PlayChart`): the bar before the line to the bars after it,
            // into the next section when the line nears this one's end.
            let bpb = Double(tpBar) / Double(tpb)
            let from = max(0, bar - PlayChart.rollLead), to = min(song.bars, bar + PlayChart.rollBarsShown + 1)
            let origin = start * tpBar
            chart.roll = game.notes(from: Double(from * tpBar), to: Double(to * tpBar) - 0.5).map {
                PlayChart.Note(id: $0.index, key: $0.note.n, start: Double($0.note.t - origin) / Double(tpb),
                               length: Double($0.note.len) / Double(tpb), finger: game.finger($0.index), missed: $0.status == .missed)
            }
            chart.rollBars = (from..<to).map { PlayChart.RollBar(start: Double($0 - start) * bpb, chord: song.chord(atBar: $0)) }
            // Through the count-in the strip is already moving (Bart, 2026-12-18: "at least TWO
            // quarter note of the scroll bar moving before i have to hit a note"): the first bar
            // comes in from a bar away and its first note meets the line on the downbeat.
            chart.rollNow = Double(bar - start) * bpb + (counting ? max(-bpb, min(0, tick / Double(tpb))) : chart.beat)
            // The lanes of the whole part, so they hold still from section to section.
            let all = game.notes(from: 0, to: Double(song.bars * tpBar)).map(\.note.n)
            chart.rollKeys = Self.lanes(all)
            chart.rollPlayed = Set(all)
        }
        chart.bars = bars
        return chart
    }

    /// A lesson: the step's chorus. The bars carry the rhythm the step asks for; a step for the
    /// right hand (a scale, five notes, a riff) has its notes in the strip.
    func lessonChart() -> PlayChart {
        let step = engine.step
        let tpb = audio.band.ticksPerBeat, tpBar = 4 * tpb
        let key = "\(engine.stepIndex)"
        if key != chartStep {
            chartStep = key
            chartExpected = step.kind == .card ? [] : content.expected(step, ticksPerBeat: tpb)
            chartMarks = [:]
        }
        // A new chorus starts with a clean chart.
        if chorus != chartChorus { chartChorus = chorus; chartMarks = [:] }
        // How the bar's first chord landed: a mark that comes in on beat 1 is this bar's; an
        // early one on beat 4 is the next bar's.
        if let m = lesson.lastNote, m.seq != chartSeq {
            chartSeq = m.seq
            let mark: PlayChart.Mark? = m.kind == .early ? .early : m.kind == .late ? .late : m.kind == .missed ? .missed : nil
            if let mark {
                if beat == 3, mark == .early { chartMarks[(bar + 1) % max(1, form.count)] = mark }
                else if beat == 0 || (beat == 1 && mark == .missed) { chartMarks[bar] = chartMarks[bar] ?? mark }
            }
        }

        var chart = PlayChart()
        chart.figure = step.kind == .card ? nil : step.figure
        chart.hands = handWalk(step)
        let expected = chartExpected
        chart.bars = form.enumerated().map { i, f in
            PlayChart.Bar(chord: f.chord,
                          onsets: expected.isEmpty ? nil : expected.filter { $0.bar == i }.map { Double($0.tick - i * tpBar) / Double(tpb) },
                          mark: chartMarks[i])
        }
        chart.current = countIn != nil || !playing && heardTick <= 0 ? nil : bar
        let inChorus = heardTick.truncatingRemainder(dividingBy: Double(tpBar))
        chart.beat = playing ? max(0, inChorus / Double(tpb)) : Double(beat)

        // Both hands, or one hand's chords: the keyboard reaches every key the step asks for.
        let both = step.hand == "both"
        if both || step.cycle == nil, let lo = expected.map(\.display).min(), let hi = expected.map(\.display).max() {
            chart.span = lo...hi
        }
        // The strip is the right hand's line: in a step for both hands, without the left's chords.
        let line = both ? expected.filter { $0.right == true } : expected
        let melodic = both ? Set(line.map(\.tick)).count == line.count && !line.isEmpty : lesson.rightHand || step.cycle != nil
        if melodic && !expected.isEmpty {
            // The strip scrolls (`PlayChart`): the bar before the line to the bars after it, the
            // chorus round again past its last bar (the band loops it).
            let expected = line
            let n = max(1, form.count), chorusTicks = n * tpBar
            let ticks = Array(Set(expected.map(\.tick))).sorted()
            let at = chart.current ?? bar
            let from = at - PlayChart.rollLead, to = at + PlayChart.rollBarsShown + 1
            var notes: [PlayChart.Note] = []
            // Counting in, nothing is behind the line: the strip runs up to bar 1 (below).
            for b in from..<to where b >= 0 || countIn == nil {
                let f = ((b % n) + n) % n, shift = (b - f) * tpBar
                for (i, e) in expected.enumerated() where e.bar == f {
                    // A step's note has no length of its own: it lasts until the next one, a beat at most.
                    let next = ticks.first { $0 > e.tick } ?? (ticks.first.map { $0 + chorusTicks } ?? e.tick + tpb)
                    let length = min(Double(tpb), Double(next - e.tick)) / Double(tpb)
                    notes.append(PlayChart.Note(id: (b - from) * 10_000 + i, key: e.display, start: Double(e.tick + shift) / Double(tpb),
                                                length: max(0.25, length), finger: e.finger))
                }
            }
            chart.roll = notes
            chart.rollBars = (from..<to).map { b in PlayChart.RollBar(start: Double(b * 4), chord: form[((b % n) + n) % n].chord) }
            // Through the count-in the strip is already moving, as in a song (`songChart`).
            let counted = countIn != nil ? max(-4, min(0, heardTick / Double(tpb))) : 0
            chart.rollNow = Double(at * 4) + (chart.current == nil ? counted : chart.beat)
            chart.rollKeys = Self.lanes(expected.map(\.display))
            chart.rollPlayed = Set(expected.map(\.display))
        }
        return chart
    }

    /// The strip's keys: the notes' own span with a key of air each side, an octave at least.
    static func lanes(_ keys: [Int]) -> ClosedRange<Int> {
        guard let lo = keys.min(), let hi = keys.max() else { return 60...72 }
        let short = max(0, 12 - (hi - lo))
        return (lo - 1 - short / 2)...(hi + 1 + (short + 1) / 2)
    }
}
