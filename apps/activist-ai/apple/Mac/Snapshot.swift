import AppKit
import OlaKit
import SwiftUI

/// `Ola -OlaSnapshot <dir>`: draws the main views with made-up data into PNG files and exits.
/// The windows are made off screen and never shown or brought forward, and the app never becomes
/// active, so this can run while someone works at the Mac.
@MainActor
enum Snapshot {
  static var outputDirectory: URL? {
    let args = CommandLine.arguments
    guard let i = args.firstIndex(of: "-OlaSnapshot"), i + 1 < args.count else { return nil }
    return URL(fileURLWithPath: args[i + 1])
  }

  static func run(to dir: URL) {
    let app = NSApplication.shared
    app.setActivationPolicy(.prohibited)
    // Never the Keychain, never the app's own sign-in (2026-11-19: a WhereOlaWorks drawn here read
    // the real account's session and macOS asked for the Keychain on Bart's screen).
    SecretStore.disabled = true
    AccountKeeper.defaults = UserDefaults(suiteName: "cx.ola.mac.snapshot")!
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let chosen = Treatment.plain
    let shots: [(String, String, Treatment, NSAppearance.Name, CGSize)] = [
      // The chosen look.
      ("mac-conversation-light", "main", chosen, .aqua, CGSize(width: 1440, height: 900)),
      ("mac-conversation-dark", "main", chosen, .darkAqua, CGSize(width: 1440, height: 900)),
      ("mac-approval-light", "approval", chosen, .aqua, CGSize(width: 1440, height: 900)),
      ("mac-approval-dark", "approval", chosen, .darkAqua, CGSize(width: 1440, height: 900)),
      ("mac-publish-light", "publish", chosen, .aqua, CGSize(width: 1440, height: 900)),
      ("mac-question-light", "question", chosen, .aqua, CGSize(width: 1440, height: 900)),
      ("mac-question-dark", "question", chosen, .darkAqua, CGSize(width: 1440, height: 900)),
      ("mac-new-session", "empty", chosen, .aqua, CGSize(width: 1200, height: 760)),
      ("mac-unreachable", "unreachable", chosen, .aqua, CGSize(width: 1200, height: 760)),
      ("mac-narrow", "approval", chosen, .aqua, CGSize(width: 900, height: 640)),
      ("mac-reactions-light", "reactions", chosen, .aqua, CGSize(width: 1440, height: 1100)),
      ("mac-view-items-light", "results", chosen, .aqua, CGSize(width: 1440, height: 1100)),
      ("mac-view-items-dark", "results", chosen, .darkAqua, CGSize(width: 1440, height: 1100)),
      ("mac-reactions-dark", "reactions", chosen, .darkAqua, CGSize(width: 1440, height: 1100)),
      // Pictures Ola made, inline under the answer (OLA-569).
      ("mac-pictures-light", "pictures", chosen, .aqua, CGSize(width: 1440, height: 1100)),
      ("mac-pictures-dark", "pictures", chosen, .darkAqua, CGSize(width: 1440, height: 1100)),
      ("mac-pictures-narrow", "pictures", chosen, .aqua, CGSize(width: 900, height: 900)),
      ("mac-pictures-cloud-light", "pictures-cloud", chosen, .aqua, CGSize(width: 1440, height: 1100)),
      ("mac-pictures-more-light", "pictures-more", chosen, .aqua, CGSize(width: 1440, height: 2600)),
      ("mac-pictures-more-dark", "pictures-more", chosen, .darkAqua, CGSize(width: 1440, height: 2600)),
    ]
    let only = CommandLine.arguments.firstIndex(of: "-OlaOnly").map { CommandLine.arguments[$0 + 1] }
    for (name, fixture, treatment, appearance, size) in shots where only == nil || name.contains(only!) {
      let store = OlaStore(fixture: Fixture.named(fixture))
      let root = SnapshotFrame(store: store, treatment: treatment).environment(\.treatment, treatment)
      write(root, size: size, appearance: appearance, to: dir.appendingPathComponent("\(name).png"), titled: false)
    }
    // A cloud project is one conversation (OLA-598): three sessions in the project, one row in the
    // sidebar with nothing under it, and the turns of all three in one scroll, oldest at the top.
    if only == nil || "mac-one-conversation".contains(only!) || only == "one-conversation" {
      // The snapshot's own defaults (the Cloud open and on screen), never the app's.
      let suite = UserDefaults(suiteName: "cx.ola.mac.snapshot")!
      let saved = LocalSettings.defaults
      LocalSettings.defaults = suite
      defer { LocalSettings.defaults = saved }
      LocalSettings.shown = .cloud
      suite.set(false, forKey: "ola.sessions.hidden.cloud")
      for (mode, appearance) in [("light", NSAppearance.Name.aqua), ("dark", .darkAqua)] {
        let one = OlaStore(fixture: Fixture.named("one-conversation"))
        one.previewAs(.cloud, project: "pagoda")
        write(SnapshotFrame(store: one, treatment: chosen).environment(\.treatment, chosen).environment(\.cloudLots, .constant(true)).environment(\.addFiles, AddFiles(files: {})).defaultAppStorage(suite), size: CGSize(width: 1440, height: 1500), appearance: appearance, to: dir.appendingPathComponent("mac-one-conversation-\(mode).png"), titled: false)
        // Add files and "This was wrong" (Dec 8): a big file on its way, a zip unpacked, the last
        // answer kept as a test.
        let files = OlaStore(fixture: Fixture.named("one-conversation"))
        files.previewAs(.cloud, project: "pagoda")
        files.previewFileWork(uploading: .init(name: "minutes-2019-2026.pdf", sent: 37_400_000, total: 92_100_000),
                              notes: ["agendas.zip was unpacked into the folder agendas: 14 files, one name made plain. Ola reads the documents in it now; scanned pages take longer."],
                              wrong: Set([files.conversation?.turns.last?.id].compactMap { $0 }))
        write(SnapshotFrame(store: files, treatment: chosen).environment(\.treatment, chosen).environment(\.cloudLots, .constant(true)).environment(\.addFiles, AddFiles(files: {})).defaultAppStorage(suite), size: CGSize(width: 1440, height: 1100), appearance: appearance, to: dir.appendingPathComponent("mac-one-conversation-files-\(mode).png"), titled: false)
        // A person who can only read the project: the website's sentence where the box would be.
        let read = OlaStore(fixture: Fixture.named("one-conversation"))
        read.previewAs(.cloud, project: "pagoda")
        read.projectRoles["pagoda"] = "viewer"
        write(SnapshotFrame(store: read, treatment: chosen).environment(\.treatment, chosen).environment(\.cloudLots, .constant(true)).defaultAppStorage(suite), size: CGSize(width: 1440, height: 900), appearance: appearance, to: dir.appendingPathComponent("mac-one-conversation-viewer-\(mode).png"), titled: false)
        let w = WhereOlaWorks(store: one)
        let ago = { (h: Double) in Date().addingTimeInterval(-h * 3600) }
        w.previewProjects([CloudProject(slug: "pagoda", name: "Pagoda", changedAt: ago(0.2)), CloudProject(slug: "city-night2", name: "City builder, night 2", changedAt: ago(1)),
                           CloudProject(slug: "drawrooms", name: "Drawing rooms", changedAt: ago(4))])
        write(Sidebar(store: one, whereOla: w).frame(width: 260).defaultAppStorage(suite), size: CGSize(width: 260, height: 420), appearance: appearance, to: dir.appendingPathComponent("mac-one-conversation-sidebar-\(mode).png"), titled: false)
      }
    }
    // Made by Ola, Publish and the project's Settings (Dec 8, as the website): made-up things, one
    // page published, the owner's publish sheet, and the cloud project's settings in Models and Project.
    if only == nil || "mac-made".contains(only!) || only == "made" {
      let suite = UserDefaults(suiteName: "cx.ola.mac.snapshot")!
      let saved = LocalSettings.defaults
      LocalSettings.defaults = suite
      defer { LocalSettings.defaults = saved }
      for (mode, appearance) in [("light", NSAppearance.Name.aqua), ("dark", .darkAqua)] {
        let made = OlaStore(fixture: Fixture.named("one-conversation"))
        made.previewAs(.cloud, project: "pagoda")
        made.previewMade(MadeFixture.list, site: MadeFixture.site, settings: MadeFixture.settings)
        write(SnapshotFrame(store: made, treatment: chosen, filesWidth: 300, filesTab: .made).environment(\.treatment, chosen).environment(\.cloudLots, .constant(true)).defaultAppStorage(suite), size: CGSize(width: 1440, height: 900), appearance: appearance, to: dir.appendingPathComponent("mac-made-\(mode).png"), titled: false)
        write(PublishSheet(store: made, page: "rents/index.html", close: {}, previewPlan: MadeFixture.plan), size: CGSize(width: 500, height: 560), appearance: appearance, to: dir.appendingPathComponent("mac-made-publish-\(mode).png"), titled: false)
        var models = SettingsView(store: made, whereOla: WhereOlaWorks(store: made), tokenKnown: true, cloudPreview: made)
        models.only = .models
        write(models.defaultAppStorage(suite), size: SettingsView.snapshotSize, appearance: appearance, to: dir.appendingPathComponent("mac-made-settings-models-\(mode).png"), titled: false, fit: true)
        var project = SettingsView(store: made, whereOla: WhereOlaWorks(store: made), tokenKnown: true, cloudPreview: made)
        project.only = .project
        write(project.defaultAppStorage(suite), size: SettingsView.snapshotSize, appearance: appearance, to: dir.appendingPathComponent("mac-made-settings-project-\(mode).png"), titled: false, fit: true)
      }
    }
    // New Session (OLA-143): the list with both runtimes' sessions, and the chooser in its states.
    if only == nil || "mac-runtimes".contains(only!) || only == "runtimes" {
      let cloud = OlaStore(fixture: Fixture.main)
      cloud.previewAs(.cloud)
      let local = OlaStore(fixture: Fixture.named("results"))
      local.previewAs(.local)
      write(SnapshotFrame(store: cloud, treatment: chosen, peer: local).environment(\.treatment, chosen), size: CGSize(width: 1440, height: 900), appearance: .aqua, to: dir.appendingPathComponent("mac-runtimes-sessions.png"), titled: false)
      // The sidebar's project switcher (OLA-596): made-up projects, the one changed last first.
      for (mode, appearance) in [("light", NSAppearance.Name.aqua), ("dark", .darkAqua)] {
        let w = WhereOlaWorks(store: cloud)
        let ago = { (h: Double) in Date().addingTimeInterval(-h * 3600) }
        w.previewProjects([CloudProject(slug: "city-night2", name: "City builder, night 2", changedAt: ago(0.2)), CloudProject(slug: "pagoda", name: "Pagoda", changedAt: ago(1)),
                           CloudProject(slug: "drawrooms", name: "Drawing rooms", changedAt: ago(4)), CloudProject(slug: "airplane", name: "Paper airplane lab", changedAt: ago(10)),
                           CloudProject(slug: "studio", name: "On the Studio", changedAt: ago(60))])
        write(Sidebar(store: cloud, whereOla: w).frame(width: 260), size: CGSize(width: 260, height: 520), appearance: appearance, to: dir.appendingPathComponent("mac-runtimes-projects-\(mode).png"), titled: false)
      }
      // The empty session in each runtime (OLA-207: where it works, and who else sees it).
      for r in [Runtime.cloud, .local] {
        let empty = OlaStore(fixture: Fixture.named("empty"))
        empty.previewAs(r)
        write(SnapshotFrame(store: empty, treatment: chosen).environment(\.treatment, chosen), size: CGSize(width: 1200, height: 760), appearance: .aqua, to: dir.appendingPathComponent("mac-runtimes-empty-\(r.rawValue).png"), titled: false)
      }
      let states: [(String, [Runtime: String?])] = [
        ("mac-runtimes-chooser", [.cloud: nil, .local: nil]),
        ("mac-runtimes-chooser-local-not-set-up", [.cloud: nil, .local: "Choose the folder Ola works in first."]),
      ]
      for (name, preview) in states {
        for (mode, appearance) in [("light", NSAppearance.Name.aqua), ("dark", .darkAqua)] {
          let sheet = NewSessionSheet(whereOla: WhereOlaWorks(store: cloud), done: {}, preview: preview)
          write(sheet, size: CGSize(width: 440, height: 240), appearance: appearance, to: dir.appendingPathComponent("\(name)-\(mode).png"), titled: false, fit: true)
        }
      }
    }
    // Settings, in each of its states, at the window's own width. Its own defaults suite, so the
    // app's real setting is never read or written.
    let defaults = UserDefaults(suiteName: "cx.ola.mac.snapshot")!
    // Everything below reads and writes this suite only, never the app's own settings.
    LocalSettings.defaults = defaults
    let settings: [(String, String, String?, NSAppearance.Name, SettingsLook)] = [
      ("dir-A-settings", "mac", nil, .aqua, .native),
      ("dir-B-settings", "mac", nil, .aqua, .paper),
      ("mac-settings-machine", "machine", nil, .aqua, .native),
      ("mac-settings-mac", "mac", nil, .aqua, .native),
      ("mac-settings-mac-problem", "mac", "Ola cannot read ~/Documents/court-watch. Allow it in System Settings, Privacy and Security, Files and Folders, then Try Again.", .aqua, .native),
      ("mac-settings-mac-dark", "mac", nil, .darkAqua, .native),
    ]
    for (name, mode, problem, appearance, look) in settings where only == nil || name.contains(only!) {
      defaults.set(mode == "mac" ? Runtime.local.rawValue : Runtime.cloud.rawValue, forKey: LocalSettings.shownKey)
      defaults.set(mode == "mac", forKey: "ola.phone.enabled")
      defaults.set(NSHomeDirectory() + "/Documents/court-watch", forKey: LocalSettings.folderKey)
      let store = OlaStore(fixture: Fixture.main)
      let controller = WhereOlaWorks(store: store)
      controller.problem = problem
      let view = SettingsView(store: store, whereOla: controller, phoneLink: PhoneLink(store: store), tokenKnown: true, look: look).defaultAppStorage(defaults)
      write(view, size: SettingsView.snapshotSize, appearance: appearance, to: dir.appendingPathComponent("\(name).png"), titled: false, fit: true)
    }
    // Permissions (General pane), each choice: apple-shots/permissions.
    for (name, mode) in [("mac-settings-permissions-lots", PermissionMode.lots), ("mac-settings-permissions-ask", .ask)] where only == nil || name.contains(only!) {
      defaults.set(Runtime.local.rawValue, forKey: LocalSettings.shownKey)
      defaults.set(mode.rawValue, forKey: PermissionSettings.key)
      let store = OlaStore(fixture: Fixture.main)
      var view = SettingsView(store: store, whereOla: WhereOlaWorks(store: store), tokenKnown: true)
      view.only = .general
      write(view.defaultAppStorage(defaults), size: SettingsView.snapshotSize, appearance: .aqua, to: dir.appendingPathComponent("\(name).png"), titled: false, fit: true)
    }
    defaults.removeObject(forKey: PermissionSettings.key)
    // The Cloud group (OLA-210): one status line, Connect Again only when not connected.
    for (state, fixture) in [("connected", "main"), ("not-connected", "unreachable")] {
      for (mode, appearance) in [("light", NSAppearance.Name.aqua), ("dark", .darkAqua)] {
        let name = "mac-settings-cloud-\(state)-\(mode)"
        guard only == nil || name.contains(only!) else { continue }
        // The cloud on screen, so the cloud store is the fixture's.
        defaults.set(Runtime.cloud.rawValue, forKey: LocalSettings.shownKey)
        defaults.set(NSHomeDirectory() + "/Documents/court-watch", forKey: LocalSettings.folderKey)
        let store = OlaStore(fixture: Fixture.named(fixture))
        let account = AccountController(preview: .idle, name: "Bart Decrem")
        // The fixture's store on both sides, so the Cloud group shows it whichever runtime is on screen.
        var view = SettingsView(store: store, whereOla: WhereOlaWorks(store: store, peer: store, account: account), account: account, tokenKnown: true)
        view.only = .general
        write(view.defaultAppStorage(defaults), size: SettingsView.snapshotSize, appearance: appearance, to: dir.appendingPathComponent("\(name).png"), titled: false, fit: true)
      }
    }
    // Ola's skills in Settings (apple-shots/skills), light and dark, from the bundled skills' own
    // files when the app carries them, the states made up so every kind shows.
    let other = OlaSkills.Version(hash: "0123456789abcdef", commit: "fedcba9876543210")
    let variants: [(String, NSAppearance.Name, OlaSkills.Version?)] = [("same-light", .aqua, OlaSkills.version()), ("same-dark", .darkAqua, OlaSkills.version()), ("different-light", .aqua, other), ("unknown-light", .aqua, nil)]
    for (mode, appearance, machine) in variants where only == nil || "skills-settings-\(mode)".contains(only!) || only == "skills" {
      defaults.set(Runtime.local.rawValue, forKey: LocalSettings.shownKey)
      defaults.set(false, forKey: "ola.phone.enabled")
      defaults.set(NSHomeDirectory() + "/Documents/court-watch", forKey: LocalSettings.folderKey)
      let store = OlaStore(fixture: Fixture.main)
      let skills = OlaSkills.read()
      let states: [OlaSkills.State] = skills.map { s in
        OlaSkills.State(skill: s, missing: s.name == "report" ? s.needs.filter { if case .command = $0 { return true } else { return false } } : [])
      }
      let info = SkillsInfo(preview: OlaSkills.version(), states: states, machine: OlaSkills.compare(OlaSkills.version(), machine))
      let view = SettingsView(store: store, whereOla: WhereOlaWorks(store: store), tokenKnown: true, skills: info).defaultAppStorage(defaults)
      write(view, size: SettingsView.snapshotSize, appearance: appearance, to: dir.appendingPathComponent("skills-settings-\(mode).png"), titled: false, fit: true)
    }
    // Signing in and the first run (apple-shots/signin), light and dark: every screen before the
    // window, and Settings with the Account section. Made-up names, no Keychain, no network.
    for (mode, appearance) in [("light", NSAppearance.Name.aqua), ("dark", .darkAqua)] {
      let window = CGSize(width: 1100, height: 720)
      let gates: [(String, AnyView)] = [
        ("signin-1-signed-out", AnyView(SignInScreen(account: AccountController(preview: .idle)))),
        ("signin-1b-signing-in", AnyView(SignInScreen(account: AccountController(preview: .working)))),
        ("signin-1c-wrong-password", AnyView(SignInScreen(account: AccountController(preview: .problem(AccountError.wrongPassword.errorDescription!))))),
        ("signin-1d-service-down", AnyView(SignInScreen(account: AccountController(preview: .problem(AccountError.serviceDown.errorDescription!))))),
        ("signin-2-passkey-sheet", AnyView(SignInScreen(account: AccountController(preview: .passkey)))),
        ("signin-2b-passkey-not-in-this-version", AnyView(SignInScreen(account: AccountController(preview: .problem(AccountError.passkeysNotInThisVersion.errorDescription!), passkeys: false)))),
        ("signin-2c-signed-out-no-passkeys", AnyView(SignInScreen(account: AccountController(preview: .idle, passkeys: false)))),
        ("signin-1e-passkey-used-here", AnyView(SignInScreen(account: AccountController(preview: .idle, passkeyUsed: true)))),
        ("signin-4-not-open-yet", AnyView(SignInScreen(account: AccountController(preview: .notice(AccountError.notAvailableYet.errorDescription!))))),
        ("signin-4b-failed", AnyView(SignInScreen(account: AccountController(preview: .problem(AccountError.unreachable.errorDescription!))))),
        ("signin-5-expired", AnyView(SignInScreen(account: AccountController(preview: .expired)))),
        ("signin-6-choose-folder", AnyView(FolderScreen {})),
        ("signin-7-installing", AnyView(InstallScreen(fraction: 0.42, problem: nil) {})),
        ("signin-8-install-failed", AnyView(InstallScreen(fraction: nil, problem: OpencodeInstall.Failure.download.errorDescription) {})),
      ]
      for (name, view) in gates where only == nil || name.contains(only!) {
        write(view, size: window, appearance: appearance, to: dir.appendingPathComponent("\(name)-\(mode).png"), titled: false)
      }
      let accounts: [(String, AccountController, CLIInstaller, String)] = [
        ("signin-9-settings-signed-in", AccountController(preview: .idle, name: "Bart Decrem"), CLIInstaller(result: "Installed. In Terminal, go to a folder and type ola.", installed: true), "mac"),
        ("signin-9-settings-signed-out", AccountController(preview: .idle), CLIInstaller(installed: false), "machine"),
        ("signin-9b-settings-passkey-added", AccountController(preview: .idle, name: "Bart Decrem", passkeyNote: ("Your passkey is added. Next time, sign in with Touch ID if you like.", false)), CLIInstaller(installed: true), "mac"),
        ("signin-9c-settings-passkey-not-fresh", AccountController(preview: .idle, name: "Bart Decrem", passkeyNote: (AccountError.notFresh.errorDescription!, true)), CLIInstaller(installed: true), "mac"),
      ]
      for (name, account, cli, where_) in accounts where only == nil || name.contains(only!) {
        defaults.set(where_ == "mac" ? Runtime.local.rawValue : Runtime.cloud.rawValue, forKey: LocalSettings.shownKey)
        defaults.set(false, forKey: "ola.phone.enabled")
        defaults.set(NSHomeDirectory() + "/Documents/court-watch", forKey: LocalSettings.folderKey)
        let store = OlaStore(fixture: Fixture.main)
        account.previewUsage = account.signedIn ? "You\u{2019}ve used 42% of this week\u{2019}s share. It starts again Monday." : nil
        let controller = WhereOlaWorks(store: store, account: account)
        var settings = SettingsView(store: store, whereOla: controller, phoneLink: PhoneLink(store: store), account: account, cli: cli, tokenKnown: true)
        settings.only = .account // the Account pane itself (sign-in, the passkey option, the command)
        write(settings.defaultAppStorage(defaults), size: SettingsView.snapshotSize, appearance: appearance, to: dir.appendingPathComponent("\(name)-\(mode).png"), titled: false, fit: true)
      }
    }
    // Settings as a Mac settings window (apple-shots/settings): every pane, in the two layouts
    // compared (A, a toolbar of panes, chosen; B, a sidebar), light and dark; the Models pane with
    // both fallbacks on. And the conversation with both fallbacks and the stretch card.
    for (mode, appearance) in [("light", NSAppearance.Name.aqua), ("dark", .darkAqua)] {
      for (name, fixture) in [("mac-fallbacks", "fallbacks"), ("mac-fallbacks-ask-claude", "ask-claude")] where only == nil || name.contains(only!) {
        let store = OlaStore(fixture: Fixture.named(fixture))
        write(SnapshotFrame(store: store, treatment: chosen).environment(\.treatment, chosen), size: CGSize(width: 1440, height: 1100), appearance: appearance, to: dir.appendingPathComponent("\(name)-\(mode).png"), titled: false)
      }
      // The engine pull-down beside the send button (OLA-155) with one, two and three engines on,
      // one with Claude chosen, and "Try again with" under Ola's answer (OLA-156).
      let engines: [(String, Bool, Bool, Turn.Engine)] = [
        ("mac-engines-1-ola-only", false, false, .ola), ("mac-engines-2-ola-claude", true, false, .ola),
        ("mac-engines-3-all", true, true, .ola), ("mac-engines-3-claude-chosen", true, true, .claude),
      ]
      for (name, claude, hosted, next) in engines where only == nil || name.contains(only!) {
        let store = OlaStore(fixture: Fixture.named("fallbacks"))
        store.suggestion = nil
        store.claudeOn = claude
        store.hostedOn = hosted
        store.nextEngine = next
        write(SnapshotFrame(store: store, treatment: chosen).environment(\.treatment, chosen), size: CGSize(width: 1440, height: 900), appearance: appearance, to: dir.appendingPathComponent("\(name)-\(mode).png"), titled: false)
      }
      // The Hop on the run line and beside the running session (OLA-225), mid-hop and landing.
      for (name, t) in [("mac-working-hop-line", 0.5), ("mac-working-hop-landing", 0.4)] where only == nil || name.contains(only!) {
        let store = OlaStore(fixture: Fixture.named("approval"))
        if var c = store.conversation { c.approval = nil; store.previewSet("s1", c, running: true) }
        let view = SnapshotFrame(store: store, treatment: chosen).environment(\.treatment, chosen).environment(\.hopClock, t)
        write(view, size: CGSize(width: 1440, height: 900), appearance: appearance, to: dir.appendingPathComponent("\(name)-\(mode).png"), titled: false)
      }
      defaults.set(Runtime.local.rawValue, forKey: LocalSettings.shownKey)
      defaults.set(true, forKey: "ola.phone.enabled")
      defaults.set(NSHomeDirectory() + "/Documents/court-watch", forKey: LocalSettings.folderKey)
      let store = OlaStore(fixture: Fixture.main)
      let account = AccountController(preview: .idle, name: "Maria L.")
      account.previewUsage = "You\u{2019}ve used 42% of this week\u{2019}s share. It starts again Monday."
      let controller = WhereOlaWorks(store: store, account: account)
      controller.hostedStatus = HostedStatus(unavailable: nil, provider: "Made-up Cloud", usedUSD: 0.03, capUSD: 20)
      let skillStates: [OlaSkills.State] = OlaSkills.read().map { s in
        OlaSkills.State(skill: s, missing: ["report", "workbook", "chart"].contains(s.name) ? s.needs.filter { if case .python = $0 { return true } else { return false } } : [])
      }
      let info = SkillsInfo(preview: OlaSkills.version(), states: skillStates, machine: OlaSkills.compare(OlaSkills.version(), OlaSkills.version()))
      for (tag, on) in [("off", FallbackSettings()), ("on", FallbackSettings(claude: true, hosted: true, stretch: .handover))] {
        let settings = SettingsView(store: store, whereOla: controller, phoneLink: PhoneLink(store: store), account: account, cli: CLIInstaller(result: "Installed. In Terminal, go to a folder and type ola.", installed: true), tokenKnown: true, skills: info, fallbacksPreview: on, keptPreview: .init(on: tag == "on", count: tag == "on" ? 12 : 0, signedIn: true))
        for pane in SettingsPane.allCases where tag == "on" || pane == .models {
          for (letter, layout) in [("A-toolbar", SettingsSnapshot.Layout.toolbar), ("B-sidebar", .sidebar)] {
            let name = "settings-\(letter)-\(pane.rawValue)\(pane == .models ? "-\(tag)" : "")-\(mode)"
            guard only == nil || name.contains(only!) || only == "settings" else { continue }
            write(SettingsSnapshot(layout: layout, pane: pane, settings: settings).defaultAppStorage(defaults), size: CGSize(width: layout == .toolbar ? SettingsView.width : SettingsView.width + 171, height: 300), appearance: appearance, to: dir.appendingPathComponent("\(name).png"), titled: false, fit: true)
          }
        }
      }
    }
    // The Models pane with a Local session and with a Cloud session on screen (OLA-220): the same
    // pane either way, each runtime's own fallbacks, read from settings as the app reads them.
    for r in Runtime.allCases {
      let name = "mac-models-\(r.rawValue)-session-light"
      guard only == nil || name.contains(only!) || only == "models" else { continue }
      defaults.set(r.rawValue, forKey: LocalSettings.shownKey)
      defaults.set(false, forKey: "ola.phone.enabled")
      defaults.set(NSHomeDirectory() + "/Documents/court-watch", forKey: LocalSettings.folderKey)
      FallbackSettings.save(FallbackSettings(claude: true), for: NSHomeDirectory() + "/Documents/court-watch")
      let store = OlaStore(fixture: Fixture.main)
      store.previewAs(r)
      let controller = WhereOlaWorks(store: store)
      controller.hostedStatus = HostedStatus(unavailable: nil, provider: "Made-up Cloud", usedUSD: 0.03, capUSD: 20)
      controller.configureClaude()
      let settings = SettingsView(store: store, whereOla: controller, tokenKnown: true)
      write(SettingsSnapshot(layout: .toolbar, pane: .models, panes: [.general, .account, .models, .skills, .phone, .advanced], settings: settings).defaultAppStorage(defaults), size: CGSize(width: SettingsView.width, height: 300), appearance: .aqua, to: dir.appendingPathComponent("\(name).png"), titled: false, fit: true)
    }
    defaults.removeObject(forKey: FallbackSettings.key)
    // The three palettes (design pass two), each on the conversation with an approval and on
    // Settings, dark and light: apple-shots/polish-2.
    let chosenPalette = Palette.current
    for palette in Palette.all where only == nil || "palette-\(palette.id)".contains(only!) {
      Palette.current = palette
      for (mode, appearance) in [("dark", NSAppearance.Name.darkAqua), ("light", .aqua)] {
        NSApplication.shared.appearance = NSAppearance(named: appearance)
        let store = OlaStore(fixture: Fixture.approval)
        write(SnapshotFrame(store: store, treatment: chosen).environment(\.treatment, chosen), size: CGSize(width: 1440, height: 900), appearance: appearance, to: dir.appendingPathComponent("palette-\(palette.id)-conversation-\(mode).png"), titled: false)
        defaults.set(Runtime.local.rawValue, forKey: LocalSettings.shownKey)
        defaults.set(true, forKey: "ola.phone.enabled")
        let s2 = OlaStore(fixture: Fixture.main)
        let view = SettingsView(store: s2, whereOla: WhereOlaWorks(store: s2), phoneLink: PhoneLink(store: s2), tokenKnown: true).defaultAppStorage(defaults)
        write(view, size: SettingsView.snapshotSize, appearance: appearance, to: dir.appendingPathComponent("palette-\(palette.id)-settings-\(mode).png"), titled: false, fit: true)
      }
    }
    Palette.current = chosenPalette
    NSApplication.shared.appearance = nil
    // The real window: MacRoot itself (NavigationSplitView, inspector, toolbar) in a titled window
    // that is never ordered in. The system's glass does not draw into a bitmap; what Ola paints does.
    let real: [(String, String, NSAppearance.Name)] = [("mac-real-light", "main", .aqua), ("mac-real-dark", "approval", .darkAqua), ("mac-real-dark-main", "main", .darkAqua), ("mac-real-light-approval", "approval", .aqua)]
    for (name, fixture, appearance) in real where only == nil || name.contains(only!) {
      let store = OlaStore(fixture: Fixture.named(fixture))
      write(MacRoot(store: store), size: CGSize(width: 1280, height: 820), appearance: appearance, to: dir.appendingPathComponent("\(name).png"), titled: true)
    }
    // The same, composited by the window server: the window is ordered in far off every display
    // (it never appears), and only this app's own window is read back.
    for (name, fixture, appearance) in real where only == nil || name.contains(only!) {
      let store = OlaStore(fixture: Fixture.named(fixture))
      writeLive(MacRoot(store: store), size: CGSize(width: 1280, height: 820), appearance: appearance, to: dir.appendingPathComponent("\(name)-composited.png"))
    }
    // The dark styles (OLA-221): the real window (the list, a conversation with its steps and
    // reply, an approval, the files a run made), composited as the window server draws it, and
    // Settings, General, with the Dark style row. `-OlaOnly dark` for these alone.
    let keptStyle = ThemeBox.shared.style
    for style in DarkStyle.allCases {
      ThemeBox.shared.use(style)
      for (name, fixture) in [("conversation", "main"), ("approval", "approval"), ("results", "results")] {
        let shot = "dark-\(style.rawValue)-mac-\(name)"
        guard only == nil || shot.contains(only!) || only == "dark" else { continue }
        // The frame as Ola paints it (the real sidebar's material does not draw off screen; in
        // Graphite and Ink the app paints this same color there, MacRoot's darkFrame).
        let store = OlaStore(fixture: Fixture.named(fixture))
        store.previewAs(.local)
        let peer = OlaStore(fixture: Fixture.named(fixture == "main" ? "results" : "main"))
        peer.previewAs(.cloud)
        write(SnapshotFrame(store: store, treatment: .plain, peer: peer).environment(\.treatment, .plain), size: CGSize(width: 1440, height: 900), appearance: .darkAqua, to: dir.appendingPathComponent("\(shot).png"), titled: false)
        // Light (the default) once, the same screens, to set beside the phone's (OLA-222).
        if style == .standard {
          write(SnapshotFrame(store: store, treatment: .plain, peer: peer).environment(\.treatment, .plain), size: CGSize(width: 1440, height: 900), appearance: .aqua, to: dir.appendingPathComponent("light-mac-\(name).png"), titled: false)
        }
      }
      let shot = "dark-\(style.rawValue)-mac-settings"
      guard only == nil || shot.contains(only!) || only == "dark" else { continue }
      defaults.set(AppearanceChoice.dark.rawValue, forKey: AppearanceChoice.key)
      defaults.set(style.rawValue, forKey: DarkStyle.key)
      defaults.set(Runtime.local.rawValue, forKey: LocalSettings.shownKey)
      defaults.set(false, forKey: "ola.phone.enabled")
      let s2 = OlaStore(fixture: Fixture.main)
      var view = SettingsView(store: s2, whereOla: WhereOlaWorks(store: s2), tokenKnown: true)
      view.only = .general
      write(view.defaultAppStorage(defaults), size: SettingsView.snapshotSize, appearance: .darkAqua, to: dir.appendingPathComponent("\(shot).png"), titled: false, fit: true)
    }
    defaults.removeObject(forKey: AppearanceChoice.key)
    defaults.removeObject(forKey: DarkStyle.key)
    ThemeBox.shared.use(keptStyle)
    if only == nil || only!.hasPrefix("hop") { hopFrames(into: dir.appendingPathComponent("hop")) }
    // The pairing sheet, with a made-up code.
    let sample = PairingCode(host: "imac-m1.tail1234.ts.net", port: 4330, secret: "ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-23", name: "Bart\u{2019}s iMac")
    write(PairingSheet(code: sample) {}, size: CGSize(width: 400, height: 560), appearance: .aqua, to: dir.appendingPathComponent("mac-pair-phone.png"), titled: false)
    print("wrote \(dir.path)")
    exit(0)
  }

  /// The Hop alone at fixed times, 360 by 180 (the size of the big one in ola-hop.html), on the
  /// demo's dark row (#252528) and on white, in each dark style, and still (Reduce Motion), so each
  /// frame can sit beside the CSS version at the same moment (OLA-225). `-OlaOnly hop` for these.
  static func hopFrames(into dir: URL) {
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let kept = ThemeBox.shared.style
    defer { ThemeBox.shared.use(kept) }
    func png<V: View>(_ v: V, _ name: String, scale: CGFloat = 1) {
      let r = ImageRenderer(content: v)
      r.scale = scale
      guard let img = r.cgImage else { return }
      try? NSBitmapImageRep(cgImage: img).representation(using: .png, properties: [:])?.write(to: dir.appendingPathComponent(name + ".png"))
    }
    func hop(_ t: Double?, still: Bool = false, dark: Bool, back: Color, width: CGFloat = 360) -> some View {
      OlaHop(width: width).environment(\.hopClock, t).environment(\.hopStill, still).environment(\.colorScheme, dark ? .dark : .light)
        .frame(width: width, height: width / 2).background(back)
    }
    func hex(_ v: UInt32) -> Color { Color(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255) }
    let row = hex(0x252528)
    let times = stride(from: 0.0, to: 1.6, by: 0.05).map { ($0 * 100).rounded() / 100 }
    ThemeBox.shared.use(.standard)
    for t in times {
      png(hop(t, dark: true, back: row), String(format: "swift-dark-%.2f", t))
      png(hop(t, dark: false, back: .white), String(format: "swift-light-%.2f", t))
    }
    png(hop(nil, still: true, dark: true, back: row), "swift-dark-still")
    png(hop(nil, still: true, dark: false, back: .white), "swift-light-still")
    for style in [DarkStyle.graphite, .ink] {
      ThemeBox.shared.use(style)
      png(hop(0.4, dark: true, back: hex(style.tones!.page)), "swift-\(style.rawValue)-0.40")
    }
    ThemeBox.shared.use(.standard)
    // The two sizes the apps use, at 4x so the pixels can be seen.
    png(hop(0.5, dark: false, back: .white, width: Metrics.hopLine), "swift-size-line-48", scale: 4)
    png(hop(0.5, dark: false, back: .white, width: Metrics.hopList), "swift-size-list-32", scale: 4)
    hopStop(into: dir)
    print("hop frames: \(dir.path)")
  }

  /// The stop at the end of a hop, live: a Hop runs in a window off every display, the work ends
  /// 0.55 s in (mid-air, in the second hop), and a frame is taken every 50 ms. The hop must land at
  /// 0.8 s and then give way (here to the word "Done"), never cut off in the air.
  static func hopStop(into dir: URL) {
    @MainActor final class Box: ObservableObject { @Published var running = true }
    struct Probe: View {
      @ObservedObject var box: Box
      var body: some View {
        Hopping(running: box.running) { hopping in
          ZStack {
            if hopping { OlaHop(width: 360) } else { Text("Done").font(.system(size: 28, weight: .semibold)).foregroundStyle(.white) }
          }
        }
        .frame(width: 360, height: 180).background(Color(red: 0x25 / 255, green: 0x25 / 255, blue: 0x28 / 255))
        .environment(\.colorScheme, .dark).environment(\.scenePhase, .active)
      }
    }
    OlaHop.probeMotion = true
    defer { OlaHop.probeMotion = false }
    let box = Box()
    let host = NSHostingView(rootView: Probe(box: box))
    let far = CGPoint(x: -30_000, y: -30_000)
    let window = SnapshotWindow(contentRect: NSRect(origin: far, size: CGSize(width: 360, height: 180)), styleMask: [.borderless], backing: .buffered, defer: false)
    window.contentView = host
    window.isReleasedWhenClosed = false
    NSApplication.shared.setActivationPolicy(.accessory)
    window.orderFrontRegardless()
    window.setFrameOrigin(far)
    defer { window.orderOut(nil); window.close() }
    let start = Date()
    var stopped = false, n = 0
    while Date().timeIntervalSince(start) < 1.3 {
      RunLoop.main.run(until: Date().addingTimeInterval(0.05))
      let e = Date().timeIntervalSince(start)
      if !stopped && e >= 0.55 { box.running = false; stopped = true }
      host.layoutSubtreeIfNeeded()
      guard let rep = host.bitmapImageRepForCachingDisplay(in: host.bounds) else { continue }
      host.cacheDisplay(in: host.bounds, to: rep)
      n += 1
      try? rep.representation(using: .png, properties: [:])?.write(to: dir.appendingPathComponent(String(format: "stop-%02d-%.2fs%@.png", n, e, stopped ? "-after-stop" : "")))
    }
  }

  static func write<V: View>(_ view: V, size: CGSize, appearance: NSAppearance.Name, to url: URL, titled: Bool = true, fit: Bool = false) {
    let host = NSHostingView(rootView: view)
    var size = size
    if fit { size.height = max(size.height, host.fittingSize.height) }
    host.sceneBridgingOptions = [.toolbars, .title]
    let window = NSWindow(contentRect: NSRect(origin: CGPoint(x: -20_000, y: -20_000), size: size), styleMask: titled ? [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView] : [.borderless], backing: .buffered, defer: false)
    window.appearance = NSAppearance(named: appearance)
    window.contentView = host
    window.title = "Ola"
    window.isReleasedWhenClosed = false
    window.setFrame(NSRect(origin: CGPoint(x: -20_000, y: -20_000), size: size), display: false)
    // Let SwiftUI lay out, load and animate in.
    for _ in 0..<12 {
      host.layoutSubtreeIfNeeded()
      RunLoop.main.run(until: Date().addingTimeInterval(0.1))
    }
    let target = window.contentView?.superview ?? host
    guard let rep = target.bitmapImageRepForCachingDisplay(in: target.bounds) else { return }
    target.cacheDisplay(in: target.bounds, to: rep)
    try? rep.representation(using: .png, properties: [:])?.write(to: url)
    window.close()
  }

  /// A titled window ordered in at a position no display shows, so the window server draws its
  /// glass and toolbar, then read back by window number (the app's own window needs no permission).
  static func writeLive<V: View>(_ view: V, size: CGSize, appearance: NSAppearance.Name, to url: URL) {
    let host = NSHostingView(rootView: view)
    host.sceneBridgingOptions = [.toolbars, .title]
    let far = CGPoint(x: -30_000, y: -30_000)
    NSApplication.shared.appearance = NSAppearance(named: appearance)
    defer { NSApplication.shared.appearance = nil }
    let window = SnapshotWindow(contentRect: NSRect(origin: far, size: size), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    window.appearance = NSAppearance(named: appearance)
    window.contentView = host
    window.isReleasedWhenClosed = false
    window.setFrame(NSRect(origin: far, size: size), display: false)
    NSApplication.shared.setActivationPolicy(.accessory)
    window.orderFrontRegardless()
    window.setFrameOrigin(far)
    for _ in 0..<15 {
      host.layoutSubtreeIfNeeded()
      RunLoop.main.run(until: Date().addingTimeInterval(0.1))
    }
    defer { window.orderOut(nil); window.close() }
    guard window.frame.origin.x < -10_000 else { print("live shot skipped: the window was moved on screen"); return }
    // The window's own layer tree, drawn by Core Animation into a bitmap: no screen capture, so no
    // permission is involved. Backdrop effects (the glass blur) have nothing behind them to show.
    guard let frameView = window.contentView?.superview, let layer = frameView.layer else { print("live shot: no layer"); return }
    let scale: CGFloat = 2
    let w = Int(frameView.bounds.width * scale), h = Int(frameView.bounds.height * scale)
    guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }
    ctx.scaleBy(x: scale, y: scale)
    if !frameView.isFlipped {} else { ctx.translateBy(x: 0, y: frameView.bounds.height); ctx.scaleBy(x: 1, y: -1) }
    layer.render(in: ctx)
    guard let image = ctx.makeImage() else { return }
    try? NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])?.write(to: url)
  }
}

/// Keeps its frame where it is put, even off every display.
final class SnapshotWindow: NSWindow {
  override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

/// Made-up things, a published page, a publish plan and a project's settings, for the screenshots.
@MainActor
enum MadeFixture {
  static let list = MadeList(JSON.parse(#"""
  {"things": [
    {"id": "1", "kind": "site", "title": "Rents by street", "file": "rents/index.html", "pages": 3, "visibility": "private", "byline": {"madeBy": "ola", "when": "2026-12-08T17:42:00Z", "from": ["rents.csv"]}},
    {"id": "2", "kind": "site", "title": "Tenant meeting flyer", "file": "flyer.html", "pages": 1, "visibility": "private", "byline": {"madeBy": "you", "when": "2026-12-03T10:00:00Z", "from": []}},
    {"id": "3", "kind": "chart", "title": "Evictions by month", "file": "charts/evictions.png", "byline": {"madeBy": "ola", "when": "2026-12-07T10:00:00Z", "from": ["evictions.csv"]}},
    {"id": "4", "kind": "table", "title": "Landlords with the most filings", "file": "landlords.csv", "byline": {"madeBy": "ola", "when": "2026-12-06T10:00:00Z", "from": ["court-records.csv"]}},
    {"id": "5", "kind": "filedoc", "title": "Letter to the council", "file": "letter.pdf", "format": "PDF", "byline": {"madeBy": "group", "who": "Dana, Ruth and Ola", "when": "2026-11-28T10:00:00Z", "from": []}},
    {"id": "6", "kind": "source", "title": "Rent stabilization ordinance", "file": "sources/ordinance.html", "format": "page", "byline": {"madeBy": "ola", "when": "2026-12-02T10:00:00Z", "from": []}}
  ],
  "links": [{"label": "Housing court tracker", "url": "https://tracker.example.org/", "note": "The court records site the group used before Ola"}]}
  """#)!)
  static let site = SiteStatus(published: .init(url: "https://sites.ola.cx/pagoda/", page: nil, folder: "rents"), canPublish: true, configured: true, acceptableUse: "Only what you have the right to publish. Ola takes down anything unlawful or meant to harm.")
  static let plan = SitePlan.from(JSON.parse(#"""
  {"url": "https://sites.ola.cx/pagoda/", "page": "rents/index.html",
   "items": [{"path": "rents/index.html", "as": "index.html", "size": 14200, "uploaded": false}, {"path": "rents/streets.json", "as": "streets.json", "size": 88000, "uploaded": false}, {"path": "rents/map.png", "as": "map.png", "size": 412000, "uploaded": true}],
   "leftOut": [{"path": "rents/.notes.md", "why": "hidden"}], "warnings": [], "total": 514200, "fingerprint": "made-up", "published": {"url": "https://sites.ola.cx/pagoda/"}, "acceptableUse": "Only what you have the right to publish. Ola takes down anything unlawful or meant to harm."}
  """#)!, selection: ["page": "rents/index.html"])
  static let settings = ProjectSettings(
    hosted: CloudFallbackInfo(enabled: true, configured: true, canChange: true, provider: "Together AI", used: 0.42, cap: 20, reported: true),
    claude: CloudFallbackInfo(enabled: false, configured: true, canChange: true, unit: "tokens", used: 0, cap: 1_000_000, reported: true),
    stretch: .suggest, stretchTo: .hosted, owner: true,
    web: WebAccess(always: true, changedBy: "Bart", changedAt: Date().addingTimeInterval(-3 * 86400), provider: "Brave Search"), canWrite: true,
    disk: DiskUse(total: 20_000_000_000, free: 17_600_000_000, files: 1_800_000_000, data: 420_000_000, ola: 180_000_000, uploaded: 1_500_000_000, maxUpload: 2_000_000_000))
}
