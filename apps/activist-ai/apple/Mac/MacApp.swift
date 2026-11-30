import OlaKit
import SwiftUI
import UserNotifications

@main
enum Main {
  static func main() {
    // A copy a checker drives (OLA-237) keeps every setting in a domain of its own, before anything
    // reads one.
    if MacDrive.requested { MacDrive.isolateDefaults() }
    // Modes that never start the interface come first, before anything from AppKit or SwiftUI:
    // the `ola` command (--cli, --install-cli), then the Keychain tools.
    OlaCLI.runIfRequested()
    refuseUnknownOptions()
    // tools/drive.sh asks a build whether it has -OlaDrive (OLA-237) before driving it; older builds
    // answer "unknown option" and open nothing.
    if CommandLine.arguments.contains("--drive-probe") { print("Ola drive mode: yes"); exit(0) }
    SecretImport.runIfRequested()
    OlaFont.register()
    if LocalSelfTest.requested { LocalSelfTest.run() }
    if SettingsSelfTest.requested { SettingsSelfTest.run() }
    if ModelsSelfTest.requested { MainActor.assumeIsolated { ModelsSelfTest.run() } }
    if PermissionsSelfTest.requested { MainActor.assumeIsolated { PermissionsSelfTest.run() } }
    if RenderSelfTest.requested { MainActor.assumeIsolated { RenderSelfTest.run() } }
    if MotionRender.cpuRequested { MotionRender.measureCPU() }
    if let dir = MotionRender.outputDirectory { MotionRender.run(to: dir) }
    if let dir = Snapshot.outputDirectory {
      Snapshot.run(to: dir)
      return
    }
    // The runtime on screen from the old setting, once (OLA-220), before the stores are made.
    LocalSettings.migrate()
    // A checker driving this copy (OLA-237): secrets in memory, the runtime chosen, before the stores.
    MacDrive.prepare()
    OlaMacApp.main()
  }

  /// The options the executable knows. Anything else that starts with "--" (a typo, or a flag an
  /// older build does not have) exits with a line instead of opening the app's window.
  static let knownOptions: Set<String> = ["--local-selftest", "--settings-selftest", "--render-selftest", "--import-secret", "--secret-status", "--forget-secret",
                                          "--permissions-selftest", "--models-selftest", "--shots", "--token-file", "--model-url", "--folder", "--fresh", "--key-id", "--cli", "--install-cli", "--drive-probe"]

  static func refuseUnknownOptions() {
    let args = Array(CommandLine.arguments.dropFirst())
    for a in args where a.hasPrefix("--") && !knownOptions.contains(a) {
      FileHandle.standardError.write(Data("Ola: unknown option \(a); the app was not opened.\n".utf8))
      exit(2)
    }
  }
}

struct OlaMacApp: App {
  /// The runtime on screen; `peer` holds the other one's sessions (WhereOlaWorks, OLA-143). The
  /// cloud is the signed-in person's project on app.ola.cx (OLA-150): its key is read from the
  /// Keychain only when the cloud is on screen (once per launch).
  @State private var store = OlaStore(config: LocalSettings.shown == .local || !AccountKeeper.signedIn ? nil : OlaCloud.saved())
  @State private var peer = OlaStore(config: nil)
  @State private var whereOla: WhereOlaWorks?
  @State private var phoneLink: PhoneLink?
  @State private var phonePush: PhonePush?
  /// Who is signed in comes from plain settings; the token is read only when a request needs it.
  @State private var account = AccountController()
  @State private var cli = CLIInstaller()
  @State private var skills = SkillsInfo()
  @NSApplicationDelegateAdaptor private var delegate: AppDelegate

  var body: some Scene {
    WindowGroup("Ola", id: "main") {
      MacGate(store: store, account: account, whereOla: whereOla)
        .frame(minWidth: 860, minHeight: 560)
        .onAppear {
          guard whereOla == nil else { return }
          // ola-page for the agent "On this Mac" (bart/ola-page-mac): rendered here, off screen.
          PageRender.shared.start()
          // The cloud before OLA-150: a machine address and its own password, kept on this Mac.
          // One sign-in reaches the cloud now, so a signed-in Mac forgets them.
          if account.signedIn, Credentials.savedAddress != nil { Credentials.forget() }
          let w = WhereOlaWorks(store: store, peer: peer, account: account)
          whereOla = w
          account.onSignedIn = { [weak w] in
            if Credentials.savedAddress != nil { Credentials.forget() }
            Task { await w?.apply() }
          }
          account.onSignedOut = { [weak w] in Task { await w?.apply() } }
          if account.signedIn { account.refreshUsage() }
          delegate.store = store
          delegate.peer = peer
          delegate.whereOla = w
          // Both runtimes, live: notifications, and Lots of permissions, each store by its own
          // runtime's switch (answered here "On this Mac"; in the cloud sent with the session).
          for s in [store, peer] {
            Notifier.wire(s)
            PermissionSettings.wire(s)
            // Pictures Ola made, inline under the answer (OLA-569): in the cloud, the shell-drawn
            // ones (the chart skill) are found by when they changed in the project's file list.
            s.wantsFileTimes = true
            // Conversations the person chose to share (Settings, Advanced; off by default).
            s.onTurnEnded = { [weak s] session, turn, previous in
              KeptConversations.turnEnded(turn, previous: previous, session: session, runtime: s?.runtime, product: "mac", model: s?.model?.id)
            }
          }
          w.configureClaude()
          let link = PhoneLink(store: store, whereOla: w)
          phoneLink = link
          let push = PhonePush(link: link)
          phonePush = push
          store.onNotify = { e in push.notify(e) }
          peer.onNotify = { e in push.notify(e) }
          delegate.phoneLink = link
          Task { await link.apply() }
          store.start()
          Task { await w.apply() }
        }
    }
    .defaultSize(width: 1280, height: 820)
    .commands { OlaCommands(store: store, chooser: NewSessionChooser.shared) }

    WindowGroup("Page", id: "page", for: String.self) { $path in
      if let path { PageWindow(store: store, path: path) }
    }
    .defaultSize(width: 1000, height: 760)

    Settings {
      SettingsView(store: store, whereOla: whereOla, phoneLink: phoneLink, phonePush: phonePush, account: account, cli: cli, skills: skills)
    }
  }
}

/// The window: sign in, choose a folder, get ready, or the conversation.
struct MacGate: View {
  var store: OlaStore
  var account: AccountController
  var whereOla: WhereOlaWorks?
  @AppStorage(LocalSettings.shownKey) private var shown = Runtime.cloud.rawValue
  @AppStorage(LocalSettings.folderKey) private var folder = ""
  @AppStorage(LocalSettings.tokenSavedKey) private var pastedToken = false

  var body: some View {
    Group {
      if needsSignIn {
        // One sign-in reaches both runtimes (OLA-150): no machine address or second password.
        SignInScreen(account: account)
      } else if shown == Runtime.local.rawValue, folder.isEmpty {
        FolderScreen { whereOla?.chooseFolder() }
      } else if shown == Runtime.local.rawValue, let w = whereOla, w.installing || w.installProblem != nil {
        InstallScreen(fraction: w.installFraction, problem: w.installProblem) { Task { await w.apply() } }
      } else {
        MacRoot(store: store, whereOla: whereOla)
      }
    }
    .animation(.easeOut(duration: 0.18), value: needsSignIn)
  }

  /// Sign in first, unless this Mac works on this Mac with the owner's pasted model token (from
  /// before sign-in existed). A sign-in the server ended asks again.
  var needsSignIn: Bool {
    if account.phase == .expired { return true }
    // The passkey sheet finishing a sign-in stays on this screen.
    if account.inPasskeyStep { return true }
    if account.signedIn { return false }
    // Settings asked for it on a Mac that works another way (Cancel goes back).
    if account.wantsGate { return true }
    // Started from this screen: it stays until the sign-in finishes or is cancelled.
    if account.fromGate, account.phase != .idle { return true }
    // The pasted token works "On this Mac" only; the cloud needs the sign-in (OLA-150).
    return !(pastedToken && shown == Runtime.local.rawValue)
  }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
  var store: OlaStore?
  var peer: OlaStore?
  var whereOla: WhereOlaWorks?
  var phoneLink: PhoneLink?
  /// No icons in the Ola menu (Bart, 2026-11-18, the third time: "get rid of that icon", the gear
  /// beside Settings). This macOS puts a symbol on every standard item of the application menu;
  /// they are taken off whenever the menu is built, changed or about to open.
  func plainAppMenu() { Self.plainAppMenuOnMain() }
  /// Watched by selector, not by a block (OLA-345): the block called MainActor.assumeIsolated on
  /// every pass of the run loop (didUpdate), and on macOS 27 that check itself crashed
  /// (EXC_BAD_ACCESS in SerialExecutor.isMainExecutor) while a menu was open with the mouse. AppKit
  /// posts these on the main thread; a post from any other thread is sent there.
  func keepAppMenuPlain() {
    let c = NotificationCenter.default
    for n in [NSMenu.didAddItemNotification, NSMenu.didChangeItemNotification, NSMenu.didBeginTrackingNotification, NSApplication.didBecomeActiveNotification, NSApplication.didUpdateNotification] {
      c.addObserver(self, selector: #selector(menuMayHaveIcons(_:)), name: n, object: nil)
    }
    plainAppMenu()
  }
  @objc nonisolated func menuMayHaveIcons(_ n: Notification) {
    guard Thread.isMainThread else {
      DispatchQueue.main.async { [weak self] in self?.menuMayHaveIcons(n) }
      return
    }
    Self.plainAppMenuOnMain()
  }
  /// plainAppMenu without an actor check, for the notifications above (always on the main thread).
  nonisolated static func plainAppMenuOnMain() {
    guard let menu = NSApplication.shared.mainMenu?.items.first?.submenu else { return }
    for i in menu.items where i.image != nil { i.image = nil }
  }

  func applicationWillFinishLaunching(_ notification: Notification) {
    // Before the first window draws: Light unless the person chose otherwise (OLA-207).
    MainActor.assumeIsolated { AppearanceChoice.apply() }
    // Driven by a checker (OLA-237): no Dock icon, never the frontmost app.
    if MacDrive.requested { NSApp.setActivationPolicy(.accessory) }
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    MainActor.assumeIsolated { keepAppMenuPlain() }
    if MacDrive.requested {
      MainActor.assumeIsolated { MacDrive.start(delegate: self) }
      return
    }
    // `-OlaMenuProbe <file>` (a hidden second instance, for a check): writes each item of the Ola
    // menu with whether it carries an icon, then quits. Bart, 2026-11-18, three times: no icon
    // beside Settings in the Ola menu.
    if let i = CommandLine.arguments.firstIndex(of: "-OlaMenuProbe"), i + 1 < CommandLine.arguments.count {
      let path = CommandLine.arguments[i + 1]
      DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
        let items = NSApp.mainMenu?.items.first?.submenu?.items ?? []
        let lines = items.filter { !$0.isSeparatorItem }.map { i -> String in
          guard let im = i.image else { return "\(i.title)\tno icon" }
          return "\(i.title)\tICON \(im.name() ?? "?") \(Int(im.size.width))x\(Int(im.size.height)) reps \(im.representations.count) desc \(im.accessibilityDescription ?? "-")"
        }
        try? lines.joined(separator: "\n").write(toFile: path, atomically: true, encoding: .utf8)
        exit(0)
      }
      return
    }
    // Not in the snapshot, self-test or `ola` modes (they never show a window); not before the
    // first download exists (the feed answers 404 and the quiet check says nothing).
    let args = ProcessInfo.processInfo.arguments.dropFirst()
    guard !args.contains(where: { $0.hasPrefix("-Ola") || $0.hasPrefix("--") }) else { return }
    MainActor.assumeIsolated { UpdateCheck.atLaunch() }
  }
  func applicationWillTerminate(_ notification: Notification) {
    MainActor.assumeIsolated { whereOla?.stop(); phoneLink?.stop() }
    // whereOla.stop() also closes the model door (AccountController.stop).
  }
  func applicationDidBecomeActive(_ notification: Notification) {
    MainActor.assumeIsolated {
      for s in [store, peer].compactMap({ $0 }) {
        s.isActive = true
        if case .lost = s.connection { s.reconnect() }
      }
    }
  }
  func applicationDidResignActive(_ notification: Notification) {
    MainActor.assumeIsolated { store?.isActive = false; peer?.isActive = false }
  }
}

/// A notification when a run ends, or asks for an approval, while the app is not in front.
@MainActor
enum Notifier {
  static func wire(_ store: OlaStore) {
    // A driven copy (OLA-237) never asks: the question would wait on a screen nobody watches.
    if !MacDrive.requested { UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in } }
    store.onRunEnded = { s, t in
      let body: String
      switch t.status {
      case .done: body = t.shownAnswer.isEmpty ? t.summary() : String(t.shownAnswer.prefix(160))
      case .failed: body = t.error?.text ?? "It stopped before it finished."
      default: body = "Stopped."
      }
      post(id: "run-\(s.id)", title: t.status == .done ? s.title : "\(s.title): did not finish", body: body)
    }
    store.onApproval = { s, a in
      post(id: "ask-\(s.id)", title: "Ola asks: \(a.title)", body: s.title)
    }
  }

  static func post(id: String, title: String, body: String) {
    let c = UNMutableNotificationContent()
    c.title = title
    c.body = body.replacingOccurrences(of: "**", with: "")
    c.sound = .default
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: c, trigger: nil))
  }
}

struct OlaCommands: Commands {
  var store: OlaStore
  var chooser: NewSessionChooser
  @FocusedValue(\.olaDraft) private var draft

  var body: some Commands {
    // Check for Updates… is in Settings, General (OLA-149): nothing of ours in the Ola menu.
    CommandGroup(replacing: .newItem) {
      // Where the session works is chosen first: cloud or local (OLA-143).
      Button("New Session\u{2026}") { chooser.shown = true }.keyboardShortcut("n")
    }
    CommandMenu("Session") {
      Button("Send") {
        if let d = draft, !d.wrappedValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
          let t = d.wrappedValue
          d.wrappedValue = ""
          Task { await store.send(t) }
        }
      }
      .keyboardShortcut(.return, modifiers: .command)
      .disabled(store.conversation?.isRunning ?? false)
      Button("Stop") { Task { await store.stop() } }
        .keyboardShortcut(".", modifiers: .command)
        .disabled(!(store.conversation?.isRunning ?? false))
      Divider()
      Button("Yes, This Once") { Task { await store.answer(.once) } }.disabled(store.conversation?.approval == nil)
      Button("Yes, for the Rest of This Session") { Task { await store.answer(.always) } }.disabled(store.conversation?.approval == nil)
      Button("No") { Task { await store.answer(.reject) } }.disabled(store.conversation?.approval == nil)
      Divider()
      Button("Reconnect") { store.reconnect() }.keyboardShortcut("r", modifiers: [.command, .shift])
    }
    // Who does the requests (OLA-337, OLA-339): the pick at the box, and "Try again with" for the
    // latest request, from the keyboard. The same choices as the box; one not offered here is dimmed.
    CommandMenu("Model") {
      ForEach(EngineChoice.all) { c in
        Toggle(c.name, isOn: Binding(get: { store.nextChoice == c }, set: { _ in store.pick(c) }))
          .keyboardShortcut(KeyEquivalent(Character("\(c.digit)")), modifiers: [.command, .option])
      }
      Divider()
      Menu("Try Again With") {
        ForEach(EngineChoice.all) { c in
          Button(c.name) { Task { await store.tryLastAgain(with: c) } }
            .keyboardShortcut(KeyEquivalent(Character("\(c.digit)")), modifiers: [.command, .option, .control])
        }
      }
    }
  }
}

struct DraftKey: FocusedValueKey { typealias Value = Binding<String> }
extension FocusedValues {
  var olaDraft: Binding<String>? {
    get { self[DraftKey.self] }
    set { self[DraftKey.self] = newValue }
  }
}

