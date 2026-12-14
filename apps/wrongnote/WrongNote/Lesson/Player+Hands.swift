import Foundation

/// The shapes the hands picture (`HandsFigure`) draws: a lesson step's, from its pattern, and a
/// song's chord part's, from the notes of the section being played.
extension Player {
    /// A step that asks for the picture: a Find it card (figure `find`, its own pattern walked
    /// shape by shape) or a step played with the band (figure `hands`, the hands over the bars).
    /// A step with a `cycle` is walked once through (a run up and back); any other, bar by bar
    /// through the form.
    func handWalk(_ step: Lesson.Step) -> HandWalk? {
        guard step.figure == "find" || step.figure == "hands", step.pattern != nil else { return nil }
        let id = "\(content.code)/\(step.id)"
        if let walk = HandWalk.built[id] { return walk }
        let tpb = audio.band.ticksPerBeat
        let form = content.form(of: step)
        let once = step.figure == "find" && step.cycle != nil
        let right = step.hand == "right"
        let notes = content.expected(step, ticksPerBeat: tpb)
            .filter { !once || $0.bar < step.cycle! }
            .map { HandWalk.Note(tick: $0.tick, bar: $0.bar, key: $0.display, finger: $0.finger, right: $0.right ?? right) }
        let walk = HandWalk(id: id, notes: notes, ticksPerBeat: tpb, length: Double(form.count * 4), loops: step.figure == "hands",
                            merge: step.figure == "hands", name: { form[$0] })
        HandWalk.built[id] = walk
        return walk
    }

    /// A song's chords in the bars on screen, when every shape fits a hand and every key has its
    /// finger: the left hand's unless the note says the right (`Song.Note.h`).
    func songHands(_ game: GameEngine, notes: [(index: Int, note: Song.Note, status: GameEngine.Status)], start: Int, end: Int) -> HandWalk? {
        let tpBar = game.ticksPerBar
        let walkNotes = notes.map { n in
            HandWalk.Note(tick: n.note.t - start * tpBar, bar: n.note.t / tpBar - start, key: n.note.n,
                          finger: game.finger(n.index), right: n.note.h == "r")
        }
        return HandWalk(id: "\(game.song.name)/\(start)", notes: walkNotes, ticksPerBeat: game.ticksPerBeat,
                        length: Double((end - start) * 4), loops: false, merge: true) { game.song.chord(atBar: start + $0) }
    }
}
