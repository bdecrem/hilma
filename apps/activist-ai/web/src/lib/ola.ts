// The live conversation: @opencode/client over our own origin (/oc, the front desk's door),
// opencode's event stream folded by conversation.ts into a Solid store. Connection loss is
// shown, retried with backoff, and followed by a resync from opencode's stored history, so the
// drawer never shows a stale "working" after the network comes back.
import { OpenCode } from '@opencode/client'
import { createStore, produce, reconcile } from 'solid-js/store'
import { applyClaudeEvent, applyEvent, contextOf, emptyConversation, mergeResync, NO_LONGER_NEEDED, questionOf, startClaudeTurn, startTurn, switchOf, turnFromClaudeRun, turnsFromMessages, type ConversationState } from './conversation.ts'
import { describeApproval, handoffPrompt, handoffWords, precheck, STRETCH_CHECKS, stuckReason, type Stuck } from './steps.ts'
import type { AskTarget, Autonomy, ClaudeInfo, Connection, Engine, Fallback, HostedInfo, Problem, SecondInfo, Stretch, StretchReason, Suggestion, Turn } from './types.ts'
import { claude, desk, DeskError, deskHeaders, fallback, hosted, LOOK, second, workspace } from './api.ts'
import { parseCommand, skillRequest } from './commands.ts'
import { deadAnswer, deadQuestion, isDeadHandoff, isHostedPokeFix, isPokeFix, pokeAfter, pokeAgain, pokeHosted, type Dead } from './poke.ts'
import { answerFromWords, composerState, type ComposerState } from './composer.ts'

/** How a fallback is named to the person: "the hosted open model" (at its provider), "Claude". */
export const fallbackName = (f: Fallback) => (f === 'claude' ? 'Claude' : 'the hosted open model')
/** Where a request handed to it goes: the provider's name, or Anthropic. */
export const fallbackPlace = (f: Fallback, provider: string | null | undefined) => (f === 'claude' ? 'Anthropic' : provider || 'an outside company')

export interface OlaState extends ConversationState {
  connection: Connection
  /** How long the current outage has lasted, for "Trying again". */
  lostSince: number | null
  autonomy: Autonomy
  /** A problem with the conversation itself (not one turn): could not start, could not answer. */
  problem: Problem | null
  /**
   * OLA-598: a project is one conversation. Whether more of it lies above what is shown: 'more'
   * (read when the person scrolls near the top), 'loading' (also while the page first reads it), or
   * 'none' (the very first request is shown).
   */
  older: 'more' | 'loading' | 'none'
  /** Fallback to Claude for this project (null until known). */
  claude: ClaudeInfo | null
  /** Fallback to a hosted open model for this project (null until known). */
  hosted: HostedInfo | null
  /** The second model on this machine (null until known, or from an older app server). */
  second: SecondInfo | null
  /** "When a request looks like a stretch", and where a handover goes. */
  stretch: Stretch
  stretchTo: Fallback
  /** The signed-in person owns the project (may change the fallbacks, or hand one request over while one is off). */
  owner: boolean
  /** Who the next request goes to: Ola (the default), or a fallback that is switched on. */
  engine: Engine
  /** The stretch card, when Ola suggests handing a request over. */
  suggestion: Suggestion | null
  /** Reasons the person answered "Not now" to in this conversation: not asked again for them. */
  declined: StretchReason[]
  /** One plain sentence about the last thing typed that was not sent (a command refused, "No such command"). */
  said: string | null
  /** /help: the commands, listed in the conversation (never sent to the model). */
  help: boolean
  /** An answer to Ola's question is on its way (set and cleared by answerQuestion, whatever happens). */
  answering: boolean
  /** The project cannot open yet: the machine runs as many projects as it can (OLA-299). The page's sentence, said where "Lost the connection" would be. */
  held: string | null
  /** The project's computer is off: the page shows what was kept, and the first request turns it on. */
  off: boolean
  /** It is being turned on. */
  waking: boolean
}

/** What the page does after something typed: keep the text in the composer, or show the files. */
export interface Typed {
  keep: boolean
  files?: boolean
}

const QUIET_MS = 60_000
// A deploy restarts the front desk, which ends the event stream; the page opens it again at once and
// it is back within a second or two. Only a stream gone this long is "Lost the connection" (OLA-94).
export const LOST_AFTER_MS = 5_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** OLA-489: what a request says while it waits for a place on a full machine, how often it asks, how long. */
export const TURNING_ON = 'Turning on this project’s computer. This takes a few seconds…'
export const WAITING_FOR_ROOM = 'Ola’s computer is running as many projects as it can just now, so this waits here. It goes by itself as soon as a place frees; you can leave the page open.'
const ROOM_ASK_MS = 10_000
const ROOM_WAIT_MS = 15 * 60_000

/**
 * `live: false` loads state with plain requests and never opens the event stream: a still
 * picture of the page (?still in the address), for screenshots and printing, where an open
 * stream would keep the page from ever being "loaded".
 */
export function createOla({ baseUrl = new URL('/oc', location.origin).href, live = true }: { baseUrl?: string; live?: boolean } = {}) {
  // The workspace and the CSRF token ride on every request; the front desk checks both.
  // Every read is marked as a look (api.ts LOOK): with the project's computer off they are answered
  // from what was kept and do not turn it on. A request sent (a POST) turns it on.
  const client = OpenCode.make({ baseUrl, headers: { ...deskHeaders(), ...LOOK } })
  // "Lots of permissions" stays as the person left it in this project (OLA-142: the setting follows
  // the runtime, not the conversation): the project's conversation, when it is first made, starts
  // from the last choice; once made it opens on its own (OLA-598).
  const lotsKey = `ola.permissions.${new URLSearchParams(location.search).get('w') ?? ''}`
  const rememberedAutonomy = (): Autonomy => {
    try {
      return localStorage.getItem(lotsKey) === 'ask' ? 'ask' : 'go'
    } catch {
      return 'go'
    }
  }
  const [state, setState] = createStore<OlaState>({ ...emptyConversation(), connection: 'connecting', lostSince: null, off: false, waking: false, autonomy: rememberedAutonomy(), problem: null, older: 'loading', claude: null, hosted: null, second: null, stretch: 'suggest', stretchTo: 'hosted', owner: false, engine: 'ola', suggestion: null, declined: [], said: null, help: false, answering: false, held: null })
  let disposed = false
  let streamAbort: AbortController | null = null

  // A request to this conversation that this page did not send: another browser, the Mac or the
  // phone has the same conversation open and asked (OLA-594; Bart, Dec 2: "conversation state is
  // pretty messy from client to client"). Its run starts while the last turn here has ended. Before,
  // its steps and its answer were added to that ended turn and the request itself never showed. Now
  // the conversation is read again from Ola's computer, which has the new request as its own turn,
  // and the run is followed live from there; when it ends the conversation is read once more, so
  // this page shows what the one that asked shows. What follows a turn (pressing its page, the
  // card about the bigger model) is left to the page that asked: flagged here, never done twice.
  let adopted: string | null = null
  let adopting: Promise<void> | null = null
  const isEnd = (type: string) => type === 'session.execution.succeeded' || type === 'session.execution.failed' || type === 'session.execution.interrupted'
  // OLA-598: the conversation's last turn in its own session; a turn from an older session (shown
  // above when this one is still empty) is never the one that runs, stops or blocks the composer.
  const lastHere = () => state.turns.findLast((t) => !t.session || t.session === state.sessionID)
  const flagLast = (sessionID: string) => {
    const t = lastHere()
    if (t && state.sessionID === sessionID) flagged.add(t.id)
    return t
  }
  const adopt = (sessionID: string) => {
    adopted = sessionID
    adopting = (async () => {
      await resync()
      // Read before the new request was written down: once more, a moment later.
      const t = lastHere()
      if (state.sessionID === sessionID && (!t || t.status !== 'working')) {
        await sleep(1500)
        if (!disposed && state.sessionID === sessionID) await resync()
      }
      flagLast(sessionID)
    })().finally(() => (adopting = null))
  }
  const fold = (ev: any) => {
    const sid = ev?.data?.sessionID
    if (sid && state.sessionID && sid !== state.sessionID && (ev.type === 'session.inbox.delivered' || ev.type === 'session.execution.started') && !known.has(sid) && !looked.has(sid)) void joinNewer(sid)
    if (sid && sid === state.sessionID) {
      const last = lastHere()
      const ended = !last || last.status === 'done' || last.status === 'failed' || last.status === 'stopped'
      if (ended && (ev.type === 'session.inbox.delivered' || ev.type === 'session.execution.started')) {
        if (!adopting) adopt(sid)
        return
      }
      // While the conversation is being read, what arrives is already in what is read; a run that
      // ends meanwhile is read once more after it.
      if (adopting) {
        if (isEnd(ev.type)) {
          adopted = null
          void adopting.then(() => resync()).then(() => flagLast(sid))
        }
        return
      }
    }
    setState(produce((s) => void applyEvent(s, ev)))
    if (adopted && sid === adopted && isEnd(ev.type)) {
      adopted = null
      void resync().then(() => flagLast(sid))
    }
    if (ev?.type === 'session.execution.interrupted') void noteCeiling(ev.data?.sessionID ?? null)
    watchStretch()
    // A hosted run that just ended changed this month's use.
    const t = state.turns[state.turns.length - 1]
    if (t?.engine === 'hosted' && (t.status === 'done' || t.status === 'failed' || t.status === 'stopped') && !counted.has(t.id)) {
      counted.add(t.id)
      void loadFallback()
    }
  }
  const counted = new Set<string>()
  /**
   * A run the front desk interrupted at the run ceiling ends like a Stop in opencode's events; the
   * front desk says which runs it stopped (GET /api/runs), and the turn shows why.
   */
  async function noteCeiling(sessionID: string | null) {
    if (!sessionID) return
    let stops
    try {
      stops = (await desk.runs()).stopped.filter((r) => r.session === sessionID)
    } catch {
      return
    }
    const stop = stops[stops.length - 1]
    if (!stop || state.sessionID !== sessionID) return
    setState(
      produce((s) => {
        const turn = s.turns[s.turns.length - 1]
        if (!turn || turn.status === 'sending' || turn.status === 'working' || turn.at > Date.parse(stop.at)) return
        turn.status = 'stopped'
        turn.error = { text: stop.message, detail: `stopped at the run limit (${stop.minutes} min)` }
      }),
    )
  }
  let lostTimer: ReturnType<typeof setTimeout> | null = null
  const markLost = () => {
    if (lostTimer) clearTimeout(lostTimer)
    lostTimer = null
    if (state.connection !== 'lost') setState({ connection: 'lost', lostSince: Date.now() })
  }
  /** The stream is gone: lost only if it is not back within LOST_AFTER_MS. */
  const markGone = () => {
    if (!lostTimer && state.connection !== 'lost') lostTimer = setTimeout(markLost, LOST_AFTER_MS)
  }

  async function listen() {
    let backoff = 250
    let everOpen = false
    while (!disposed) {
      // Off: there is nothing to listen to, and asking would only be refused.
      if (state.off) {
        await sleep(400)
        continue
      }
      streamAbort = new AbortController()
      try {
        if (state.connection !== 'lost') setState('connection', 'connecting')
        // A stream that goes quiet (a laptop lid, a dropped Wi-Fi) may never error: opencode sends
        // keepalive frames, so a minute of silence means the connection is gone.
        const ctl = streamAbort
        let quiet = setTimeout(() => ctl.abort(), QUIET_MS)
        const onActivity = () => {
          clearTimeout(quiet)
          quiet = setTimeout(() => ctl.abort(), QUIET_MS)
        }
        ctl.signal.addEventListener('abort', () => clearTimeout(quiet))
        for await (const ev of client.event.subscribe({ signal: ctl.signal, onActivity })) {
          if ((ev as any).type === 'server.connected') {
            const wasLost = state.connection === 'lost' || everOpen
            if (lostTimer) clearTimeout(lostTimer)
            lostTimer = null
            setState({ connection: 'open', lostSince: null })
            everOpen = true
            backoff = 250
            if (wasLost) void resync()
            continue
          }
          fold(ev)
        }
        throw new Error('the event stream ended')
      } catch {
        if (disposed) return
        if (state.off) continue
        markGone()
        // The stream is also cut when the person is taken off the project: if this project is no
        // longer theirs, the page says so now instead of retrying until a reload (first-user pass, B11).
        void desk
          .me()
          .then((m) => !disposed && !m.workspaces.some((w) => w.slug === workspace()) && window.dispatchEvent(new Event('ola:signed-out')))
          .catch(() => {})
        await sleep(backoff)
        backoff = Math.min(backoff * 2, 10_000)
      }
    }
  }

  // ------------------------------------------------------------ one conversation (OLA-598)
  //
  // Bart, Dec 2: "it should just be one conversation that i can scroll through all the way to the
  // beginning". A project's conversation is its root opencode session (no parent) used last; every
  // request goes there, and a session is made only when the project has none. Sessions from before
  // (people pressed "New conversation", another client started one) are its older part: read a page
  // at a time as the person scrolls up, newest first, the current session's older pages and then
  // each older session, and shown in one scroll in time order, each turn knowing its own session.
  const PAGE = 60
  /** The messages read so far, per session. */
  const known = new Map<string, any[]>()
  /** Each read session's Claude runs (kept in the project), as turns. */
  const runs = new Map<string, Turn[]>()
  /** What is left to read, newest first: a session and where its next older page starts (null: from its newest). */
  let queue: { id: string; cursor: string | null }[] = []
  const looked = new Set<string>()

  async function readPage(sessionID: string, cursor: string | null) {
    // The cursor carries the order (opencode refuses both: "Cursor cannot be combined with order").
    const list = (await client.message.list({ sessionID, limit: PAGE, ...(cursor ? { cursor } : { order: 'desc' as const }) })) as any
    const data: any[] = list.data ?? []
    return { data, next: data.length < PAGE ? null : ((list.cursor?.next as string | null | undefined) ?? null) }
  }
  const keep = (sessionID: string, msgs: any[]) => {
    const byId = new Map<string, any>((known.get(sessionID) ?? []).map((m) => [m.id, m]))
    for (const m of msgs) byId.set(m.id, m)
    known.set(sessionID, [...byId.values()])
  }
  async function readRuns(sessionID: string) {
    try {
      const list = (await claude.turns(sessionID)).map(turnFromClaudeRun)
      runs.set(sessionID, list)
      const live = [...list].sort((a, b) => a.at - b.at).at(-1)
      if (sessionID === state.sessionID && live?.status === 'working' && live.run && !following.has(live.run)) void followRun(live.run)
    } catch {
      /* the Claude record could not be read: its turns are left out, as before */
    }
  }
  /**
   * Every turn read so far, in time order. A session with older pages still unread leaves out its
   * Claude runs from before what is shown, so they come in with their page, never on top early.
   */
  function compose(): Turn[] {
    const all: Turn[] = []
    for (const [sid, msgs] of known) {
      const turns = turnsFromMessages(msgs, state.directory)
      for (const t of turns) {
        const turn = { ...t, session: sid }
        // A request in an older session with no end in its history: the conversation went on
        // without it, so it ended (opencode writes no end after a "No" to an approval, for one).
        if (sid !== state.sessionID && turn.status === 'working' && turn.engine !== 'claude') {
          turn.status = 'stopped'
          turn.error = { text: 'This stopped before it finished.', detail: 'no end in its history, in an older session' }
          for (const st of turn.steps) if (st.status !== 'done' && st.status !== 'failed') Object.assign(st, { status: 'failed', error: st.error ?? 'This step did not finish.' })
        }
        all.push(turn)
      }
      const floor = queue.some((q) => q.id === sid && q.cursor) && turns.length ? turns[0].at : -Infinity
      for (const t of runs.get(sid) ?? []) if (t.at >= floor) all.push({ ...t, session: sid })
    }
    return all.sort((a, b) => a.at - b.at)
  }

  /** The project's root sessions, the one used last first. */
  async function roots() {
    const out: any[] = []
    let cursor: string | undefined
    for (let i = 0; i < 20; i++) {
      const res = (await client.session.list({ limit: 100, ...(cursor ? { cursor } : { order: 'desc' as const }) })) as any
      out.push(...(res.data ?? []))
      cursor = res.cursor?.next ?? undefined
      if (!cursor || (res.data ?? []).length < 100) break
    }
    return out.filter((x) => !x.parentID).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))
  }
  const useSession = (s: any) => setState({ sessionID: s.id, directory: s.location?.directory ?? state.directory, autonomy: s.metadata?.autonomy === 'ask' ? 'ask' : s.metadata?.autonomy === 'go' ? 'go' : state.autonomy })
  /** Finds the project's conversation (once, shared by whoever asks first). */
  let choosing: Promise<void> | null = null
  function choose() {
    choosing ??= (async () => {
      const list = await roots()
      if (!state.sessionID && list[0]) useSession(list[0])
      queue = list.filter((x) => x.id !== state.sessionID).map((x) => ({ id: x.id, cursor: null }))
    })().catch((e) => {
      choosing = null
      throw e
    })
    return choosing
  }

  const UNREAD = 'The conversation could not be read just now.'
  let unread = false // the conversation was asked for and could not be read
  /** The page opened: the project's one conversation, at its newest words. */
  async function openConversation() {
    try {
      await choose()
      await resync()
    } catch (e) {
      // On a full machine the project's computer is not on, so nothing of it can be read yet: the
      // page already says why (held), and the conversation is read once the project opens (setHeld).
      unread = true
      if (!state.held) setState('problem', { text: UNREAD, detail: String((e as any)?.message ?? e) })
    }
    setState('older', queue.length ? 'more' : 'none')
  }

  /**
   * The person scrolled near the top: the next older part, until at least one more turn shows.
   * False when it could not be read (tried again when the person scrolls).
   */
  async function loadOlder(): Promise<boolean> {
    if (state.older !== 'more') return true
    // Off: only the newest part was kept. The older part is read once the computer is on.
    if (state.off) return false
    setState('older', 'loading')
    try {
      const before = state.turns.length
      for (let i = 0; i < 20 && queue.length && state.turns.length === before; i++) {
        const q = queue[0]
        const page = await readPage(q.id, q.cursor)
        if (!known.has(q.id)) await readRuns(q.id)
        keep(q.id, page.data)
        if (page.next) q.cursor = page.next
        else queue.shift()
        // Only added: what is shown already stays as it is (a request on its way, a run going on).
        const have = new Set(state.turns.map((t) => t.id))
        const add = compose().filter((t) => !have.has(t.id))
        if (add.length) setState(produce((s) => void (s.turns.unshift(...add), s.turns.sort((a, b) => a.at - b.at))))
      }
      setState('older', queue.length ? 'more' : 'none')
      return true
    } catch {
      setState('older', 'more')
      return false
    }
  }

  /**
   * A request to a root session this page has not read: another client started one. It is the
   * project's conversation now (the root used last); the one before stays above it in the scroll.
   */
  async function joinNewer(sessionID: string) {
    looked.add(sessionID)
    try {
      const s = (await client.session.get({ sessionID })) as any
      if (s.parentID || state.sessionID === sessionID) return
      queue = queue.filter((q) => q.id !== sessionID || q.cursor)
      useSession(s)
      await resync()
      flagLast(sessionID)
    } catch {
      /* not one this page can read: the stream goes on as before */
    }
  }

  /** After a reconnect (and on opening): the conversation's newest part, its pending approval and question, from opencode. */
  async function resync() {
    const sessionID = state.sessionID
    if (!sessionID) return
    try {
      const asked = Date.now()
      const first = !known.has(sessionID)
      const page = await readPage(sessionID, null)
      let msgs = page.data
      // More than a page came since the last read: read back until it meets what is already here.
      if (!first) {
        const had = new Set((known.get(sessionID) ?? []).map((m) => m.id))
        let cursor = page.next
        for (let i = 0; i < 10 && cursor && !msgs.some((m) => had.has(m.id)); i++) {
          const more = await readPage(sessionID, cursor)
          msgs = [...msgs, ...more.data]
          cursor = more.next
        }
      }
      if (state.sessionID !== sessionID) return
      keep(sessionID, msgs)
      if (first && page.next) queue.unshift({ id: sessionID, cursor: page.next })
      await readRuns(sessionID)
      if (state.sessionID !== sessionID) return
      const turns = mergeResync(state.turns, compose(), Date.now(), asked)
      const last = turns[turns.length - 1]
      // A turn still running has no idle marker yet: keep it working, the stream will finish it.
      setState('turns', reconcile(turns))
      if (state.older !== 'loading') setState('older', queue.length ? 'more' : 'none')
      if (last && last.status === 'working') {
        // Its next words continue the text just read, instead of starting the answer over and
        // pushing its start into the notes.
        const writing = [...page.data].filter((m: any) => m.type === 'assistant').sort((a: any, b: any) => (b.time?.created ?? 0) - (a.time?.created ?? 0))[0]
        setState('answerMessage', writing?.id ?? null)
      } else void noteCeiling(sessionID)
      const pending = await client.permission.list({ sessionID })
      const p = (pending as any[])[0]
      setState('approval', p ? { id: p.id, sessionID, action: p.action, ...describeApproval(p.action, p.resources ?? [], p.metadata, state.directory), stepID: p.source?.id ?? null } : null)
      await loadQuestion(sessionID)
      void settleCut(sessionID)
    } catch {
      /* the stream will retry; the lost banner stays until it does */
    }
  }

  // The project's computer is off (Bart, Dec 4: open any project and read it; "when they try to
  // chat, THEN it turns on"). The page was told by /api/project (`off`), shows what was kept, and
  // listens to nothing. wakeUp turns the computer on (a request sent, "Turn on") and reads again.
  let wakingUp: Promise<void> | null = null
  let wokeAt = 0
  function setOff(off: boolean) {
    if (state.off === off) return
    setState('off', off)
    if (off) {
      if (lostTimer) clearTimeout(lostTimer)
      lostTimer = null
      setState({ connection: 'open', lostSince: null })
      streamAbort?.abort()
    } else {
      wokeAt = Date.now()
      void openConversation()
    }
  }
  function wakeUp(): Promise<void> {
    if (!state.off) return Promise.resolve()
    setState('waking', true)
    wakingUp ??= desk
      .wake()
      .then(() => setOff(false))
      .finally(() => ((wakingUp = null), setState('waking', false)))
    return wakingUp
  }

  /** The conversation to send to: the project's one, made only when the project has none. */
  let creating: Promise<string> | null = null
  async function ensureSession(firstRequest: string): Promise<string> {
    if (state.sessionID) return state.sessionID
    await choose()
    if (state.sessionID) return state.sessionID
    creating ??= (async () => {
      const title = firstRequest.length > 60 ? `${firstRequest.slice(0, 57)}…` : firstRequest
      const session = await client.session.create({ title, metadata: { autonomy: state.autonomy } })
      known.set(session.id, [])
      setState({ sessionID: session.id, directory: session.location?.directory ?? null })
      return session.id
    })().finally(() => (creating = null))
    return creating
  }

  /** A request. `via` overrides the choice beside the composer for this one request (a slash command). */
  async function send(text: string, via: Engine = state.engine) {
    const request = text.trim()
    if (!request) return
    setState({ suggestion: null, said: null, help: false }) // a new request answers an open card by moving on
    if (state.off && via !== 'ola') void wakeUp().catch(() => {}) // the run itself turns it on; this makes the page listen
    if (state.claude?.enabled && via === 'claude') return sendClaude(request, 'asked')
    if (state.hosted?.enabled && via === 'hosted') return sendHosted(request)
    // Before a run: a few cheap checks on the request alone (steps.ts precheck). The project's
    // files are asked for only when the request seems to name one, and only if a card could follow.
    if ((['big_files', 'many_files', 'long_build', 'design'] as const).some((r) => planFor(r).kind !== 'none')) {
      let files: { path: string; size: number }[] = []
      if (/\.[A-Za-z0-9]{2,8}\b/.test(request) || STRETCH_CHECKS.allOfThem.test(request)) files = await Promise.race([desk.files().catch(() => []), sleep(3000).then(() => [])])
      const reason = precheck(request, files)
      if (reason && stretch(reason, request, null)) return
    }
    return sendOla(request)
  }

  // OLA-489: a request sent while Ola's computer runs as many projects as it can (the front desk's
  // 503 machine_busy: the project's computer could not start) is not "did not reach Ola's computer":
  // nothing reached opencode, so it waits in its turn with a plain note, asks again every 10 s (each
  // ask lets the front desk close a project left idle to make room, OLA-412), and goes by itself.
  // The opencode client hides the reply's body, so a 503 is told apart by asking /api/project.
  let roomWait: { at: number; stop: () => void } | null = null
  async function machineFull(): Promise<boolean> {
    try {
      await desk.project()
      return false
    } catch (e) {
      return e instanceof DeskError && e.status === 503 && /machine_busy/.test(e.problem.detail ?? '')
    }
  }
  async function whenRoom<T>(at: number, f: () => Promise<T>): Promise<T> {
    const end = Date.now() + ROOM_WAIT_MS
    const turn = () => state.turns.find((t) => t.at === at && t.status === 'sending')
    for (;;) {
      try {
        const r = await f()
        // It went after waiting: the turn is judged from now (conversation.ts mergeResync).
        if (turn()?.notice === WAITING_FOR_ROOM) setState(produce((s) => void Object.assign(s.turns.find((t) => t.at === at)!, { notice: null, sent: Date.now() })))
        return r
      } catch (e) {
        if (disposed || !/\b503\b/.test(String((e as any)?.message ?? e)) || !turn() || !(await machineFull())) throw e
        if (Date.now() > end) throw Object.assign(new Error(String((e as any)?.message ?? e)), { full: true })
        setState(produce((s) => void Object.assign(s.turns.find((t) => t.at === at)!, { notice: WAITING_FOR_ROOM })))
        const stopped = await new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => resolve(false), ROOM_ASK_MS)
          roomWait = { at, stop: () => (clearTimeout(timer), resolve(true)) }
        })
        roomWait = null
        if (stopped || disposed || !turn()) throw Object.assign(new Error('stopped while waiting for room'), { stopped: true })
      }
    }
  }

  async function sendOla(request: string) {
    setState('problem', null)
    let sessionID: string
    const at = Date.now()
    setState(produce((s) => void startTurn(s, request, at)))
    const fail = (detail: unknown) =>
      setState(
        produce((s) => {
          const t = s.turns.find((x) => x.at === at)
          if (!t || t.status !== 'sending') return
          t.notice = null
          t.ended = Date.now()
          if ((detail as any)?.stopped) return void (t.status = 'stopped')
          t.status = 'failed'
          t.error = (detail as any)?.full
            ? { text: 'Ola’s computer stayed full, so your request did not go. Nothing was done; send it again in a few minutes.', detail: String((detail as any)?.message ?? detail) }
            : { text: 'Your request did not reach Ola’s computer. Nothing was done; send it again when the connection is back.', detail: String((detail as any)?.message ?? detail) }
        }),
      )
    if (state.off) {
      const mine = (f: (t: Turn) => void) => setState(produce((s) => void s.turns.filter((t) => t.at === at && t.status === 'sending').forEach(f)))
      mine((t) => void (t.notice = TURNING_ON))
      // If it cannot start (a full machine), the request itself asks again and says why (whenRoom).
      await wakeUp().catch(() => {})
      mine((t) => void Object.assign(t, { notice: null, sent: Date.now() }))
    }
    try {
      sessionID = await whenRoom(at, () => ensureSession(request))
    } catch (e) {
      return fail(e)
    }
    try {
      await whenRoom(at, () => client.session.prompt({ sessionID, text: request }))
    } catch (e) {
      return fail(e)
    }
    // Taken, but nothing heard of it in 20 s (the project restarted as it arrived): ask the
    // computer what it has, so the request is either shown running or said not to have run.
    setTimeout(() => {
      const t = state.turns[state.turns.length - 1]
      if (!disposed && state.sessionID === sessionID && t?.at === at && t.status === 'sending') void resync()
    }, 20_000)
  }

  async function stop() {
    const last = lastHere()
    // A request still waiting for room never reached Ola's computer: Stop takes it back here.
    if (roomWait && last?.at === roomWait.at && last.status === 'sending') return roomWait.stop()
    if (last?.engine === 'claude' && (last.status === 'working' || last.status === 'sending')) {
      if (!last.run) return
      try {
        await claude.stop(last.run)
      } catch (e) {
        setState('problem', { text: 'Ola’s computer did not answer the Stop. Claude may still be working.', detail: String((e as any)?.message ?? e) })
      }
      return
    }
    if (!state.sessionID) return
    try {
      await client.session.interrupt({ sessionID: state.sessionID })
    } catch (e) {
      setState('problem', { text: 'Ola’s computer did not answer the Stop. It may still be working.', detail: String((e as any)?.message ?? e) })
    }
  }

  async function answer(decision: 'once' | 'always' | 'reject') {
    const a = state.approval
    if (!a) return
    if (a.engine === 'claude') {
      try {
        await claude.answer(a.run ?? '', a.id, decision)
      } catch (e) {
        setState('problem', { text: 'Your answer did not reach Ola’s computer. Try again.', detail: String((e as any)?.message ?? e) })
      }
      return
    }
    try {
      await client.permission.reply({ sessionID: a.sessionID, requestID: a.id, decision })
    } catch (e) {
      // The request is not waiting any more (its step ran, or the run ended): the card goes, said
      // plainly, never "Try again" on a card no answer can reach (OLA-250, Nov 22, the Mac app).
      if (!(await stillWaiting(a.sessionID, a.id))) {
        if (state.approval?.id === a.id) setState('approval', null)
        setState('problem', { text: NO_LONGER_NEEDED })
        return
      }
      setState('problem', { text: 'Your answer did not reach Ola’s computer. Try again.', detail: String((e as any)?.message ?? e) })
    }
  }

  /** Whether a request still waits on the server; when it cannot be asked, it counts as waiting. */
  async function stillWaiting(sessionID: string, requestID: string) {
    try {
      const pending = (await client.permission.list({ sessionID })) as any[]
      return pending.some((p) => p?.id === requestID)
    } catch {
      return true
    }
  }

  /** A question Ola is waiting on in this conversation (after a reload or a lost connection). */
  async function loadQuestion(sessionID: string) {
    try {
      const forms = (await client.session.form.list({ sessionID })) as any
      const list: any[] = Array.isArray(forms) ? forms : (forms?.data ?? [])
      if (state.sessionID !== sessionID) return
      setState('question', list.map(questionOf).find(Boolean) ?? null)
    } catch {
      /* the stream brings the next one; the lost banner reports real outages */
    }
  }

  /** The person's answer to Ola's question: one value per field (a choice's value, or their own words). */
  async function answerQuestion(answer: Record<string, string | string[]>) {
    const q = state.question
    if (!q) return false
    setState('answering', true)
    try {
      await client.session.form.reply({ sessionID: q.sessionID, formID: q.id, answer } as any)
      if (state.question?.id === q.id) setState('question', null)
      return true
    } catch (e) {
      setState('problem', { text: 'Your answer did not reach Ola’s computer. Try again.', detail: String((e as any)?.message ?? e) })
      return false
    } finally {
      setState('answering', false)
    }
  }

  async function setAutonomy(autonomy: Autonomy) {
    setState('autonomy', autonomy)
    try {
      localStorage.setItem(lotsKey, autonomy)
    } catch {
      /* a browser that keeps nothing: the choice lasts for this page */
    }
    if (!state.sessionID) return
    try {
      await client.session.update({ sessionID: state.sessionID, metadata: { autonomy } })
    } catch (e) {
      setState('problem', { text: 'The change did not reach Ola’s computer; it still works as before.', detail: String((e as any)?.message ?? e) })
    }
  }

  // ------------------------------------------------------------ Fallback to Claude

  /** Both fallbacks and the stretch setting (GET /api/fallback). */
  async function loadFallback() {
    try {
      const f = await fallback.info()
      setState({ claude: f.claude, hosted: f.hosted, second: f.second ?? null, stretch: f.stretch, stretchTo: f.stretchTo, owner: f.canChange })
      if ((state.engine === 'claude' && !f.claude.enabled) || (state.engine === 'hosted' && !f.hosted.enabled)) setState('engine', 'ola')
    } catch {
      setState({ claude: null, hosted: null, second: null })
    }
  }
  const isOn = (f: Fallback) => (f === 'claude' ? !!(state.claude?.enabled && state.claude.configured) : !!(state.hosted?.enabled && state.hosted.configured))
  const isSetUp = (f: Fallback) => (f === 'claude' ? !!state.claude?.configured : !!state.hosted?.configured)
  function setEngine(engine: 'ola' | Fallback) {
    setState('engine', engine !== 'ola' && isOn(engine) ? engine : 'ola')
  }

  // ------------------------------------------------------------ "a stretch for Ola's own model"
  //
  // What Ola does when a request looks like a stretch (before a run: precheck; during one:
  // stuckReason). Nothing, when neither fallback is set up on this machine, when the project says
  // "Never suggest", or when the person said "Not now" to this reason in this conversation. A
  // handover, when the project says "Hand it over without asking" and a fallback is on. Else the
  // card: the owner can hand it over (just this once, or always); a member can when a switch is
  // on, and otherwise reads who can turn it on.
  type Plan = { kind: 'none' } | { kind: 'handover'; target: Fallback } | { kind: 'card'; offers: Fallback[]; canAct: boolean }
  function planFor(reason: StretchReason): Plan {
    const setUp = (['hosted', 'claude'] as Fallback[]).filter(isSetUp)
    if (!setUp.length || state.stretch === 'never' || state.declined.includes(reason)) return { kind: 'none' }
    const on = setUp.filter(isOn)
    if (state.stretch === 'handover' && on.length) return { kind: 'handover', target: on.includes(state.stretchTo) ? state.stretchTo : on[0] }
    if (state.owner) return { kind: 'card', offers: setUp, canAct: true }
    if (on.length) return { kind: 'card', offers: on, canAct: true }
    return { kind: 'card', offers: setUp, canAct: false }
  }
  /** Acts on a stretch: a card or a handover. False when nothing is done (the caller goes on with Ola). */
  function stretch(reason: StretchReason, request: string, turnId: string | null): boolean {
    const plan = planFor(reason)
    if (plan.kind === 'none') return false
    if (plan.kind === 'handover') {
      const to = plan.target === 'claude' ? 'Claude' : 'the hosted open model'
      const words = handoffWords(reason, to)
      // OLA-486: after Ola's own model tried, the hosted model gets Ola's marked hand-off (the
      // sentence of why, shown as Ola's line), not the person's request a second time.
      if (plan.target === 'hosted' && turnId !== null) void runOn('hosted', handoffPrompt(words, request), { why: 'stuck', handoff: null, once: false, after: true })
      else void runOn(plan.target, request, { why: 'stuck', handoff: words, once: false, after: turnId !== null })
      return true
    }
    setState('suggestion', { id: `s${Date.now()}`, request, turnId, reason, offers: plan.offers, target: plan.offers[0], canAct: plan.canAct })
    return true
  }
  /**
   * Hands one request to a fallback: on (its switch), or just this once (the owner, the switch left off).
   * `after`: false only for a stretch seen before Ola ran (precheck): then Ola did not try, so it is
   * not a switch (OLA-157); otherwise the conversation's last turn decides (switchOf).
   */
  function runOn(target: Fallback, request: string, o: { why: 'asked' | 'stuck'; handoff: string | null; once: boolean; after?: boolean }) {
    return target === 'claude' ? sendClaude(request, o.why, o.handoff, o.once, o.after ?? true) : sendHosted(request, o.handoff, o.once, o.after ?? true, o.why)
  }
  /** The card's answers. "Always" comes here after the person confirmed the consent text (when the switch was off). */
  async function answerSuggestion(answer: 'once' | 'always' | 'not_now') {
    const s = state.suggestion
    if (!s) return
    // OLA-522: still dead after the fix. Yes: one hand-off to the hosted model with the page and the list,
    // never pressed or asked again (its turn is the hosted model's). No (or OK, nothing offered): nothing more.
    if (s.reason === 'dead') {
      setState('suggestion', null)
      const a = deadAnswer(s, answer, handoffPrompt)
      if (a.note) void desk.pokeNote({ event: a.note, offered: true, dead: s.dead?.length ?? 0 })
      if (a.handoff) void runOn('hosted', a.handoff, { why: 'stuck', handoff: null, once: !isOn('hosted'), after: true })
      return
    }
    if (answer === 'not_now' || !s.canAct) {
      setState(produce((st) => void ((st.suggestion = null), st.declined.includes(s.reason) || st.declined.push(s.reason))))
      if (s.turnId === null) void sendOla(s.request)
      return
    }
    if (answer === 'always') {
      try {
        if (!isOn(s.target)) await (s.target === 'claude' ? claude.settings({ enabled: true, consent: true }) : hosted.settings({ enabled: true, consent: true }))
        await fallback.settings({ stretch: 'handover', stretchTo: s.target })
        await loadFallback()
      } catch (e) {
        setState('problem', (e as any)?.problem ?? { text: 'The change did not reach Ola’s computer. Nothing was changed.', detail: String(e) })
        return
      }
    }
    setState('suggestion', null)
    void runOn(s.target, s.request, { why: s.turnId ? 'stuck' : 'asked', handoff: null, once: answer === 'once' && !isOn(s.target), after: s.turnId !== null })
  }
  /** The card offers both: show the other one ("or Claude"). */
  function switchSuggestion() {
    const s = state.suggestion
    if (s && s.offers.length > 1) setState('suggestion', 'target', s.offers.find((o) => o !== s.target) ?? s.target)
  }

  /** One request with the hosted open model, in this conversation (the front desk switches the model for that run). */
  async function sendHosted(request: string, handoff: string | null = null, once = false, after = true, why: 'asked' | 'stuck' = 'asked') {
    setState('problem', null)
    const sw = after ? switchOf(state.turns, 'hosted') : null
    const at = Date.now()
    setState(
      produce((s) => {
        const t = startTurn(s, request, at)
        t.engine = 'hosted'
        t.handoff = handoff
      }),
    )
    const update = (f: (t: Turn) => void) =>
      setState(
        produce((s) => {
          const t = s.turns.find((x) => x.engine === 'hosted' && x.at === at)
          if (t) f(t)
        }),
      )
    try {
      const conversation = await ensureSession(request)
      await hosted.run({ request, conversation, once, why, ...(sw?.switchedFrom === 'ola' ? { switchedFrom: 'ola' as const, ...(sw.fromMessage ? { fromMessage: sw.fromMessage } : {}) } : {}) })
    } catch (e) {
      update((t) => Object.assign(t, { status: 'failed', ended: Date.now(), error: (e as any)?.problem ?? { text: 'The hosted open model could not start just now. Nothing was done.', detail: String((e as any)?.message ?? e) } }))
    }
  }

  const following = new Set<string>()
  /** A Claude run that went on while the page was away: caught up from the front desk, then followed. */
  async function followRun(run: string) {
    following.add(run)
    let reset = true
    try {
      await claude.follow(run, (e) =>
        setState(
          produce((s) => {
            const t = s.turns.find((x) => x.run === run)
            if (!t) return
            if (reset) {
              Object.assign(t, { steps: [], notes: [], answer: '', status: 'working', error: null })
              reset = false
            }
            applyClaudeEvent(s, t, e)
          }),
        ),
      )
    } catch {
      /* gone from the front desk's memory: the record in the project is what the page shows */
    } finally {
      following.delete(run)
    }
  }

  /** Hands a request to Claude Code in the project. why: the person asked, Ola got stuck, or every request goes to Claude. */
  async function sendClaude(request: string, why: 'asked' | 'stuck' | 'always', handoff: string | null = null, once = false, after = true) {
    setState('problem', null)
    const sw = after ? switchOf(state.turns, 'claude') : null
    const context = contextOf(state.turns)
    const at = Date.now()
    setState(produce((s) => void startClaudeTurn(s, request, at, handoff)))
    const update = (f: (s: OlaState, t: Turn) => void) =>
      setState(
        produce((s) => {
          const t = s.turns.find((x) => x.engine === 'claude' && x.at === at)
          if (t) f(s, t)
        }),
      )
    let conversation: string
    try {
      conversation = await ensureSession(request)
    } catch (e) {
      return update((_, t) => Object.assign(t, { status: 'failed', ended: Date.now(), error: { text: 'Your request did not reach Ola’s computer. Nothing was done; send it again when the connection is back.', detail: String((e as any)?.message ?? e) } }))
    }
    try {
      await claude.run({ request, context, conversation, autonomy: state.autonomy, why, ...(once ? { once: true } : {}), ...(sw ?? {}) }, (e) => update((s, t) => void applyClaudeEvent(s, t, e)))
      update((s, t) => {
        if (t.status !== 'working' && t.status !== 'sending') return
        // The reply ended without its last line: the run may still be going on Ola's computer.
        if (t.run) void followRun(t.run)
        else applyClaudeEvent(s, t, { ola: 'ended', reason: 'failed', message: 'The connection to Ola’s computer was lost before Claude finished.' })
      })
    } catch (e) {
      update((_, t) => Object.assign(t, { status: 'failed', ended: Date.now(), error: (e as any)?.problem ?? { text: 'Claude could not start just now.', detail: String((e as any)?.message ?? e) } }))
    }
    void loadFallback() // this month's use changed
  }
  /** "Ask another model" on a finished Ola reply: the same request again, on the model picked. */
  function askInstead(turnId: string, target: AskTarget) {
    const t = state.turns.find((x) => x.id === turnId)
    if (!t) return
    if (target === 'second') {
      if (state.second?.available) void sendSecond(t.request)
    } else if (isOn(target)) void runOn(target, t.request, { why: 'asked', handoff: null, once: false })
  }

  /** One request with the second model on this machine, in this conversation (the app server switches the model for that run). */
  async function sendSecond(request: string) {
    setState('problem', null)
    const at = Date.now()
    setState(produce((s) => void (startTurn(s, request, at).engine = 'second')))
    try {
      const conversation = await ensureSession(request)
      await second.run({ request, conversation })
    } catch (e) {
      setState(
        produce((s) => {
          const t = s.turns.find((x) => x.engine === 'second' && x.at === at)
          if (t) Object.assign(t, { status: 'failed', ended: Date.now(), error: (e as any)?.problem ?? { text: `${state.second?.name ?? 'The second model'} could not start just now. Nothing was done.`, detail: String((e as any)?.message ?? e) } })
        }),
      )
    }
  }

  // During a run, only what can be seen (stuckReason): the run ended in an error, hit its step or
  // token budget, or made three failed tool calls in a row. Then Ola pauses (on the third failed
  // step it is stopped, keeping what it did so far) and the card is shown, or with "Hand it over
  // without asking" the same request goes to the fallback, marked, with one sentence of why.
  const loadedAt = Date.now()
  const flagged = new Set<string>()
  let stopping: { turn: string; why: Stuck } | null = null
  function watchStretch() {
    const t = state.turns[state.turns.length - 1]
    if (!t || flagged.has(t.id) || t.at < loadedAt || state.suggestion) return
    // OLA-542: the bigger model's page after the card's Yes is pressed too: dead, one fix turn to it; still dead after that, the card with only OK.
    if (t.status === 'done' && (isDeadHandoff(t) || isHostedPokeFix(t))) {
      flagged.add(t.id)
      const stillLast = () => state.turns[state.turns.length - 1]?.id === t.id && !busy() && !state.suggestion
      void pokeHosted(t, {
        poke: () => desk.poke(sinceRequest(t), true),
        send: (text) => runOn('hosted', text, { why: 'stuck', handoff: null, once: !isOn('hosted'), after: true }),
        stillDead: (page, dead) => stillDead(t, page, dead, false),
        stillLast,
      })
      return
    }
    if (t.engine === 'claude' || t.engine === 'hosted' || t.engine === 'second') return
    const running = t.status === 'working' || t.status === 'sending'
    const why = stuckReason(t)
    if (running) {
      if (why === 'tools' && !stopping && planFor('tools').kind !== 'none') {
        stopping = { turn: t.id, why }
        void stop()
      }
      return
    }
    const reason = stopping?.turn === t.id ? stopping.why : t.status === 'stopped' ? null : why
    stopping = null
    if (!reason) {
      // OLA-515: a page handed over is pressed all over, and only what is dead goes back, once (lib/poke.ts).
      const stillLast = () => state.turns[state.turns.length - 1]?.id === t.id && !busy() && !state.suggestion
      if (t.status === 'done' && !t.nudge) {
        flagged.add(t.id)
        void pokeAfter(t, { poke: (since) => desk.poke(since), send: (text) => sendOla(text), stillLast })
      } else if (t.status === 'done' && isPokeFix(t)) {
        // OLA-522: after the fix, pressed once more; still dead: say what, and ask about the bigger model (OLA-466: a page that still throws as it opens gets one more fix first).
        flagged.add(t.id)
        void pokeAgain(t, { poke: () => desk.poke(sinceRequest(t), true), stillDead: (page, dead) => stillDead(t, page, dead), stillLast, send: (text) => sendOla(text) })
      }
      return
    }
    flagged.add(t.id)
    stretch(reason, t.request, t.id)
  }
  /** OLA-522: the card after the second pressing, for the fix turn `t`: what still does not work, and the one question when it can be acted on. */
  /** The person's request a fix turn `t` belongs to: the turn before the fix turns (one, or two when the page threw as it opened; OLA-542: and the bigger model's two). */
  function requestOf(t: Turn): Turn | undefined {
    let i = state.turns.findIndex((x) => x.id === t.id) - 1
    while (i > 0 && (isPokeFix(state.turns[i]) || isDeadHandoff(state.turns[i]) || isHostedPokeFix(state.turns[i]))) i--
    return i >= 0 ? state.turns[i] : undefined
  }
  /**
   * Where a pressing after a fix looks for the page: changed since the person's request, not since the
   * fix turn (OLA-466, checker Nov 28 on be6242d6, chk466o: the bigger model's fix turn changed no file,
   * so the last pressing found no page and said nothing while B1 still showed its formula).
   */
  const sinceRequest = (t: Turn) => Math.min(t.at, requestOf(t)?.at || t.at)
  function stillDead(t: Turn, page: string, dead: Dead[], offer = true) {
    const request = requestOf(t)?.request ?? ''
    const q = deadQuestion(page, dead, { hostedSetUp: offer && isSetUp('hosted'), canSend: state.owner || isOn('hosted') })
    setState('suggestion', { id: `s${Date.now()}`, request, turnId: t.id, reason: 'dead', offers: ['hosted'], target: 'hosted', canAct: q.offered, page: q.page, dead: q.dead, ...(offer ? {} : { bigger: true }) })
    void desk.pokeNote({ event: 'asked', offered: q.offered, dead: dead.length })
  }

  // ------------------------------------------------------------ what the person typed: a request or a slash command
  //
  // The README's "Slash commands and reactions (all surfaces)". The command word never reaches a
  // model: only the request after it is sent. /claude and /hosted are the owner's yes for that one
  // request: with the switch off it goes through the one-time grant ("Just this once", audited
  // claude_once / hosted_once) and the switch stays off. A member with the switch off sends
  // nothing and reads who can turn it on; a fallback not set up on this machine says so.
  const busy = () => {
    const t = lastHere()
    return !!t && (t.status === 'working' || t.status === 'sending')
  }
  const BUSY = 'Ola is still working on your last request. Wait for it to finish, or type /stop.'

  /** The composer's button for this text, from the conversation's state (lib/composer.ts). */
  const composer = (draft: string): ComposerState => composerState({ draft, working: busy(), question: state.question, answering: state.answering, connection: state.connection, held: state.held })
  /**
   * What the composer and the Ask Ola bar send: the answer to Ola's question when it waits for
   * words, else a request or a command (typed). Text that cannot go now is said, never dropped
   * in silence. `done` hears whether to keep the text (an answer that did not get through stays).
   */
  function submit(text: string, done: (t: Typed) => void = () => {}) {
    const c = composer(text)
    if (!c.submits) {
      if (c.blocked) setState('said', c.blocked)
      return
    }
    if (c.button === 'answer') {
      void answerQuestion(answerFromWords(state.question!, text)).then((ok) => done({ keep: !ok }))
      return
    }
    done(typed(text))
  }
  function typed(text: string): Typed {
    const value = text.trim()
    const p = parseCommand(value)
    const say = (sentence: string): Typed => (setState('said', sentence), { keep: true })
    setState('said', null)
    if (p.kind === 'none') {
      if (!value || busy() || (state.connection === 'lost' && !state.held)) return { keep: true }
      void send(value)
      return { keep: false }
    }
    if (p.kind === 'unknown') return say('No such command. Type / to see the commands.')
    if (p.kind === 'skill') {
      if (!p.rest) return { keep: true }
      if (busy()) return say(BUSY)
      if (state.connection === 'lost' && !state.held) return { keep: true }
      void send(skillRequest(p.skill, p.rest))
      return { keep: false }
    }
    const { name, rest } = p
    if (name === 'help') return setState('help', true), { keep: false }
    if (name === 'files') return { keep: false, files: true }
    if (name === 'stop') {
      if (!busy()) return say('Nothing is running, so there is nothing to stop.')
      void stop()
      return { keep: false }
    }
    if (busy()) return say(BUSY)
    if (state.connection === 'lost' && !state.held) return say('The connection to Ola’s computer is lost. Send this again when it is back.')
    const last = [...state.turns].reverse().find((t) => t.request.trim())
    if (name === 'ola') {
      if (!rest) return say('Type your request after /ola.')
      void send(rest, 'ola')
      return { keep: false }
    }
    // /claude or /hosted. With no text: the previous request again, as "Ask Claude instead".
    const f: Fallback = name
    const request = rest || last?.request || ''
    if (!request) return say(`Type your request after /${name}.`)
    const info = f === 'claude' ? state.claude : state.hosted
    if (!info) return say('Ola’s computer has not said yet whether this is available here. Try again in a moment.')
    if (!info.configured)
      // The server's own sentence for why (claude.mjs / hosted.mjs NOT_SET_UP): the reason for this project, not a guess (OLA-232).
      return say(info.unavailable ?? (f === 'claude' ? 'Claude is not set up for this project, so this request cannot go to Claude.' : 'The hosted open model is not set up for this project, so this request cannot go to it.'))
    const on = isOn(f)
    if (!on && !state.owner) return say(f === 'claude' ? 'Claude is off for this project. The project’s owner can turn it on in Settings.' : 'The hosted open model is off for this project. The project’s owner can turn it on in Settings.')
    setState({ suggestion: null, help: false })
    void runOn(f, request, { why: 'asked', handoff: null, once: !on })
    return { keep: false }
  }

  /** The conversations running on Ola's computer right now (opencode's GET /api/session/active), or null when it did not answer. */
  async function runningNow(): Promise<Set<string> | null> {
    try {
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/session/active`, { headers: { ...deskHeaders(), ...LOOK }, credentials: 'same-origin' })
      if (!res.ok) return null
      const data = ((await res.json()) as any)?.data
      return new Set(data && typeof data === 'object' && !Array.isArray(data) ? Object.keys(data).filter((id) => data[id]?.type === 'running') : [])
    } catch {
      return null
    }
  }
  /**
   * A conversation read from its history whose last request has no end there (a run cut short by a
   * restart or an update of the server) but is not running on Ola's computer: it ended. Said so, so
   * the composer is not left on Stop for a run that will never finish (OLA-311).
   */
  async function settleCut(sessionID: string) {
    const last = lastHere()
    // Only 'working' (read from the history): a request still 'sending' may not be running yet.
    if (!last || last.engine === 'claude' || last.status !== 'working') return
    const notRunning = async () => {
      const running = await runningNow()
      return !!running && !running.has(sessionID) && state.sessionID === sessionID && lastHere()?.id === last.id && lastHere()?.status === 'working'
    }
    // Asked twice, a few seconds apart: a run that ended just as the history was read finishes
    // through the event stream in that time and is never called cut.
    if (!(await notRunning())) return
    await sleep(3000)
    if (disposed || !(await notRunning())) return
    setState(
      produce((s) => {
        const t = s.turns.find((x) => x.id === last.id)
        if (!t || t.status !== 'working') return
        t.status = 'stopped'
        t.ended = Date.now()
        t.error = { text: 'This stopped before it finished, when Ola’s computer restarted. Ask again to carry on.', detail: 'not running on Ola’s computer' }
        for (const st of t.steps) if (st.status !== 'done' && st.status !== 'failed') Object.assign(st, { status: 'failed', error: st.error ?? 'This step did not finish.', ended: Date.now() })
      }),
    )
  }


  const onOffline = () => {
    markLost()
    streamAbort?.abort()
  }
  const onOnline = () => streamAbort?.abort()
  // A phone puts a page away (another app, the screen off) and its event stream may die without an
  // error: back in view after more than a few seconds, the stream is opened again and the
  // conversation read again (a run that ended, a question answered elsewhere), instead of waiting
  // out the minute of silence.
  let hiddenAt = 0
  const onVisible = () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now()
    else if (hiddenAt && Date.now() - hiddenAt > 5_000) {
      hiddenAt = 0
      streamAbort?.abort()
    }
  }
  window.addEventListener('offline', onOffline)
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisible)
  void loadFallback()
  if (live) void listen()
  else setState('connection', 'open')

  return {
    state,
    send,
    typed,
    clearSaid: () => state.said && setState('said', null),
    /** OLA-299: the page says the machine is full (a sentence) or no longer (null). */
    setHeld: (sentence: string | null) => {
      if (state.held === sentence) return
      const was = state.held
      setState('held', sentence)
      // Dec 3, the live site: "The conversation could not be read just now." stood beside the full
      // machine's sentence, and stayed after the project opened. While the machine is full that is
      // not a problem to show; when the project opens, the conversation is read again.
      if (state.problem?.text === UNREAD) setState('problem', null)
      if (was && !sentence && unread) {
        unread = false
        void openConversation()
      }
    },
    setOff,
    wakeUp,
    /** When the page last heard the computer come on (a status read just before may still say off). */
    wokeAt: () => wokeAt,
    composer,
    submit,
    sendClaude,
    askInstead,
    answerSuggestion,
    switchSuggestion,
    setEngine,
    loadClaude: loadFallback,
    loadFallback,
    stop,
    answer,
    answerQuestion,
    setAutonomy,
    openConversation,
    loadOlder,
    dispose() {
      disposed = true
      if (lostTimer) clearTimeout(lostTimer)
      streamAbort?.abort()
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
    },
  }
}

export type Ola = ReturnType<typeof createOla>
