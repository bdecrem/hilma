import SwiftUI

@main
struct WrongNoteApp: App {
    @State private var app: AppModel

    init() {
        #if DEBUG
        DebugHooks.renderIfRequested()
        DebugHooks.replayIfRequested()
        DebugHooks.lessonCheckIfRequested()
        DebugHooks.chartDumpIfRequested()
        DebugHooks.chartsDumpIfRequested()
        #endif
        let progress = ProgressStore()
        let account = AccountStore(progress: progress)
        let mods = ModStore()
        let chat = ChatStore()
        progress.onChange = { [weak account] in account?.progressChanged() }
        account.onReady = { [weak mods] in await mods?.refresh() }
        _app = State(initialValue: AppModel(player: Self.makePlayer(progress: progress), progress: progress, account: account, mods: mods, chat: chat))
        #if DEBUG
        DebugHooks.cardShotsIfRequested(_app.wrappedValue)
        DebugHooks.offscreenShotIfRequested(_app.wrappedValue)
        if !UserDefaults.standard.bool(forKey: "Offline") {
            account.start()
        }
        #else
        account.start()
        #endif
    }

    /// The band is already playing when the app opens (principle 1), at step 1's tempo, under
    /// the menu and every screen. Launch arguments: `-Tempo <bpm>`, `-Paused 1` (band stopped),
    /// `-Silent 1` (speakers off, everything else runs); DEBUG: `-Route lesson|lessons|settings`,
    /// `-Step <n>` (start the lesson at step n, 1-based), `-Offline 1` (no account calls),
    /// `-Backend <url>`, `-ProgressFile <path>`, `-Autoplay <mode>` and the hooks in DebugHooks.
    private static func makePlayer(progress: ProgressStore) -> Player? {
        #if DEBUG
        if UserDefaults.standard.string(forKey: "PreviewFrame") != nil { return nil }
        #endif
        let d = UserDefaults.standard
        let lesson = Lesson.bundled("lesson-W1")
        let tempo = d.double(forKey: "Tempo") > 0 ? d.double(forKey: "Tempo") : Double(lesson.steps[0].tempo!)
        let audio = AudioEngine(band: .bundled(lesson.band), tempo: tempo)
        let player = Player(audio: audio, lesson: lesson, progress: progress)
        audio.start(silent: d.bool(forKey: "Silent"))
        // The band on the menu is a setting (Settings → Sound); a lesson always has it. With the
        // launch's count-in it waits and comes in on the downbeat the count lands on.
        if !d.bool(forKey: "Paused") && RootView.menuMusicOn && !CountInLaunch.pending { audio.send(.play) }
        #if DEBUG
        // `-Step`, `-Lesson` and `-StepComplete` are applied in AppModel.init, after `-Module`.
        DebugHooks.recordIfRequested(audio)
        DebugHooks.pressIfRequested(player)
        DebugHooks.keysIfRequested(player)
        DebugHooks.chordsIfRequested(player)
        DebugHooks.calibrateIfRequested(player)
        DebugHooks.autoplayIfRequested(player)
        DebugHooks.knobIfRequested(player)
        DebugHooks.launchSoundCheckIfRequested(audio)
        #endif
        return player
    }

    @AppStorage(Skin.key) private var mode = Skin.fallback.rawValue

    /// The mode picked in Settings (Dark or Light), made the one the palette reads before the
    /// views are built.
    private func applied(_ name: String) -> Skin {
        let s = Skin(rawValue: name) ?? Skin.fallback
        if Skin.current != s { Skin.current = s }
        return s
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if let player = app.player {
                    CountInHost(bpm: Double(player.tempo), bandTitle: player.audio.band.name,
                                sound: CountInLaunch.pending ? LaunchSound.make(on: player.audio) : nil, onFinished: {
                        if !UserDefaults.standard.bool(forKey: "Paused") && RootView.menuMusicOn && !player.playing {
                            player.audio.send(.play)
                        }
                    }) {
                        RootView(app: app, player: player)
                    }
                } else {
                    LessonScreen(state: .launchFrame)
                }
            }
            .overlay(Grain())
            // Dark or Light redraws everything at once: the colours are read when a view is built.
            .id(applied(mode))
            .preferredColorScheme(applied(mode).colorScheme)
            #if targetEnvironment(macCatalyst)
            .background(MacWindow())
            #endif
        }
        .commands {
            CommandGroup(replacing: .importExport) {
                Button("Export Loop…") { app.exporting = true }
                    .keyboardShortcut("e")
                    .disabled(app.route != .result)
            }
            #if DEBUG
            if let player = app.player {
                CommandMenu("Debug") {
                    Picker("Autoplay", selection: Binding(get: { player.autoplayMode },
                                                          set: { player.autoplayMode = $0 })) {
                        Text("Off").tag(Autoplay.Mode?.none)
                        ForEach(Autoplay.Mode.allCases) { Text($0.title).tag(Optional($0)) }
                    }
                    Menu("Jump to Step") {
                        ForEach(Array(player.content.steps.enumerated()), id: \.offset) { i, step in
                            Button("\(i + 1) \(step.title)") {
                                player.restartLesson(at: i)
                                app.route = .lesson
                            }
                        }
                    }
                }
            }
            #endif
        }
    }
}

/// The screen for the route. The computer keyboard plays on every screen (the band is always
/// there to play along with); only the lesson scores it. Settings' level trims reach the band.
struct RootView: View {
    let app: AppModel
    let player: Player
    @AppStorage("bandLevel") private var bandLevel = 1.0
    @AppStorage("pianoLevel") private var pianoLevel = 1.0
    @AppStorage("menuMusic") private var menuMusic = true

    static var menuMusicOn: Bool {
        let d = UserDefaults.standard
        return d.object(forKey: "menuMusic") == nil || d.bool(forKey: "menuMusic")
    }

    var body: some View {
        Group {
            switch app.route {
            case .lessons:
                LessonsScreen(app: app)
            case .map:
                MapScreen(app: app)
            case .stage:
                StageScreen(app: app)
            case .covers:
                #if DEBUG
                CoverSheet(app: app)
                #else
                StageScreen(app: app)
                #endif
            case .game:
                LiveGameScreen(app: app, player: player)
            case .module:
                ModuleScreen(app: app, code: app.currentModule)
            case .earModule:
                EarModuleScreen(app: app)
            case .readingModule:
                ReadingModuleScreen(app: app)
            case .earGame:
                if let run = app.ear, let round = app.earRound {
                    EarGameScreen(app: app, kind: app.earKind, run: run, round: round)
                } else {
                    LessonsScreen(app: app)
                }
            case .quiz:
                if let quiz = app.quiz {
                    QuizScreen(app: app, session: quiz)
                } else {
                    LessonsScreen(app: app)
                }
            case .lesson:
                LiveLessonScreen(app: app, player: player)
            case .result:
                if let finish = player.finish {
                    ResultScreen(app: app, finish: finish)
                } else {
                    LessonsScreen(app: app)
                }
            case .settings:
                SettingsScreen(app: app)
            case .calibrate:
                CalibrationScreen(app: app, player: player)
            }
        }
        // The tokens and the type are read when a view is made (`Palette`, `Vibe.current`), so
        // a vibe change makes the screen again; inside an animation the two cross-fade.
        .id(app.vibe)
        .transition(.opacity)
        // Ask the teacher: the button on every screen (lit while an answer is on its way or
        // waits unread) and its sheet, over whatever is up.
        .environment(\.ask, Ask(lit: app.chat.working || app.chat.unread, open: app.openAsk))
        .sheet(isPresented: Binding(get: { app.askOpen }, set: { app.askOpen = $0 })) {
            AskSheet(app: app)
                .presentationBackground(Palette.ground)
        }
        .background(KeyCatcher(
            onNote: { player.key($0, down: $1) },
            onOctave: player.shiftOctave,
            // While the count runs, Space is a hit, not the band's play button.
            onSpace: { if let hit = CountInLaunch.onHit { hit(mach_absolute_time()) } else { player.togglePlay() } },
            onTempo: player.nudgeTempo,
            // Return: from the top (a song or a lesson), the same as ⏮.
            onRestart: { if app.route == .game || app.route == .lesson { player.restart() } },
            onEscape: {
                // One move per press: leaving a goal's lesson or song opens its level on the map,
                // which a second `if` would close again.
                switch app.route {
                case .lesson: app.leaveLesson(else: .lessons)
                case .game: app.leaveGame()
                case .map: app.openVenue = nil
                default: break
                }
            }
        ))
        // Agent mode, over the set list or a paused run (one presenter for both).
        .sheet(item: Binding(get: { app.agentTarget }, set: { app.agentTarget = $0 })) { target in
            AgentSheet(app: app, target: target)
        }
        .onChange(of: player.finish) { _, f in if f != nil && app.route == .lesson { app.lessonFinished() } }
        .onChange(of: app.route, initial: true) { syncMenuMusic() }
        .onChange(of: menuMusic) { syncMenuMusic(toggled: true) }
        .onChange(of: bandLevel, initial: true) { sendTrim() }
        .onChange(of: pianoLevel) { sendTrim() }
    }

    /// With the menu music off the band plays only in a lesson: it starts when one opens and
    /// stops on the way back to the menu. Turning it on starts it on the menu; with it on, a band
    /// you paused stays paused.
    private func syncMenuMusic(toggled: Bool = false) {
        switch app.route {
        case .lessons, .map, .module, .earModule, .readingModule, .settings, .stage, .covers:
            if !menuMusic && player.playing { player.togglePlay() }
            if menuMusic && toggled && !player.playing { player.togglePlay() }
        case .lesson:
            if !menuMusic && !player.playing { player.togglePlay() }
        case .result, .calibrate, .quiz, .earGame, .game:
            break  // their own: Play it back, the clicks, a quiet quiz, the song
        }
    }

    private func sendTrim() {
        player.audio.send(.trim(band: Float(bandLevel), monitor: Float(pianoLevel)))
    }
}

/// The lesson screen driven by the Player, with every input wired to it.
struct LiveLessonScreen: View {
    let app: AppModel
    let player: Player

    var body: some View {
        // Redrawn when what it shows changes (the player is observed). Only the chart follows the
        // transport every frame, through `liveChart` (Bart, 2026-12-12: skips and freezes; the
        // whole screen rebuilt every frame took most of the main thread).
        LessonScreen(state: player.lessonState())
            .environment(\.liveChart, LiveChart(playing: player.playing, chart: player.lessonChart))
            .environment(\.lessonControls, LessonControls(
                togglePlay: player.togglePlay,
                restart: player.restart,
                scrub: { player.seekLesson(bar: $0) },
                nudgeTempo: player.nudgeTempo,
                toggleFlex: player.toggleFlex,
                toggleMute: { i in player.toggleMute(player.channels[i]) },
                press: { player.press($0) },
                release: player.release,
                tapDown: player.tapDown,
                tapUp: player.tapUp,
                continueCard: player.continueCard,
                beginStep: player.beginStep,
                nextStep: player.nextStep,
                back: { app.leaveLesson() },
                backTitle: player.content.isStageJam ? "Back to the stage" : app.fromLevel == nil ? "Back to the module" : "Back to the map",
                showMe: player.toggleDemo,
                playSong: { app.startModuleSong(app.currentModule, index: player.lessonState().moduleSongIndex) },
                sendTake: app.sendTake,
                highway: { player.versionHighway(keys: $0) }
            ))
            // The improv teacher's review, over the improv it came from.
            .sheet(isPresented: Binding(get: { app.improvReview != nil }, set: { if !$0 { app.closeReview() } })) {
                if let review = app.improvReview {
                    ImprovSheet(app: app, state: review)
                        .presentationBackground(Palette.ground)
                }
            }
    }
}

/// The game screen driven by the Player, every key wired to it. Redrawn every frame while the
/// song rolls: `gameState()` reads the transport clock, not an observed property, so without the
/// timeline the highway only moved when something observed changed (once a beat).
struct LiveGameScreen: View {
    let app: AppModel
    let player: Player

    var body: some View {
        TimelineView(.animation(paused: !player.playing)) { _ in
            GameScreen(state: player.gameState())
        }
            .environment(\.lessonControls, LessonControls(
                togglePlay: player.togglePlay,
                press: { player.press($0) },
                release: player.release,
                tapDown: player.tapDown,
                tapUp: player.tapUp
            ))
            .environment(\.gameControls, GameControls(
                togglePlay: player.togglePlay,
                restart: player.restartGame,
                leave: app.leaveGame,
                leaveTitle: player.reading != nil ? "Reading" : app.fromModuleSong ? "Module" : app.fromLevel == nil ? "Set list" : "Map",
                practice: player.practiceFromHere,
                scrub: { player.scrub(bar: $0) },
                back: { player.practiceBack() },
                tempo: player.nudgeGameTempo,
                flex: player.toggleFlex,
                fullSpeed: player.playFullSpeed,
                agent: { app.openAgent(fromGame: player) },
                call: player.toggleCall,
                muffle: { player.muffleFills.toggle() }
            ))
    }
}

#if targetEnvironment(macCatalyst)
/// Mac window chrome: the brief's 1100×720 minimum, no title text and no toolbar,
/// so the transport bar is the top of the window.
struct MacWindow: UIViewRepresentable {
    func makeUIView(context: Context) -> UIView { Probe() }
    func updateUIView(_ uiView: UIView, context: Context) {}

    final class Probe: UIView {
        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard let scene = window?.windowScene else { return }
            scene.sizeRestrictions?.minimumSize = CGSize(width: 1100, height: 720)
            scene.titlebar?.titleVisibility = .hidden
            scene.titlebar?.toolbar = nil
        }
    }
}
#endif
