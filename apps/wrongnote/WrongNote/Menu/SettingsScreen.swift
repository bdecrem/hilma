import AVFoundation
import SwiftUI

/// Settings: the account (sign up / log in), sound levels, inputs, the theme, progress, about.
struct SettingsScreen: View {
    let app: AppModel
    @AppStorage(GhostKeys.key) private var ghostKeys = GhostKeys.always.rawValue
    @AppStorage(Skin.key) private var mode = Skin.fallback.rawValue
    @AppStorage("bandLevel") private var bandLevel = 1.0
    @AppStorage("pianoLevel") private var pianoLevel = 1.0
    @AppStorage("menuMusic") private var menuMusic = true
    @AppStorage("instrument") private var instrument = "piano"
    @AppStorage(LaunchSound.key) private var launchSound = LaunchSound.defaultSet
    @State private var launchPreview: LaunchSound?
    @AppStorage("countIn") private var countIn = true
    @AppStorage("preferMinor") private var preferMinor = false
    @AppStorage("tapMode") private var tapMode = KeyboardStrip.tapModeDefault
    @AppStorage("showComputerKeys") private var showComputerKeys = false
    @AppStorage(MIDIInput.whiteKeyMinorKey) private var whiteKeysAMinor = false
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var confirmReset = false
    /// The credits modal. `-Credits YES` opens it at launch in DEBUG builds.
    @State private var credits = UserDefaults.standard.bool(forKey: "Credits")

    var body: some View {
        let compact = sizeClass == .compact
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 16) {
                TransportButton(symbol: "chevron.left", lit: false, size: compact ? 34 : 36, label: "Lessons") {
                    app.route = .lessons
                }
                Text("Settings")
                    .screenTitle(compact ? 34 : 44)
                    .textCase(.uppercase)
                    .foregroundStyle(Palette.text)
                StaffLines()
                    .frame(maxWidth: .infinity)
                AskButton(size: compact ? 34 : 36)
            }
            .padding(.top, compact ? 8 : 24)
            .padding(.bottom, 20)

            ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    AccountSection(account: app.account)

                    DailyTextSection(account: app.account)

                    SettingsSection(title: "Sound") {
                        // Trying an instrument (Bart, 2026-12-11: "let me listen to the 4 instruments in
                        // the Settings"): picking one plays a bar on it, Hear it plays the bar again,
                        // and the keyboard plays the picked one right here (it always did; the line
                        // says so now). No switch to turn on: nothing to forget.
                        let instrumentLabel = VStack(alignment: .leading, spacing: 2) {
                            Text("Your instrument").bodyText(15).foregroundStyle(Palette.text)
                            Text("Pick one and play your keyboard to try it · the electronic tracks keep their synths")
                                .dataLabel(10).foregroundStyle(Palette.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        let instrumentPicker = Picker("Your instrument", selection: $instrument) {
                            Text("Piano").tag("piano")
                            Text("Organ").tag("organ")
                            Text("Rhodes").tag("rhodes")
                            Text("Honky-tonk").tag("honky")
                        }
                        .pickerStyle(.segmented)
                        let hear = QuietButton(title: "Hear it") { app.player?.previewInstrument() }
                        Group {
                            if compact {
                                // Four names do not fit beside the label on a phone: the picker
                                // gets the row under it.
                                VStack(alignment: .leading, spacing: 10) {
                                    HStack(alignment: .center) { instrumentLabel; Spacer(); hear }
                                    instrumentPicker
                                }
                            } else {
                                HStack(alignment: .center) {
                                    instrumentLabel
                                    Spacer()
                                    hear
                                    instrumentPicker.frame(width: 360)
                                }
                            }
                        }
                        .id("sound")
                        .onChange(of: instrument) {
                            app.player?.applyInstrument()
                            app.player?.previewInstrument()
                        }
                        Hairline()
                        HStack(alignment: .center) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Launch sound").bodyText(15).foregroundStyle(Palette.text)
                                Text("The count-in when Takt opens, a cue a letter").dataLabel(10).foregroundStyle(Palette.muted)
                            }
                            Spacer()
                            if launchSound != "off" {
                                QuietButton(title: "Hear it") {
                                    guard let audio = app.player?.audio, let s = LaunchSound.make(on: audio, set: launchSound) else { return }
                                    launchPreview = s
                                    s.schedule(startHostTime: mach_absolute_time() + AVAudioTime.hostTime(forSeconds: 0.08),
                                               interval: 60 / Double(app.player?.tempo ?? 120))
                                }
                            }
                            Picker("Launch sound", selection: $launchSound) {
                                Text("Blues").tag("blues")
                                Text("Acid").tag("acid")
                                Text("Deep").tag("deep")
                                Text("Off").tag("off")
                            }
                            .pickerStyle(.segmented)
                            .frame(width: 260)
                        }
                        Hairline()
                        LevelRow(title: "Band", value: $bandLevel)
                        Hairline()
                        LevelRow(title: "Your keys", value: $pianoLevel)
                        Hairline()
                        Toggle(isOn: $menuMusic) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Band on the menu").bodyText(15).foregroundStyle(Palette.text)
                                Text("Off: the band plays only in a lesson").dataLabel(10).foregroundStyle(Palette.muted)
                            }
                        }
                        .tint(Palette.signal)
                        Hairline()
                        Toggle(isOn: $countIn) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Count-in").bodyText(15).foregroundStyle(Palette.text)
                                Text("Four clicks before the band starts a lesson").dataLabel(10).foregroundStyle(Palette.muted)
                            }
                        }
                        .tint(Palette.signal)
                    }

                    SettingsSection(title: "Input") {
                        let sources = app.player?.midiSources ?? []
                        Color.clear.frame(height: 1).id("input")
                        if sources.isEmpty {
                            row("MIDI", "No keyboard connected")
                        } else {
                            ForEach(sources, id: \.self) { name in
                                KeyboardRow(device: name)
                            }
                        }
                        Hairline()
                        Toggle(isOn: $whiteKeysAMinor) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("White keys play A minor").bodyText(15).foregroundStyle(Palette.text)
                                Text("Your MIDI keyboard's C–C plays A–A: each white key sounds the white key two below it, so a board that starts on C covers two octaves of A minor")
                                    .dataLabel(10).foregroundStyle(Palette.muted)
                            }
                        }
                        .tint(Palette.signal)
                        #if targetEnvironment(macCatalyst)
                        Hairline()
                        Toggle(isOn: $showComputerKeys) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Show computer keys").bodyText(15).foregroundStyle(Palette.text)
                                Text("A–J play note names, the octave follows the song · Z X octave. On: each key on screen shows its letter")
                                    .dataLabel(10).foregroundStyle(Palette.muted)
                            }
                        }
                        .tint(Palette.signal)
                        #else
                        Hairline()
                        Toggle(isOn: $tapMode) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Tap mode (no keyboard connected)").bodyText(15).foregroundStyle(Palette.text)
                                Text("A tap on the keys plays the notes due, chords and all. Off: each key plays its note")
                                    .dataLabel(10).foregroundStyle(Palette.muted)
                            }
                        }
                        .tint(Palette.signal)
                        #endif
                        Hairline()
                        HStack(alignment: .center) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Timing").bodyText(15).foregroundStyle(Palette.text)
                                Text("Each keyboard keeps its own latency correction. Calibrate, then tap with the one you want to measure")
                                    .dataLabel(10).foregroundStyle(Palette.muted)
                            }
                            Spacer(minLength: 12)
                            QuietButton(title: "Calibrate") { app.calibrate(then: .settings) }
                        }
                    }

                    SettingsSection(title: "Taste") {
                        Toggle(isOn: $preferMinor) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Prefer minor keys").bodyText(15).foregroundStyle(Palette.text)
                                Text("Scales in A minor instead of C major").dataLabel(10).foregroundStyle(Palette.muted)
                            }
                        }
                        .tint(Palette.signal)
                        .onChange(of: preferMinor) { app.tasteChanged() }
                        // The map's world follows the vibe: the switch beside the gear on the
                        // three tabs (`VibeToggle`).
                    }

                    SettingsSection(title: "Display") {
                        HStack(alignment: .center) {
                            Text("Mode").bodyText(15).foregroundStyle(Palette.text)
                            Spacer()
                            Picker("Mode", selection: $mode) {
                                ForEach(Skin.allCases) { Text($0.title).tag($0.rawValue) }
                            }
                            .pickerStyle(.segmented)
                            .frame(width: 200)
                        }
                        .id("display")
                        Hairline()
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Ghost keys").bodyText(15).foregroundStyle(Palette.text)
                            Text("The keys that come next light up before they are due").dataLabel(10).foregroundStyle(Palette.muted)
                        }
                        Picker("Ghost keys", selection: $ghostKeys) {
                            ForEach(GhostKeys.allCases) { Text($0.title).tag($0.rawValue) }
                        }
                        .pickerStyle(.segmented)
                        .frame(maxWidth: 360)
                    }

                    SettingsSection(title: "Progress") {
                        HStack {
                            Text("Start every lesson fresh").bodyText(15).foregroundStyle(Palette.text)
                            Spacer()
                            QuietButton(title: "Reset") { confirmReset = true }
                        }
                    }

                    SettingsSection(title: "About") {
                        row("Version", Self.version)
                        Hairline()
                        Text("Piano, tenor sax and hat foot: Versilian Community Sample Library (CC0). Bass: Finger Bass YR, FreePats (CC0). Drums: MuldjordKit by Lars Muldjord, CC BY 4.0.")
                            .bodyText(13)
                            .foregroundStyle(Palette.muted)
                            .fixedSize(horizontal: false, vertical: true)
                        Hairline()
                        Button { credits = true } label: {
                            HStack {
                                Text("Credits").bodyText(15).foregroundStyle(Palette.text)
                                Spacer()
                                Text("Map photos").dataLabel(11).foregroundStyle(Palette.muted)
                                Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)).foregroundStyle(Palette.muted)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Credits, map photos")
                        .id("credits")
                    }
                }
                .padding(.bottom, 24)
            }
            .scrollBounceBehavior(.basedOnSize)
            #if DEBUG
            // `-SettingsSection display`: open scrolled to a section (screenshots).
            .onAppear {
                if let id = UserDefaults.standard.string(forKey: "SettingsSection") {
                    proxy.scrollTo(id, anchor: .top)
                    // Again once the MIDI sources are listed (they arrive after the first layout).
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { proxy.scrollTo(id, anchor: .top) }
                }
            }
            #endif
            }
        }
        .padding(.horizontal, compact ? 16 : 40)
        .frame(maxWidth: compact ? .infinity : 820, alignment: .leading)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.ground.ignoresSafeArea())
        .sheet(isPresented: $credits) {
            CreditsPanel { credits = false }
                .presentationBackground(Palette.ground)
        }
        .confirmationDialog("Reset progress? Every lesson starts over.", isPresented: $confirmReset, titleVisibility: .visible) {
            Button("Reset progress", role: .destructive) {
                app.progress.reset()
                app.player?.restartLesson()
            }
        }
    }

    private func row(_ title: String, _ value: String) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title).bodyText(15).foregroundStyle(Palette.text)
            Spacer(minLength: 12)
            Text(value).dataLabel(11).foregroundStyle(Palette.muted).multilineTextAlignment(.trailing)
        }
    }

    static var version: String {
        let info = Bundle.main.infoDictionary
        return "\(info?["CFBundleShortVersionString"] as? String ?? "?") (\(info?["CFBundleVersion"] as? String ?? "?"))"
    }
}

/// A titled panel of rows.
struct SettingsSection<Content: View>: View {
    let title: String
    @ViewBuilder var content: Content

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Radius.card)
        VStack(alignment: .leading, spacing: 12) {
            Text(title)
                .dataLabel(12, weight: .semibold)
                .foregroundStyle(Palette.muted)
            content
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(shape.fill(Palette.panel))
        .overlay(shape.strokeBorder(Palette.line, lineWidth: 1))
    }
}

/// A level trim, 0...150%.
struct LevelRow: View {
    let title: String
    @Binding var value: Double

    var body: some View {
        HStack(spacing: 14) {
            Text(title).bodyText(15).foregroundStyle(Palette.text).frame(minWidth: 110, alignment: .leading)
            Slider(value: $value, in: 0...1.5).tint(Palette.signal)
            // Room for "150%" at any text size.
            Text("150%").dataLabel(11).hidden()
                .overlay(alignment: .trailing) {
                    Text("\(Int((value * 100).rounded()))%").dataLabel(11).foregroundStyle(Palette.muted)
                }
                .fixedSize()
        }
    }
}

/// Sign up / log in / signed in. A guest account exists from first launch; signing up keeps it.
struct AccountSection: View {
    let account: AccountStore
    @State private var mode: Mode = .signUp
    @State private var email = ""
    @State private var password = ""

    enum Mode { case signUp, logIn }

    var body: some View {
        SettingsSection(title: "Account") {
            if let signedIn = account.email {
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(signedIn).bodyText(15, weight: .semibold).foregroundStyle(Palette.text)
                        Text(account.lastSync.map { "Progress synced \($0.formatted(date: .omitted, time: .shortened))" } ?? "Signed in")
                            .dataLabel(11).foregroundStyle(Palette.muted)
                    }
                    Spacer()
                    QuietButton(title: "Log out") { Task { await account.logOut() } }
                }
            } else {
                Text(mode == .signUp ? "Keep your progress on every device. Your lessons so far come with you."
                                     : "Log in to pick up where you left off.")
                    .bodyText(14)
                    .foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                Field(placeholder: "Email", text: $email, secure: false)
                Field(placeholder: "Password (8 or more)", text: $password, secure: true)
                if let error = account.error {
                    Text(error).bodyText(13).foregroundStyle(Palette.signal)
                }
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 10) { accountButtons; Spacer(minLength: 0) }
                    VStack(alignment: .leading, spacing: 12) { accountButtons }
                }
            }
        }
    }

    @ViewBuilder private var accountButtons: some View {
                    PrimaryButton(title: account.busy ? "…" : (mode == .signUp ? "Sign up" : "Log in")) {
                        let e = email, p = password
                        Task {
                            if mode == .signUp { await account.signUp(email: e, password: p) } else { await account.logIn(email: e, password: p) }
                            if account.email != nil { password = "" }
                        }
                    }
                    .disabled(account.busy || email.isEmpty || password.isEmpty)
                    Button(mode == .signUp ? "I have an account" : "New here? Sign up") {
                        mode = mode == .signUp ? .logIn : .signUp
                    }
                    .buttonStyle(.plain)
                    .dataLabel(11)
                    .foregroundStyle(Palette.cue)
                    .fixedSize()
    }
}

/// A flat text field in the panel style.
struct Field: View {
    let placeholder: String
    @Binding var text: String
    let secure: Bool
    /// The keyboard for a plain field: email by default, or a phone number or a code.
    var content: UITextContentType = .emailAddress
    var keyboard: UIKeyboardType = .emailAddress

    var body: some View {
        Group {
            if secure {
                SecureField(placeholder, text: $text)
                    .textContentType(.password)
            } else {
                TextField(placeholder, text: $text)
                    .textContentType(content)
                    .keyboardType(keyboard)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
        }
        .bodyText(15)
        .foregroundStyle(Palette.text)
        .padding(.horizontal, 12)
        .frame(height: 42)
        .background(RoundedRectangle(cornerRadius: Radius.control).fill(Palette.ground))
        .overlay(RoundedRectangle(cornerRadius: Radius.control).strokeBorder(Palette.line, lineWidth: 1))
    }
}

/// The daily text: your number (verified by a code Takt texts you), on/off, and the hour it
/// comes at. Skipped on days you've already practiced.
struct DailyTextSection: View {
    let account: AccountStore
    @State private var phone = ""
    @State private var code = ""

    var body: some View {
        SettingsSection(title: "Daily text") {
            if let d = account.daily, let number = d.phone, d.verified {
                Toggle(isOn: Binding(get: { d.enabled }, set: { on in Task { await account.setDaily(enabled: on) } })) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Text me today's challenge").bodyText(15).foregroundStyle(Palette.text)
                        Text("Not on days you've practiced").dataLabel(10).foregroundStyle(Palette.muted)
                    }
                }
                .tint(Palette.signal)
                Hairline()
                HStack {
                    Text("At").bodyText(15).foregroundStyle(Palette.text)
                    Spacer()
                    Picker("At", selection: Binding(get: { d.hour }, set: { h in Task { await account.setDaily(hour: h) } })) {
                        ForEach(6..<23, id: \.self) { h in Text(Self.hourName(h)).tag(h) }
                    }
                    .pickerStyle(.menu)
                    .tint(Palette.text)
                }
                Hairline()
                HStack {
                    Text(number).dataLabel(12).foregroundStyle(Palette.text)
                    Spacer()
                    QuietButton(title: "Remove") { Task { await account.removePhone() } }
                }
            } else if let d = account.daily, let number = d.phone {
                Text("We texted a code to \(number).").bodyText(14).foregroundStyle(Palette.muted)
                Field(placeholder: "4-digit code", text: $code, secure: false, content: .oneTimeCode, keyboard: .numberPad)
                HStack(spacing: 10) {
                    PrimaryButton(title: account.busy ? "…" : "Verify") {
                        let c = code
                        Task { await account.verify(code: c); if account.daily?.verified == true { code = "" } }
                    }
                    .disabled(account.busy || code.count < 4)
                    QuietButton(title: "Other number") { Task { await account.removePhone() } }
                }
            } else {
                Text("Once a day, at your hour: your streak and the day's challenge, by iMessage.")
                    .bodyText(14)
                    .foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                Field(placeholder: "Your phone number", text: $phone, secure: false, content: .telephoneNumber, keyboard: .phonePad)
                PrimaryButton(title: account.busy ? "…" : "Text me a code") {
                    let p = phone
                    Task { await account.sendCode(phone: p) }
                }
                .disabled(account.busy || phone.filter(\.isNumber).count < 10)
            }
            if let e = account.dailyError {
                Text(e).bodyText(13).foregroundStyle(Palette.signal)
            }
        }
        // After the account is known (a first launch makes the guest first).
        .task(id: account.state) {
            guard account.state != .unknown else { return }
            await account.loadDaily()
            #if DEBUG
            // `-DailyPhone <number>` asks for a code, `-DailyCode <code>` verifies it (with a
            // dev server in TAKT_IMESSAGE_DRY mode: the code is in its log, nothing is texted).
            let d = UserDefaults.standard
            if let p = d.string(forKey: "DailyPhone"), account.daily?.phone == nil { await account.sendCode(phone: p) }
            if let c = d.string(forKey: "DailyCode"), account.daily?.verified == false { await account.verify(code: c) }
            #endif
        }
    }

    static func hourName(_ h: Int) -> String {
        h == 12 ? "Noon" : h < 12 ? "\(h) am" : "\(h - 12) pm"
    }
}

/// Settings → About → Credits, a modal: every map photo with its license and source (CC BY and
/// CC BY-SA require it; public-domain credits are kept as courtesy). Read from the maps' JSON,
/// every world.
struct CreditsPanel: View {
    let done: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .firstTextBaseline) {
                    Text("Credits")
                        .font(.display(32))
                        .textCase(.uppercase)
                        .foregroundStyle(Palette.text)
                    Spacer()
                    Button("Done", action: done)
                        .dataLabel(13, weight: .semibold)
                        .foregroundStyle(Palette.signal)
                        .buttonStyle(.plain)
                }
                Text("Map photos").bodyText(15, weight: .semibold).foregroundStyle(Palette.text)
                ForEach(MapWorld.all, id: \.self) { id in
                    let world = MapWorld.bundled(id)
                    ForEach(world.episodes.flatMap(\.venues).filter { $0.photo != nil }) { v in
                        let photo = v.photo!
                        VStack(alignment: .leading, spacing: 3) {
                            Text(v.name).dataLabel(11, weight: .semibold).foregroundStyle(Palette.text)
                            Text(photo.credit).bodyText(13).foregroundStyle(Palette.muted)
                            if let s = photo.source, let url = URL(string: s) {
                                Link(destination: url) {
                                    Text("\(photo.license) · source").dataLabel(10).foregroundStyle(Palette.cue)
                                }
                            } else {
                                Text(photo.license).dataLabel(10).foregroundStyle(Palette.muted)
                            }
                        }
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            .padding(24)
        }
    }
}

/// A connected MIDI keyboard in Settings → Input: its name, its own latency correction, and the
/// shift its notes move by (`InputDevice`): − / + an octave a click, a semitone with ⌃ or ⌥ held,
/// a right-click or a long press.
private struct KeyboardRow: View {
    let device: String
    @AppStorage private var transpose: Int
    @AppStorage private var latency: Double?

    init(device: String) {
        self.device = device
        _transpose = AppStorage(wrappedValue: InputDevice.transpose(device), InputDevice.transposeKey(device))
        _latency = AppStorage(InputDevice.latencyKey(device))
    }

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            LED(lit: true, size: 7)
            VStack(alignment: .leading, spacing: 2) {
                Text(InputDevice.displayName(device)).bodyText(15).foregroundStyle(Palette.text)
                Text(timing).dataLabel(10).foregroundStyle(Palette.muted)
                #if targetEnvironment(macCatalyst)
                Text("Shift: click an octave · ⌃ or ⌥ click a semitone").dataLabel(10).foregroundStyle(Palette.muted)
                #else
                Text("Shift: tap an octave · hold a semitone").dataLabel(10).foregroundStyle(Palette.muted)
                #endif
            }
            Spacer(minLength: 12)
            ShiftButton(title: "−", enabled: transpose > InputDevice.transposeRange.lowerBound) { step(-$0) }
            Text(InputDevice.describe(transpose))
                .dataLabel(12).foregroundStyle(transpose == 0 ? Palette.muted : Palette.signal)
                .lineLimit(1)
                .fixedSize()
                .frame(minWidth: 84)
            ShiftButton(title: "+", enabled: transpose < InputDevice.transposeRange.upperBound) { step($0) }
        }
        .accessibilityElement(children: .contain)
    }

    private func step(_ semitones: Int) {
        let r = InputDevice.transposeRange
        transpose = min(r.upperBound, max(r.lowerBound, transpose + semitones))
    }

    private var timing: String {
        if let latency { return Calibration.correction(latency) }
        let shared = InputDevice.sharedOffset
        return shared == 0 ? "Latency not measured" : "Not measured yet · using \(Int(abs(shared).rounded())) ms"
    }
}

/// − or + for a keyboard's shift, drawn like `QuietButton`. A plain click or tap steps an octave;
/// a click with ⌃ or ⌥ held, a right-click (a Mac's ⌃-click is one) or a long press steps a
/// semitone. SwiftUI's Button can't see the modifiers, so a UIKit view under the label takes the clicks.
private struct ShiftButton: View {
    let title: String
    let enabled: Bool
    let action: (Int) -> Void

    var body: some View {
        Text(title)
            .dataLabel(13, weight: .semibold)
            .foregroundStyle(enabled ? Palette.text : Palette.muted)
            .frame(width: 44, height: 44)
            .overlay(RoundedRectangle(cornerRadius: Radius.control).stroke(Palette.line, lineWidth: 1))
            .overlay(ShiftClicks(action: enabled ? action : { _ in }))
            .accessibilityElement()
            .accessibilityLabel(title == "+" ? "Shift up an octave" : "Shift down an octave")
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { if enabled { action(12) } }
            .accessibilityAction(named: title == "+" ? "Up a semitone" : "Down a semitone") { if enabled { action(1) } }
    }
}

private struct ShiftClicks: UIViewRepresentable {
    let action: (Int) -> Void

    func makeUIView(context: Context) -> UIView {
        let v = UIView()
        v.backgroundColor = .clear
        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.tap(_:)))
        v.addGestureRecognizer(tap)
        let hold = UILongPressGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.hold(_:)))
        v.addGestureRecognizer(hold)
        // A tap is a tap only once it can't be a long press (that fails the moment the finger lifts).
        tap.require(toFail: hold)
        #if targetEnvironment(macCatalyst)
        let right = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.fine(_:)))
        right.buttonMaskRequired = .secondary
        v.addGestureRecognizer(right)
        #endif
        return v
    }

    func updateUIView(_ v: UIView, context: Context) { context.coordinator.action = action }

    func makeCoordinator() -> Coordinator { Coordinator(action: action) }

    final class Coordinator: NSObject {
        var action: (Int) -> Void
        init(action: @escaping (Int) -> Void) { self.action = action }

        @objc func tap(_ g: UITapGestureRecognizer) {
            action(g.modifierFlags.isDisjoint(with: [.control, .alternate]) ? 12 : 1)
        }
        @objc func fine(_ g: UITapGestureRecognizer) { action(1) }
        @objc func hold(_ g: UILongPressGestureRecognizer) {
            if g.state == .began { action(1) }
        }
    }
}
