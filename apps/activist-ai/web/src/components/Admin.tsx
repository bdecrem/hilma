// The admin's panel (OLA-591, #/admin): everything happening on Ola's computer right now, read from
// one document (GET /api/admin/now, frontdesk/now.mjs) every 3 seconds while the page shows. Who, which
// project, what kind of work, since when; never what was asked or a file's name. The admin can turn off
// any project's computer here. A section this page does not know is still shown, as a plain list.
import { createResource, createSignal, For, onCleanup, Show } from 'solid-js'
import { adminApi, DeskError } from '../lib/api.ts'
import { clock, count } from '../lib/format.ts'
import type { Now, NowComputer, Problem } from '../lib/types.ts'

const KNOWN = ['v', 'at', 'machine', 'computers', 'people', 'models', 'events']
const failed = (x: unknown): x is { error: string } => !!x && typeof x === 'object' && !Array.isArray(x) && typeof (x as any).error === 'string'

/** "just now", "40 s ago", "12 min ago", "3 h ago": how long since a time. */
export function ago(at: string | null | undefined, now = Date.now()): string {
  if (!at) return ''
  const s = Math.max(0, Math.round((now - Date.parse(at)) / 1000))
  if (s < 10) return 'just now'
  if (s < 90) return `${s} s ago`
  if (s < 90 * 60) return `${Math.round(s / 60)} min ago`
  return `${Math.round(s / 3600)} h ago`
}
const seconds = (at: string) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' }).replace(' AM', ' am').replace(' PM', ' pm')

/** One line for the top of the page: the whole machine in a sentence. */
export function summary(n: Now): string {
  const parts: string[] = []
  if (!failed(n.computers)) {
    const on = n.computers.filter((c) => c.state !== 'waiting').length
    const waiting = n.computers.length - on
    parts.push(`${on} of ${failed(n.machine) ? '?' : n.machine.capacity} computers on`)
    if (waiting) parts.push(`${waiting} waiting for a place`)
    const working = n.computers.filter((c) => c.working).length
    parts.push(working ? `Ola is working in ${working}` : 'Ola is not working anywhere')
  }
  if (!failed(n.people)) parts.push(n.people.length === 1 ? 'one person here' : `${count(n.people.length, 'person', 'people')} here`)
  if (!failed(n.models)) {
    const bad = n.models.list.filter((m) => !m.ok)
    if (bad.length) parts.push(`${bad.map((m) => m.name).join(', ')} not answering`)
  }
  return parts.join(' · ')
}

function computerWords(c: NowComputer): string {
  const words: string[] = [c.state === 'on' ? 'On' : c.state === 'waiting' ? 'Waiting for a place' : c.state === 'turning on' ? 'Turning on' : 'Turning off']
  if (c.usedAt && c.state === 'on') words.push(`used ${ago(c.usedAt)}`)
  for (const r of c.runs) words.push(`Ola is working${r.by ? ` for ${r.by}` : ''}${r.since ? ` since ${clock(new Date(r.since))}` : ''}`)
  for (const j of c.jobs) words.push(`a big job ${j.state === 'paused' ? 'paused' : 'running'}${j.since ? ` since ${clock(new Date(j.since))}` : ''}`)
  if (c.working && !c.runs.length && !c.jobs.length) words.push('busy')
  return words.join(' · ')
}

export function AdminBody() {
  const [now, { refetch }] = createResource(() => adminApi.now())
  const timer = setInterval(() => document.visibilityState === 'visible' && void refetch(), 3000)
  onCleanup(() => clearInterval(timer))
  const [sure, setSure] = createSignal<string | null>(null)
  const [turning, setTurning] = createSignal<string | null>(null)
  const [problem, setProblem] = createSignal<Problem | null>(null)
  const turnOff = async (c: NowComputer) => {
    if (c.working && sure() !== c.slug) return void setSure(c.slug)
    setTurning(c.slug)
    setProblem(null)
    try {
      await adminApi.off(c.slug)
    } catch (e) {
      setProblem(e instanceof DeskError ? e.problem : { text: 'Ola’s computer did not answer. Try again in a moment.', detail: String(e) })
    } finally {
      await refetch()
      setTurning(null)
      setSure(null)
    }
  }
  const unknown = () => Object.entries(now.latest ?? {}).filter(([k]) => !KNOWN.includes(k))

  return (
    <div class="now">
      <div class="gate-head">
        <h1 class="gate-title">Ola right now</h1>
      </div>
      <Show when={now.error && !now.latest}>
        <p class="gate-lede">This page could not be read. {now.error instanceof DeskError ? now.error.problem.text : ''}</p>
      </Show>
      <Show when={now.latest}>
        {(n) => (
          <>
            <p class="now-summary">
              {summary(n())}
              <span class="now-at"> · read at {seconds(n().at)}</span>
            </p>
            <Show when={problem()}>{(p) => <p class="now-problem">{p().text}</p>}</Show>

            <section class="now-section">
              <h2>Computers</h2>
              <Show when={!failed(n().computers)} fallback={<p class="now-none">{(n().computers as any).error}</p>}>
                <Show when={n().computers.length} fallback={<p class="now-none">No project’s computer is on.</p>}>
                  <ul class="gate-projects">
                    <For each={n().computers}>
                      {(c) => (
                        <li class="gate-row now-row">
                          <div class="gate-row-line">
                            <div class="gate-project">
                              <span class="gate-project-name">
                                <Show when={c.state !== 'waiting'}>
                                  <span class="on-dot" classList={{ working: c.working }} aria-hidden="true" />
                                </Show>
                                {c.name ?? c.slug}
                                <Show when={c.name}>
                                  <span class="now-who">
                                    {' '}
                                    {c.owner ? `${c.owner}` : ''}
                                    {c.team && c.team !== c.owner ? `, ${c.team}` : ''}
                                  </span>
                                </Show>
                              </span>
                              <span class="gate-project-meta">{c.name ? computerWords(c) : 'Running on the machine, but not a project of Ola’s'}</span>
                            </div>
                            <Show when={c.name && (c.state === 'on' || c.state === 'turning on')}>
                              <button type="button" class="ghost-button now-off" disabled={turning() === c.slug} onClick={() => void turnOff(c)}>
                                {turning() === c.slug ? 'Turning off…' : sure() === c.slug ? 'Stops Ola’s work. Turn off?' : 'Turn off'}
                              </button>
                            </Show>
                          </div>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </Show>
            </section>

            <section class="now-section">
              <h2>People here</h2>
              <Show when={!failed(n().people)} fallback={<p class="now-none">{(n().people as any).error}</p>}>
                <Show when={n().people.length} fallback={<p class="now-none">Nobody in the last 15 minutes.</p>}>
                  <ul class="now-lines">
                    <For each={n().people}>
                      {(p) => (
                        <li>
                          <b>{p.name}</b>
                          {p.admin ? ', admin' : ''} <span class="now-dim">· {ago(p.seenAt)}</span>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </Show>
            </section>

            <section class="now-section">
              <h2>Models</h2>
              <Show when={!failed(n().models)} fallback={<p class="now-none">{(n().models as any).error}</p>}>
                <ul class="now-lines">
                  <For each={n().models.list}>
                    {(m) => (
                      <li>
                        <b>{m.name}</b>{' '}
                        <span classList={{ 'now-bad': !m.ok }}>{m.ok ? `answered${m.ms != null ? ` in ${(m.ms / 1000).toFixed(1)} s` : ''}` : `not answering${m.failingSince ? ` since ${clock(new Date(m.failingSince))}` : ''}`}</span>{' '}
                        <span class="now-dim">· checked {ago(m.checkedAt)}</span>
                      </li>
                    )}
                  </For>
                  <Show when={n().models.notChecked.length}>
                    <li class="now-dim">Not checked: {n().models.notChecked.join(', ')}</li>
                  </Show>
                  <Show when={!n().models.list.length && !n().models.notChecked.length}>
                    <li class="now-dim">No check on record.</li>
                  </Show>
                </ul>
              </Show>
            </section>

            <section class="now-section">
              <h2>Machine</h2>
              <Show when={!failed(n().machine)} fallback={<p class="now-none">{(n().machine as any).error}</p>}>
                <ul class="now-lines">
                  <li>
                    Runs up to <b>{n().machine.capacity}</b> projects at once
                    {n().machine.memoryFreePercent != null ? ` · memory ${n().machine.memoryFreePercent}% free` : ''}
                    {n().machine.diskFreeGb != null ? ` · disk ${n().machine.diskFreeGb} GB free` : ''}
                  </li>
                  <li class="now-dim">
                    {n().machine.release ? `Version ${n().machine.release}` : 'Version not known'}
                    {n().machine.upSince ? ` · running since ${clock(new Date(n().machine.upSince!))}` : ''}
                  </li>
                </ul>
              </Show>
            </section>

            <For each={unknown()}>
              {([k, v]) => (
                <section class="now-section">
                  <h2>{k}</h2>
                  <pre class="now-raw">{JSON.stringify(v, null, 1)}</pre>
                </section>
              )}
            </For>

            <section class="now-section">
              <h2>What happened</h2>
              <Show when={!failed(n().events)} fallback={<p class="now-none">{(n().events as any).error}</p>}>
                <Show when={n().events.length} fallback={<p class="now-none">Nothing since Ola last restarted.</p>}>
                  <ol class="now-events">
                    <For each={n().events.slice(0, 60)}>
                      {(e) => (
                        <li>
                          <time>{seconds(e.at)}</time>
                          <span>{e.msg}</span>
                        </li>
                      )}
                    </For>
                  </ol>
                </Show>
              </Show>
            </section>
          </>
        )}
      </Show>
    </div>
  )
}
