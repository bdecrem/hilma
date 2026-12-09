// The app: a project opens on its things; "Ask Ola" is a bar at the bottom that opens into a
// drawer with the conversation; "What Ola has of yours" is one click from the header.
// Routes are hash routes (#/ and #/files) so the front desk serves one page for every path.
import type { Me, Problem, ProjectPayload, RemoteModel, Role, SourceThing } from './lib/types.ts'
import { createEffect, createResource, createSignal, For, on as onChange, onCleanup, onMount, Show } from 'solid-js'
import { desk, DeskError, site, UNNAMED, workspace } from './lib/api.ts'
import { createOla } from './lib/ola.ts'
import { count, people } from './lib/format.ts'
import { Icon, Wordmark } from './components/Icon.tsx'
import { Elsewhere, EmptyProject, groupThings, Sources, ThingCard } from './components/Things.tsx'
import { Drawer, ProblemBox } from './components/Drawer.tsx'
import { FilesView } from './components/FilesView.tsx'
import { ApprovalSheet, shownApproval } from './components/ApprovalSheet.tsx'
import { PublishSheet } from './components/PublishSheet.tsx'
import { SettingsView } from './components/Settings.tsx'
import { DataView, FileTableView } from './components/DataView.tsx'
import { JobsView } from './components/JobsView.tsx'
import { ActivityView } from './components/ActivityView.tsx'
import { QualityView } from './components/Compare.tsx'
import { openRail, PowerDot, Rail, type OnEntry, type RailProps } from './components/Rail.tsx'

type Route = 'home' | 'files' | 'data' | 'settings' | 'jobs' | 'table' | 'quality' | 'activity' | 'made' | 'view'
const routeOf = (hash: string): Route => (hash.startsWith('#/made') ? 'made' : hash.startsWith('#/view') ? 'view' : hash.startsWith('#/files') ? 'files' : hash.startsWith('#/data') ? 'data' : hash.startsWith('#/settings') ? 'settings' : hash.startsWith('#/jobs') ? 'jobs' : hash.startsWith('#/table') ? 'table' : hash.startsWith('#/quality') ? 'quality' : hash.startsWith('#/activity') ? 'activity' : 'home')
// #/jobs/<id> opens one job.
const jobOf = (hash: string): string | null => /^#\/jobs\/([0-9a-f]{12})$/.exec(hash)?.[1] ?? null
const ROUTE_TITLE: Record<Route, string> = { home: '', files: 'What Ola has of yours', data: 'Data', settings: 'Settings', jobs: 'Jobs', table: 'Table', quality: 'Quality', activity: 'Activity', made: 'Made by Ola', view: 'Made by Ola' }
/** The three tabs a project's things sit under (OLA-604): what Ola made, what Ola has from you, and
 * what has happened in the project. Settings, Quality and an opened thing are pages of their own. */
type Place = 'art' | 'data' | 'act'
const placeOf = (r: Route): Place | null => (r === 'home' || r === 'made' ? 'art' : r === 'files' || r === 'data' || r === 'table' ? 'data' : r === 'jobs' || r === 'activity' ? 'act' : null)
const PLACES: [Place, string, string][] = [
  ['art', 'Artifacts', '#/made'],
  ['data', 'Data', '#/data'],
  ['act', 'Activity', '#/activity'],
]
/** `#/view?path=<file>`: a thing Ola made, opened beside the conversation (or full screen on a phone). */
const viewOf = (hash: string): string | null => (hash.startsWith('#/view') ? new URLSearchParams(hash.split('?')[1] ?? '').get('path') : null)
/** `#/table?path=<file>`: Open on a CSV or Excel file (frontdesk/views.mjs sends it here). */
const tableOf = (hash: string): string | null => (hash.startsWith('#/table') ? new URLSearchParams(hash.split('?')[1] ?? '').get('path') : null)
/** `#/?ask=…` opens the drawer on the project's conversation (OLA-598: a project has one; the id is not needed). */
const askOf = (hash: string): string | null => new URLSearchParams(hash.split('?')[1] ?? '').get('ask')
/** `?still` in the address: no live stream (screenshots, printing). */
const STILL = new URLSearchParams(location.search).has('still')

/** What the page says while the machine runs as many projects as it can (OLA-299). The 30 minutes
 * is the front desk's idle stop (OLA_FD_IDLE_STOP_MIN, 30 on the test server). */
export const fullSentence = (capacity?: number) =>
  `Ola’s computer is running as many projects as it can at once${capacity ? ` (${capacity})` : ''}, so yours cannot open yet. It opens here by itself as soon as one closes; a project nobody has used for 30 minutes closes. You can leave this page open.`

/** The hosted model in words: "Inkling 2 Small at Together AI", or what is known of the two. */
export const remoteWords = (r: RemoteModel) => (r.model && r.provider ? `${r.model} at ${r.provider}` : (r.model ?? r.provider ?? 'a model outside Ola’s computer'))
/** OLA-603: what the full machine offers instead of waiting, in one sentence (Bart: "offered to run remote OR wait"). */
export const remoteOfferSentence = (r: RemoteModel) =>
  `Or open it now on ${remoteWords(r)}. Your files stay on Ola’s computer; what you ask, and what Ola reads to answer, goes to ${r.provider ?? 'that company'} until this project next closes.`

/** OLA-603: what the conversation says while the project runs on the hosted model. */
export const remoteNote = (r: RemoteModel) =>
  `This project is running on ${remoteWords(r)}, because Ola’s computer was full when it opened. Your files are on Ola’s computer. It goes back to Ola’s own model the next time it opens with a place free.`

export function App(props: { me: Me; role: Role; onSignOut: () => void; rail: RailProps; on: () => OnEntry | undefined; onKnown: () => boolean; onTurnOff: () => Promise<void>; refreshOn: () => Promise<unknown> }) {
  const canRun = () => props.role !== 'viewer'
  const [route, setRoute] = createSignal<Route>(routeOf(location.hash))
  const [jobId, setJobId] = createSignal<string | null>(jobOf(location.hash))
  const [viewing, setViewing] = createSignal<string | null>(viewOf(location.hash))
  const onHash = () => {
    setRoute(routeOf(location.hash))
    setJobId(jobOf(location.hash))
    setViewing(viewOf(location.hash))
    // On a phone another place is a page of its own: the conversation gives way to it.
    if (isNarrow() && routeOf(location.hash) !== 'home') setDrawer(false)
  }
  window.addEventListener('hashchange', onHash)
  onCleanup(() => window.removeEventListener('hashchange', onHash))

  // A workspace stopped for idleness is started when its project opens: until it answers, the
  // front desk says "waking" and the page asks again each second.
  const ola = createOla({ live: !STILL })
  onCleanup(() => ola.dispose())
  const [waking, setWaking] = createSignal(false)
  // OLA-299: a machine already running as many projects as it can (ws.mjs MACHINE_FULL, the front
  // desk's 503 machine_busy) is a wait, not an error: the page says so in plain words, keeps asking
  // every 10 s, and opens the project by itself once a place frees (the front desk starts it on the
  // next ask). The conversation's "Lost the connection" gives way to the same sentence.
  const [full, setFull] = createSignal<string | null>(null)
  // OLA-603: what the full machine offers instead of waiting, the person's choice to wait (for this
  // visit to the page), and the yes under way.
  const [offer, setOffer] = createSignal<RemoteModel | null>(null)
  const [waitChosen, setWaitChosen] = createSignal(false)
  const [goingRemote, setGoingRemote] = createSignal(false)
  const [remoteProblem, setRemoteProblem] = createSignal<string | null>(null)
  let wakeLoop: (() => void) | null = null
  // A project that could not be loaded. Kept apart from the resource: Solid throws an errored
  // resource on every read, which froze the page on "Opening your project…" (OLA-299).
  const [loadProblem, setLoadProblem] = createSignal<Problem | null>(null)
  let left = false
  onCleanup(() => (left = true))
  // A wait the page can cut short (the person said yes to the offer: ask again now).
  const sleep = (ms: number) =>
    new Promise<void>((r) => {
      const t = setTimeout(done, ms)
      function done() {
        clearTimeout(t)
        if (wakeLoop === done) wakeLoop = null
        r()
      }
      wakeLoop = done
    })
  const runRemote = async () => {
    if (goingRemote()) return
    setGoingRemote(true)
    setRemoteProblem(null)
    try {
      await desk.runRemote()
      setOffer(null)
    } catch (e) {
      setRemoteProblem(e instanceof DeskError ? e.problem.text : 'That did not work. Your project still opens here by itself as soon as one closes.')
    } finally {
      setGoingRemote(false)
      wakeLoop?.()
    }
  }
  const [project, { refetch }] = createResource<ProjectPayload | undefined>(async (_, info) => {
    for (let tries = 0; !left; tries++) {
      try {
        const p = await desk.project()
        ola.setOff(!!p.off)
        setWaking(false)
        setFull(null)
        setOffer(null)
        ola.setHeld(null)
        setLoadProblem(null)
        return p
      } catch (e) {
        const d = e instanceof DeskError && e.status === 503 ? (e.problem.detail ?? '') : ''
        if (/machine_busy/.test(d)) {
          const sentence = fullSentence(props.me.machine?.capacity)
          const r = (e as DeskError).body as { remote?: RemoteModel } | null
          setOffer(r?.remote && typeof r.remote === 'object' ? { provider: r.remote.provider ?? null, model: r.remote.model ?? null } : null)
          setWaking(false)
          setFull(sentence)
          ola.setHeld(sentence)
          tries = 0
          await sleep(10_000)
          continue
        }
        if (/waking/.test(d) && tries < 90) {
          setWaking(true)
          await sleep(1000)
          continue
        }
        setWaking(false)
        setFull(null)
        ola.setHeld(null)
        setLoadProblem(e instanceof DeskError ? e.problem : { text: 'The project could not be loaded.', detail: String(e) })
        return info.value // a refresh that failed keeps what the page already shows
      }
    }
    return info.value
  })
  // Publish (OLA-209): what of this project is on the public web, and the owner's sheet.
  const [siteStatus, { refetch: refetchSite }] = createResource(() => site.status().catch(() => undefined))
  const [publishing, setPublishing] = createSignal<string | null>(null)
  const canPublish = () => props.role === 'owner' && !!siteStatus()?.configured
  // A page carries the Published mark when it, its folder, or its publish copy (site/, OLA-244) is what is published.
  const publishedFor = (file: string | null | undefined, copies?: string[]) => {
    const s = siteStatus()?.published
    if (!s || !file) return null
    if (s.folder === '') return s.url // the whole project is what is published
    return s.page === file || (s.folder && (file.startsWith(`${s.folder}/`) || copies?.includes(s.folder))) ? s.url : null
  }

  const [drawer, setDrawer] = createSignal(false)
  const [draft, setDraft] = createSignal('')
  const narrow = window.matchMedia('(max-width: 760px)')
  const [isNarrow, setNarrow] = createSignal(narrow.matches)
  const onNarrow = () => setNarrow(narrow.matches)
  narrow.addEventListener('change', onNarrow)
  onCleanup(() => narrow.removeEventListener('change', onNarrow))
  let drawerInput: HTMLTextAreaElement | undefined
  let barInput: HTMLInputElement | undefined
  let uploadButton: HTMLButtonElement | undefined
  let heading: HTMLHeadingElement | undefined
  let settingsTitle: HTMLHeadingElement | undefined
  // On a laptop (OLA-312, Nov 30) the conversation is the project page and the project's other
  // places open in a panel beside it; on a phone they are pages of their own. A viewer, who cannot
  // ask, keeps the page of things.
  const docked = () => !isNarrow() && canRun()
  // The panel beside the conversation (Artifacts, Data, Activity) starts closed (Bart, Dec 7: "make
  // that collapsible ... the default state should probably be: collapsed"). The button at the top
  // right opens and closes it, and the choice is kept in this browser. Opening a thing or one of its
  // places (a link in an answer, a tab) opens it too.
  const [panelShown, setPanelShown] = createSignal(localStorage.getItem('ola.panel') === 'open')
  createEffect(() => localStorage.setItem('ola.panel', panelShown() ? 'open' : 'closed'))
  createEffect(() => route() !== 'home' && docked() && setPanelShown(true))
  const panelOpen = () => docked() && panelShown()
  const togglePanel = () => {
    if (panelShown()) {
      setPanelShown(false)
      if (route() !== 'home') location.hash = '#/'
      setPanelWide(false)
    } else setPanelShown(true)
  }
  const [panelWide, setPanelWide] = createSignal(false)
  const navHref = (r: Route) => (r === 'table' ? '#/data' : r === 'view' ? '#/made' : `#/${r}`)
  /** Closes the panel; focus goes back to the place in the row that opened it. */
  const closePanel = () => {
    const from = route()
    location.hash = '#/'
    setPanelShown(false)
    setPanelWide(false)
    setTimeout(() => document.querySelector<HTMLElement>(`.rail a[href="${navHref(from)}"], .side-tabs a[href="${navHref(from)}"], .project-links a[href="${navHref(from)}"]`)?.focus(), 0)
  }
  const claudeOn = () => !!ola.state.claude?.enabled
  const hostedOn = () => !!ola.state.hosted?.enabled

  const openDrawer = (focus = true) => {
    void ola.loadClaude() // the owner may have turned a fallback on or off since this page opened
    setDrawer(true)
    if (isNarrow()) window.scrollTo(0, 0)
    if (focus) queueMicrotask(() => drawerInput?.focus())
  }
  const closeDrawer = () => {
    if (docked()) return // on a laptop the conversation is the page: it does not close
    setDrawer(false)
    queueMicrotask(() => barInput?.focus())
  }
  // OLA-598: the conversation's own last turn, never one of an older session shown above it.
  const lastTurn = () => ola.state.turns.findLast((t) => !t.session || t.session === ola.state.sessionID)
  const working = () => {
    const t = lastTurn()
    return !!t && (t.status === 'working' || t.status === 'sending')
  }

  // A question from Ola opens the drawer, so the answer it waits for is in view; one the front desk
  // answers itself under Lots of permissions (a web search, a publish) only if it is still waiting.
  const asking = shownApproval(ola)
  createEffect(() => (asking() || ola.state.question) && setDrawer(true))
  // Things Ola made appear on the home when a run finishes.
  createEffect((prev: string | undefined) => {
    const status = lastTurn()?.status
    if (prev && (prev === 'working' || prev === 'sending') && status && status !== 'working' && status !== 'sending') {
      void refetch()
      void refetchSite() // Ola may have published or taken down a page in that run (OLA-371)
    }
    return status
  })
  // A new view moves focus to its heading, so a screen reader hears where it is.
  createEffect((prev: Route | undefined) => {
    const r = route()
    // Closing the panel puts focus back on its link (closePanel), not on the project's name.
    if (prev && prev !== r && !(r === 'home' && docked())) queueMicrotask(() => (r === 'home' ? heading : r === 'settings' ? settingsTitle : document.getElementById(r === 'files' ? 'files-title' : r === 'jobs' ? 'jobs-title' : r === 'quality' ? 'quality-title' : r === 'activity' ? 'activity-title' : r === 'made' || r === 'view' ? 'panel-title' : 'data-title'))?.focus())
    if (r === 'settings') void ola.loadClaude()
    return r
  })
  // The project's name: the list's copy first, which is read again when the first request names a
  // project made with "+" (the app server does the naming; a few looks after each request until it has one).
  const projectName = () => props.me.workspaces.find((w) => w.slug === workspace())?.name ?? project()?.project.name
  createEffect(
    onChange(
      () => ola.state.turns.length,
      (n, before) => {
        if (before === undefined || n <= before || projectName() !== UNNAMED) return
        const looks = [1500, 5000, 12000].map((ms) => setTimeout(() => projectName() === UNNAMED && props.rail.onNamed?.(), ms))
        onCleanup(() => looks.forEach(clearTimeout))
      },
    ),
  )
  createEffect(() => {
    const p = project()?.project
    document.title = p ? `${route() !== 'home' ? `${ROUTE_TITLE[route()]} · ` : ''}${projectName() ?? p.name} · Ola` : 'Ola'
  })

  onMount(() => {
    if (askOf(location.hash)) setDrawer(true)
    // A project is one conversation (OLA-598): it opens at its newest words, in every browser.
    void ola.openConversation()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return
      if (panelOpen() && route() !== 'home') closePanel()
      else if (drawer()) closeDrawer()
    }
    // Opening a thing Ola made (an answer's Open, a card's Open, a picture) shows it in the panel
    // beside the conversation, or full screen on a phone. A page (html) and a PDF still open in a
    // new tab: the front desk shows them only in their own sealed tab (frontdesk/views.mjs).
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href^="/api/open?"]') as HTMLAnchorElement | null
      if (!a || a.matches('.cite, [data-newtab]') || a.closest('.side-panel, .thing-view, dialog')) return
      const path = new URL(a.href, location.href).searchParams.get('path')
      if (!path || /\.(html?|pdf)$/i.test(path)) return
      e.preventDefault()
      location.hash = `#/view?path=${encodeURIComponent(path)}`
    }
    document.addEventListener('click', onClick)
    onCleanup(() => document.removeEventListener('click', onClick))
    window.addEventListener('keydown', onKey)
    onCleanup(() => window.removeEventListener('keydown', onKey))
  })

  const addFiles = () => {
    if (!docked() && window.matchMedia('(max-width: 1099px)').matches) setDrawer(false)
    location.hash = '#/files'
    setTimeout(() => uploadButton?.focus(), 50)
  }

  /** /files: the files view (the drawer gives way on a narrow screen, as for Add files). */
  const showFiles = () => {
    if (!docked() && window.matchMedia('(max-width: 1099px)').matches) setDrawer(false)
    location.hash = '#/files'
  }
  // The bar sends what the drawer sends, slash commands included (lib/commands.ts): a command is
  // never sent to the model as text.
  const sendFromBar = (e: Event) => {
    e.preventDefault()
    const text = draft().trim()
    openDrawer()
    if (!text) return
    // The same decision as the drawer's composer (lib/composer.ts): an answer to Ola's question
    // when it waits for words, else a request or a command.
    ola.submit(text, (r) => {
      if (!r.keep) setDraft('')
      if (r.files) showFiles()
    })
  }

  const p = () => project()?.project
  // What Ola made, and apart from it what it downloaded from the web (sources/).
  const madeThings = () => (project()?.things ?? []).filter((t) => t.kind !== 'source')
  const sources = () => (project()?.things ?? []).filter((t): t is SourceThing => t.kind === 'source')

  // On a phone the project opens on its conversation (the drawer, laid in the page); Artifacts,
  // Data and Activity are on the bottom bar (OLA-604).
  const [view, setView] = createSignal<'made' | 'sources'>('made')
  const tab = () => (drawer() && canRun() ? 'talk' : view())
  // The phone's bottom bar (OLA-604): Chat, then the three tabs of the side panel.
  const phoneTab = (): 'chat' | Place => (route() === 'home' ? (drawer() && canRun() ? 'chat' : 'art') : (placeOf(route()) ?? 'art'))
  const goPhone = (t: 'chat' | Place) => {
    if (t === 'chat') {
      if (location.hash !== '#/' && location.hash !== '') location.hash = '#/'
      return openDrawer(false)
    }
    setDrawer(false)
    if (t === 'art') {
      setView('made')
      location.hash = '#/'
    } else location.hash = t === 'data' ? '#/data' : '#/activity'
    window.scrollTo(0, 0)
  }
  // Where the drawer starts on a phone: under the project's name and the tabs, which stay in view.
  let head: HTMLElement | undefined
  const [drawerTop, setDrawerTop] = createSignal(0)
  const measure = () => head && setDrawerTop(Math.round(head.getBoundingClientRect().bottom + window.scrollY))
  onMount(() => {
    const ro = new ResizeObserver(measure)
    queueMicrotask(() => {
      head = document.querySelector('.project-head') as HTMLElement | undefined
      if (head) ro.observe(head)
      measure()
    })
    onCleanup(() => ro.disconnect())
  })
  createEffect(() => {
    void project()
    void isNarrow()
    queueMicrotask(measure)
  })
  // On a laptop the conversation is always there.
  createEffect(() => docked() && !drawer() && setDrawer(true))
  // It opens without a press of the Ask Ola bar, which used to read the fallbacks again (OLA-573): a page opened
  // while the project was waking could not read them at its start, and never showed the Ola / Claude choice. So
  // they are read once more as soon as the project has opened.
  let fallbacksRead = false
  createEffect(() => {
    if (fallbacksRead || !project() || !docked()) return
    fallbacksRead = true
    void ola.loadClaude()
  })
  // A phone opens the project on its conversation (the person asks; what was made is a tab away).
  let opened = false
  createEffect(() => {
    if (opened || !project() || route() !== 'home') return
    opened = true
    if (isNarrow() && canRun() && !drawer()) openDrawer(false)
  })

  const [menu, setMenu] = createSignal(false)
  let menuDialog: HTMLDialogElement | undefined
  createEffect(() => {
    if (!menuDialog) return
    // Focus goes to the sheet's title, not its Close button: no ring on a button nobody touched.
    if (menu() && !menuDialog.open) (menuDialog.showModal(), menuDialog.querySelector<HTMLElement>('.sheet-title')?.focus())
    else if (!menu() && menuDialog.open) menuDialog.close()
  })
  const go = (hash: string) => {
    setMenu(false)
    if (isNarrow()) setDrawer(false)
    location.hash = hash
  }

  // The other places of the project, on a laptop: one row of tabs, the page you are on underlined
  // (on a phone, the Menu). On the project page itself none is underlined.
  const ProjectLinks = () => {
    const here = (r: Route) => (route() === r || (r === 'data' && route() === 'table') || (r === 'made' && route() === 'view') ? 'page' : undefined)
    // The place that is open, pressed again, closes its panel.
    const toggle = (e: MouseEvent) => {
      const a = (e.target as Element).closest('a')
      if (a && docked() && a.getAttribute('aria-current') === 'page') (e.preventDefault(), closePanel())
    }
    return (
      <nav class="project-links" aria-label="This project" onClick={toggle}>
        <Show when={docked()}>
          <a href="#/made" aria-current={here('made')}>
            Made by Ola <span class="tab-count">{madeThings().length}</span>
          </a>
        </Show>
        <a href="#/files" aria-current={here('files')}>What Ola has of yours</a>
        <a href="#/data" aria-current={here('data')}>Data</a>
        <a href="#/jobs" aria-current={here('jobs')}>Jobs</a>
        <a href="#/activity" aria-current={here('activity')}>Activity</a>
        <a href="#/settings" aria-current={here('settings')}>Settings</a>
        <Show when={props.me.person.admin}>
          <a href="#/quality" aria-current={here('quality')}>Quality</a>
        </Show>
        {/* What its people already use elsewhere (OLA-103): after the project's own places, opens in a new tab. */}
        <For each={project()?.links ?? []}>
          {(l) => (
            <a class="project-away" href={l.url} target="_blank" rel="noopener noreferrer">
              {l.label} <Icon name="away" size={14} />
              <span class="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </For>
        <Show when={canRun() && (route() === 'home' || docked())}>
          <button type="button" class="ghost-button small project-add" onClick={addFiles}>
            <Icon name="plus" size={16} /> Add files
          </button>
        </Show>
      </nav>
    )
  }

  // By the project's name: its computer is on, and the way to turn it off from here (Dec 4).
  // The project's computer: off when the page opened it off or turned it off, on once anything
  // (a request here, another device) has turned it on. The list's status read (props.on) says when.
  const turnOff = async () => {
    turningOff = true
    ola.setOff(true) // first: the page stops asking, so nothing it does turns it on again
    try {
      await props.onTurnOff() // comes back once the status read says off
    } catch (e) {
      ola.setOff(false)
      throw e
    } finally {
      turningOff = false
    }
  }
  let turningOff = false
  let wasOn = false
  createEffect(() => {
    const isOn = !!props.on()
    const off = ola.state.off
    if (turningOff) return
    if (isOn && off && !ola.state.waking) ola.setOff(false)
    // It was on and the status read no longer lists it: stopped after sitting idle, or from elsewhere.
    else if (!isOn && wasOn && !off && Date.now() - ola.wokeAt() > 15_000) ola.setOff(true)
    wasOn = isOn
  })
  // On again: the things and files as they are now.
  createEffect(onChange(() => ola.state.off, (off, was) => was === true && !off && void refetch(), { defer: true }))
  // The dot's yes to "Turn on": as a first request does (wakeUp), then the list reads again so the
  // column's dot follows.
  const turnOn = async () => {
    if (ola.state.off) await ola.wakeUp()
    else await desk.wake()
    await props.refreshOn()
  }
  const Power = () => (
    <Show when={props.onKnown()}>
      <PowerDot on={!!props.on()} working={!!props.on()?.working} mayChange={canRun()} onTurnOff={turnOff} onTurnOn={turnOn} />
    </Show>
  )

  // OLA-603: under the full machine's sentence, the choice: the hosted model now, or wait. "Wait"
  // only puts the offer away; the page was waiting all along and opens the project by itself.
  const FullOffer = () => (
    <Show when={full() && offer() && canRun()}>
      <div class="full-offer">
        <Show when={!waitChosen()} fallback={<p class="full-offer-note">Waiting for a place. This page opens your project by itself.</p>}>
          <p>{remoteOfferSentence(offer()!)}</p>
          <div class="full-offer-actions">
            <button type="button" class="primary-button" disabled={goingRemote()} onClick={runRemote}>
              {goingRemote() ? 'Opening…' : `Open on ${offer()!.provider ?? 'the outside model'}`}
            </button>
            <button type="button" class="ghost-button" disabled={goingRemote()} onClick={() => setWaitChosen(true)}>
              Wait
            </button>
          </div>
        </Show>
        <Show when={remoteProblem()}>
          <p class="full-offer-note" role="alert">{remoteProblem()}</p>
        </Show>
      </div>
    </Show>
  )

  // A thing Ola made, opened by its file: its own card, as on the page of things.
  const viewThing = () => madeThings().find((t) => t.file === viewing())
  const ViewActions = () => (
    <div class="side-panel-actions">
      <a class="ghost-button quiet small" data-newtab="" href={desk.openUrl(viewing() ?? '')} target="_blank" rel="noopener noreferrer">
        <Icon name="away" size={16} /> Open in a new tab
      </a>
      <a class="ghost-button quiet small" href={desk.downloadUrl(viewing() ?? '')} download="">
        <Icon name="down" size={16} /> Download
      </a>
    </div>
  )
  // What Ola made, its sources and the project's other files: the page of things (a viewer's and
  // a phone's), or the "Made by Ola" panel on a laptop.
  const MadeContent = () => (
    <Show when={project()} fallback={<Show when={!loadProblem()}><p class="loading" classList={{ 'loading-full': !!full() }} role="status">{full() ?? (waking() ? 'Waking your project. This takes a few seconds…' : 'Opening your project…')}</p><Show when={!docked() && !drawer()}>{FullOffer()}</Show></Show>}>
      <Show when={madeThings().length || sources().length || project()!.files?.length} fallback={docked() ? <p class="made-none">Nothing yet.</p> : <EmptyProject canRun={canRun()} onAsk={openDrawer} onAddFiles={addFiles} />}>
        <div class="made" classList={{ 'tab-hidden': isNarrow() && tab() !== 'made' }}>
          {/* What Ola made, by kind: pages, charts and images, tables, documents. */}
          <For each={groupThings(madeThings())}>
            {(g) => (
              <section class="thing-group" aria-labelledby={`group-${g.key}`} data-group={g.key}>
                <h2 id={`group-${g.key}`} class="group-title">
                  {g.title} <span class="group-count">{g.things.length}</span>
                </h2>
                <div class="things" role="list" aria-label={g.title}>
                  <For each={g.things}>
                    {(t) => (
                      <div role="listitem" class="thing-slot" data-kind={t.kind}>
                        <ThingCard thing={t} onPublish={canPublish() && t.kind === 'site' && /\.html?$/i.test(t.file ?? '') ? setPublishing : undefined} published={publishedFor(t.file, t.kind === 'site' ? t.copies : undefined)} />
                      </div>
                    )}
                  </For>
                </div>
              </section>
            )}
          </For>
          <Show when={!madeThings().length}>
            <p class="made-none">Nothing yet.</p>
          </Show>
        </div>
      </Show>
      {/* What the project's people already use elsewhere: under what Ola made (on a phone, in its tab and the Menu). */}
      <Show when={project()!.links?.length}>
        <div classList={{ 'tab-hidden': isNarrow() && tab() !== 'made' }}>
          <Elsewhere links={project()!.links!} />
        </div>
      </Show>
    </Show>
  )
  // The project's other places, as a page (a phone) or in the panel (a laptop).
  const RoutePage = () => (
    <>
    {/* Data (OLA-604): everything Ola has from you, your files, the web pages it saved, and the database. */}
    <Show when={route() === 'files' || route() === 'data'}>
      <FilesView onChanged={() => void refetch()} uploadRef={(el) => (uploadButton = el)} canWrite={canRun()} deleteNotice={props.me.policy.deleteNotice} claudeOn={claudeOn()} hostedOn={hostedOn()} />
      <Show when={sources().length}>
        <Sources sources={sources()} />
      </Show>
      <DataView />
    </Show>
    {/* Activity (OLA-604): long work still going, then everything done in the project so far. */}
    <Show when={route() === 'jobs' || route() === 'activity'}>
      <JobsView jobId={jobId()} />
      <ActivityView me={props.me.person.name} />
    </Show>
    <Show when={route() === 'table' && tableOf(location.hash)} keyed>
      {(path) => <FileTableView path={path} />}
    </Show>
    <Show when={route() === 'settings'}>
      <SettingsView ola={ola} titleRef={(el) => (settingsTitle = el)} canWrite={canRun()} showDevices={!!props.me.devices && (props.me.devices.allowed || props.me.devices.count > 0)} />
    </Show>
    {/* Bart's own page (admins only; the front desk answers 404 to anyone else). */}
    <Show when={route() === 'quality' && props.me.person.admin}>
      <QualityView />
    </Show>
      <Show when={route() === 'made'}>{MadeContent()}</Show>
      <Show when={route() === 'view' && viewing()} keyed>
        {(path) => (
          <section class="thing-view" aria-label={viewThing()?.title ?? path}>
            <Show when={isNarrow()}>
              <h1 id="panel-title" class="files-title" tabindex="-1">
                {viewThing()?.title ?? path.split('/').pop()}
              </h1>
            </Show>
            <Show
              when={viewThing()}
              fallback={
                <>
                  <p class="thing-view-file">{path}</p>
                  <ViewActions />
                </>
              }
            >
              {(t) => {
                const th = t()
                return <ThingCard thing={th} onPublish={canPublish() && th.kind === 'site' && /\.html?$/i.test(th.file ?? '') ? setPublishing : undefined} published={publishedFor(th.file, th.kind === 'site' ? th.copies : undefined)} />
              }}
            </Show>
          </section>
        )}
      </Show>
    </>
  )

  return (
    <div class="app" classList={{ 'drawer-open': drawer(), 'on-home': route() === 'home', docked: docked(), 'panel-open': panelOpen(), 'panel-wide': panelOpen() && panelWide() }} style={{ '--drawer-top': `${drawerTop()}px` }}>
      <a class="skip-link" href="#main">
        Skip to the content
      </a>
      {/* The projects, and you: pinned on a laptop, slid in from "Your projects" everywhere else (Rail.tsx). */}
      <Rail {...props.rail} pinned={docked()} current={workspace()} inProject route={route()} />
      <Show when={isNarrow() && project()}>
        <nav class="phone-tabs" aria-label="This project">
          <For each={[['chat', 'Chat', 'chat'], ['art', 'Artifacts', 'chart'], ['data', 'Data', 'table'], ['act', 'Activity', 'clock']] as ['chat' | Place, string, string][]}>
            {([t, label, icon]) => (
              <Show when={t !== 'chat' || canRun()}>
                <button type="button" class="phone-tab" aria-current={phoneTab() === t ? 'page' : undefined} onClick={() => goPhone(t)}>
                  <Icon name={icon as never} size={22} />
                  <span>{label}</span>
                </button>
              </Show>
            )}
          </For>
        </nav>
      </Show>
      <header class="topbar">
        <a class="brand" href="#/" aria-label="Ola, back to the project">
          <Wordmark />
        </a>
        <nav class="crumbs" aria-label="Where you are">
          {/* On a laptop the project page says where it is here: Your projects / its name. */}
          <Show when={route() === 'home' || docked()}>
            <button type="button" class="crumb-projects" onClick={openRail}>
              Your projects
            </button>
            <span class="crumb-sep" aria-hidden="true">
              /
            </span>
            <Show when={!isNarrow()}>
              <Power />
            </Show>
            <span class="crumb-here" aria-current="page">
              {projectName() ?? 'Your project'}
            </span>
          </Show>
          <Show when={p() && route() !== 'home' && !docked()}>
            <a href="#/">{p()!.name}</a>
            <span class="crumb-sep" aria-hidden="true">
              /
            </span>
            <span class="crumb-here" aria-current="page">
              {ROUTE_TITLE[route()]}
            </span>
          </Show>
        </nav>
        <Show when={docked()}>
          <button type="button" class="ghost-button quiet icon-button panel-toggle" aria-label={panelOpen() ? 'Close the side panel' : 'Open Artifacts, Data and Activity'} aria-expanded={panelOpen()} onClick={togglePanel}>
            <Icon name="panel" size={20} />
            <Show when={!panelOpen() && madeThings().length}>
              <span class="tab-count">{madeThings().length}</span>
            </Show>
          </button>
        </Show>
        <div class="topbar-right">
          <a class="ghost-button quiet icon-button on-room-wide" href="/#/account" aria-label="Your account" title="Your account">
            <Icon name="gear" size={18} />
          </a>
          <button type="button" class="ghost-button quiet signout on-room-wide" onClick={props.onSignOut} title={`Signed in as ${props.me.person.name}`}>
            Sign out
          </button>
          <button type="button" class="ghost-button quiet menu-button" aria-haspopup="dialog" onClick={() => setMenu(true)}>
            <span class="menu-lines" aria-hidden="true" /> Menu
          </button>
        </div>
      </header>

      <main id="main" class="main" tabindex="-1">
        <Show when={loadProblem()}>
          {(lp) => (
            <div class="page-problem">
              <ProblemBox problem={lp()} role="alert" />
            </div>
          )}
        </Show>
        <Show
          when={route() === 'home' || docked()}
          fallback={
            <>
              <Show when={isNarrow()} fallback={<>
                <ProjectLinks />
                <a class="back-link" href="#/">
                  {/* "Back to one thing" read oddly in a project full of files (first-user pass). */}
                  <Icon name="back" size={16} /> Back to the project
                </a>
              </>}>
                <div class="phone-head">
                  <button type="button" class="to-projects" aria-label="Your projects" onClick={openRail}>
                    <span class="menu-lines" aria-hidden="true" />
                  </button>
                  <Power />
                  <p class="project-title">{projectName() ?? 'Your project'}</p>
                  <button type="button" class="ghost-button quiet icon-button head-menu" aria-haspopup="dialog" aria-label="Settings and more" onClick={() => setMenu(true)}>
                    <Icon name="gear" size={20} />
                  </button>
                </div>
              </Show>
              {RoutePage()}
            </>
          }
        >
          <section class="project-head" aria-labelledby="project-title">
            <button type="button" class="to-projects" onClick={openRail}>
              <span class="menu-lines" aria-hidden="true" /> <span class="to-projects-word">Your projects</span>
            </button>
            <Show when={isNarrow()}>
              <Power />
            </Show>
            <h1 id="project-title" class="project-title" ref={heading} tabindex="-1">
              {projectName() ?? 'Your project'}
            </h1>
            <Show when={p()}>
              <p class="project-sub">
                {p()!.group} · {p()!.people.length > 1 ? `with ${people(p()!.people.filter((x) => x !== 'you'))}` : 'just you'}
              </p>
            </Show>
            <Show when={isNarrow()}>
              <button type="button" class="ghost-button quiet icon-button head-menu" aria-haspopup="dialog" aria-label="Settings and more" onClick={() => setMenu(true)}>
                <Icon name="gear" size={20} />
              </button>
            </Show>
            <Show when={!docked() && !isNarrow()}>
              <ProjectLinks />
            </Show>
          </section>
          {/* On a laptop what Ola made is in the panel, so the page itself says that it is opening or waking (OLA-573). */}
          <Show when={docked() && !project() && !loadProblem()}>
            <p class="loading" role="status">
              {full() ?? (waking() ? 'Waking your project. This takes a few seconds…' : 'Opening your project…')}
            </p>
          </Show>
          <Show when={!docked()}>{MadeContent()}</Show>
        </Show>
      </main>

      <Show when={panelOpen()}>
        <aside class="side-panel" aria-labelledby={route() === 'made' || route() === 'view' ? 'panel-title' : undefined} aria-label={route() === 'made' || route() === 'view' ? undefined : ROUTE_TITLE[route()]}>
          <Show when={placeOf(route())}>
            {(here) => (
              <nav class="side-tabs" aria-label="This project">
                <For each={PLACES}>
                  {([pl, label, href]) => (
                    <a class="side-tab" href={href} aria-current={here() === pl ? 'page' : undefined}>
                      {label}
                      <Show when={pl === 'art' && madeThings().length}>
                        <span class="tab-count">{madeThings().length}</span>
                      </Show>
                    </a>
                  )}
                </For>
              </nav>
            )}
          </Show>
          <header class="side-panel-head" classList={{ 'sr-head': !!placeOf(route()) }}>
            <Show when={route() === 'made' || route() === 'view'} fallback={<p class="side-panel-title">{ROUTE_TITLE[route()]}</p>}>
              <h2 id="panel-title" class="side-panel-title" tabindex="-1">
                {route() === 'view' ? (viewThing()?.title ?? viewing()?.split('/').pop()) : ROUTE_TITLE.made}
              </h2>
            </Show>
            <Show when={route() === 'view'}>
              <button type="button" class="ghost-button quiet small panel-wider" aria-pressed={panelWide()} onClick={() => setPanelWide(!panelWide())}>
                {panelWide() ? 'Narrower' : 'Wider'}
              </button>
            </Show>
            <button type="button" class="ghost-button quiet small panel-close" onClick={closePanel} aria-label="Back to Artifacts">
              <Icon name="close" size={18} />
            </button>
          </header>
          <div class="side-panel-body">
            <Show when={route() === 'home'}>{MadeContent()}</Show>
            {RoutePage()}
          </div>
        </aside>
      </Show>

      <Show when={!canRun()}>
        <p class="viewer-note" role="note">
          You can read this project. Asking Ola and adding or deleting files are for its owner and members.
        </p>
      </Show>
      <div class="askdock" classList={{ hidden: drawer() || !canRun() || route() === 'quality' }}>
        <form class="askbar" onSubmit={sendFromBar} aria-label="Ask Ola">
          <button type="button" class="askbar-open" onClick={() => openDrawer()} aria-expanded={drawer()} aria-controls="ask-drawer" aria-label="Ask Ola">
            <span class="drawer-mark" classList={{ working: working() }} aria-hidden="true" />
            <span>Ask Ola</span>
          </button>
          <label for="askbar-input" class="sr-only">
            Your request
          </label>
          <input id="askbar-input" ref={barInput} type="text" autocomplete="off" placeholder={isNarrow() ? 'Ask for something…' : 'Ask Ola…'} value={draft()} onInput={(e) => setDraft(e.currentTarget.value)} />
          <button type="button" class="link-button on-paper askbar-files" onClick={addFiles}>
            <Icon name="plus" size={16} /> Add files
          </button>
          <button type="submit" class="send-button" aria-label="Send to Ola">
            <Icon name="up" />
          </button>
        </form>
          <Show when={working() || ola.state.connection === 'lost' || asking() || ola.state.question}>
            <p class="askbar-status" role="status">
              <Show when={ola.state.connection === 'lost'} fallback={
                <Show when={asking() || ola.state.question} fallback={<>
                  <span class="lamp-dot" aria-hidden="true" /> Ola is working on your request · {count(lastTurn()?.steps.length ?? 0, 'step')} so far ·{' '}
                </>}>
                  <span class="mark-dot" aria-hidden="true" /> {ola.state.question && !asking() ? 'Ola is asking you something' : 'Ola is waiting for your yes'} ·{' '}
                </Show>
              }>
                <span class="mark-dot" aria-hidden="true" /> {ola.state.held ? 'Ola’s computer is full. Your project opens when a place frees' : 'Lost the connection to Ola’s computer. Trying again'} ·{' '}
              </Show>
              <button type="button" class="link-button on-room" onClick={() => openDrawer()}>
                Open the drawer
              </button>
            </p>
          </Show>
      </div>

      <Drawer ola={ola} open={drawer()} onClose={closeDrawer} onAddFiles={addFiles} onFiles={showFiles} draft={draft()} setDraft={setDraft} inputRef={(el) => (drawerInput = el)} heldMore={FullOffer} note={project()?.remote ? remoteNote(project()!.remote!) : null} />
      <ApprovalSheet ola={ola} provider={props.me.policy.searchProvider} />
      <PublishSheet page={publishing()} status={siteStatus()} onClose={() => setPublishing(null)} onChanged={() => void refetchSite()} />

 <dialog ref={menuDialog} class="sheet menu-sheet" aria-labelledby="menu-title" onClose={() => setMenu(false)} onClick={(e) => e.target === menuDialog && setMenu(false)}>
        <div class="sheet-inner">
          <div class="menu-head">
            <h2 id="menu-title" class="sheet-title" tabindex="-1">
              {projectName() ?? 'Your project'}
            </h2>
            <button type="button" class="ghost-button quiet small sheet-close" onClick={() => setMenu(false)}>
              <Icon name="close" size={16} /> Close
            </button>
          </div>
          <ul class="menu-list">
            <Show when={canRun()}>
              <li>
                <button type="button" class="menu-item" onClick={() => (setMenu(false), addFiles())}>
                  <Icon name="plus" size={20} />
                  <span>
                    <span class="menu-name">Add files</span>
                    <span class="menu-what">Give Ola a spreadsheet, a PDF or a document to work with</span>
                  </span>
                </button>
              </li>
            </Show>
            <li>
              <a class="menu-item" href="#/settings" onClick={(e) => (e.preventDefault(), go('#/settings'))}>
                <Icon name="settings" size={20} />
                <span>
                  <span class="menu-name">Settings</span>
                  <span class="menu-what">How Ola works in this project</span>
                </span>
              </a>
            </li>
            <Show when={props.me.person.admin}>
              <li>
                <a class="menu-item" href="#/quality" onClick={(e) => (e.preventDefault(), go('#/quality'))}>
                  <Icon name="check" size={20} />
                  <span>
                    <span class="menu-name">Quality</span>
                    <span class="menu-what">How Ola did against Claude, for you as admin</span>
                  </span>
                </a>
              </li>
            </Show>
            <For each={project()?.links ?? []}>
              {(l) => (
                <li>
                  <a class="menu-item" href={l.url} target="_blank" rel="noopener noreferrer" onClick={() => setMenu(false)}>
                    <Icon name="away" size={20} />
                    <span>
                      <span class="menu-name">{l.label}</span>
                      <span class="menu-what">{l.note ?? 'At its own address, in a new tab'}</span>
                    </span>
                  </a>
                </li>
              )}
            </For>
          </ul>
          <ul class="menu-list menu-you">
            <li>
              <button type="button" class="menu-item" onClick={() => (setMenu(false), openRail())}>
                <Icon name="back" size={20} />
                <span>
                  <span class="menu-name">Your projects</span>
                  <span class="menu-what">{props.me.workspaces.length > 1 ? `All ${count(props.me.workspaces.length, 'project')} you can open` : 'The list of your projects'}</span>
                </span>
              </button>
            </li>
            <li>
              <a class="menu-item" href="/#/account">
                <Icon name="settings" size={20} />
                <span>
                  <span class="menu-name">Your account</span>
                  <span class="menu-what">Password, passkeys and your computers</span>
                </span>
              </a>
            </li>
            <li>
              <button type="button" class="menu-item" onClick={props.onSignOut}>
                <Icon name="close" size={20} />
                <span>
                  <span class="menu-name">Sign out</span>
                  <span class="menu-what">Signed in as {props.me.person.name}</span>
                </span>
              </button>
            </li>
          </ul>
        </div>
      </dialog>
    </div>
  )
}
