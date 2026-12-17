import Foundation

/// Runs a lesson's steps against the transport: the notes each chorus expects, the verdict on
/// each chorus, the gates, the ramp, the unlocks, the payoff and what the coach says. Pure logic
/// on the main thread: the Player feeds it the heard transport position every display frame and
/// every key press, and carries out its actions (tempo, unlocks, the band sitting out); it never
/// touches audio itself. Everything it shows changes on a heard downbeat (principle 5).
///
/// A chorus is judged at the downbeat that ends it. Presses up to half a beat before a chorus
/// belong to it (an early first note). A chorus with no presses is not judged; neither is one
/// you joined after bar 1 when you weren't playing the chorus before ("you join the band"), nor
/// one that began before its step did.
///
/// On a play step whose pattern is a run (a `cycle`, the same notes every cycle of the form),
/// the judged unit is the run, not the chorus (2026-11-04: Bart's C major eighths, 8 of 13 runs
/// with every note in the window and 0 of 5 choruses, one weak run sinking two good ones each
/// time): `loopTicks` is the cycle's length and `expected` one run, so a verdict, a clean count,
/// the gate and the plan's goals all go run by run. A chord step, a jam and the A1 lessons
/// keep the chorus (`chorusTicks`).
///
/// The steps (brief §4):
/// - play: clean choruses add up toward the gate, not necessarily in a row, and count only at the
///   step's tempo or faster. With `maxAttempts`, judged choruses run out and the step holds.
/// - card: nothing is scored; `continueCard()` moves on, and the next step starts with the next
///   chorus.
/// - ramp: each clean chorus at the ramp's tempo raises it by `by` (from bar 2 of the next chorus:
///   the renderer applies tempo on a downbeat, and the verdict is heard on one); channels unlock
///   as the tempo reaches their `unlockAt`; reaching `to` passes.
/// - payoff: the next chorus plays with the band out for `aloneBars`; playing it through (any
///   presses) finishes the lesson. A silent chorus arms the next one.
/// A step that passes on a downbeat hands over at once: the next chorus belongs to the next step,
/// and the coach shows the passed line for two bars, then the new step's intro for two.
final class LessonEngine {
    enum Action: Equatable {
        case tempo(Int)
        /// Flex turned the band to this tempo (`FlexTempo`).
        case flex(Int)
        /// Unmute a lesson channel (index into `lesson.channels`).
        case unlock(Int)
        /// The band sits out between these absolute ticks.
        case silence(from: Double, to: Double)
        /// The band in another key (0 = as written).
        case transpose(Int)
        case finished
    }

    /// How the last note landed, live (the chorus verdict comes at its end): the lesson's needle.
    struct NoteMark: Equatable {
        enum Kind { case hit, early, late, wrong, missed }
        let kind: Kind
        /// Signed, negative = early; nil for a missed note.
        let offsetMs: Double?
        /// The hit window it was judged against.
        let windowMs: Double
        /// Counts up with every mark, so the same mark twice still moves the needle.
        let seq: Int
    }

    /// A lesson as its intro shows it: number, title, goal, what to do, and which finger plays
    /// which tone (from the step the intro opens).
    struct StepInfo: Equatable {
        let number: Int
        let count: Int
        let title: String
        let skill: String
        let goal: String
        let about: String?
        let kind: Lesson.Kind
        /// (finger, tone), in the order the pattern plays them: a row for each tone a finger plays
        /// (the boogie's thumb has two, the sixth and the seventh).
        let fingers: [Finger]
        /// A run (more than four notes, one at a time): the fingers in playing order, instead of
        /// the legend. Chords keep the legend however many hits a bar they have.
        let fingering: [Int]
        let rightHand: Bool
        /// Play mode: `number` is the lesson it sits under.
        var jam = false
        /// A step for both hands: the left hand and the right, each with its fingers and keys on
        /// the first chord, lowest key first for a chord, in playing order for a line.
        var hands: [Hand] = []
        struct Hand: Equatable {
            let right: Bool
            let fingers: [Int]
            /// The key under each finger, by letter ("B♭").
            let keys: [String]
            /// "on the 1", "on the 2 and the 4", "on every beat".
            let when: String
        }
        struct Finger: Equatable {
            let finger: Int
            let tone: String
            /// The beats it plays on.
            let beats: [Int]
            /// The beats it plays just before (a hit on the late eighth of 2 is before the 3).
            var before: [Int] = []

            /// "on the 1 and the 3", "on every beat", "on the 1 and just before the 3".
            var when: String {
                let on = beats == [1, 2, 3, 4] ? "on every beat" : beats.isEmpty ? "" : "on the " + beats.map(String.init).joined(separator: " and the ")
                let pre = before.isEmpty ? "" : "just before the " + before.map(String.init).joined(separator: " and the ")
                return [on, pre].filter { !$0.isEmpty }.joined(separator: " and ")
            }
        }
    }

    /// A lesson just passed: its number and title, a card that closes it, and the next lesson
    /// (nil after the last).
    struct Complete: Equatable {
        let number: Int
        let done: String
        let card: String?
        let next: StepInfo?
    }

    /// Where the hand was and where the step is: octaves off (positive: too high), the keys
    /// just played, and the step's first key.
    struct OctaveOff: Equatable {
        let octaves: Int
        let played: [Int]
        let start: Int
    }

    struct Output: Equatable {
        var step = 1
        var stepCount = 1
        var stepKind = Lesson.Kind.play
        var stepTitle = ""
        /// The card's text while a card step is up.
        var card: String?
        /// The lesson (1-based) the current step belongs to, and its goal.
        var lesson = 1
        var lessonCount = 1
        var lessonTitle = ""
        var goal = ""
        var clean = 0
        var gate = 0
        var passed = false
        /// The gate's attempts ran out this session.
        var holding = false
        var coach = ""
        var lastChorus: String?
        var lastChorusDetail: String?
        /// Keyboard: the key for now and the next different one (MIDI notes).
        var nowNote: Int?
        var nextNote: Int?
        /// Every key of the note (or chord) to play now, and of the next different one.
        var nowNotes: Set<Int> = []
        var nextNotes: Set<Int> = []
        /// Lesson channels the lesson has opened (indices into `lesson.channels`).
        var unlocked: Set<Int> = []
        var rampTarget: Int?
        var finished = false
        var lastNote: NoteMark?
        /// A play step waiting for Start (gated engines): its intro takes the pads' place.
        var intro: StepInfo?
        /// The step stopped itself: the right notes, the wrong octave.
        var octave: OctaveOff?
        /// A step just passed (gated engines): Lesson complete, and the next step.
        var complete: Complete?
        /// Keys of the current bar's notes → the finger for each (a run: every key of the run).
        var fingers: [Int: Int] = [:]
        /// Index into the chorus's expected notes of the one being played now (a run's position).
        var nowIndex: Int?
        /// A jam (play mode): no gate, nothing to pass; `lesson` is the one it sits under.
        var jam = false
        /// The session's theme (the lesson's or the jam's), the fingers its pattern uses and
        /// the hand, for the theme card.
        var theme: Lesson.Theme?
        var handFingers: Set<Int> = []
        var rightHand = false
        /// The tempo the step counts at (a ramp: its next target); nil on a card.
        var stepTempo: Int?
    }

    struct Verdict {
        /// 0-based chorus of the transport.
        let chorus: Int
        let step: Int
        let skill: String?
        /// nil: joined late, not judged.
        let result: ChorusResult?
        let tempo: Double
        /// It counts toward the step's gate (or the ramp).
        let counted: Bool
        let clean: Int
        let gate: Int
        let line: String
        /// The jam's step id when the chorus was a jam's (a free jam's too).
        var jam: String? = nil
        /// The step's id (the plan's goals are keyed by it).
        var stepId = ""
        /// A free jam's chorus: the notes played, and the ones outside the scale.
        var free: FreeResult? = nil
    }

    /// One chorus of a free jam (`Lesson.Kind.free`): how many notes, which fell outside the
    /// scale. It counts when none did and there were enough.
    struct FreeResult: Equatable {
        let notes: Int
        let outside: [Int]
        let enough: Bool
        var inScale: Bool { outside.isEmpty }
    }

    /// The payoff chorus, for the result screen: every press with its tick inside the chorus.
    struct Finish: Equatable {
        struct Press: Equatable {
            let note: Int
            /// From the chorus's bar 1 (an early first note is negative).
            let tick: Double
            var velocity: Float = 0.8
            var lengthTicks: Double = 6
        }
        let code: String
        /// Bars in the chorus.
        let bars: Int
        let presses: [Press]
        let expected: [ExpectedNote]
        /// 0-based bars the band sat out.
        let aloneBars: [Int]
        let tempo: Int
        let summary: String
        let detail: String?
    }

    let lesson: Lesson
    let rules: ScoringRules
    let ticksPerBeat: Int
    /// The judged unit: a run's cycle on a scale step, the chorus otherwise.
    private(set) var loopTicks: Int
    /// The form's length: the band's loop.
    let chorusTicks: Int
    private(set) var output = Output()
    private(set) var stepIndex = 0
    private(set) var expected: [ExpectedNote] = []
    private(set) var finish: Finish?
    var onVerdict: ((Verdict) -> Void)?
    var onAction: ((Action) -> Void)?

    private var presses: [PlayedNote] = []
    /// Live marks: expected notes (chorus × count + index) already matched, or answered with a
    /// wrong note; the tick checked for misses through; the last press, so a player who has
    /// stopped playing isn't shown a miss on every note.
    private var liveMatched: Set<Int> = []
    private var liveWrong: Set<Int> = []
    private var liveChecked = 0.0
    private var lastPressTick = -Double.infinity
    private var markSeq = 0
    /// The next chorus to judge, and the first one the current step judges.
    private var nextChorus = 0
    private var firstChorus = 0
    private var epoch: Int?
    private var heardTick = 0.0
    private var heardTempo = 0.0
    private var stepStartBar = 0
    private var attempted: Set<Int> = []
    /// Slowest tempo in each chorus, and the tempo at its end, from display frames and presses.
    private var minTempo: [Int: Double] = [:]
    private var endTempo: [Int: Double] = [:]
    private var verdict: (chorus: Int, line: String)?
    /// A line that holds the coach until a bar (a step that just passed).
    private var banner: (line: String, untilBar: Int)?
    private var clean = 0
    private var attempts = 0
    private var passed = false
    private var holding = false
    private var unlocked: Set<Int> = []
    private var rampTarget = 0
    /// The payoff's chorus.
    private var aloneChorus = 0
    /// The chorus a tempo change of ours lands in (on bar 2, the next heard downbeat): it is
    /// judged at the tempo it ends at, so the hand-over to a faster step doesn't waste a chorus.
    private var tempoChangeChorus: Int?

    /// Flex (the switch by the knob, `FlexTempo`): the band gives when the notes go wrong and
    /// comes back when they go right, never over the tempo the step counts at. A chorus the
    /// band spent any of under that tempo because of it doesn't count.
    var flex = false {
        didSet { if !flex { flexTempo.reset() } }
    }
    private var flexTempo = FlexTempo()
    /// Flex has the band under the step's tempo (from its ask until the band is back).
    private var flexHolding = false
    /// Choruses the band was held under the step's tempo in.
    private var flexLow: Set<Int> = []
    /// The tempo Flex asked for, and the one heard then: set until the band's tempo moves
    /// (the turn landed on its downbeat, or the knob overrode it).
    private var flexAsked: (bpm: Int, from: Int)?
    /// A tempo change waiting for the downbeat (the knob's or ours), as the host reports it.
    private var heardPending: Int?
    /// The tempo the player turned the knob to (Bart, 2026-12-12: "if I was already at 90, leave
    /// it at that bpm"). A step never slows the band below it: a step at 60, or a ramp from 60
    /// to 84, plays at 90 when the player has turned it there; a ramp still counts its clean
    /// choruses and brings its channels in on them. Set by the Player; this engine's module only.
    var playerTempo: Int?
    /// The tempo the band plays a step's `tempo` at: the player's own when it is faster.
    private func played(_ tempo: Int) -> Int { max(tempo, playerTempo ?? 0) }
    /// Ours asked the Player to stop and count the band back in (a ramp's step up): the epoch
    /// that brings keeps the coach's line.
    private var keepVerdict = false
    /// A play step waiting on its intro for Start.
    var isAwaiting: Bool { awaiting }

    var step: Lesson.Step { lesson.steps[stepIndex] }
    private var ticksPerBar: Int { 4 * ticksPerBeat }
    private var bars: Int { lesson.form.count }
    /// How far before a chorus its first press may land.
    private var lead: Double { Double(ticksPerBeat) / 2 }
    private var scoring: Bool { step.kind != .card && !passed && !holding && finish == nil && !awaiting }

    /// Gated (the app): a play step waits on its intro for Start, and a passed step holds on
    /// Lesson complete until the next one is started. Ungated (the checks, autoplay): steps hand
    /// over by themselves on the next chorus.
    let gated: Bool
    private var awaiting = false
    /// A step passed on a run that ends inside the chorus: the tick of the chorus's end, where
    /// it hands over (Bart, 2026-12-16: "the app is making me do an exercise, but then I get the
    /// COMPLETE screen before the exercise was completed": two clean three-bar runs passed
    /// Five notes at bar 6 of the twelve on screen, the band and the strip still going).
    private var handOverAt: Double?
    /// A lesson just passed: the step the next one starts on (past a closing card), and the card.
    private var completed: (lesson: Int, start: Int)?
    private var completedCard: String?

    init(lesson: Lesson, ticksPerBeat: Int, rules: ScoringRules = .init(), gated: Bool = false) {
        self.lesson = lesson
        self.rules = rules
        self.gated = gated
        self.ticksPerBeat = ticksPerBeat
        chorusTicks = lesson.form.count * 4 * ticksPerBeat
        loopTicks = chorusTicks
        guard let first = lesson.steps.first, first.kind == .play || (first.kind == .card && first.figure != nil) else {
            fatalError("lesson \(lesson.code): step 1 must be a play step, or a card with a picture")
        }
        startStep(0)
    }

    /// Jumps to a step (0-based): the menu's restart, DEBUG and the checks.
    func start(step index: Int) {
        precondition(lesson.steps.indices.contains(index), "no step \(index)")
        banner = nil
        finish = nil
        startStep(index)
    }

    /// The card's Continue: the next step starts with the next chorus (gated: its intro). A card
    /// that is the last step of its lesson (a lesson that is one card to play through, the 7
    /// chords step by step) ends the lesson in a gated engine: Lesson complete, the next waiting.
    func continueCard() {
        guard step.kind == .card else { return }
        let next = stepIndex + 1, l = lesson.lessonIndex(ofStep: stepIndex)
        if gated, completed == nil, next >= lesson.lessonStepCount || lesson.lessonIndex(ofStep: next) != l {
            completed = (l, next)
            completedCard = nil
            update()
            return
        }
        guard next < lesson.steps.count else { return }
        startStep(next)
    }

    /// The intro's Start: scoring begins with the next chorus (the Player restarts the band from
    /// the top, so that is the one after the count-in).
    func begin() {
        guard awaiting else { return }
        awaiting = false
        octave = nil
        offOctave = []
        firstChorus = Int(((heardTick - lead) / Double(loopTicks)).rounded(.up))
        stepStartBar = bar(at: heardTick)
        update()
    }

    /// Lesson complete's Start: the next lesson, its intro already read on that panel.
    func advance() {
        guard let c = completed, c.start < lesson.lessonStepCount else { return }
        completed = nil
        startStep(c.start)
        begin()
    }

    /// A step passed in a gated engine: the same lesson's next step starts at once (on its
    /// intro); the lesson's last play step ends it with Lesson complete, a closing card folded
    /// in, and the next lesson waiting.
    private func handOver(from i: Int) {
        let l = lesson.lessonIndex(ofStep: i)
        let end = lesson.lessonStepCount
        var next = i + 1
        var card: String?
        if next < end, lesson.steps[next].kind == .card, lesson.lessonIndex(ofStep: next) == l {
            card = lesson.steps[next].card
            next += 1
        }
        if card == nil, next < end, lesson.lessonIndex(ofStep: next) == l {
            startStep(next)
            return
        }
        completed = (l, next)
        completedCard = card
        update()
    }

    #if DEBUG
    /// `-StepComplete 1`: the current step as if just passed (screenshots of Lesson complete).
    func debugComplete() {
        guard gated else { return }
        passed = true
        awaiting = false
        handOver(from: stepIndex)
    }
    #endif

    func info(step i: Int) -> StepInfo {
        let s = lesson.steps[i]
        let l = lesson.lessonIndex(ofStep: i)
        let spec = lesson.lessons[l]
        let pattern = (s.pattern ?? []).sorted { ($0.bar ?? 0, $0.beat, $0.tick ?? 0) < ($1.bar ?? 0, $1.beat, $1.tick ?? 0) }
        // A pattern with a voicing per chord is shown on the first chord it names (the I); its
        // tones are that chord's ("third of E7"), since the same finger has another tone on the IV.
        let home = (s.pattern ?? []).first { $0.chord != nil }?.chord
        let shown = pattern.filter { $0.chord == nil || $0.chord == home }
        // Chords: two notes of the bar at one moment. A run is one note at a time.
        let chordal = Set(shown.map { [$0.bar ?? 0, $0.beat, $0.tick ?? 0] }).count < shown.count
        var seen: Set<String> = []
        // What a finger plays: the chord tone, or the key's letter where the pattern names keys.
        func label(_ p: Lesson.PatternNote) -> String { p.tone ?? p.note.map { Key.letter($0, flats: true) } ?? "" }
        let fingers = shown.compactMap { p -> StepInfo.Finger? in
            guard let f = p.finger, seen.insert("\(f) \(label(p))").inserted else { return nil }
            let mine = shown.filter { $0.finger == f && label($0) == label(p) }
            var beats: [Int] = [], before: [Int] = []
            for m in mine {
                if (m.tick ?? 0) == 0 { if !beats.contains(m.beat) { beats.append(m.beat) } }
                else if !before.contains(m.beat % 4 + 1) { before.append(m.beat % 4 + 1) }
            }
            let tone = p.tone.map { p.chord != nil ? "\($0) of \(p.chord!)" : $0 } ?? label(p)
            return .init(finger: f, tone: tone, beats: beats, before: before)
        }
        let run = pattern.count > 4 && !chordal ? pattern.compactMap(\.finger) : []
        // Both hands: one entry a hand, from the notes of the first chord.
        let hands: [StepInfo.Hand] = s.hand != "both" ? [] : [false, true].compactMap { right in
            let mine = shown.filter { ($0.hand == "right") == right }
            guard !mine.isEmpty else { return nil }
            var keys: [(finger: Int, key: Int)] = []
            for p in mine {
                guard let f = p.finger, let root = lesson.chords(of: s)[home ?? lesson.form(of: s)[0]]?.root else { continue }
                let key = p.note ?? lesson.displayRoot + root + (p.interval ?? 0)
                if !keys.contains(where: { $0.finger == f && $0.key == key }) { keys.append((f, key)) }
            }
            let onsets = Set(mine.map { [$0.bar ?? 0, $0.beat, $0.tick ?? 0] })
            // Several notes at one moment is a chord: lowest key first. A line stays in playing order.
            if onsets.count < mine.count { keys.sort { $0.key < $1.key } }
            let beats = Set(mine.filter { ($0.tick ?? 0) == 0 }.map(\.beat)).sorted()
            let late = mine.contains { ($0.tick ?? 0) != 0 }
            let when = beats == [1, 2, 3, 4] ? (late ? "on every beat and between" : "on every beat")
                : "on the " + beats.map(String.init).joined(separator: " and the ")
            return .init(right: right, fingers: keys.map(\.finger), keys: keys.map { Key.letter($0.key, flats: true) }, when: when)
        }
        if let j = lesson.jam(ofStep: i) {
            return StepInfo(number: j.after, count: lesson.lessons.count, title: j.title, skill: j.skill, goal: j.goal,
                            about: s.about, kind: s.kind, fingers: fingers, fingering: run, rightHand: s.hand == "right", jam: true, hands: hands)
        }
        return StepInfo(number: l + 1, count: lesson.lessons.count, title: spec.title, skill: spec.skill, goal: spec.goal,
                        about: s.about, kind: s.kind, fingers: fingers, fingering: run, rightHand: s.hand == "right", hands: hands)
    }

    /// The judged unit of a step: one run of a play step with a cycle when every cycle of the
    /// form expects the same notes (a scale, not a riff that follows the chords), else the
    /// chorus with all its notes.
    private func unit(of step: Lesson.Step) -> (ticks: Int, expected: [ExpectedNote]) {
        let all = step.pattern == nil ? [] : lesson.expected(step, ticksPerBeat: ticksPerBeat)
        // A play step, or the improv teacher's idea (the one kind of jam left with a pattern).
        guard step.kind == .play || step.kind == .jam, let cycle = step.cycle, cycle < lesson.form.count, lesson.form.count % cycle == 0, !all.isEmpty else {
            return (chorusTicks, all)
        }
        let ticks = cycle * ticksPerBar
        func shape(_ e: ExpectedNote, _ k: Int) -> [Int] { [e.tick - k * ticks, e.pitchClass, e.display, e.finger ?? 0, e.chord ? 1 : 0] }
        let first = all.filter { $0.tick < ticks }
        for k in 1..<(lesson.form.count / cycle) {
            let run = all.filter { $0.tick >= k * ticks && $0.tick < (k + 1) * ticks }
            guard run.count == first.count, zip(first, run).allSatisfy({ shape($0, 0) == shape($1, k) }) else { return (chorusTicks, all) }
        }
        return (ticks, first)
    }

    private func startStep(_ index: Int) {
        stepIndex = index
        let u = unit(of: step)
        expected = u.expected
        if u.ticks != loopTicks {
            // Another unit length: the unit being heard is the next to judge.
            loopTicks = u.ticks
            nextChorus = Int((heardTick / Double(loopTicks)).rounded(.down))
        }
        clean = 0
        attempts = 0
        passed = false
        handOverAt = nil
        holding = false
        octave = nil
        offOctave = []
        flexTempo.reset()
        flexLow = []
        completed = nil
        awaiting = gated && step.kind != .card
        verdict = nil
        // The first chorus that starts after now (an early first note's half beat counts).
        firstChorus = Int(((heardTick - lead) / Double(loopTicks)).rounded(.up))
        stepStartBar = max(bar(at: heardTick), banner?.untilBar ?? 0)
        presses.removeAll { chorus(ofPress: $0.tick) < firstChorus }

        let tempo: Int? = step.kind == .ramp ? step.ramp!.from : step.tempo
        if let tempo {
            if step.kind == .ramp { rampTarget = tempo }
            if Int(heardTempo.rounded()) != played(tempo) { changeTempo(played(tempo)) }
            unlock(upTo: tempo)
        }
        if step.kind == .payoff { armPayoff(firstChorus) }
        onAction?(.transpose(step.transpose ?? 0))
        update()
    }

    /// Opens every locked channel whose tempo has been reached; returns the names it opened.
    @discardableResult
    private func unlock(upTo tempo: Int) -> [String] {
        var names: [String] = []
        for (i, c) in lesson.channels.enumerated() {
            guard let at = c.unlockAt, at <= tempo, !unlocked.contains(i) else { continue }
            unlocked.insert(i)
            names.append(c.name)
            onAction?(.unlock(i))
        }
        return names
    }

    private func armPayoff(_ c: Int) {
        aloneChorus = c
        let alone = step.aloneBars!.sorted()
        let from = Double(c * loopTicks + (alone.first! - 1) * ticksPerBar)
        let to = Double(c * loopTicks + alone.last! * ticksPerBar)
        onAction?(.silence(from: from, to: to))
    }

    private func changeTempo(_ bpm: Int) {
        tempoChangeChorus = Int((heardTick / Double(loopTicks)).rounded(.down))
        // Mid-step (not on an intro, not a card), the Player stops the band and counts it back in.
        keepVerdict = !awaiting && step.kind != .card
        onAction?(.tempo(bpm))
    }

    private func bar(at tick: Double) -> Int { Int((tick / Double(ticksPerBar)).rounded(.down)) }

    private func chorus(ofPress tick: Double) -> Int { Int(((tick + lead) / Double(loopTicks)).rounded(.down)) }

    /// The tempo the step counts at, where Flex takes the band back to; nil where there is
    /// nothing to play to a tempo (a card).
    private var flexTop: Int? { (step.kind == .ramp ? rampTarget : step.kind == .card ? nil : step.tempo).map(played) }

    /// A note of the step went by, played right or not: Flex turns the band when it tips.
    private func flexNote(ok: Bool, chorus c: Int, index i: Int) {
        // An improv's pattern is only a starting idea: nothing there is a mistake.
        // One step a bar: while a turn of ours waits for its downbeat, nothing is weighed.
        guard flex, step.kind != .free, let top = flexTop, heardTempo > 0, flexAsked == nil else { return }
        let heard = Int(heardTempo.rounded())
        let now = heardPending ?? heard
        guard let t = flexTempo.note(ok: ok, onset: c * loopTicks + expected[i].tick, tempo: now, top: top,
                                     bottom: Player.tempoRange.lowerBound, bar: ticksPerBar) else { return }
        flexAsked = (t, heard)
        let here = Int((heardTick / Double(loopTicks)).rounded(.down))
        if t < top {
            flexHolding = true
            flexLow.insert(here)
            // Judged by its slowest bar, like any chorus the player slowed.
            if tempoChangeChorus == here { tempoChangeChorus = nil }
        }
        onAction?(.flex(t))
        banner = (t < now ? "Down to \(t). Play it right and the band comes back."
                  : t >= top ? "Back at \(t). It counts again." : "Good. Up to \(t).", bar(at: heardTick) + 2)
    }

    /// The transport position being heard now (absolute tick), every display frame. `pending`:
    /// a tempo change waiting for the downbeat.
    func heard(tick: Double, tempo: Double, rolling: Bool, epoch: Int, pending: Int? = nil) {
        // The band stopped while a passed step played its chorus out: nothing left to finish.
        let stopped = handOverAt != nil && self.epoch != nil && epoch != self.epoch
        if epoch != self.epoch {
            // First call, or the transport was stopped: it starts again from the top.
            let first = self.epoch == nil
            self.epoch = epoch
            presses.removeAll()
            attempted.removeAll()
            minTempo.removeAll()
            endTempo.removeAll()
            flexLow.removeAll()
            flexTempo.reset()
            if !keepVerdict { verdict = nil }
            keepVerdict = false
            liveMatched.removeAll()
            liveWrong.removeAll()
            liveChecked = tick
            lastPressTick = -.infinity
            heardTick = tick
            nextChorus = Int((tick / Double(loopTicks)).rounded(.down))
            firstChorus = Int(((tick - lead) / Double(loopTicks)).rounded(.up))
            stepStartBar = bar(at: tick)
            // Stop cleared the band's silence; the payoff arms again.
            if !first && step.kind == .payoff && finish == nil { armPayoff(firstChorus) }
        }
        heardTick = tick
        heardTempo = tempo
        heardPending = pending
        if let a = flexAsked, Int(tempo.rounded()) != a.from { flexAsked = nil }
        if rolling {
            let c = Int((tick / Double(loopTicks)).rounded(.down))
            minTempo[c] = min(minTempo[c] ?? .infinity, tempo)
            endTempo[c] = tempo
            if flexHolding {
                // Back at the step's tempo (ours, the knob's or a new step's): it counts again
                // from the next chorus that starts there.
                if flexAsked == nil, pending == nil, tempo >= Double(flexTop ?? 0) - 0.5 { flexHolding = false } else { flexLow.insert(c) }
            }
        }
        markMisses(through: tick)
        while tick >= Double((nextChorus + 1) * loopTicks) {
            let c = nextChorus
            judge(c)
            // A hand-over to a step with another unit length moved the cursor itself.
            if nextChorus == c { nextChorus += 1 }
        }
        // A passed step's chorus played out (or the band stopped, the epoch above): over now.
        if let at = handOverAt, tick >= at || stopped {
            handOverAt = nil
            handOver(from: stepIndex)
        }
        update()
    }

    /// Half a beat: how far from an expected note a press still belongs to it.
    private var reach: Double { Double(ticksPerBeat) / 2 }

    /// The keys a press can be right on while playing: the verdict's own range (`Scorer.judge`),
    /// which always covers the step's notes. (Bart, 2026-12-10, the teacher's version on
    /// Roosevelt Road, a loop with D5 and E5: "it never registers my notes as correct". The
    /// rules' range ends at C5, so those keys lit wrong, and Flex took the band down for them.)
    private var liveRange: ClosedRange<Int> {
        min(rules.low, expected.map(\.display).min() ?? rules.low)...max(rules.high, expected.map(\.display).max() ?? rules.high)
    }

    private func mark(_ kind: NoteMark.Kind, _ offsetMs: Double?, msPerTick: Double, window: Double? = nil) {
        markSeq += 1
        let tempo = 60000 / (msPerTick * Double(ticksPerBeat))
        output.lastNote = NoteMark(kind: kind, offsetMs: offsetMs, windowMs: window ?? rules.windowMs(tempo: tempo), seq: markSeq)
    }

    /// The press against the nearest expected note within half a beat: the right pitch class is
    /// a hit, rushed or dragged by the window; another note there is wrong; a second press of a
    /// matched note, or one nowhere near a note, leaves the needle where it was.
    @discardableResult
    private func markPress(note: Int, tick: Double, msPerTick: Double, chorus c: Int) -> Bool {
        let base = Double(c * loopTicks)
        var right: (i: Int, d: Double)?
        var near: (i: Int, d: Double)?
        for (i, e) in expected.enumerated() {
            let d = tick - (base + Double(e.tick))
            guard abs(d) <= reach else { continue }
            if liveRange.contains(note) && note % 12 == e.pitchClass && !liveMatched.contains(c * expected.count + i) {
                if right == nil || abs(d) < abs(right!.d) { right = (i, d) }
            } else if near == nil || abs(d) < abs(near!.d) {
                near = (i, d)
            }
        }
        if let r = right {
            liveMatched.insert(c * expected.count + r.i)
            let ms = r.d * msPerTick
            let tempo = 60000 / (msPerTick * Double(ticksPerBeat))
            let w = rules.windowMs(tempo: tempo, chord: expected[r.i].chord)
            mark(abs(ms) <= w ? .hit : ms < 0 ? .early : .late, ms, msPerTick: msPerTick, window: w)
            flexNote(ok: true, chorus: c, index: r.i)
        } else if let n = near, !liveMatched.contains(c * expected.count + n.i) {
            liveWrong.insert(c * expected.count + n.i)
            mark(.wrong, n.d * msPerTick, msPerTick: msPerTick)
            flexNote(ok: false, chorus: c, index: n.i)
        }
        return right != nil
    }

    /// An expected note whose half beat has passed with nothing played at it is a miss, while
    /// the player is playing (a press in the last two bars).
    private func markMisses(through tick: Double) {
        defer { liveChecked = max(liveChecked, tick) }
        guard scoring, !expected.isEmpty, heardTempo > 0, tick > liveChecked, tick - lastPressTick <= Double(2 * ticksPerBar) else { return }
        // A first note can land before its chorus (the lead): the range starts at the first
        // scored chorus, which can be past the one being heard. (Crashed on 2026-10-26.)
        let first = max(Int(((liveChecked - reach) / Double(loopTicks)).rounded(.down)), firstChorus)
        let last = Int((tick / Double(loopTicks)).rounded(.down))
        guard first <= last else { return }
        for c in first...last {
            for (i, e) in expected.enumerated() {
                let deadline = Double(c * loopTicks + e.tick) + reach
                let id = c * expected.count + i
                guard deadline > liveChecked, deadline <= tick, !liveMatched.contains(id), !liveWrong.contains(id) else { continue }
                mark(.missed, nil, msPerTick: 60000 / (heardTempo * Double(ticksPerBeat)))
                flexNote(ok: false, chorus: c, index: i)
            }
        }
    }

    /// A key press, placed on the transport (see TransportClock). Presses while the transport
    /// holds, on a card, and after a step passed or finished, are not scored.
    /// True when the key was a wrong one (the screens light it red).
    @discardableResult
    func played(note: Int, tick: Double, msPerTick: Double, epoch: Int, velocity: Float = 0.8) -> Bool {
        let c = chorus(ofPress: tick)
        guard epoch == self.epoch, msPerTick.isFinite, scoring, c >= nextChorus, c >= firstChorus else { return false }
        presses.append(PlayedNote(note: note, tick: tick, msPerTick: msPerTick, velocity: velocity))
        lastPressTick = tick
        let right = markPress(note: note, tick: tick, msPerTick: msPerTick, chorus: c)
        defer { minTempo[c] = min(minTempo[c] ?? .infinity, 60000 / (msPerTick * Double(ticksPerBeat))) }
        if step.kind == .free {
            return !lesson.scale(of: step).contains(((note % 12) + 12) % 12)
        }
        guard !expected.isEmpty else { return false }
        if !right, gated { watchOctave(note) } else { offOctave = [] }
        return !right
    }

    /// The right notes in the wrong octave (Bart, 2026-12-09: the A minor scale an octave up,
    /// seventeen rounds, "had no idea"): four keys in a row that are the step's notes moved by
    /// the same number of octaves stop the step, and `Output.octave` shows where the hand goes.
    private func watchOctave(_ note: Int) {
        let displays = Set(expected.map(\.display))
        let same = displays.filter { ($0 - note) % 12 == 0 }
        guard !displays.contains(note), let target = same.min(by: { abs($0 - note) < abs($1 - note) }) else {
            offOctave = []
            return
        }
        let octaves = (note - target) / 12
        if let last = offOctave.last, (last.note - last.target) / 12 != octaves { offOctave = [] }
        offOctave.append((note, target))
        guard offOctave.count >= 4 else { return }
        octave = OctaveOff(octaves: octaves, played: offOctave.map(\.note), start: expected.min(by: { $0.tick < $1.tick })!.display)
        offOctave = []
        awaiting = true
        update()
    }
    private var offOctave: [(note: Int, target: Int)] = []
    private var octave: OctaveOff?

    /// A key let go: the length of its press, for the exported loop.
    func released(note: Int, tick: Double, epoch: Int) {
        guard epoch == self.epoch, let i = presses.lastIndex(where: { $0.note == note && $0.lengthTicks == nil }) else { return }
        presses[i].lengthTicks = max(1, tick - presses[i].tick)
    }

    private func judge(_ c: Int) {
        let mine = presses.filter { chorus(ofPress: $0.tick) == c }
        presses.removeAll { chorus(ofPress: $0.tick) <= c }
        guard scoring, c >= firstChorus else { return }
        guard !mine.isEmpty else {
            verdict = nil
            if step.kind == .payoff && c == aloneChorus { armPayoff(c + 1) }
            return
        }
        attempted.insert(c)
        let coach = step.coach
        let tempo = (c == tempoChangeChorus ? endTempo[c] : minTempo[c]) ?? 0
        // Flex had the band under the step's tempo for some of it: practice, however clean.
        let full = !flexLow.contains(c)
        flexLow = flexLow.filter { $0 > c }
        let result = Scorer.judge(chorus: c, expected: expected, played: mine, loopTicks: loopTicks,
                                  ticksPerBeat: ticksPerBeat, rules: rules)

        if step.kind == .payoff {
            // Any completion: the chorus was played through.
            guard c == aloneChorus else { return }
            let base = Double(c * loopTicks)
            // A key still down at the downbeat keeps a quarter note, inside the chorus.
            let presses = mine.map { p in
                Finish.Press(note: p.note, tick: p.tick - base, velocity: p.velocity,
                             lengthTicks: p.lengthTicks ?? max(1, min(Double(ticksPerBeat), base + Double(loopTicks) - p.tick)))
            }
            finish = Finish(code: lesson.code, bars: lesson.form.count, presses: presses, expected: expected,
                            aloneBars: step.aloneBars!.map { $0 - 1 }, tempo: Int(tempo.rounded()),
                            summary: result.summary, detail: result.detail)
            output.lastChorus = result.summary
            output.lastChorusDetail = result.detail
            report(c, result, tempo, counted: true, line: coach.passed!)
            banner = (coach.passed!, Int.max)
            update()
            onAction?(.finished)
            return
        }

        let barTwo = Double(c * loopTicks + ticksPerBar) - lead
        guard attempted.contains(c - 1) || mine.contains(where: { $0.tick < barTwo }) else {
            verdict = (c, coach.join!)
            report(c, nil, tempo, counted: false, line: coach.join!)
            return
        }
        attempts += 1

        var line: String
        var counted = false
        if step.kind == .free {
            // A free jam: the chorus counts when every note sat in the scale and there were
            // enough of them. The Scorer has nothing to judge: no pattern.
            let allowed = lesson.scale(of: step)
            let outside = mine.filter { !allowed.contains((($0.note % 12) + 12) % 12) }.map(\.note)
            let free = FreeResult(notes: mine.count, outside: outside, enough: mine.count >= (step.minNotes ?? 8))
            counted = free.inScale && free.enough && full && tempo >= Double(step.tempo!) - 0.5
            if counted {
                clean += 1
                line = coach.clean!
            } else if let n = outside.first {
                line = coach.again!.filled(["problem": "\(Self.noteName(n, in: lesson.form(of: step).first)) isn't in the scale."])
            } else if !free.enough {
                line = coach.again!.filled(["problem": "Play more: \(step.minNotes ?? 8) notes a chorus at least."])
            } else {
                line = coach.slow?.filled(["tempo": "\(Int(tempo.rounded()))", "gateTempo": "\(step.tempo!)"]) ?? coach.clean!
            }
            verdict = (c, line)
            output.lastChorus = free.inScale ? "\(free.notes) notes, all in the scale" : "\(free.outside.count) of \(free.notes) notes outside the scale"
            output.lastChorusDetail = ""
            onVerdict?(Verdict(chorus: c, step: stepIndex + 1, skill: step.skill, result: nil, tempo: tempo,
                               counted: counted, clean: clean, gate: 0, line: line, jam: step.id, stepId: step.id, free: free))
            return
        }
        if step.kind == .ramp {
            let r = step.ramp!
            counted = result.clean && full && (endTempo[c] ?? tempo) >= Double(rampTarget) - 0.5
            if counted {
                let top = rampTarget >= r.to
                rampTarget = min(r.to, rampTarget + r.by)
                clean += 1
                let opened = unlock(upTo: rampTarget)
                if r.through == true ? top : rampTarget >= r.to {
                    passed = true
                    line = coach.passed!
                } else {
                    // At the player's faster tempo the band stays where it is.
                    if Int(heardTempo.rounded()) != played(rampTarget) { changeTempo(played(rampTarget)) }
                    line = opened.isEmpty ? coach.clean! : coach.unlock!.filled(["channel": Self.list(opened)])
                }
            } else if result.clean {
                line = coach.slow!.filled(["tempo": "\(Int(tempo.rounded()))", "gateTempo": "\(rampTarget)"])
            } else {
                line = coach.again!.filled(["problem": result.problems.first ?? ""])
            }
        } else if step.kind == .jam {
            // Play mode: a clean chorus at the tempo counts (and marks the jam done); nothing
            // passes, the band plays on.
            counted = result.clean && full && tempo >= Double(step.tempo!) - 0.5
            if counted {
                clean += 1
                line = coach.clean!
            } else if result.clean {
                line = coach.slow?.filled(["tempo": "\(Int(tempo.rounded()))", "gateTempo": "\(step.tempo!)"]) ?? coach.clean!
            } else {
                line = coach.again!.filled(["problem": result.problems.first ?? ""])
            }
        } else {
            let gate = step.gate!
            let gateTempo = step.tempo!
            counted = result.clean && full && tempo >= Double(gateTempo) - 0.5
            if counted { clean += 1 }
            if clean >= gate { passed = true }
            if passed {
                line = coach.passed!
            } else if counted {
                line = coach.clean!.filled(["left": Self.word(gate - clean)])
            } else if result.clean {
                line = coach.slow!.filled(["tempo": "\(Int(tempo.rounded()))", "gateTempo": "\(gateTempo)"])
            } else {
                line = coach.again!.filled(["problem": result.problems.first ?? ""])
            }
            if !passed, let max = step.maxAttempts, attempts >= max {
                holding = true
                line = coach.tomorrow!
            }
        }
        verdict = (c, line)
        output.lastChorus = result.summary
        output.lastChorusDetail = result.detail
        report(c, result, tempo, counted: counted, line: line)

        if passed && gated {
            // The band plays on; the next lesson waits for its button (the module's last lesson
            // shows Module complete, with nothing next). A run that ends inside the chorus: the
            // chorus is played to its end first, the passed line up.
            let end = Double((c + 1) * loopTicks)
            let chorusEnd = (end / Double(chorusTicks)).rounded(.up) * Double(chorusTicks)
            if chorusEnd > end + 0.5 {
                handOverAt = chorusEnd
            } else {
                handOver(from: stepIndex)
            }
        } else if passed && stepIndex + 1 < lesson.lessonStepCount {
            // Hand over now: the chorus that just began is the next step's.
            banner = (line, bar(at: heardTick) + 2)
            startStep(stepIndex + 1)
        }
    }

    private func report(_ c: Int, _ result: ChorusResult?, _ tempo: Double, counted: Bool, line: String) {
        onVerdict?(Verdict(chorus: c, step: stepIndex + 1, skill: step.skill, result: result, tempo: tempo,
                           counted: counted, clean: clean, gate: step.gate ?? 0, line: line,
                           jam: step.kind.isJam ? step.id : nil, stepId: step.id))
    }

    /// "B♭" for a MIDI note (flats: the blues keys spell that way). In a major key on the sharp
    /// side (a blues in D, A, E or B: `home` is its I chord, "E7") the black keys are sharps:
    /// F♯ and G♯, never G♭ and A♭.
    static func noteName(_ note: Int, in home: String? = nil) -> String {
        let pc = ((note % 12) + 12) % 12
        if let home, let root = home.first, "DAEB".contains(root), !home.dropFirst().hasPrefix("♭"), !home.dropFirst().hasPrefix("m") {
            return ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][pc]
        }
        return ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"][pc]
    }

    /// A chord's note spelled from the chord's own root, the way it is written: the third of E
    /// is G♯ (never A♭), the seventh of C is B♭, the third of B is D♯. `chord` is its name ("E7",
    /// "B♭", "F♯m"); anything else falls back to the usual names.
    static func spell(_ note: Int, in chord: String) -> String {
        let letters = Array("CDEFGAB"), naturals = [0, 2, 4, 5, 7, 9, 11]
        let pc = ((note % 12) + 12) % 12
        let usual = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"][pc]
        guard let first = chord.first, let li = letters.firstIndex(of: first) else { return usual }
        let rest = chord.dropFirst()
        let root = (naturals[li] + (rest.hasPrefix("♯") || rest.hasPrefix("#") ? 1 : rest.hasPrefix("♭") ? -1 : 0) + 12) % 12
        // Letters above the root for each interval in semitones (6 is the flat fifth).
        let steps = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6][(pc - root + 12) % 12]
        let letter = (li + steps) % 7
        switch (pc - naturals[letter] + 12) % 12 {
        case 0: return String(letters[letter])
        case 1: return "\(letters[letter])♯"
        case 11: return "\(letters[letter])♭"
        default: return usual
        }
    }

    private func update() {
        var o = output
        o.step = stepIndex + 1
        o.stepCount = lesson.lessonStepCount
        o.stepKind = step.kind
        o.stepTitle = step.title
        o.card = step.kind == .card ? step.card : nil
        o.clean = clean
        o.gate = step.kind == .ramp ? (step.ramp!.to - step.ramp!.from) / step.ramp!.by + (step.ramp!.through == true ? 1 : 0) : step.kind.isJam ? 0 : step.gate ?? 0
        o.jam = step.kind.isJam
        o.passed = passed
        o.holding = holding
        o.unlocked = unlocked
        o.rampTarget = step.kind == .ramp ? rampTarget : nil
        o.finished = finish != nil
        o.intro = awaiting ? info(step: stepIndex) : nil
        o.octave = awaiting ? octave : nil
        o.complete = completed.map { c in
            Complete(number: c.lesson + 1, done: lesson.lessons[c.lesson].title, card: completedCard,
                     next: c.start < lesson.lessonStepCount ? info(step: c.start) : nil)
        }
        let l = lesson.lessonIndex(ofStep: stepIndex)
        o.lesson = l + 1
        o.lessonCount = lesson.lessons.count
        o.lessonTitle = lesson.lessons[l].title
        o.goal = lesson.lessons[l].goal
        o.theme = lesson.lessons[l].theme
        if let j = lesson.jam(ofStep: stepIndex) {
            o.lessonTitle = j.title
            o.goal = j.goal
            o.theme = j.theme
        }
        o.handFingers = Set((step.pattern ?? []).compactMap(\.finger))
        o.rightHand = step.hand == "right"
        o.stepTempo = step.kind == .ramp ? rampTarget : step.kind == .card ? nil : step.tempo

        let absBar = bar(at: heardTick)
        let barInForm = ((absBar % bars) + bars) % bars
        let chorus = Int((Double(absBar) / Double(bars)).rounded(.down))
        // The judged unit (a run, or the chorus): its verdict shows on its first bar.
        let unitBars = max(1, loopTicks / ticksPerBar)
        let unit = Int((Double(absBar) / Double(unitBars)).rounded(.down))
        let barInUnit = ((absBar % unitBars) + unitBars) % unitBars
        let coach = step.coach
        if let b = banner, absBar < b.untilBar {
            o.coach = b.line
        } else if holding {
            o.coach = coach.tomorrow!
        } else if passed {
            o.coach = coach.passed!
        } else if step.kind == .card || awaiting || absBar - stepStartBar < 2 {
            o.coach = coach.intro
        } else if barInUnit == 0, let v = verdict, v.chorus == unit - 1 {
            o.coach = v.line
        } else if step.kind == .payoff, chorus == aloneChorus, step.aloneBars!.contains(barInForm + 1) {
            o.coach = coach.alone!
        } else {
            let form = lesson.form(of: step)
            let chord = form[barInForm]
            let next = form[(barInForm + 1) % bars]
            o.coach = next != chord ? coach.change!.filled(["next": next]) : coach.hold!.filled(["chord": chord])
        }

        // The latest expected note at or before now, and the one after it (none on a card, while
        // nothing is scored, or on an improv: its pattern is a starting idea, for Show me alone).
        let c = expected.isEmpty || !scoring || step.kind == .free ? Cue() : cue(at: heardTick)
        o.nowNote = c.nowNote
        o.nextNote = c.nextNote
        o.nowNotes = c.nowNotes
        o.nextNotes = c.nextNotes
        o.fingers = c.fingers
        o.nowIndex = c.nowIndex
        if o != output { output = o }
    }

    /// Tap mode: the keys a tap at `tick` plays, the expected chord nearest it around the loop.
    /// Empty while nothing is scored.
    func due(at tick: Double) -> [Int] {
        guard scoring, !expected.isEmpty, step.kind != .free else { return [] }
        let loop = Double(loopTicks)
        let t = (tick.truncatingRemainder(dividingBy: loop) + loop).truncatingRemainder(dividingBy: loop)
        func distance(_ e: ExpectedNote) -> Double {
            let d = abs(Double(e.tick) - t)
            return min(d, loop - d)
        }
        let nearest = expected.min { distance($0) < distance($1) }!
        return expected.filter { $0.tick == nearest.tick }.map(\.display)
    }

    /// What the keyboard and the hand show at a transport tick: the keys to press now and
    /// next, the fingers, the run's position.
    struct Cue: Equatable {
        var nowNote: Int?
        var nextNote: Int?
        var nowNotes: Set<Int> = []
        var nextNotes: Set<Int> = []
        var fingers: [Int: Int] = [:]
        var nowIndex: Int?
    }

    /// The cue at an absolute tick, from the step's expected notes alone (Show me plays the
    /// step with nothing scored, on an intro too). Empty on a card.
    func cue(at tick: Double) -> Cue {
        guard !expected.isEmpty else { return Cue() }
        let absBar = bar(at: tick)
        let barInForm = ((absBar % bars) + bars) % bars
        var c = Cue()
        // A run (a step with a cycle) numbers every key it uses; a bar's pattern only its own.
        // A run shows every finger of its cycle. Chords, and a step for both hands, this bar's only.
        for e in expected where (step.cycle != nil && step.hand != "both") || e.bar == barInForm { if let f = e.finger { c.fingers[e.display] = f } }
        // Into the judged unit (a run, or the chorus).
        let t = tick - Double(Int((tick / Double(loopTicks)).rounded(.down)) * loopTicks)
        let i = expected.lastIndex { Double($0.tick) <= t + 1e-6 } ?? expected.count - 1
        let now = expected[i]
        // The chord at this tick, and the next tick's chord (wrapping), keys that differ.
        let nowKeys = Set(expected.filter { $0.tick == now.tick }.map(\.display))
        var j = (i + 1) % expected.count
        while expected[j].tick == now.tick && j != i { j = (j + 1) % expected.count }
        let nextKeys = Set(expected.filter { $0.tick == expected[j].tick }.map(\.display)).subtracting(nowKeys)
        c.nowNote = now.display
        c.nowIndex = i
        c.nextNote = nextKeys.min()
        c.nowNotes = nowKeys
        c.nextNotes = nextKeys
        return c
    }

    static func word(_ n: Int) -> String {
        let words = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"]
        return n < words.count ? words[n] : "\(n)"
    }

    /// "Keys", "Keys and Horns".
    static func list(_ names: [String]) -> String {
        names.count <= 1 ? names.joined() : names.dropLast().joined(separator: ", ") + " and " + names.last!
    }
}
