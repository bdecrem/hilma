// The projects, and you (Dec 4). One column that is pinned on a laptop and slides in everywhere
// else; it took over everything the "Your projects" page did, so that page is gone: which projects
// have their computer on (an orange dot that breathes), "…" on a row for Turn off, Rename and
// Delete, and "+" for a new project (admins; made at once, named by its first request). The same column sits beside every signed-in page.
// Also here: the dot a project page shows left of its name, which turns its computer off or on.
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
  /** The open project may have just been named by its first request: read the names again, in place. */
  onNamed?: () => void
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
  // "+" makes a project at once, with no name asked (Bart, Dec 7): it opens on its conversation and the
  // first request names it (the app server; UNNAMED in lib/api.ts). "Rename" on its row works as always.
  const [adding, setAdding] = createSignal(false)
  const [addProblem, setAddProblem] = createSignal<Problem | null>(null)
  const makeProject = async () => {
    if (adding()) return
    setAdding(true)
    setAddProblem(null)
    try {
      const r = await desk.newProject()
      location.assign(`/?w=${encodeURIComponent(r.slug)}#/`)
    } catch (err) {
      setAddProblem(problemOf(err, 'The project could not be made. Nothing was added.'))
      setAdding(false)
    }
  }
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
            <button type="button" class="rail-add" aria-label="New project" title="New project" disabled={adding()} onClick={makeProject}>
              <Icon name="plus" size={16} />
            </button>
          </Show>
        </div>
        <Show when={adding() || addProblem()}>
          <div class="rail-new">
            <Show when={adding()}>
              <p class="rail-words" role="status">Making a new project. This takes up to a minute.</p>
            </Show>
            <Show when={addProblem()}>{(p) => <p class="rail-words rail-problem" role="alert">{p().text}</p>}</Show>
          </div>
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
                    <Show when={onOf(w.slug) && w.role !== 'viewer'}>
                      <button type="button" class="ghost-button small" disabled={!!busy()} onClick={() => void turnOff(w.slug)}>
                        {busy() === 'off' ? 'Turning off…' : 'Turn off'}
                      </button>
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

/**
 * Left of the project's name: a filled orange dot while its computer is on, a hollow one while it is
 * off (Bart, Dec 9: "just show either an ORANGE dot (virtual machine is up) or a light stroke hollow
 * dot (virtual machine is off), and the user can tap or click on that to flip that state (throw a
 * modal to avoid fat-finger mistakes)"). A reader sees the dot and it does nothing. Rename and Delete
 * stay on the project's row in the column.
 */
export function PowerDot(props: { on: boolean; working: boolean; mayChange: boolean; onTurnOff: () => Promise<void>; onTurnOn: () => Promise<void> }) {
  const [asking, setAsking] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [problem, setProblem] = createSignal<Problem | null>(null)
  // What the dialog asks is fixed when it opens, so it does not change under the person's finger.
  const [turning, setTurning] = createSignal<'on' | 'off'>('off')
  let dialog: HTMLDialogElement | undefined
  createEffect(() => {
    if (!dialog) return
    if (asking() && !dialog.open) dialog.showModal()
    else if (!asking() && dialog.open) dialog.close()
  })
  const ask = () => {
    setTurning(props.on ? 'off' : 'on')
    setProblem(null)
    setAsking(true)
  }
  const yes = async () => {
    if (busy()) return
    setBusy(true)
    setProblem(null)
    try {
      await (turning() === 'off' ? props.onTurnOff() : props.onTurnOn())
      setAsking(false)
    } catch (e) {
      setProblem(problemOf(e, turning() === 'off' ? 'Ola’s computer could not turn this project off just now. Try again in a moment.' : 'Ola’s computer could not start your project just now. Nothing was changed. Try again in a minute.'))
    } finally {
      setBusy(false)
    }
  }
  const label = () => (props.on ? 'Computer on' : 'Computer off')
  const dot = () => <span class="power-dot" classList={{ on: props.on, working: props.on && props.working }} aria-hidden="true" />
  return (
    <>
      <Show when={props.mayChange} fallback={<span class="power-button still" role="img" aria-label={label()}>{dot()}</span>}>
        <button type="button" class="power-button" aria-label={label()} aria-haspopup="dialog" onClick={ask}>
          {dot()}
        </button>
      </Show>
      <dialog ref={dialog} class="sheet confirm power-sheet" aria-labelledby="power-title" onClose={() => !busy() && setAsking(false)} onCancel={(e) => busy() && e.preventDefault()}>
        <div class="sheet-inner">
          <h2 id="power-title" class="sheet-title">
            {turning() === 'off' ? 'Turn off this project’s computer?' : 'Turn on this project’s computer?'}
          </h2>
          <Show when={problem()}>{(p) => <p class="sheet-lede" role="alert">{p().text}</p>}</Show>
          <div class="sheet-actions">
            <button type="button" class="primary-button" disabled={busy()} onClick={() => void yes()}>
              {busy() ? (turning() === 'off' ? 'Turning off…' : 'Turning on…') : turning() === 'off' ? 'Turn Off' : 'Turn On'}
            </button>
            <button type="button" class="ghost-button on-paper" disabled={busy()} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </div>
      </dialog>
    </>
  )
}
