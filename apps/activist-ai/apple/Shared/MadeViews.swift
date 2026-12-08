import OlaKit
import SwiftUI
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// Made by Ola, Publish and a cloud project's Settings in both apps (Bart, Dec 8: as the website
/// does). The words are the website's (Things.tsx, PublishSheet.tsx, Settings.tsx, WebSetting.tsx);
/// the controls are the system's own.

enum MadeIcons {
  /// One symbol per kind, from the one set the apps use.
  static func of(_ kind: String) -> String {
    switch kind {
    case "site", "dashboard": "globe"
    case "chart": "chart.bar"
    case "image": "photo"
    case "table": "tablecells"
    case "document": "doc.text"
    case "filedoc": "doc.richtext"
    case "source": "magnifyingglass"
    default: "doc"
    }
  }
}

enum Pasteboard {
  static func copy(_ s: String) {
    #if os(macOS)
    NSPasteboard.general.clearContents()
    NSPasteboard.general.setString(s, forType: .string)
    #else
    UIPasteboard.general.string = s
    #endif
  }
}

/// The second line of a thing in the list: a page says where it is, anything else who made it and when.
func madeLine(_ t: MadeThing, site: SiteStatus?) -> String {
  if t.beingMade { return MadeWords.beingMade + " \u{00B7} " + t.byline }
  if t.kind == "site" { return MadeWords.site(t, published: site?.address(of: t.file, copies: t.copies)) }
  if t.kind == "source" { return MadeWords.source(t) }
  return t.byline
}

// MARK: Publish (PublishSheet.tsx)

/// The owner's sheet before a page goes on the public web: exactly the files that would become
/// public and the address, the yes for that list, and Unpublish. The app server checks the files
/// for passwords and private data first, and publishes only the list that was shown.
struct PublishSheet: View {
  var store: OlaStore
  var page: String
  var close: () -> Void
  /// Screenshots: the plan as the app server would give it, without asking.
  var previewPlan: SitePlan? = nil
  @State private var whole = false
  @State private var plan: SitePlan?
  @State private var problem: String?
  @State private var busy: Busy?
  @State private var finished: SiteDone?
  @State private var gone = false
  @State private var sure = false
  @Environment(\.openURL) private var openURL

  enum Busy { case looking, publishing, unpublishing }

  var folder: String? { PublishWords.folder(of: page) }
  /// What the address shows now (the project has one address), unless it was just taken down.
  var published: String? { gone ? nil : finished?.url ?? plan?.publishedURL ?? store.site?.published?.url }
  var title: String { PublishWords.title(again: published != nil) }

  var body: some View {
    #if os(macOS)
    VStack(alignment: .leading, spacing: 0) {
      Text(title).font(.title3.weight(.semibold)).padding(.horizontal, 20).padding(.top, 18)
      form
      Divider()
      HStack { buttons }.padding(16)
    }
    .frame(width: 500, height: 560)
    #else
    NavigationStack {
      form
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button(finished != nil || gone ? PublishWords.close : PublishWords.cancel, action: close).disabled(busy == .publishing || busy == .unpublishing) } }
        .safeAreaInset(edge: .bottom) { VStack(spacing: 10) { buttons }.padding().background(.bar) }
    }
    #endif
  }

  var form: some View {
    Form {
      Section {
        Text(plan?.card.lede ?? PublishWords.lede(files: 1)).fixedSize(horizontal: false, vertical: true)
        if let folder {
          Picker("", selection: $whole) {
            Text(PublishWords.thisPage).tag(false)
            Text(PublishWords.everything(folder)).tag(true)
          }
          .labelsHidden()
          #if os(macOS)
          .pickerStyle(.radioGroup)
          #else
          .pickerStyle(.inline)
          #endif
          .disabled(busy != nil)
        }
      }
      if busy == .looking {
        Section { Label { Text(PublishWords.looking) } icon: { ProgressView().controlSize(.small) } }
      }
      if let problem {
        Section { Text(problem).foregroundStyle(Ola.vermilionText).fixedSize(horizontal: false, vertical: true) }
      }
      if let d = finished {
        Section { Text(PublishWords.done(d)).fixedSize(horizontal: false, vertical: true) }
      }
      if gone {
        Section { Text(PublishWords.gone) }
      }
      // The address: the list's, or what is published there; copied, or opened in the browser.
      if busy != .looking, let line = plan.flatMap({ finished == nil ? $0.card.addressLine : nil }) ?? published.map(MadeWords.short) {
        Section {
          LabeledContent {
            if let url = published {
              HStack {
                Button(PublishWords.copy) { Pasteboard.copy(url) }
                Button(MadeWords.open) { if let u = URL(string: url) { openURL(u) } }
              }
            }
          } label: {
            Text(line).textSelection(.enabled)
          }
        }
      }
      if let c = plan?.card, finished == nil {
        Section {
          ForEach(Array(c.files.enumerated()), id: \.offset) { i, f in
            LabeledContent(f, value: i < (c.fileNotes ?? []).count ? c.fileNotes![i] : "")
          }
          if let l = c.leftOut { Text(l).foregroundStyle(.secondary) }
          ForEach(c.warnings, id: \.self) { w in Text(w).foregroundStyle(Ola.vermilionText).fixedSize(horizontal: false, vertical: true) }
        } header: {
          if let h = c.heading { Text(h) }
        }
      }
      if let aup = plan?.card.aup ?? store.site?.acceptableUse {
        Section { Text(aup).font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true) }
      }
    }
    .formStyle(.grouped)
    .task(id: whole) { await look() }
  }

  @ViewBuilder var buttons: some View {
    if let p = plan, finished == nil {
      Button { Task { await publish(p) } } label: { Text(busy == .publishing ? PublishWords.publishing : p.card.yes).frame(maxWidth: stretched) }
        .buttonStyle(.borderedProminent).tint(Ola.blue).keyboardShortcut(.defaultAction).disabled(busy != nil)
    }
    if published != nil || finished != nil {
      Button(role: .destructive) { Task { await unpublish() } } label: {
        Text(busy == .unpublishing ? PublishWords.takingDown : sure ? PublishWords.sure : PublishWords.unpublish).frame(maxWidth: stretched)
      }
      .disabled(busy != nil)
    }
    #if os(macOS)
    Spacer()
    Button(finished != nil || gone ? PublishWords.close : PublishWords.cancel, action: close)
      .keyboardShortcut(.cancelAction).disabled(busy == .publishing || busy == .unpublishing)
    #endif
  }

  var stretched: CGFloat? {
    #if os(macOS)
    nil
    #else
    .infinity
    #endif
  }

  func look() async {
    if let previewPlan { plan = previewPlan; return }
    busy = .looking
    problem = nil
    plan = nil
    defer { if busy == .looking { busy = nil } }
    do { plan = try await store.sitePlan(page: page, whole: whole) } catch { problem = (error as? CloudProblem)?.text ?? PublishWords.failed }
  }

  func publish(_ p: SitePlan) async {
    busy = .publishing
    problem = nil
    defer { busy = nil }
    do {
      finished = try await store.publishSite(p)
      gone = false
    } catch {
      problem = (error as? CloudProblem)?.text ?? PublishWords.failed
      // The files changed since the list was shown: the new list.
      if problem != nil { Task { await look() } }
    }
  }

  func unpublish() async {
    guard sure else { sure = true; return }
    busy = .unpublishing
    problem = nil
    defer { busy = nil }
    do {
      try await store.unpublishSite()
      gone = true
      finished = nil
      sure = false
    } catch {
      problem = (error as? CloudProblem)?.text ?? PublishWords.failed
    }
  }
}

// MARK: a cloud project's Settings (Settings.tsx, WebSetting.tsx)

/// The website's Settings for a cloud project, as sections of a Form: the two fallbacks and "When a
/// request looks like a stretch" (the owner changes them), web search and downloads (owners and
/// members), and the room the project takes. `parts` picks which, for the Mac's panes.
struct CloudProjectSettingsSections: View {
  struct Parts: OptionSet {
    let rawValue: Int
    static let fallbacks = Parts(rawValue: 1)
    static let web = Parts(rawValue: 2)
    static let room = Parts(rawValue: 4)
    static let all: Parts = [.fallbacks, .web, .room]
  }
  var store: OlaStore
  var parts: Parts = .all
  /// The first section's header (the project's name, on the Mac).
  var header: String? = nil
  @State private var asking: Fallback?
  @State private var busy = false

  var body: some View {
    Group {
      if let s = store.projectSettings {
        if parts.contains(.fallbacks) {
          fallback(.hosted, s, header: header)
          fallback(.claude, s)
          if s.setUp { stretch(s) }
        }
        if parts.contains(.web), let w = s.web { web(w, canWrite: s.canWrite, header: parts.contains(.fallbacks) ? nil : header) }
        if parts.contains(.room) { room(s.disk) }
      } else {
        Section {
          Text(store.settingsProblem ?? SettingsWords.loading).foregroundStyle(store.settingsProblem == nil ? Color.secondary : Ola.vermilionText)
        } header: {
          if let header { Text(header) }
        }
      }
      if store.projectSettings != nil, let p = store.settingsProblem {
        Section { Text(p).foregroundStyle(Ola.vermilionText).fixedSize(horizontal: false, vertical: true) }
      }
    }
    .disabled(busy)
    .task { await store.loadProjectSettings() }
    .alert(SettingsWords.confirmTitle(asking ?? .hosted), isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } })) {
      Button(SettingsWords.turnOn) { if let f = asking { act { await store.setCloudFallback(f, on: true) } }; asking = nil }
      Button(SettingsWords.notNow, role: .cancel) { asking = nil }
    } message: {
      Text(SettingsWords.consent(asking ?? .hosted, provider: store.projectSettings?.provider ?? "an outside company"))
    }
  }

  func act(_ f: @escaping () async -> Void) {
    busy = true
    Task {
      await f()
      busy = false
    }
  }

  @ViewBuilder func fallback(_ f: Fallback, _ s: ProjectSettings, header: String? = nil) -> some View {
    let i = s.info(f)
    Section {
      Toggle(isOn: Binding(get: { i.enabled }, set: { on in if on { asking = f } else { act { await store.setCloudFallback(f, on: false) } } })) {
        Text(f == .claude ? SettingsWords.claudeName : SettingsWords.hostedName)
        Text(SettingsWords.say(f, on: i.enabled, provider: s.provider))
      }
      .disabled(!i.switchable)
      if !i.enabled, let u = i.unavailable { note(u) }
      if !i.canChange { note(SettingsWords.ownerOnly) }
      if i.enabled {
        fact(SettingsWords.thisMonth, i.monthLine)
        fact(SettingsWords.whenUsed, SettingsWords.whenUsedText(f))
        fact(SettingsWords.whatLeaves, SettingsWords.whatLeavesText(f, provider: s.provider))
      }
    } header: {
      if let header { Text(header) }
    }
  }

  @ViewBuilder func stretch(_ s: ProjectSettings) -> some View {
    Section {
      Picker(SettingsWords.stretch, selection: Binding(get: { s.shownStretch }, set: { m in act { await store.setStretch(m) } })) {
        ForEach(s.stretchChoices, id: \.self) { m in
          VStack(alignment: .leading, spacing: 2) {
            Text(m.label)
            Text(SettingsWords.stretchHint(m, handTo: s.handTo)).font(.footnote).foregroundStyle(.secondary)
          }
          .tag(m)
        }
      }
      #if os(macOS)
      .pickerStyle(.radioGroup)
      #else
      .pickerStyle(.inline)
      #endif
      .disabled(!s.owner)
      if s.stretch == .handover, s.on.count == 2 {
        Picker(SettingsWords.whereItGoes, selection: Binding(get: { s.stretchTo }, set: { f in act { await store.setStretchTo(f) } })) {
          Text(SettingsWords.goesTo(.hosted)).tag(Fallback.hosted)
          Text(SettingsWords.goesTo(.claude)).tag(Fallback.claude)
        }
        .pickerStyle(.segmented)
        .disabled(!s.owner)
      }
    }
  }

  @ViewBuilder func web(_ w: WebAccess, canWrite: Bool, header: String? = nil) -> some View {
    Section {
      Toggle(isOn: Binding(get: { w.always }, set: { on in act { await store.setWebAlways(on) } })) {
        Text(SettingsWords.webName)
        Text(SettingsWords.webSay(w))
      }
      .disabled(!canWrite)
      if !canWrite { note(SettingsWords.webWho) }
      ForEach(SettingsWords.webFacts(w), id: \.0) { f in fact(f.0, f.1) }
    } header: {
      if let header { Text(header) }
    }
  }

  @ViewBuilder func room(_ d: DiskUse?) -> some View {
    Section {
      if let d {
        Text(SettingsWords.roomLine(d))
        ProgressView(value: Double(d.used), total: Double(max(d.total, 1))).tint(Ola.blue)
        ForEach(SettingsWords.roomFacts(d), id: \.0) { f in fact(f.0, f.1) }
      } else {
        Text(SettingsWords.roomUnknown).foregroundStyle(.secondary)
      }
    } header: {
      Text(SettingsWords.room)
    }
  }

  func fact(_ name: String, _ text: String) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(name).font(.subheadline.weight(.semibold))
      Text(text).font(.subheadline).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
    }
  }

  func note(_ text: String) -> some View {
    Text(text).font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
  }
}

/// A page or file path as a sheet's item.
struct PagePath: Identifiable { var path: String; var id: String { path } }
