// "Ask Ola": the conversation, in a drawer beside the things (a sheet on a phone).
// A request, then the run in plain-word steps (details on request), then the answer. Approvals,
// errors and a lost connection are said out loud, never swallowed.
import { createEffect, createResource, createSignal, For, on, onCleanup, Show } from 'solid-js'
import type { JSX } from 'solid-js'
import type { Ola } from '../lib/ola.ts'
import type { AskTarget, CompareInfo, CompareResultLine, Problem, Step, Turn } from '../lib/types.ts'
import { AskMenu, type AskOption } from './AskMenu.tsx'
import { runSummary, stepVerb } from '../lib/conversation.ts'
import { JOB_PROPOSED } from '../lib/steps.ts'
import { projectPaths } from '../lib/blocks.ts'
import { COMMANDS, commandMatches, parseCommand, reactionOnly, REACTIONS, shown, turnReaction, type CommandName } from '../lib/commands.ts'
import { clock } from '../lib/format.ts'
import { Answer } from './Answer.tsx'
import { Icon } from './Icon.tsx'
import { StretchCard } from './StretchCard.tsx'
import { QuestionCard } from './QuestionCard.tsx'
import { canOpen, compare, desk, plainPath, wrong } from '../lib/api.ts'
import { CompareLine, CompareSheet } from './Compare.tsx'

// Requests that work in any project, empty or not: nothing here names a file the person may not have.

export function Drawer(props: { ola: Ola; open: boolean; onClose: () => void; onAddFiles: () => void; onFiles: () => void; draft: string; setDraft: (s: string) => void; inputRef?: (el: HTMLTextAreaElement) => void; heldMore?: () => JSX.Element; note?: string | null }) {
  const s = () => props.ola.state
  // OLA-598: a turn from an older session is never the conversation's running one.
  const here = (t: Turn) => !t.session || t.session === s().sessionID
  const working = () => {
    const t = s().turns.findLast(here)
    return !!t && (t.status === 'working' || t.status === 'sending')
  }
  const [now, setNow] = createSignal(Date.now())
  // On a phone the line under the Lots of permissions switch is shown before the first request
  // and right after the switch is flipped; once a conversation is under way it gives its room to
  // the conversation (2026-11-18: with it, the conversation had about a quarter of the screen).
  const [switchTouched, setSwitchTouched] = createSignal(false)
  // The next request puts it away again.
  createEffect(on(() => [props.ola.state.turns.at(-1)?.request, props.ola.state.turns.length, props.ola.state.suggestion?.id], () => setSwitchTouched(false), { defer: true }))
  const tick = setInterval(() => working() && setNow(Date.now()), 1000)
  onCleanup(() => clearInterval(tick))

  let scroller: HTMLDivElement | undefined
  // A project is one conversation (OLA-598). It opens at its newest words; a new turn starts at its
  // request, so it is read from the top; older turns coming in above (the first turn changed) move
  // nothing: what the person reads stays where it is (olderTurns).
  createEffect((prev: { n: number; first: string | undefined } | undefined) => {
    const n = s().turns.length
    const first = s().turns[0]?.id
    if (n && scroller) {
      if (!prev?.n) queueMicrotask(() => (scroller && (scroller.scrollTop = scroller.scrollHeight), maybeOlder()))
      else if (n > prev.n && first === prev.first) queueMicrotask(() => scroller?.querySelector('.turn:last-child')?.scrollIntoView({ block: 'start' }))
    }
    return { n, first }
  })
  // Older parts are read as the person nears the top, a page at a time, and never while the drawer is
  // put away. The turn at the top of the view is noted (again at each scroll until the older turns
  // are in) and put back at the same place after, so nothing jumps (Safari has no scroll anchoring).
  let loadingOlder = false
  // A read that failed is tried again when the person scrolls, not in a loop.
  let stalled = false
  let anchor: { id: string; at: number; n: number } | null = null
  const viewTop = () => scroller!.getBoundingClientRect().top
  const noteAnchor = () => {
    const el = [...scroller!.querySelectorAll<HTMLElement>('.turn')].find((x) => x.getBoundingClientRect().bottom > viewTop())
    anchor = el ? { id: el.dataset.id ?? '', at: el.getBoundingClientRect().top - viewTop(), n: s().turns.length } : null
  }
  const onScroll = () => {
    stalled = false
    if (loadingOlder && anchor && s().turns.length === anchor.n) noteAnchor()
    maybeOlder()
  }
  const maybeOlder = () => {
    if (!loadingOlder && !stalled && props.open && scroller && scroller.clientHeight > 0 && scroller.scrollTop < 400 && s().older === 'more') void olderTurns()
  }
  async function olderTurns() {
    if (!scroller) return
    loadingOlder = true
    try {
      noteAnchor()
      stalled = !(await props.ola.loadOlder())
      const a = anchor
      const el = a ? [...scroller.querySelectorAll<HTMLElement>('.turn')].find((x) => x.dataset.id === a.id) : undefined
      if (a && el) scroller.scrollTop += el.getBoundingClientRect().top - viewTop() - a.at
    } finally {
      loadingOlder = false
      anchor = null
    }
    maybeOlder()
  }
  createEffect(on(() => [props.open, s().older], () => queueMicrotask(maybeOlder), { defer: true }))
  // A question from Ola is brought into view when it comes (on a phone it was below the fold, under
  // the run's steps, while the composer said "Or write your answer here…").
  createEffect((prev: string | undefined) => {
    const id = s().question?.id
    if (id && id !== prev && scroller) queueMicrotask(() => scroller?.querySelector('.question-card')?.scrollIntoView({ block: 'nearest' }))
    return id
  })
  // The stretch card, when it appears, is brought into view: it waits for the person.
  createEffect((prev: string | undefined) => {
    const id = s().suggestion?.id
    if (id && id !== prev && scroller) queueMicrotask(() => scroller?.querySelector('.stretch-card')?.scrollIntoView({ block: 'nearest' }))
    return id
  })
  // While a run works, keep its newest step in view, unless the person scrolled up to read.
  createEffect(() => {
    const t = s().turns[s().turns.length - 1]
    void t?.steps.length
    void t?.answer
    if (!scroller || !working()) return
    const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 160
    if (nearBottom) queueMicrotask(() => scroller && (scroller.scrollTop = scroller.scrollHeight))
  })
  // Files a run made with a program (a chart from Python, an Excel file, a page changed by a script)
  // are not in its steps. They are listed under its reply, with Open, beside the ones its own steps
  // wrote (first-user pass: the chart and the .xlsx of a spreadsheet question had no Open under the
  // reply). Which turn a file belongs to is read from Ola's computer, the same for every browser
  // (OLA-594): the files Ola made whose time there falls between the turn's start and its end, both
  // times of that computer. Before, only the page that watched the run knew (it compared the folder
  // before and after), so the same turn had its Open in one browser and not in another, and lost it
  // on a reload.
  const [madeFiles, setMadeFiles] = createSignal<{ path: string; at: number }[]>([])
  // When a run ends, what it made (Open, the pictures) appears under the reply: brought into view,
  // unless the person scrolled up to read. Before, the Open button sat hidden under the composer.
  const toEnd = () => {
    if (!scroller) return
    const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 240
    if (nearBottom) setTimeout(() => scroller && (scroller.scrollTop = scroller.scrollHeight), 60)
  }
  const madeIn = (t: Turn, i: number): string[] => {
    if (!(t.at > 0) || t.status === 'working' || t.status === 'sending') return []
    const to = (t.ended ?? s().turns[i + 1]?.at ?? Infinity) + 2000
    return madeFiles().filter((f) => f.at >= t.at - 2000 && f.at <= to).map((f) => f.path)
  }
  // Read when a conversation is opened and each time a run in it ends.
  createEffect((prev: string | undefined) => {
    const t = s().turns[s().turns.length - 1]
    const running = t?.status === 'working' || t?.status === 'sending'
    const key = `${s().sessionID ?? ''}:${s().turns.length}:${running ? 'running' : (t?.status ?? '')}`
    if (key !== prev && t && !running) {
      const ended = !!prev?.endsWith(':running')
      if (ended) toEnd()
      desk
        .files()
        .then((fs) => {
          setMadeFiles(fs.filter((f) => f.origin === 'made' && canOpen(f.path) && plainPath(f.path)).map((f) => ({ path: f.path, at: Date.parse(f.modified) })))
          if (ended) toEnd()
        })
        .catch(() => {})
    }
    return key
  })

  // "Compare with Claude" (Compare.tsx): the owner's only. The conversation's comparisons, asked
  // again while one is under way and whenever a run finishes.
  // OLA-598: a turn acts on its own session. The comparisons and the marks are read for every session
  // shown, the conversation's own first.
  const sessionOf = (t: Turn) => t.session ?? s().sessionID
  const sessions = () => [...new Set([s().sessionID, ...s().turns.map(sessionOf)].filter((x): x is string => !!x))]
  const [cmp, { refetch: refetchCompare }] = createResource(
    () => (props.open ? `${sessions().join(',')}|${working() ? 'w' : 'i'}|${s().turns.length}` : null),
    async (k): Promise<CompareInfo | null> => {
      const ids = k.split('|')[0].split(',').filter(Boolean)
      const all = await Promise.all((ids.length ? ids : [null]).map((id) => compare.info(id).catch((): CompareInfo | null => null)))
      return all[0] ? { ...all[0], results: Object.assign({}, ...all.map((x) => x?.results ?? {})) } : null
    },
  )
  const pending = () => Object.values(cmp()?.results ?? {}).some((r) => ['making', 'running'].includes(r.state))
  const poll = setInterval(() => props.open && pending() && void refetchCompare(), 4000)
  onCleanup(() => clearInterval(poll))
  const [sheet, setSheet] = createSignal<{ message: string | null; id: string | null; session: string | null } | null>(null)

  // "This was wrong" (OLA-235): which turns of this conversation the person kept as a test.
  const [wrongMarked, { mutate: setWrongMarked }] = createResource(
    () => (props.open && s().sessionID ? `${sessions().join(',')}|${s().turns.length}` : null),
    async (k) => (await Promise.all(k.split('|')[0].split(',').map((id) => wrong.marked(id).then((r) => r.marked).catch((): string[] => [])))).flat(),
  )
  const markWrong = async (t: Turn, why: string) => {
    await wrong.mark(sessionOf(t)!, t.id, why)
    setWrongMarked([...(wrongMarked() ?? []), t.id])
  }
  const unmarkWrong = async (t: Turn) => {
    await wrong.unmark(sessionOf(t)!, t.id)
    setWrongMarked((wrongMarked() ?? []).filter((x) => x !== t.id))
  }

  // "Ask another model" under a finished Ola reply: all three, always, each with why it cannot be used here.
  const NOT_HERE = 'not set up on this machine'
  const OFF = 'off for this project'
  const OFF_HINT = 'The project’s owner can turn it on in Settings.'
  const hostedName = (id: string | null | undefined) => String(id ?? '').split('/').pop()!.replace(/[-_]+/g, ' ').trim()
  const askOptions = (): AskOption[] => {
    const sec = s().second
    const h = s().hosted
    const c = s().claude
    return [
      { target: 'second', label: sec?.name || 'Qwen4', where: 'on Ola’s computer', why: sec?.available ? null : NOT_HERE },
      { target: 'hosted', label: hostedName(h?.model) || 'The hosted model', where: 'hosted', why: !h?.configured ? NOT_HERE : !h.enabled ? OFF : null, hint: OFF_HINT },
      { target: 'claude', label: 'Claude', where: '', why: !c?.configured ? NOT_HERE : !c.enabled ? OFF : null, hint: OFF_HINT },
    ]
  }

  // What was typed goes through ola.submit: the answer to Ola's question when it waits for words,
  // else a request or a slash command (lib/commands.ts). The button beside the composer is
  // lib/composer.ts's, from the same state, so what it shows is what Return does.
  const composer = () => props.ola.composer(props.draft)
  const run = (text: string) =>
    props.ola.submit(text, (r) => {
      if (!r.keep) props.setDraft('')
      if (r.files) props.onFiles()
    })
  const submit = (e: Event) => {
    e.preventDefault()
    if (props.draft.trim()) run(props.draft)
  }

  // The command menu: "/" at the very start shows the commands that match what is typed so far,
  // each with its line; arrow keys and Return, or a click or tap. A word that matches none says
  // "No such command" at once. Escape puts the menu away until the text changes.
  let input: HTMLTextAreaElement | undefined
  const typedWord = () => props.draft.trim()
  const matches = () => commandMatches(typedWord())
  const [active, setActive] = createSignal(0)
  const [dismissed, setDismissed] = createSignal(false)
  createEffect((prev: string | undefined) => {
    const d = props.draft
    if (d !== prev) {
      setActive(0)
      setDismissed(false)
      if (prev !== undefined) props.ola.clearSaid()
    }
    return d
  })
  const unknownWord = () => typedWord().startsWith('/') && !/\s/.test(typedWord()) && typedWord().length > 1 && !matches().length
  const menuOpen = () => !dismissed() && (matches().length > 0 || unknownWord())
  const NEEDS_TEXT: CommandName[] = ['claude', 'ola', 'hosted']
  /** A command chosen in the menu: one that takes a request is written out for it; the others run. */
  const pick = (name: CommandName, fromKeys: boolean) => {
    const exact = parseCommand(typedWord())
    if (NEEDS_TEXT.includes(name) && !(fromKeys && exact.kind === 'command' && exact.name === name && typedWord() === `/${name}`)) {
      props.setDraft(`/${name} `)
      queueMicrotask(() => input?.focus())
      return
    }
    run(`/${name}`)
    queueMicrotask(() => input?.focus())
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.isComposing) return
    const list = matches()
    if (menuOpen() && list.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length)
        return
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault()
        pick(list[Math.min(active(), list.length - 1)], true)
        return
      }
    }
    if (menuOpen() && e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setDismissed(true)
      return
    }
    if (e.key === 'Enter' && !e.shiftKey) submit(e)
  }

  return (
    <aside id="ask-drawer" class="drawer" classList={{ open: props.open }} aria-label="Ask Ola" aria-hidden={!props.open} inert={!props.open ? true : undefined}>
      <header class="drawer-head">
        <span class="drawer-mark" classList={{ working: working() }} aria-hidden="true" />
        <h2 class="drawer-title">Ask Ola</h2>
        <span class="drawer-status">{working() ? 'working on your request' : s().turns.length ? '' : 'ready'}</span>
        <button type="button" class="ghost-button quiet small drawer-close" onClick={props.onClose} aria-controls="ask-drawer" aria-label="Close the drawer">
          <Icon name="close" size={18} /> <span class="close-word">Close</span>
        </button>
      </header>

      {/* A full machine (held) says so at once, with what it offers instead of waiting (OLA-603); a lost connection after its 5 s. */}
      <Show when={s().connection === 'lost' || s().held}>
        <div class="banner banner-lost" role="alert">
          <Show when={s().held} fallback={<><strong>Lost the connection to Ola’s computer.</strong> Trying again. Work already started keeps going there; this page catches up when the connection is back.</>}>
            {(h) => h()}
          </Show>
          <Show when={s().held}>{props.heldMore?.()}</Show>
        </div>
      </Show>
      {/* OLA-603: the project runs on the hosted model until it next closes. */}
      <Show when={props.note}>
        <p class="drawer-note" role="note">
          {props.note}
        </p>
      </Show>
      <Show when={s().problem}>{(p) => <ProblemBox problem={p()} role="alert" />}</Show>

      <div class="drawer-body" ref={scroller} tabindex="-1" onScroll={onScroll} aria-busy={s().older === 'loading'}>
        <Show
          when={s().turns.length}
          fallback={<div class="drawer-empty" />}
        >
          <Show when={s().older !== 'none'}>
            <p class="older-line" role="status" hidden={s().older !== 'loading'}>
              Loading earlier…
            </p>
          </Show>
          <ol class="turns">
            <For each={s().turns}>
              {(t, i) => (
                <TurnView
                  turn={t}
                  now={now()}
                  last={i() === s().turns.length - 1}
                  alsoMade={madeIn(t, i())}
                  onStop={here(t) ? () => props.ola.stop() : undefined}
                  instead={working() || s().suggestion ? [] : askOptions()}
                  secondName={s().second?.name || 'Qwen4'}
                  onAsk={(f) => props.ola.askInstead(t.id, f)}
                  canCompare={!!cmp()?.canCompare && !working()}
                  compared={cmp()?.results?.[t.id] ?? null}
                  onCompare={() => setSheet({ message: t.id, id: null, session: sessionOf(t) })}
                  onOpenCompare={(id) => setSheet({ message: t.id, id, session: sessionOf(t) })}
                  canMarkWrong={!!sessionOf(t)}
                  markedWrong={(wrongMarked() ?? []).includes(t.id)}
                  onMarkWrong={(why) => markWrong(t, why)}
                  onUnmarkWrong={() => unmarkWrong(t)}
                />
              )}
            </For>
          </ol>
        </Show>
        {/* Keyed by the question's id, not the object: reading the same question again after a
            reconnect (or an update of the server) keeps what the person had typed on the card. */}
        <Show when={s().question?.id} keyed>
          {(_id) => {
            const q = s().question! // read once per question: the card never sees it turn null
            return <QuestionCard question={q} onAnswer={(a) => props.ola.answerQuestion(a)} />
          }}
        </Show>
        {/* Keyed by the card's id: a new card (OLA-522's still-dead one, or a stretch) is drawn afresh. */}
        <Show when={s().suggestion?.id} keyed>
          {(_id) => <StretchCard ola={props.ola} />}
        </Show>
        <CompareSheet open={!!sheet()} info={cmp() ?? null} conversation={sheet()?.session ?? s().sessionID ?? null} message={sheet()?.message ?? null} id={sheet()?.id ?? null} onClose={() => (setSheet(null), void refetchCompare())} onChanged={() => void refetchCompare()} />
        <Show when={s().help}>
          <section class="command-help" aria-label="Commands">
            <p class="command-help-title">Commands</p>
            <p class="command-help-lede">Type one at the start of a message. Only the request after it is sent.</p>
            <dl>
              <For each={COMMANDS}>
                {(c) => (
                  <div>
                    <dt>/{c.name}</dt>
                    <dd>{c.summary}</dd>
                  </div>
                )}
              </For>
            </dl>
          </section>
        </Show>
      </div>

      <form class="composer" onSubmit={submit}>
        <Show when={s().claude?.enabled || s().hosted?.enabled}>
          <fieldset class="autonomy engine">
            <legend class="engine-legend">Who works on this</legend>
            <label classList={{ on: s().engine === 'ola' }}>
              <input type="radio" name="engine" value="ola" checked={s().engine === 'ola'} onChange={() => props.ola.setEngine('ola')} />
              Ola
            </label>
            <Show when={s().hosted?.enabled}>
              <label classList={{ on: s().engine === 'hosted' }}>
                <input type="radio" name="engine" value="hosted" checked={s().engine === 'hosted'} onChange={() => props.ola.setEngine('hosted')} />
                Hosted open model
              </label>
            </Show>
            <Show when={s().claude?.enabled}>
              <label classList={{ on: s().engine === 'claude' }}>
                <input type="radio" name="engine" value="claude" checked={s().engine === 'claude'} onChange={() => props.ola.setEngine('claude')} />
                Claude
              </label>
            </Show>
            <span class="autonomy-hint">
              {s().engine === 'claude'
                ? 'Claude works in your project too, but your request and the parts of your files it reads go to Anthropic.'
                : s().engine === 'hosted'
                  ? `The hosted open model works in your project too, but your request, this conversation and the parts of your files it reads go to ${s().hosted?.provider ?? 'an outside company'}.`
                  : 'Ola works on this machine. Nothing you ask leaves it.'}
            </span>
          </fieldset>
        </Show>
        <Show when={s().said && !menuOpen()}>
          <p class="command-note" role="status">
            {s().said}
          </p>
        </Show>
        <div class="composer-box">
          <div class="composer-row">
            <Show when={menuOpen()}>
              <div class="command-menu">
                <Show when={unknownWord()}>
                  <p class="command-none" role="status">No such command</p>
                </Show>
                <Show when={matches().length}>
                  <ul id="command-list" role="listbox" aria-label="Commands">
                    <For each={matches()}>
                      {(name, i) => (
                        <li
                          id={`command-${name}`}
                          role="option"
                          aria-selected={i() === active()}
                          classList={{ active: i() === active() }}
                          onMouseDown={(e) => e.preventDefault()}
                          onMouseEnter={() => setActive(i())}
                          onClick={() => pick(name, false)}
                        >
                          <span class="command-name">/{name}</span>
                          <span class="command-summary">{COMMANDS.find((c) => c.name === name)!.summary}</span>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </div>
            </Show>
            <label for="ask-input" class="sr-only">
              Your request
            </label>
            <textarea
              id="ask-input"
              ref={(el) => {
                input = el
                props.inputRef?.(el)
              }}
              rows={2}
              aria-autocomplete="list"
              aria-expanded={menuOpen() && matches().length > 0}
              aria-controls={menuOpen() && matches().length ? 'command-list' : undefined}
              aria-activedescendant={menuOpen() && matches().length ? `command-${matches()[Math.min(active(), matches().length - 1)]}` : undefined}
              value={props.draft}
              placeholder={composer().placeholder === 'answer' ? 'Or write your answer here…' : composer().placeholder === 'working' ? 'Work is under way. You can write your next request.' : s().engine === 'claude' && s().claude?.enabled ? 'Ask Claude to make or change something…' : s().engine === 'hosted' && s().hosted?.enabled ? 'Ask the hosted open model to make or change something…' : 'Make something new, or change one of your things…'}
              onInput={(e) => props.setDraft(e.currentTarget.value)}
              onKeyDown={onKey}
            />
            <Show
              when={composer().button === 'stop'}
              fallback={
                <button
                  type="submit"
                  class="send-button"
                  disabled={!composer().enabled}
                  aria-label={composer().button === 'answer' ? 'Send your answer' : s().engine === 'claude' && s().claude?.enabled ? 'Send to Claude' : s().engine === 'hosted' && s().hosted?.enabled ? 'Send to the hosted open model' : 'Send to Ola'}
                >
                  <Icon name="up" />
                </button>
              }
            >
              <button type="button" class="ghost-button" onClick={() => props.ola.stop()}>
                <Icon name="stop" size={16} /> Stop
              </button>
            </Show>
          </div>
          <div class="composer-tools">
            <div class="composer-foot">
              <button type="button" class="link-button on-paper" onClick={props.onAddFiles}>
                <Icon name="plus" size={16} /> Add files
              </button>
            </div>
            <div class="autonomy lots-perms" classList={{ on: s().autonomy === 'go' }}>
              {/* One switch, not two look-alike buttons (OLA-127: tapping the chosen one seemed to do nothing),
                  under its one name everywhere, "Lots of permissions" (OLA-139; one per runtime, OLA-142). */}
              <label class="lots-toggle" for="lots-switch">
                <input id="lots-switch" type="checkbox" role="switch" checked={s().autonomy === 'go'} onChange={(e) => (setSwitchTouched(true), props.ola.setAutonomy(e.currentTarget.checked ? 'go' : 'ask'))} />
                {/* Drawn like Settings' switches: the knob moves across, the pill turns blue, Off becomes On. */}
                <span class="switch" aria-hidden="true" aria-checked={s().autonomy === 'go'}>
                  <span class="switch-knob" />
                  <span class="switch-word">{s().autonomy === 'go' ? 'On' : 'Off'}</span>
                </span>
                <span class="lots-toggle-label">Lots of permissions</span>
              </label>
              <span class="autonomy-hint" classList={{ quiet: (s().turns.length > 0 || !!s().suggestion) && !switchTouched() }}>
                {s().engine === 'claude' && s().claude?.enabled
                  ? s().autonomy === 'ask'
                    ? 'Claude asks before it runs code or writes a file.'
                    : 'Claude works inside this project without asking. It cannot reach the internet from here.'
                  : s().engine === 'hosted' && s().hosted?.enabled
                    ? s().autonomy === 'ask'
                      ? 'The hosted open model asks before it runs code or writes a file.'
                      : 'The hosted open model works inside this project without asking. It cannot reach the internet from here.'
                    : s().autonomy === 'ask'
                    ? 'Ola asks before it runs code or writes a file.'
                    : 'Ola works inside this project without asking, web searches and downloads included.'}
              </span>
            </div>
          </div>
        </div>
      </form>
    </aside>
  )
}

function TurnView(props: { turn: Turn; now: number; last: boolean; alsoMade: string[]; onStop?: () => void; instead: AskOption[]; secondName: string; onAsk: (f: AskTarget) => void; canCompare: boolean; compared: CompareResultLine | null; onCompare: () => void; onOpenCompare: (id: string) => void; canMarkWrong: boolean; markedWrong: boolean; onMarkWrong: (why: string) => Promise<void>; onUnmarkWrong: () => Promise<void> }) {
  const t = () => props.turn
  const byClaude = () => t().engine === 'claude'
  const byHosted = () => t().engine === 'hosted'
  // The second model on this machine (its name from the menu's first row): marked like the others, but on this machine.
  const bySecond = () => t().engine === 'second'
  const secondName = () => props.secondName
  const byOther = () => byClaude() || byHosted() || bySecond()
  const name = () => (byClaude() ? 'Claude' : byHosted() ? 'the hosted open model' : bySecond() ? secondName() : 'Ola')
  const running = () => t().status === 'working' || t().status === 'sending'
  // A run shows its steps while it works and folds into one line when it is done; the line opens
  // them again (OLA-604, Bart's pick of the workspace look: the answer, not the log, is what stays).
  const [open, setOpen] = createSignal(false)
  createEffect(() => !props.last && setOpen(false))
  const showSteps = () => running() || open()
  const failedSteps = () => t().steps.filter((st) => st.status === 'failed')
  const current = () => t().steps.findIndex((st) => st.status === 'running' || st.status === 'preparing' || st.status === 'waiting')
  const runId = () => `run-${t().id}`
  // Pages this run wrote or changed: an Open right under the reply, whatever the reply says.
  const reaction = () => turnReaction(t())
  const only = () => reactionOnly(t())
  const shownNotes = () => t().notes.map((n) => shown(n, running())).filter(Boolean)
  const shownAnswer = () => shown(t().answer, running())
  // Every kind Open shows (a page, a picture, a PDF, a table, a document), not only pages.
  const madePages = () => [...new Set([...t().steps.filter((st) => (st.icon === 'write' || st.icon === 'change') && st.status === 'done' && canOpen(st.object) && plainPath(st.object.replace(/^\/work\//, ''))).map((st) => st.object.replace(/^\/work\//, '')), ...props.alsoMade])].slice(0, 8)
  const isPicture = (p: string) => /\.(png|jpe?g|gif|webp|svg)$/i.test(p)
  // Ola's own screenshots of a page it checked (shots/) come after the pictures that were asked for.
  const madePictures = () => madePages().filter(isPicture).sort((a, b) => Number(a.startsWith('shots/')) - Number(b.startsWith('shots/'))).slice(0, 3)
  const madeOthers = () => madePages().filter((p) => !madePictures().includes(p))
  return (
    <li class="turn" data-status={t().status} data-id={t().id}>
      <div class="said-you" classList={{ reacted: !!reaction() }}>
        <p class="who">
          {t().nudge ? 'Ola' : 'You'} <span class="meta">{clock(t().at)}</span>
          <Show when={byOther()}>
            <span class="engine-mark" classList={{ hosted: byHosted(), second: bySecond() }}>{byClaude() ? 'Claude' : byHosted() ? 'Hosted open model' : secondName()}</span>
          </Show>
        </p>
        <p class="request">{t().request}</p>
        {/* The agent's reaction to this message (lib/commands.ts): 👀 while it works, then the reply's own, or ✅. */}
        <Show when={reaction()} keyed>
          {(r) => (
            <span class="reaction" data-reaction={r} role="img" aria-label={`Reaction: ${REACTIONS[r].meaning}`}>
              {REACTIONS[r].emoji}
            </span>
          )}
        </Show>
      </div>
      <Show when={!only()}>
      <div class="said-ola" classList={{ 'said-claude': byClaude(), 'said-hosted': byHosted(), 'said-second': bySecond() }}>
        <Show
          when={byOther()}
          fallback={
            <p class="who">
              <span class="ola-dot" aria-hidden="true" /> Ola
            </p>
          }
        >
          <p class="who">
            <span class={byClaude() ? 'claude-dot' : bySecond() ? 'second-dot' : 'hosted-dot'} aria-hidden="true" />
            <span>
              {byClaude() ? 'Claude' : byHosted() ? 'Hosted open model' : secondName()}
              <span class="outside">{bySecond() ? ', on Ola’s computer' : ', outside this machine'}</span>
            </span>
          </p>
          <Show when={t().handoff}>
            <p class="handoff">{t().handoff}</p>
          </Show>
        </Show>
        <Show when={t().steps.length || running()}>
          <div class="run" classList={{ running: running() }}>
            <div class="run-head">
              <Show
                when={running()}
                fallback={
                  <button type="button" class="run-toggle" aria-expanded={open()} aria-controls={runId()} onClick={() => setOpen(!open())}>
                    <span class="chev" classList={{ open: open() }} aria-hidden="true">
                      <Icon name="back" size={16} />
                    </span>
                    {runSummary(t(), props.now)}
                  </button>
                }
              >
                <span class="lamp-dot" aria-hidden="true" />
                <span class="run-status">
                  <strong>{t().status === 'sending' ? 'Sending' : 'Working'}</strong> <span class="meta">{runSummary(t(), props.now).replace(/^Working for /, '')}</span>
                </span>
                <Show when={props.onStop}>
                  <button type="button" class="ghost-button small" onClick={() => props.onStop?.()}>
                    <Icon name="stop" size={14} /> Stop
                  </button>
                </Show>
              </Show>
            </div>
            <Show when={t().notice}>
              <p class="run-notice" role="status">
                {t().notice}
              </p>
            </Show>
            <Show when={showSteps()} fallback={<For each={failedSteps()}>{(st) => <StepRow step={st} current={false} engine={t().engine} />}</For>}>
              <ol class="steps" id={runId()}>
                <For each={t().steps}>{(st, i) => <StepRow step={st} current={i() === current()} engine={t().engine} />}</For>
              </ol>
            </Show>
          </div>
        </Show>
        {/* A job Ola wrote down waits for the person's yes under Jobs. Said here at once, because the
            model may keep the conversation going (checking, waiting) instead of saying so (first-user
            pass: five minutes of "Checked on the job" and "Waited" with no word of where to go). */}
        <Show when={t().steps.some((st) => st.verb === JOB_PROPOSED && st.status === 'done')}>
          <p class="job-waits" role="status">
            Ola wrote down a job. It runs only when you start it, under <a href="#/jobs">Jobs</a>: a trial on a few documents first, then the rest.
          </p>
        </Show>
        <For each={shownNotes()}>{(n) => <Answer text={n} class="note" />}</For>
        <Show when={shownAnswer()}>
          <Answer text={shownAnswer()} />
        </Show>
        {/* A drawing or picture the run made is shown itself, up to three (Bart: "if it makes a
            drawing, show it inline"). Only ever as an <img> from /api/thumb, which answers image
            requests only, under a sandbox CSP: an SVG's scripts never run and it loads nothing. */}
        <Show when={!running() && madePictures().length}>
          <div class="made-pictures">
            <For each={madePictures()}>
              {(pg) => (
                <a class="made-picture" href={desk.openUrl(pg)} target="_blank" rel="noopener noreferrer">
                  <img src={desk.thumbUrl(pg)} alt={`${pg}, a picture made in this request`} loading="lazy" />
                  <span class="made-picture-name">
                    {pg}
                    <span class="sr-only"> (opens full size in a new tab)</span>
                  </span>
                </a>
              )}
            </For>
          </div>
        </Show>
        <Show when={!running() && madeOthers().length}>
          <p class="made-pages">
            <For each={madeOthers()}>
              {(pg) => (
                <a class="open-page" href={desk.openUrl(pg)} target="_blank" rel="noopener noreferrer">
                  Open {pg}
                  <span class="sr-only"> in a new tab</span>
                </a>
              )}
            </For>
          </p>
        </Show>
        <Show when={t().status === 'stopped' && !t().error}>
          <p class="meta stopped-line">You stopped this. Files {name()} already wrote stay as they are.</p>
        </Show>
        <Show when={t().error}>{(p) => <ProblemBox problem={p()} />}</Show>
        <Show when={props.compared && !byClaude()}>
          <CompareLine result={props.compared!} onOpen={() => props.onOpenCompare(props.compared!.id)} />
        </Show>
        <Show when={props.canCompare && !props.compared && !byOther() && t().status === 'done' && /^[A-Za-z0-9_-]{1,80}$/.test(t().id)}>
          <p class="ask-claude compare-ask">
            <button type="button" class="link-button on-paper" onClick={props.onCompare}>
              Compare with Claude
            </button>
          </p>
        </Show>
        <Show when={props.canMarkWrong && !byClaude() && !running() && t().status !== 'sending' && /^[A-Za-z0-9_-]{1,80}$/.test(t().id) && !/^(local|claude)-/.test(t().id)}>
          <WrongMark marked={props.markedWrong} onMark={props.onMarkWrong} onUnmark={props.onUnmarkWrong} />
        </Show>
        <Show when={props.instead.length && !byOther() && !running()}>
          <div class="ask-claude">
            <AskMenu options={props.instead} onAsk={props.onAsk} />
          </div>
        </Show>
      </div>
      </Show>
    </li>
  )
}

// "This was wrong" under an answer (OLA-235): one tap, then one yes that says exactly what is kept.
function WrongMark(props: { marked: boolean; onMark: (why: string) => Promise<void>; onUnmark: () => Promise<void> }) {
  const [asking, setAsking] = createSignal(false)
  const [why, setWhy] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [problem, setProblem] = createSignal<string | null>(null)
  const act = async (f: () => Promise<void>) => {
    setBusy(true)
    setProblem(null)
    try {
      await f()
      setAsking(false)
      setWhy('')
    } catch (e) {
      setProblem(e instanceof Error && e.message ? e.message : 'That did not reach Ola’s computer. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div class="wrong-mark">
      <Show
        when={!props.marked}
        fallback={
          <p class="wrong-kept" role="status">
            Kept as a test. Ola’s team will add it to the requests Ola is checked against after every update.{' '}
            <button type="button" class="link-button on-paper" disabled={busy()} onClick={() => act(props.onUnmark)}>
              Undo
            </button>
          </p>
        }
      >
        <Show
          when={asking()}
          fallback={
            <p class="wrong-ask">
              <button type="button" class="link-button on-paper" onClick={() => setAsking(true)}>
                This was wrong
              </button>
            </p>
          }
        >
          <div class="wrong-card" role="group" aria-labelledby="wrong-title">
            <p class="wrong-title" id="wrong-title">
              Keep this as a test for Ola?
            </p>
            <p class="wrong-body">Ola’s team will read your request and this answer, here on Ola’s computer, to make a test that Ola has to pass after every update. Nothing else from this project is kept, and you can undo it.</p>
            <label class="wrong-why">
              <span>What was wrong? (optional)</span>
              <textarea rows={2} maxLength={2000} value={why()} onInput={(e) => setWhy(e.currentTarget.value)} />
            </label>
            <Show when={problem()}>
              <p class="wrong-problem" role="alert">
                {problem()}
              </p>
            </Show>
            <div class="wrong-actions">
              <button type="button" class="primary-button small" disabled={busy()} onClick={() => act(() => props.onMark(why().trim()))}>
                Yes, keep it as a test
              </button>
              <button type="button" class="ghost-button small" disabled={busy()} onClick={() => setAsking(false)}>
                Not now
              </button>
            </div>
          </div>
        </Show>
      </Show>
    </div>
  )
}

function StepRow(props: { step: Step; current: boolean; engine?: Turn['engine'] }) {
  const s = () => props.step
  const [details, setDetails] = createSignal(false)
  const id = () => `step-${s().id}`
  return (
    <li class="step" data-status={s().status} classList={{ current: props.current }}>
      <span class="step-icon">
        <Show when={s().status === 'running' || s().status === 'preparing'} fallback={<Icon name={s().icon} size={18} />}>
          <span class="spinner" aria-hidden="true" />
        </Show>
      </span>
      <div class="step-main">
        <p class="step-words">
          {stepVerb(s(), props.engine)}
          <Show when={s().object}>
            {' '}
            <strong>{s().object}</strong>
          </Show>
          <Show when={s().status === 'waiting'}>
            <span class="waiting-tag">{s().tool === 'question' ? ' waiting for your answer' : ' waiting for your yes'}</span>
          </Show>
          <Show when={s().status === 'failed'}>
            <span class="sr-only"> (did not work)</span>
          </Show>
          <Show when={s().result}>
            <span class="step-result-inline"> · {projectPaths(s().result!)}</span>
          </Show>
        </p>
        <Show when={s().error}>
          <p class="step-error">{s().error}</p>
        </Show>
        <Show when={s().detail.input || s().detail.output}>
          <button type="button" class="link-button on-paper details-toggle" aria-expanded={details()} aria-controls={id()} onClick={() => setDetails(!details())}>
            {details() ? 'Hide details' : 'Show details'}
          </button>
          <Show when={details()}>
            <div class="step-details" id={id()}>
              <Show when={s().detail.input}>
                <p class="details-label">{s().tool === 'shell' ? 'The command' : 'What was asked for'}</p>
                <pre>{s().detail.input}</pre>
              </Show>
              <Show when={s().detail.output}>
                <p class="details-label">What came back</p>
                <pre>{clip(s().detail.output)}</pre>
              </Show>
            </div>
          </Show>
        </Show>
      </div>
      <Show when={s().result}>
        <span class="step-result" aria-hidden="true">{projectPaths(s().result!)}</span>
      </Show>
    </li>
  )
}

/** The first and last 40 lines of a long output. */
function clip(text: string): string {
  const lines = text.split('\n')
  if (lines.length <= 90) return text
  return [...lines.slice(0, 40), `… ${lines.length - 80} more lines …`, ...lines.slice(-40)].join('\n')
}

export function ProblemBox(props: { problem: Problem; role?: 'alert' }) {
  const [open, setOpen] = createSignal(false)
  return (
    <div class="problem" role={props.role}>
      <p>{props.problem.text}</p>
      <Show when={props.problem.detail}>
        <button type="button" class="link-button on-paper details-toggle" aria-expanded={open()} onClick={() => setOpen(!open())}>
          {open() ? 'Hide details' : 'Show details'}
        </button>
        <Show when={open()}>
          <pre>{props.problem.detail}</pre>
        </Show>
      </Show>
    </div>
  )
}
