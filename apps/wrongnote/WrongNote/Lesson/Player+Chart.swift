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
            let row = (bar - start) / PlayChart.barsPerRow
            let rowTick = (start + row * PlayChart.barsPerRow) * tpBar
            chart.roll = notes.filter { $0.note.t >= rowTick && $0.note.t < rowTick + PlayChart.barsPerRow * tpBar }.map {
                PlayChart.Note(id: $0.index, key: $0.note.n, start: Double($0.note.t - rowTick) / Double(tpb),
                               length: Double($0.note.len) / Double(tpb), finger: game.finger($0.index), missed: $0.status == .missed)
            }
            chart.rollKeys = Self.lanes(notes.map(\.note.n))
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
            let expected = line
            let row = bar / PlayChart.barsPerRow
            let rowTick = row * PlayChart.barsPerRow * tpBar
            let ticks = Array(Set(expected.map(\.tick))).sorted()
            chart.roll = expected.enumerated().filter { $0.element.tick >= rowTick && $0.element.tick < rowTick + PlayChart.barsPerRow * tpBar }.map { i, n in
                // A step's note has no length of its own: it lasts until the next one, a beat at most.
                let next = ticks.first { $0 > n.tick } ?? n.tick + tpb
                let length = min(Double(tpb), Double(next - n.tick)) / Double(tpb)
                return PlayChart.Note(id: i, key: n.display, start: Double(n.tick - rowTick) / Double(tpb), length: max(0.25, length), finger: n.finger)
            }
            chart.rollKeys = Self.lanes(expected.map(\.display))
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
