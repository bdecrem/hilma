import SwiftUI
import os

/// The Stage (Game/): a song from the top with your keys on its part, the record filling what
/// the level leaves out, practice inside a run, and the game screen's frame.
extension Player {
    /// A song from the top: its band with your keys on the part's instrument, the part's
    /// channel out, the song's tempo (or the knob's, `keepSpeed`: Play again and Play the run
    /// keep what you turned it to), four clicks in. The lesson's band comes back with `endGame`.
    /// `goal`: the song is played for a goal (`GoalRun`); nil is the Stage. `keepFlex`: Flex
    /// stays as it is (a restart, Play at full speed); otherwise it is set as the song opens.
    func startGame(song: Song, part: Song.PartKey, difficulty: GameEngine.Difficulty, practice startHeld: Bool = false,
                   keepSpeed: Bool = false, keepFlex: Bool = false, goal: GoalRun? = nil) {
        if demo { endDemo(stop: false) }
        dropCall()
        goalRun = goal
        if !keepFlex {
            loadFlex()
            // Flex on the chips is the Medium chart with the switch on (not on a passed goal song).
            if difficulty == .adaptive, goalRun?.passed != true, !song.isRecording { flex = true }
        }
        // A Stage song is not a Reading lesson (`startReading` sets it after this).
        if !song.exact { reading = nil }
        // The picked level is kept (Play again passes it back); Flex on the chips is the
        // Medium chart with the switch on. The run for the grade has no Flex.
        gameDifficulty = difficulty
        let chart = difficulty == .adaptive ? GameEngine.Difficulty.medium : difficulty
        gameResult = nil
        lastRun = nil
        lastMastery = nil
        lastFullCombo = nil
        practice = false
        if !keepSpeed { gameSpeed = 1 }
        gameFlex.reset()
        gameFlexBar = -1
        gameLastPressTick = -.infinity
        if !keepSpeed { flexMoved = false }
        #if DEBUG
        // `-Speed <percent>`: the knob turned before the count-in.
        if !keepSpeed, UserDefaults.standard.integer(forKey: "Speed") > 0 {
            gameSpeed = Double(min(100, max(50, UserDefaults.standard.integer(forKey: "Speed")))) / 100
        }
        #endif
        // A record plays at its own speed: no knob, no Flex, every run at full speed.
        if song.isRecording {
            gameSpeed = 1
            flexMoved = false
        }
        // A run that starts under full speed is practice to its end, even if it climbs back.
        gameWasSlow = gameSpeed < 0.999
        gameFlexed = gameWasSlow && flex && flexMoved
        gameLowTempo = Int((Double(song.meta.tempo) * gameSpeed).rounded())
        practiceTick = 0
        practiceCountBase = 0
        let partChannel = song.channel(of: part)
        chorusBars = audio.load(song: song, part: part).chorusBars
        loadedBand = nil
        gameEpoch = audio.snapshot().epoch + 1
        game = GameEngine(song: song, part: part, difficulty: chart)
        game?.onOutcome = { [weak self] ok, onset in self?.gameFlexNote(ok: ok, onset: onset) }
        fillVelocity = [:]
        for e in partChannel == .horns ? song.band.channels.horns : song.band.channels.keys { fillVelocity[e.t * 128 + e.n] = Float(e.v) }
        for n in song.part(part).notes { if let v = n.v { fillVelocity[n.t * 128 + n.n] = Float(v) } }
        fillThrough = -1
        applyInstrument()
        audio.send(.muffleFills(muffleFills))
        audio.send(.stop)
        audio.send(.transpose(0))
        audio.send(.silence(from: 0, to: 0))
        for ch in Channel.band { audio.send(.mute(ch, ch == partChannel)) }
        audio.send(.tempo((Double(song.meta.tempo) * gameSpeed).rounded()))
        pressed.removeAll()
        if startHeld {
            // Practice from the set list: held at bar 1, nothing scored; play counts in from there.
            practice = true
            game?.practice = true
            fillThrough = -1
            lessonLog.info("stage: \(song.meta.title, privacy: .public) · \(part.rawValue, privacy: .public) · \(difficulty.rawValue, privacy: .public) · practice")
            return
        }
        audio.send(.countIn(beats: 4))
        audio.send(.play)
        lessonLog.info("stage: \(song.meta.title, privacy: .public) · \(part.rawValue, privacy: .public) · \(difficulty.rawValue, privacy: .public)\(self.goalRun.map { " · goal, \($0.grade) at full speed" } ?? "", privacy: .public)\(self.flex ? " · flex" : "", privacy: .public)")
    }

    /// The result card's Play at full speed, after a run the band was slowed in (Flex or the
    /// knob): the song from the top at its own tempo with Flex off, so the run can count.
    func playFullSpeed() {
        guard let g = game else { return }
        if flex {
            flex = false
            if goalRun?.passed != true { UserDefaults.standard.set(false, forKey: goalRun == nil ? "flexTempo" : "flexPractice") }
        }
        startGame(song: g.song, part: g.part, difficulty: gameDifficulty, keepFlex: true, goal: goalRun)
    }

    /// Restart (⏮, Play again, Return): the same song, part and level from the top at the knob's
    /// speed, a fresh run, scored again when the knob is at full speed; out of practice too.
    func restartGame() {
        guard let g = game else { return }
        if practice { lessonLog.info("practice: out, the run from the top") }
        startGame(song: g.song, part: g.part, difficulty: gameDifficulty, keepSpeed: true, keepFlex: true, goal: goalRun)
    }

    /// Back to the lessons: the module's band, where the lesson was.
    func endGame() {
        guard game != nil else { return }
        dropCall()
        game = nil
        reading = nil
        gameResult = nil
        practice = false
        gameSpeed = 1
        gameFlexed = false
        gameWasSlow = false
        flexMoved = false
        goalRun = nil
        loadFlex()
        practiceCountBase = 0
        // The module's band comes back with the lesson's step (`resume` → `restartLesson`).
        applyInstrument()
        resume()
    }

    // MARK: Practice

    /// Pause → Practice: the run becomes a practice session, held at the start of the bar
    /// being heard. Nothing from here on scores or goes on the board; "Play the run" starts the
    /// run over at the song's speed.
    func enterPractice() {
        guard let game, gameResult == nil, !practice else { return }
        if playing { audio.send(.pause) }
        practice = true
        game.practice = true
        let s = audio.snapshot()
        let clock = TransportClock(s)
        let tick = clock.valid && s.epoch == gameEpoch ? clock.position(atHost: mach_absolute_time()).tick : 0
        practiceSeek(bar: Int((max(0, tick) / Double(game.ticksPerBar)).rounded(.down)))
        lessonLog.info("practice: in at bar \(self.practiceBar + 1)")
    }

    /// Practice this part (the pause card), or Practice on the result card (0.1 (113), Bart:
    /// practice reachable from a song on the map too): into practice where the run sits, or,
    /// once the run has ended, the song held at bar 1, as the set list's Practice opens it.
    func practiceFromHere() {
        guard let g = game else { return }
        if gameResult != nil {
            startGame(song: g.song, part: g.part, difficulty: gameDifficulty, practice: true, keepSpeed: true, keepFlex: true, goal: goalRun)
            return
        }
        enterPractice()
    }

    /// The bar practice sits at (held) or is passing (playing).
    var practiceBar: Int {
        guard let game else { return 0 }
        if !playing { return Int((practiceTick / Double(game.ticksPerBar)).rounded(.down)) }
        let s = audio.snapshot()
        let clock = TransportClock(s)
        guard clock.valid, s.epoch == gameEpoch else { return 0 }
        return max(0, Int((clock.position(atHost: mach_absolute_time()).tick / Double(game.ticksPerBar)).rounded(.down)))
    }

    /// The rail, dragged (2026-11-08: the one transport): the band holds at the start of `bar`
    /// and nothing scores from here on. A run under way becomes practice where it sits; a run
    /// that ended comes back held in practice; practice just moves.
    func scrub(bar: Int) {
        guard let g = game else { return }
        if gameResult != nil { startGame(song: g.song, part: g.part, difficulty: gameDifficulty, practice: true, keepSpeed: true, keepFlex: true, goal: goalRun) }
        if !practice { enterPractice() }
        practiceSeek(bar: bar)
    }

    /// The scrub: the band holds at the start of `bar`, the highway shows it, every note from
    /// there on is pending again, the fills are scheduled from there.
    func practiceSeek(bar: Int) {
        guard let game, practice else { return }
        let b = max(0, min(game.song.bars - 1, bar))
        let tick = Double(b * game.ticksPerBar)
        if !playing, practiceTick == tick { return }
        if playing { audio.send(.pause) }
        audio.send(.seek(tick: tick))
        game.seek(to: tick)
        fillThrough = b - 1
        practiceCountBase = tick
        practiceTick = tick
        pressed.removeAll()
        readingSeek(to: tick)
        // A scrub while calling: the call again from the bar it landed on.
        if call != nil { callFrom(tick: tick) }
    }

    /// Four bars back from where the song sits or is passing: the phrase again, held. In a run
    /// it is the way into practice (nothing scored from here on).
    func practiceBack(bars: Int = 4) {
        guard let game else { return }
        let from: Int
        if practice || gameResult != nil {
            from = gameResult != nil ? game.song.bars : practiceBar
        } else {
            let s = audio.snapshot()
            let clock = TransportClock(s)
            let tick = clock.valid && s.epoch == gameEpoch ? clock.position(atHost: mach_absolute_time()).tick : 0
            from = Int((max(0, tick) / Double(game.ticksPerBar)).rounded(.down))
        }
        scrub(bar: from - bars)
    }

    // MARK: The knob

    /// The knob's range on a song: half the song's tempo to a quarter over it. The song's own
    /// tempo is full speed; under it a run is practice, at it or over it the run counts (Bart,
    /// 2026-12-15: "if i play ... at a higher tempo then required, and pass the % required, i
    /// still pass, right?").
    var gameTempoRange: ClosedRange<Int> {
        let top = max(1, game?.song.meta.tempo ?? 1)
        return max(1, (top + 1) / 2)...Int((Double(top) * 1.25).rounded())
    }

    /// The knob, in a run or in practice: the band to `bpm` (held to the range), on the next
    /// downbeat while it plays, at once while it holds. The song's tempo is full speed; under
    /// it the run is practice (`runGame` records nothing).
    func setGameTempo(_ bpm: Int) {
        // A record has no knob: it plays at its own speed.
        guard let game, !game.song.isRecording else { return }
        let t = min(gameTempoRange.upperBound, max(gameTempoRange.lowerBound, bpm))
        gameSpeed = Double(t) / Double(game.song.meta.tempo)
        if gameSpeed < 0.999, !practice, gameResult == nil { gameWasSlow = true }
        if gameResult == nil { gameLowTempo = min(gameLowTempo, t) }
        audio.send(.tempo(Double(t)))
        lessonLog.info("stage: knob \(t) (\(Int((self.gameSpeed * 100).rounded()))%)")
    }

    /// Flex on a song: a note of the level went by, played right or not. The band turns when
    /// it tips (`FlexTempo`), the song's tempo its full speed; slowed in a run, the run is
    /// practice from there on, like one the knob slowed. A note that goes by while nobody is
    /// playing (no key in the last two bars) is not a mistake: the band doesn't crawl for a
    /// listener.
    func gameFlexNote(ok: Bool, onset: Int) {
        // One step a bar: a turn lands on the next downbeat, and nothing is weighed until then.
        guard flex, let game, !game.song.isRecording, gameResult == nil, call == nil, game.heardBar != gameFlexBar else { return }
        // Over full speed the band is where the knob put it: Flex only ever works under it.
        guard gameSpeed < 1.001 else { return }
        let top = game.song.meta.tempo
        let now = Int((Double(top) * gameSpeed).rounded())
        if !ok, game.heardTick - gameLastPressTick > Double(2 * game.ticksPerBar) { return }
        guard let t = gameFlex.note(ok: ok, onset: onset, tempo: now, top: top, bottom: gameTempoRange.lowerBound,
                                    bar: game.ticksPerBar) else { return }
        gameFlexBar = game.heardBar
        if t < top, !practice, !gameFlexed {
            gameFlexed = true
            lessonLog.info("stage: flex slowed the band, the run is practice")
        }
        setGameTempo(t)
        flexMoved = true
    }

    /// A step of the knob (± 5 from the lesson's keys and buttons) from where it was turned to.
    func nudgeGameTempo(_ delta: Int) {
        guard let game, !game.song.isRecording else { return }
        // The knob by hand: the band is where you put it.
        flexMoved = false
        setGameTempo(Int((Double(game.song.meta.tempo) * gameSpeed).rounded()) + delta)
    }

    /// Play in practice: from the held bar, four clicks at the practice tempo, then the band;
    /// playing, it pauses, and the next play starts that bar over.
    func practicePlay() {
        guard practice else { return }
        // Play from here ends the call: the band takes over where it got to.
        if call != nil { endCall() }
        if playing {
            audio.send(.pause)
            return
        }
        // A Reading lesson held at the end goes round again from the top.
        let end = (game?.song.bars ?? 1) - 1
        practiceSeek(bar: reading != nil && practiceBar >= end ? 0 : practiceBar)
        audio.send(.countIn(beats: 4))
        audio.send(.play)
    }

    /// Back to the game: the run from the top, at the knob's speed, a fresh score (`restartGame`
    /// does the same from a run; since 2026-11-08 both are the one Restart button).
    func leavePractice() {
        guard let g = game, practice else { return }
        lessonLog.info("practice: out, the run from the top")
        startGame(song: g.song, part: g.part, difficulty: gameDifficulty, keepSpeed: true, goal: goalRun)
    }

    /// Every frame of a run: the engine hears the tick; the end stops the band and puts the run
    /// on the board; Stop (a new epoch) starts the song over.
    func runGame(_ clock: TransportClock, heard: TransportClock.Position, epoch: Int) {
        guard let game else { return }
        if epoch > gameEpoch {
            // Your Stop starts the song over; the stop at the finish line leaves the result up.
            if gameResult == nil { restartGame() }
            return
        }
        guard epoch == gameEpoch else { return }
        game.heard(tick: heard.tick, msPerTick: heard.msPerTick)
        // The bar ahead's notes the level leaves out, on the part's instrument (its tier is
        // decided two bars before it starts). Over a record nothing is added: the record and
        // your own keys.
        while !game.song.isRecording, fillThrough < min(game.heardBar + 1, game.song.bars - 1) {
            fillThrough += 1
            for n in game.fill(bar: fillThrough) {
                audio.send(.schedule(note: n.n, velocity: fillVelocity[n.t * 128 + n.n] ?? 0.6, tick: Double(n.t), lengthTicks: Double(n.len),
                                     fill: true))
            }
        }
        #if DEBUG
        runGameAutoplay(clock, heard: heard)
        runGameAutoTap(heard)
        runGameAutoKeys(heard)
        runPracticeHook(heard)
        #endif
        runReading(heard)
        if practice {
            // The end of the song: hold there; the scrubber goes back.
            if playing, heard.tick >= Double(game.endTick) { audio.send(.pause) }
            return
        }
        if game.finished, gameResult == nil {
            let r = game.result()
            gameResult = r
            audio.send(.stop)
            if gameSpeed < 0.999 || gameWasSlow {
                // Under full speed at any point (the knob, Flex, or the speed it started at):
                // the result shows, nothing is recorded. Every run at full speed or over counts,
                // Flex on or off (2026-12-15: one way to play a goal song, `GoalRun`).
                lessonLog.info("stage: \(r.grade, privacy: .public) \(r.score) at \(Int((self.gameSpeed * 100).rounded()))% speed\(self.gameFlexed ? ", flex" : "", privacy: .public) · low \(self.gameLowTempo) · \(r.perfect)/\(r.good)/\(r.early)/\(r.late)/\(r.missed) · not recorded")
                return
            }
            if !ProgressStore.readOnly {
                // Mastered for the first time (`ProgressStore.master`, inside the record): the
                // result card says so, with the XP.
                let was = progress.masteredExactly(song: r.song, part: r.part, difficulty: r.difficulty)
                let firstFullCombo = progress.paid(ProgressStore.fullComboID(song: r.song, part: r.part, difficulty: r.difficulty)) == nil
                lastRun = progress.record(run: r)
                let now = progress.masteredExactly(song: r.song, part: r.part, difficulty: r.difficulty)
                lastMastery = !was && now ? progress.paid(ProgressStore.masteryID(song: r.song, part: r.part, difficulty: r.difficulty)) : nil
                let fc = ProgressStore.fullComboID(song: r.song, part: r.part, difficulty: r.difficulty)
                lastFullCombo = r.fullCombo ? (firstFullCombo ? progress.paid(fc) ?? 0 : 0) : nil
            }
            // The plan's song goals score themselves off the same run.
            onGameRun?(r)
            // Perfect / good / early / late / missed, the wrong keys, the lean: the result card
            // shows the grade and the accuracy, this line keeps the rest (`log show` keeps notice).
            lessonLog.notice("stage: \(r.grade, privacy: .public) \(r.score) · \(r.perfect)/\(r.good)/\(r.early)/\(r.late)/\(r.missed) · wrong \(r.wrong) · lean \(Int(r.leanMs.rounded())) ms · combo \(r.maxCombo)")
        }
    }

    /// What the game screen draws, this frame.
    func gameState() -> GameState {
        guard let game else { return GameState() }
        let s = audio.snapshot()
        let clock = TransportClock(s)
        let heard = clock.valid ? clock.position(atHost: mach_absolute_time()) : nil
        // Calling (Player+Call): the step waiting to be played sits at the hit line.
        let callTick = call.map { Double($0.current?.tick ?? $0.steps.last?.tick ?? 0) }
        let tick = callTick ?? (s.epoch == gameEpoch ? (heard?.tick ?? 0) : 0)
        // The band's own pace while it rolls (a knob turn lands on a downbeat); the knob's while it holds.
        let rolling = s.epoch == gameEpoch && (heard?.msPerTick.isFinite ?? false)
        // Held over a record: the pace of the beat it holds in (its tempo wanders; the file's
        // `tempo` is only the median).
        let heldTempo = game.song.isRecording && s.epoch == gameEpoch && (heard?.tempo ?? 0) > 0
            ? heard!.tempo : Double(game.song.meta.tempo) * gameSpeed
        let msPerTick = rolling ? heard!.msPerTick : 60000 / (heldTempo * Double(game.ticksPerBeat))
        _ = practiceTick  // a scrub while held redraws the highway
        let lookahead = GameState.lookaheadSeconds * 1000 / msPerTick
        let cue = call.map { callCue($0) } ?? game.cue(at: tick, msPerTick: msPerTick)
        // During a practice count-in the bar is the one the clicks land on, not the one before.
        let bar = practice && countIn != nil ? Int(practiceCountBase / Double(game.ticksPerBar))
            : max(0, Int((tick / Double(game.ticksPerBar)).rounded(.down)))
        let song = game.song
        // A Reading lesson: the staff instead of the highway, its own now and next keys.
        let reading = readingState(tick: tick, msPerTick: msPerTick, bar: bar)
        let visible = game.onHighway(from: tick - Double(game.ticksPerBeat), to: tick + lookahead).map {
            GameState.HighwayNote(id: $0.index, note: $0.note.n, tick: Double($0.note.t), length: Double($0.note.len),
                                  status: $0.status, finger: game.finger($0.index))
        }
        let keyboard = song.keyboard(game.part)
        let played = lastKey.map { k in
            GameState.PlayedKey(note: k.note, age: CACurrentMediaTime() - k.at, seq: k.seq,
                                shift: PlayedKeyBox.shift(k.note, song: visible.map(\.note) + Array(cue.now) + Array(cue.next), keys: keyboard))
        }
        return GameState(
            title: song.meta.title, style: song.meta.style, part: game.part, partTitle: song.part(game.part).title,
            difficulty: game.difficulty, level: game.tier(ofLevel: game.level), tiers: game.tier(ofLevel: game.tiers),
            levelName: game.name(ofLevel: game.level), section: song.section(atBar: min(bar, song.bars - 1)),
            chord: song.chord(atBar: min(bar, song.bars - 1)),
            nextChord: bar + 1 < song.bars ? song.chord(atBar: bar + 1) : "",
            bar: min(bar, song.bars - 1), bars: song.bars, beat: beat,
            score: game.score, combo: game.combo, maxCombo: game.maxCombo, multiplier: game.multiplier,
            accuracy: game.accuracy, progress: min(1, max(0, tick / Double(song.bars * game.ticksPerBar))),
            countIn: countIn, playing: playing, pop: game.pop, practice: practice, call: callState(), muffle: muffleFills,
            recording: song.isRecording, speed: gameSpeed,
            tempo: tempo, pendingTempo: pendingTempo, songTempo: song.meta.tempo, flex: flex, flexed: gameFlexed, wasSlow: gameWasSlow, goal: goalRun, lowTempo: gameLowTempo,
            heardTick: tick, lookaheadTicks: lookahead, ticksPerBeat: game.ticksPerBeat, ticksPerBar: game.ticksPerBar,
            notes: visible, keys: song.keyboard(game.part), nowNotes: reading != nil ? [] : cue.now, nextNotes: reading != nil ? [] : cue.next,
            // A Reading lesson lights only the keys you press: the staff is the thing to read
            // (Bart, 2026-11-07: lit keys are a cheat that defeats the lesson).
            pressedNotes: pressed, wrongNotes: wrongNotes, stray: stray(at: tick, bars: game.ticksPerBar), fingers: reading != nil ? [:] : cue.fingers, nowFingers: cue.nowFingers, nextFinger: cue.nextFingers.min(),
            rightHand: game.rightHand(at: tick, msPerTick: msPerTick) ?? (game.part == .melody), played: reading == nil ? played : nil, result: gameResult, lastRun: lastRun, mastery: lastMastery, fullCombo: lastFullCombo,
            mastered: progress.mastered(song: song.name, part: game.part.rawValue, difficulty: game.difficulty.rawValue),
            board: progress.scores(song: song.name), sections: song.meta.sections, reading: reading,
            staff: nil, chart: songChart(game, tick: tick, bar: min(bar, song.bars - 1)))
    }

    /// The wrong key played three times or more in the last eight bars, by name ("B").
    func stray(at tick: Double, bars ticksPerBar: Int) -> String? {
        let recent = strayLog.filter { $0.tick <= tick && tick - $0.tick < Double(8 * ticksPerBar) }
        let counts = Dictionary(grouping: recent, by: \.pc).mapValues(\.count)
        guard let top = counts.max(by: { $0.value < $1.value }), top.value >= 3 else { return nil }
        return ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][top.key]
    }
}
