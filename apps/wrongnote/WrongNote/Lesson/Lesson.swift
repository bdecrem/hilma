import Foundation

/// A lesson as content (`Takt/Content/lesson-*.json`): the form, the band, the steps with their
/// expected notes, tempos, gates and coach lines. New lessons are data, not code (brief §5).
struct Lesson: Decodable {
    struct Chord: Decodable {
        let numeral: String
        /// Pitch class of the root, C = 0.
        let root: Int
    }

    struct NoteRange: Decodable {
        let low: Int
        let high: Int
    }

    struct LessonChannel: Decodable {
        let name: String
        let channel: String
        /// The tempo that unlocks it; nil = playing from the start.
        let unlockAt: Int?
    }

    /// One keyboard of a "keys" card: a word for what it is ("Major"), a line under it ("Left
    /// hand · the chords"), its keys (MIDI, C4 = 60) with a finger each, and the keys to light.
    struct KeyGroup: Decodable, Equatable {
        let title: String
        let line: String
        let notes: [Int]
        var fingers: [Int]? = nil
        var mark: [Int]? = nil
        /// Spell the black keys as sharps (E major's G♯, A major's C♯); flats without it.
        var sharps: Bool? = nil
    }

    struct PatternNote: Decodable {
        /// 1-based beat in the bar.
        let beat: Int
        /// Ticks after the beat (12 per beat; the shuffle's late eighth is 8).
        let tick: Int?
        /// Chord tone: root, third, fifth, sixth, seventh, octave. Or `semitones` from the root
        /// (negative for the octave below: the left hand's scale).
        let tone: String?
        let semitones: Int?
        /// 0-based bar inside the step's `cycle` (a run over several bars); nil = every bar.
        let bar: Int?
        /// The finger that plays it (1 thumb … 5 pinky), shown on the keyboard and in the step's intro.
        let finger: Int?
        /// Only in the bars of this chord (a name of the step's `chords`): a voicing of its own per
        /// chord, the way a hand voice-leads a progression (Am as A C E, F as A C F). Nil: every bar.
        let chord: String?
        /// The key itself (MIDI, C4 = 60) instead of a tone from the chord's root: the improv
        /// teacher's idea, written for a backing in one place (`Improv.versionStep`).
        var note: Int? = nil
        /// "left" or "right" in a step for both hands (`Step.hand` "both"): whose finger it is.
        /// Nil: the step's one hand.
        var hand: String? = nil

        var interval: Int? { semitones ?? tone.flatMap { Lesson.tones[$0] } }
    }

    struct Coach: Decodable {
        let intro: String
        /// The bar before a change. {next}: the next chord.
        let change: String?
        /// Any other bar. {chord}: this bar's chord.
        let hold: String?
        /// Bar 1 after a clean chorus that counts. {left}: choruses still to go, as a word.
        let clean: String?
        /// Bar 1 after a chorus that wasn't clean. {problem}: the Scorer's first finding.
        let again: String?
        /// Bar 1 after a chorus you joined late (not judged).
        let join: String?
        /// Bar 1 after a clean chorus below the step tempo. {tempo}, {gateTempo}.
        let slow: String?
        /// Once the gate passes.
        let passed: String?
        /// The gate's attempts ran out this session.
        let tomorrow: String?
        /// Ramp: a clean chorus that also unlocks a channel. {channel}: its name.
        let unlock: String?
        /// Payoff: the bars the band sits out.
        let alone: String?
    }

    struct Ramp: Decodable {
        let from: Int
        let to: Int
        let by: Int
        /// The last tempo is played clean too: 60, 70, then 80 itself passes (Bart, 2026-12-13:
        /// "you beat 60, then 70, then 80"). Without it, reaching `to` passes.
        let through: Bool?
    }

    enum Kind: String, Decodable {
        case play, card, ramp, payoff
        /// A play-mode step (a jam under a lesson): scored like a play step, but it never passes
        /// or hands over; a clean chorus marks the jam done and the band plays on.
        case jam
        /// A free jam, an improv: you play what you like over the band, and the take goes to the
        /// improv teacher (`IMPROV.md`). A `scale` (semitones from the key's root) the chorus
        /// should stay inside, or none (any note); `minNotes` at least. Its `pattern`, if any, is
        /// a starting idea: shown in the intro and played by Show me, never scored. Judged by the
        /// engine, not the Scorer; play mode like a jam (never passes, the band plays on).
        case free

        /// Play mode: a jam or a free jam.
        var isJam: Bool { self == .jam || self == .free }
    }

    /// Play mode: an optional jam under lesson `after`, open once that lesson is done, never
    /// blocking the next one. Its one step (`kind: jam`) comes after the lessons' steps.
    struct JamSpec: Decodable {
        let after: Int
        let title: String
        let skill: String
        let goal: String
        let step: String
        let theme: Theme?
    }

    /// What the player sees: a module (this file) of lessons, each a run of the engine's steps.
    struct Module: Decodable {
        let code: String
        let title: String
        let detail: String
    }

    /// The session's theme beside the coach: a glyph (`ThemeGlyph`), a title, one line.
    struct Theme: Decodable, Equatable {
        let glyph: String
        let title: String
        let line: String
    }

    struct LessonSpec: Decodable {
        let title: String
        /// The skill in five words: "Root on the 1, fifth on the 3".
        let skill: String
        /// What finishes it: "2 clean choruses at 70".
        let goal: String
        /// Step ids, in order. The first is never a card (a lesson opens on an intro).
        let steps: [String]
        let theme: Theme?
    }

    /// Lessons that aren't built yet: locked rows at the end of the module.
    struct LaterLesson: Decodable {
        let title: String
        let skill: String
    }

    /// The song a module ends on (2026-12-08, "Blues Chord Progressions: Slow Burn"): after the
    /// last lesson, a Stage song on one part and level, mastered at `grade` or better. A row of
    /// its own at the end of the module; the engine's lessons know nothing of it.
    struct SongGoal: Decodable {
        /// The bundled song's file ("song-slow-burn-triads"), its part and level, the grade.
        let name: String
        let part: String
        let difficulty: String
        let grade: String
        let title: String
        let skill: String
        let goal: String
        /// The lesson it follows (1-based) when the module has more than one (`songs`): its row
        /// sits under that lesson and opens once it is done. Nil: after the last lesson. A
        /// song never blocks the lessons after it.
        var after: Int? = nil
        /// The line that offers it when its lesson completes. Nil: the chord lesson's own.
        var invite: String? = nil
    }

    struct Step: Decodable {
        let id: String
        let kind: Kind
        let title: String
        let skill: String?
        let tempo: Int?
        let pattern: [PatternNote]?
        /// Bars the pattern spans before it repeats (1: every bar the same).
        let cycle: Int?
        /// "left" (default) or "right": the hand the intro draws. "both": each pattern note names
        /// its own (`PatternNote.hand`), and the intro draws the two.
        let hand: String?
        /// A run in another key than the module's ("A blues"): the run panel's name.
        let key: String?
        /// Spell the run's black keys as flats (D minor's B♭, F major's B♭). Nil: flats when the
        /// run's name ends in "blues", sharps otherwise.
        let flats: Bool?
        /// The band channels this step plays (keys of `channels`: "drums", "bass"…); the rest are
        /// muted and hidden. Nil: the module's channels with their unlock tempos.
        let band: [String]?
        /// The band transposed by this many semitones (the minor blues in another key).
        let transpose: Int?
        /// The band's feel under the step. "straight": the shuffle's late eighth (tick 8 of 12)
        /// plays on the straight eighth (tick 6), so a run in straight eighths sits on the hat
        /// instead of between its hits; "shuffle" keeps the band as written. Nil: straight when
        /// the pattern has a note off the shuffle's grid (a tick that is neither 0 nor 8).
        let feel: String?
        /// The band file under this step instead of the module's (a Stage song's, `song-…`: an
        /// improv over one of our songs, its tail bar cut so it loops by the step's form).
        var backing: String? = nil
        /// This step's own form and chords (a key of its own); nil: the module's.
        let form: [String]?
        let chords: [String: Chord]?
        /// Clean choruses to pass (not necessarily in a row).
        let gate: Int?
        let maxAttempts: Int?
        let ramp: Ramp?
        let aloneBars: [Int]?
        /// `free`: the pitch classes allowed, as semitones from the root of the first chord of
        /// the step's form; and the notes a chorus needs to count (default 8).
        let scale: [Int]?
        let minNotes: Int?
        let card: String?
        /// A card's picture, drawn live to the band (`CardFigure`): "form" the twelve bars with
        /// their numerals, the bar being played lit; "chords" each chord of the form on a small
        /// keyboard with the card's own `pattern` as its keys and fingers. A card with a picture
        /// is an explanation, and may open a lesson.
        var figure: String? = nil
        /// The picture "keys": one small keyboard a group, side by side (the left hand's chord
        /// beside the right hand's scale; five notes beside six), with the keys that make the
        /// point lit and the rest outlined.
        var keys: [KeyGroup]? = nil
        /// What to do, in a sentence or two: the step's intro, and the "Next" of the step before.
        let about: String?
        let coach: Coach
    }

    let code: String
    let title: String
    /// A scale module: the key the runs are in ("A minor"), for the run panel.
    let key: String?
    let module: Module
    let lessons: [LessonSpec]
    let later: [LaterLesson]?
    let jams: [JamSpec]?
    let band: String
    let chords: [String: Chord]
    let form: [String]
    let range: NoteRange
    /// Where the keyboard shows a root: the root's pitch class above this note (48 = C3).
    let displayRoot: Int
    let channels: [LessonChannel]
    let steps: [Step]
    var song: SongGoal? = nil
    /// Songs between the lessons (2026-12-09, the A minor suite): each after its `after` lesson.
    var songs: [SongGoal]? = nil

    /// Every song of the module in row order, with the lesson each follows.
    var songGoals: [(goal: SongGoal, after: Int)] {
        ((songs ?? []) + (song.map { [$0] } ?? [])).map { ($0, $0.after ?? lessons.count) }
            .enumerated().sorted { ($0.element.1, $0.offset) < ($1.element.1, $1.offset) }.map(\.element)
    }

    static let tones = ["root": 0, "second": 2, "minorThird": 3, "third": 4, "fourth": 5, "flatFifth": 6, "fifth": 7,
                        "sixth": 9, "seventh": 10, "majorSeventh": 11, "octave": 12, "ninth": 14]

    /// Loads a bundled lesson and checks it. Bad content is a build error, so it traps.
    static func bundled(_ name: String) -> Lesson {
        guard let url = Bundle.main.url(forResource: name, withExtension: "json") else {
            fatalError("lesson \(name).json is not in the bundle")
        }
        let lesson: Lesson
        do {
            lesson = try JSONDecoder().decode(Lesson.self, from: Data(contentsOf: url))
        } catch {
            fatalError("lesson \(name).json: \(error)")
        }
        lesson.validate()
        return lesson
    }

    private func validate() {
        for chord in form where chords[chord] == nil { fatalError("lesson \(code): no chord \(chord)") }
        let ids = lessons.flatMap(\.steps)
        if ids != steps.filter({ !$0.kind.isJam }).map(\.id) { fatalError("lesson \(code): the lessons must cover every step, in order (\(ids))") }
        if steps.prefix(ids.count).contains(where: { $0.kind.isJam }) { fatalError("lesson \(code): jam steps come after the lessons' steps") }
        for j in jams ?? [] {
            guard let s = steps.first(where: { $0.id == j.step }), s.kind.isJam else { fatalError("lesson \(code): jam \(j.title) needs a jam step \(j.step)") }
            if !(1...lessons.count).contains(j.after) { fatalError("lesson \(code): jam \(j.title) after lesson \(j.after)?") }
        }
        for s in steps where s.kind.isJam && !(jams ?? []).contains(where: { $0.step == s.id }) { fatalError("lesson \(code): jam step \(s.id) belongs to no jam") }
        let names = Set(channels.map(\.channel))
        for s in steps {
            for b in s.band ?? [] where !names.contains(b) { fatalError("lesson \(code) step \(s.id): band channel \(b) is not in the module") }
            if let f = s.form, f.count != form.count { fatalError("lesson \(code) step \(s.id): a form of \(f.count) bars, the module's has \(form.count)") }
            for chord in form(of: s) where chords(of: s)[chord] == nil { fatalError("lesson \(code) step \(s.id): no chord \(chord)") }
        }
        for l in lessons {
            let first = steps.first { $0.id == l.steps[0] }
            if first?.kind == .card, first?.figure == nil { fatalError("lesson \(code): lesson \(l.title) starts on a card with no picture") }
        }
        for (g, after) in songGoals {
            if !(1...lessons.count).contains(after) { fatalError("lesson \(code): song \(g.name) after lesson \(after)?") }
            if Bundle.main.url(forResource: g.name, withExtension: "json") == nil { fatalError("lesson \(code): song \(g.name) is not in the bundle") }
            if Song.PartKey(rawValue: g.part) == nil || GameEngine.Difficulty(rawValue: g.difficulty) == nil || GameEngine.Result.floor(of: g.grade) == nil {
                fatalError("lesson \(code): the song needs a part, a level and a grade (\(g.part), \(g.difficulty), \(g.grade))")
            }
        }
        for step in steps {
            let c = step.coach
            func need(_ ok: Bool, _ what: String) {
                if !ok { fatalError("lesson \(code) step \(step.id): a \(step.kind) step needs \(what)") }
            }
            switch step.kind {
            case .card:
                need(step.card != nil, "card text")
                need(step.figure == nil || ["form", "chords", "keys", "find"].contains(step.figure!), "a picture the app can draw (form, chords, keys, find)")
                need(step.figure != "find" || (step.pattern ?? []).contains { $0.finger != nil } && step.pattern!.allSatisfy { $0.finger != nil },
                     "its shapes (pattern), a finger on every note")
                need(step.figure != "keys" || !(step.keys ?? []).isEmpty && step.keys!.allSatisfy { !$0.notes.isEmpty && ($0.fingers ?? $0.notes).count == $0.notes.count },
                     "its keyboards (keys), a finger a note where fingers are given")
                continue
            case .play:
                need(step.figure == nil || step.figure == "hands", "a picture over the bars the app can draw (hands)")
                need(step.tempo != nil && step.gate != nil, "tempo and gate")
                need(c.clean != nil && c.again != nil && c.slow != nil && c.passed != nil, "clean, again, slow and passed lines")
                need(step.maxAttempts == nil || c.tomorrow != nil, "a tomorrow line with maxAttempts")
            case .jam:
                need(step.tempo != nil, "tempo")
                need(c.clean != nil && c.again != nil, "clean and again lines")
            case .free:
                need(step.tempo != nil, "tempo")
                need(step.scale.map { !$0.isEmpty } ?? true, "a scale with notes in it, or none")
                need(c.clean != nil && c.again != nil && c.change != nil && c.hold != nil && c.join != nil, "clean, again, change, hold and join lines")
                if step.pattern == nil { continue }
            case .ramp:
                guard let r = step.ramp else { fatalError("lesson \(code) step \(step.id): a ramp step needs ramp") }
                need(r.by > 0 && r.to > r.from, "a rising ramp")
                need(step.figure == nil || step.figure == "hands", "a picture over the bars the app can draw (hands)")
                need(c.clean != nil && c.again != nil && c.slow != nil && c.unlock != nil && c.passed != nil,
                     "clean, again, slow, unlock and passed lines")
            case .payoff:
                need(step.tempo != nil, "tempo")
                need(step.aloneBars.map { !$0.isEmpty && $0.allSatisfy { (1...form.count).contains($0) } } ?? false,
                     "aloneBars inside the form")
                need(c.alone != nil && c.passed != nil, "alone and passed lines")
            }
            need(c.change != nil && c.hold != nil && c.join != nil, "change, hold and join lines")
            guard let pattern = step.pattern, !pattern.isEmpty else {
                fatalError("lesson \(code) step \(step.id): no pattern")
            }
            for p in pattern where (p.interval == nil && p.note == nil) || !(1...4).contains(p.beat) || !(0..<12).contains(p.tick ?? 0)
                || !(0..<(step.cycle ?? 1)).contains(p.bar ?? 0) {
                fatalError("lesson \(code) step \(step.id): bad pattern note \(p)")
            }
            if step.hand == "both" || pattern.contains(where: { $0.hand != nil }) {
                need(step.hand == "both" && pattern.allSatisfy { $0.hand == "left" || $0.hand == "right" }, "a hand (left or right) on every note of a step for both hands")
            }
            let stepChords = chords(of: step)
            for c in pattern.compactMap(\.chord) where stepChords[c] == nil {
                fatalError("lesson \(code) step \(step.id): pattern note for a chord \(c) the step has no bar of")
            }
            // A per-chord pattern covers every chord of the form, or none: a bar with nothing to
            // play would read as a rest the player can't tell from a missing voicing.
            let perChord = Set(pattern.compactMap(\.chord))
            let allPerChord = pattern.allSatisfy { $0.chord != nil }
            if !perChord.isEmpty && allPerChord {
                for c in form(of: step) where !perChord.contains(c) { fatalError("lesson \(code) step \(step.id): no voicing for \(c)") }
            }
        }
    }

    var formBars: [FormBar] { form.map { FormBar(chord: $0, numeral: chords[$0]!.numeral) } }

    /// A step's form and chords: its own key, or the module's.
    func form(of step: Step) -> [String] { step.form ?? form }
    func chords(of step: Step) -> [String: Chord] { step.chords ?? chords }
    func formBars(of step: Step) -> [FormBar] {
        let c = chords(of: step)
        return form(of: step).map { FormBar(chord: $0, numeral: c[$0]!.numeral) }
    }

    // MARK: Lessons over steps (0-based)

    /// The jam a step is, if it is one.
    func jam(ofStep i: Int) -> JamSpec? {
        steps.indices.contains(i) && steps[i].kind.isJam ? jams?.first { $0.step == steps[i].id } : nil
    }

    /// A free step's allowed pitch classes: its scale from the root of its form's first chord;
    /// every pitch class when it has none.
    func scale(of step: Step) -> Set<Int> {
        guard let scale = step.scale else { return Set(0..<12) }
        guard let first = form(of: step).first, let root = chords(of: step)[first]?.root else { return [] }
        return Set(scale.map { ((root + $0) % 12 + 12) % 12 })
    }

    func stepIndex(ofJam j: JamSpec) -> Int? { steps.firstIndex { $0.id == j.step } }

    /// The lessons' steps: everything before the first jam.
    var lessonStepCount: Int { steps.firstIndex { $0.kind.isJam } ?? steps.count }

    /// The lesson a step belongs to; a jam counts with the lesson it sits under.
    func lessonIndex(ofStep i: Int) -> Int {
        if let j = jam(ofStep: i) { return j.after - 1 }
        var n = 0
        for (l, spec) in lessons.enumerated() {
            n += spec.steps.count
            if i < n { return l }
        }
        return lessons.count - 1
    }

    func firstStep(ofLesson l: Int) -> Int {
        lessons.prefix(l).reduce(0) { $0 + $1.steps.count }
    }

    /// Reaching `step` (1-based) moves the module's record only inside the lessons opened in
    /// order: the next one or one before it. A map goal opens a step further on, and playing it
    /// says nothing about the lessons it skipped.
    func inOrder(step: Int, lessonsDone: Int) -> Bool {
        lessonIndex(ofStep: step - 1) <= lessonsDone
    }

    /// Lessons done, read off the highest step reached (1-based): a lesson is done once a later
    /// step than its last play step was reached. For records from before lessons existed.
    func lessonsDone(reachedStep: Int) -> Int {
        var done = 0
        for l in lessons.indices {
            let first = firstStep(ofLesson: l)
            let lastPlay = (first..<(first + lessons[l].steps.count)).last { steps[$0].kind != .card } ?? first
            guard reachedStep > lastPlay + 1 else { break }
            done = l + 1
        }
        return done
    }

    /// The notes a step expects in one chorus, in order, with ticks inside the chorus.
    func expected(_ step: Step, ticksPerBeat: Int) -> [ExpectedNote] {
        let pattern = (step.pattern ?? []).sorted { ($0.bar ?? 0, $0.beat, $0.tick ?? 0) < ($1.bar ?? 0, $1.beat, $1.tick ?? 0) }
        let cycle = step.cycle ?? 1
        var notes: [ExpectedNote] = []
        let chords = chords(of: step)
        for (bar, name) in form(of: step).enumerated() {
            let root = chords[name]!.root
            let here = pattern.filter { ($0.bar ?? 0) == bar % cycle && ($0.chord == nil || $0.chord == name) }
            for p in here {
                // A key of its own (the improv teacher's idea), or a tone from the bar's root.
                let display = p.note ?? displayRoot + root + p.interval!
                let together = here.filter { $0.beat == p.beat && ($0.tick ?? 0) == (p.tick ?? 0) }.count
                notes.append(ExpectedNote(
                    tick: (bar * 4 + p.beat - 1) * ticksPerBeat + (p.tick ?? 0),
                    bar: bar,
                    pitchClass: (display % 12 + 12) % 12,
                    display: display,
                    finger: p.finger,
                    chord: together > 1,
                    right: p.hand.map { $0 == "right" }))
            }
        }
        return notes
    }
}

extension Lesson.Step {
    /// Straight eighths under this step (see `feel`): the band plays on the straight grid.
    var straight: Bool {
        if let feel { return feel == "straight" }
        return (pattern ?? []).contains { let t = $0.tick ?? 0; return t != 0 && t != 8 }
    }
}

/// One note the lesson expects: when (ticks into the chorus), which pitch class, and the key
/// the keyboard strip shows for it.
extension Lesson {
    /// A scale step's fingering as a line (`LessonState.Run.fingerLine`), from one pass of its
    /// run; nil for a step that isn't a run.
    func fingerLine(step id: String) -> String? {
        guard let step = steps.first(where: { $0.id == id }), step.cycle != nil, let pattern = step.pattern else { return nil }
        let one = expected(step, ticksPerBeat: 12).prefix(pattern.count)
        guard !one.contains(where: \.chord) else { return nil }
        return LessonState.Run.fingerLine(one.map { .init(key: $0.display, finger: $0.finger ?? 0) }, right: step.hand == "right")
    }
}

struct ExpectedNote: Equatable {
    let tick: Int
    /// 0-based bar of the form.
    let bar: Int
    let pitchClass: Int
    let display: Int
    var finger: Int? = nil
    /// Part of a chord: other expected notes share its tick. The timing window is wider.
    var chord = false
    /// In a step for both hands: the right hand's note (false: the left's). Nil: the step's hand.
    var right: Bool? = nil
}

extension String {
    /// Fills `{name}` placeholders in a coach line.
    func filled(_ values: [String: String]) -> String {
        var s = self
        for (k, v) in values { s = s.replacingOccurrences(of: "{\(k)}", with: v) }
        return s
    }
}
