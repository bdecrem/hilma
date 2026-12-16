import SwiftUI

/// Everything the game screen draws, this frame. Pure: the Player builds it from the transport
/// and the GameEngine.
struct GameState {
    struct HighwayNote: Identifiable, Equatable {
        let id: Int
        let note: Int
        let tick: Double
        let length: Double
        let status: GameEngine.Status
        let finger: Int?
    }

    /// How far ahead the highway shows, in seconds (the same at every tempo).
    static let lookaheadSeconds = 3.0

    var title = ""
    var style = ""
    var part = Song.PartKey.chords
    var partTitle = ""
    var difficulty = GameEngine.Difficulty.adaptive
    /// The tier being played and the ladder's height.
    var level = 1
    var tiers = 1
    /// The level's name on Adaptive: the tier's number, or a rung's between two ("4.5").
    var levelName = ""
    var section = ""
    var chord = ""
    var nextChord = ""
    var bar = 0
    var bars = 1
    var beat = 0
    var score = 0
    var combo = 0
    var maxCombo = 0
    var multiplier = 1
    var accuracy = 1.0
    var progress = 0.0
    var countIn: Int? = nil
    var playing = false
    var pop: GameEngine.Pop? = nil
    /// Practice: nothing scores, the rail is a scrubber.
    var practice = false
    /// Call (Call.swift, inside practice): the words being said for the step waiting to be
    /// played, where it is in the line, the key just played wrong (until the right one), the end.
    struct CallState: Equatable {
        var phrase = ""
        var step = 0
        var count = 0
        var wrong: Int? = nil
        var done = false
    }
    var call: CallState? = nil
    /// Muffle: the notes the level leaves out play muffled, so yours stand out.
    var muffle = false
    /// The band is a real recording (`Song.isRecording`): it plays at its own speed (no knob, no
    /// Flex) and nothing is played for you (no Muffle).
    var recording = false
    /// The knob: the band at this fraction of the song's tempo (0.5...1), the band's tempo now,
    /// the one waiting for the downbeat, and the song's own (full speed).
    var speed = 1.0
    var tempo = 0
    var pendingTempo: Int? = nil
    var songTempo = 0
    /// Under full speed a run is practice: it goes on no board and clears no goal.
    var slowed: Bool { speed < 0.999 }
    /// Flex is on (the switch by the knob). `wasSlow`: the band was under full speed at some
    /// point of this run, so it is practice whatever speed it ends at; `flexed`: Flex did it.
    var flex = false
    var flexed = false
    var wasSlow = false
    /// The run goes on no board and clears no goal.
    var unrecorded: Bool { slowed || wasSlow }
    /// The goal the song is played for and its mode (nil: a song from the Stage), and the
    /// lowest tempo the band was at in this run.
    var goal: GoalRun? = nil
    var lowTempo = 0
    var speedPercent: Int { Int((speed * 100).rounded()) }
    var heardTick = 0.0
    var lookaheadTicks = 1.0
    var ticksPerBeat = 12
    var ticksPerBar = 48
    var notes: [HighwayNote] = []
    var keys: ClosedRange<Int> = 48...71
    var nowNotes: Set<Int> = []
    var nextNotes: Set<Int> = []
    var pressedNotes: Set<Int> = []
    /// Keys just judged wrong: red on the keyboard.
    var wrongNotes: Set<Int> = []
    /// A wrong key that keeps coming back (three times inside eight bars): its name.
    var stray: String? = nil
    var fingers: [Int: Int] = [:]
    /// The hand in the corner: fingers down for the chord in the window, the next chord's
    /// first finger outlined; the right hand for a melody, the left for chords.
    var nowFingers: Set<Int> = []
    var nextFinger: Int? = nil
    var rightHand = true
    /// The key you played last, under the hand (Bart, 2026-11-11, setting his K.O. II's shift
    /// per track): its name, how long ago, and the octaves that would put it where the song is.
    struct PlayedKey {
        let note: Int
        let age: Double
        let seq: Int
        /// Semitones to the song's nearest note of that name, or into the keyboard; nil when the
        /// key already sits there.
        let shift: Int?
    }
    var played: PlayedKey? = nil
    var result: GameEngine.Result? = nil
    var lastRun: ProgressStore.ScoreRecord? = nil
    /// The XP this run paid for mastering its level, the first time (the result card's brass
    /// line); and whether the level being played is mastered.
    var mastery: Int? = nil
    var mastered = false
    var board: [ProgressStore.ScoreRecord] = []
    var sections: [Song.Section] = []
    /// A Reading lesson (Player+Reading): the staff takes the highway's place.
    var reading: ReadingState? = nil
    /// The Stage in staff view (the HUD's view toggle, Player+Staff): the song's notes on the
    /// Reading module's staff, scrolling past the playhead, in the highway's place.
    var staff: ReadingState? = nil
    /// The chord chart and the melody's strip (`PlayChart`), in the highway's place.
    var chart = PlayChart()

    var levelTitle: String { "Level \(levelName.isEmpty ? "\(level)" : levelName)" }
}

/// What the game screen's buttons do. One transport everywhere (2026-11-08, Bart: "make it so
/// basically the UI is the same everywhere, and I can always change tempo, scrub, pause etc,
/// but if I'm in a game, maybe that will invalidate my score"): play/pause, restart, the knob
/// and the rail are always there and always work; what changes is whether the run still
/// scores. Pausing keeps the score. Scrubbing the rail, four bars back and Practice turn the run
/// into practice (nothing scored from there, the run never finishes); the knob under full speed
/// plays to a result that goes on no board. Restart is a fresh run from the top at the knob's
/// speed, scored again when the knob is at full speed.
struct GameControls {
    var togglePlay: () -> Void = {}
    /// The song from the top at the knob's speed: a fresh run (Play again, Play the run, ⏮, Return).
    var restart: () -> Void = {}
    var leave: () -> Void = {}
    /// Where `leave` goes: the set list, or the map when a goal on the map started the song.
    var leaveTitle = "Set list"
    /// Hold here, nothing scored (the pause card's Practice this part, the result card's Practice).
    var practice: () -> Void = {}
    /// The rail, dragged to a bar: the band holds there; a run becomes practice.
    var scrub: (Int) -> Void = { _ in }
    /// Four bars back, held; a run becomes practice.
    var back: () -> Void = {}
    /// The knob, a run or practice alike: the band's tempo by so many bpm (±5).
    var tempo: (Int) -> Void = { _ in }
    /// The Flex switch by the knob.
    var flex: () -> Void = {}
    /// A goal song's switch: the song from the top in that mode.
    var mode: (GoalRun.Mode) -> Void = { _ in }
    /// Pause → Agent mode on this song, where the run sits.
    var agent: () -> Void = {}
    /// Call on and off: the next note called out, finger then key, the band held.
    var call: () -> Void = {}
    /// Muffle on and off: the notes the level leaves out, muffled.
    var muffle: () -> Void = {}
}

private struct GameControlsKey: EnvironmentKey {
    static let defaultValue = GameControls()
}

extension EnvironmentValues {
    var gameControls: GameControls {
        get { self[GameControlsKey.self] }
        set { self[GameControlsKey.self] = newValue }
    }
}

/// Stage: the song's notes fall down a highway onto the keyboard, each in its key's lane;
/// the hit line is the top of the keys. The HUD above has the score, the combo and the
/// multiplier; the chord of the bar sits by the hit line. The result takes the highway's
/// place when the song ends.
struct GameScreen: View {
    let state: GameState
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.gameControls) private var controls

    var body: some View {
        let compact = sizeClass == .compact
        VStack(spacing: 0) {
            GameHUD(state: state, compact: compact)
                .padding(.horizontal, compact ? 16 : 24)
                .padding(.top, compact ? 8 : 14)
                .padding(.bottom, 10)
            // The one transport (2026-11-08): the rail is always the scrubber, and under it the
            // same quiet row in a run as in practice. On the phone the row also holds the knob,
            // restart, play and the teacher (the HUD has no room for them); on the Mac the HUD has those.
            TransportRow(state: state, compact: compact)
                .padding(.horizontal, compact ? 16 : 24)
                // Over the highway: the phone's Flex plate hangs 6 pt under the knob's ring.
                .zIndex(1)
            ZStack {
                if let r = state.result {
                    GameResultPanel(state: state, result: r, compact: compact)
                        .padding(compact ? 16 : 32)
                } else if let reading = state.reading {
                    ReadingStage(state: state, reading: reading, compact: compact)
                        .padding(.horizontal, compact ? 16 : 24)
                        .padding(.top, compact ? 8 : 14)
                        .padding(.bottom, 8)
                    if let n = state.countIn {
                        CountInBadge(n: n, compact: compact)
                    }
                } else {
                    if state.staff == nil {
                        // Wrong Note: the chart that never moves and the melody's strip under
                        // it. No notes fall. Taking the chords, the hands on the shape over it
                        // when the part's shapes fit them (`HandsFigure`).
                        VStack(spacing: compact ? 8 : 14) {
                            if state.part == .chords, let walk = state.chart.hands {
                                HandsFigure(walk: walk, held: state.pressedNotes, compact: compact,
                                            now: Double(state.chart.current ?? 0) * 4 + state.chart.beat)
                                    .frame(maxWidth: compact ? .infinity : 440)
                            }
                            ChartView(chart: state.chart, compact: compact)
                        }
                            .padding(.horizontal, compact ? 16 : 40)
                            .padding(.vertical, compact ? 8 : 18)
                            .frame(maxWidth: 1100)
                    } else if let staff = state.staff {
                        // The staff view: the Reading module's staff in the highway's place.
                        StaffView(reading: staff, heardTick: state.heardTick, ticksPerBeat: state.ticksPerBeat, compact: compact)
                            .accessibilityElement()
                            .accessibilityLabel(staff.coach)
                            .overlay {
                                // The judgment of every note, as on the highway (Bart, 2026-11-13:
                                // "Staff mode: show the note accuracy feedback"): the pop springs
                                // at the playhead, just under the staff, and rises into it.
                                if let pop = state.pop {
                                    GeometryReader { geo in
                                        let p = StaffView.playhead(clef: staff.clef, size: geo.size, compact: compact)
                                        HitPop(pop: pop, compact: compact)
                                            .id(pop.seq)
                                            .fixedSize()
                                            .position(x: p.x, y: min(geo.size.height - 20, p.low + (compact ? 14 : 20)))
                                    }
                                    .allowsHitTesting(false)
                                }
                            }
                            .padding(.horizontal, compact ? 16 : 24)
                            .padding(.top, compact ? 8 : 14)
                    } else {
                        Highway(state: state, compact: compact)
                            .padding(.horizontal, compact ? 16 : 24)
                    }
                    if let n = state.countIn {
                        CountInBadge(n: n, compact: compact)
                    } else if !state.playing && state.heardTick > 0 && !state.practice {
                        PausedBadge(compact: compact, recording: state.recording)
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .animation(.easeOut(duration: 0.25), value: state.practice)
            .overlay(alignment: .topLeading) {
                // Highway or staff (Bart, 2026-11-09): the view's own switch, in its top-left
                // corner (the hand sits in the right one), on every song the Stage plays (a
                // Reading lesson is the staff already).
                if false {
                    StageViewToggle(compact: compact)
                        .padding(.leading, compact ? 22 : 32)
                        .padding(.top, compact ? 8 : 10)
                }
            }
            Hairline()
            KeyboardStrip(low: state.keys.lowerBound, high: state.keys.upperBound, now: state.nowNotes, next: state.nextNotes,
                          pressed: state.pressedNotes, wrong: state.wrongNotes, fingers: state.fingers, soft: state.reading?.soft ?? [:])
                .frame(height: compact ? 112 : 128)
                .padding(.horizontal, compact ? 16 : 24)
                .padding(.vertical, compact ? 10 : 18)
        }
        .background(Palette.ground.ignoresSafeArea())
    }
}

/// The lessons' tempo knob on a song: half the song's tempo to the song's own, the arc muted
/// under full speed (the run is practice then). In the HUD on the Mac, by the rail or in the
/// practice row on the phone.
struct GameKnob: View {
    let state: GameState
    let compact: Bool
    @Environment(\.gameControls) private var controls

    var body: some View {
        // A record plays at its own speed: nothing to turn.
        if !state.recording {
            let top = max(1, state.songTempo)
            TempoKnob(bpm: state.tempo, pending: state.pendingTempo, counts: top, compact: compact,
                      range: max(1, (top + 1) / 2)...top, nudge: controls.tempo, flex: state.goal?.mode == .real ? nil : state.flex, onFlex: controls.flex)
        }
    }
}

/// Back, the song and its section, the combo with its multiplier, the score, the knob (wide),
/// play.
struct GameHUD: View {
    let state: GameState
    let compact: Bool
    @Environment(\.gameControls) private var controls

    var body: some View {
        HStack(alignment: .center, spacing: compact ? 10 : 20) {
            TransportButton(symbol: "chevron.left", lit: false, size: compact ? 34 : 36, label: controls.leaveTitle == "Map" ? "Back to the map" : controls.leaveTitle == "Module" ? "Back to the module" : "Back to the stage", action: controls.leave)
            VStack(alignment: .leading, spacing: 2) {
                Text(state.title)
                    .voice(compact ? 24 : 30)
                    .foregroundStyle(Palette.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                if compact, let goal = state.goal {
                    // The phone's row under the rail is full: the switch takes the subtitle's
                    // place (the goal fixed the part and the level).
                    GoalSwitch(goal: goal, compact: true)
                } else {
                    Text(state.reading?.subtitle ?? "\(state.partTitle) · \(state.difficulty == .adaptive ? (compact ? state.levelTitle : "Adaptive · \(state.levelTitle)") : state.difficulty.title)\(compact ? "" : " · \(state.section)")\(state.practice ? "" : state.slowed ? " · \(state.speedPercent)% speed" : state.wasSlow && state.goal?.mode != .practice ? " · practice run" : "")")
                        .dataLabel(compact ? 10 : 12)
                        .foregroundStyle(Palette.muted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
            }
            // On the phone the title's column is offered its room first: with the switch (a
            // fixed width) under it, the row's even split cut the title short.
            .layoutPriority(compact ? 1 : 0)
            Spacer(minLength: 8)
            if let c = state.call {
                // Calling: the words being said, big, where the score was.
                VStack(alignment: .trailing, spacing: 2) {
                    Text(c.done ? "Done" : c.phrase)
                        .font(.display(compact ? 22 : 28))
                        .textCase(.uppercase)
                        .foregroundStyle(Palette.signal)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                        .contentTransition(.identity)
                    Text(c.wrong != nil ? (compact ? "Not that one" : "Not that one · \(c.step) of \(c.count)")
                         : "Call · \(c.step) of \(c.count)\(compact ? "" : " · nothing scored")")
                        .dataLabel(10)
                        .foregroundStyle(c.wrong != nil ? Palette.text : Palette.muted)
                        .lineLimit(1)
                }
                .frame(minWidth: compact ? 70 : 110, alignment: .trailing)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(c.done ? "Done" : "Call: \(c.phrase), \(c.step) of \(c.count)")
            } else if let r = state.reading {
                ReadingMeter(reading: r, compact: compact)
            } else if state.practice {
                // No score to chase: the word, and the speed.
                VStack(alignment: .trailing, spacing: 2) {
                    Text("Practice")
                        .font(.display(compact ? 22 : 28))
                        .textCase(.uppercase)
                        .foregroundStyle(Palette.signal)
                    // The phone has room for the speed only when it says something (under full speed).
                    Text(compact || state.recording ? (state.slowed ? "\(state.speedPercent)% · nothing scored" : "Nothing scored") : "\(state.speedPercent)% speed · nothing scored")
                        .dataLabel(10)
                        .foregroundStyle(Palette.muted)
                        .lineLimit(1)
                }
                .frame(minWidth: compact ? 70 : 110, alignment: .trailing)
            } else {
                ComboMeter(combo: state.combo, multiplier: state.multiplier, compact: compact)
                if let goal = state.goal {
                    // A goal is passed on accuracy, not points: that is the number to watch,
                    // lit while it is at the grade.
                    let percent = Int((state.accuracy * 100).rounded())
                    VStack(alignment: .trailing, spacing: 0) {
                        Text("\(percent)%")
                            .font(.display(compact ? 30 : 40))
                            .monospacedDigit()
                            .foregroundStyle(state.accuracy >= goal.floor ? Palette.signal : Palette.text)
                            .contentTransition(.numericText())
                            .animation(.easeOut(duration: 0.15), value: percent)
                        Text(compact ? "\(goal.grade) at \(goal.percent)%" : "Accuracy · \(goal.grade) at \(goal.percent)%")
                            .dataLabel(10)
                            .foregroundStyle(Palette.muted)
                            .lineLimit(1)
                    }
                    .frame(minWidth: compact ? 70 : 110, alignment: .trailing)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Accuracy \(percent) percent. \(goal.article.capitalized) \(goal.grade) is \(goal.percent) percent.")
                } else {
                    VStack(alignment: .trailing, spacing: 0) {
                        Text("\(state.score)")
                            .font(.display(compact ? 30 : 40))
                            .monospacedDigit()
                            .foregroundStyle(Palette.text)
                            .contentTransition(.numericText())
                            .animation(.easeOut(duration: 0.15), value: state.score)
                        Text("Score")
                            .dataLabel(10)
                            .foregroundStyle(Palette.muted)
                    }
                    .frame(minWidth: compact ? 70 : 110, alignment: .trailing)
                }
            }
            if !compact {
                GameKnob(state: state, compact: false)
                RestartButton(size: 36)
                TransportButton(symbol: state.playing ? "pause.fill" : "play.fill", lit: state.playing, size: 36,
                                label: state.playing ? "Pause" : state.practice ? "Play from here" : "Play", action: controls.togglePlay)
                if state.reading != nil { CheatToggle(compact: false) }
                AskButton(size: 36)
            }
        }
    }
}

/// The combo as a ring that fills toward the next multiplier, the count in the middle, the
/// multiplier beside it lit in `signal` when it is on.
struct ComboMeter: View {
    let combo: Int
    let multiplier: Int
    let compact: Bool
    @State private var broke = 0.0

    var body: some View {
        let size: CGFloat = compact ? 40 : 50
        let steps = GameEngine.steps
        let floor = multiplier == 1 ? 0 : steps[multiplier - 2]
        let ceiling = multiplier - 1 < steps.count ? steps[multiplier - 1] : nil
        let fill = ceiling.map { Double(combo - floor) / Double($0 - floor) } ?? 1
        HStack(spacing: compact ? 6 : 10) {
            ZStack {
                Circle().stroke(Palette.line, lineWidth: compact ? 3 : 4)
                Circle()
                    .trim(from: 0, to: max(0, min(1, fill)))
                    .stroke(combo > 0 ? Palette.signal : Palette.line, style: StrokeStyle(lineWidth: compact ? 3 : 4, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .animation(.easeOut(duration: 0.15), value: fill)
                Text("\(combo)")
                    .font(.display(compact ? 18 : 22))
                    .monospacedDigit()
                    .foregroundStyle(Palette.text)
                // The streak just broke: the ring goes red and settles.
                Circle().stroke(Palette.bad, lineWidth: compact ? 3 : 4).opacity(broke)
            }
            .frame(width: size, height: size)
            .scaleEffect(1 + 0.18 * broke)
            .onChange(of: combo) { old, new in
                guard new == 0, old > 0 else { return }
                broke = 1
                withAnimation(.easeOut(duration: 0.7)) { broke = 0 }
            }
            Text("×\(multiplier)")
                .font(.display(compact ? 22 : 28))
                .foregroundStyle(multiplier > 1 ? Palette.signal : Palette.muted)
                .scaleEffect(multiplier > 1 ? 1 : 0.9)
                .animation(.spring(duration: 0.25, bounce: 0.5), value: multiplier)
                .frame(minWidth: compact ? 30 : 40, alignment: .leading)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Streak \(combo), times \(multiplier)")
    }
}

/// The song as a rail with its sections, filled to where it is (the plain rail; since
/// 2026-11-08 the screen draws `Scrubber`, which is this with a knob and a drag).
struct ProgressRail: View {
    let state: GameState

    var body: some View {
        GeometryReader { g in
            let w = g.size.width
            ZStack(alignment: .leading) {
                Capsule().fill(Palette.line)
                Capsule().fill(Palette.signal).frame(width: max(0, w * state.progress))
                ForEach(state.sections.dropFirst(), id: \.bar) { s in
                    Rectangle()
                        .fill(Palette.ground)
                        .frame(width: 2)
                        .offset(x: w * CGFloat(s.bar) / CGFloat(max(1, state.bars)) - 1)
                }
            }
        }
        .accessibilityHidden(true)
    }
}

/// The notes coming down. Drawn in a Canvas: a capsule per note in its key's lane (black keys
/// narrower and darker), as long as it lasts, sliding in one continuous movement (the screen
/// redraws every frame, `LiveGameScreen`); the grid never moves: a fixed ruler of beat lines up
/// from the hit line, one a beat at the song's tempo, so a note's distance from the line is read
/// in beats; the hit line is `signal` at the bottom. A hit note pops ("PERFECT") and stays:
/// its capsule turns to a wash of itself and the line eats it as it slides, so what is left
/// above the line is how long to keep holding; the key down keeps the outline crisp, let go
/// early and the wash fades on its own (0.1 (68)). A missed one slides on past the line and fades.
struct Highway: View {
    let state: GameState
    let compact: Bool

    var body: some View {
        ZStack(alignment: .bottom) {
            Canvas { ctx, size in
                let layout = KeyboardStrip.Layout(low: state.keys.lowerBound, high: state.keys.upperBound, size: size)
                let h = size.height
                let lookahead = state.lookaheadTicks
                func y(_ tick: Double) -> CGFloat { h - CGFloat((tick - state.heardTick) / lookahead) * h }
                // Grid lines sit on whole points: a hairline sliding between pixels shimmers.
                func snap(_ v: CGFloat) -> CGFloat { v.rounded() + 0.5 }

                // The grid: a fixed ruler. One line a beat up from the hit line, never moving; the
                // notes slide past it. The beat nearest the line reads strongest, the rest fade up.
                let beatHeight = CGFloat(state.ticksPerBeat) / lookahead * h
                let beatsShown = Int((h / beatHeight).rounded(.up))
                for b in 1...max(1, beatsShown) {
                    let yy = snap(h - CGFloat(b) * beatHeight)
                    guard yy >= 0 else { continue }
                    var p = Path()
                    p.move(to: CGPoint(x: 0, y: yy))
                    p.addLine(to: CGPoint(x: size.width, y: yy))
                    let fade = 1 - 0.5 * Double(b - 1) / Double(max(1, beatsShown - 1))
                    ctx.stroke(p, with: .color(Palette.line.opacity(fade)), lineWidth: 1)
                }

                // Lanes for the keys the chart uses next: a faint column.
                for note in state.nextNotes.union(state.nowNotes) {
                    let black = KeyboardStrip.isBlack(note)
                    let (x, w) = lane(note, layout: layout)
                    let r = CGRect(x: x - w / 2, y: 0, width: w, height: h)
                    ctx.fill(Path(r), with: .color((black ? Palette.text : Palette.text).opacity(0.035)))
                }

                // The notes.
                for n in state.notes {
                    let black = KeyboardStrip.isBlack(n.note)
                    let (x, w) = lane(n.note, layout: layout)
                    let bottom = y(n.tick)
                    let top = y(n.tick + n.length)
                    let height = max(compact ? 10 : 12, bottom - top)
                    var rect = CGRect(x: x - w / 2, y: bottom - height, width: w, height: height)
                    var color: Color
                    var opacity = 1.0
                    switch n.status {
                    case .pending:
                        color = black ? Palette.cue.opacity(0.85) : Palette.cue
                        if bottom > h {
                            // Past the line, still inside the window: it slides on under the keys.
                            rect.origin.y = min(rect.origin.y, h - 4)
                        }
                    case .hit:
                        // Right, keep holding: the remaining length drains into the line.
                        let held = state.pressedNotes.contains(n.note)
                        let tail = CGRect(x: x - w / 2, y: top, width: w, height: bottom - top)
                        guard tail.maxY > 0, tail.minY < h - 2, tail.height >= 2 else { continue }
                        var c = ctx
                        c.clip(to: Path(CGRect(x: 0, y: 0, width: size.width, height: h - 2)))
                        let shape = Path(roundedRect: tail, cornerRadius: min(5, w / 2))
                        c.fill(shape, with: .color(Palette.cue.opacity(held ? 0.38 : 0.16)))
                        if held { c.stroke(shape, with: .color(Palette.cue.opacity(0.9)), lineWidth: 1.5) }
                        continue
                    case .missed:
                        color = Palette.muted
                        opacity = max(0, 1 - (state.heardTick - n.tick) / Double(state.ticksPerBeat))
                    }
                    if rect.maxY < 0 || rect.minY > h { continue }
                    rect = rect.intersection(CGRect(x: -w, y: 0, width: size.width + 2 * w, height: h))
                    let path = Path(roundedRect: rect, cornerRadius: min(5, w / 2))
                    ctx.fill(path, with: .color(color.opacity(opacity)))
                    if black {
                        ctx.stroke(path, with: .color(Palette.blackKey.opacity(0.6 * opacity)), lineWidth: 1)
                    }
                    if let f = n.finger, height >= 20, w >= 18 {
                        ctx.draw(Text("\(f)").font(.system(size: 11, weight: .bold, design: .rounded)).foregroundColor(Palette.blackKey),
                                 at: CGPoint(x: rect.midX, y: rect.maxY - 10), anchor: .center)
                    }
                }

                // The hit line.
                var line = Path()
                line.move(to: CGPoint(x: 0, y: h - 1))
                line.addLine(to: CGPoint(x: size.width, y: h - 1))
                ctx.stroke(line, with: .color(Palette.signal), lineWidth: 2)
            }
            // The chord of the bar by the line, the next one dimmer under it.
            HStack(alignment: .lastTextBaseline, spacing: 10) {
                Text(state.chord)
                    .font(.display(compact ? 30 : 44))
                    .foregroundStyle(Palette.text)
                if !state.nextChord.isEmpty, state.nextChord != state.chord {
                    Text("→ \(state.nextChord)")
                        .dataLabel(compact ? 11 : 13, weight: .semibold)
                        .foregroundStyle(Palette.muted)
                }
                Spacer()
            }
            .padding(.leading, compact ? 6 : 10)
            .padding(.bottom, 8)
            .allowsHitTesting(false)
            if let pop = state.pop {
                HitPop(pop: pop, compact: compact)
                    .id(pop.seq)
                    .padding(.bottom, compact ? 40 : 56)
                    .allowsHitTesting(false)
            }
            // The hand, top right, out of the way of the hit line: the fingers of the chord in
            // the window filled, the next one outlined (the lessons' own hand, your style).
            VStack {
                HStack {
                    Spacer()
                    HandView(lit: state.nowFingers, next: state.nextFinger, right: state.rightHand)
                        .frame(width: compact ? 72 : 108, height: compact ? 60 : 90)
                        .padding(compact ? 6 : 8)
                        .background(RoundedRectangle(cornerRadius: Radius.card).fill(Palette.panel.opacity(0.85)))
                        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Palette.line, lineWidth: 1))
                        .padding(.top, 10)
                        .padding(.trailing, 2)
                        .accessibilityLabel(state.nowFingers.isEmpty ? "Hand" : "Fingers \(state.nowFingers.sorted().map(String.init).joined(separator: ", "))")
                }
                // Only when it says something (2026-12-09): a key in the wrong octave, and by how
                // many. A key in place already shows on the keyboard, red when it is wrong.
                if let played = state.played, played.shift != nil {
                    HStack {
                        Spacer()
                        PlayedKeyBox(played: played, compact: compact)
                            .frame(width: compact ? 84 : 124)
                            .padding(.top, 6)
                            .padding(.trailing, 2)
                    }
                }
                Spacer()
            }
            .allowsHitTesting(false)
        }
        .clipped()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(state.notes.filter { $0.status == .pending }.count) notes coming, chord \(state.chord)")
    }

    /// The lane's center and width for a key.
    private func lane(_ note: Int, layout: KeyboardStrip.Layout) -> (CGFloat, CGFloat) {
        if KeyboardStrip.isBlack(note) {
            return (layout.blackX(note) + layout.blackWidth / 2, layout.blackWidth * 0.9)
        }
        let i = CGFloat(layout.whites.firstIndex(of: note) ?? 0)
        return (i * layout.white + layout.white / 2, layout.white * 0.72)
    }
}

/// "PERFECT", "GOOD", "EARLY", "LATE" or "MISS" by the hit line: springs in, fades out.
struct HitPop: View {
    let pop: GameEngine.Pop
    let compact: Bool
    @State private var shown = false

    var body: some View {
        let color: Color = switch pop.judgment {
        case .perfect: Palette.signal
        case .good: Palette.cue
        case .early, .late: Palette.cue.opacity(0.6)
        case .miss: Palette.muted
        }
        Text(pop.judgment.title)
            .font(.display(compact ? 26 : 36))
            .textCase(.uppercase)
            .foregroundStyle(color)
            .scaleEffect(shown ? 1 : 0.6)
            .opacity(shown ? 0 : 1)
            .offset(y: shown ? -24 : 0)
            .onAppear {
                withAnimation(.easeOut(duration: 0.55)) { shown = true }
            }
    }
}

/// The count-in's beat, big, in the middle of the highway.
struct CountInBadge: View {
    let n: Int
    let compact: Bool

    var body: some View {
        VStack(spacing: 4) {
            Text("\(n)")
                .font(.display(compact ? 80 : 120))
                .foregroundStyle(Palette.signal)
                .contentTransition(.numericText())
            Text("Get ready")
                .dataLabel(12, weight: .semibold)
                .foregroundStyle(Palette.muted)
        }
        .id(n)
        .transition(.scale(scale: 0.8).combined(with: .opacity))
        .animation(.spring(duration: 0.25, bounce: 0.4), value: n)
    }
}

struct PausedBadge: View {
    let compact: Bool
    /// A real recording: no Agent mode (a version would need the record's beats rewritten).
    var recording = false
    @Environment(\.gameControls) private var controls
    @Environment(\.ask) private var ask

    var body: some View {
        VStack(spacing: 12) {
            Text("Paused")
                .font(.display(compact ? 40 : 56))
                .textCase(.uppercase)
                .foregroundStyle(Palette.text)
            PrimaryButton(title: "Keep going", action: controls.togglePlay)
            // From the top, a fresh run (the score starts over).
            Button(action: controls.restart) {
                Text("Restart")
                    .dataLabel(12, weight: .semibold)
                    .foregroundStyle(Palette.muted)
                    .padding(.vertical, 6)
            }
            .buttonStyle(.plain)
            // The quiet way out of a hard part: practice it, slower, from a few bars back.
            Button(action: controls.practice) {
                Text("Practice this part")
                    .dataLabel(12, weight: .semibold)
                    .foregroundStyle(Palette.muted)
                    .padding(.vertical, 6)
            }
            .buttonStyle(.plain)
            // Or ask about it: the teacher knows the bar you stopped in.
            Button(action: ask.open) {
                Text("Ask the teacher")
                    .dataLabel(12, weight: .semibold)
                    .foregroundStyle(Palette.muted)
                    .padding(.vertical, 2)
            }
            .buttonStyle(.plain)
            // Or change the part itself: the agent makes your own version of the track.
            if false {
                Button(action: controls.agent) {
                    Text("Agent mode")
                        .dataLabel(12, weight: .semibold)
                        .foregroundStyle(Palette.signal)
                        .padding(.vertical, 2)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(28)
        .background(RoundedRectangle(cornerRadius: Radius.card).fill(Palette.panel))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Palette.line, lineWidth: 1))
    }
}

/// The transport, in a run and in practice alike (2026-11-08): the rail as a scrubber (drag to
/// any bar; the band holds there and the run is practice from then on), then one quiet row: the
/// bar and its section, four bars back, Call, and on the phone the knob, restart, play and the
/// teacher. Nothing in it is big: the highway stays the screen.
struct TransportRow: View {
    let state: GameState
    let compact: Bool
    @Environment(\.gameControls) private var controls

    var body: some View {
        VStack(spacing: compact ? 6 : 8) {
            Scrubber(state: state)
                .frame(height: 18)
            HStack(spacing: compact ? 4 : 10) {
                // A goal song's two modes, under the title's end of the rail (the phone's is in
                // the HUD, under the title).
                if !compact, let goal = state.goal { GoalSwitch(goal: goal) }
                // Only what needs saying (2026-12-09): the count-in, or the wrong key that keeps
                // coming back. The bar and the section are on the rail and under the title.
                Group {
                    if let n = state.countIn {
                        Text("Count-in \(n)").dataLabel(10).foregroundStyle(Palette.signal)
                    } else if let key = state.stray, state.result == nil {
                        Text("Extra key: \(key)")
                            .bodyText(compact ? 13 : 15, weight: .semibold)
                            .foregroundStyle(Palette.bad)
                            .transition(.opacity)
                            .accessibilityLabel("You keep playing an extra key: \(key)")
                    }
                }
                .lineLimit(1)
                .frame(minWidth: compact ? 44 : 150, alignment: .leading)
                .animation(.easeOut(duration: 0.2), value: state.stray)
                Spacer(minLength: 4)
                if compact { GameKnob(state: state, compact: true) }
                SmallButton(symbol: "gobackward", label: "Four bars back", action: controls.back)
                if compact {
                    RestartButton(size: 28)
                    SmallButton(symbol: state.playing ? "pause.fill" : "play.fill", lit: state.playing,
                                label: state.playing ? "Pause" : state.practice ? "Play from here" : "Play", action: controls.togglePlay)
                }
                // Call: the next note called out, finger then key, until it is played; lit while on.
                if false {
                    Button(action: controls.call) {
                        Text("Call")
                            .dataLabel(10, weight: .semibold)
                            .lineLimit(1)
                            .fixedSize()
                            .foregroundStyle(state.call != nil ? Palette.ground : Palette.text)
                            .padding(.horizontal, 10)
                            .frame(height: 28)
                            .background(RoundedRectangle(cornerRadius: Radius.control).fill(state.call != nil ? Palette.signal : Palette.panel))
                            .overlay(RoundedRectangle(cornerRadius: Radius.control).strokeBorder(state.call != nil ? Palette.signal : Palette.line, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(state.call != nil ? "Stop calling the notes" : "Call the notes: the next one spoken, finger then key")
                }
                // Muffle: the line's notes your level leaves out play muffled, so yours stand out
                // (Bart, 2026-11-14); lit while on.
                // On the phone the row has no room for a word: an ear, lit while on.
                // Over a record nothing is played for you, so there is nothing to muffle.
                if state.recording {
                    EmptyView()
                } else if compact, state.result == nil, state.reading == nil {
                    SmallButton(symbol: "ear", lit: state.muffle,
                                label: state.muffle ? "Play the whole line full" : "Muffle the notes played for you, so yours stand out",
                                action: controls.muffle)
                } else if state.result == nil, state.reading == nil {
                    Button(action: controls.muffle) {
                        Text("Muffle")
                            .dataLabel(10, weight: .semibold)
                            .foregroundStyle(state.muffle ? Palette.ground : Palette.text)
                            .padding(.horizontal, 10)
                            .frame(height: 28)
                            .background(RoundedRectangle(cornerRadius: Radius.control).fill(state.muffle ? Palette.signal : Palette.panel))
                            .overlay(RoundedRectangle(cornerRadius: Radius.control).strokeBorder(state.muffle ? Palette.signal : Palette.line, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(state.muffle ? "Play the whole line full" : "Muffle the notes played for you, so yours stand out")
                    .help(state.muffle ? "Muffled: the notes your level leaves out play quieter and darker" : "Muffle the notes your level leaves out, so yours stand out")
                }
                // The phone's HUD has no room for the teacher (or the cheat sheet): they sit here.
                if compact, state.reading != nil { CheatToggle(compact: true).scaleEffect(28 / 34) }
                if compact { AskButton(size: 28) }
            }
        }
        .padding(.top, 2)
    }
}

/// ⏮: the piece from the top, a fresh run at the knob's speed. The same button on the Stage and
/// in a lesson (Return on the Mac's keyboard).
struct RestartButton: View {
    let size: CGFloat
    @Environment(\.gameControls) private var controls

    var body: some View {
        TransportButton(symbol: "backward.end.fill", lit: false, size: size, label: "Restart from the top", action: controls.restart)
    }
}

/// A 28 pt transport button for the practice row.
struct SmallButton: View {
    let symbol: String
    var lit = false
    let label: String
    var action: () -> Void

    var body: some View {
        TransportButton(symbol: symbol, lit: lit, size: 28, label: label, action: action)
    }
}

/// The rail as a scrubber, in a run and in practice: the played part in `signal`, the sections
/// marked, a knob where the run sits. Drag anywhere along it to hold the band at that bar (a
/// run is practice from then on: nothing scored).
struct Scrubber: View {
    let state: GameState
    @Environment(\.gameControls) private var controls

    var body: some View {
        GeometryReader { g in
            let w = g.size.width
            let x = w * CGFloat(state.progress)
            ZStack(alignment: .leading) {
                Capsule().fill(Palette.line).frame(height: 6)
                Capsule().fill(Palette.signal).frame(width: max(0, x), height: 6)
                ForEach(state.sections.dropFirst(), id: \.bar) { s in
                    Rectangle()
                        .fill(Palette.ground)
                        .frame(width: 2, height: 6)
                        .offset(x: w * CGFloat(s.bar) / CGFloat(max(1, state.bars)) - 1)
                }
                Circle()
                    .fill(Palette.signal)
                    .frame(width: 16, height: 16)
                    .overlay(Circle().strokeBorder(Palette.ground, lineWidth: 2))
                    .offset(x: min(w - 16, max(0, x - 8)))
            }
            .frame(maxHeight: .infinity, alignment: .center)
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0).onChanged { v in
                let bar = Int((v.location.x / max(1, w) * CGFloat(state.bars)).rounded(.down))
                controls.scrub(max(0, min(state.bars - 1, bar)))
            })
        }
        .accessibilityElement()
        .accessibilityLabel("Bar \(state.bar + 1) of \(state.bars)")
        .accessibilityHint(state.practice ? "Drag to another bar" : "Drag to another bar; the run becomes practice")
    }
}

/// The run's result in the highway's place: the grade and the accuracy, the verdict, the board.
struct GameResultPanel: View {
    let state: GameState
    let result: GameEngine.Result
    let compact: Bool
    @Environment(\.gameControls) private var controls

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Radius.card)
        Group {
            if compact {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        headline
                        masteryBadge
                        verdict
                        chips
                        StaffLines(spacing: 3)
                        board
                        buttons
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .topLeading)
                }
                .scrollBounceBehavior(.basedOnSize)
            } else {
                // Wide: the run on the left, the board and the buttons on the right, no scrolling.
                HStack(alignment: .top, spacing: 32) {
                    VStack(alignment: .leading, spacing: 18) {
                        headline
                        verdict
                        chips
                        Spacer(minLength: 0)
                    }
                    .frame(maxWidth: .infinity, alignment: .topLeading)
                    Hairline(vertical: true)
                    VStack(alignment: .leading, spacing: 14) {
                        board
                        Spacer(minLength: 0)
                        buttons
                    }
                    .frame(width: 420, alignment: .topLeading)
                }
                .padding(24)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        }
        .background(shape.fill(Palette.panel))
        .overlay(shape.strokeBorder(Palette.line, lineWidth: 1))
    }

    private var rank: Int? { state.board.firstIndex { $0.id == state.lastRun?.id } }

    private var headline: some View {
        HStack(alignment: .top, spacing: compact ? 18 : 28) {
            VStack(alignment: .leading, spacing: 0) {
                Text("Grade")
                    .dataLabel(11)
                    .foregroundStyle(Palette.muted)
                Text(result.grade)
                    .font(.display(compact ? 96 : 130))
                    .foregroundStyle(result.grade == "S" || result.grade == "A" ? Palette.signal : Palette.text)
            }
            // The song's name is in the HUD above; the card says the part and level once.
            VStack(alignment: .leading, spacing: compact ? 8 : 10) {
                Text("\(state.partTitle) · \(state.difficulty.title)\(state.difficulty == .adaptive ? " · reached level \(result.level) of \(state.tiers)" : "")")
                    .dataLabel(11)
                    .foregroundStyle(Palette.muted)
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("\(Int((result.accuracy * 100).rounded()))%")
                        .font(.display(compact ? 44 : 60))
                        .monospacedDigit()
                        .foregroundStyle(result.grade == "S" || result.grade == "A" ? Palette.signal : Palette.text)
                    Text("accuracy")
                        .dataLabel(12)
                        .foregroundStyle(Palette.muted)
                }
                if let goal = state.goal, goal.mode == .practice || !state.unrecorded {
                    // A goal song: what this run says about the goal.
                    let line = goalLine(goal)
                    Text(line.text)
                        .dataLabel(11, weight: .semibold)
                        .foregroundStyle(line.lit ? Palette.signal : Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                } else if state.unrecorded {
                    // Under full speed at the end or on the way (the knob, or Flex): practice,
                    // however it went.
                    Text(state.flexed ? "Flex slowed the band · practice, not on the board"
                         : state.slowed ? "At \(state.speedPercent)% speed · practice, not on the board"
                         : "Slowed on the way · practice, not on the board")
                        .dataLabel(11, weight: .semibold)
                        .foregroundStyle(Palette.muted)
                } else if let rank {
                    Text(rank == 0 ? "A new best for this song" : "No. \(rank + 1) on the board")
                        .dataLabel(11, weight: .semibold)
                        .foregroundStyle(rank == 0 ? Palette.signal : Palette.muted)
                }
                if !compact { masteryBadge }
            }
        }
    }

    /// Mastered for the first time: the level and its XP in brass (the level's chip on the card
    /// turns brass too). Under the accuracy on the Mac; on the phone a row of its own under the
    /// headline (beside the grade it is wider than the card).
    @ViewBuilder private var masteryBadge: some View {
        if let xp = state.mastery {
            HStack(spacing: 6) {
                Image(systemName: "checkmark.seal.fill")
                    .font(.system(size: compact ? 12 : 14, weight: .semibold))
                Text("\(state.difficulty.title) mastered · +\(xp) XP")
                    .dataLabel(compact ? 11 : 12, weight: .semibold)
                    .lineLimit(1)
            }
            .foregroundStyle(Palette.mastery)
            .padding(.horizontal, 10)
            .frame(height: compact ? 26 : 28)
            .background(Capsule().fill(Palette.mastery.opacity(0.12)))
            .overlay(Capsule().strokeBorder(Palette.mastery.opacity(0.75), lineWidth: 1))
            .accessibilityElement(children: .combine)
        }
    }

    /// How it went, in words: the title in the display face, one line under it.
    private var verdict: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(result.verdict.title)
                .font(.display(compact ? 24 : 32))
                .textCase(.uppercase)
                .foregroundStyle(result.grade == "S" || result.grade == "A" ? Palette.signal : Palette.text)
            Text(result.verdict.line)
                .font(.system(size: compact ? 14 : 15))
                .foregroundStyle(Palette.muted)
        }
    }

    /// Under the verdict, small: the points (the board ranks by them), the longest streak,
    /// and, when there were any, the stray keys and the right keys early or late (the grade
    /// counts those as played; the chip says where the points went). Accuracy is the headline
    /// number. Narrow, the faults take a second row.
    private var chips: some View {
        let faults = result.wrong + result.early + result.late
        let scores = HStack(spacing: 8) {
            chip(result.score.formatted(.number.grouping(.automatic)), "points", lit: false)
            chip("×\(result.maxCombo)", compact ? "combo" : "best combo", lit: false)
        }
        let leaks = HStack(spacing: 8) {
            if result.wrong > 0 {
                chip("\(result.wrong)", compact ? "stray" : (result.wrong == 1 ? "stray key" : "stray keys"), lit: false, tint: Palette.bad)
            }
            if result.early > 0 { chip("\(result.early)", "early", lit: false) }
            if result.late > 0 { chip("\(result.late)", "late", lit: false) }
        }
        return Group {
            if compact {
                VStack(alignment: .leading, spacing: 8) {
                    scores
                    if faults > 0 { leaks }
                }
            } else {
                HStack(spacing: 8) {
                    scores
                    if faults > 0 { leaks }
                }
            }
        }
    }

    private func chip(_ value: String, _ label: String, lit: Bool, tint: Color? = nil) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(value)
                .font(.display(compact ? 18 : 22))
                .monospacedDigit()
                .foregroundStyle(tint ?? (lit ? Palette.signal : Palette.text))
            Text(label)
                .dataLabel(9)
                .foregroundStyle(Palette.muted)
                .lineLimit(1)
        }
        .fixedSize()
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(Capsule().fill(Palette.ground))
        .overlay(Capsule().strokeBorder(Palette.line, lineWidth: 1))
    }

    private var board: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Board · \(state.title)")
                .dataLabel(11)
                .foregroundStyle(Palette.muted)
            Leaderboard(scores: Array(state.board.prefix(5)), highlight: state.lastRun?.id, compact: compact)
        }
    }

    /// Play again, Practice (the song held at bar 1 with the scrubber: the way to work on what
    /// the grade says, from the map as from the set list), and the way back.
    private var buttons: some View {
        // A goal song: its two modes and the way back, the one the run points to in front.
        let three: [(title: String, action: () -> Void)] = state.goal.map(goalButtons) ?? [
            ("Play again", controls.restart), ("Practice", controls.practice), (controls.leaveTitle, controls.leave),
        ]
        // One row where it fits (the Mac, a 420 pt phone); on a narrower phone the three
        // fixed-size buttons came to 18 pt more than a 402 pt screen and pushed the whole card
        // past both edges (2026-11-10), so there the last takes a row of its own.
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) {
                PrimaryButton(title: three[0].title, action: three[0].action)
                QuietButton(title: three[1].title, action: three[1].action)
                QuietButton(title: three[2].title, action: three[2].action)
            }
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 10) {
                    PrimaryButton(title: three[0].title, action: three[0].action)
                    QuietButton(title: three[1].title, action: three[1].action)
                }
                QuietButton(title: three[2].title, action: three[2].action)
            }
        }
    }

    /// What a goal song's run says about its goal (`GoalRun.Outcome`), in one line.
    private func goalLine(_ goal: GoalRun) -> (text: String, lit: Bool) {
        let got = Int((result.accuracy * 100).rounded())
        switch goal.outcome(accuracy: result.accuracy, fullSpeed: !state.unrecorded) {
        case .ready:
            return ("You're ready: \(got)% at full speed · \(goal.article) \(goal.grade) is \(goal.percent)%", true)
        case .practiced:
            if state.flexed { return ("Practice · Flex slowed the band to \(state.lowTempo) · full speed is \(state.songTempo)", false) }
            if state.unrecorded { return ("Practice · the band was down to \(state.lowTempo) · full speed is \(state.songTempo)", false) }
            return ("Practice · full speed all the way · \(goal.article) \(goal.grade) is \(goal.percent)%", false)
        case .passed:
            return ("Passed: \(got)% at full speed", true)
        case .close, .short:
            return ("\(goal.article.capitalized) \(goal.grade) is \(goal.percent)% · this was \(got)%", false)
        }
    }

    /// The card's three buttons on a goal song: the mode the run points to first, the other
    /// mode, the way back. Ready in Practice: go for the grade. Passed: on with the module.
    private func goalButtons(_ goal: GoalRun) -> [(title: String, action: () -> Void)] {
        let practice = { controls.mode(.practice) }, real = { controls.mode(.real) }
        let leave: (String, () -> Void) = (controls.leaveTitle, controls.leave)
        switch goal.outcome(accuracy: result.accuracy, fullSpeed: !state.unrecorded) {
        case .ready: return [(goal.goTitle, real), ("Practice again", practice), leave]
        case .practiced: return [("Practice again", practice), (goal.goTitle, real), leave]
        case .passed: return [("Continue", controls.leave), ("Play again", real), ("Practice", practice)]
        case .close: return [("Try again", real), ("Practice", practice), leave]
        case .short: return [("Practice", practice), ("Try again", real), leave]
        }
    }
}

/// A song played for a goal (a module's song, a level's song on the map) has two modes (Bart,
/// 2026-12-10: "(1) Practice it, in flex mode (2) and then when you're ready, it goes, 'now do
/// the test'"). **Practice**: Flex is on unless turned off there, the run plays to its result
/// and nothing counts, unless it was the grade at full speed all the way: then it passes like
/// the run for the grade (2026-12-15, `Player.runGame`). **For the grade** ("For the A"): full speed, no
/// Flex, the only run that goes on the board and can pass the goal. Two buttons and not two
/// steps: practice has nothing to pass, and the way between the two goes both ways.
struct GoalRun: Equatable {
    enum Mode: String { case practice, real }
    /// The grade the goal wants ("A"), and the accuracy that is.
    var grade: String
    var floor: Double
    var mode: Mode

    var percent: Int { Int((floor * 100).rounded()) }
    var article: String { "AS".contains(grade) ? "an" : "a" }
    /// The mode that counts, named by what it takes.
    var realTitle: String { "For the \(grade)" }
    var goTitle: String { "Go for the \(grade)" }

    /// What a finished run says. In Practice: `ready` when it was the grade at full speed all
    /// the way, else `practiced`. For the grade: `passed`, `close` (within five points, or the
    /// knob was under full speed: try again) or `short`.
    enum Outcome { case ready, practiced, passed, close, short }
    func outcome(accuracy: Double, fullSpeed: Bool) -> Outcome {
        switch mode {
        case .practice: return fullSpeed && accuracy >= floor ? .ready : .practiced
        case .real:
            if fullSpeed && accuracy >= floor { return .passed }
            return accuracy >= floor - 0.05 ? .close : .short
        }
    }
}

/// A goal song's two modes as one switch. The lit side is the mode the run is in; the other
/// side starts the song from the top in that mode.
struct GoalSwitch: View {
    let goal: GoalRun
    var compact = false
    @Environment(\.gameControls) private var controls

    var body: some View {
        HStack(spacing: 0) {
            side("Practice", .practice, hint: "Flex slows the band when you miss notes.")
            side(goal.realTitle, .real, hint: "From the top at full speed. \(goal.percent)% is \(goal.article) \(goal.grade), and that passes.")
        }
        .padding(2)
        .background(RoundedRectangle(cornerRadius: 7).fill(Palette.panel))
        .overlay(RoundedRectangle(cornerRadius: 7).strokeBorder(Palette.line, lineWidth: 1))
        .accessibilityElement(children: .contain)
    }

    private func side(_ title: String, _ mode: GoalRun.Mode, hint: String) -> some View {
        let on = goal.mode == mode
        return Button { controls.mode(mode) } label: {
            Text(title)
                .dataLabel(compact ? 8.5 : 10, weight: .semibold)
                .lineLimit(1)
                .fixedSize()
                .foregroundStyle(on ? Palette.ground : Palette.text)
                .padding(.horizontal, compact ? 5 : 12)
                .frame(height: compact ? 18 : 24)
                .background(RoundedRectangle(cornerRadius: 5).fill(on ? Palette.signal : .clear))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .help(hint)
        .accessibilityLabel(title)
        .accessibilityHint(hint)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// The board: rank, score, grade, part and level, when. The run just played is lit.
struct Leaderboard: View {
    let scores: [ProgressStore.ScoreRecord]
    var highlight: String? = nil
    var compact = false

    var body: some View {
        VStack(spacing: 0) {
            if scores.isEmpty {
                Text("No runs yet. The first one goes on the board.")
                    .bodyText(14)
                    .foregroundStyle(Palette.muted)
                    .padding(.vertical, 8)
            }
            ForEach(Array(scores.enumerated()), id: \.element.id) { i, s in
                let mine = s.id == highlight
                HStack(spacing: compact ? 8 : 14) {
                    Text(String(format: "%02d", i + 1))
                        .dataLabel(11, weight: .semibold)
                        .foregroundStyle(mine ? Palette.signal : Palette.muted)
                        .frame(width: 24, alignment: .leading)
                    Text(s.grade)
                        .font(.display(compact ? 20 : 24))
                        .foregroundStyle(mine ? Palette.signal : Palette.text)
                        .frame(width: 22)
                    Text("\(s.score)")
                        .font(.display(compact ? 20 : 24))
                        .monospacedDigit()
                        .foregroundStyle(Palette.text)
                        .frame(width: compact ? 64 : 84, alignment: .trailing)
                    Text("\(s.part.capitalized) · \(s.difficulty.capitalized)\(s.difficulty == "adaptive" ? " → level \(s.level)" : "")")
                        .dataLabel(10)
                        .foregroundStyle(Palette.muted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    Spacer(minLength: 4)
                    Text("\(Int((s.accuracy * 100).rounded()))% · ×\(s.maxCombo)")
                        .dataLabel(10)
                        .foregroundStyle(Palette.muted)
                        .fixedSize()
                    if !compact {
                        Text(s.date.formatted(.dateTime.day().month(.abbreviated)))
                            .dataLabel(10)
                            .foregroundStyle(Palette.muted)
                            .frame(width: 52, alignment: .trailing)
                    }
                }
                .padding(.vertical, 6)
                .padding(.horizontal, 8)
                .background(RoundedRectangle(cornerRadius: Radius.control).fill(mine ? Palette.signal.opacity(0.12) : .clear))
            }
        }
    }
}

/// Highway or staff: a two-way switch drawn in the app's line, each side a small picture of
/// what it shows (three lanes and a falling note; five lines and a note head), the side on
/// lit in `signal` on a raised panel, the other muted. In the play area's top corner, ⇧⌘N.
/// The choice holds across songs and launches (`Player.stageViewKey`).
struct StageViewToggle: View {
    let compact: Bool
    @AppStorage(Player.stageViewKey) private var view = "highway"

    var body: some View {
        let h: CGFloat = compact ? 26 : 30
        let staff = view == "staff"
        HStack(spacing: 2) {
            side(on: !staff, label: "Highway") { HighwayGlyph() }
            side(on: staff, label: "Staff") { StaffGlyph() }
        }
        .padding(2)
        .frame(height: h)
        .background(RoundedRectangle(cornerRadius: 7).fill(Palette.ground.opacity(0.88)))
        .overlay(RoundedRectangle(cornerRadius: 7).strokeBorder(Palette.line, lineWidth: 1))
        .animation(.easeOut(duration: 0.15), value: staff)
        .background {
            // ⇧⌘N flips it from the keyboard.
            Button("") { view = staff ? "highway" : "staff" }
                .keyboardShortcut("n", modifiers: [.command, .shift])
                .opacity(0)
                .accessibilityHidden(true)
        }
        .help("Notes as a highway or on the staff · ⇧⌘N")
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Notes view")
    }

    private func side<G: View>(on: Bool, label: String, @ViewBuilder glyph: () -> G) -> some View {
        Button { view = label == "Staff" ? "staff" : "highway" } label: {
            glyph()
                .foregroundStyle(on ? Palette.signal : Palette.muted)
                .frame(width: compact ? 30 : 34)
                .frame(maxHeight: .infinity)
                .background(RoundedRectangle(cornerRadius: 5).fill(on ? Palette.panel : .clear))
                .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(on ? Palette.line : .clear, lineWidth: 1))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
        .accessibilityAddTraits(on ? [.isSelected] : [])
    }
}

/// Three lanes, a note falling down the middle one onto the hit line.
private struct HighwayGlyph: View {
    var body: some View {
        Canvas { ctx, size in
            let w: CGFloat = 14, hgt: CGFloat = 13
            let x0 = (size.width - w) / 2, y0 = (size.height - hgt) / 2
            for i in 0...3 {
                let x = x0 + CGFloat(i) * w / 3
                ctx.stroke(Path { p in p.move(to: CGPoint(x: x, y: y0)); p.addLine(to: CGPoint(x: x, y: y0 + hgt - 2)) },
                           with: .foreground, style: StrokeStyle(lineWidth: 0.9, lineCap: .round))
            }
            ctx.fill(Path(roundedRect: CGRect(x: x0 + w / 3 + 1, y: y0 + 3, width: w / 3 - 2, height: 4.5), cornerRadius: 1), with: .foreground)
            ctx.stroke(Path { p in p.move(to: CGPoint(x: x0 - 1, y: y0 + hgt)); p.addLine(to: CGPoint(x: x0 + w + 1, y: y0 + hgt)) },
                       with: .foreground, style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
        }
        .accessibilityHidden(true)
    }
}

/// Five lines and a note head on them, its stem up.
private struct StaffGlyph: View {
    var body: some View {
        Canvas { ctx, size in
            let w: CGFloat = 16, g: CGFloat = 2.8
            let x0 = (size.width - w) / 2, top = (size.height - 4 * g) / 2
            for i in 0..<5 {
                let y = top + CGFloat(i) * g
                ctx.stroke(Path { p in p.move(to: CGPoint(x: x0, y: y)); p.addLine(to: CGPoint(x: x0 + w, y: y)) },
                           with: .foreground, style: StrokeStyle(lineWidth: 0.8))
            }
            let cx = x0 + w * 0.5, cy = top + 3 * g
            let head = Path(ellipseIn: CGRect(x: -2.4, y: -1.7, width: 4.8, height: 3.4))
                .applying(CGAffineTransform(rotationAngle: -22 * .pi / 180))
                .applying(CGAffineTransform(translationX: cx, y: cy))
            ctx.fill(head, with: .foreground)
            ctx.stroke(Path { p in p.move(to: CGPoint(x: cx + 2.1, y: cy - 0.4)); p.addLine(to: CGPoint(x: cx + 2.1, y: cy - 3.4 * g)) },
                       with: .foreground, style: StrokeStyle(lineWidth: 1.1))
        }
        .accessibilityHidden(true)
    }
}

/// The key you played last, in a box under the hand: its name flashes `signal` on every press
/// and settles, then dims after a few seconds; a key in the wrong octave for the song says how
/// many octaves away it is ("+1 oct"), which is the K.O. II's shift to set (Settings → Input).
struct PlayedKeyBox: View {
    let played: GameState.PlayedKey
    let compact: Bool

    var body: some View {
        let flash = max(0, 1 - played.age / 0.35)
        let resting = played.age > 4 ? 0.4 : 1
        VStack(spacing: 2) {
            Text(Key.name(played.note))
                .font(.display(compact ? 22 : 30))
                .foregroundStyle(flash > 0.5 ? Palette.ground : Palette.text)
            if let shift = played.shift {
                Text(Self.octaves(shift))
                    .dataLabel(compact ? 9 : 10, weight: .semibold)
                    .foregroundStyle(flash > 0.5 ? Palette.ground : Palette.warn)
            } else {
                Text("You played").dataLabel(compact ? 8 : 9).foregroundStyle(flash > 0.5 ? Palette.ground : Palette.muted)
            }
        }
        .padding(.vertical, compact ? 4 : 6)
        .frame(maxWidth: .infinity)
        .background(RoundedRectangle(cornerRadius: Radius.card).fill(Palette.panel.opacity(0.85)))
        .background(RoundedRectangle(cornerRadius: Radius.card).fill(Palette.signal.opacity(flash)))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(played.shift == nil ? Palette.line : Palette.warn, lineWidth: 1))
        .opacity(resting)
    }

    /// "+1 oct" up, "−2 oct" down; a shift that isn't whole octaves in semitones.
    static func octaves(_ semitones: Int) -> String {
        let sign = semitones < 0 ? "−" : "+"
        return semitones % 12 == 0 ? "\(sign)\(abs(semitones) / 12) oct" : "\(sign)\(abs(semitones)) st"
    }

    /// Where a key sits against the song: the semitones to the nearest note of its name among
    /// the notes in view, else into the keyboard's range by octaves; nil when it is already there.
    static func shift(_ note: Int, song: [Int], keys: ClosedRange<Int>) -> Int? {
        let same = song.filter { ($0 - note) % 12 == 0 }
        if let target = same.min(by: { abs($0 - note) < abs($1 - note) }) {
            return target == note ? nil : target - note
        }
        if keys.contains(note) { return nil }
        let octaves = note < keys.lowerBound ? (keys.lowerBound - note + 11) / 12 : -((note - keys.upperBound + 11) / 12)
        return 12 * octaves
    }
}
