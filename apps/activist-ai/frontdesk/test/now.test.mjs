// "Right now" (now.mjs, OLA-591): the admin's document is made of sections, a section that fails says
// so in its own place, and nothing in it is a person's words or a file's name.
// Run: node --test test/now.test.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { openDb } from '../db.mjs'
import { createWorkspace } from '../projects.mjs'
import { makeEvents, makeNow, NOW_VERSION } from '../now.mjs'

test('the document: machine, computers, people, models, events; a broken section does not break the rest', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'ola-now-'))
  const db = openDb(home)
  const id = Number(db.prepare("INSERT INTO people (handle, display_name, status, is_admin, webauthn_user_id, created_at) VALUES ('olga', 'Olga O.', 'active', 1, ?, ?)").run(Buffer.alloc(32), Date.now()).lastInsertRowid)
  await createWorkspace(db, { slug: 'notes-ab12cd', name: 'Made-up notes', team: { slug: 'olga-team', name: 'Olga O.' }, ownerId: id, actor: { actor: id }, vm: async () => 0 })
  writeFileSync(path.join(home, 'models-state.json'), JSON.stringify({ at: '2026-12-02T00:00:00.000Z', models: { inkling: { key: 'inkling', ok: true, at: '2026-12-02T00:00:00.000Z', ms: 1300 } }, skipped: ['draw'] }))
  const events = makeEvents(3)
  for (const m of ['one', 'two', 'three', 'four']) events.add(m)
  let broken = false
  const workspaces = {
    everything: () => {
      if (broken) throw new Error('no machine')
      return [
        { slug: 'notes-ab12cd', state: 'on', usedAt: Date.now() - 60_000, runs: [{ since: Date.now() - 5000, by: id }], held: false },
        { slug: 'dkit', state: 'on', usedAt: null, runs: [], held: false },
        { slug: 'other-waiting', state: 'waiting', usedAt: Date.now(), runs: [], held: false },
      ]
    },
  }
  const now = makeNow({ db, workspaces, home, capacity: 4, events, lastSeen: new Map([[id, Date.now() - 1000], [999, Date.now() - 16 * 60_000]]), release: 'abcdef012345', run: () => ({ stdout: 'System-wide memory free percentage: 85%\n' }) })
  const d = now.snapshot()
  assert.equal(d.v, NOW_VERSION)
  assert.deepEqual(now.sections, ['machine', 'computers', 'people', 'models', 'events'])
  assert.deepEqual({ release: d.machine.release, capacity: d.machine.capacity, mem: d.machine.memoryFreePercent }, { release: 'abcdef012345', capacity: 4, mem: 85 })
  const c = d.computers.find((x) => x.slug === 'notes-ab12cd')
  assert.deepEqual({ name: c.name, team: c.team, owner: c.owner, state: c.state, working: c.working, by: c.runs[0].by }, { name: 'Made-up notes', team: 'Olga O.', owner: 'Olga O.', state: 'on', working: true, by: 'Olga O.' })
  assert.equal(d.computers.find((x) => x.slug === 'dkit').name, null, 'something running that is not a project has no name')
  assert.equal(d.computers.at(-1).state, 'waiting', 'a project waiting for a place is listed last')
  assert.deepEqual(d.people.map((p) => p.handle), ['olga'], 'only people seen in the last 15 minutes')
  assert.deepEqual({ n: d.models.list.length, ok: d.models.list[0].ok, not: d.models.notChecked }, { n: 1, ok: true, not: ['draw'] })
  assert.deepEqual(d.events.map((e) => e.msg), ['four', 'three', 'two'], 'the newest first, the oldest dropped')
  broken = true
  const e = now.snapshot()
  assert.match(e.computers.error, /could not be read/)
  assert.equal(e.people.length, 1, 'the other sections still arrive')
})
