// The big build, the front desk's side (OLA-575): the one yes in the conversation (bigbuild.mjs, buildask.mjs),
// and jobs.mjs keeping a build going and putting the note at its end into the conversation that started it.
// Stand-ins for opencode's pending list and for `ola-build api` in the VM; the real platform database.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { openDb } from '../db.mjs'
import { makeChatBuild } from '../bigbuild.mjs'
import { cleanBuild, endNote, makeJobs } from '../jobs.mjs'
import { buildAskOf, buildRules } from '../../web/server/buildask.mjs'
import { permissionsFor } from '../../web/server/proxy.mjs'

const ID = 'abcdef123456'

test('only `ola-build start <id>` on its own is asked; propose, status, stop and check never are', () => {
  assert.deepEqual(buildAskOf('shell', [`ola-build start ${ID}`]), { start: ID })
  assert.deepEqual(buildAskOf('shell', [`/opt/ola/bin/ola-build start ${ID}`]), { start: ID })
  for (const c of ['ola-build propose "a city game"', 'ola-build status', `ola-build stop ${ID}`, 'ola-build check', 'ls']) assert.equal(buildAskOf('shell', [c]), null, c)
  assert.ok(buildAskOf('shell', ['ola-build start']).bad)
  assert.ok(buildAskOf('shell', [`ola-build start ${ID} && ls`]).bad)
  assert.ok(buildAskOf('shell', [`ola-build start ${ID}`, 'ls']).bad)
  // In both modes the start is the person's yes (last rules win), its other commands go ahead.
  for (const autonomy of ['ask', 'go']) {
    const rules = permissionsFor(autonomy)
    const last = (cmd) => rules.filter((r) => r.action === 'shell' && (r.resource === '*' || r.resource === cmd || (r.resource.endsWith(' *') && cmd.startsWith(r.resource.slice(0, -1))))).pop()?.effect
    assert.equal(last(`ola-build start ${ID}`), 'ask', autonomy)
    assert.equal(last('ola-build status'), 'allow', autonomy)
  }
  assert.ok(buildRules().length >= 8)
})

function chat(command, buildYes) {
  const pending = { json: [{ id: 'per_1', action: 'shell', resources: [command] }] }
  const oc = async (m, p) => (m === 'GET' && p === '/api/session/ses_1/permission' ? pending : { status: 200 })
  const cb = makeChatBuild({ buildYes })
  return (decision) => cb.onReply({ slug: 'tenants', id: 1, role: 'owner' }, { personId: 7 }, 'ses_1', 'per_1', decision, oc)
}

test('the yes starts the build and lets the command run; no starts nothing; a bad form is refused; anything else is not ours', async () => {
  const calls = []
  const yes = async (...a) => (calls.push(a), { ok: true })
  assert.deepEqual(await chat(`ola-build start ${ID}`, yes)('once'), { decision: 'once' })
  assert.deepEqual(calls[0].slice(1), [7, 'ses_1', ID], 'the person and the conversation go with it')
  assert.deepEqual(await chat(`ola-build start ${ID}`, yes)('reject'), { decision: 'reject' })
  assert.equal(calls.length, 1, 'a no started something')
  assert.equal((await chat(`ola-build start ${ID} | tail`, yes)('once')).decision, 'reject')
  assert.equal(await chat('ola-publish site --files a.html', yes)('once'), null)
  assert.equal(calls.length, 1)
})

function desk() {
  const db = openDb(path.join(mkdtempSync(path.join(tmpdir(), 'ola-bb-')), 'fd'))
  db.prepare("INSERT INTO teams (slug, name, created_at) VALUES ('tea', 'T', 0)").run()
  const wsId = Number(db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES ('p-one', 'One', 1, 'active', 0)").run().lastInsertRowid)
  db.prepare("INSERT INTO people (handle, display_name, status, webauthn_user_id, created_at) VALUES ('ann', 'Ann', 'active', randomblob(16), 0)").run()
  const vm = { state: 'proposed', heartbeatAge: null, sets: [], plan: { state: 'ready', name: 'Tiny Town', summary: 'A town.', features: 3, minutes: 25, rounds: [{ n: 1, name: 'The core', features: ['roads', 'houses', 'a clock'] }] } }
  const summary = () => ({ id: ID, state: vm.state, title: 'a city game', folder: 'city-game', minutes: 25, kept: 2, planned: 3, tries: 4, rejected: 1, secondsLeft: 600, heartbeatAge: vm.heartbeatAge, note: 'Building job 3.', outcome: vm.state === 'done' ? 'Finished: 2 of 3 planned jobs built and checked; the app is in city-game/.' : 'Running.', features: 3, built: 2, plan: vm.plan })
  const runners = []
  const notes = []
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'ola-bb-g-')), 'gateway-batch')
  const jobs = makeJobs({
    db,
    jc: { file, tickMs: 600_000, staleMs: 45_000, maxTokens: 100_000_000 },
    cc: {},
    workspaces: { ensureRunning: async () => {}, holdBusy: () => () => {} },
    hostedInfo: async () => null,
    claudeInfo: async () => null,
    log: () => {},
    tool: { api: async () => ({ jobs: [] }), runner: () => null },
    buildTool: {
      api: async (slug, args) => {
        if (args[0] === 'list') return { builds: [summary()] }
        if (args[0] === 'set') {
          vm.sets.push(args.slice(3))
          if (args[4] === 'running') vm.state = 'running'
        }
        return summary()
      },
      runner: (slug, job, key) => {
        runners.push({ slug, job, key })
        return { stderr: null, on() {}, kill() {}, exitCode: null }
      },
    },
    noteTo: async (slug, session, text) => (notes.push({ slug, session, text }), true),
  })
  return { db, wsId, vm, runners, notes, jobs, grants: () => JSON.parse(readFileSync(file, 'utf8')) }
}

test('a yes from a member starts it: the row, the grant bound to its runner, the runner; at its end the note goes once into its conversation', async () => {
  const d = desk()
  const w = { id: d.wsId, slug: 'p-one', role: 'member' }
  assert.deepEqual(await d.jobs.buildYes(w, 1, 'ses_1', ID), { ok: true })
  const row = d.db.prepare('SELECT kind, state, session, model FROM batch_jobs WHERE job = ?').get(ID)
  assert.deepEqual({ ...row }, { kind: 'build', state: 'running', session: 'ses_1', model: 'general' })
  await d.jobs.tick()
  assert.equal(d.runners.length, 1, 'the runner was started')
  assert.equal(d.grants()['ws-p-one'].job, ID)
  assert.match(d.grants()['ws-p-one'].key_sha256, /^[0-9a-f]{64}$/)
  // listed under Jobs with its progress
  const list = await d.jobs.list(w)
  assert.deepEqual([list.builds[0].kept, list.builds[0].planned, list.builds[0].state], [2, 3, 'running'])
  // a second yes, or a batch job beside it: refused while it runs
  assert.equal((await d.jobs.buildYes(w, 1, 'ses_1', ID)).ok, false)
  // it ends: the row follows, the grant goes, the note lands once in ses_1
  d.vm.state = 'done'
  await d.jobs.tick()
  await d.jobs.tick()
  assert.equal(d.db.prepare('SELECT state FROM batch_jobs WHERE job = ?').get(ID).state, 'done')
  assert.equal(d.grants()['ws-p-one'], undefined, 'the grant outlived the build')
  assert.equal(d.notes.length, 1)
  assert.equal(d.notes[0].session, 'ses_1')
  assert.match(d.notes[0].text, /not the person.*Finished: 2 of 3 planned jobs.*city-game\//s)
  d.jobs.close()
})

test('a viewer’s yes starts nothing and says why; Stop under Jobs asks the build to stop and the note follows its end', async () => {
  const d = desk()
  const viewer = { id: d.wsId, slug: 'p-one', role: 'viewer' }
  const r = await d.jobs.buildYes(viewer, 1, 'ses_1', ID)
  assert.equal(r.ok, false)
  assert.deepEqual(d.vm.sets.at(-1).slice(1, 3), ['refused', '--note'])
  assert.equal(d.db.prepare('SELECT count(*) AS n FROM batch_jobs').get().n, 0)
  const w = { id: d.wsId, slug: 'p-one', role: 'owner' }
  await d.jobs.buildYes(w, 1, 'ses_1', ID)
  assert.equal((await d.jobs.act(viewer, 1, 'stop', { job: ID })).status, 403)
  const stop = await d.jobs.act(w, 1, 'stop', { job: ID })
  assert.equal(stop.status, 200)
  assert.equal(d.vm.sets.at(-1)[1], 'stopped')
  d.vm.state = 'stopped'
  await d.jobs.tick()
  await d.jobs.tick()
  assert.equal(d.db.prepare('SELECT state FROM batch_jobs WHERE job = ?').get(ID).state, 'cancelled')
  assert.equal(d.notes.length, 1)
  d.jobs.close()
})

test('the VM’s word is typed and capped; the note says it is not the person', () => {
  assert.equal(cleanBuild({ id: 'nope' }), null)
  const b = cleanBuild({ id: ID, state: 'whatever', title: '<b>x</b>'.repeat(100), folder: '../etc', kept: -1, outcome: 'ok' })
  assert.equal(b.state, 'failed')
  assert.equal(b.folder, null)
  assert.ok(b.title.length <= 160 && !b.title.includes('<'))
  assert.equal(b.kept, 0)
  assert.match(endNote({ title: 't', outcome: 'Stopped.', folder: 'a' }), /^From Ola's server, not the person/)
})

test('the yes waits for the plan: while it is written nothing starts; the card reads the plan from /api/build-plan', async () => {
  const d = desk()
  const w = { id: d.wsId, slug: 'p-one', role: 'member' }
  d.vm.plan = { state: 'writing', note: null }
  const r = await d.jobs.buildYes(w, 1, 'ses_1', ID)
  assert.equal(r.ok, false)
  assert.match(r.message, /still being written/)
  assert.deepEqual(d.vm.sets.at(-1).slice(1, 3), ['refused', '--note'])
  assert.equal(d.db.prepare('SELECT count(*) AS n FROM batch_jobs').get().n, 0)
  d.vm.plan = { state: 'ready', name: 'Tiny <b>Town</b>', features: 3, minutes: 25, rounds: [{ n: 1, name: 'The core', features: ['roads', 'houses', 'a clock'] }] }
  const card = await d.jobs.buildPlan(w, ID)
  assert.equal(card.status, 200)
  assert.equal(card.body.build.plan.name, 'Tiny bTown/b')
  assert.deepEqual(card.body.build.plan.rounds[0].features, ['roads', 'houses', 'a clock'])
  assert.deepEqual([card.body.build.features, card.body.build.built], [3, 2])
  assert.equal((await d.jobs.buildPlan(w, 'nope')).status, 404)
  assert.deepEqual(await d.jobs.buildYes(w, 1, 'ses_1', ID), { ok: true })
  d.jobs.close()
})
