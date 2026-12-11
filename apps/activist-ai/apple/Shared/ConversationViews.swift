import OlaKit
import SwiftUI

/// One request and what came of it: Bart's words, the run (steps that fold away), the answer.
struct TurnView: View {
  var turn: Turn
  var isLast: Bool
  /// "Ask Claude instead", under a finished Ola reply (only when Fallback to Claude is on).
  var askClaude: (() -> Void)?
  /// "Ask the hosted model instead" (only when Fallback to the hosted open model is on).
  var askHosted: (() -> Void)? = nil
  /// The hosted model's provider, for the line under its replies.
  var hostedProvider: String? = nil
  /// The Mac app (OLA-337): "Try again with" under every finished request, with every model that can
  /// do it here (Ola, the hosted open model and its picked choices, Claude). Empty: the switches' way.
  var tryAgain: [EngineChoice] = []
  var retry: ((EngineChoice) -> Void)? = nil
  /// View on what the run made.
  var view: ((ResultItem) -> Void)?
  /// A file's bytes, for the pictures shown inline.
  var load: ((String) async -> Data?)?
  /// Files this turn made that neither its steps nor the record know (the cloud's file list by time).
  var alsoMade: [String] = []
  /// "This was wrong" under it (a cloud project, as the website's WrongMark): kept as a test or not,
  /// and the yes or the Undo (nil: not offered here).
  var wrongMarked = false
  var markWrong: ((_ marked: Bool, _ why: String) async throws -> Void)? = nil
  /// "and 2 more pictures" pressed: every picture inline.
  @State private var allPictures = false
  @State private var askingWrong = false

  var body: some View {
    VStack(alignment: .leading, spacing: Space.l) {
      RequestView(turn: turn)
      // A thank-you gets only its reaction: no run line, no reply.
      if !turn.reactionOnly {
        if !turn.steps.isEmpty || !turn.shownNotes.isEmpty || turn.isRunning { RunView(turn: turn, isLast: isLast) }
        if let notice = turn.notice {
          Label(notice, systemImage: "arrow.clockwise").font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.ink2)
        }
        if !turn.shownAnswer.isEmpty { MarkdownView(text: turn.shownAnswer) }
        if turn.engine == .hosted, !turn.isRunning, !turn.shownAnswer.isEmpty {
          Text(FallbackWords.hostedAnswered(hostedProvider, model: turn.model)).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3)
        }
        // Pictures this turn made, under its answer (OLA-569): each as soon as its write step is done.
        let pick = load == nil ? TurnPictures.Pick(shown: [], more: []) : TurnPictures.pick(turn, also: alsoMade)
        if let load, let view, !pick.shown.isEmpty { InlinePictures(pick: pick, expanded: $allPictures, load: load, open: view) }
        if !turn.isRunning, let view {
          let rest = TurnPictures.rows(turn, pick: pick, expanded: allPictures)
          if !rest.isEmpty { ResultList(items: rest, view: view) }
        }
        // Which engine changed which files, from the project's record (OLA-224): a shell command's
        // changes too, and a turn the app closed during.
        if !turn.isRunning, let made = MadeByWords.turn(turn.changed ?? [], by: turn.engine, model: turn.model) {
          Text(made).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3).fixedSize(horizontal: false, vertical: true)
        }
        if let e = turn.error { ProblemView(problem: e) }
        else if turn.status == .stopped { Text("Stopped. What it finished is in the folder.").font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.ink3) }
        #if os(macOS)
        if retry == nil, turn.engine == .ola, !turn.isRunning, askClaude != nil || askHosted != nil {
          // One small, quiet pull-down (OLA-156), in the style of the one in the box.
          // On the right, under the answer's last line (Bart, 2026-11-18: "move it to the RIGHT side").
          HStack {
            Spacer(minLength: 0)
            QuietMenu(label: "Try again with", help: "Send this request again to another model") {
              if let askHosted { Button("Hosted", action: askHosted) }
              if let askClaude { Button("Claude", action: askClaude) }
            }
          }
        }
        #endif
      }
      // Once marked, or while the person is asked: the card, or the kept line with Undo.
      if let markWrong, wrongMarked || askingWrong {
        WrongCard(marked: wrongMarked, asking: $askingWrong, act: markWrong)
      }
      // Every finished request, whatever came of it and whoever did it (OLA-337): a failed one, the
      // first of a session, one after a question card, one with files, a thank-you.
      let again = retry != nil && TryAgain.offered(turn, choices: tryAgain)
      let wrongLink = markWrong != nil && !wrongMarked && !askingWrong
      #if os(iOS)
      // The iPhone (build 54): every action on an answer behind one quiet "…" under it (and a long
      // press on the answer), instead of loose grey words under every answer.
      if !turn.isRunning, !turn.steps.contains(where: { $0.status == .waiting }), again || wrongLink || oldTryAgain || !turn.shownAnswer.isEmpty {
        HStack {
          Menu { answerActions(again: again, wrongLink: wrongLink) } label: {
            Image(systemName: "ellipsis").font(.body.weight(.semibold)).foregroundStyle(Ola.ink3)
              .frame(width: 44, height: 32, alignment: .leading).contentShape(Rectangle())
          }
          .accessibilityLabel("More for this answer")
          Spacer(minLength: 0)
        }
        .padding(.top, -Space.s)
        .background(GeometryReader { g in Color.clear.preference(key: LastTryAgainFrame.self, value: isLast ? g.frame(in: .named(LastTryAgainFrame.space)) : nil) })
      }
      #else
      if again || wrongLink {
        HStack(alignment: .firstTextBaseline) {
          if wrongLink {
            Button(WrongWords.ask) { askingWrong = true }.buttonStyle(LinkButton(color: Ola.ink3, weight: .regular))
          }
          Spacer(minLength: 0)
          if again, let retry {
            QuietMenu(label: "Try again with", help: "Send this request again, to the model you choose") {
              ForEach(tryAgain) { c in Button(c.name) { retry(c) } }
            }
          }
        }
        // Where the latest one is drawn, so the conversation can say whether all of it is in view.
        .background(GeometryReader { g in Color.clear.preference(key: LastTryAgainFrame.self, value: isLast ? g.frame(in: .named(LastTryAgainFrame.space)) : nil) })
      }
      #endif
    }
    #if os(iOS)
    .contextMenu { if !turn.isRunning { answerActions(again: retry != nil && TryAgain.offered(turn, choices: tryAgain), wrongLink: markWrong != nil && !wrongMarked && !askingWrong) } }
    #endif
  }

  #if os(iOS)
  /// The Hosted / Claude pull-down of a phone with only the switches' way (no picked choices).
  var oldTryAgain: Bool { retry == nil && turn.engine == .ola && (askClaude != nil || askHosted != nil) }

  /// The "…" under an answer: Try again with, This was wrong, Copy.
  @ViewBuilder func answerActions(again: Bool, wrongLink: Bool) -> some View {
    if again, let retry {
      Menu("Try Again With") { ForEach(tryAgain) { c in Button(c.name) { retry(c) } } }
    } else if oldTryAgain {
      Menu("Try Again With") {
        if let askHosted { Button("Hosted", action: askHosted) }
        if let askClaude { Button("Claude", action: askClaude) }
      }
    }
    if !turn.shownAnswer.isEmpty {
      Button("Copy Answer", systemImage: "doc.on.doc") { UIPasteboard.general.string = turn.shownAnswer }
    }
    if wrongLink { Button(WrongWords.ask, systemImage: "hand.thumbsdown") { askingWrong = true } }
  }
  #endif
}

/// "This was wrong" (OLA-235), the website's WrongMark: one yes that says exactly what is kept, an
/// optional reason, and Undo once kept.
struct WrongCard: View {
  var marked: Bool
  @Binding var asking: Bool
  var act: (_ marked: Bool, _ why: String) async throws -> Void
  @State private var why = ""
  @State private var busy = false
  @State private var problem: String?

  var body: some View {
    if marked {
      HStack(alignment: .firstTextBaseline, spacing: Space.s) {
        Text(WrongWords.kept).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2).fixedSize(horizontal: false, vertical: true)
        Button(WrongWords.undo) { run(false) }.buttonStyle(LinkButton()).disabled(busy)
      }
    } else {
      VStack(alignment: .leading, spacing: Space.s) {
        Text(WrongWords.title).font(OlaFont.sans(Metrics.ui, .semibold)).foregroundStyle(Ola.ink)
        Text(WrongWords.body).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2).fixedSize(horizontal: false, vertical: true)
        VStack(alignment: .leading, spacing: 4) {
          Text(WrongWords.why).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2)
          TextField("", text: $why, axis: .vertical).lineLimit(2...5).textFieldStyle(.plain).font(OlaFont.sans(Metrics.ui)).field()
            .accessibilityLabel(WrongWords.why)
        }
        if let problem { Text(problem).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.vermilionText) }
        HStack(spacing: Space.s) {
          Button(WrongWords.yes) { run(true) }.buttonStyle(OlaButton(kind: .primary))
          Button(WrongWords.notNow) { asking = false; problem = nil }.buttonStyle(OlaButton(kind: .ghost))
        }
        .disabled(busy)
      }
      .padding(Space.m)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(RoundedRectangle(cornerRadius: 8).fill(Ola.details))
    }
  }

  func run(_ mark: Bool) {
    busy = true
    problem = nil
    Task {
      defer { busy = false }
      do {
        try await act(mark, String(why.prefix(2000)))
        asking = false
        why = ""
      } catch {
        problem = (error as? CloudProblem)?.text ?? WrongWords.failed
      }
    }
  }
}

/// The agent's reaction on Bart's message: a small chip at its leading edge.
struct ReactionChip: View {
  var reaction: Reaction
  @Environment(\.accessibilityReduceMotion) private var reduce
  @State private var shown = false
  var body: some View {
    Text(reaction.emoji)
      .font(.system(size: Metrics.ui + 1))
      .padding(.horizontal, 7).padding(.vertical, 2)
      .background(Capsule().fill(Ola.details))
      .overlay(Capsule().strokeBorder(Ola.rule, lineWidth: 1))
      .scaleEffect(shown || reduce ? 1 : 0.4)
      .opacity(shown || reduce ? 1 : 0)
      .onAppear { withAnimation(reduce ? nil : .spring(response: 0.32, dampingFraction: 0.55)) { shown = true } }
      .id(reaction)
      .accessibilityLabel("Reaction \(reaction.rawValue)")
  }
}

/// Every Claude turn says so, and every turn of the hosted open model: quiet, but there at a glance.
struct ClaudeMark: View {
  var text = "Claude"
  var body: some View {
    Text(text)
      .font(OlaFont.sans(Metrics.meta - 0.5, .semibold))
      .foregroundStyle(Ola.blue)
      .padding(.horizontal, 6).padding(.vertical, 1)
      .overlay(Capsule().strokeBorder(Ola.blue.opacity(0.45), lineWidth: 1))
      .accessibilityLabel(text == "Hosted open model" ? "Answered by the hosted open model" : "Answered by \(text)")
  }
}

/// Your words: a shaded box on the right, as on the website; everything outside it is Ola's, so
/// neither side needs a mark (Bart, Dec 8: "the claude code app just does right flush for the user,
/// left flush for claude"). The time is small and out of the way.
struct RequestView: View {
  var turn: Turn
  var body: some View {
    #if os(iOS)
    phone
    #else
    mac
    #endif
  }

  #if os(iOS)
  /// The iPhone (build 54): a soft navy-tinted bubble on the right, no time inside (the conversation
  /// prints the day and time between turns when the gap is long; a long press shows it too). Ola's
  /// reaction sits beside the bubble, never over it.
  var phone: some View {
    HStack(alignment: .bottom, spacing: Space.s) {
      Spacer(minLength: 48)
      if let r = turn.reaction {
        Text(r.emoji).font(.callout).accessibilityLabel("Reaction \(r.rawValue)").padding(.bottom, Space.xs)
      }
      VStack(alignment: .leading, spacing: Space.xs) {
        if turn.nudge == true || turn.engine != .ola {
          HStack(spacing: Space.s) {
            if turn.nudge == true { Text("Ola").font(PhoneType.small.weight(.semibold)).foregroundStyle(Ola.ink2) }
            if turn.engine == .claude { ClaudeMark() }
            if turn.engine == .hosted { ClaudeMark(text: HostedPick.name(turn.model) ?? "Hosted open model") }
          }
        }
        Text(turn.request).font(.body).foregroundStyle(Ola.ink)
          .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
      }
      .padding(.horizontal, 14).padding(.vertical, 10)
      .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Ola.bubble))
      .contextMenu {
        Button("Copy", systemImage: "doc.on.doc") { UIPasteboard.general.string = turn.request }
        Text(turn.at.formatted(date: .abbreviated, time: .shortened))
      }
    }
  }
  #endif

  var mac: some View {
    HStack(spacing: 0) {
      Spacer(minLength: 56)
      VStack(alignment: .leading, spacing: 3) {
        HStack(alignment: .firstTextBaseline, spacing: Space.s) {
          // A nudge is Ola's own words to itself; a request needs no name.
          if turn.nudge == true { Text("Ola").font(OlaFont.sans(Metrics.meta, .semibold)).foregroundStyle(Ola.ink3) }
          Text(turn.at.formatted(date: .omitted, time: .shortened)).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3).monospacedDigit()
          if turn.engine == .claude { ClaudeMark() }
          if turn.engine == .hosted { ClaudeMark(text: HostedPick.name(turn.model) ?? "Hosted open model") }
        }
        Text(turn.request).font(OlaFont.sans(Metrics.reading)).foregroundStyle(Ola.ink).lineSpacing(2)
          .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
      }
      .padding(.horizontal, Space.m).padding(.vertical, Space.s + 2)
      .background(RoundedRectangle(cornerRadius: 10).fill(Ola.details))
      // On the box's lower left edge (Bart, 2026-11-18: "put reactions on the left").
      .overlay(alignment: .bottomLeading) {
        if let r = turn.reaction { ReactionChip(reaction: r).offset(x: Space.s, y: 13) }
      }
    }
    .padding(.bottom, turn.reaction == nil ? Space.s : Space.s + 12)
  }
}

extension Metrics {
  /// The box's model pick: one width whatever it says (OLA-344); narrower on a phone's box.
  #if os(macOS)
  static let pickWidth: CGFloat = 196
  #else
  static let pickWidth: CGFloat = 128
  #endif
  /// The step icons and "You" share one left column, so the words after them line up.
  static let youColumn: CGFloat = 24
}

/// The run: "Worked for 1 min 48 s · 6 steps · changed 3 files". Open while it works, folded once
/// it is done; a step that failed stays in view either way.
struct RunView: View {
  var turn: Turn
  var isLast: Bool
  @State private var open: Bool?
  @State private var over = false

  var isOpen: Bool { open ?? turn.isRunning }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Button {
        withAnimation(.easeOut(duration: 0.15)) { open = !isOpen }
      } label: {
        HStack(spacing: Space.s) {
          RunMark(turn: turn, isOpen: isOpen)
            .frame(width: Metrics.youColumn - Space.s, alignment: .leading)
          TimelineView(.periodic(from: .now, by: 1)) { ctx in
            #if os(iOS)
            Text(turn.summary(now: ctx.date)).font(.subheadline).foregroundStyle(Ola.ink2).monospacedDigit()
            #else
            Text(turn.summary(now: ctx.date)).font(OlaFont.sans(Metrics.ui, .medium)).foregroundStyle(over ? Ola.ink : Ola.ink2).monospacedDigit()
            #endif
          }
          Spacer()
        }
        .padding(.vertical, Space.xs)
        .contentShape(Rectangle())
        .onHover { over = $0 }
      }
      .buttonStyle(.plain)
      .help(isOpen ? "Hide the steps" : "Show every step")
      let shown = isOpen ? turn.steps : turn.steps.filter { $0.status == .failed || $0.status == .waiting }
      ForEach(shown) { StepRow(step: $0, engine: turn.engine).transition(.opacity.combined(with: .move(edge: .top))) }
      if isOpen, !turn.shownNotes.isEmpty {
        ForEach(Array(turn.shownNotes.enumerated()), id: \.offset) { _, n in
          Text(n).font(OlaFont.serif(Metrics.ui, .italic)).foregroundStyle(Ola.ink2).lineSpacing(2)
            .padding(.leading, Metrics.youColumn + Space.s).padding(.vertical, Space.xs)
            .fixedSize(horizontal: false, vertical: true)
        }
      }
    }
  }
}

struct StepRow: View {
  var step: Step
  /// Who did it: a step that wrote or changed a file says so ("Claude changed index.html").
  var engine: Turn.Engine = .ola
  @State private var details = false

  var tint: Color {
    switch step.status {
    case .failed: Ola.vermilionText
    case .waiting: Ola.vermilionText
    default: Ola.ink3
    }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      HStack(alignment: .firstTextBaseline, spacing: Space.s) {
        Image(systemName: step.status == .failed ? "xmark" : StepIconName.symbol(step.icon.rawValue))
          .font(.system(size: Metrics.ui - 2, weight: .medium)).foregroundStyle(tint).frame(width: Metrics.youColumn - Space.s, alignment: .leading)
        (Text((MadeByWords.step(step, by: engine) ?? step.verb) + (step.object.isEmpty ? "" : " ")).font(OlaFont.sans(Metrics.ui)) + Text(step.object).font(OlaFont.sans(Metrics.ui, .semibold)))
          .foregroundStyle(Ola.ink).lineLimit(2)
        Spacer(minLength: Space.s)
        Group {
          switch step.status {
          case .running, .preparing: ProgressView().controlSize(.mini)
          case .waiting: Text(step.tool == "question" ? "Waits for your answer" : "Needs your yes").font(OlaFont.sans(Metrics.meta, .semibold)).foregroundStyle(Ola.vermilionText)
          default: Text(step.result ?? "").foregroundStyle(Ola.ink3)
          }
        }
        .font(OlaFont.sans(Metrics.meta)).monospacedDigit().lineLimit(1)
      }
      Group {
        if let e = step.error {
          Text(e).font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.vermilionText).fixedSize(horizontal: false, vertical: true)
        }
        if !step.input.isEmpty || !step.output.isEmpty {
          Button(details ? "Hide details" : "Show details") { details.toggle() }
            .buttonStyle(LinkButton(color: Ola.ink3, weight: .regular))
          if details {
            ScrollView(.horizontal, showsIndicators: false) {
              VStack(alignment: .leading, spacing: Space.xs) {
                Text((step.tool == "shell" || step.tool == "bash" ? "$ " : "") + step.input).foregroundStyle(Ola.ink)
                if !step.output.isEmpty { Text(String(step.output.prefix(4000))).foregroundStyle(Ola.ink2) }
              }
              .font(OlaFont.mono(Metrics.mono)).lineSpacing(2).textSelection(.enabled).padding(Space.m)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Ola.details, in: RoundedRectangle(cornerRadius: 4))
            .padding(.top, Space.xs)
          }
        }
      }
      .padding(.leading, Metrics.youColumn)
    }
    .padding(.vertical, Space.xs).padding(.horizontal, Space.s)
    .background(step.status == .running || step.status == .preparing ? Ola.lampWash : step.status == .waiting ? Ola.vermilionWash : .clear, in: RoundedRectangle(cornerRadius: 4))
    .padding(.horizontal, -Space.s)
  }
}

struct ProblemView: View {
  var problem: Problem
  @State private var details = false
  var body: some View {
    VStack(alignment: .leading, spacing: Space.xs) {
      Label(problem.text, systemImage: "exclamationmark.circle").font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.vermilionText)
        .accessibilityIdentifier("ola-problem")   // the phone driver fails a run on it (OLA-237)
      if let d = problem.detail, !d.isEmpty {
        Button(details ? "Hide details" : "Show details") { details.toggle() }.buttonStyle(LinkButton(color: Ola.ink3, weight: .regular))
        if details { Text(d).font(OlaFont.mono(Metrics.mono)).foregroundStyle(Ola.ink2).textSelection(.enabled) }
      }
    }
  }
}

/// The approval. A vermilion edge, the exact command or change, and three answers. It sits over the
/// bottom of the conversation, above the composer, until Bart answers: it cannot scroll away. It is
/// the one raised thing on the page, and the only place vermilion fills a mark.
struct ApprovalPanel: View {
  var approval: Approval
  var answer: (OpenCodeClient.Decision) -> Void
  @State private var shown: Set<Int> = [0]
  @State private var busy = false

  var body: some View {
    VStack(alignment: .leading, spacing: Space.m) {
      VStack(alignment: .leading, spacing: Space.xs) {
        HStack(spacing: 6) {
          Circle().fill(Ola.vermilion).frame(width: 6, height: 6)
          Text("Ola asks").font(OlaFont.sans(Metrics.meta, .semibold)).foregroundStyle(Ola.vermilionText)
        }
        Text(approval.buildPlan?.title ?? approval.title).font(OlaFont.sans(Metrics.heading, .semibold)).foregroundStyle(Ola.ink)
        // A big build (OLA-575): the plan before the yes, the website's lines (BuildAsk).
        if approval.isBuild, approval.buildID != nil {
          Text(approval.buildPlan?.line ?? "Reading the plan\u{2026}").font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2).fixedSize(horizontal: false, vertical: true)
          if let p = approval.buildPlan, p.ready {
            ScrollView {
              VStack(alignment: .leading, spacing: 4) {
                ForEach(Array(p.rounds.enumerated()), id: \.offset) { _, r in
                  (Text(r.name + ": ").font(OlaFont.sans(Metrics.meta, .semibold)).foregroundColor(Ola.ink) + Text(r.features.joined(separator: ", ")).font(OlaFont.sans(Metrics.meta)).foregroundColor(Ola.ink2))
                    .fixedSize(horizontal: false, vertical: true)
                }
              }
              .frame(maxWidth: .infinity, alignment: .leading)
            }
            .frame(maxHeight: 180)
          }
        }
        if let note = approval.card?.lede ?? approval.note {
          Text(note).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2).fixedSize(horizontal: false, vertical: true)
        }
        // A publish (OLA-325): the address and how many files, the website's lines, from cards.mjs.
        if let c = approval.card, c.kind == .publish {
          if approval.lookingAtFiles, let w = c.checking {
            Text(w).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2)
          } else if let p = approval.publishProblem {
            Text(p).font(OlaFont.sans(Metrics.meta, .medium)).foregroundStyle(Ola.vermilionText).fixedSize(horizontal: false, vertical: true)
          } else {
            Text(c.addressLine).font(OlaFont.sans(Metrics.ui, .medium)).foregroundStyle(Ola.ink).textSelection(.enabled)
            if let h = c.heading { Text(h).font(OlaFont.sans(Metrics.meta, .semibold)).foregroundStyle(Ola.ink2) }
            // After the front desk's look (OLA-325): each file and its size, what is left out, the
            // warnings and the acceptable-use line, the same lines as the website's sheet.
            if let notes = c.fileNotes {
              VStack(alignment: .leading, spacing: 2) {
                ForEach(Array(c.files.enumerated()), id: \.offset) { i, f in
                  HStack(alignment: .firstTextBaseline) {
                    Text(f).font(OlaFont.mono(Metrics.mono)).foregroundStyle(Ola.ink).textSelection(.enabled)
                    Spacer(minLength: Space.s)
                    Text(i < notes.count ? notes[i] : "").font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2)
                  }
                }
              }
            }
            if let l = c.leftOut { Text(l).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2) }
            ForEach(c.warnings, id: \.self) { w in
              Text(w).font(OlaFont.sans(Metrics.meta, .medium)).foregroundStyle(Ola.vermilionText).fixedSize(horizontal: false, vertical: true)
            }
            if let u = c.aup { Text(u).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2).fixedSize(horizontal: false, vertical: true) }
          }
        }
      }
      VStack(alignment: .leading, spacing: Space.s) {
        // A publish card's files are drawn above, with their sizes, once the front desk has looked.
        ForEach(Array((approval.card?.kind == .publish && (approval.card?.fileNotes != nil || approval.lookingAtFiles || approval.publishProblem != nil) ? [] : approval.items).enumerated()), id: \.offset) { i, item in
          VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
              Text(item.label).font(OlaFont.sans(Metrics.ui, .medium)).foregroundStyle(Ola.ink)
              Spacer()
              if item.detail != nil, !item.isCommand {
                Button(shown.contains(i) ? "Hide" : "View") { if shown.contains(i) { shown.remove(i) } else { shown.insert(i) } }
                  .buttonStyle(LinkButton())
              }
            }
            if let d = item.detail, item.isCommand || shown.contains(i) {
              ScrollView([.horizontal, .vertical]) {
                Text(d).font(OlaFont.mono(Metrics.mono)).foregroundStyle(Ola.ink).lineSpacing(2).textSelection(.enabled).fixedSize().padding(Space.m)
              }
              .frame(maxWidth: .infinity, maxHeight: item.isCommand ? 88 : 150, alignment: .topLeading)
              .fixedSize(horizontal: false, vertical: true)
              .background(Ola.details, in: RoundedRectangle(cornerRadius: 4))
            }
          }
        }
      }
      // One row where it fits; on a narrow Mac window the two yeses stay together and No goes
      // under them; on a phone, full width and stacked for the thumb.
      ViewThatFits(in: .horizontal) {
        HStack(spacing: Space.s) { buttons }
        #if os(macOS)
        VStack(alignment: .leading, spacing: Space.s) {
          HStack(spacing: Space.s) { yesButtons(stacked: false) }
          noButton(stacked: false)
        }
        #endif
        VStack(alignment: .leading, spacing: Space.s) { buttonRow(stacked: true) }
      }
      .disabled(busy)
      .padding(.top, Space.xs)
    }
    .padding(Space.l)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Ola.field)
    .clipShape(RoundedRectangle(cornerRadius: .panel, style: .continuous))
    .boxEdge(8, Ola.ruleStrong)
    #if os(iOS)
    // It waits on the person: a thin orange edge, the one place the phone draws one.
    .overlay(RoundedRectangle(cornerRadius: .panel, style: .continuous).strokeBorder(Ola.vermilion.opacity(0.55), lineWidth: 1))
    #endif
    .shadow(color: .black.opacity(0.14), radius: 18, y: 6)
    .onChange(of: approval.id) { _, _ in busy = false; shown = [0] }
  }

  var buttons: some View { buttonRow(stacked: false) }

  /// Side by side where they fit; on a phone, full-width and stacked for the thumb. Yes is the
  /// filled button (Return), No is on the far right (Escape), as in a Mac alert read left to right.
  @ViewBuilder func buttonRow(stacked: Bool) -> some View {
    yesButtons(stacked: stacked)
    if !stacked { Spacer(minLength: Space.s) }
    noButton(stacked: stacked)
  }

  @ViewBuilder func yesButtons(stacked: Bool) -> some View {
    let w: CGFloat? = stacked ? .infinity : nil
    // A publish or a take-down is one yes for this list, once (cards.mjs: "Publish these two files").
    // A cloud publish has its yes only once the front desk has looked at the files (as on the website).
    if !approval.lookingAtFiles, approval.publishProblem == nil {
      // A big build's yes waits for its plan (OLA-575): the front desk starts nothing before it either.
      Button { reply(.once) } label: { Text(approval.card?.yes ?? (approval.isBuild ? "Yes, build it" : "Yes, this once")).frame(maxWidth: w) }
        .buttonStyle(OlaButton(kind: .primary)).keyboardShortcut(.defaultAction)
        .disabled(approval.buildPlan.map { !$0.ready } ?? false)
    }
    if approval.card == nil, !approval.isBuild {
      Button { reply(.always) } label: { Text("Yes, for the rest of this session").frame(maxWidth: w) }
        .buttonStyle(OlaButton(kind: .ghost))
    }
  }

  func noButton(stacked: Bool) -> some View {
    Button { reply(.reject) } label: { Text(approval.card?.no ?? "No, don\u{2019}t").frame(maxWidth: stacked ? .infinity : nil) }
      .buttonStyle(OlaButton(kind: .danger)).keyboardShortcut(.cancelAction)
  }

  func reply(_ d: OpenCodeClient.Decision) {
    busy = true
    answer(d)
  }
}

/// The question card's own height, measured, so its scroll view is no taller than the card.
struct QuestionHeight: PreferenceKey {
  static let defaultValue: CGFloat = 0
  static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) }
}

/// Ola's question (OLA-301): opencode's `question` tool waits on the person. Its choices as
/// buttons (Command-1 to Command-9 pick them, for the keyboard and for a driven copy, MacDrive), and
/// the person's own words typed in the conversation's box. One field with one choice: a click on a
/// choice is the answer. Several fields, or a field that takes several: pick, then Send my answers.
/// It sits where the approval sits, over the bottom of the conversation, until it is answered.
struct QuestionPanel: View {
  var question: Question
  var answer: ([String: JSON]) async -> Bool
  @State private var picked: [String: [String]] = [:]
  @State private var typed: [String: String] = [:]
  @State private var busy = false

  var body: some View {
    VStack(alignment: .leading, spacing: Space.m) {
      HStack(spacing: 6) {
        Circle().fill(Ola.vermilion).frame(width: 6, height: 6)
        Text(question.kicker).font(OlaFont.sans(Metrics.meta, .semibold)).foregroundStyle(Ola.vermilionText)
      }
      ForEach(Array(question.fields.enumerated()), id: \.element.key) { fi, f in
        VStack(alignment: .leading, spacing: Space.s) {
          Text(f.text.isEmpty ? f.title : f.text).font(OlaFont.sans(Metrics.heading, .semibold)).foregroundStyle(Ola.ink)
            .fixedSize(horizontal: false, vertical: true)
          ForEach(Array(f.options.enumerated()), id: \.element.value) { oi, o in
            option(f, o, number: fi == 0 ? oi + 1 : nil)
          }
          if f.custom, !question.single {
            TextField(f.placeholder, text: Binding(get: { typed[f.key] ?? "" }, set: { typed[f.key] = $0 }))
              .textFieldStyle(.roundedBorder).font(OlaFont.sans(Metrics.ui))
          }
        }
      }
      // The box under the card answers it too, whatever its shape (OLA-320): said in the words
      // every client shows (cards.mjs).
      Text(question.boxNote).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2).fixedSize(horizontal: false, vertical: true)
      if let label = question.sendLabel {
        Button { Task { await send(question.answer(picked: picked, typed: typed)) } } label: { Text(label) }
          .buttonStyle(OlaButton(kind: .primary)).keyboardShortcut(.defaultAction)
          .disabled(!Question.complete(question.answer(picked: picked, typed: typed)))
      }
      if busy { Text(question.sent).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2) }
    }
    .disabled(busy)
    .padding(Space.l)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Ola.field)
    .clipShape(RoundedRectangle(cornerRadius: .panel, style: .continuous))
    .boxEdge(8, Ola.ruleStrong)
    #if os(iOS)
    // It waits on the person: a thin orange edge, the one place the phone draws one.
    .overlay(RoundedRectangle(cornerRadius: .panel, style: .continuous).strokeBorder(Ola.vermilion.opacity(0.55), lineWidth: 1))
    #endif
    .shadow(color: .black.opacity(0.14), radius: 18, y: 6)
    .onChange(of: question.id) { _, _ in busy = false; picked = [:]; typed = [:] }
  }

  @ViewBuilder func option(_ f: Question.Field, _ o: Question.Option, number: Int?) -> some View {
    let on = (picked[f.key] ?? []).contains(o.value)
    let b = Button {
      if question.single { Task { await send([f.key: .string(o.value)]) }; return }
      var l = picked[f.key] ?? []
      if f.multiple { if on { l.removeAll { $0 == o.value } } else { l.append(o.value) } } else { l = [o.value] }
      picked[f.key] = l
    } label: {
      HStack(alignment: .firstTextBaseline, spacing: Space.s) {
        if !question.single { Image(systemName: on ? (f.multiple ? "checkmark.square.fill" : "largecircle.fill.circle") : (f.multiple ? "square" : "circle")).foregroundStyle(on ? Ola.action : Ola.ink3) }
        VStack(alignment: .leading, spacing: 2) {
          Text(o.label).font(OlaFont.sans(Metrics.ui, .medium)).foregroundStyle(Ola.ink)
          if let d = o.description { Text(d).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2) }
        }
        Spacer(minLength: Space.s)
        #if os(macOS)
        if let number, number <= 9 { Text("\u{2318}\(number)").font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3) }
        #endif
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, Space.m).padding(.vertical, Space.s)
      .background(RoundedRectangle(cornerRadius: .box(6)).fill(on ? Ola.paperPressed : Ola.paper))
      .overlay(RoundedRectangle(cornerRadius: .box(6)).strokeBorder(on ? Ola.action : Ola.ruleStrong.opacity(phoneEdge), lineWidth: 1))
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(o.description.map { "\(o.label). \($0)" } ?? o.label)
    if let number, number <= 9 { b.keyboardShortcut(KeyEquivalent(Character(String(number))), modifiers: .command) } else { b }
  }

  func send(_ a: [String: JSON]) async {
    busy = true
    if !(await answer(a)) { busy = false }
  }
}

#if os(iOS)
private let phoneEdge = 0.0
#else
private let phoneEdge = 1.0
#endif

extension CGFloat {
  /// The approval and question cards' corner: 8 on the Mac, 16 on the iPhone.
  static var panel: CGFloat {
    #if os(iOS)
    16
    #else
    8
    #endif
  }
}

/// Buttons: primary is the room's blue, ghost a hairline on paper, danger vermilion words on a
/// hairline, onRoom a hairline on the blue. Native height (26 on the Mac), hover and pressed shades.
struct OlaButton: ButtonStyle {
  enum Kind { case primary, ghost, danger, onRoom }
  var kind: Kind
  func makeBody(configuration: Configuration) -> some View { Styled(configuration: configuration, kind: kind) }

  struct Styled: View {
    var configuration: Configuration
    var kind: Kind
    @Environment(\.isEnabled) private var enabled
    @State private var over = false
    #if os(macOS)
    let h: CGFloat = 12, v: CGFloat = 5
    #else
    let h: CGFloat = 16, v: CGFloat = 10
    #endif

    var fill: Color {
      switch kind {
      case .primary: Ola.action
      case .onRoom: configuration.isPressed ? Ola.roomRaised : over ? Ola.roomHover : .clear
      default: configuration.isPressed ? Ola.paperPressed : over ? Ola.paperHover : Ola.field
      }
    }

    var body: some View {
      configuration.label
        .font(OlaFont.sans(Metrics.ui, kind == .primary ? .semibold : .medium))
        .lineLimit(1)
        .padding(.horizontal, h).padding(.vertical, v)
        .foregroundStyle(kind == .primary ? Ola.onAction : kind == .danger ? Ola.vermilionText : kind == .onRoom ? Ola.onRoom : Ola.ink)
        #if os(iOS)
        // The iPhone (build 54): filled shapes, no outlines; the second choices one step above the card.
        .frame(minHeight: 30)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(kind == .primary ? fill : configuration.isPressed ? Ola.paperHover : Ola.paperPressed))
        #else
        .background(RoundedRectangle(cornerRadius: 6).fill(fill))
        .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(kind == .primary ? .clear : kind == .onRoom ? Ola.roomRule : Ola.ruleStrong, lineWidth: 1))
        #endif
        .brightness(kind == .primary ? (configuration.isPressed ? -0.1 : over ? -0.05 : 0) : 0)
        .opacity(enabled ? 1 : 0.45)
        .contentShape(Rectangle())
        .onHover { over = $0 && enabled }
    }
  }
}

/// Where Bart types. Return sends; the button turns into Stop while a run works.
struct Composer: View {
  @Binding var text: String
  var running: Bool
  var enabled: Bool
  var send: () -> Void
  var stop: () -> Void
  /// Beside the send button: the engine pull-down (OLA-155), when more than Ola is on.
  var accessory: AnyView? = nil
  /// The Mac app's picked choices (/deepseek), for the "+" menu's commands as in the "/" list.
  var picks = false
  /// "Lots of permissions" under the box, as on the website, in a cloud project (nil elsewhere).
  var lots: Binding<Bool>? = nil
  /// "Add files" first in the "+" menu, in a cloud project the person may change (nil elsewhere).
  var addFiles: AddFiles? = nil
  @FocusState private var focused: Bool

  var empty: Bool { text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

  #if os(macOS)
  let button: CGFloat = 22
  /// A field-like box, not a card: the radius of the Mac's own rounded fields grown to two lines.
  let corner: CGFloat = 10
  #else
  let button: CGFloat = 32
  let corner: CGFloat = 10
  #endif

  var body: some View {
    VStack(alignment: .trailing, spacing: Space.s) {
      box
      if let lots {
        Toggle("Lots of permissions", isOn: lots)
          .toggleStyle(.switch)
          #if os(macOS)
          .controlSize(.mini)
          #else
          .fixedSize()
          #endif
          .font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink2)
          .tint(Ola.blue)
      }
    }
  }

  private var box: some View {
    HStack(alignment: .bottom, spacing: Space.s) {
      plus.frame(height: button)
      TextField("Ask, or tell it what to do next", text: $text, axis: .vertical)
        .textFieldStyle(.plain)
        .font(OlaFont.serif(Metrics.reading))
        .foregroundStyle(Ola.ink)
        .lineLimit(1...8)
        .focused($focused)
        .onSubmit { if !running { send() } }
        .padding(.vertical, 3)
      if let accessory { accessory.frame(height: button) }
      if running {
        Button(action: stop) { Image(systemName: "stop.fill").font(.system(size: button * 0.38, weight: .bold)).frame(width: button, height: button) }
          .buttonStyle(.plain).foregroundStyle(Ola.paper).background(Circle().fill(Ola.ink2))
          .help("Stop (\u{2318}.)").accessibilityLabel("Stop")
      } else {
        Button(action: send) { Image(systemName: "arrow.up").font(.system(size: button * 0.46, weight: .bold)).frame(width: button, height: button) }
          .buttonStyle(.plain).foregroundStyle(empty ? Ola.ink3 : Ola.onAction)
          .background(Circle().fill(empty ? Ola.rule : Ola.action))
          .disabled(empty || !enabled)
          .help("Send (Return)").accessibilityLabel("Send")
      }
    }
    .padding(.leading, 6)
    .padding(.trailing, 6).padding(.vertical, 6)
    .background(RoundedRectangle(cornerRadius: corner).fill(Ola.field))
    .overlay(RoundedRectangle(cornerRadius: corner).strokeBorder(focused ? Ola.ink3.opacity(0.6) : Ola.ruleStrong, lineWidth: 1))
    .shadow(color: .black.opacity(focused ? 0.06 : 0.03), radius: 3, y: 1)
    #if os(macOS)
    .onAppear { focused = true }
    #endif
  }

  /// "+" at the left of the box, as in Messages: Ola's skills, then the commands of the "/" list.
  /// Nothing is sent from it: a skill puts "/word " at the start of the draft, a command does what
  /// picking it in the "/" list does.
  private var plus: some View {
    Menu {
      if let addFiles {
        // The iPhone has two places to pick from: the Files app and the photo library.
        if let photos = addFiles.photos {
          Menu("Add files") {
            Button("Files", systemImage: "folder", action: addFiles.files)
            Button("Photos", systemImage: "photo", action: photos)
          }
        } else {
          Button("Add files", action: addFiles.files)
        }
        Divider()
      }
      ForEach(SkillCommand.allCases, id: \.self) { s in
        Button { text = s.put(in: text); focused = true } label: { Text(s.label); Text("/\(s.rawValue)") }
      }
      Divider()
      ForEach(SlashCommand.matches("/", picks: picks), id: \.self) { c in
        Button { text = "/\(c.rawValue) "; focused = true } label: { Text(c.summary); Text("/\(c.rawValue)") }
      }
    } label: {
      Image(systemName: "plus").font(.system(size: button * 0.55, weight: .medium))
        .foregroundStyle(Ola.ink3).frame(width: button, height: button).contentShape(Rectangle())
    }
    .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).fixedSize()
    .accessibilityLabel("Add")
  }
}

#if os(iOS)
/// The iPhone's box (build 54): "+" at the left, one rounded field the full width, send inside it at
/// the right (the accent when there is something to send). No border, no shadow: the raised tone.
/// The home screen and the conversation use the same one.
struct PhoneComposer<Items: View>: View {
  @Binding var text: String
  var placeholder = "Ask Ola"
  var running: Bool
  var enabled: Bool
  var send: () -> Void
  var stop: () -> Void
  @ViewBuilder var items: Items
  @FocusState private var focused: Bool

  var empty: Bool { text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

  var body: some View {
    HStack(alignment: .bottom, spacing: Space.s) {
      Menu { items } label: {
        Image(systemName: "plus").font(.system(size: 18, weight: .medium)).foregroundStyle(Ola.ink2)
          .frame(width: 44, height: 44).background(Circle().fill(Ola.field)).contentShape(Circle())
      }
      .accessibilityLabel("Add")
      HStack(alignment: .bottom, spacing: Space.xs) {
        TextField(placeholder, text: $text, axis: .vertical)
          .font(.body).foregroundStyle(Ola.ink)
          .lineLimit(1...6)
          .focused($focused)
          .onSubmit { if !running { send() } }
          .padding(.leading, Space.l).padding(.vertical, 11)
        Group {
          if running {
            Button(action: stop) {
              Image(systemName: "stop.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(Ola.ink)
                .frame(width: 32, height: 32).background(Circle().fill(Ola.paperPressed))
            }
            .accessibilityLabel("Stop")
          } else {
            Button(action: send) {
              Image(systemName: "arrow.up").font(.system(size: 15, weight: .bold)).foregroundStyle(empty ? Ola.ink3 : Ola.onAction)
                .frame(width: 32, height: 32).background(Circle().fill(empty ? Ola.paperPressed : Ola.action))
            }
            .disabled(empty || !enabled)
            .accessibilityLabel("Send")
          }
        }
        .buttonStyle(.plain)
        .padding(.trailing, 6).padding(.bottom, 6)
      }
      .frame(minHeight: 44)
      .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Ola.field))
    }
  }
}

/// What the conversation's "+" holds: add files, Ola's skills and commands, who does the next request,
/// and the cloud's Lots of permissions (the same switch as in Settings).
struct PhoneComposerMenu: View {
  @Bindable var store: OlaStore
  @Binding var text: String
  var lots: Binding<Bool>?
  var addFiles: AddFiles?

  var body: some View {
    if let addFiles {
      Button("Files", systemImage: "folder", action: addFiles.files)
      if let photos = addFiles.photos { Button("Photos", systemImage: "photo", action: photos) }
      Divider()
    }
    Menu("Skills", systemImage: "wand.and.stars") {
      ForEach(SkillCommand.allCases, id: \.self) { s in
        Button { text = s.put(in: text) } label: { Text(s.label); Text("/\(s.rawValue)") }
      }
    }
    Menu("Commands", systemImage: "slash.circle") {
      ForEach(SlashCommand.matches("/", picks: store.offersEveryChoice), id: \.self) { c in
        Button { text = "/\(c.rawValue) " } label: { Text(c.summary); Text("/\(c.rawValue)") }
      }
    }
    if store.offersEveryChoice {
      Menu {
        Picker("Model", selection: $store.nextChoice) {
          ForEach(store.choices.contains(store.nextChoice) ? store.choices : store.choices + [store.nextChoice]) { c in Text(c.name).tag(c) }
        }
        .pickerStyle(.inline)
      } label: { Label { Text("Model"); Text(store.nextChoice.boxLabel(nextOnly: store.nextOnly)) } icon: { Image(systemName: "cpu") } }
    } else if store.claudeOn || store.hostedOn || store.nextEngine != .ola {
      Menu {
        Picker("Model", selection: $store.nextEngine) {
          Text("Ola").tag(Turn.Engine.ola)
          if store.hostedOn || store.nextEngine == .hosted { Text("Hosted").tag(Turn.Engine.hosted) }
          if store.claudeOn || store.nextEngine == .claude { Text("Claude").tag(Turn.Engine.claude) }
        }
        .pickerStyle(.inline)
      } label: { Label { Text("Model"); Text(EngineMenu.name(store.nextEngine)) } icon: { Image(systemName: "cpu") } }
    }
    if let lots {
      Divider()
      Toggle(isOn: lots) { Label("Lots of permissions", systemImage: "checkmark.shield") }
    }
  }
}
#endif

/// A small, quiet pull-down: the label in small grey type with a chevron, the system menu under it.
/// The engine choice in the box and "Try again with" under an answer (OLA-155, OLA-156).
struct QuietMenu<Items: View>: View {
  var label: String
  var help: String
  /// A fixed width, so what the label says never changes the size of what holds it (OLA-344: the
  /// box's pick grew from "Ola" to "DeepSeek V4 Pro, this session", the window's columns took a new
  /// minimum size in the middle of a layout pass, again and again, and AppKit ended the app).
  var width: CGFloat? = nil
  @ViewBuilder var items: Items

  var body: some View {
    if let width {
      menu.lineLimit(1).truncationMode(.tail).frame(width: width, alignment: .trailing).help(help)
    } else {
      menu.fixedSize().help(help)
    }
  }

  private var menu: some View {
    Menu { items } label: {
      HStack(spacing: 3) {
        Text(label)
        Image(systemName: "chevron.down").font(.system(size: Metrics.meta - 3, weight: .semibold))
      }
      .font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3)
      .contentShape(Rectangle())
    }
    .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden)
    .controlSize(.small)
  }
}

/// Who works on the next message, beside the send button: Ola unless chosen otherwise. Only the
/// engines that are on (and the current choice) are listed.
struct EngineMenu: View {
  @Bindable var store: OlaStore

  static func name(_ e: Turn.Engine) -> String {
    switch e {
    case .ola: "Ola"
    case .hosted: "Hosted"
    case .claude: "Claude"
    }
  }

  var body: some View {
    if store.offersEveryChoice {
      // Every model that can do a request here, picked before the first request or any other; a
      // pick sticks for this session, and a new session starts on Ola.
      QuietMenu(label: store.nextChoice.boxLabel(nextOnly: store.nextOnly), help: "Who does your requests in this session. A new session starts on Ola.", width: Metrics.pickWidth) {
        Picker("Who does this", selection: $store.nextChoice) {
          // Each with its typed command and its shortcut (OLA-337, OLA-339): "DeepSeek V4 Pro   /deepseek  ⌥⌘3".
          ForEach(store.choices.contains(store.nextChoice) ? store.choices : store.choices + [store.nextChoice]) { c in Text("\(c.name)    \(c.hint)").tag(c) }
        }
        .pickerStyle(.inline).labelsHidden()
      }
    } else {
      QuietMenu(label: Self.name(store.nextEngine), help: "Who works on your next message") {
        Picker("Who works on this", selection: $store.nextEngine) {
          Text("Ola").tag(Turn.Engine.ola)
          if store.hostedOn || store.nextEngine == .hosted { Text("Hosted").tag(Turn.Engine.hosted) }
          if store.claudeOn || store.nextEngine == .claude { Text("Claude").tag(Turn.Engine.claude) }
        }
        .pickerStyle(.inline).labelsHidden()
      }
    }
  }
}

/// The conversation on paper, newest at the bottom, the approval pinned over it.
struct ConversationPane: View {
  @Bindable var store: OlaStore
  @Binding var draft: String
  var columnWidth: CGFloat = Metrics.column
  var sidePadding: CGFloat = Space.xxl
  @State private var questionHeight: CGFloat = 0
  /// The newest turn is in view (the end of the conversation): kept there when older turns arrive.
  @State private var endInView = true
  /// Where the "earlier" row's bottom is in the viewport (nil: not drawn).
  @State private var earlierEdge: CGFloat?
  /// The cloud's "Lots of permissions", the same setting as in Settings (each app supplies it).
  @Environment(\.cloudLots) private var cloudLots
  /// "Add files" (each app opens its own pickers).
  @Environment(\.addFiles) private var addFiles

  var body: some View {
    let convo = store.conversation
    // A cloud project is one conversation (OLA-598): what was said before, in older pages and older
    // sessions, sits above its turns as turns like any other, loaded as the person nears the top.
    let turns = convo == nil ? [] : (store.oneConversation ? store.earlier : []) + convo!.turns
    VStack(spacing: 0) {
      ScrollViewReader { proxy in
        ScrollView {
          VStack(alignment: .leading, spacing: Space.xxl) {
            if convo != nil, store.oneConversation, store.hasEarlier {
              ProgressView().controlSize(.small).frame(maxWidth: .infinity)
                .background(GeometryReader { g in Color.clear.preference(key: EarlierEdge.self, value: g.frame(in: .named(LastTryAgainFrame.space)).maxY) })
                .onPreferenceChange(EarlierEdge.self) { y in
                  Task { @MainActor in
                    earlierEdge = y
                    await loadEarlier(proxy, above: turns.first?.id)
                  }
                }
                // Still in view after a part arrived (a short one): the next, without a scroll.
                .task(id: store.earlier.count) {
                  try? await Task.sleep(nanoseconds: 100_000_000)
                  await loadEarlier(proxy, above: turns.first?.id)
                }
            }
            if convo != nil, !turns.isEmpty {
              ForEach(Array(turns.enumerated()), id: \.element.id) { i, t in
                #if os(iOS)
                // The day and time between turns an hour or more apart (none inside the bubble).
                if i == 0 || t.at.timeIntervalSince(turns[i - 1].at) >= 3600 {
                  Text(dayTime(t.at)).font(.footnote).foregroundStyle(Ola.ink3)
                    .frame(maxWidth: .infinity).padding(.bottom, -Space.l)
                }
                #endif
                TurnView(turn: t, isLast: i == turns.count - 1, askClaude: store.claudeOn ? { Task { await store.askClaude(t.request) } } : nil,
                         askHosted: store.hostedOn ? { Task { await store.askHosted(t.request) } } : nil, hostedProvider: store.hosted.provider,
                         tryAgain: store.offersEveryChoice ? store.choices : [], retry: store.offersEveryChoice ? { c in Task { await store.ask(c, t.request) } } : nil, view: store.onView ?? { _ in }, load: { try? await store.read($0, look: true) },
                         alsoMade: store.fileTimes.isEmpty ? [] : TurnPictures.madeDuring(store.fileTimes, turn: t, next: i + 1 < turns.count ? turns[i + 1].at : nil),
                         wrongMarked: store.wrongMarks.contains(t.id), markWrong: store.offersWrong(t) ? { marked, why in try await store.setWrong(t, marked: marked, why: why) } : nil)
                  .id(t.id)
              }
            } else if store.selectedID == nil {
              EmptyConversation(folder: store.projectFolder, runtime: store.runtime)
            } else {
              ProgressView().controlSize(.small).frame(maxWidth: .infinity).padding(.top, 60)
            }
            // Room under the last turn for the approval, so it never hides what it is about.
            Color.clear.frame(height: convo?.approval == nil && convo?.question == nil ? Space.l : 300).id("end")
              .background(GeometryReader { g in Color.clear.preference(key: EndEdge.self, value: g.frame(in: .named(LastTryAgainFrame.space)).minY) })
          }
          .frame(maxWidth: columnWidth, alignment: .leading)
          .padding(.horizontal, sidePadding).padding(.top, Space.xl).padding(.bottom, Space.l)
          .frame(maxWidth: .infinity)
        }
        .modifier(ChatAnchor())
        // On the phone, a drag down over the conversation takes the keyboard with the finger, as in
        // Messages; a tap in the box brings it back (OLA-571).
        .scrollDismissesKeyboard(.interactively)
        // Whether "Try again with" under the latest request is all in view, above the box (OLA-337).
        .coordinateSpace(name: LastTryAgainFrame.space)
        .onPreferenceChange(LastTryAgainFrame.self) { f in Task { @MainActor in LastTryAgainFrame.frame = f } }
        .onPreferenceChange(EndEdge.self) { y in Task { @MainActor in if let y { endInView = y <= LastTryAgainFrame.viewport + 1 } } }
        .background(GeometryReader { vp in Color.clear.onAppear { LastTryAgainFrame.viewport = vp.size.height }.onChange(of: vp.size.height) { _, h in LastTryAgainFrame.viewport = h } })
        .onChange(of: convo?.turns.last?.answer.count) { _, _ in proxy.scrollTo("end", anchor: .bottom) }
        // The run ending adds "Try again with", the files and who made them under the last answer:
        // scrolled to, so none of it stays hidden behind the box (OLA-337).
        .onChange(of: convo?.turns.last?.heightKey) { _, _ in
          proxy.scrollTo("end", anchor: .bottom)
          Task { @MainActor in
            try? await Task.sleep(nanoseconds: 120_000_000)
            proxy.scrollTo("end", anchor: .bottom)
          }
        }
        .onChange(of: convo?.turns.last?.steps.count) { _, _ in withAnimation(.easeOut(duration: 0.12)) { proxy.scrollTo("end", anchor: .bottom) } }
        .onChange(of: store.selectedID) { _, _ in proxy.scrollTo("end", anchor: .bottom) }
        // Which answers this person kept as a test, for each conversation shown (a look).
        .task(id: "\(store.selectedID ?? "")|\(store.earlier.count)|\(store.mayChangeFiles)") { await store.loadWrongMarks() }
      }
      .overlay(alignment: .bottom) {
        if let a = convo?.approval {
          ZStack(alignment: .bottom) {
            ApprovalPanel(approval: a) { d in Task { await store.answer(d) } }
              .task(id: a.id) { await store.lookAtPublish(); await store.lookAtBuild() }
              .frame(maxWidth: columnWidth + 2 * Space.l)
              .padding(.horizontal, max(Space.s, sidePadding - Space.l)).padding(.bottom, Space.m)
              .transition(.move(edge: .bottom).combined(with: .opacity))
          }
        } else if let q = convo?.question {
          // A card taller than the room above the box (two questions on a phone with the keyboard up)
          // scrolls inside itself; before OLA-301's phone check its first question sat above the
          // screen, out of reach. The card is as tall as it is, never taller than the room.
          GeometryReader { room in
            VStack(spacing: 0) {
              Spacer(minLength: 0)
              ScrollView(.vertical) {
                QuestionPanel(question: q) { a in await store.answerQuestion(a) }
                  .padding(.top, Space.l)
                  .background(GeometryReader { g in Color.clear.preference(key: QuestionHeight.self, value: g.size.height) })
              }
              .scrollBounceBehavior(.basedOnSize)
              .frame(height: min(questionHeight, max(0, room.size.height - Space.m)))
              .onPreferenceChange(QuestionHeight.self) { questionHeight = $0 }
              .frame(maxWidth: columnWidth + 2 * Space.l)
              .padding(.horizontal, max(Space.s, sidePadding - Space.l)).padding(.bottom, Space.m)
            }
            .frame(maxWidth: .infinity)
          }
          .transition(.move(edge: .bottom).combined(with: .opacity))
        }
      }
      .animation(.easeOut(duration: 0.18), value: convo?.approval?.id)
      .animation(.easeOut(duration: 0.18), value: convo?.question?.id)
      if let p = store.problem {
        HStack(alignment: .firstTextBaseline) {
          ProblemView(problem: p)
          Spacer()
          Button("Dismiss") { store.problem = nil }.buttonStyle(LinkButton(color: Ola.ink3))
        }
        .frame(maxWidth: columnWidth).padding(.horizontal, sidePadding).padding(.top, Space.s)
      }
      if let s = store.suggestion, s.sessionID == nil || s.sessionID == store.selectedID {
        StretchCard(suggestion: s, store: store)
          .frame(maxWidth: columnWidth)
          .padding(.horizontal, sidePadding).padding(.top, Space.s)
      }
      if store.readOnly {
        // A person who can only read the project: the website's one sentence where the box would be.
        Text("You can read this project. Asking Ola and adding or deleting files are for its owner and members.")
          .font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.ink2).fixedSize(horizontal: false, vertical: true)
          .frame(maxWidth: columnWidth, alignment: .leading)
          .padding(.horizontal, sidePadding).padding(.top, Space.s).padding(.bottom, Space.l)
      } else {
        SlashMenu(draft: $draft, picks: store.offersEveryChoice)
          .frame(maxWidth: columnWidth)
          .padding(.horizontal, sidePadding)
        #if os(iOS)
        // The iPhone (build 54): one rounded field, "+" at its left holding files, skills, commands,
        // the model and Lots of permissions, so the words always have the room.
        PhoneComposer(text: $draft, running: answering ? false : (convo?.isRunning ?? false) || store.claudeRunning(store.selectedID ?? ""), enabled: store.connection == .open, send: send, stop: { Task { await store.stop() } }) {
          PhoneComposerMenu(store: store, text: $draft, lots: store.runtime == .cloud ? cloudLots : nil, addFiles: store.mayChangeFiles ? addFiles : nil)
        }
        .frame(maxWidth: columnWidth)
        .padding(.horizontal, Space.m).padding(.top, Space.s).padding(.bottom, Space.s)
        #else
        // While Ola waits on a question, what is typed in the box is the answer, whatever the card's
        // shape (OLA-301, OLA-320: a two-question card ignored it; the website's rule since OLA-311).
        Composer(text: $draft, running: answering ? false : (convo?.isRunning ?? false) || store.claudeRunning(store.selectedID ?? ""), enabled: store.connection == .open, send: send, stop: { Task { await store.stop() } },
                 accessory: store.offersEveryChoice || store.claudeOn || store.hostedOn || store.nextEngine != .ola ? AnyView(EngineMenu(store: store)) : nil, picks: store.offersEveryChoice,
                 lots: store.runtime == .cloud ? cloudLots : nil, addFiles: store.mayChangeFiles ? addFiles : nil)
          .frame(maxWidth: columnWidth)
          .padding(.horizontal, sidePadding).padding(.top, Space.s).padding(.bottom, Space.l)
        #endif
      }
    }
    .background(Ola.paper)
  }

  /// The next older part of a cloud project's conversation (OLA-598). Whoever reads at the end stays
  /// at the end; whoever reads near the top keeps the turn they were on where it was.
  func loadEarlier(_ proxy: ScrollViewProxy, above first: String?) async {
    // Within a screen of the top: the next older part.
    guard !store.loadingEarlier, store.hasEarlier, let y = earlierEdge, y > -max(LastTryAgainFrame.viewport, 300) else { return }
    let atEnd = endInView
    let before = store.earlier.count
    await store.loadEarlier()
    guard store.earlier.count != before else { return }
    if atEnd { proxy.scrollTo("end", anchor: .bottom) } else if let first { proxy.scrollTo(first, anchor: .top) }
  }

  #if os(iOS)
  /// "Today 9:41 AM", "Yesterday 6:02 PM", "Mon, Dec 7 at 10:15 AM".
  func dayTime(_ d: Date) -> String {
    let time = d.formatted(date: .omitted, time: .shortened)
    let c = Calendar.current
    if c.isDateInToday(d) { return "Today \(time)" }
    if c.isDateInYesterday(d) { return "Yesterday \(time)" }
    return d.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day()) + " at " + time
  }
  #endif

  /// A question waits and an approval does not: the box answers it (any card, cards.mjs answerFromWords).
  var answering: Bool {
    guard let c = store.conversation, c.approval == nil else { return false }
    return c.question != nil
  }

  func send() {
    let t = draft
    // A slash command still goes as a command (as on the website); any other words answer the card.
    if answering, !t.trimmingCharacters(in: .whitespacesAndNewlines).hasPrefix("/"), let q = store.conversation?.question, let a = q.answer(words: t) {
      Task { if await store.answerQuestion(a) { draft = "" } }
      return
    }
    // An unknown command is not sent: the text stays, and the menu says so.
    let trimmed = t.trimmingCharacters(in: .whitespacesAndNewlines)
    // A skill word with nothing after it ("/design") is not sent: the text stays.
    if let (_, rest) = SkillCommand.parse(trimmed) {
      if rest.isEmpty { return }
    } else if case .unknown = SlashCommand.parse(trimmed) { return }
    // Claude asked for where it cannot run (the phone): the red line says why, the words stay (OLA-421).
    if store.refusesClaudeHere(t) { return }
    draft = ""
    Task { await store.send(t) }
  }
}

extension Metrics {
  /// The reading column: at 15 pt Literata about 80 characters a line, the measure of a good chat
  /// pane (and room for a table or a code block).
  #if os(macOS)
  static let column: CGFloat = 600
  #else
  static let column: CGFloat = 640
  #endif
}

struct EmptyConversation: View {
  var folder: String
  var runtime: Runtime?

  /// Where this session works, and who else sees it, per runtime (OLA-207: a Local session said it
  /// was on the machine and on the phone; it is on this Mac, and the phone sees it only through
  /// this Mac when paired).
  static func line(folder: String, runtime: Runtime?) -> String {
    #if os(macOS)
    switch runtime {
    case .local: return "It works in \(folder) on this Mac. This session stays on this Mac."
    case .cloud: return "It works in \(folder) on the Ola machine. Your phone can follow this session."
    case nil: return "It works in \(folder)."
    }
    #else
    switch runtime {
    case .local: return "It works in \(folder) on your Mac."
    case .cloud: return "It works in \(folder) on the Ola machine."
    case nil: return "It works in \(folder)."
    }
    #endif
  }

  var body: some View {
    #if os(iOS)
    // The iPhone: an empty conversation is the box and nothing else (build 54).
    Color.clear.frame(height: 1)
    #else
    mac
    #endif
  }

  var mac: some View {
    VStack(alignment: .leading, spacing: Space.xs) {
      Text("What should Ola do?").font(OlaFont.sans(Metrics.title, .semibold)).foregroundStyle(Ola.ink)
      Text(Self.line(folder: folder, runtime: runtime))
        .font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.ink3).fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: 480, alignment: .leading)
    }
    .padding(.top, Space.xxl)
  }
}

extension View {
  /// A text field on paper: a lighter field, a hairline, and when focused the system's focus ring
  /// (its color, about 3 pt, outside the edge).
  func field(focused: Bool = false) -> some View {
    #if os(macOS)
    let h: CGFloat = 8, v: CGFloat = 5
    #else
    let h: CGFloat = 12, v: CGFloat = 10
    #endif
    return padding(.horizontal, h).padding(.vertical, v)
      .background(RoundedRectangle(cornerRadius: 5).fill(Ola.field))
      .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(focused ? Color.olaFocus : Ola.ruleStrong, lineWidth: 1))
      .overlay(RoundedRectangle(cornerRadius: 7).stroke(Color.olaFocus.opacity(focused ? 0.4 : 0), lineWidth: 3).padding(-1.5))
  }
}

/// A short conversation sits at the top; a long one opens at its newest turn.
struct ChatAnchor: ViewModifier {
  func body(content: Content) -> some View {
    if #available(macOS 15, iOS 18, *) {
      content.defaultScrollAnchor(.top, for: .alignment).defaultScrollAnchor(.bottom, for: .initialOffset)
    } else {
      content.defaultScrollAnchor(.bottom)
    }
  }
}

/// A line under the toolbar when the machine does not answer: what is wrong, how long, and the one
/// thing to do.
struct ConnectionBar: View {
  var store: OlaStore
  var body: some View {
    switch store.connection {
    case .lost(let since, _):
      bar(icon: "wifi.exclamationmark") {
        TimelineView(.periodic(from: .now, by: 5)) { ctx in
          (Text(store.config?.account == true ? "Ola is not answering. " : store.config?.viaMac == true ? "Your Mac is not answering. " : "The machine is not answering. ").font(OlaFont.sans(Metrics.ui, .semibold))
           + Text("\(store.config?.account == true ? "Is this device online?" : "Is it on, and is this device on Tailscale?") Trying again (\(waited(ctx.date.timeIntervalSince(since)))).").font(OlaFont.sans(Metrics.ui)))
            .monospacedDigit().lineLimit(2)
        }
      } action: {
        Button("Try Now") { store.reconnect() }.buttonStyle(OlaButton(kind: .onRoom))
      }
    case .refused where store.config?.account == true:
      // The cloud (OLA-150): this device's Ola sign-in stopped working.
      bar(icon: "lock") {
        (Text("Signed out on this device. ").font(OlaFont.sans(Metrics.ui, .semibold)) + Text("Sign in to Ola again.").font(OlaFont.sans(Metrics.ui)))
      } action: { EmptyView() }
    case .refused:
      bar(icon: "lock") {
        (Text("The machine refused the saved password. ").font(OlaFont.sans(Metrics.ui, .semibold)) + Text("Connect again with the new one.").font(OlaFont.sans(Metrics.ui)))
      } action: { EmptyView() }
    default:
      EmptyView()
    }
  }

  /// "40 s", then "3 min": how long the machine has been quiet.
  func waited(_ s: TimeInterval) -> String {
    s < 60 ? "\(Int(s))\u{2009}s" : "\(Int(s / 60))\u{2009}min"
  }

  func bar<T: View, A: View>(icon: String, @ViewBuilder text: () -> T, @ViewBuilder action: () -> A) -> some View {
    HStack(spacing: Space.m) {
      Image(systemName: icon).font(.system(size: Metrics.ui, weight: .semibold)).foregroundStyle(Ola.vermilion)
      text().foregroundStyle(Ola.onRoom)
      Spacer(minLength: Space.s)
      action()
    }
    .padding(.horizontal, Space.l).padding(.vertical, Space.s)
    .background(Ola.roomRaised)
    .overlay(alignment: .bottom) { Rectangle().fill(Ola.roomRule).frame(height: 1) }
  }
}


/// Where "Try again with" under the latest request is, in the conversation's visible area (OLA-337:
/// in build 28 it stayed behind the box). The Mac app's drive mode checks it after every answer.
/// Where the top of a cloud conversation's "earlier" row is in the viewport, and where its end is (OLA-598).
struct EarlierEdge: PreferenceKey {
  static var defaultValue: CGFloat? { nil }
  static func reduce(value: inout CGFloat?, nextValue: () -> CGFloat?) { if let n = nextValue() { value = n } }
}
struct EndEdge: PreferenceKey {
  static var defaultValue: CGFloat? { nil }
  static func reduce(value: inout CGFloat?, nextValue: () -> CGFloat?) { if let n = nextValue() { value = n } }
}

struct LastTryAgainFrame: PreferenceKey {
  static let space = "olaChatViewport"
  static var defaultValue: CGRect? { nil }
  static func reduce(value: inout CGRect?, nextValue: () -> CGRect?) { if let n = nextValue() { value = n } }
  @MainActor static var frame: CGRect?
  @MainActor static var viewport: CGFloat = 0
  /// nil when there is none on screen; else whether all of it is inside the visible area.
  @MainActor static var allInView: Bool? {
    guard let f = frame, viewport > 0 else { return nil }
    return f.minY >= 0 && f.maxY <= viewport
  }
}

/// Typing "/" shows the commands; an unknown one is named and not sent.
struct SlashMenu: View {
  @Binding var draft: String
  /// The Mac app's picked choices (/deepseek, OLA-337).
  var picks = false
  var body: some View {
    let typed = draft.trimmingCharacters(in: .whitespaces)
    let matches = SlashItem.matches(typed, picks: picks)
    let unknown: Bool = { if case .unknown = SlashCommand.parse(typed), SkillCommand.parse(typed) == nil, !typed.isEmpty, matches.isEmpty { return true }; return false }()
    if typed.hasPrefix("/") && (!matches.isEmpty || unknown) {
      VStack(alignment: .leading, spacing: 0) {
        if unknown {
          Text("No such command").font(OlaFont.sans(Metrics.ui, .medium)).foregroundStyle(Ola.vermilionText).padding(10)
        }
        ForEach(matches, id: \.self) { c in
          Button {
            draft = "/\(c.word) "
          } label: {
            HStack(spacing: 10) {
              Text("/\(c.word)").font(OlaFont.mono(Metrics.ui)).foregroundStyle(Ola.ink)
              Text(c.summary).font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.ink2)
              Spacer()
            }
            .padding(.horizontal, 12).padding(.vertical, 7)
            .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
        }
      }
      .background(RoundedRectangle(cornerRadius: .box(6)).fill(Ola.details))
      .boxEdge(6)
      .padding(.top, 6)
    }
  }
}


/// What a run made, right under its reply: name, kind, View. Four, then "and N more".
struct ResultList: View {
  var items: [ResultItem]
  var view: (ResultItem) -> Void
  @State private var all = false

  var body: some View {
    VStack(spacing: 0) {
      ForEach(Array((all ? items : Array(items.prefix(4))).enumerated()), id: \.element.id) { i, item in
        if i > 0 { Rectangle().fill(Ola.rule).frame(height: 1) }
        HStack(spacing: 10) {
          Image(systemName: symbol(item.kind)).font(.system(size: 13)).foregroundStyle(Ola.blue).frame(width: 18)
          VStack(alignment: .leading, spacing: 1) {
            Text(item.name).font(OlaFont.sans(Metrics.ui, .medium)).foregroundStyle(Ola.ink).lineLimit(1).truncationMode(.middle)
            Text(item.kindLabel).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3)
          }
          Spacer(minLength: 8)
          Button("View") { view(item) }
            .buttonStyle(.plain).font(OlaFont.sans(Metrics.ui, .semibold)).foregroundStyle(Ola.blue)
        }
        .padding(.horizontal, 12).padding(.vertical, 8)
        .contentShape(Rectangle())
        .onTapGesture { view(item) }
      }
      if items.count > 4 && !all {
        Rectangle().fill(Ola.rule).frame(height: 1)
        Button("and \(items.count - 4) more") { all = true }
          .buttonStyle(.plain).font(OlaFont.sans(Metrics.meta, .medium)).foregroundStyle(Ola.blue)
          .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.vertical, 7)
      }
    }
    .background(RoundedRectangle(cornerRadius: .box(6)).fill(Ola.details))
    .boxEdge(6)
  }

  func symbol(_ k: ResultItem.Kind) -> String {
    switch k {
    case .page: "doc.richtext"
    case .image: "photo"
    case .table: "tablecells"
    case .document: "doc.text"
    case .text: "doc.plaintext"
    case .file: "doc"
    case .site: "globe"
    }
  }
}

/// The stretch card, in the conversation over the composer: Ola says a request may be a stretch
/// for its own model, or that the person asked for Claude, and the person decides. The approval
/// panel's sibling: the same paper and type, calm, three answers in a row.
struct StretchCard: View {
  var suggestion: StretchSuggestion
  var store: OlaStore
  @State private var consent = false

  var provider: String? { store.hosted.provider }
  var isOn: Bool { suggestion.target == .claude ? store.claudeOn : store.hostedOn }

  var body: some View {
    VStack(alignment: .leading, spacing: Space.s) {
      Text(suggestion.reason == .asked ? suggestion.question : FallbackWords.question(suggestion.target, provider: provider))
        .font(OlaFont.sans(Metrics.ui + 1, .semibold)).foregroundStyle(Ola.ink)
      Text(suggestion.whyLine + " " + FallbackWords.leaves(suggestion.target, provider: provider))
        .font(OlaFont.sans(Metrics.ui)).foregroundStyle(Ola.ink2).fixedSize(horizontal: false, vertical: true)
      HStack(spacing: Space.s) {
        // Command-1, -2, -3, as the question card's choices (and how the Mac drive presses them, OLA-491).
        Button("Just this once") { Task { await store.answerSuggestion(.once) } }.buttonStyle(OlaButton(kind: .primary)).keyboardShortcut("1", modifiers: .command)
        Button(store.config?.account == true ? "Always in this project" : "Always in this folder") { if isOn { Task { await store.answerSuggestion(.always) } } else { consent = true } }.buttonStyle(OlaButton(kind: .ghost)).keyboardShortcut("2", modifiers: .command)
        Button("Not now") { Task { await store.answerSuggestion(.notNow) } }.buttonStyle(OlaButton(kind: .ghost)).keyboardShortcut("3", modifiers: .command)
        Spacer()
        if let o = suggestion.other {
          Button(o == .claude ? "or Claude" : "or the hosted open model") { store.switchSuggestion() }.buttonStyle(LinkButton(color: Ola.blue))
        }
      }
    }
    .padding(Space.l)
    .background(RoundedRectangle(cornerRadius: .panel, style: .continuous).fill(Ola.field))
    .boxEdge(8, Ola.ruleStrong)
    .alert(suggestion.target == .claude ? "Turn on Fallback to Claude?" : "Turn on Fallback to the hosted open model?", isPresented: $consent) {
      Button("Turn On") { Task { await store.answerSuggestion(.always) } }
      Button("Cancel", role: .cancel) {}
    } message: {
      Text(suggestion.target == .claude ? FallbackWords.claudeConsent : FallbackWords.hostedConsent(provider))
    }
  }
}

/// The cloud runtime's "Lots of permissions" for the box under a cloud conversation: the Mac's and
/// the iPhone's own stored switch, the one their Settings show, so the two always agree.
private struct CloudLotsKey: EnvironmentKey {
  static let defaultValue: Binding<Bool>? = nil
}

extension EnvironmentValues {
  var cloudLots: Binding<Bool>? {
    get { self[CloudLotsKey.self] }
    set { self[CloudLotsKey.self] = newValue }
  }
}

/// "Add files" in a cloud project: the app's own pickers, the Files app's and, on the iPhone, the photo library's.
struct AddFiles {
  var files: () -> Void
  var photos: (() -> Void)? = nil
}

private struct AddFilesKey: EnvironmentKey {
  static let defaultValue: AddFiles? = nil
}

extension EnvironmentValues {
  var addFiles: AddFiles? {
    get { self[AddFilesKey.self] }
    set { self[AddFilesKey.self] = newValue }
  }
}

extension View {
  /// "There is already a file called … Replace it with this one?", as the website asks it.
  func replaceFileAlert(_ store: OlaStore) -> some View {
    alert(CloudFiles.replaceQuestion(store.replaceAsk?.lastPathComponent ?? ""), isPresented: Binding(get: { store.replaceAsk != nil }, set: { _ in })) {
      Button("Replace") { Task { await store.answerReplace(true) } }
      Button("Cancel", role: .cancel) { Task { await store.answerReplace(false) } }
    }
  }
}

/// Left of a cloud project's name in its conversation: a filled orange dot while its computer is on,
/// a hollow ring while it is off, the same size in both (Bart, Dec 9: "just show either an ORANGE dot
/// (virtual machine is up) or a light stroke hollow dot (virtual machine is off), and the user can tap
/// or click on that to flip that state (throw a modal to avoid fat-finger mistakes)"). `ask` puts up
/// the confirmation (the projects' dialogs hold it); a reader's dot does nothing.
struct PowerDot: View {
  var on: Bool
  var working: Bool
  var mayChange: Bool
  /// A yes is on its way to the server: the dot stays as it was, fainter, until the server says.
  var busy: Bool = false
  var size: CGFloat = 8
  var ask: () -> Void

  var body: some View {
    Group {
      if mayChange {
        Button(action: ask) { face }
          .buttonStyle(.plain)
          .disabled(busy)
      } else {
        face
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(on ? "Computer on" : "Computer off")
    .accessibilityAddTraits(mayChange ? .isButton : [])
  }

  private var face: some View {
    Group {
      if on { OnDot(working: working, size: size) } else { Circle().strokeBorder(Ola.ink3, lineWidth: 1.25).frame(width: size, height: size) }
    }
    .opacity(busy ? 0.4 : 1)
    .frame(width: 24, height: 24)
    .contentShape(Rectangle())
  }
}

/// The dot was clicked: the project and which way it would go.
struct PowerAsk: Equatable {
  var slug: String
  var turnOn: Bool
}

/// What the dot asks before it changes anything: the words, the same on the Mac and the iPhone.
enum PowerWords {
  static func title(turningOn: Bool) -> String { turningOn ? "Turn on this project\u{2019}s computer?" : "Turn off this project\u{2019}s computer?" }
  static func yes(turningOn: Bool) -> String { turningOn ? "Turn On" : "Turn Off" }
}

/// The orange dot of a project whose computer is on, as on the website (Rail.tsx, `on-dot` in
/// app.css). While Ola is working there it pulses gently, so a glance at the list says where work
/// is going on; it holds still under Reduce Motion.
struct OnDot: View {
  var working: Bool
  var size: CGFloat = 7
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    Group {
      if working && !reduceMotion {
        TimelineView(.animation(minimumInterval: 1 / 30)) { t in
          // One breath every 0.9 s, the website's pace while working; never fully out.
          let phase = t.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 0.9) / 0.9
          dot.opacity(OnDot.low + (1 - OnDot.low) * (0.5 + 0.5 * cos(phase * 2 * .pi)))
        }
      } else {
        dot
      }
    }
    .accessibilityElement()
    .accessibilityLabel(working ? "On, Ola is working" : "On")
  }

  private var dot: some View { Circle().fill(Ola.vermilion).frame(width: size, height: size) }
  /// The breath's low point: 0.3 on the Mac; on the phone's near-black it never drops below 0.6,
  /// so the dot reads orange, not brown.
  #if os(iOS)
  static let low = 0.6
  #else
  static let low = 0.3
  #endif
}
