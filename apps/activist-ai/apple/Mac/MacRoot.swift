import OlaKit
import QuickLook
import UniformTypeIdentifiers
import SwiftUI
import WebKit

/// How the conversation sits in the window. `plain` (OLA-207, chosen): the page fills the window
/// edge to edge, as in Notes and Mail, with the files beside it past a hairline. The two earlier
/// looks, "paper laid on the room", are kept: `sheet` (two inset sheets) and `desk` (one inset sheet
/// with the files as its margin). Bart on `desk`: "something kinda of big or square": a box in a box.
enum Treatment: String { case plain, sheet, desk }
private struct TreatmentKey: EnvironmentKey { static let defaultValue = Treatment.plain }

/// The paper's edge on the room: a small radius and one soft shadow.
enum Sheet {
  static let radius: CGFloat = 5
  static let gap: CGFloat = Space.s
}

extension View {
  /// The files panel's paper: its own sheet, or the right margin of the one sheet.
  @ViewBuilder func filesPaper(_ t: Treatment) -> some View {
    switch t {
    case .plain:
      overlay(alignment: .leading) { Rectangle().fill(Ola.rule).frame(width: 1) }
    case .sheet:
      clipShape(RoundedRectangle(cornerRadius: Sheet.radius))
        .overlay(RoundedRectangle(cornerRadius: Sheet.radius).strokeBorder(Ola.roomRule, lineWidth: 1)).shadow(color: .black.opacity(0.06), radius: 2, y: 1)
        .padding(.trailing, Sheet.gap).padding(.bottom, Sheet.gap).background(Ola.room)
    case .desk:
      overlay(alignment: .leading) { Rectangle().fill(Ola.rule).frame(width: 1) }
        .clipShape(UnevenRoundedRectangle(bottomTrailingRadius: Sheet.radius, topTrailingRadius: Sheet.radius))
        .overlay(UnevenRoundedRectangle(bottomTrailingRadius: Sheet.radius, topTrailingRadius: Sheet.radius).strokeBorder(Ola.roomRule, lineWidth: 1))
        .shadow(color: .black.opacity(0.06), radius: 2, y: 1)
        .padding(.trailing, Sheet.gap).padding(.bottom, Sheet.gap).background(Ola.room)
    }
  }

  /// The conversation's paper.
  @ViewBuilder func conversationPaper(_ t: Treatment, filesShown: Bool) -> some View {
    switch t {
    case .plain:
      self
    case .sheet:
      clipShape(RoundedRectangle(cornerRadius: Sheet.radius))
        .overlay(RoundedRectangle(cornerRadius: Sheet.radius).strokeBorder(Ola.roomRule, lineWidth: 1)).shadow(color: .black.opacity(0.06), radius: 2, y: 1)
        .padding(.horizontal, Sheet.gap).padding(.bottom, Sheet.gap)
    case .desk:
      clipShape(UnevenRoundedRectangle(topLeadingRadius: Sheet.radius, bottomLeadingRadius: Sheet.radius, bottomTrailingRadius: filesShown ? 0 : Sheet.radius, topTrailingRadius: filesShown ? 0 : Sheet.radius))
        .overlay(UnevenRoundedRectangle(topLeadingRadius: Sheet.radius, bottomLeadingRadius: Sheet.radius, bottomTrailingRadius: filesShown ? 0 : Sheet.radius, topTrailingRadius: filesShown ? 0 : Sheet.radius).strokeBorder(Ola.roomRule, lineWidth: 1))
        .shadow(color: .black.opacity(0.06), radius: 2, y: 1)
        .padding(.leading, Sheet.gap).padding(.trailing, filesShown ? 0 : Sheet.gap).padding(.bottom, Sheet.gap)
    }
  }
}
extension ToolbarContent {
  /// A toolbar button as a plain symbol: no glass capsule of its own behind it (macOS 26 and later).
  @ToolbarContentBuilder func plainToolbarItem() -> some ToolbarContent {
    if #available(macOS 26, *) { sharedBackgroundVisibility(.hidden) } else { self }
  }
}

extension EnvironmentValues {
  var treatment: Treatment {
    get { self[TreatmentKey.self] }
    set { self[TreatmentKey.self] = newValue }
  }
}

struct MacRoot: View {
  @Bindable var store: OlaStore
  /// Both runtimes (the app); nil for a still picture of one store.
  var whereOla: WhereOlaWorks? = nil
  /// Screenshots: the other runtime's sessions, for the list's second section.
  var peerPreview: OlaStore? = nil
  @SceneStorage("selected") private var savedSelection: String?
  @SceneStorage("filesShown") private var filesShown = true
  @State private var draft = ""
  @State private var viewed: URL?
  @Bindable private var chooser = NewSessionChooser.shared
  @Environment(\.openWindow) private var openWindow
  @Environment(\.treatment) private var treatment
  @AppStorage(PermissionSettings.cloudKey) private var cloudLots = PermissionMode.lots.rawValue
  /// "Add files" chosen: the system's file picker.
  @State private var importing = false

  var body: some View {
    NavigationSplitView {
      Sidebar(store: store, whereOla: whereOla, peerPreview: peerPreview)
        .frame(minHeight: 0, maxHeight: .infinity)
        .navigationSplitViewColumnWidth(min: 200, ideal: 232, max: 320)
    } detail: {
      VStack(spacing: 0) {
        ConnectionBar(store: store)
        ConversationPane(store: store, draft: $draft)
          .conversationPaper(treatment, filesShown: filesShown)
          // Files dropped on the conversation are added to the project, as "Add files" does.
          .dropDestination(for: URL.self) { urls, _ in
            let files = urls.filter(\.isFileURL)
            guard store.mayChangeFiles, !files.isEmpty else { return false }
            add(files)
            return true
          }
      }
      .background(treatment == .plain ? Ola.paper : Ola.room)
      // Each column's smallest and largest size are fixed here, never read from what is in it
      // (OLA-344: a size that followed the content changed in the middle of a layout pass).
      .frame(minWidth: 360, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity)
      .inspector(isPresented: $filesShown) {
        // The plain window: the system's own inspector edge, no drawn margin.
        Group {
          if treatment == .plain { FilesPanel(store: store) } else { FilesPanel(store: store).filesPaper(treatment) }
        }
        .frame(minHeight: 0, maxHeight: .infinity)
        .inspectorColumnWidth(min: 200, ideal: 248, max: 400)
      }
    }
    .navigationTitle(title)
    .navigationSubtitle(subtitle)
    .toolbar {
      // Left of the project's name: the orange dot while its computer is on, a hollow ring while it
      // is off; a click asks, then turns it the other way (Bart, Dec 9). Rename and Delete are on the
      // project's row in the sidebar.
      if let w = whereOla, let slug = store.config?.cloudProject, let p = w.cloudProjects.first(where: { $0.slug == slug }) {
        ToolbarItem(placement: .navigation) {
          PowerDot(on: w.cloudOn[slug] != nil, working: w.cloudOn[slug] == true, mayChange: p.role != "viewer", busy: w.powerBusy == slug) {
            w.powerAsk = PowerAsk(slug: slug, turnOn: w.cloudOn[slug] == nil)
          }
        }
        .plainToolbarItem()
      }
      // The system's toolbar with plain symbols (OLA-207: no chunky backgrounds behind them).
      if store.gatewayModels.count > 1 {
        ToolbarItem {
          Picker("Model", selection: Binding(get: { store.model }, set: { m in if let m { Task { await store.choose(m) } } })) {
            ForEach(store.gatewayModels) { Text($0.name).tag(Optional($0)) }
          }
          .help("The model for this session")
        }
        .plainToolbarItem()
      }
      ToolbarItem {
        Button { filesShown.toggle() } label: { Label("Files", systemImage: "sidebar.right") }
          .help(filesShown ? "Hide the project\u{2019}s files" : "Show the project\u{2019}s files")
      }
      .plainToolbarItem()
    }
    .focusedSceneValue(\.olaDraft, $draft)
    // "Lots of permissions" under a cloud conversation's box: Settings' own switch (Permissions).
    .environment(\.cloudLots, Binding(get: { cloudLots == PermissionMode.lots.rawValue }, set: { cloudLots = ($0 ? PermissionMode.lots : .ask).rawValue }))
    .projectDialogs(whereOla)
    // "Add files", in the box's "+" and in the Files panel.
    .environment(\.addFiles, store.mayChangeFiles ? AddFiles(files: { importing = true }) : nil)
    .fileImporter(isPresented: $importing, allowedContentTypes: [.item], allowsMultipleSelection: true) { r in
      if case .success(let urls) = r, !urls.isEmpty { add(urls) }
    }
    .replaceFileAlert(store)
    .quickLookPreview($viewed)
    .sheet(isPresented: Binding(get: { chooser.shown && whereOla != nil }, set: { chooser.shown = $0 })) {
      if let whereOla { NewSessionSheet(whereOla: whereOla) { chooser.shown = false } }
    }
    // The cloud refused this Mac's key (signed out on the website, or removed under Your devices):
    // the sign-in screen asks again (OLA-150; the cloud has no password of its own).
    .onChange(of: store.connection) { _, c in if c == .refused, store.config?.account == true { whereOla?.account?.signedOutByServer(token: store.config?.password, from: "from the cloud project") } }
    .onAppear {
      // A cloud project opens on its one conversation by itself (OLA-598).
      if store.selectedID == nil, !store.oneConversation, let s = savedSelection { store.selectedID = s }
      store.onFiles = { filesShown.toggle() }
      store.onView = { item in MacViewer.open(item, store: store, openWindow: openWindow) { viewed = $0 } }
    }
    .onChange(of: store.selectedID) { _, id in savedSelection = id }
  }

  /// The files go to the project, and the Files panel shows them arriving.
  func add(_ urls: [URL]) {
    filesShown = true
    Task { await store.upload(urls) }
  }

  var subtitle: String { Self.subtitle(store) }

  /// The window's title: the session's, or in a cloud project the project's name (OLA-598: one
  /// conversation per project, so no session title of its own).
  var title: String {
    if store.oneConversation { return whereOla?.cloudProjects.first { $0.slug == store.config?.cloudProject }?.name ?? store.projectTitle }
    return store.selected?.title ?? "New session"
  }

  static func subtitle(_ store: OlaStore) -> String {
    switch store.connection {
    case .open:
      let place = (store.runtime ?? .cloud).label
      return store.running.isEmpty ? place : "\(place) \u{00B7} \(store.running.count) working"
    case .connecting: return "Connecting"
    case .lost: return "Not answering"
    case .refused: return "Password refused"
    case .notSetUp: return "Not connected"
    }
  }
}

// MARK: the room: sessions

/// The sidebar, at the system's own density: 13-point rows 28 points tall, 11-point labels.
struct Sidebar: View {
  @Bindable var store: OlaStore
  var whereOla: WhereOlaWorks? = nil
  var peerPreview: OlaStore? = nil
  @State private var renaming: SessionInfo?
  @State private var newTitle = ""
  @State private var deleting: SessionInfo?
  /// A click or a double click on "Cloud" or "Local" hides or shows that runtime's sessions
  /// (OLA-167; Bart, 2026-11-18). Kept across launches.
  @AppStorage("ola.sessions.hidden.cloud") private var cloudHidden = false
  @AppStorage("ola.sessions.hidden.local") private var localHidden = false
  func hidden(_ r: Runtime) -> Bool { r == .cloud ? cloudHidden : localHidden }
  func toggle(_ r: Runtime) { if r == .cloud { cloudHidden.toggle() } else { localHidden.toggle() } }

  /// The runtimes to list (OLA-143: the list shows which runtime each session is on), cloud
  /// first, each with the store holding its sessions now; a runtime not set up is left out.
  var sections: [RuntimeSection] {
    var out: [RuntimeSection] = []
    if let w = whereOla {
      for r in Runtime.allCases {
        let s = w.store(r)
        if r == w.shown || s.config != nil { out.append(RuntimeSection(runtime: r, store: s)) }
      }
    } else {
      if let r = store.runtime { out.append(RuntimeSection(runtime: r, store: store)) }
      if let p = peerPreview, let r = p.runtime { out.append(RuntimeSection(runtime: r, store: p)) }
      out.sort { $0.runtime == .cloud && $1.runtime == .local }
    }
    return out
  }

  /// The cloud project on screen (its slug), when the cloud is listed by project (OLA-596).
  var openProject: String? {
    guard let w = whereOla, !w.cloudProjects.isEmpty else { return nil }
    return OlaCloud.project(of: w.accountCloud)
  }

  func open(_ r: Runtime, _ s: SessionInfo, in st: OlaStore) {
    if st === store { store.selectedID = s.id } else { whereOla?.show(r, select: s.id) }
  }

  /// The list's selection: "<runtime>/<session id>", so a session of either runtime can be chosen.
  var selection: Binding<String?> {
    Binding(get: {
      guard let r = store.runtime else { return nil }
      // The cloud is a list of projects, each one conversation (OLA-598): the open one is the selection.
      if r == .cloud, let open = openProject { return "project/\(open)" }
      guard let id = store.selectedID else { return nil }
      return "\(r.rawValue)/\(id)"
    }, set: { key in
      guard let key, let slash = key.firstIndex(of: "/") else { return }
      let id = String(key[key.index(after: slash)...])
      if key.hasPrefix("project/") { whereOla?.openProject(id); return }
      guard let r = Runtime(rawValue: String(key[..<slash])) else { return }
      guard let sec = sections.first(where: { $0.runtime == r }), let s = sec.store.sessions.first(where: { $0.id == id }) else { return }
      open(r, s, in: sec.store)
    })
  }

  /// The system's own sidebar (OLA-207): a source list with collapsible sections, the system's row
  /// height, type, selection and keyboard handling, as in Notes and Mail.
  /// The list ends above the machine's footer (OLA-316): as a bottom inset, the footer has no
  /// background of its own, so with ~25 sessions the last rows drew through "The machine is idle".
  var body: some View {
    VStack(spacing: 0) {
      list
      MachineFooter(store: store).darkFrame()
    }
  }

  func sessionRow(_ r: Runtime, _ s: SessionInfo, in st: OlaStore) -> some View {
    SessionRow(session: s, running: st.running.contains(s.id), unseen: st.unseen.contains(s.id), needsYou: st.needsYou(s.id), waiting: st.waitingWords(s.id))
      .tag("\(r.rawValue)/\(s.id)")
      // Screenshots (no app around the list): the system's selection does not draw off
      // screen, so the selected row gets the sidebar's selection tone instead.
      .listRowBackground(whereOla == nil && st === store && store.selectedID == s.id ? RoundedRectangle(cornerRadius: 6).fill(Ola.roomRaised).padding(.horizontal, 10) : nil)
      .contextMenu {
        if st === store {
          Button("Rename\u{2026}") { newTitle = s.title; renaming = s }
          // A cloud session stays in its project, as on the website (OLA-150).
          if r != .cloud { Button("Delete\u{2026}", role: .destructive) { deleting = s } }
        } else {
          Button("Open") { open(r, s, in: st) }
        }
      }
  }

  var list: some View {
    List(selection: whereOla == nil ? .constant(nil) : selection) {
      Button { if whereOla != nil { NewSessionChooser.shared.shown = true } else { store.newSession() } } label: {
        Label("New Session", systemImage: "square.and.pencil").foregroundStyle(Ola.onRoom).contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .help("Start a new session on this Mac, or go to your cloud project\u{2019}s conversation (\u{2318}N)")
      ForEach(sections) { sec in
        let r = sec.runtime, st = sec.store
        // Opening the Cloud's triangle asks the server for the projects again (Bart, Dec 2).
        Section(isExpanded: Binding(get: { !hidden(r) }, set: { if $0 == hidden(r) { toggle(r); if $0, r == .cloud { Task { await whereOla?.refreshCloud() } } } })) {
          if r == .cloud, let w = whereOla, !w.cloudProjects.isEmpty {
            // One cloud, one list (OLA-596; Bart, Dec 2: "we only have one cloud: ola.cx ... it should
            // all be one list"): every project, the one changed last first, as the website's Your
            // projects. A project is one conversation (OLA-598; Bart, Dec 2: "it should just be one
            // conversation that i can scroll through all the way to the beginning"): one row, nothing
            // under it, however many sessions it holds.
            ForEach(w.cloudProjects) { p in
              let isOpen = p.slug == openProject
              ProjectRow(project: p, running: isOpen && !st.running.isEmpty, needsYou: isOpen && st.sessions.contains { st.needsYou($0.id) }, on: w.cloudOn[p.slug])
                .tag("project/\(p.slug)")
                .contextMenu { ProjectMenu(whereOla: w, project: p) }
            }
            if w.makingProject {
              Label { Text("Making a new project. This takes up to a minute.").foregroundStyle(.secondary) } icon: { ProgressView().controlSize(.small) }
                .selectionDisabled()
            }
          } else if r == .cloud {
            // No list of projects (yet): the project on screen, as its one row (OLA-598).
            if let id = st.projectConversation, let s = st.sessions.first(where: { $0.id == id }) {
              SessionRow(session: SessionInfo(id: id, title: st.projectTitle, created: s.created, updated: s.updated), running: !st.running.isEmpty, unseen: false,
                         needsYou: st.sessions.contains { st.needsYou($0.id) })
                .tag("cloud/\(id)")
                .listRowBackground(whereOla == nil && st === store ? RoundedRectangle(cornerRadius: 6).fill(Ola.roomRaised).padding(.horizontal, 10) : nil)
            } else {
              Text(st.connection == .open ? "No conversation yet." : st.connection == .connecting ? "Connecting\u{2026}" : "Not answering.")
                .foregroundStyle(.secondary).selectionDisabled()
            }
          } else {
            ForEach(st.sessions) { s in sessionRow(r, s, in: st) }
            if st.sessions.isEmpty {
              Text(st.connection == .open ? "No sessions yet." : st.connection == .connecting ? "Connecting\u{2026}" : r == .local ? "Starting\u{2026}" : "Not answering.")
                .foregroundStyle(.secondary).selectionDisabled()
            }
          }
        } header: {
          HStack {
            Text(r.label)
              .help(hidden(r) ? "Show the \(r.name.lowercased()) sessions" : "Hide the \(r.name.lowercased()) sessions")
            // "+" by the Cloud's heading, for an admin, as on the website's column.
            if r == .cloud, let w = whereOla, w.mayMakeProjects {
              Spacer()
              Button { Task { await w.newProject() } } label: { Image(systemName: "plus") }
                .buttonStyle(.borderless).disabled(w.makingProject).accessibilityLabel("New Project")
            }
          }
        }
      }
    }
    .listStyle(.sidebar)
    .darkFrame()
    // The projects as the server lists them now (OLA-596: a project made on the website after launch
    // was missing until the app restarted). Same project, same config: nothing reconnects.
    .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
      Task { await whereOla?.refreshCloud() }
    }
    .onDeleteCommand { if let s = store.selected, store.runtime != .cloud { deleting = s } }
    .alert("Rename session", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
      TextField("Name", text: $newTitle)
      Button("Rename") { if let s = renaming { Task { await store.rename(s.id, to: newTitle) } } }
      Button("Cancel", role: .cancel) {}
    }
    .confirmationDialog("Delete \u{201C}\(deleting?.title ?? "")\u{201D}?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
      Button("Delete Session", role: .destructive) { if let s = deleting { Task { await store.delete(s.id) } } }
    } message: {
      Text("The conversation is deleted on the machine, for the phone too. Files Ola made stay in the folder.")
    }
  }

}

/// A project's commands, as on the website's "…" (Rail.tsx): Turn Off while its computer is on and the
/// person is not a reader; Rename and Delete for its owner only. The row's context menu.
struct ProjectMenu: View {
  var whereOla: WhereOlaWorks
  var project: CloudProject
  var body: some View {
    if whereOla.cloudOn[project.slug] != nil, project.role != "viewer" {
      Button("Turn Off") { Task { await whereOla.turnOff(project.slug) } }
    }
    if project.role == "owner" {
      Button("Rename\u{2026}") { whereOla.renamingProject = project }
      Button("Delete Project\u{2026}", role: .destructive) { whereOla.deletingProject = project }
    }
  }
}

extension View {
  /// The Rename and Delete dialogs of the projects (ProjectMenu), and a refusal in the app server's words.
  func projectDialogs(_ w: WhereOlaWorks?) -> some View { modifier(ProjectDialogs(whereOla: w)) }
}

private struct ProjectDialogs: ViewModifier {
  var whereOla: WhereOlaWorks?
  @State private var newName = ""
  func body(content: Content) -> some View {
    content
      .alert("Rename", isPresented: Binding(get: { whereOla?.renamingProject != nil }, set: { if !$0 { whereOla?.renamingProject = nil } })) {
        TextField("The project\u{2019}s name", text: $newName)
        Button("Rename") {
          if let w = whereOla, let p = w.renamingProject { let n = newName; Task { await w.renameProject(p.slug, to: n) } }
        }
        .disabled(newName.trimmingCharacters(in: .whitespaces).isEmpty)
        Button("Cancel", role: .cancel) {}
      }
      .onChange(of: whereOla?.renamingProject) { _, p in if let p { newName = p.name } }
      .confirmationDialog("Delete \u{201C}\(whereOla?.deletingProject?.name ?? "")\u{201D}?", isPresented: Binding(get: { whereOla?.deletingProject != nil }, set: { if !$0 { whereOla?.deletingProject = nil } }), titleVisibility: .visible) {
        Button("Delete it for good", role: .destructive) {
          if let w = whereOla, let p = w.deletingProject { Task { await w.deleteProject(p.slug) } }
        }
        Button("Keep it", role: .cancel) {}
      } message: {
        Text("Its files, its conversation and any pages it published are removed, for everyone in the project. This cannot be undone.")
      }
      .alert(PowerWords.title(turningOn: whereOla?.powerAsk?.turnOn ?? false), isPresented: Binding(get: { whereOla?.powerAsk != nil }, set: { if !$0 { whereOla?.powerAsk = nil } })) {
        Button(PowerWords.yes(turningOn: whereOla?.powerAsk?.turnOn ?? false)) {
          if let w = whereOla, let a = w.powerAsk { Task { await w.flipPower(a) } }
        }
        Button("Cancel", role: .cancel) {}
      }
      .alert(whereOla?.projectProblem ?? "", isPresented: Binding(get: { whereOla?.projectProblem != nil }, set: { if !$0 { whereOla?.projectProblem = nil } })) {
        Button("OK", role: .cancel) {}
      }
  }
}

/// A project in the sidebar's Cloud list (OLA-596): its name and when it last changed, drawn as a
/// session's row is, so the cloud and this Mac read as two lists of the same kind.
struct ProjectRow: View {
  var project: CloudProject
  var running: Bool = false
  var needsYou: Bool = false
  /// Its computer is on: false, or true while Ola is working there; nil while it is off.
  var on: Bool? = nil
  var body: some View {
    SessionRow(session: SessionInfo(id: project.slug, title: project.name, created: project.changedAt ?? .distantPast, updated: project.changedAt ?? .distantPast),
               running: running, unseen: false, needsYou: needsYou, showsTime: project.changedAt != nil, on: on != nil, working: on == true)
  }
}

struct RuntimeSection: Identifiable {
  let runtime: Runtime
  let store: OlaStore
  var id: Runtime { runtime }
}

/// A session in the sidebar: the system's row, its title, the time, and a dot only when there is
/// something to see (working, needs a yes, finished unseen).
struct SessionRow: View {
  var session: SessionInfo
  var running: Bool
  var unseen: Bool
  var needsYou: Bool
  /// "Needs your yes" or "Waits for your answer" (OLA-321).
  var waiting: String? = nil
  /// false for a project whose server sent no date.
  var showsTime = true
  /// A cloud project: whether its computer is on (the orange dot left of its name, as on the
  /// website). nil for a session, which has no such dot and no room kept for one.
  var on: Bool? = nil
  /// Ola is working in that project: the dot pulses, as on the website.
  var working = false

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 6) {
      if let on {
        Group {
          if on { OnDot(working: working) } else { Color.clear.frame(width: 7, height: 7).accessibilityHidden(true) }
        }
        .alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 3.5 }
      }
      VStack(alignment: .leading, spacing: 1) {
        Text(session.title).foregroundStyle(Ola.onRoom).lineLimit(1).truncationMode(.tail)
        if needsYou { Text(waiting ?? "Needs your yes").font(.system(size: Metrics.meta, weight: .medium)).foregroundStyle(Ola.vermilionText) }
      }
      Spacer(minLength: Space.xs)
      Hopping(running: running) { hopping in
        ZStack {
          if needsYou { Circle().fill(Ola.vermilion).frame(width: 7, height: 7) }
          else if hopping { ListHop() }
          else if unseen { Circle().fill(Ola.vermilion).frame(width: 6, height: 6) }
        }
      }
      .frame(width: needsYou || running || unseen ? 10 : 0, height: 8)
      .alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 3.5 }
      if showsTime || running { Text(running ? "now" : shortTime(session.updated)).font(.system(size: Metrics.meta)).foregroundStyle(.secondary).monospacedDigit() }
    }
    .help(session.title)
  }
}

struct MachineFooter: View {
  var store: OlaStore
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Rectangle().fill(Ola.roomRule).frame(height: 1)
      HStack(spacing: Space.s + 2) {
        DeskMark(lit: store.connection == .open, working: !store.running.isEmpty)
        VStack(alignment: .leading, spacing: 1) {
          Text(title).font(OlaFont.sans(Metrics.ui, .medium)).foregroundStyle(Ola.onRoom).lineLimit(1)
          Text(place).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.dim).lineLimit(1).truncationMode(.middle)
        }
      }
      .padding(.horizontal, Space.l).padding(.vertical, Space.m)
    }
  }
  /// Where the agent is: the machine's short name, or "This Mac" and the folder; never an address.
  var place: String {
    guard let host = store.config?.url.host() else { return "" }
    if host == "127.0.0.1" || host == "localhost" {
      return LocalSettings.folder.map { "This Mac \u{00B7} \($0.lastPathComponent)" } ?? "This Mac"
    }
    return host.components(separatedBy: ".").first ?? host
  }

  var title: String {
    switch store.connection {
    case .open: store.running.isEmpty ? "The machine is idle" : store.running.count == 1 ? "Working on 1 session" : "Working on \(store.running.count) sessions"
    case .connecting: "Connecting"
    case .lost: "Not answering"
    case .refused: "Password refused"
    case .notSetUp: "Not connected"
    }
  }
}

/// The machine from the landing page, small: a box with its lights. Lamp yellow while it works.
struct DeskMark: View {
  var lit: Bool
  var working: Bool
  var body: some View {
    ZStack(alignment: .bottomLeading) {
      RoundedRectangle(cornerRadius: 2.5).fill(Ola.field).frame(width: 28, height: 20)
        .overlay(RoundedRectangle(cornerRadius: 2.5).strokeBorder(Ola.ruleStrong, lineWidth: 0.5))
      HStack(spacing: 2.5) {
        Circle().fill(lit ? Ola.leaf : Ola.ink3).frame(width: 3.5, height: 3.5)
        Circle().fill(working ? Ola.lamp : Ola.rule).frame(width: 3.5, height: 3.5)
      }
      .padding(4)
      HStack(spacing: 1.5) { ForEach(0..<4, id: \.self) { _ in Rectangle().fill(Ola.ink3).frame(width: 1, height: 6) } }
        .offset(x: 17, y: -11)
    }
    .frame(width: 28, height: 20)
  }
}

// MARK: files of the project

struct FilesPanel: View {
  var store: OlaStore
  /// A cloud project's panel has two views, as the website's: its files, and what Ola made.
  enum Tab: String { case files, made }
  @State private var tab: Tab
  @State private var preview: URL?
  @State private var loading: String?
  @State private var problem: String?
  /// The file whose Delete waits for the person's yes.
  @State private var deleting: FileEntry?
  /// The page whose publish sheet is open.
  @State private var publishing: String?
  @Environment(\.openWindow) private var openWindow
  @Environment(\.addFiles) private var addFiles

  init(store: OlaStore, tab: Tab = .files) {
    self.store = store
    _tab = State(initialValue: tab)
  }

  var folder: String { store.projectFolder.replacingOccurrences(of: "/Users/admin", with: "~") }
  var cloud: Bool { store.config?.account == true }
  var showsMade: Bool { cloud && tab == .made }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .center, spacing: Space.s) {
        if cloud {
          Picker("", selection: $tab) {
            Text("Files").tag(Tab.files)
            Text(MadeWords.tab).tag(Tab.made)
          }
          .pickerStyle(.segmented).labelsHidden().fixedSize()
        } else {
          VStack(alignment: .leading, spacing: 1) {
            Text("Files").font(OlaFont.sans(Metrics.ui, .semibold)).foregroundStyle(Ola.ink)
            Text(folder).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3).lineLimit(1).truncationMode(.middle).help(folder)
          }
        }
        Spacer()
        if let addFiles, store.mayChangeFiles, !showsMade {
          Button("Add files", action: addFiles.files).buttonStyle(LinkButton(weight: .semibold)).disabled(store.uploading != nil)
        }
        Button { Task { if showsMade { await store.loadMade() } else { await reload() } } } label: {
          Image(systemName: "arrow.clockwise").font(.system(size: Metrics.ui - 1, weight: .medium)).frame(width: 24, height: 22).contentShape(Rectangle())
            .hoverFill(Ola.paperHover)
        }
        .buttonStyle(.plain).foregroundStyle(Ola.ink2).help(showsMade ? "Reload what Ola made" : "Reload the files")
      }
      .padding(.leading, Space.l).padding(.trailing, Space.s).padding(.vertical, Space.s + 2)
      Rectangle().fill(Ola.rule).frame(height: 1)
      if FilesActivity.shown(store), !showsMade {
        FilesActivity(store: store).padding(.horizontal, Space.l).padding(.vertical, Space.s)
        Rectangle().fill(Ola.rule).frame(height: 1)
      }
      ScrollView {
        if showsMade {
          MadeRows(store: store, open: { open(FileEntry(path: $0, isDirectory: false)) }, page: { path in MacViewer.page(path, store: store, openWindow: openWindow) }, publish: { publishing = $0 }, loading: loading)
            .padding(.horizontal, Space.s).padding(.vertical, 6)
        } else {
          VStack(alignment: .leading, spacing: 0) {
            FolderRows(store: store, path: "", depth: 0, open: open, page: { path in MacViewer.page(path, store: store, openWindow: openWindow) }, loading: loading,
                       delete: store.mayChangeFiles ? { deleting = $0 } : nil)
            if store.files[""]?.isEmpty == true {
              Text("Nothing here yet. What Ola makes appears here.").font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.ink3).padding(Space.s)
            }
          }
          .padding(.horizontal, Space.s).padding(.vertical, 6)
        }
      }
      if let problem {
        Label(problem, systemImage: "exclamationmark.circle").font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.vermilionText).padding(Space.m)
      }
    }
    .background(Ola.margin)
    // Delete, with the website's words: the path, what it means, and Keep it.
    .confirmationDialog(CloudFiles.deleteTitle(deleting?.path ?? ""), isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
      if let f = deleting {
        Button(CloudFiles.deleteButton(f.path), role: .destructive) { Task { await store.deleteFile(f.path) } }
        Button(CloudFiles.keep, role: .cancel) {}
      }
    } message: {
      Text(CloudFiles.deleteNotice)
    }
    .quickLookPreview($preview)
    .sheet(item: Binding(get: { publishing.map { PagePath(path: $0) } }, set: { publishing = $0?.path })) { p in
      PublishSheet(store: store, page: p.path) { publishing = nil }
    }
    .task { if store.files[""] == nil { await reload() } }
    // What Ola made is read when it is shown (a look: it never turns the computer on).
    .task(id: showsMade) { if showsMade { await store.loadMade() } }
    .onChange(of: store.running.count) { _, _ in Task { await reload(); if showsMade { await store.loadMade() } } }
  }

  func reload() async {
    await store.loadFiles("")
    for key in store.files.keys where !key.isEmpty { await store.loadFiles(key) }
  }

  /// Quick Look needs a local file: the bytes are fetched into the cache folder first.
  func open(_ f: FileEntry) {
    loading = f.path
    problem = nil
    Task {
      defer { loading = nil }
      do {
        let data = try await store.read(f.path)
        let url = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("ola-files").appendingPathComponent(f.path)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: url)
        preview = url
      } catch {
        problem = "\(f.name) could not be opened."
      }
    }
  }
}

/// What Ola made, by kind, then what it downloaded and the links elsewhere (the website's panel).
/// A thing opens as a file does here; the owner's Publish is on a page, in its row and its menu.
struct MadeRows: View {
  var store: OlaStore
  var open: (String) -> Void
  var page: (String) -> Void
  var publish: (String) -> Void
  var loading: String?
  @Environment(\.openURL) private var openURL

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if let m = store.made {
        ForEach(m.groups) { g in
          heading(g.title, count: g.things.count)
          ForEach(g.things) { t in row(t) }
        }
        if m.things.isEmpty { Text(MadeWords.nothing).font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.ink3).padding(Space.s) }
        if !m.sources.isEmpty {
          heading(MadeWords.sources, count: m.sources.count)
          ForEach(m.sources) { t in row(t) }
        }
        if !m.links.isEmpty {
          heading(MadeWords.elsewhere, count: m.links.count)
          ForEach(m.links) { l in link(l) }
        }
      } else if let p = store.madeProblem {
        Text(p).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.vermilionText).padding(Space.s).fixedSize(horizontal: false, vertical: true)
      } else {
        ProgressView().controlSize(.small).padding(Space.s)
      }
    }
  }

  func heading(_ title: String, count: Int) -> some View {
    (Text(title).font(OlaFont.sans(Metrics.meta, .semibold)).foregroundColor(Ola.ink2) + Text("  \(count)").font(OlaFont.sans(Metrics.meta)).foregroundColor(Ola.ink3))
      .padding(.horizontal, 4).padding(.top, Space.m).padding(.bottom, 4)
  }


  var mayPublish: Bool { store.site?.offersPublish == true }

  func row(_ t: MadeThing) -> some View {
    let address = store.site?.address(of: t.file, copies: t.copies)
    return HStack(alignment: .firstTextBaseline, spacing: 6) {
      Image(systemName: MadeIcons.of(t.kind)).font(.system(size: Metrics.ui - 2)).foregroundStyle(Ola.ink3).frame(width: 16)
      VStack(alignment: .leading, spacing: 1) {
        Text(t.title).font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.ink).lineLimit(2)
        Text(madeLine(t, site: store.site)).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3).lineLimit(2).truncationMode(.tail)
      }
      Spacer(minLength: Space.xs)
      if loading == t.file { ProgressView().controlSize(.mini) }
      if mayPublish, t.publishable, let f = t.file {
        Button(address == nil ? MadeWords.publish : MadeWords.published) { publish(f) }.buttonStyle(LinkButton(weight: .semibold))
      }
    }
    .padding(.horizontal, 4).padding(.vertical, 4)
    .contentShape(Rectangle())
    .hoverFill(Ola.paperHover, radius: 4)
    .onTapGesture { openThing(t) }
    .contextMenu {
      if t.file != nil { Button(MadeWords.open) { openThing(t) } }
      if mayPublish, t.publishable, let f = t.file { Button(address == nil ? "\(MadeWords.publish)\u{2026}" : "\(MadeWords.published)\u{2026}") { publish(f) } }
      if let address {
        Button(PublishWords.copy) { Pasteboard.copy(address) }
        Button("Open \(MadeWords.short(address))") { if let u = URL(string: address) { openURL(u) } }
      }
    }
  }

  func openThing(_ t: MadeThing) {
    guard let f = t.file else { return }
    if f.lowercased().hasSuffix(".html") || f.lowercased().hasSuffix(".htm") { page(f) } else { open(f) }
  }

  func link(_ l: ProjectLink) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 6) {
      Image(systemName: "arrow.up.right.square").font(.system(size: Metrics.ui - 2)).foregroundStyle(Ola.ink3).frame(width: 16)
      VStack(alignment: .leading, spacing: 1) {
        Text(l.label).font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.ink)
        Text(MadeWords.shortAddress(l.url)).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3)
        if let n = l.note { Text(n).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3).fixedSize(horizontal: false, vertical: true) }
      }
      Spacer(minLength: 0)
    }
    .padding(.horizontal, 4).padding(.vertical, 4)
    .contentShape(Rectangle())
    .hoverFill(Ola.paperHover, radius: 4)
    .onTapGesture { openURL(l.url) }
  }
}

struct FolderRows: View {
  var store: OlaStore
  var path: String
  var depth: Int
  var open: (FileEntry) -> Void
  var page: (String) -> Void
  var loading: String?
  /// Delete in a file's context menu (a cloud project the person may change).
  var delete: ((FileEntry) -> Void)? = nil
  @State private var expanded: Set<String> = []

  var body: some View {
    ForEach(store.files[path] ?? []) { f in
      HStack(spacing: 6) {
        if f.isDirectory {
          Image(systemName: "chevron.right").font(.system(size: 8, weight: .bold)).foregroundStyle(Ola.ink3).rotationEffect(.degrees(expanded.contains(f.path) ? 90 : 0)).frame(width: 10)
        } else { Color.clear.frame(width: 10) }
        Image(systemName: f.isDirectory ? "folder" : icon(f.name)).font(.system(size: Metrics.ui - 2)).foregroundStyle(Ola.ink3).frame(width: 16)
        VStack(alignment: .leading, spacing: 0) {
          Text(f.name).font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.ink).lineLimit(1).truncationMode(.middle)
          // Who changed it last, from the project's record (OLA-224).
          if !f.isDirectory, let made = store.madeByFiles[f.path] {
            Text(MadeByWords.file(made)).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3).lineLimit(1).truncationMode(.tail)
          }
        }
        Spacer(minLength: Space.xs)
        if loading == f.path { ProgressView().controlSize(.mini) }
        if f.name.hasSuffix(".html") || f.name.hasSuffix(".htm") {
          Button("Open") { page(f.path) }.buttonStyle(LinkButton(weight: .semibold)).help("Open the page in its own window")
        }
      }
      .padding(.leading, CGFloat(depth) * 14 + 4).padding(.trailing, Space.s)
      .frame(minHeight: 24).padding(.vertical, store.madeByFiles[f.path] == nil || f.isDirectory ? 0 : 2)
      .contentShape(Rectangle())
      .hoverFill(Ola.paperHover, radius: 4)
      .onTapGesture {
        if f.isDirectory {
          if expanded.contains(f.path) { expanded.remove(f.path) } else {
            expanded.insert(f.path)
            Task { await store.loadFiles(f.path) }
          }
        } else { open(f) }
      }
      .help(f.isDirectory ? f.path : "Quick Look \(f.name)")
      .contextMenu {
        if let delete, !f.isDirectory { Button("Delete\u{2026}") { delete(f) } }
      }
      if f.isDirectory, expanded.contains(f.path) {
        FolderRows(store: store, path: f.path, depth: depth + 1, open: open, page: page, loading: loading, delete: delete)
      }
    }
  }

  func icon(_ name: String) -> String {
    let ext = (name as NSString).pathExtension.lowercased()
    switch ext {
    case "csv", "xlsx", "tsv": return "tablecells"
    case "md", "txt": return "doc.plaintext"
    case "py", "js", "mjs", "sh", "swift", "ts", "r": return "chevron.left.forwardslash.chevron.right"
    case "html", "htm": return "globe"
    case "png", "jpg", "jpeg", "gif", "svg", "webp": return "photo"
    case "pdf": return "doc.richtext"
    default: return "doc"
    }
  }
}

// MARK: a page the agent built
// The page lives on the machine (in Mac-local mode, in the chosen folder): it is served to the web
// view through PageScheme (Shared/PageScheme.swift), which reads each file from the opencode server.

/// The sidebar in a dark style (OLA-221): the style's frame color instead of the system's material,
/// so Graphite's near-black and Ink's navy are what is seen. Light mode and Standard are untouched.
private struct DarkFrame: ViewModifier {
  @Environment(\.colorScheme) private var scheme
  func body(content: Content) -> some View {
    if scheme == .dark, ThemeBox.shared.style != .standard {
      content.scrollContentBackground(.hidden).background(Ola.room)
    } else {
      content
    }
  }
}

extension View {
  func darkFrame() -> some View { modifier(DarkFrame()) }
}
