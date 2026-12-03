// "Right now" (OLA-591): one document that says what is happening on Ola's computer at this moment,
// for the admin's panel. Bart, Dec 2: "an admin panel for ola, where i can see everything currently
// happening - this requires some planning, and preparing for the future".
//
// The plan this file carries:
//   - ONE document, GET /api/admin/now, admins only. The web panel reads it every few seconds; the Mac
//     and iPhone apps, the board and a command line can read the same document later. `v` is its
//     version: a reader that meets a newer one shows the sections it knows.
//   - It is made of SECTIONS (below). A new thing to watch (a second machine, a queue, a model that
//     loads and unloads) is one more entry in `sections`; the panel draws a section it does not know as
//     a plain list. A section that fails says so in its own place and the rest still arrive.
//   - WHAT IT MAY SAY: who, which project, what kind of work, since when, how the machine is doing.
//     NEVER what a person asked, what Ola answered, or the name or content of a file. The front desk
//     does not know those, and this document must not become the place that does.
//   - Everything is read from memory or from small local files: no call into a project's sealed
//     computer, so asking often costs nothing and cannot wake or slow a project.
//   - What the admin can DO lives beside it (POST /api/admin/off): each action names one project,
//     is written to the log, and is the same code a person's own "Turn off" runs.
import { spawnSync } from 'node:child_process'
import { readFileSync, statfsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const NOW_VERSION = 1
const here = path.dirname(fileURLToPath(import.meta.url))
const iso = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null)

/** The last lines the front desk logged, newest last: `add` is called by its log function. */
export function makeEvents(max = 300) {
  const list = []
  return {
    add: (msg) => (list.push({ at: new Date().toISOString(), msg: String(msg).slice(0, 300) }), list.length > max && list.shift()),
    last: (n = 120) => list.slice(-n).reverse(),
  }
}

export function makeNow({ db, workspaces, home, capacity, events, lastSeen, startedAt = Date.now(), release = path.basename(path.resolve(here, '../../..')), run = spawnSync }) {
  const person = (id) => (id == null ? null : (db.prepare('SELECT handle, display_name AS name, is_admin AS admin FROM people WHERE id = ?').get(id) ?? null))
  const project = (slug) =>
    db
      .prepare(
        `SELECT w.id, w.name, w.status, t.name AS team,
           (SELECT p.display_name FROM memberships m JOIN people p ON p.id = m.person_id WHERE m.team_id = w.team_id AND m.role = 'owner' ORDER BY m.rowid LIMIT 1) AS owner
         FROM workspaces w JOIN teams t ON t.id = w.team_id WHERE w.slug = ?`,
      )
      .get(slug) ?? null

  // Memory, asked of macOS at most every 10 seconds.
  const mem = { at: 0, free: null }
  const memoryFree = () => {
    if (Date.now() - mem.at > 10_000) {
      mem.at = Date.now()
      try {
        const m = /free percentage:\s*(\d+)%/.exec(run('/usr/bin/memory_pressure', [], { encoding: 'utf8', timeout: 3000 }).stdout ?? '')
        mem.free = m ? Number(m[1]) : null
      } catch {
        mem.free = null
      }
    }
    return mem.free
  }

  const sections = {
    /** The machine itself. */
    machine: () => {
      let diskFreeGb = null
      try {
        const s = statfsSync(home)
        diskFreeGb = Math.round((s.bavail * s.bsize) / 1e9)
      } catch {}
      return { release: /^[0-9a-f]{12}$/.test(release) ? release : null, upSince: iso(startedAt), capacity, memoryFreePercent: memoryFree(), diskFreeGb }
    },
    /** Every project's computer that is on, turning on or off, or waiting for a place. */
    computers: () =>
      workspaces
        .everything()
        .map((c) => {
          const p = project(c.slug)
          return {
            slug: c.slug,
            name: p?.name ?? null, // null: something running on the machine that is not a project here
            team: p?.team ?? null,
            owner: p?.owner ?? null,
            state: c.state,
            usedAt: iso(c.usedAt),
            working: c.runs.length > 0 || c.held,
            runs: c.runs.map((r) => ({ since: iso(r.since), by: person(r.by)?.name ?? null })),
            jobs: p ? db.prepare("SELECT state, stage, created_at AS at FROM batch_jobs WHERE workspace_id = ? AND state IN ('trial', 'running', 'paused') ORDER BY created_at").all(p.id).map((j) => ({ state: j.state, stage: j.stage, since: iso(j.at) })) : [],
          }
        })
        .sort((a, b) => (a.state === 'waiting') - (b.state === 'waiting') || (b.usedAt ?? '').localeCompare(a.usedAt ?? '')),
    /** People who made a request in the last 15 minutes: who and when, never what. */
    people: () =>
      [...lastSeen]
        .filter(([, at]) => Date.now() - at < 15 * 60_000)
        .sort((a, b) => b[1] - a[1])
        .map(([id, at]) => ({ ...(person(id) ?? { handle: null, name: 'Someone no longer here' }), seenAt: iso(at) }))
        .map((p) => ({ handle: p.handle, name: p.name, admin: !!p.admin, seenAt: p.seenAt })),
    /** The models, from the watch's own record (ops/models.mjs): which answered, when, how fast. */
    models: () => {
      let s
      try {
        s = JSON.parse(readFileSync(path.join(home, 'models-state.json'), 'utf8'))
      } catch {
        return { checkedAt: null, list: [], notChecked: [] }
      }
      return {
        checkedAt: s.at ?? null,
        list: Object.values(s.models ?? {}).map((m) => ({ name: String(m.key ?? '').slice(0, 40), ok: m.ok === true, checkedAt: m.at ?? null, ms: Number.isFinite(m.ms) ? m.ms : null, failingSince: m.since ?? null, said: m.ok ? null : String(m.said ?? '').slice(0, 200) || null })),
        notChecked: Array.isArray(s.skipped) ? s.skipped.map((x) => String(x).slice(0, 40)) : [],
      }
    },
    /** What the front desk logged last, newest first: projects turning on and off, builds, refusals. */
    events: () => events.last(),
  }

  return {
    sections: Object.keys(sections),
    snapshot() {
      const out = { v: NOW_VERSION, at: new Date().toISOString() }
      for (const [k, read] of Object.entries(sections)) {
        try {
          out[k] = read()
        } catch (e) {
          out[k] = { error: `This part could not be read (${String(e?.message ?? e).slice(0, 120)}).` }
        }
      }
      return out
    },
  }
}
