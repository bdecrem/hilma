import OlaKit
import SafariServices
import SwiftUI

/// The phone app after pairing: Sessions, Settings, and Kit for an admin.
/// Two shapes were drawn (`-OlaLayout tabs|gear`): a tab bar, or Settings behind a gear on Sessions.
@MainActor
@Observable
final class AdminState {
  static let shared = AdminState()
  var token: AdminToken?
  var links: [AdminLink] = []

  init() {
    if ProcessInfo.processInfo.arguments.contains("-OlaAdminFixture") {
      // Screenshots: a made-up admin (never a real token).
      token = AdminToken("olaapp.bart.\(Int(Date().timeIntervalSince1970) + 86400).FIXTUREFIXTUREFIXTUREFIXTUREFIXTUREFIXTUREXX")
      links = [AdminLink(name: "Leave a note", what: "Say what you want done. Kit reads it in a minute or two.", href: URL(string: "https://example.com")!),
               AdminLink(name: "Talk it through", what: "An open conversation, out loud.", href: URL(string: "https://example.com")!),
               AdminLink(name: "Answer my questions", what: "A short check-in, about five minutes.", href: URL(string: "https://example.com")!)]
    } else {
      token = AdminAuth.load()
    }
  }
  var problem: String?
  var signedIn: Bool { token.map { !$0.expired() } ?? false }

  func refresh() async {
    guard !ProcessInfo.processInfo.arguments.contains("-OlaAdminFixture") else { return }
    if !signedIn { await viaOla() }
    guard let t = token else { return }
    do { links = try await AdminAuth.check(t) } catch let e as AdminAuth.Failure {
      if case .refused = e {
        signOut()
        await viaOla()
        if token == nil { problem = "Sign in again." }
      }
    } catch {}
  }

  /// An admin signed in to Ola needs no second sign-in (OLA-151; Bart, 2026-11-18: "user bart is an
  /// admin user and i want to see the voice chat tab"). Quiet for everyone else.
  func viaOla() async {
    guard let s = AccountKeeper.session, let (t, l) = try? await AdminAuth.signIn(ola: s) else { return }
    AdminAuth.save(t)
    token = t
    links = l
    problem = nil
  }

  func signIn(_ name: String, _ password: String) async -> Bool {
    problem = nil
    do {
      let (t, l) = try await AdminAuth.signIn(name: name, password: password)
      AdminAuth.save(t)
      token = t
      links = l
      return true
    } catch {
      problem = (error as? LocalizedError)?.errorDescription ?? "That did not work."
      return false
    }
  }

  func signOut() {
    AdminAuth.signOut()
    token = nil
    links = []
  }
}

/// What the home screen's box starts (build 54: the box replaced "+" and the pencil): a new project
/// (an admin, as "+" was: made at once, named by its first request), the open cloud project's
/// conversation, or a new session on the Mac. Remembered as the next default.
enum StartIn: String, CaseIterable, Identifiable {
  case newProject, cloud, mac
  var id: String { rawValue }
  static let key = "ola.phone.startIn"
}

/// The words typed in the home screen's box, sent once the conversation they started is open.
@MainActor
@Observable
final class PhoneSend {
  static let shared = PhoneSend()
  var pending: String?
  func take() -> String? { defer { pending = nil }; return pending }
}

/// The phone app after pairing or signing in (build 54): one screen, no tab bar. The list is the
/// home; Settings is a sheet behind the gear; Voice Chat (Kit, the admin's) is the waveform beside
/// it, full screen.
struct PhoneShell: View {
  @Bindable var store: OlaStore
  @Binding var path: [String]
  @Bindable private var admin = AdminState.shared
  @State private var settingsShown = false
  @State private var voiceShown = false
  /// The phone follows the system's appearance unless Settings says otherwise.
  @AppStorage("ola.appearance") private var appearance = "system"

  var body: some View {
    NavigationStack(path: $path) {
      SessionsHome(store: store, settings: { settingsShown = true }, voice: admin.signedIn ? { voiceShown = true } : nil) { path = [$0] }
        .navigationDestination(for: String.self) { id in ConversationScreen(store: store, id: id) }
    }
    .tint(Ola.blue)
    .preferredColorScheme(appearance == "light" ? .light : appearance == "dark" ? .dark : nil)
    // A deleted project that was on screen: back to the list.
    .phoneProjectDialogs(store: store) { path = [] }
    .sheet(isPresented: $settingsShown) {
      NavigationStack {
        SettingsScreen(store: store)
          // Switches in the navy, not the pale text blue (build 54: Bart's "pale lavender switch").
          .toggleStyle(SwitchToggleStyle(tint: Ola.action))
          .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { settingsShown = false } } }
      }
      .tint(Ola.blue)
      .preferredColorScheme(appearance == "light" ? .light : appearance == "dark" ? .dark : nil)
    }
    // Kit's voice, as the Voice Chat tab had it (admins only, OLA-151), now full screen.
    .fullScreenCover(isPresented: $voiceShown) {
      NavigationStack {
        KitRootView()
          .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { voiceShown = false } } }
      }
      .tint(Ola.blue)
      .preferredColorScheme(appearance == "light" ? .light : appearance == "dark" ? .dark : nil)
    }
    .onChange(of: admin.signedIn) { _, on in if !on { voiceShown = false } }
    .task { await admin.refresh() }
    .onAppear {
      // `-OlaTab settings|kit`: that screen open at launch (screenshots).
      let a = ProcessInfo.processInfo.arguments
      if let i = a.firstIndex(of: "-OlaTab"), i + 1 < a.count {
        if a[i + 1] == "settings" { settingsShown = true }
        if a[i + 1] == "kit" { Task { try? await Task.sleep(nanoseconds: 800_000_000); if admin.signedIn { voiceShown = true } } }
      }
    }
  }
}

// MARK: Sessions, the home

/// One runtime's sessions in the list (OLA-143: the list says which runtime each session is on).
struct PhoneRuntimeSection: Identifiable {
  let runtime: Runtime
  let store: OlaStore
  var id: Runtime { runtime }
}

/// One row of the home list: a cloud project (its one conversation) or a session on the Mac.
struct HomeItem: Identifiable {
  enum Kind { case project(CloudProject), session(SessionInfo) }
  var kind: Kind
  var runtime: Runtime
  var store: OlaStore
  var title: String
  var preview: String?
  var date: Date?
  var working: Bool
  var needsYou: Bool
  var waiting: String?
  var unseen: Bool
  var id: String {
    switch kind {
    case .project(let p): "p:\(p.slug)"
    case .session(let s): "\(runtime.rawValue):\(s.id)"
    }
  }
}

struct SessionsHome: View {
  @Bindable var store: OlaStore
  var settings: () -> Void
  /// Voice Chat, for an admin (nil: not shown).
  var voice: (() -> Void)?
  var open: (String) -> Void
  @State private var query = ""
  @State private var renaming: SessionInfo?
  @State private var newTitle = ""
  @State private var deleting: SessionInfo?
  /// The store a rename or a delete is for (a session of either runtime).
  @State private var target: OlaStore?
  /// What is typed in the home screen's box.
  @State private var draft = ""
  @AppStorage(StartIn.key) private var startInSaved = ""
  /// A tap on a place's header hides or shows that place's rows (OLA-167).
  @AppStorage("ola.sessions.hidden.cloud") private var cloudHidden = false
  @AppStorage("ola.sessions.hidden.local") private var localHidden = false
  func hidden(_ r: Runtime) -> Bool { r == .cloud ? cloudHidden : localHidden }
  func toggle(_ r: Runtime) { if r == .cloud { cloudHidden.toggle() } else { localHidden.toggle() } }
  /// Checks only: `-OlaToggleRuntime local` toggles that header once at launch, through the same
  /// `toggle` a tap calls (the simulator has no tap), so a relaunch shows the kept state.
  static var toggledAtLaunch = false
  func toggleFromLaunchArguments() {
    let a = ProcessInfo.processInfo.arguments
    guard !Self.toggledAtLaunch, let i = a.firstIndex(of: "-OlaToggleRuntime"), i + 1 < a.count, let r = Runtime(rawValue: a[i + 1]) else { return }
    Self.toggledAtLaunch = true
    toggle(r)
  }
  @Bindable private var place = PhoneWhereState.shared

  /// The runtimes that are set up, cloud first, each with the store holding its sessions now.
  var sections: [PhoneRuntimeSection] {
    Runtime.allCases.compactMap { r in
      guard let s = place.store(r, store), s.config != nil else { return nil }
      return PhoneRuntimeSection(runtime: r, store: s)
    }
  }

  /// Both places set up: the list is grouped by place; one place: by day.
  var byPlace: Bool { sections.count > 1 }

  func placeName(_ r: Runtime) -> String { r == .cloud ? "Projects" : "On your Mac" }

  func matches(_ text: String...) -> Bool {
    let q = query.trimmingCharacters(in: .whitespaces).lowercased()
    return q.isEmpty || text.contains { $0.lowercased().contains(q) }
  }

  /// The cloud is listed by project (as the Mac's sidebar and the website's column) once the server
  /// has said which are the person's; until then, the open project's one conversation.
  func byProject(_ r: Runtime) -> Bool { r == .cloud && !place.projects.isEmpty }

  func items(_ sec: PhoneRuntimeSection) -> [HomeItem] {
    let r = sec.runtime, st = sec.store
    if byProject(r) {
      let openSlug = place.openSlug(store)
      return place.projects.compactMap { p in
        let isOpen = p.slug == openSlug
        let preview = isOpen ? st.projectConversation.flatMap { st.previews[$0] } : nil
        guard matches(p.name, preview ?? "") else { return nil }
        let needs = isOpen && st.sessions.contains { st.needsYou($0.id) }
        return HomeItem(kind: .project(p), runtime: r, store: st, title: p.name, preview: preview, date: p.changedAt,
                        working: place.cloudOn[p.slug] == true || (isOpen && !st.running.isEmpty), needsYou: needs,
                        waiting: needs ? st.sessions.lazy.compactMap { st.waitingWords($0.id) }.first : nil, unseen: false)
      }
    }
    // A cloud project is one conversation (OLA-598): one row, named after the project.
    let list = st.oneConversation ? st.sessions.filter { $0.id == st.projectConversation }.map { SessionInfo(id: $0.id, title: st.projectTitle, created: $0.created, updated: $0.updated) } : st.sessions
    return list.compactMap { s in
      guard matches(s.title, st.previews[s.id] ?? "") else { return nil }
      return HomeItem(kind: .session(s), runtime: r, store: st, title: s.title, preview: st.previews[s.id], date: s.updated,
                      working: st.running.contains(s.id), needsYou: st.needsYou(s.id), waiting: st.waitingWords(s.id), unseen: st.unseen.contains(s.id))
    }
  }

  var allItems: [HomeItem] { sections.flatMap { items($0) } }

  var allEmpty: Bool { sections.allSatisfy { $0.store.sessions.isEmpty } && place.projects.isEmpty && !place.makingProject }

  /// A tap on a project: its conversation. The one on screen opens as it is.
  func openProject(_ p: CloudProject, in st: OlaStore) {
    if place.openSlug(store) != p.slug || st !== store { place.openProject(p.slug, store: store) }
    open(store.projectConversation ?? "")
  }

  /// A session of the runtime on screen opens as it is; one of the other runtime brings that
  /// runtime on screen first.
  func open(_ item: HomeItem) {
    switch item.kind {
    case .project(let p): openProject(p, in: item.store)
    case .session(let s):
      if item.store !== store { place.open(item.runtime, id: s.id, store: store) }
      open(s.id)
    }
  }

  var body: some View {
    List {
      if byPlace {
        ForEach(sections) { sec in
          Section {
            if !hidden(sec.runtime) {
              problemRow(sec)
              ForEach(items(sec)) { row($0) }
              if sec.runtime == .cloud { making }
              if sec.store.sessions.isEmpty, !byProject(sec.runtime), !quiet(sec.store), sec.store.connection != .open || sec.runtime == .local {
                Text(emptyLine(sec.runtime, sec.store)).font(PhoneType.second).foregroundStyle(Ola.ink2).listRowBackground(Ola.paper)
              }
            }
          } header: { placeHeader(sec) }
        }
      } else {
        // One place: its trouble first, then the rows by day.
        ForEach(sections) { problemRow($0) }
        making
        let all = allItems
        ForEach(DayGroup.allCases) { g in
          let rows = all.filter { DayGroup.of($0.date ?? .distantPast) == g }
          if !rows.isEmpty {
            Section { ForEach(rows) { row($0) } } header: { PhoneHeader(text: g.title) }
          }
        }
      }
    }
    .listStyle(.plain)
    .listSectionSeparator(.hidden)
    .scrollContentBackground(.hidden)
    .background(Ola.paper)
    .environment(\.defaultMinListRowHeight, 44)
    .onAppear { toggleFromLaunchArguments() }
    .overlay {
      if allEmpty {
        switch store.connection {
        case .connecting: ProgressView()
        // Signed in, with no project to show and none to make: the server's one sentence.
        case .notSetUp where PhoneWhere.signedIn && !place.makingProject && !place.mayMakeProjects:
          Text(OlaCloud.noProject).font(PhoneType.second).foregroundStyle(Ola.ink2).multilineTextAlignment(.center).padding(Space.xxl)
        default: EmptyView()
        }
      } else if !query.isEmpty, allItems.isEmpty {
        ContentUnavailableView.search(text: query)
      }
    }
    .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Search")
    .refreshable { await refreshAll() }
    .navigationTitle("Ola")
    .navigationBarTitleDisplayMode(.large)
    .toolbar { homeToolbar }
    // The request box, pinned: typing and sending starts a new conversation and opens it.
    .safeAreaInset(edge: .bottom, spacing: 0) {
      PhoneComposer(text: $draft, placeholder: placeholder, running: false, enabled: startIn != nil && !place.makingProject, send: start, stop: {}) { startMenu }
        .padding(.horizontal, Space.m).padding(.top, Space.s).padding(.bottom, Space.s)
        .background(Ola.paper)
    }
    .alert("Rename", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
      TextField("Name", text: $newTitle)
      Button("Rename") { if let s = renaming { Task { await (target ?? store).rename(s.id, to: newTitle) } } }
      Button("Cancel", role: .cancel) {}
    }
    .confirmationDialog("Delete \u{201C}\(deleting?.title ?? "")\u{201D}?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
      Button("Delete", role: .destructive) { if let s = deleting { Task { await (target ?? store).delete(s.id) } } }
    } message: {
      Text("This deletes it on your Mac too. Files stay.")
    }
  }

  @ToolbarContentBuilder var homeToolbar: some ToolbarContent {
    if let voice {
      PlainBarItem {
        Button(action: voice) { Image(systemName: "waveform").foregroundStyle(Ola.ink) }.accessibilityLabel("Voice Chat")
      }
    }
    PlainBarItem {
      Button(action: settings) { Image(systemName: "gearshape").foregroundStyle(Ola.ink) }.accessibilityLabel("Settings")
    }
  }

  // MARK: the box's place

  /// What the box can start now, in the order the "+" menu lists them.
  var startChoices: [StartIn] {
    var l: [StartIn] = []
    let cloud = place.fixture ? sections.contains { $0.runtime == .cloud } : PhoneWhere.signedIn
    if cloud, place.mayMakeProjects { l.append(.newProject) }
    if cloud, place.openSlug(store) != nil || !place.mayMakeProjects { l.append(.cloud) }
    if place.fixture ? sections.contains { $0.runtime == .local } : PhoneWhere.paired { l.append(.mac) }
    return l
  }

  /// The remembered choice while it is still on offer; else a new project for an admin, else the
  /// place last used.
  var startIn: StartIn? {
    let l = startChoices
    if let s = StartIn(rawValue: startInSaved), l.contains(s) { return s }
    if l.contains(.newProject) { return .newProject }
    let last: StartIn = place.defaultRuntime == .local ? .mac : .cloud
    return l.contains(last) ? last : l.first
  }

  var openProjectName: String {
    guard let slug = place.openSlug(store) else { return "Ola" }
    return place.projects.first { $0.slug == slug }?.name ?? OlaCloud.names[slug] ?? store.projectTitle
  }

  func choiceTitle(_ c: StartIn) -> String {
    switch c {
    case .newProject: "New project"
    case .cloud: "Ola account"
    case .mac: "Your Mac"
    }
  }

  var placeholder: String {
    switch startIn {
    case .newProject?: "Start a new project"
    case .cloud?: place.openSlug(store) == nil ? "Ask Ola" : "Ask in \(openProjectName)"
    case .mac?: "Ask Ola on your Mac"
    case nil: "Ask Ola"
    }
  }

  @ViewBuilder var startMenu: some View {
    let l = startChoices
    if l.isEmpty {
      Button("Sign In to Ola\u{2026}") { place.setup = .machine }
      Button("Pair with a Mac\u{2026}") { place.setup = .mac }
    } else {
      Section("Start in") {
        ForEach(l) { c in
          Button { startInSaved = c.rawValue } label: {
            if startIn == c { Label(choiceTitle(c), systemImage: "checkmark") } else { Text(choiceTitle(c)) }
            if c == .cloud, place.openSlug(store) != nil { Text(openProjectName) }
          }
        }
      }
    }
  }

  /// The box's Send: the conversation it starts opens, and the words go once it is ready.
  func start() {
    let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty, let s = startIn else { return }
    draft = ""
    switch s {
    case .newProject:
      Task {
        if await place.newProject(store: store) { PhoneSend.shared.pending = text; open("") } else { draft = text }
      }
    case .cloud, .mac:
      let r: Runtime = s == .mac ? .local : .cloud
      place.startSession(r, store: store)
      PhoneSend.shared.pending = text
      open(r == .cloud ? store.projectConversation ?? "" : "")
    }
  }

  // MARK: rows

  func row(_ item: HomeItem) -> some View {
    Button { open(item) } label: {
      HomeRow(item: item)
    }
    .listRowBackground(Ola.paper)
    .listRowSeparatorTint(Ola.rule)
    .listRowInsets(EdgeInsets(top: Space.m, leading: Space.l, bottom: Space.m, trailing: Space.l))
    .task(id: item.id) { if case .session(let s) = item.kind { await item.store.loadPreview(s.id) } else if case .project(let p) = item.kind, p.slug == place.openSlug(store), let id = item.store.projectConversation { await item.store.loadPreview(id) } }
    .swipeActions { swipe(item) }
    .contextMenu { menu(item) }
  }

  @ViewBuilder func swipe(_ item: HomeItem) -> some View {
    switch item.kind {
    case .project(let p):
      if p.role == "owner" {
        Button("Delete", systemImage: "trash") { place.deletingProject = p }.tint(Ola.vermilion)
        Button("Rename", systemImage: "pencil") { place.renamingProject = p }.tint(Ola.ink3)
      }
    case .session(let s):
      // A cloud session stays in its project, as on the website (OLA-150): no Delete there.
      // Nor renamed: a cloud project is one conversation, not sessions of its own (OLA-598).
      if item.runtime != .cloud, !item.store.oneConversation { Button("Delete", systemImage: "trash") { target = item.store; deleting = s }.tint(Ola.vermilion) }
      if !item.store.oneConversation { Button("Rename", systemImage: "pencil") { target = item.store; newTitle = s.title; renaming = s }.tint(Ola.ink3) }
    }
  }

  @ViewBuilder func menu(_ item: HomeItem) -> some View {
    switch item.kind {
    case .project(let p): PhoneProjectMenu(project: p)
    case .session(let s):
      if !item.store.oneConversation { Button("Rename", systemImage: "pencil") { target = item.store; newTitle = s.title; renaming = s } }
      if item.runtime != .cloud, !item.store.oneConversation { Button("Delete", systemImage: "trash", role: .destructive) { target = item.store; deleting = s } }
    }
  }

  @ViewBuilder var making: some View {
    if place.makingProject {
      HStack(spacing: Space.m) { ProgressView(); Text("Making a new project").foregroundStyle(Ola.ink2) }
        .font(PhoneType.second).listRowBackground(Ola.paper)
    }
  }

  /// A place that does not answer says so in its own rows, and only there.
  @ViewBuilder func problemRow(_ sec: PhoneRuntimeSection) -> some View {
    if case .lost = sec.store.connection { NotReachable(store: sec.store, runtime: sec.runtime).listRowBackground(Ola.paper) }
    else if sec.store.connection == .refused, sec.runtime == .cloud { SignedOutRow(store: sec.store).listRowBackground(Ola.paper) }
  }

  func placeHeader(_ sec: PhoneRuntimeSection) -> some View {
    let r = sec.runtime
    return HStack(spacing: Space.xs) {
      PhoneHeader(text: placeName(r))
      Spacer(minLength: Space.xs)
      if hidden(r) { Text("\(items(sec).count)").font(PhoneType.small).foregroundStyle(Ola.ink3).monospacedDigit() }
      Image(systemName: "chevron.down").font(.caption2.weight(.semibold)).foregroundStyle(Ola.ink3).rotationEffect(.degrees(hidden(r) ? -90 : 0))
    }
    // The whole header is the target, at least 44 points high (OLA-222).
    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
    .contentShape(Rectangle())
    .onTapGesture { withAnimation { toggle(r) } }
    .accessibilityElement(children: .ignore)
    .accessibilityAddTraits(.isButton)
    .accessibilityLabel(placeName(r))
    .accessibilityValue(hidden(r) ? "collapsed" : "expanded")
    .accessibilityAction { toggle(r) }
  }

  /// The section already says it does not answer (NotReachable, SignedOutRow).
  func quiet(_ st: OlaStore) -> Bool {
    if case .lost = st.connection { return true }
    return st.connection == .refused && st.runtime == .cloud
  }

  /// Pull to refresh: each runtime on its own, so a Mac that does not answer never holds up the
  /// cloud; one that is not connected is only tried again (its answer arrives on its own).
  func refreshAll() async {
    let list = sections.map(\.store), place = place, front = store
    await withTaskGroup(of: Void.self) { g in
      g.addTask { await place.refreshCloud(store: front) }
      for st in list {
        if st.connection == .open { g.addTask { await st.refresh() } } else { st.reconnect() }
      }
    }
  }

  /// The one line in a place that has no sessions to show.
  func emptyLine(_ r: Runtime, _ st: OlaStore) -> String {
    switch st.connection {
    case .open: return "No sessions yet"
    case .connecting: return "Connecting\u{2026}"
    case .refused: return r == .cloud ? "Signed out. Sign in again in Settings." : "Pair with your Mac again in Settings."
    default: return r == .cloud ? "Ola is not answering." : "Your Mac is not reachable."
    }
  }
}

/// A toolbar button drawn as a plain symbol, without the system's shared glass capsule (iOS 26 and on).
struct PlainBarItem<Content: View>: ToolbarContent {
  var placement: ToolbarItemPlacement = .topBarTrailing
  @ViewBuilder var content: Content
  var body: some ToolbarContent {
    if #available(iOS 26, *) {
      ToolbarItem(placement: placement) { content }.sharedBackgroundVisibility(.hidden)
    } else {
      ToolbarItem(placement: placement) { content }
    }
  }
}

/// A row of the home list: the name, one line of the last answer, the time at the right. A small
/// orange dot only while Ola works there or waits on the person; nothing at rest. A row with no
/// answer to show is simply shorter.
struct HomeRow: View {
  var item: HomeItem
  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      HStack(alignment: .firstTextBaseline, spacing: Space.s) {
        Text(item.title).font(PhoneType.body.weight(item.unseen ? .semibold : .regular)).foregroundStyle(Ola.ink).lineLimit(1)
        Spacer(minLength: Space.s)
        if item.unseen { Circle().fill(Ola.action).frame(width: 8, height: 8).accessibilityLabel("New").alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 5 } }
        if let d = item.date, d > .distantPast { Text(rowTime(d)).font(PhoneType.small).foregroundStyle(Ola.ink3).monospacedDigit() }
      }
      if item.needsYou {
        Text(item.waiting ?? "Needs your OK").font(PhoneType.second).foregroundStyle(Ola.vermilionText).lineLimit(1)
      } else if let p = item.preview, !p.isEmpty {
        Text(p).font(PhoneType.second).foregroundStyle(Ola.ink2).lineLimit(1)
      }
    }
    // The dot hangs in the margin left of the name, so every name starts at the same edge.
    .overlay(alignment: .topLeading) {
      if item.working || item.needsYou {
        OnDot(working: item.working && !item.needsYou, size: 8)
          .frame(height: UIFont.preferredFont(forTextStyle: .body).lineHeight)
          .offset(x: -14)
      }
    }
    .contentShape(Rectangle())
    .accessibilityElement(children: .combine)
  }
}

/// A runtime that does not answer, one quiet row in its own section: the Mac asleep or away, or the
/// cloud with this phone offline. Under a Mac that does not answer, a phone not signed in to Ola is
/// offered the cloud, which works with the Mac off.
struct NotReachable: View {
  var store: OlaStore
  var runtime: Runtime
  @State private var signingIn = false
  var body: some View {
    HStack(spacing: Space.m) {
      VStack(alignment: .leading, spacing: 2) {
        Text(runtime == .cloud ? "Ola isn\u{2019}t answering" : "Your Mac isn\u{2019}t reachable").font(PhoneType.body).foregroundStyle(Ola.ink2)
        if runtime == .local, !PhoneWhere.signedIn {
          Button("Sign In to Ola") { signingIn = true }.font(PhoneType.second).buttonStyle(.borderless)
        }
      }
      Spacer()
      Button("Try Again") { store.reconnect() }.font(PhoneType.second.weight(.medium)).buttonStyle(.borderless)
    }
    .sheet(isPresented: $signingIn) { WhereSetupSheet(mode: .machine, store: store) }
  }
}

/// On the Ola machine, the phone's key no longer works (signed out, or removed under Your devices).
struct SignedOutRow: View {
  var store: OlaStore
  @State private var signingIn = false
  var body: some View {
    HStack(spacing: Space.m) {
      Text("Signed out on this phone").font(PhoneType.body).foregroundStyle(Ola.vermilionText)
      Spacer()
      Button("Sign In") { signingIn = true }.font(PhoneType.second.weight(.medium)).buttonStyle(.borderless)
    }
    .sheet(isPresented: $signingIn) { WhereSetupSheet(mode: .machine, store: store) }
  }
}

// MARK: Settings

/// Settings, a sheet from the home's gear (build 54): plain rows, ordinary words, no footers.
struct SettingsScreen: View {
  @Bindable var store: OlaStore
  @Bindable private var push = PhonePushState.shared
  @Bindable private var admin = AdminState.shared
  @AppStorage("ola.appearance") private var appearance = "system"
  @AppStorage(DarkStyle.key) private var darkStyle = DarkStyle.standard.rawValue
  @Environment(\.colorScheme) private var scheme
  @State private var pairAgain = false
  @State private var forgetting = false
  @State private var signingIn = false
  @State private var signingOut = false
  @Bindable private var place = PhoneWhereState.shared

  /// The store holding each runtime's sessions (on screen, or the other one), when it is set up.
  var cloud: OlaStore? { place.store(.cloud, store) }
  var local: OlaStore? { place.store(.local, store) }
  var cloudReady: Bool { place.fixture ? cloud != nil : PhoneWhere.signedIn }
  var localReady: Bool { place.fixture ? local != nil : PhoneWhere.paired }

  var macState: String {
    switch local?.connection ?? .notSetUp {
    case .open: return "Connected"
    case .connecting: return "Connecting"
    case .lost: return "Not reachable"
    case .refused: return "Needs pairing again"
    case .notSetUp: return "Not paired"
    }
  }

  var cloudConnected: Bool { if case .open = cloud?.connection ?? .notSetUp { return true }; return false }
  var cloudConnecting: Bool { cloud?.connection == .connecting }

  var body: some View {
    Form { Group {
      Section("Ola account") {
        if cloudReady {
          LabeledContent("Signed in as", value: place.shownName.isEmpty ? "You" : place.shownName)
          // Status only when it is not the normal state (OLA-210: Connect Again only when not connected).
          if cloudConnecting { LabeledContent("Status", value: "Connecting\u{2026}") }
          else if !cloudConnected {
            LabeledContent("Status") { Text("Not connected").foregroundStyle(Ola.vermilionText) }
            Button("Connect Again\u{2026}") { place.setup = .machine }
          }
          // The open project's settings, as the website's page for it.
          if let c = cloud, let slug = c.config?.cloudProject {
            NavigationLink {
              Form { CloudProjectSettingsSections(store: c) }
                .navigationTitle(OlaCloud.names[slug] ?? slug)
                .navigationBarTitleDisplayMode(.inline)
                .onAppear { c.onProjectSettingsChanged = { Task { await PhoneChoices.refresh(c) } } }
            } label: {
              LabeledContent("Project", value: OlaCloud.names[slug] ?? slug)
            }
          }
          Button("Sign Out", role: .destructive) { signingOut = true }
        } else {
          Button("Sign In to Ola\u{2026}") { place.setup = .machine }
        }
      }
      Section("Your Mac") {
        if localReady {
          LabeledContent("Mac", value: local?.config?.macName ?? "Not paired")
          if macState != "Connected" { LabeledContent("Status", value: macState) }
          if let c = local?.macHello?["claude"].string, !c.isEmpty { LabeledContent("Fallback to Claude", value: c) }
          Button("Pair Again") { pairAgain = true }
          Button("Forget This Mac", role: .destructive) { forgetting = true }
        } else {
          Button("Pair with a Mac\u{2026}") { place.setup = .mac }
        }
      }
      PermissionsSection(store: store)
      if localReady { Section("Notifications") {
        if push.allowed && push.token != nil {
          Toggle("When Ola is done", isOn: Binding(get: { push.finished }, set: { push.finished = $0 }))
          Toggle("When Ola needs you", isOn: Binding(get: { push.needs }, set: { push.needs = $0 }))
        } else if !push.allowed {
          Button("Allow Notifications") { Task { await push.requestPermission() } }
        } else {
          Text("Not available in this build yet").foregroundStyle(Ola.ink2)
        }
      } }
      Section("Appearance") {
        Picker("Appearance", selection: $appearance) {
          Text("Match iPhone").tag("system")
          Text("Light").tag("light")
          Text("Dark").tag("dark")
        }
        // Variations on dark (OLA-221), while the app is dark (chosen, or the phone's).
        if appearance == "dark" || scheme == .dark {
          Picker("Dark style", selection: Binding(get: { darkStyle }, set: { v in
            darkStyle = v
            (DarkStyle(rawValue: v) ?? .standard).apply()
          })) {
            ForEach(DarkStyle.allCases) { Text($0 == .standard ? "Black" : $0.title).tag($0.rawValue) }
          }
        }
      }
      PhoneKeptSection()
      Section("Voice Chat") {
        if admin.signedIn, let t = admin.token {
          LabeledContent("Signed in as", value: t.user)
          Button("Sign Out", role: .destructive) { admin.signOut() }
        } else {
          Button("Sign In\u{2026}") { signingIn = true }
          if let p = admin.problem { Text(p).foregroundStyle(Ola.vermilionText) }
        }
      }
      Section {
        LabeledContent("Version", value: "\(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?") (\(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "?"))")
      }
    }
    .listRowBackground(Ola.field)
    }
    .scrollContentBackground(.hidden)
    .background(Ola.paper)
    .navigationTitle("Settings")
    .navigationBarTitleDisplayMode(.inline)
    // The Mac's hello may wait out a Mac that does not answer: nothing else waits on it.
    .task { await push.refreshAllowed() }
    .task { await local?.loadMacHello() }
    .sheet(isPresented: $pairAgain) { WhereSetupSheet(mode: .mac, store: store) }
    .sheet(isPresented: $signingIn) { AdminSignIn { signingIn = false } }
    .sheet(item: $place.setup) { m in WhereSetupSheet(mode: m, store: store) }
    .confirmationDialog("Forget this Mac?", isPresented: $forgetting, titleVisibility: .visible) {
      Button("Forget", role: .destructive) { place.forgetMac(store: store) }
    } message: { Text("You can pair again later.") }
    .confirmationDialog("Sign out of Ola?", isPresented: $signingOut, titleVisibility: .visible) {
      Button("Sign Out", role: .destructive) { Task { await place.signOut(store: store) } }
    } message: { Text(PhoneWhere.paired ? "Your phone goes back to working through your Mac." : "You can sign in again later.") }
  }
}

struct AdminSignIn: View {
  var done: () -> Void
  @Bindable private var admin = AdminState.shared
  @State private var name = ""
  @State private var password = ""
  @State private var busy = false
  @FocusState private var field: Int?

  var body: some View {
    NavigationStack {
      Form {
        Section {
          TextField("Name", text: $name).textContentType(.username).textInputAutocapitalization(.never).autocorrectionDisabled().focused($field, equals: 0)
            .submitLabel(.next).onSubmit { field = 1 }
          SecureField("Password", text: $password).textContentType(.password).focused($field, equals: 1)
            .submitLabel(.go).onSubmit(go)
        }
        if let p = admin.problem { Text(p).foregroundStyle(Ola.vermilionText) }
      }
      .navigationTitle("Voice Chat")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) { Button("Cancel", action: done) }
        ToolbarItem(placement: .confirmationAction) {
          if busy { ProgressView() } else { Button("Sign In", action: go).disabled(name.isEmpty || password.isEmpty) }
        }
      }
      .onAppear { field = 0 }
    }
  }

  func go() {
    guard !name.isEmpty, !password.isEmpty else { return }
    busy = true
    Task {
      let ok = await admin.signIn(name, password)
      busy = false
      password = ""
      if ok { done() }
    }
  }
}

// MARK: Kit (admins only)

/// The admin-only destination. The voice feature replaces this screen: start from here.
struct KitRootView: View {
  var body: some View {
    // Kit's voice: meetings and notes. The token is the admin sign-in's, read from the Keychain at each call.
    KitScreen(api: KitAPI(token: { AdminAuth.load()?.token }))
      .navigationTitle("Kit")
  }
}

/// Advanced, on the phone: the same switch as the Mac's (OLA-159), off by default.
struct PhoneKeptSection: View {
  @AppStorage(KeptConversations.key) private var on = false
  @State private var count: Int?
  @State private var deleting = false
  var signedIn: Bool { AccountKeeper.signedIn }

  var body: some View {
    Section {
      Toggle("Keep my conversations on ola.cx to help improve Ola", isOn: $on).disabled(!signedIn)
      if signedIn, let n = count, n > 0 {
        Button("Delete What Is Kept (\(n))", role: .destructive) { deleting = true }
      }
    } header: { Text("Advanced") }
    .task(id: on) { if signedIn, let s = await KeptConversations.status() { count = s.count } }
    .confirmationDialog("Delete every conversation kept on ola.cx?", isPresented: $deleting, titleVisibility: .visible) {
      Button("Delete", role: .destructive) { Task { _ = await KeptConversations.deleteAll(); if let s = await KeptConversations.status() { count = s.count } } }
    }
  }
}

