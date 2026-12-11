import OlaKit
import PhotosUI
import QuickLook
import SwiftUI
import UniformTypeIdentifiers

@main
struct OlaPhoneApp: App {
  @UIApplicationDelegateAdaptor(PhoneAppDelegate.self) private var appDelegate
  /// The runtime on screen; `peer` holds the other one's sessions (PhoneWhereState, OLA-143).
  @State private var store: OlaStore
  @State private var peer: OlaStore
  @Environment(\.scenePhase) private var phase

  init() {
    OlaFont.register()
    // Build 54 gives the phone one deliberate dark (near black). A dark style picked before it starts
    // again from that, once; Settings, Appearance, Dark style still offers the others.
    if !UserDefaults.standard.bool(forKey: "ola.phone.dark54") {
      UserDefaults.standard.set(true, forKey: "ola.phone.dark54")
      DarkStyle.standard.apply()
    }
    #if DEBUG
    KitShots.runIfAsked()
    #endif
    // `-OlaFixture <name>`: made-up sessions, no network (for simulator screenshots).
    let args = ProcessInfo.processInfo.arguments
    #if DEBUG
    // A phone paired with a Mac that does not answer (asleep, off, off the network): OLA_DEAD_MAC=<host:port>
    // in the environment (SIMCTL_CHILD_OLA_DEAD_MAC) keeps that pairing and puts the Mac on screen, as a
    // phone paired before its Mac went away starts. Nothing at that address is ever reached.
    if let dead = ProcessInfo.processInfo.environment["OLA_DEAD_MAC"], let url = URL(string: "http://\(dead)") {
      try? Credentials.save(ServerConfig(url: url, password: PairingCode.normalize(PairingCode.newSecret()), viaMac: true, macName: "Test Mac"))
      PhoneWhere.mode = .mac
    }
    #endif
    // `-OlaWhere mac|machine|none`: start in that place, as the Settings switch would leave it.
    if let i = args.firstIndex(of: "-OlaWhere"), i + 1 < args.count {
      PhoneWhere.mode = PhoneMode(rawValue: args[i + 1])
      #if DEBUG
      // A fresh install, for the first screen in the simulator.
      if args[i + 1] == "none", !args.contains("-OlaFixture") { Credentials.forget(); AccountKeeper.forget() }
      #endif
      PhoneWhereState.shared.set(PhoneWhere.mode)
    }
    if let i = args.firstIndex(of: "-OlaFixture"), i + 1 < args.count {
      let front = OlaStore(fixture: Fixture.named(args[i + 1]))
      // `-OlaBoth`: both runtimes set up, each with its sessions (the list's two sections).
      if args.contains("-OlaBoth") {
        let back = OlaStore(fixture: Fixture.named("results"))
        let shown = PhoneWhere.mode?.runtime ?? .local
        front.previewAs(shown)
        back.previewAs(shown == .local ? .cloud : .local)
        _peer = State(initialValue: back)
      } else {
        if let m = PhoneWhere.mode { front.previewAs(m.runtime) }
        // A cloud project's one conversation (OLA-598), whatever the phone was set to.
        if args[i + 1] == "one-conversation" { front.previewAs(.cloud, project: "pagoda") }
        _peer = State(initialValue: OlaStore(config: nil))
      }
      // What Ola made, for the Files sheet's second view.
      front.previewMade(MadeFixture.list, site: MadeFixture.site, settings: MadeFixture.settings)
      _store = State(initialValue: front)
    } else {
      // The runtime on screen: its Mac (the pairing), or the Ola machine (the sign-in). The other
      // one, when it is set up too, is live beside it.
      let m = PhoneWhere.mode
      _store = State(initialValue: OlaStore(config: m.flatMap(PhoneWhere.config)))
      _peer = State(initialValue: OlaStore(config: m.flatMap { PhoneWhere.ready($0.other) ? PhoneWhere.config($0.other) : nil }))
    }
  }

  var body: some Scene {
    WindowGroup {
      PhoneRoot(store: store)
        .onAppear {
          #if DEBUG
          // Simulator check against the real server: the password arrives in the environment
          // (SIMCTL_CHILD_OLA_PASSWORD), never on a command line, and goes into the Keychain.
          let env = ProcessInfo.processInfo.environment
          if let code = env["OLA_PAIR"].flatMap(PairingCode.parse) {
            Task { try? await store.connect(code.config); PhoneWhereState.shared.paired() }
            return
          }
          // Signing in to the Ola machine as a made-up account: the name and the password arrive
          // in the environment (SIMCTL_CHILD_OLA_SIGNIN_*), never on a command line, and the
          // sign-in goes the way the screen's Sign In button sends it.
          if let h = env["OLA_SIGNIN_HANDLE"], let pw = env["OLA_SIGNIN_PASSWORD"], !PhoneWhere.signedIn {
            Task { _ = await PhoneWhereState.shared.signIn(handle: h, password: pw, store: store) }
          }
          DebugHooks.run(store)
          #endif
          PhoneWhereState.shared.peer = peer
          for s in [store, peer] {
            PhonePermissions.wire(s)
            // Conversations the person chose to share (Settings, Advanced; off by default).
            s.onTurnEnded = { [weak s] session, turn, previous in
              KeptConversations.turnEnded(turn, previous: previous, session: session, runtime: s?.runtime, product: "iphone", model: s?.model?.id)
            }
            s.start()
          }
          // The cloud is the person's project on app.ola.cx: which one, asked again at each launch.
          Task { await PhoneWhereState.shared.refreshCloud(store: store) }
        }
        // Which projects are on, asked every few seconds while the app is in front (the website's dot).
        .task {
          while !Task.isCancelled {
            // The app's state as it is now, not the scene phase this task was made with.
            if UIApplication.shared.applicationState == .active { await PhoneWhereState.shared.refreshOn() }
            try? await Task.sleep(nanoseconds: 4_000_000_000)
          }
        }
        // Each runtime's switch, read again whenever the runtime on screen changes.
        .task(id: store.config?.url) { if !PhoneWhereState.shared.fixture { await PhonePermissions.shared.refresh() } }
        // A cloud project's models for "Try again with" and the box, as the Mac offers them.
        .task(id: store.config?.url) { await PhoneChoices.refresh(store) }
        .task(id: peer.config?.url) { await PhoneChoices.refresh(peer) }
        .onChange(of: phase) { _, p in
          for s in [store, peer] {
            s.isActive = p == .active
            if p == .active, case .lost = s.connection { s.reconnect() }
            if p == .active, s.connection == .connecting { s.start() }
          }
          if p != .active { PhonePushState.shared.setViewing(nil) }
          if p == .active, !PhoneWhereState.shared.fixture { Task { await PhonePermissions.shared.refresh() } }
        }
    }
  }
}

struct PhoneRoot: View {
  @Bindable var store: OlaStore
  @State private var path: [String] = []
  @State private var askNotifications = false
  @Bindable private var push = PhonePushState.shared
  /// `-OlaShowPage <path>` (checks only): the page shown in the app's own page view.
  @State private var debugPage: String?

  var body: some View {
    Group {
      // Signed in to Ola is set up, with or without a project on screen yet (the list says which).
      if store.connection == .notSetUp, !PhoneWhere.signedIn {
        PhoneStart(store: store)
      } else {
        PhoneShell(store: store, path: $path)
      }
    }
    .onAppear {
      // A fixture opens on its session, so the screenshot shows the conversation.
      if ProcessInfo.processInfo.arguments.contains("-OlaOpen") { path = [store.selectedID ?? ""] }
    }
    .onAppear {
      push.store = store
      Task { await push.refreshAllowed() }
    }    // After pairing, once: may Ola notify? (Not at first launch.)
    .onChange(of: store.connection) { _, c in
      if c == .open, store.config?.viaMac == true, !push.asked { askNotifications = true }
    }
    // Notifications come through the Mac: not asked on the Ola machine.
    .onChange(of: store.config?.account) { _, a in if a == true { askNotifications = false } }
    .alert("Get a notification when Ola is done or needs your OK?", isPresented: $askNotifications) {
      Button("Allow") { Task { await push.requestPermission() } }
      Button("Not now", role: .cancel) { push.asked = true }
    }
    // A tapped notification opens its session; an approval is right there.
    .onChange(of: push.openSession) { _, id in
      guard let id else { return }
      store.selectedID = id
      path = [id]
      push.openSession = nil
    }
    .onChange(of: store.sessions.first?.id) { _, id in
      // `-OlaOpenFirst`: open the newest session once the list arrives (a live screenshot).
      if let id, path.isEmpty, ProcessInfo.processInfo.arguments.contains("-OlaOpenFirst") { path = [id] }
    }
    .onChange(of: store.selectedID) { _, id in
      // `-OlaAsk`: the conversation the hook started is on screen.
      if let id, ProcessInfo.processInfo.arguments.contains("-OlaAsk") { path = [id] }
    }
    #if DEBUG
    // `-OlaOpenProject <name>`: once the list has it, the cloud project opens as a tap on its row does.
    .onChange(of: PhoneWhereState.shared.projects) { _, list in
      let a = ProcessInfo.processInfo.arguments
      guard !DebugHooks.projectOpened, let i = a.firstIndex(of: "-OlaOpenProject"), i + 1 < a.count,
            let p = list.first(where: { $0.name == a[i + 1] || $0.slug == a[i + 1] }) else { return }
      DebugHooks.projectOpened = true
      PhoneWhereState.shared.openProject(p.slug, store: store)
      path = [store.projectConversation ?? ""]
      // `-OlaShowPage <path>`: once the cloud project answers, that page in the app's page view
      // (not the browser), as a page opens there when the project has no address of its own.
      if let j = a.firstIndex(of: "-OlaShowPage"), j + 1 < a.count {
        Task {
          for _ in 0..<120 where !(store.connection == .open && store.config?.account == true) { try? await Task.sleep(nanoseconds: 500_000_000) }
          debugPage = a[j + 1]
        }
      }
    }
    .sheet(item: Binding(get: { debugPage.map { PagePath(path: $0) } }, set: { debugPage = $0?.path })) { p in
      NavigationStack { PageView(store: store, path: p.path).ignoresSafeArea(edges: .bottom) }
    }
    #endif
  }
}

#if DEBUG
/// Launch hooks for driving the app headlessly in the simulator (there is no window to tap):
///   -OlaAsk "<request>"          once connected, a new session with that request
///   -OlaSwitchAfter <s> <mode>   after s seconds, the Settings switch to mac or machine
///   -OlaPermissions lots|ask     once connected, "Lots of permissions" for the runtime on screen
///   -OlaProjects                 made-up cloud projects in the list (with -OlaFixture)
///   -OlaOpenProject <name>       once listed, that cloud project open (a tap on its row)
///   -OlaShowPage <path>          with -OlaOpenProject: that page in the app's page view
///   -OlaPagePress <sel> <out>    in the page view: <sel> clicked once loaded, <out>'s text logged
///   -OlaFiles <s> files|made     s seconds after a conversation opens, its Files sheet on that view
@MainActor
enum DebugHooks {
  static var projectOpened = false
  static func run(_ store: OlaStore) {
    let a = ProcessInfo.processInfo.arguments
    if let i = a.firstIndex(of: "-OlaAsk"), i + 1 < a.count {
      let text = a[i + 1]
      Task {
        // With a sign-in in the environment, or a cloud project to open, the request is for the cloud: wait for it.
        let machine = ProcessInfo.processInfo.environment["OLA_SIGNIN_HANDLE"] != nil || a.contains("-OlaOpenProject")
        @MainActor func ready() -> Bool { store.connection == .open && (!machine || store.config?.account == true) }
        for _ in 0..<120 where !ready() { try? await Task.sleep(nanoseconds: 500_000_000) }
        guard ready() else { return }
        store.newSession()
        await store.send(text)
      }
    }
    // -OlaPermissions lots|ask: once connected, the Settings switch "Lots of permissions" (OLA-139).
    if let i = a.firstIndex(of: "-OlaPermissions"), i + 1 < a.count, let m = PermissionMode(rawValue: a[i + 1]) {
      Task {
        for _ in 0..<120 where store.connection != .open { try? await Task.sleep(nanoseconds: 500_000_000) }
        // The switch of the runtime on screen (one per runtime, OLA-142).
        await PhonePermissions.shared.set(m, store.runtime ?? .cloud)
      }
    }
    // -OlaNewSession: the New Session chooser on screen (a screenshot).
    // -OlaProjects: made-up cloud projects in the home list (a fixture has no server to list them).
    if a.contains("-OlaProjects") { PhoneWhereState.shared.fixtureProjects() }
    // -OlaPowerOn <project>: that project's computer on (the dot filled); -OlaPowerAsk: the dot's
    // question up after two seconds, as a tap on it puts it up (screenshots, Dec 9).
    if let i = a.firstIndex(of: "-OlaPowerOn"), i + 1 < a.count { PhoneWhereState.shared.fixtureOn(a[i + 1]) }
    if a.contains("-OlaPowerAsk") {
      Task {
        try? await Task.sleep(nanoseconds: 2_000_000_000)
        let slug = store.config?.cloudProject ?? "pagoda"
        PhoneWhereState.shared.powerAsk = PowerAsk(slug: slug, turnOn: PhoneWhereState.shared.cloudOn[slug] == nil)
      }
    }
    if let i = a.firstIndex(of: "-OlaSwitchAfter"), i + 2 < a.count, let s = Double(a[i + 1]), let m = PhoneMode(rawValue: a[i + 2]) {
      Task {
        try? await Task.sleep(nanoseconds: UInt64(s * 1_000_000_000))
        PhoneWhereState.shared.choose(m, store: store)
      }
    }
  }
}
#endif

// MARK: the conversation, on paper

struct ConversationScreen: View {
  @Bindable var store: OlaStore
  var id: String
  @State private var draft = ""
  @State private var filesShown = false
  @State private var filesTab = PhoneFiles.Tab.files
  @State private var viewed: ViewedItem?
  /// "Add files" from the box's "+": the Files app's picker, or the photo library's.
  @State private var importing = false
  @State private var choosingPhotos = false

  /// A cloud project's one conversation is named after the project (OLA-598). A property of its own:
  /// written inside `body`, Xcode 26.3 gave up type-checking the whole chain.
  private var title: String {
    if store.oneConversation { return store.projectTitle }
    return store.selected?.title ?? "New session"
  }

  /// The cloud project on screen, as the list knows it (its role says what its "…" offers).
  private var project: CloudProject? {
    guard let slug = store.config?.cloudProject else { return nil }
    return PhoneWhereState.shared.projects.first { $0.slug == slug }
  }

  /// The cloud's "Lots of permissions" under the box: Settings' own switch (PhonePermissions).
  private var cloudLots: Binding<Bool> {
    let on = PhonePermissions.shared.mode(.cloud) == .lots
    return Binding(get: { on }, set: { v in Task { await PhonePermissions.shared.set(v ? .lots : .ask, .cloud) } })
  }

  var body: some View {
    VStack(spacing: 0) {
      ConnectionBar(store: store)
      ConversationPane(store: store, draft: $draft, columnWidth: 640, sidePadding: Space.l)
        .environment(\.cloudLots, cloudLots)
        .environment(\.addFiles, store.mayChangeFiles ? AddFiles(files: { importing = true }, photos: { choosingPhotos = true }) : nil)
    }
    // The chosen files go to the project, and the Files sheet shows them arriving.
    .phoneAddFiles(store, files: $importing, photos: $choosingPhotos) { filesShown = true }
    .background(Ola.paper)
    .navigationTitle(title)
    .navigationBarTitleDisplayMode(.inline)
    .toolbarBackground(Ola.paper, for: .navigationBar)
    .toolbarBackground(.visible, for: .navigationBar)
    .toolbar {
      // A cloud project: left of its name the orange dot while its computer is on, a hollow ring
      // while it is off; a tap asks, then turns it the other way (Bart, Dec 9). A Mac session keeps
      // only the dot while Ola works in it.
      ToolbarItem(placement: .principal) {
        HStack(spacing: Space.xs) {
          if let slug = store.config?.cloudProject {
            let place = PhoneWhereState.shared
            PowerDot(on: place.cloudOn[slug] != nil, working: place.cloudOn[slug] == true || !store.running.isEmpty,
                     mayChange: !store.readOnly, busy: place.powerBusy == slug) {
              place.powerAsk = PowerAsk(slug: slug, turnOn: place.cloudOn[slug] == nil)
            }
          } else if let id = store.selectedID, store.running.contains(id) {
            OnDot(working: true, size: 8)
          }
          Text(title).font(.headline).foregroundStyle(Ola.ink).lineLimit(1)
        }
      }
      PlainBarItem {
        Button { filesShown = true } label: { Image(systemName: "folder").foregroundStyle(Ola.ink) }.accessibilityLabel("Files")
      }
    }
    // Words typed in the home screen's box: sent once this conversation can take them.
    .task {
      guard let text = PhoneSend.shared.take() else { return }
      try? await Task.sleep(nanoseconds: 400_000_000)
      for _ in 0..<120 where store.connection != .open { try? await Task.sleep(nanoseconds: 500_000_000) }
      guard store.connection == .open else { draft = text; return }
      await store.send(text)
    }
    .onAppear {
      #if DEBUG
      let a = ProcessInfo.processInfo.arguments
      if let i = a.firstIndex(of: "-OlaFiles"), i + 2 < a.count, let s = Double(a[i + 1]) {
        filesTab = a[i + 2] == "made" ? .made : .files
        Task { try? await Task.sleep(nanoseconds: UInt64(s * 1_000_000_000)); filesShown = true }
      }
      #endif
      if !id.isEmpty, store.selectedID != id { store.selectedID = id }
      store.onView = { item in
        if item.kind == .page { PhoneOpen.page(item.target, store: store) { _ in viewed = ViewedItem(item: item) } } else { viewed = ViewedItem(item: item) }
      }
      store.onFiles = { filesShown = true }
      PhonePushState.shared.setViewing(store.selectedID)
    }
    .onDisappear { PhonePushState.shared.setViewing(nil) }
    .toolbar(.hidden, for: .tabBar)
    // Haptics where an iPhone app has them: an answer to an approval, a run done.
    .sensoryFeedback(.success, trigger: store.conversation?.turns.last?.status == .done)
    .sensoryFeedback(.selection, trigger: store.conversation?.turns.count)
    .onChange(of: store.selectedID) { _, id in PhonePushState.shared.setViewing(id) }
    .sheet(item: $viewed) { v in ResultViewer(store: store, item: v.item) }
    .sensoryFeedback(.warning, trigger: store.conversation?.approval?.id) { _, new in new != nil }
    .sheet(isPresented: $filesShown) { PhoneFiles(store: store, tab: filesTab) }
  }
}

struct PhoneFiles: View {
  var store: OlaStore
  /// A cloud project's sheet has two views, as the website's: its files, and what Ola made.
  enum Tab: String { case files, made }
  @State private var tab: Tab
  @State private var preview: URL?
  @State private var page: String?
  @State private var folder = ""
  /// The page whose publish sheet is open.
  @State private var publishing: String?
  @Environment(\.openURL) private var openURL

  init(store: OlaStore, tab: Tab = .files) {
    self.store = store
    _tab = State(initialValue: tab)
  }

  var cloud: Bool { store.config?.account == true }
  var showsMade: Bool { cloud && tab == .made }
  @State private var importing = false
  @State private var choosingPhotos = false
  /// The file whose Delete waits for the person's yes.
  @State private var deleting: FileEntry?

  var body: some View {
    NavigationStack {
      list(folder: "")
        .navigationDestination(for: FileEntry.self) { f in list(folder: f.path) }
    }
    // A system sheet: half height first, pulled up for the rest (build 54).
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
    .presentationBackground(Ola.paper)
    .tint(Ola.action)
    // Delete, with the website's words: the path, what it means, and Keep it.
    .confirmationDialog(CloudFiles.deleteTitle(deleting?.path ?? ""), isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
      if let f = deleting {
        Button(CloudFiles.deleteButton(f.path), role: .destructive) { Task { await store.deleteFile(f.path) } }
        Button(CloudFiles.keep, role: .cancel) {}
      }
    } message: {
      Text(CloudFiles.deleteNotice)
    }
    .phoneAddFiles(store, files: $importing, photos: $choosingPhotos) {}
    .replaceFileAlert(store)
    .quickLookPreview($preview)
    .sheet(item: Binding(get: { page.map { PagePath(path: $0) } }, set: { page = $0?.path })) { p in
      NavigationStack { PageView(store: store, path: p.path).ignoresSafeArea(edges: .bottom).navigationTitle((p.path as NSString).lastPathComponent).navigationBarTitleDisplayMode(.inline) }
    }
    .sheet(item: Binding(get: { publishing.map { PagePath(path: $0) } }, set: { publishing = $0?.path })) { p in
      PublishSheet(store: store, page: p.path) { publishing = nil }
    }
  }

  /// One folder's list; the top one carries the Files | Made by Ola switch in the bar when the
  /// project is in the cloud. A folder opens as a pushed list with the system back button.
  func list(folder: String) -> some View {
    let made = cloud && folder.isEmpty && tab == .made
    return List {
      if made {
        PhoneMadeRows(store: store, open: openThing, publish: { publishing = $0 })
      } else {
        files(folder)
      }
    }
    .listStyle(.plain)
    .listSectionSeparator(.hidden)
    .scrollContentBackground(.hidden)
    .background(Ola.paper)
    .navigationTitle(made ? MadeWords.tab : folder.isEmpty ? "Files" : FileEntry(path: folder, isDirectory: true).name)
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      if cloud, folder.isEmpty {
        ToolbarItem(placement: .principal) {
          Picker("Show", selection: $tab) {
            Text("Files").tag(Tab.files)
            Text(MadeWords.tab).tag(Tab.made)
          }
          .pickerStyle(.segmented)
          .fixedSize()
        }
      }
      if store.mayChangeFiles, !made {
        PlainBarItem(placement: .topBarTrailing) {
          Menu {
            Button("Files", systemImage: "folder") { importing = true }
            Button("Photos", systemImage: "photo") { choosingPhotos = true }
          } label: { Image(systemName: "plus").foregroundStyle(Ola.ink) }
          .accessibilityLabel("Add files")
          .disabled(store.uploading != nil)
        }
      }
    }
    .task { if !made { await store.loadFiles(folder) } }
    // What Ola made is read when it is shown (a look: it never turns the computer on).
    .task(id: made) { if made { await store.loadMade() } }
    .refreshable { if made { await store.loadMade() } else { await store.loadFiles(folder) } }
  }

  @ViewBuilder func files(_ folder: String) -> some View {
    if folder.isEmpty, FilesActivity.shown(store) {
      FilesActivity(store: store).listRowBackground(Ola.paper)
    }
    if store.files[folder]?.isEmpty == true, !FilesActivity.shown(store) {
      Text(folder.isEmpty ? "No files yet." : "This folder is empty.").font(PhoneType.body).foregroundStyle(Ola.ink3)
        .listRowBackground(Ola.paper).listRowSeparator(.hidden)
    } else if store.files[folder] == nil {
      ProgressView().frame(maxWidth: .infinity).listRowBackground(Ola.paper).listRowSeparator(.hidden)
    }
    ForEach(store.files[folder] ?? []) { f in
      Group {
        if f.isDirectory {
          NavigationLink(value: f) { PhoneFileRow(name: f.name, symbol: "folder.fill", folder: true) }
        } else {
          Button {
            if f.name.hasSuffix(".html") { PhoneOpen.page(f.path, store: store) { page = $0 } } else { open(f) }
          } label: { PhoneFileRow(name: f.name, symbol: PhoneFileRow.symbol(f.name), folder: false) }
        }
      }
      .listRowBackground(Ola.paper)
      .listRowSeparatorTint(Ola.rule)
      .listRowSeparator(f.id == store.files[folder]?.first?.id ? .hidden : .automatic, edges: .top)
      .swipeActions {
        if store.mayChangeFiles, !f.isDirectory { Button("Delete", role: .destructive) { deleting = f } }
      }
      .contextMenu {
        if store.mayChangeFiles, !f.isDirectory { Button("Delete", systemImage: "trash", role: .destructive) { deleting = f } }
      }
    }
  }

  /// A thing Ola made opens as a file does here: a page as a page, anything else in Quick Look.
  func openThing(_ path: String) {
    if path.lowercased().hasSuffix(".html") || path.lowercased().hasSuffix(".htm") { PhoneOpen.page(path, store: store) { page = $0 } } else { open(FileEntry(path: path, isDirectory: false)) }
  }

  func open(_ f: FileEntry) {
    Task {
      guard let data = try? await store.read(f.path) else { return }
      let url = FileManager.default.temporaryDirectory.appendingPathComponent("ola-files").appendingPathComponent(f.path)
      try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
      try? data.write(to: url)
      preview = url
    }
  }
}

/// What Ola made, by kind, then what it downloaded and the links elsewhere (the website's Artifacts).
/// A tap opens it; the owner's Publish is a swipe on a page, and in its menu.
struct PhoneMadeRows: View {
  var store: OlaStore
  var open: (String) -> Void
  var publish: (String) -> Void
  @Environment(\.openURL) private var openURL

  var mayPublish: Bool { store.site?.offersPublish == true }

  var body: some View {
    if let m = store.made {
      ForEach(m.groups) { g in
        Section { ForEach(g.things) { t in row(t) } } header: { PhoneHeader(text: g.title) }
      }
      if m.things.isEmpty { Text(MadeWords.nothing).font(PhoneType.body).foregroundStyle(Ola.ink3).listRowBackground(Ola.paper).listRowSeparator(.hidden) }
      if !m.sources.isEmpty {
        Section { ForEach(m.sources) { t in row(t) } } header: { PhoneHeader(text: MadeWords.sources) }
      }
      if !m.links.isEmpty {
        Section {
          ForEach(m.links) { l in
            Button { openURL(l.url) } label: {
              PhoneFileRow(name: l.label, symbol: "link", folder: false, detail: [MadeWords.shortAddress(l.url), l.note].compactMap { $0 }.joined(separator: " · "))
            }
            .listRowBackground(Ola.paper)
            .listRowSeparatorTint(Ola.rule)
          }
        } header: { PhoneHeader(text: MadeWords.elsewhere) }
      }
    } else if let p = store.madeProblem {
      Text(p).font(PhoneType.body).foregroundStyle(Ola.vermilionText).listRowBackground(Ola.paper).listRowSeparator(.hidden)
    } else {
      ProgressView().frame(maxWidth: .infinity).listRowBackground(Color.clear).listRowSeparator(.hidden)
    }
  }

  func row(_ t: MadeThing) -> some View {
    let address = store.site?.address(of: t.file, copies: t.copies)
    return Button { if let f = t.file { open(f) } } label: {
      PhoneFileRow(name: t.title, symbol: MadeIcons.of(t.kind), folder: false, detail: madeLine(t, site: store.site))
    }
    .listRowBackground(Ola.paper)
    .listRowSeparatorTint(Ola.rule)
    .swipeActions {
      if mayPublish, t.publishable, let f = t.file { Button(address == nil ? MadeWords.publish : MadeWords.published) { publish(f) }.tint(Ola.action) }
    }
    .contextMenu {
      if let f = t.file { Button(MadeWords.open, systemImage: "doc") { open(f) } }
      if mayPublish, t.publishable, let f = t.file { Button(address == nil ? MadeWords.publish : MadeWords.published, systemImage: "globe") { publish(f) } }
      if let address {
        Button(PublishWords.copy, systemImage: "doc.on.doc") { Pasteboard.copy(address) }
        Button("Open \(MadeWords.short(address))", systemImage: "safari") { if let u = URL(string: address) { openURL(u) } }
      }
    }
  }
}

/// One row of the Files sheet: a symbol in the accent's quiet tone, the name, an optional second line.
struct PhoneFileRow: View {
  var name: String
  var symbol: String
  var folder: Bool
  var detail: String? = nil
  @ScaledMetric(relativeTo: .body) private var icon: CGFloat = 28

  var body: some View {
    HStack(spacing: Space.m) {
      Image(systemName: symbol)
        .font(.system(size: 17))
        .foregroundStyle(folder ? Ola.action : Ola.ink2)
        .frame(width: icon)
      VStack(alignment: .leading, spacing: 2) {
        Text(name).font(PhoneType.body).foregroundStyle(Ola.ink).lineLimit(1).truncationMode(.middle)
        if let detail, !detail.isEmpty {
          Text(detail).font(PhoneType.second).foregroundStyle(Ola.ink2).lineLimit(2)
        }
      }
      Spacer(minLength: 0)
    }
    .frame(minHeight: 44)
    .contentShape(Rectangle())
  }

  /// A symbol for a file by its ending.
  static func symbol(_ name: String) -> String {
    switch (name as NSString).pathExtension.lowercased() {
    case "html", "htm": "globe"
    case "png", "jpg", "jpeg", "gif", "heic", "webp", "svg": "photo"
    case "csv", "xlsx", "xls", "tsv", "numbers": "tablecells"
    case "pdf": "doc.richtext"
    case "md", "txt", "rtf", "docx", "doc": "doc.text"
    case "py", "js", "ts", "json", "sh", "swift", "css", "mjs": "chevron.left.forwardslash.chevron.right"
    case "mp3", "wav", "m4a": "waveform"
    case "mp4", "mov": "film"
    case "zip": "doc.zipper"
    default: "doc"
    }
  }
}

/// A page in a cloud project with the apps domain opens at its own address in the default browser,
/// already let in (OLA-579: an app with a sign-up keeps its own cookies there); else in the app.
@MainActor
enum PhoneOpen {
  static func page(_ path: String, store: OlaStore, inApp: @escaping (String) -> Void) {
    guard store.runtime == .cloud else { return inApp(path) }
    Task {
      if let u = await store.appLink(path) { await UIApplication.shared.open(u) } else { inApp(path) }
    }
  }
}


/// "Add files" on the iPhone: the Files app's picker and the photo library's, each choice sent to the
/// cloud project (`OlaStore.upload`). A photo becomes a file named for when it was picked; one the
/// phone keeps as HEIC goes as JPEG, which every program on the project's computer reads.
struct PhoneAddFiles: ViewModifier {
  var store: OlaStore
  @Binding var files: Bool
  @Binding var photos: Bool
  var then: () -> Void
  @State private var picked: [PhotosPickerItem] = []

  func body(content: Content) -> some View {
    content
      .fileImporter(isPresented: $files, allowedContentTypes: [.item], allowsMultipleSelection: true) { r in
        guard case .success(let urls) = r, !urls.isEmpty else { return }
        then()
        Task { await store.upload(urls) }
      }
      .photosPicker(isPresented: $photos, selection: $picked, matching: .images)
      .onChange(of: picked) { _, items in
        guard !items.isEmpty else { return }
        picked = []
        then()
        Task {
          let urls = await Self.files(items)
          if urls.count < items.count { store.filesProblem = "A photo could not be read from the library." }
          await store.upload(urls)
        }
      }
  }

  /// Each photo as a file in this app's temporary folder.
  static func files(_ items: [PhotosPickerItem]) async -> [URL] {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("ola-uploads", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd 'at' HH.mm.ss"
    let stamp = f.string(from: .now)
    var out: [URL] = []
    for (i, item) in items.enumerated() {
      guard var data = try? await item.loadTransferable(type: Data.self) else { continue }
      let type = item.supportedContentTypes.first
      var ext = type?.preferredFilenameExtension ?? "jpg"
      if let type, !type.conforms(to: .jpeg), !type.conforms(to: .png), !type.conforms(to: .gif), let jpeg = UIImage(data: data)?.jpegData(compressionQuality: 0.9) {
        data = jpeg
        ext = "jpg"
      }
      let url = dir.appendingPathComponent("Photo \(stamp)\(items.count > 1 ? " \(i + 1)" : "").\(ext)")
      guard (try? data.write(to: url)) != nil else { continue }
      out.append(url)
    }
    return out
  }
}

extension View {
  func phoneAddFiles(_ store: OlaStore, files: Binding<Bool>, photos: Binding<Bool>, then: @escaping () -> Void) -> some View {
    modifier(PhoneAddFiles(store: store, files: files, photos: photos, then: then))
  }
}

/// "Try again with" and the box's choice on the iPhone, in a cloud project: the same models the Mac
/// offers there (WhereOlaWorks.refreshCloudHosted), as the project's app server answers. Claude runs
/// only on a Mac, so the phone's list is Ola, the hosted open model and its picked choices. Asking is a
/// look: it never turns the project's computer on.
@MainActor
enum PhoneChoices {
  static func refresh(_ s: OlaStore) async {
    guard s.config?.account == true else {
      if s.offersEveryChoice {
        s.offersEveryChoice = false
        s.hosted = HostedStatus(unavailable: HostedStatus.notSetUp)
        s.nextChoice = .ola
      }
      return
    }
    // The store may still be connecting: asked again for up to half a minute.
    for attempt in 0..<10 {
      if attempt > 0 { try? await Task.sleep(nanoseconds: 3_000_000_000) }
      guard !Task.isCancelled else { return }
      guard let j = await s.cloudFallback() else { continue }
      s.hosted = HostedStatus.from(fallback: j)
      s.hostedOn = false
      s.offersEveryChoice = true
      if !s.nextOnly, !s.choices.contains(s.nextChoice) { s.nextChoice = .ola }
      return
    }
  }
}
