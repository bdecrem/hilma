// Activity (OLA-102): what happened to this project's files, newest first, by day. The front
// desk's own log (GET /api/activity): who uploaded, downloaded, opened or deleted which file,
// requests sent to Ola, and the files Ola read, which are its computer's own report.
import { createResource, For, Show } from 'solid-js'
import { canOpen, desk, DeskError } from '../lib/api.ts'
import { byDay } from '../lib/activity.ts'
import { bytes, clock } from '../lib/format.ts'

export function ActivityView(props: { me?: string }) {
  const [rows, { refetch }] = createResource(() => desk.activity())
  const groups = () => byDay(rows() ?? [], props.me)
  const failed = () => (rows.error ? (rows.error instanceof DeskError ? rows.error.message : 'The activity could not be loaded.') : null)

  return (
    <section class="files-sheet activity-sheet" aria-labelledby="activity-title">
      <div class="files-inner">
        <h1 id="activity-title" class="files-title" tabindex="-1">
          Activity
        </h1>
        <p class="files-lede">
          Everything that happened to this project’s files, newest first: who put a file here, opened, downloaded or deleted it, each request sent to Ola, and the files Ola read. Only the people in this project see it.
        </p>
        <Show when={failed()}>
          {(m) => (
            <p class="activity-problem" role="alert">
              {m()}{' '}
              <button type="button" class="link-button" onClick={() => void refetch()}>
                Try again
              </button>
            </p>
          )}
        </Show>
        <Show when={!rows.loading || rows()} fallback={<p class="meta activity-empty">Looking at the project’s log…</p>}>
          <Show when={groups().length} fallback={<Show when={!failed()}><p class="meta activity-empty">Nothing has happened in this project yet. When someone adds a file or asks Ola something, it shows here.</p></Show>}>
            <For each={groups()}>
              {(g) => (
                <section class="activity-day" aria-label={g.day}>
                  <h2 class="file-group-title">{g.day}</h2>
                  <ol class="activity-list">
                    <For each={g.lines}>
                      {(l) => (
                        <li class="activity-row" classList={{ 'activity-reported': l.reported, 'activity-refused': l.refused }}>
                          <time class="activity-when" datetime={l.at.toISOString()}>
                            {clock(l.at)}
                          </time>
                          <span class="activity-what">
                            <strong class="activity-who">{l.who}</strong> {l.what}
                            <Show when={l.file}>
                              {(f) => (
                                <>
                                  {' '}
                                  <Show when={canOpen(f())} fallback={<span class="activity-file">{f()}</span>}>
                                    <a class="activity-file" href={desk.openUrl(f())} target="_blank" rel="noopener noreferrer">
                                      {f()}
                                      <span class="sr-only"> (opens in a new tab)</span>
                                    </a>
                                  </Show>
                                </>
                              )}
                            </Show>
                            <Show when={l.size}>{(n) => <span class="activity-size"> · {bytes(n())}</span>}</Show>
                            <Show when={l.gone}>
                              {' '}
                              <span class="activity-gone">a file that is no longer here</span>
                            </Show>
                            <Show when={l.refused && !l.reported}>
                              <span class="activity-note">: refused</span>
                            </Show>
                          </span>
                          <Show when={l.reported}>
                            <span class="activity-tag">reported by Ola’s computer</span>
                          </Show>
                        </li>
                      )}
                    </For>
                  </ol>
                </section>
              )}
            </For>
          </Show>
        </Show>
      </div>
    </section>
  )
}
