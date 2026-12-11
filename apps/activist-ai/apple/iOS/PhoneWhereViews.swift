import OlaKit
import SwiftUI

extension PhoneMode {
  /// The phone's two places are the two runtimes (meeting of 2026-11-18): the Ola machine is the
  /// cloud, the Mac is local ("Local: through your Mac").
  var runtime: Runtime { self == .machine ? .cloud : .local }
  init(_ r: Runtime) { self = r == .cloud ? .machine : .mac }
  var other: PhoneMode { self == .machine ? .mac : .machine }
}

/// The phone's two runtimes (OlaKit/PhoneWhere.swift): through the Mac (local), or on the Ola
/// machine directly (cloud). `store` holds the runtime on screen, `peer` the other one, so the
/// session list shows both (OLA-143); a session or New Session in the other runtime brings it on
/// screen with no pairing or sign-in again once both are set up.
@MainActor
@Observable
final class PhoneWhereState {
  static let shared = PhoneWhereState()
  private(set) var mode: PhoneMode? = PhoneWhere.mode
  private(set) var signedInName: String? = AccountKeeper.name
  /// A runtime that is not set up yet, chosen: the sheet that sets it up.
  var setup: PhoneMode?
  var problem: String?
  /// The other runtime's store (the app sets it).
  var peer: OlaStore?

  /// Screenshots: no network, nothing kept but the choice.
  var fixture: Bool { ProcessInfo.processInfo.arguments.contains("-OlaFixture") }
  var shownName: String { signedInName ?? (fixture ? "Bart" : "") }

  /// The store that holds a runtime's sessions now (nil when that runtime is not listed).
  func store(_ r: Runtime, _ store: OlaStore) -> OlaStore? {
    if store.runtime == r || (store.runtime == nil && mode?.runtime == r) { return store }
    if let peer, peer.runtime == r { return peer }
    return nil
  }

  /// The last runtime chosen in New Session, else the one on screen.
  var defaultRuntime: Runtime { RuntimeChoice.last(.standard) ?? mode?.runtime ?? .cloud }

  /// Settings or a session row: work in that place now.
  func choose(_ m: PhoneMode, store: OlaStore) {
    guard m != mode else { return }
    if fixture { set(m); return }
    guard PhoneWhere.ready(m) else { setup = m; return }
    use(m, store: store)
  }

  /// That place on screen in `store`, the other in `peer` (each attached only when it changes).
  func use(_ m: PhoneMode, store: OlaStore) {
    set(m)
    if fixture { return }
    let front = PhoneWhere.config(m)
    let back = PhoneWhere.ready(m.other) ? PhoneWhere.config(m.other) : nil
    if store.config != front { store.attach(front, orSaved: false) }
    if let peer, peer.config != back { peer.attach(back, orSaved: false) }
  }

  /// New Session's choice: remembered as the next default, that runtime on screen, a new session.
  func startSession(_ r: Runtime, store: OlaStore) {
    RuntimeChoice.remember(r, .standard)
    let m = PhoneMode(r)
    if m != mode || store.runtime != r { use(m, store: store) }
    store.newSession()
  }

  /// A session of the other runtime, from the list: that runtime on screen, then the session.
  func open(_ r: Runtime, id: String, store: OlaStore) {
    let m = PhoneMode(r)
    if m != mode || store.runtime != r { use(m, store: store) }
    store.selectedID = id
  }

  func set(_ m: PhoneMode?) {
    PhoneWhere.mode = m
    mode = PhoneWhere.mode
  }

  /// Paired with a Mac (the store connected and saved it): the phone now works through it.
  func paired() {
    set(.mac)
    setup = nil
    if let peer, PhoneWhere.signedIn, peer.config == nil { peer.attach(PhoneWhere.config(.machine), orSaved: false) }
  }

  func signIn(handle: String, password: String, store: OlaStore) async -> Bool {
    problem = nil
    do {
      _ = try await PhoneWhere.signIn(handle: handle, password: password)
      signedInName = AccountKeeper.name
      setup = nil
      use(.machine, store: store)
      // The person's projects for the list (and "+" for an admin): until Dec 8 only a launch asked,
      // so a phone just signed in showed "No sessions yet" over a project that was there.
      await refreshCloud(store: store)
      // An admin's Ola sign-in also brings the Voice Chat tab (OLA-151).
      Task { await AdminState.shared.refresh() }
      return true
    } catch {
      problem = (error as? LocalizedError)?.errorDescription ?? PhoneWhere.words(error)
      return false
    }
  }

  /// The projects whose computer is on now (the orange dot by the project's name, as on the website).
  private(set) var cloudOn: [String: Bool] = [:]

  /// Asks which projects are on (every few seconds while the app is in front). Changes nothing else.
  func refreshOn() async {
    if fixture { return } // a fixture's dots stay as it set them
    guard PhoneWhere.signedIn, let s = AccountKeeper.session else { if !cloudOn.isEmpty { cloudOn = [:] }; return }
    let on = await OlaCloud.on(s)
    if on != cloudOn { cloudOn = on }
  }

  /// The dot by the open project's name was clicked: which project, and which way (the projects'
  /// dialogs ask "Turn on/off this project's computer?" while this is set).
  var powerAsk: PowerAsk?
  /// A yes to the dot is on its way: the project's address.
  private(set) var powerBusy: String?

  /// The dot's yes (Bart, Dec 9): the computer turned on or off, then the dots read again. A refusal
  /// is shown in the app server's words.
  func flipPower(_ ask: PowerAsk) async {
    guard !fixture, PhoneWhere.signedIn, let s = AccountKeeper.session else { return }
    powerBusy = ask.slug
    defer { powerBusy = nil }
    if ask.turnOn {
      if case .failure(let e) = await OlaCloud.turnOn(s, project: ask.slug) { projectProblem = e.text }
      await refreshOn()
    } else {
      if await OlaCloud.turnOff(s, project: ask.slug) { cloudOn[ask.slug] = nil } else { projectProblem = "Ola\u{2019}s computer could not turn this project off just now. Try again in a moment." }
      await refreshOn()
    }
  }

  /// "Turn off" on a project: its computer stops, and the dot goes out.
  func turnOff(_ slug: String) async {
    guard !fixture, PhoneWhere.signedIn, let s = AccountKeeper.session else { return }
    if await OlaCloud.turnOff(s, project: slug) { cloudOn[slug] = nil }
    await refreshOn()
  }

  // The person's projects, as the Mac's sidebar and the website's column list them (Rail.tsx): the
  // list on the home screen, "+" for an admin, Rename and Delete for a project's owner. The app
  // server applies the same rules to all three.

  /// The person's projects as the server last listed them, the one changed last first.
  private(set) var projects: [CloudProject] = []

  #if DEBUG
  /// Screenshots (`-OlaProjects`): made-up projects, changed today, yesterday and earlier.
  func fixtureProjects() {
    let now = Date()
    projects = [
      CloudProject(slug: "pagoda", name: "Tenants meeting notes", changedAt: now.addingTimeInterval(-600)),
      CloudProject(slug: "rent", name: "Rent increase letter", changedAt: now.addingTimeInterval(-3 * 3600)),
      CloudProject(slug: "flyer", name: "Flyer for Saturday", changedAt: now.addingTimeInterval(-26 * 3600)),
      CloudProject(slug: "survey", name: "Survey results", changedAt: now.addingTimeInterval(-4 * 86400)),
      CloudProject(slug: "budget", name: "Budget 2027", changedAt: now.addingTimeInterval(-9 * 86400)),
      CloudProject(slug: "site", name: "Website for the block association", changedAt: now.addingTimeInterval(-15 * 86400)),
    ]
    cloudOn = ["rent": true]
    mayMakeProjects = true
  }
  /// Screenshots (`-OlaPowerOn`): one project's computer on.
  func fixtureOn(_ slug: String) { cloudOn[slug] = false }
  #endif
  /// The person may make projects (an admin, as the website's "+" shows only to them).
  private(set) var mayMakeProjects = false
  /// "+" is making a project (it takes up to a minute).
  private(set) var makingProject = false
  /// What went wrong with the last change to a project, in the app server's words.
  var projectProblem: String?
  /// The project whose Rename or Delete dialog is up (the list's row and the conversation's "…" share them).
  var renamingProject: CloudProject?
  var deletingProject: CloudProject?

  /// The cloud project on screen (its address), nil when the cloud is not.
  func openSlug(_ store: OlaStore) -> String? { self.store(.cloud, store)?.config?.cloudProject }

  /// A tap on a project in the list: the cloud shows that project, on its one conversation (the
  /// store follows it as its sessions arrive, OLA-598). Reading never turns its computer on.
  func openProject(_ slug: String, store: OlaStore) {
    guard !fixture, let s = AccountKeeper.session else { return }
    OlaCloud.chosen = slug
    if mode == .machine {
      let c = OlaCloud.config(token: s.token, project: slug)
      if store.config != c { store.attach(c, orSaved: false) }
    } else {
      // The cloud comes on screen; `use` reads the project just chosen.
      use(.machine, store: store)
    }
  }

  /// "+": a project made at once, with no name asked; its first request names it (Bart, Dec 7).
  /// True when it was made and is now on screen.
  func newProject(store: OlaStore) async -> Bool {
    guard !fixture, !makingProject, let s = AccountKeeper.session else { return false }
    makingProject = true
    projectProblem = nil
    defer { makingProject = false }
    switch await OlaCloud.newProject(s) {
    case .success(let p):
      projects.insert(p, at: 0)
      OlaCloud.names[p.slug] = p.name
      OlaCloud.roles[p.slug] = p.role
      openProject(p.slug, store: store)
      return true
    case .failure(let e):
      projectProblem = e.text
      return false
    }
  }

  func renameProject(_ slug: String, to name: String, store: OlaStore) async {
    let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !fixture, !name.isEmpty, let s = AccountKeeper.session else { return }
    switch await OlaCloud.rename(s, project: slug, to: name) {
    case .success(let kept):
      if let i = projects.firstIndex(where: { $0.slug == slug }) { projects[i].name = kept }
      OlaCloud.names[slug] = kept
      // The open project's title follows at once.
      store.projectNames[slug] = kept
      peer?.projectNames[slug] = kept
    case .failure(let e): projectProblem = e.text
    }
  }

  /// Delete: true when the project is gone. The cloud then shows the next project, or none.
  func deleteProject(_ slug: String, store: OlaStore) async -> Bool {
    guard !fixture, let s = AccountKeeper.session else { return false }
    switch await OlaCloud.delete(s, project: slug) {
    case .success:
      projects.removeAll { $0.slug == slug }
      cloudOn[slug] = nil
      if OlaCloud.chosen == slug {
        OlaCloud.chosen = nil
        if let next = projects.first { openProject(next.slug, store: store) } else if let st = self.store(.cloud, store) { st.attach(nil, orSaved: false) }
      }
      await refreshCloud(store: store)
      return true
    case .failure(let e):
      projectProblem = e.text
      return false
    }
  }

  /// The cloud's project, asked of the server (at launch; OLA-150): attached to whichever store
  /// holds the cloud, when it differs from the remembered one (or none was remembered yet).
  func refreshCloud(store: OlaStore) async {
    guard !fixture, PhoneWhere.signedIn, let s = AccountKeeper.session, let (found, list) = try? await OlaCloud.resolve(s) else { return }
    projects = list
    mayMakeProjects = s.person.admin
    for st in [store, peer].compactMap({ $0 }) {
      st.projectNames = OlaCloud.names
      st.projectRoles = OlaCloud.roles
    }
    guard let c = found else { return }
    if mode == .machine {
      if store.config != c { store.attach(c, orSaved: false) }
    } else if let peer, peer.config != c {
      peer.attach(c, orSaved: false)
    }
  }

  /// Signs this phone out of Ola. If it is paired with a Mac, it goes back to the Mac.
  func signOut(store: OlaStore) async {
    await PhoneWhere.signOut()
    signedInName = nil
    guard mode == .machine else { peer?.attach(nil, orSaved: false); return }
    if PhoneWhere.paired { use(.mac, store: store) } else {
      set(nil)
      store.attach(nil, orSaved: false)
    }
  }

  /// "Forget This Mac": the phone keeps the Ola machine if it is signed in there.
  func forgetMac(store: OlaStore) {
    Credentials.forget()
    if PhoneWhere.signedIn { use(.machine, store: store) } else {
      store.forget()
      set(nil)
    }
    if mode == .machine { peer?.attach(nil, orSaved: false) }
  }
}

extension PhoneMode: Identifiable { public var id: String { rawValue } }

/// A project's commands, as on the website's "…" (Rail.tsx): Turn Off while its computer is on and
/// the person is not a reader; Rename and Delete for its owner only, on the list's row.
struct PhoneProjectMenu: View {
  var project: CloudProject
  @Bindable private var place = PhoneWhereState.shared
  var body: some View {
    if place.cloudOn[project.slug] != nil, project.role != "viewer" {
      Button("Turn Off", systemImage: "power") { Task { await place.turnOff(project.slug) } }
    }
    if project.role == "owner" {
      Button("Rename", systemImage: "pencil") { place.renamingProject = project }
      Button("Delete Project", systemImage: "trash", role: .destructive) { place.deletingProject = project }
    }
  }
}

extension View {
  /// The projects' Rename and Delete dialogs and a refusal in the app server's words, once, at the
  /// root (both the list and the conversation ask for them). `deleted` runs after the open project went.
  func phoneProjectDialogs(store: OlaStore, deleted: @escaping () -> Void) -> some View { modifier(PhoneProjectDialogs(store: store, deleted: deleted)) }
}

private struct PhoneProjectDialogs: ViewModifier {
  var store: OlaStore
  var deleted: () -> Void
  @Bindable private var place = PhoneWhereState.shared
  @State private var newName = ""
  func body(content: Content) -> some View {
    content
      .alert("Rename", isPresented: Binding(get: { place.renamingProject != nil }, set: { if !$0 { place.renamingProject = nil } })) {
        TextField("The project\u{2019}s name", text: $newName)
        Button("Rename") { if let p = place.renamingProject { let n = newName; Task { await place.renameProject(p.slug, to: n, store: store) } } }
        Button("Cancel", role: .cancel) {}
      }
      .onChange(of: place.renamingProject) { _, p in if let p { newName = p.name } }
      .confirmationDialog("Delete \u{201C}\(place.deletingProject?.name ?? "")\u{201D}?", isPresented: Binding(get: { place.deletingProject != nil }, set: { if !$0 { place.deletingProject = nil } }), titleVisibility: .visible) {
        Button("Delete it for good", role: .destructive) {
          if let p = place.deletingProject {
            let wasOpen = place.openSlug(store) == p.slug
            Task { if await place.deleteProject(p.slug, store: store), wasOpen { deleted() } }
          }
        }
        Button("Keep it", role: .cancel) {}
      } message: {
        Text("Its files, its conversation and any pages it published are removed, for everyone in the project. This cannot be undone.")
      }
      .alert(PowerWords.title(turningOn: place.powerAsk?.turnOn ?? false), isPresented: Binding(get: { place.powerAsk != nil }, set: { if !$0 { place.powerAsk = nil } })) {
        Button(PowerWords.yes(turningOn: place.powerAsk?.turnOn ?? false)) {
          if let a = place.powerAsk { Task { await place.flipPower(a) } }
        }
        Button("Cancel", role: .cancel) {}
      }
      .alert(place.projectProblem ?? "", isPresented: Binding(get: { place.projectProblem != nil }, set: { if !$0 { place.projectProblem = nil } })) {
        Button("OK", role: .cancel) {}
      }
  }
}

/// "Lots of permissions" on the phone, one switch per runtime (OLA-142, meeting of 2026-11-18:
/// "settings follow the runtime, not the product"): the cloud's, this phone's own, sent with each cloud
/// conversation as its autonomy (OLA-150; formerly kept on the Ola machine, its phone
/// door; the machine goes ahead by itself, Mac off), and the local runtime's, kept on the Mac
/// (through its relay). The phone never answers a step itself; under its runtime's Lots it only
/// keeps the card away while that runtime answers it (OlaStore.serverAnswers), and shows it should
/// the step still wait.
@MainActor
@Observable
final class PhonePermissions {
  static let shared = PhonePermissions()
  /// The last answer from each runtime, kept for the stores' check.
  nonisolated static func key(_ r: Runtime) -> String { "ola.phone.permissions.\(r.rawValue)" }
  nonisolated static func lots(_ r: Runtime) -> Bool { (UserDefaults.standard.string(forKey: key(r)) ?? PermissionMode.lots.rawValue) == PermissionMode.lots.rawValue }

  private(set) var modes: [Runtime: PermissionMode] = [.cloud: PhonePermissions.lots(.cloud) ? .lots : .ask, .local: PhonePermissions.lots(.local) ? .lots : .ask]
  var problem: [Runtime: String] = [:]

  func mode(_ r: Runtime) -> PermissionMode { modes[r] ?? .lots }

  /// A store asks at each step, by its own runtime's switch, so a change applies to the next one.
  static func wire(_ store: OlaStore) {
    store.goesAhead = { [weak store] action, resources in
      PhonePermissions.lots(store?.runtime ?? .cloud) && PermissionSettings.goesAhead(action: action, resources: resources)
    }
    store.serverAnswers = { true }
    store.cloudLots = { PhonePermissions.lots(.cloud) }
  }

  private func keep(_ m: PermissionMode, _ r: Runtime) {
    modes[r] = m
    UserDefaults.standard.set(m.rawValue, forKey: Self.key(r))
  }

  /// Where a runtime's switch is kept: the machine's door, or the Mac's relay (nil: not set up).
  func config(_ r: Runtime) -> ServerConfig? {
    let m = PhoneMode(r)
    return PhoneWhere.ready(m) ? PhoneWhere.config(m) : nil
  }

  /// Reads the Mac's switch (at launch, a switch, back in front, Settings). Quiet when it is away.
  /// The cloud's is this phone's own (OLA-150), sent with each cloud conversation.
  func refresh() async {
    guard let c = config(.local), let m = try? await MachinePermissions.get(c) else { return }
    keep(m, .local)
    problem[.local] = nil
  }

  func set(_ m: PermissionMode, _ r: Runtime) async {
    if r == .cloud {
      keep(m, .cloud)
      problem[.cloud] = nil
      return
    }
    guard let c = config(r) else { return }
    let was = mode(r)
    modes[r] = m
    do {
      keep(try await MachinePermissions.set(m, c), r)
      problem[r] = nil
    } catch {
      modes[r] = was
      problem[r] = "That didn\u{2019}t reach \(r == .local ? "your Mac" : "the Ola machine"). Try again when it\u{2019}s connected."
    }
  }
}

struct PermissionsSection: View {
  @Bindable var store: OlaStore
  @Bindable private var perms = PhonePermissions.shared
  @Bindable private var place = PhoneWhereState.shared
  var body: some View {
    Section("Lots of permissions") {
      ForEach(Runtime.allCases) { r in
        let ready = place.fixture || PhoneWhere.ready(PhoneMode(r))
        Toggle(r == .cloud ? "Ola account" : "Your Mac", isOn: Binding(get: { perms.mode(r) == .lots }, set: { on in
          Task { await perms.set(on ? .lots : .ask, r) }
        }))
        .disabled(!ready)
        if let p = perms.problem[r] { Text(p).font(.footnote).foregroundStyle(Ola.vermilionText) }
      }
    }
    .task(id: store.config?.url) { if !place.fixture { await perms.refresh() } }
  }
}

extension OlaStore {
  /// On the Ola machine directly (not through the Mac).
  var onMachine: Bool { config?.account == true || (config == nil && PhoneWhereState.shared.mode == .machine) || (ProcessInfo.processInfo.arguments.contains("-OlaFixture") && PhoneWhereState.shared.mode == .machine) }
}

// MARK: the first screen

/// Nothing set up yet (build 54): the icon and "Ola" in the upper half, Sign In, and Pair with a Mac.
struct PhoneStart: View {
  var store: OlaStore
  @Bindable private var place = PhoneWhereState.shared
  @State private var picked: PhoneMode?
  @State private var started = false

  var body: some View {
    NavigationStack {
      choice
        .navigationDestination(item: $picked) { m in
          switch m {
          case .mac: PairScreen(store: store)
          case .machine: MachineSignIn(store: store)
          }
        }
    }
    .tint(Ola.blue)
    .toggleStyle(SwitchToggleStyle(tint: Ola.action))
    .onAppear {
      guard !started else { return }
      started = true
      picked = place.mode
    }
  }

  var choice: some View {
    VStack(spacing: 0) {
      Spacer()
      VStack(spacing: Space.l) {
        Image("Mark").resizable().frame(width: 88, height: 88).clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
          .accessibilityHidden(true)
        Text("Ola").font(.largeTitle.weight(.bold)).foregroundStyle(Ola.ink)
      }
      Spacer()
      Spacer()
      VStack(spacing: Space.s) {
        // An Ola account is all the phone needs; the Mac is the other way in.
        Button { picked = .machine } label: { Text("Sign In").font(.body.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 50) }
          .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).tint(Ola.action)
          .accessibilityLabel("Sign in to Ola")
        Button { picked = .mac } label: { Text("Pair with a Mac").font(.body).frame(maxWidth: .infinity, minHeight: 44) }
          .accessibilityLabel("Pair with your Mac")
      }
      .padding(.horizontal, Space.xl).padding(.bottom, Space.l)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Ola.paper)
  }
}

// MARK: signing in to the Ola machine

/// A name and password, straight in the app (the Mac's way): this phone gets its own key, listed
/// under Your devices. No passkey step.
struct MachineSignIn: View {
  var store: OlaStore
  /// "Pair with your Mac instead", on the first screen.
  var other: (() -> Void)? = nil
  var onDone: () -> Void = {}
  /// Why the sign-in is asked for again (signed out by the server), or nil.
  var reason: String? = nil
  @Bindable private var place = PhoneWhereState.shared
  @State private var name = ""
  @State private var password = ""
  @State private var busy = false
  @State private var changingServer = false
  @State private var server = AccountServer.name()
  @FocusState private var field: Int?

  var body: some View {
    Form {
      if let reason { Section { Text(reason).foregroundStyle(Ola.ink2) } }
      Section {
        TextField("Name", text: $name).textContentType(.username).textInputAutocapitalization(.never).autocorrectionDisabled()
          .focused($field, equals: 0).submitLabel(.next).onSubmit { field = 1 }
        SecureField("Password", text: $password).textContentType(.password)
          .focused($field, equals: 1).submitLabel(.go).onSubmit(go)
      }
      .listRowBackground(Ola.field)
      Section {
        Button(action: go) {
          HStack { Spacer(); if busy { ProgressView().tint(Ola.onAction) } else { Text("Sign In").font(.body.weight(.semibold)) }; Spacer() }
            .frame(minHeight: 50)
        }
        .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).tint(Ola.action)
        .disabled(!ready || busy)
        .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
        if let p = place.problem { Text(p).foregroundStyle(Ola.vermilionText).listRowBackground(Color.clear).listRowInsets(EdgeInsets(top: Space.s, leading: Space.xs, bottom: 0, trailing: Space.xs)) }
      }
      // Which Ola this is (OLA-456): app.ola.cx, or the server the person named.
      Section {
        Button { changingServer = true } label: {
          HStack(spacing: Space.s) {
            Text(server).foregroundStyle(Ola.ink3).lineLimit(1).truncationMode(.middle)
            Text("Change").foregroundStyle(Ola.blue)
          }
          .font(.footnote).frame(maxWidth: .infinity)
        }
        .accessibilityLabel("Server, \(server). Change")
        .listRowBackground(Color.clear)
        if let other {
          Button("Pair with your Mac instead", action: other).font(.footnote).frame(maxWidth: .infinity).listRowBackground(Color.clear)
        }
      }
    }
    .scrollContentBackground(.hidden)
    .background(Ola.paper)
    .navigationTitle("Sign In")
    .navigationBarTitleDisplayMode(.large)
    .scrollDismissesKeyboard(.interactively)
    .onAppear { place.problem = nil; server = AccountServer.name(); field = 0 }
    .sheet(isPresented: $changingServer) { ServerSheet { server = AccountServer.name(); place.problem = nil } }
  }

  var ready: Bool { !name.trimmingCharacters(in: .whitespaces).isEmpty && !password.isEmpty }

  func go() {
    guard ready, !busy else { return }
    busy = true
    Task {
      let ok = await place.signIn(handle: name, password: password, store: store)
      busy = false
      password = ""
      if ok { onDone() }
    }
  }
}

/// The server this phone signs in to (OLA-456): one field, empty for app.ola.cx. Reached from the
/// sign-in screen only, so the key a signed-in phone holds always belongs to the server shown.
struct ServerSheet: View {
  var onDone: () -> Void = {}
  @Environment(\.dismiss) private var dismiss
  @State private var typed = AccountServer.isDefault ? "" : AccountAPI.configured.absoluteString
  @State private var bad = false

  var body: some View {
    NavigationStack {
      Form {
        Section {
          TextField("app.ola.cx", text: $typed)
            .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.done).onSubmit(save)
          if bad { Text("That is not an address this phone can use.").foregroundStyle(Ola.vermilionText) }
        }
        if !AccountServer.isDefault {
          Section { Button("Use app.ola.cx") { AccountServer.use(nil); onDone(); dismiss() } }
        }
      }
      .navigationTitle("Server").navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
        ToolbarItem(placement: .confirmationAction) { Button("Done", action: save) }
      }
    }
  }

  func save() {
    if typed.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { AccountServer.use(nil) }
    else if let u = AccountServer.parse(typed) { AccountServer.use(u) }
    else { bad = true; return }
    onDone()
    dismiss()
  }
}

/// The sheet for a switch to a place that is not set up yet.
struct WhereSetupSheet: View {
  var mode: PhoneMode
  var store: OlaStore
  @Environment(\.dismiss) private var dismiss
  var body: some View {
    NavigationStack {
      Group {
        switch mode {
        case .mac: PairScreen(store: store) { dismiss() }
        case .machine: MachineSignIn(store: store) { dismiss() }
        }
      }
      .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
    }
  }
}
