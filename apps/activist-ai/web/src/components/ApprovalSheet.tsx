// When opencode asks permission, the question as a sheet over the page: what Ola wants to do,
// exactly, and three answers. A native modal <dialog>: focus stays inside, Escape does not answer
// for the person (it would be a silent "no"), the page behind is inert.
//
// Two kinds of question. Under "Ask before each step": a command or a change to files ("Yes, this once" /
// "Yes, for the rest of this conversation" / "No, don't"). Always, the first time in a project: a
// web search or a download ("Allow once" / "Always in this project" / "Not now"), with one line on
// what leaves the machine. "Always in this project" is kept by the front desk for the project,
// shown and reversible in Settings; the gateway enforces it.
import { createEffect, createSignal, For, onCleanup, Show, untrack } from 'solid-js'
import { DeskError, jobs, site, type SitePreview } from '../lib/api.ts'
import type { Approval, Build, Problem, PublishCard } from '../lib/types.ts'
import type { Ola } from '../lib/ola.ts'
import { ProblemBox } from './Drawer.tsx'
import { publishWithPlan } from '../../server/cards.mjs'

/** How long a question the front desk answers itself under "Lots of permissions" is held back:
 *  a web search (OLA-139) and a publish or take-down (Bart, Dec 9: "i have Lots of permissions
 *  toggled on but each time i say publish it, i'm asked to give permission again"). Shown only if
 *  it is still waiting after that, so nothing flashes on the screen. 0: shown at once. */
export const holdUnderLots = (ap: Approval, autonomy: string) => (autonomy !== 'go' ? 0 : ap.web ? 2500 : ap.publishing ? 4000 : 0)

/** The step whose question is held back just now (its "waiting for your yes" tag is not shown either). */
export const [heldStep, setHeldStep] = createSignal<string | null>(null)

/** The approval as the person should see it: null while one is held back under Lots. */
export function shownApproval(ola: Ola) {
  const [shown, setShown] = createSignal<Approval | null>(null)
  let wait: ReturnType<typeof setTimeout> | undefined
  createEffect(() => {
    const ap = ola.state.approval
    clearTimeout(wait)
    if (!ap) return setHeldStep(null), setShown(null)
    const hold = holdUnderLots(ap, ola.state.autonomy)
    if (!hold || untrack(shown)?.id === ap.id) return setHeldStep(null), setShown(ap)
    setShown(null)
    setHeldStep(ap.stepID)
    wait = setTimeout(() => ola.state.approval?.id === ap.id && (setHeldStep(null), setShown(ola.state.approval)), hold)
  })
  onCleanup(() => clearTimeout(wait))
  return shown
}

export function ApprovalSheet(props: { ola: Ola; provider?: string }) {
  let dialog: HTMLDialogElement | undefined
  let first: HTMLButtonElement | undefined
  const a = () => props.ola.state.approval
  const [busy, setBusy] = createSignal(false)
  // Under "Lots of permissions" the front desk answers a web search and a publish itself: their
  // question is shown only if it is still waiting a moment later (shownApproval).
  const shown = shownApproval(props.ola)
  const show = () => {
    if (!dialog || dialog.open) return
    dialog.showModal()
    setBusy(false)
    queueMicrotask(() => first?.focus())
  }
  createEffect(() => {
    if (!dialog) return
    const ap = shown()
    if (ap && !dialog.open) show()
    else if (!a() && dialog.open) dialog.close()
  })
  const reply = async (d: 'once' | 'always' | 'reject') => {
    setBusy(true)
    await props.ola.answer(d)
    setBusy(false)
  }
  const host = (u: string | null) => {
    try {
      return u ? new URL(u).hostname : 'the site'
    } catch {
      return 'the site'
    }
  }
  return (
    <dialog ref={dialog} class="sheet approval" aria-labelledby="approval-title" aria-describedby="approval-why" onCancel={(e) => e.preventDefault()}>
      <Show when={shown()}>
        {(ap) => (
          <div class="sheet-inner">
            <Show when={!ap().build} fallback={<BuildAsk id={ap().build!} busy={busy()} reply={reply} first={(b) => (first = b)} />}>
            <Show when={!ap().publish} fallback={<PublishAsk approval={ap()} />}>
            <Show when={ap().card?.kind !== 'unpublish'} fallback={<TakeDownAsk card={ap().card!} busy={busy()} reply={reply} first={(b) => (first = b)} />}>
            <Show
              when={ap().web}
              fallback={
                <>
                  <h2 id="approval-title" class="sheet-title">
                    {ap().title}
                  </h2>
                  <p id="approval-why" class="sheet-lede">
                    {ap().engine === 'claude'
                      ? 'You asked to be checked with first. Nothing happens until you answer; the work itself is done here, in your project.'
                      : 'You asked Ola to check with you first. Nothing happens until you answer; it all stays on Ola’s computer.'}
                  </p>
                  <ul class="approval-items">
                    <For each={ap().items}>{(item) => <ApprovalItem label={item.label} detail={item.detail} action={ap().action} />}</For>
                  </ul>
                  <div class="sheet-actions">
                    <button type="button" class="primary-button" ref={first} disabled={busy()} onClick={() => reply('once')}>
                      Yes, this once
                    </button>
                    <button type="button" class="ghost-button on-paper" disabled={busy()} onClick={() => reply('always')}>
                      Yes, for the rest of this conversation
                    </button>
                    <button type="button" class="ghost-button on-paper danger" disabled={busy()} onClick={() => reply('reject')}>
                      No, don’t
                    </button>
                  </div>
                </>
              }
            >
              {(w) => (
                <>
                  <h2 id="approval-title" class="sheet-title web-title">
                    {w().kind === 'search' ? 'Ola wants to search the web for:' : w().kind === 'lookup' ? 'Ola wants to look up this paper:' : 'Ola wants to download:'}
                    <span class="web-item">{w().item ?? 'the command below'}</span>
                  </h2>
                  <p id="approval-why" class="sheet-lede">
                    Before anything leaves this machine, Ola needs your yes.
                  </p>
                  <p class="web-leaves">
                    {w().kind === 'search' ? `The words of the search go to ${props.provider ?? 'the search service'}. Nothing from your files is sent.` : w().kind === 'lookup' ? 'This reference goes to Crossref and Unpaywall, public catalogs of research papers. Nothing from your files is sent.' : `Ola asks ${host(w().item)} for this one address. Nothing from your files is sent.`}
                  </p>
                  <Show when={!w().item}>
                    <ul class="approval-items">
                      <For each={ap().items}>{(item) => <ApprovalItem label={item.label} detail={item.detail} action="shell" />}</For>
                    </ul>
                  </Show>
                  <div class="sheet-actions">
                    <button type="button" class="primary-button" ref={first} disabled={busy()} onClick={() => reply('once')}>
                      Allow once
                    </button>
                    <button type="button" class="ghost-button on-paper" disabled={busy()} onClick={() => reply('always')}>
                      Always in this project
                    </button>
                    <button type="button" class="ghost-button on-paper danger" disabled={busy()} onClick={() => reply('reject')}>
                      Not now
                    </button>
                  </div>
                </>
              )}
            </Show>
            </Show>
            </Show>
            </Show>
          </div>
        )}
      </Show>
    </dialog>
  )
}

function ApprovalItem(props: { label: string; detail: string | null; action: string }) {
  const isCommand = () => props.action === 'shell' || props.action === 'bash'
  const [open, setOpen] = createSignal(false)
  return (
    <li class="approval-item">
      <p class="approval-label">{props.label}</p>
      <Show when={props.detail}>
        <Show
          when={isCommand()}
          fallback={
            <>
              <button type="button" class="link-button on-paper details-toggle" aria-expanded={open()} onClick={() => setOpen(!open())}>
                {open() ? 'Hide the change' : 'Show the change'}
              </button>
              <Show when={open()}>
                <pre>{props.detail}</pre>
              </Show>
            </>
          }
        >
          <p class="details-label">The exact command</p>
          <pre>{props.detail}</pre>
        </Show>
      </Show>
    </li>
  )
}

/** "About 2 hours", as ola-build says a time. */
function about(minutes: number | null | undefined) {
  const m = Math.max(0, Math.round(minutes ?? 0))
  if (m < 90) return `${m} minute${m === 1 ? '' : 's'}`
  return `${String(Math.round(m / 30) / 2)} hours`
}

/**
 * A big build's yes (OLA-575): the person sees the plan before saying yes (the app's name, its rounds
 * with their features, how many, how long). While the plan is being written the card says so and the
 * yes waits for it; the front desk starts nothing before the plan is there either.
 */
function BuildAsk(props: { id: string; busy: boolean; reply: (d: 'once' | 'reject') => void; first: (b: HTMLButtonElement) => void }) {
  const [build, setBuild] = createSignal<Build | null>(null)
  const [unread, setUnread] = createSignal(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  const load = async () => {
    try {
      const r = await jobs.buildPlan(props.id)
      setBuild(r.build)
      setUnread(false)
      if (r.build.plan?.state === 'writing') timer = setTimeout(() => void load(), 3000)
    } catch {
      setUnread(true)
      timer = setTimeout(() => void load(), 5000)
    }
  }
  void load()
  onCleanup(() => clearTimeout(timer))
  const plan = () => build()?.plan ?? null
  const ready = () => plan()?.state === 'ready'
  return (
    <>
      <h2 id="approval-title" class="sheet-title">
        {ready() ? `Ola wants to build ${plan()!.name} in the background` : 'Ola wants to start a big build in the background'}
      </h2>
      <p id="approval-why" class="sheet-lede">
        {ready()
          ? `${plan()!.features} features in ${plan()!.rounds?.length ?? 0} rounds, about ${about(build()!.minutes)}. It runs in a folder of its own, ${build()!.folder ?? 'a new one'}, where the plan is too (PLAN.md); you can stop it under Jobs.`
          : plan()?.state === 'failed'
            ? `There is no plan to build: ${plan()!.note ?? 'it could not be written.'}`
            : unread()
              ? 'The plan could not be read just now. Trying again.'
              : plan()?.note
                ? `Writing the plan: ${plan()!.note} The yes waits for it.`
                : 'Writing the plan. It takes a minute or two; the yes waits for it.'}
      </p>
      <Show when={ready()} fallback={<p class="build-writing">{plan()?.state === 'failed' ? '' : 'Writing the plan…'}</p>}>
        <Show when={plan()!.summary}>
          <p class="build-writing">{plan()!.summary}</p>
        </Show>
        <ol class="build-rounds">
          <For each={plan()!.rounds ?? []}>
            {(r) => (
              <li>
                <strong>{r.name}:</strong> {r.features.join(', ')}
              </li>
            )}
          </For>
        </ol>
      </Show>
      <div class="sheet-actions">
        <button type="button" class="primary-button" ref={props.first} disabled={props.busy || !ready()} onClick={() => props.reply('once')}>
          Yes, build it
        </button>
        <button type="button" class="ghost-button on-paper danger" disabled={props.busy} onClick={() => props.reply('reject')}>
          Not now
        </button>
      </div>
    </>
  )
}

/** Ola asks to take the project's pages down (OLA-230): the card's words from server/cards.mjs (OLA-325), never the command. */
function TakeDownAsk(props: { card: PublishCard; busy: boolean; reply: (d: 'once' | 'reject') => void; first: (b: HTMLButtonElement) => void }) {
  return (
    <>
      <h2 id="approval-title" class="sheet-title">
        {props.card.title}
      </h2>
      <p id="approval-why" class="sheet-lede">
        {props.card.lede}
      </p>
      <div class="sheet-actions">
        <button type="button" class="primary-button" ref={props.first} disabled={props.busy} onClick={() => props.reply('once')}>
          {props.card.yes}
        </button>
        <button type="button" class="ghost-button on-paper danger" disabled={props.busy} onClick={() => props.reply('reject')}>
          {props.card.no}
        </button>
      </div>
    </>
  )
}

/**
 * Ola asks to publish (OLA-230): the Publish sheet's list in the conversation. The files that would
 * go public and their address, from the front desk's own check; "Publish these N files" sends the
 * fingerprint of exactly this list, and the front desk publishes it and tells Ola how it went.
 */
function PublishAsk(props: { approval: Approval }) {
  const [plan, setPlan] = createSignal<SitePreview | null>(null)
  const [problem, setProblem] = createSignal<Problem | null>(null)
  const [busy, setBusy] = createSignal(false)
  let first: HTMLButtonElement | undefined
  // The card once the front desk has looked at the files: every line from server/cards.mjs (OLA-325).
  const card = () => (plan() && props.approval.card ? publishWithPlan(props.approval.card, plan()) : null)
  createEffect(() => {
    const p = props.approval.publish
    if (!p) return
    setPlan(null)
    setProblem(null)
    site
      .preview(p.sel)
      .then((x) => (setPlan(x), queueMicrotask(() => first?.focus())))
      .catch((e) => setProblem(e instanceof DeskError ? e.problem : { text: 'The files could not be checked just now. Nothing was published.', detail: String(e) }))
  })
  const send = async (a: { decision: 'once'; fingerprint: string } | { decision: 'reject'; message?: string }) => {
    setBusy(true)
    try {
      await site.answer(props.approval.sessionID, props.approval.id, a)
    } catch (e) {
      setProblem(e instanceof DeskError ? e.problem : { text: 'Your answer did not reach Ola. Try again.', detail: String(e) })
      setBusy(false)
    }
  }
  return (
    <>
      <h2 id="approval-title" class="sheet-title">
        {props.approval.card?.title ?? 'Ola wants to publish this on the web'}
      </h2>
      <p id="approval-why" class="sheet-lede">
        {props.approval.card?.lede}
      </p>
      <Show when={!plan() && !problem()}>
        <p class="publish-status" role="status">
          {props.approval.card?.checking}
        </p>
      </Show>
      <Show when={problem()}>{(p) => <ProblemBox problem={p()} role="alert" />}</Show>
      <Show when={card()}>
        {(c) => (
          <>
            <p class="publish-address">
              The address: <strong>{c().address}</strong>
            </p>
            <h3 class="publish-heading">{c().heading}</h3>
            <ul class="publish-files">
              <For each={c().files}>
                {(f, i) => (
                  <li>
                    <span class="publish-name">{f}</span>
                    <span class="publish-meta">{c().fileNotes?.[i()]}</span>
                  </li>
                )}
              </For>
            </ul>
            <Show when={c().leftOut}>
              <p class="meta">{c().leftOut}</p>
            </Show>
            <For each={c().warnings ?? []}>{(w) => <p class="publish-warning">{w}</p>}</For>
            <Show when={c().aup}>
              <p class="meta publish-aup">{c().aup}</p>
            </Show>
          </>
        )}
      </Show>
      <div class="sheet-actions">
        <Show when={card()}>
          <button type="button" class="primary-button" ref={first} disabled={busy()} onClick={() => send({ decision: 'once', fingerprint: plan()!.fingerprint })}>
            {busy() ? 'Publishing…' : card()!.yes}
          </button>
        </Show>
        <button type="button" class="ghost-button on-paper danger" disabled={busy()} onClick={() => send({ decision: 'reject', ...(problem() ? { message: `Not published: ${problem()!.text}` } : { message: 'The person said not now. Nothing was published.' }) })}>
          {props.approval.card?.no ?? 'Not now'}
        </button>
      </div>
    </>
  )
}
