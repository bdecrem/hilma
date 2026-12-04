// The projects, and you (Dec 4). One column that is pinned on a laptop and slides in everywhere
// else; it took over everything the "Your projects" page did, so that page is gone: which projects
// have their computer on (an orange dot that breathes), "…" on a row for Turn off, Rename and
// Delete, and "+" for a new project (admins). The same column sits beside every signed-in page.
// Also here: the "On" pill a project page shows by its name, which turns that project off.
import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js'
import { desk, DeskError, projectsApi } from '../lib/api.ts'
import type { Me, Problem } from '../lib/types.ts'
import { Icon, Wordmark } from './Icon.tsx'

export type OnEntry = { slug: string; working: boolean }
export type OnState = { on: OnEntry[]; capacity: number } | null | undefined
export type RailProps = {
  me: Me
  /** Which of the person's projects have their computer on (asked every few seconds by Gate). */
  on: () => OnState
  onSignOut: () => void
  /** A project was renamed or deleted here. */
  onChanged: (what: 'renamed' | 'deleted', slug: string) => void
  /** Turns a project off; throws a DeskError when Ola's computer could not. */
  onTurnOff: (slug: string) => Promise<void>
}

const [railOpen, setRailOpen] = createSignal(false)
export { railOpen }
/** Shows the column where it is not pinned (a phone, a narrow window, a read-only project). */
export const openRail = () => setRailOpen(true)
export const closeRail = () => setRailOpen(false)

const problemOf = (e: unknown, fallback: string): Problem => (e instanceof DeskError ? e.problem : { text: fallback, detail: String(e) })

export function Rail(props: RailProps & { pinned?: boolean; current?: string | null; inProject?: boolean; route?: string }) {
  const onOf = (slug: string) => props.on()?.on.find((x) => x.slug === slug)
  const [more, setMore] = createSignal<string | null>(null)
  const [problem, setProblem] = createSignal<Problem | null>(null)
  const [newName, setNewName] = createSignal('')
  const [sure, setSure] = createSignal(false)
  const [busy, setBusy] = createSignal<'rename' | 'delete' | 'off' | null>(null)
  const [adding, setAdding] = createSignal(false)
  let nav: HTMLElement | undefined
  let opener: Element | null = null

  const openMore = (w: { slug: string; name: string }) => {
    setProblem(null)
    setSure(false)
    setNewName(w.name)
    setMore(more() === w.slug ? null : w.slug)
  }
  const rename = async (e: Event, slug: string) => {
    e.preventDefault()
    if (!newName().trim() || busy()) return
    setBusy('rename')
    setProblem(null)
    try {
      await projectsApi.rename(slug, newName().trim())
      setMore(null)
      props.onChanged('renamed', slug)
    } catch (err) {
      setProblem(problemOf(err, 'The name could not be changed. Try again in a moment.'))
    } finally {
      setBusy(null)
    }
  }
  const remove = async (slug: string) => {
    setBusy('delete')
    setProblem(null)
    try {
      await projectsApi.remove(slug)
      setMore(null)
      props.onChanged('deleted', slug)
    } catch (err) {
      setProblem(problemOf(err, 'The project could not be deleted. It is still here.'))
    } finally {
      setBusy(null)
      setSure(false)
    }
  }
  const turnOff = async (slug: string) => {
    setBusy('off')
    setProblem(null)
    try {
      await props.onTurnOff(slug)
      setMore(null)
    } catch (e) {
      setProblem(problemOf(e, 'Ola’s computer did not answer. Try again in a moment.'))
    } finally {
      setBusy(null)
    }
  }

  // Slid in: focus moves into the column, Escape closes it, and focus goes back where it was.
  createEffect(() => {
    if (railOpen()) {
      opener = document.activeElement
      queueMicrotask(() => nav?.querySelector<HTMLElement>('.rail-item[aria-current="page"], .rail-item')?.focus())
    } else if (opener instanceof HTMLElement && document.contains(opener)) {
      opener.focus()
      opener = null
    }
  })
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !railOpen() || document.querySelector('dialog[open]')) return
    e.stopImmediatePropagation()
    closeRail()
  }
  window.addEventListener('keydown', onKey, true)
  onCleanup(() => (window.removeEventListener('keydown', onKey, true), closeRail()))

  return (
    <>
      <nav ref={nav} class="rail" classList={{ pinned: props.pinned, open: railOpen() }} aria-label="Your projects">
        <div class="rail-top">
          <a class="rail-brand" href={props.inProject ? '#/' : '/'} aria-label={props.inProject ? 'Ola, back to the conversation' : 'Ola'} onClick={closeRail}>
            <Wordmark />
          </a>
          <button type="button" class="ghost-button quiet icon-button rail-close" aria-label="Close" onClick={closeRail}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <div class="rail-head">
          <p class="rail-section">Projects</p>
          <Show when={props.me.person.admin}>
            <button type="button" class="rail-add" aria-label="New project" title="New project" aria-expanded={adding()} onClick={() => setAdding(!adding())}>
              <Icon name="plus" size={16} />
            </button>
          </Show>
        </div>
        <Show when={adding()}>
          <NewProject />
        </Show>
        <ul class="rail-list">
          <For each={props.me.workspaces}>
            {(w) => (
              <li class="rail-row" classList={{ open: more() === w.slug }}>
                <div class="rail-line">
                  <a class="rail-item" href={`/?w=${encodeURIComponent(w.slug)}#/`} aria-current={w.slug === props.current ? 'page' : undefined}>
                    <span class="rail-dot" classList={{ on: !!onOf(w.slug), working: !!onOf(w.slug)?.working }} aria-hidden="true" />
                    <span class="rail-name">{w.name}</span>
                    <Show when={onOf(w.slug)}>{(o) => <span class="sr-only">{o().working ? ', on, Ola is working' : ', on'}</span>}</Show>
                  </a>
                  <button type="button" class="rail-more" aria-label={`More for ${w.name}`} title="More" aria-expanded={more() === w.slug} onClick={() => openMore(w)}>
                    <Icon name="more" size={18} />
                  </button>
                </div>
                <Show when={more() === w.slug}>
                  <div class="rail-panel">
                    <Show when={onOf(w.slug)} fallback={<p class="rail-words">This project is off. It turns on when you open it.</p>}>
                      {(o) => (
                        <>
                          <p class="rail-words">
                            <strong>{o().working ? 'On, and Ola is working.' : 'On.'}</strong> {o().working ? 'Turning it off stops that work. ' : ''}
                            Your files stay, and it turns on again when you open it.
                          </p>
                          <Show when={w.role !== 'viewer'} fallback={<p class="rail-words">You can read this project, so only its owner can turn it off.</p>}>
                            <button type="button" class="ghost-button small" disabled={!!busy()} onClick={() => void turnOff(w.slug)}>
                              {busy() === 'off' ? 'Turning off…' : 'Turn off'}
                            </button>
                          </Show>
                        </>
                      )}
                    </Show>
                    <Show when={w.role === 'owner'}>
                      <form class="rail-rename" onSubmit={(e) => void rename(e, w.slug)}>
                        <label class="sr-only" for={`rename-${w.slug}`}>
                          The project's name
                        </label>
                        <input id={`rename-${w.slug}`} type="text" maxlength={80} autocomplete="off" value={newName()} disabled={!!busy()} onInput={(e) => setNewName(e.currentTarget.value)} />
                        <button type="submit" class="ghost-button small" disabled={!!busy() || !newName().trim() || newName().trim() === w.name}>
                          {busy() === 'rename' ? 'Renaming…' : 'Rename'}
                        </button>
                      </form>
                      <Show
                        when={sure()}
                        fallback={
                          <button type="button" class="ghost-button small rail-delete" disabled={!!busy()} onClick={() => setSure(true)}>
                            Delete project…
                          </button>
                        }
                      >
                        <p class="rail-words">Delete “{w.name}”? Its files, its conversation and any pages it published are removed, for everyone in the project. This cannot be undone.</p>
                        <div class="rail-pair">
                          <button type="button" class="ghost-button small rail-delete" disabled={!!busy()} onClick={() => void remove(w.slug)}>
                            {busy() === 'delete' ? 'Deleting…' : 'Delete it for good'}
                          </button>
                          <button type="button" class="ghost-button small" disabled={!!busy()} onClick={() => setSure(false)}>
                            Keep it
                          </button>
                        </div>
                      </Show>
                    </Show>
                    <Show when={problem()}>{(p) => <p class="rail-words rail-problem" role="alert">{p().text}</p>}</Show>
                  </div>
                </Show>
              </li>
            )}
          </For>
        </ul>
        <Show when={!props.me.workspaces.length}>
          <p class="rail-words rail-none">No project yet.</p>
        </Show>
        <Show when={props.on()?.on.length}>
          <p class="rail-words rail-count">
            {props.on()!.on.length === 1 ? '1 of yours is on' : `${props.on()!.on.length} of yours are on`}. Ola runs up to {props.on()!.capacity} projects at a time, for everyone together.
          </p>
        </Show>
        <div class="rail-foot">
          <Show when={props.inProject}>
            <a class="rail-item" href="#/settings" aria-current={props.route === 'settings' ? 'page' : undefined} onClick={closeRail}>
              <Icon name="settings" size={16} /> Settings
            </a>
            <Show when={props.me.person.admin}>
              <a class="rail-item" href="#/quality" aria-current={props.route === 'quality' ? 'page' : undefined} onClick={closeRail}>
                <Icon name="check" size={16} /> Quality
              </a>
            </Show>
          </Show>
          <Show when={props.me.person.admin}>
            <a class="rail-item" href="/#/admin" aria-current={props.route === 'admin' ? 'page' : undefined}>
              <Icon name="machine" size={16} /> Admin
            </a>
          </Show>
          <a class="rail-item" href="/#/account" aria-current={props.route === 'account' ? 'page' : undefined}>
            <span class="rail-avatar" aria-hidden="true">
              {props.me.person.name.slice(0, 1).toUpperCase()}
            </span>
            <span class="rail-name">{props.me.person.name}</span>
          </a>
          <button type="button" class="rail-item" onClick={props.onSignOut}>
            <Icon name="close" size={16} /> Sign out
          </button>
        </div>
      </nav>
      <Show when={railOpen()}>
        <div class="rail-scrim" onClick={closeRail} />
      </Show>
    </>
  )
}

/** "+" by Projects (admins only; the app server answers anyone else 404): a name, then it opens. */
function NewProject() {
  const [name, setName] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [problem, setProblem] = createSignal<Problem | null>(null)
  const make = async (e: Event) => {
    e.preventDefault()
    if (!name().trim() || busy()) return
    setBusy(true)
    setProblem(null)
    try {
      const r = await desk.newProject(name().trim())
      location.assign(`/?w=${encodeURIComponent(r.slug)}#/`)
    } catch (err) {
      setProblem(problemOf(err, 'The project could not be made. Nothing was added.'))
      setBusy(false)
    }
  }
  return (
    <form class="rail-new" onSubmit={make} aria-label="New project">
      <label class="sr-only" for="new-project-name">
        The project's name
      </label>
      <input id="new-project-name" ref={(el) => queueMicrotask(() => el.focus())} type="text" maxlength={80} autocomplete="off" placeholder="The project's name" value={name()} disabled={busy()} onInput={(e) => setName(e.currentTarget.value)} />
      <button type="submit" class="primary-button small" disabled={busy() || !name().trim()}>
        {busy() ? 'Making it…' : 'Make the project'}
      </button>
      <p class="rail-words" role={busy() ? 'status' : undefined}>
        {busy() ? 'Making the project. This takes up to a minute.' : 'It starts empty, with its own files and its own sealed computer. You are its owner.'}
      </p>
      <Show when={problem()}>{(p) => <p class="rail-words rail-problem" role="alert">{p().text}</p>}</Show>
    </form>
  )
}

/**
 * By the project's name: its computer, "On" with a dot that breathes or "Off" in gray. Pressed, it says
 * what that means and turns it off or on. Off is the usual state of a project just opened: it turns on
 * by itself with the first request (Bart, Dec 4).
 */
export function PowerPill(props: { on?: OnEntry; off: boolean; waking: boolean; canTurnOff: boolean; onTurnOff: () => Promise<void>; onTurnOn: () => Promise<void> }) {
  const [open, setOpen] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [problem, setProblem] = createSignal<string | null>(null)
  let root: HTMLDivElement | undefined
  const outside = (e: MouseEvent) => open() && root && !root.contains(e.target as Node) && setOpen(false)
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !open()) return
    e.stopImmediatePropagation()
    setOpen(false)
    root?.querySelector<HTMLElement>('.power-pill')?.focus()
  }
  document.addEventListener('click', outside)
  window.addEventListener('keydown', onKey, true)
  onCleanup(() => (document.removeEventListener('click', outside), window.removeEventListener('keydown', onKey, true)))
  const act = async (f: () => Promise<void>) => {
    setBusy(true)
    setProblem(null)
    try {
      await f()
      setOpen(false)
    } catch (e) {
      setProblem(problemOf(e, 'Ola’s computer did not answer. Try again in a moment.').text)
    } finally {
      setBusy(false)
    }
  }
  const isOff = () => props.off || props.waking
  const working = () => !isOff() && !!props.on?.working
  return (
    <Show when={props.on || isOff()}>
      <div class="power" ref={root}>
        <button
          type="button"
          class="power-pill"
          classList={{ off: isOff() }}
          aria-haspopup="dialog"
          aria-expanded={open()}
          aria-label={props.waking ? 'This project’s computer is turning on' : isOff() ? 'This project’s computer is off' : working() ? 'This project is on, Ola is working' : 'This project is on'}
          onClick={() => setOpen(!open())}
        >
          <span class="on-dot" classList={{ working: working(), off: props.off && !props.waking }} aria-hidden="true" />
          <span class="power-word">{props.waking ? 'Turning on' : props.off ? 'Off' : 'On'}</span>
        </button>
        <Show when={open()}>
          <div class="power-pop" role="dialog" aria-label="This project’s computer">
            <Show
              when={!isOff()}
              fallback={
                <>
                  <p class="power-title">{props.waking ? 'This project’s computer is turning on' : 'This project’s computer is off'}</p>
                  <p class="power-words">Your files and the conversation are here to read. It turns on by itself when you send a request or open a file.</p>
                  <Show when={!props.waking}>
                    <button type="button" class="ghost-button small" disabled={busy()} onClick={() => void act(props.onTurnOn)}>
                      {busy() ? 'Turning on…' : 'Turn on now'}
                    </button>
                  </Show>
                </>
              }
            >
              <p class="power-title">This project’s computer is on</p>
              <p class="power-words">
                {working() ? 'Ola is working in it now. Turning it off stops that work. ' : ''}
                Off, it frees a place for someone else. Your files and the conversation stay, and it turns on again with your next request.
              </p>
              <Show when={props.canTurnOff} fallback={<p class="power-words">You can read this project, so only its owner can turn it off.</p>}>
                <button type="button" class="ghost-button small" disabled={busy()} onClick={() => void act(props.onTurnOff)}>
                  {busy() ? 'Turning off…' : 'Turn off'}
                </button>
              </Show>
            </Show>
            <Show when={problem()}>
              <p class="power-words rail-problem" role="alert">
                {problem()}
              </p>
            </Show>
          </div>
        </Show>
      </div>
    </Show>
  )
}
