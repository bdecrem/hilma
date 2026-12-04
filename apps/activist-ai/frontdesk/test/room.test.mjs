// OLA-412: a project a person opens on a full machine does not wait behind idle ones. With the four
// slots taken, the start stops the running project that has gone longest without use (never one
// with a run executing, never one used within roomIdleMs) and tries once more; when every running
// project is in use, the person still hears "machine busy". An update's restart of parked projects
// keeps their idle clock. No VM: a stand-in for ws.mjs keeps the set of running projects, and one
// fake opencode socket says a run is executing.
// Run: node --test test/room.test.mjs (also part of frontdesk/check.mjs).
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { test } from 'node:test'

const tmp = mkdtempSync('/tmp/ola-room-') // short: a unix socket path has a length limit
process.env.OLA_HOME = path.join(tmp, 'ola')
const { openDb, loadKeys } = await import('../db.mjs')
const { makeWorkspaces } = await import('../workspaces.mjs')
const wsPaths = (await import('../../workspace/ws.mjs')).paths

const pause = (ms) => new Promise((r) => setTimeout(r, ms))
const MAX = 4

function desk(roomIdleMs) {
  const up = new Set()
  const calls = []
  const wsRun = async (cmd, slug) => {
    calls.push(`${cmd} ${slug}`)
    if (cmd === 'stop') return void up.delete(slug)
    if (up.has(slug)) return
    if (up.size >= MAX) throw Object.assign(new Error('4 workspaces are already running'), { code: 'MACHINE_BUSY' })
    up.add(slug)
  }
  const dir = mkdtempSync(path.join(tmp, 'fd-'))
  const lines = []
  const w = makeWorkspaces({ db: openDb(dir), keys: loadKeys(dir), log: (m) => lines.push(m), idleStopMs: 0, runCeilingMs: 0, roomIdleMs, wsRun, runningIds: () => [...up] })
  return { w, up, calls, lines }
}

// One project whose opencode says a run is executing (the front desk asks it before stopping).
async function executing(slug) {
  const p = wsPaths(slug)
  mkdirSync(path.dirname(p.opencode), { recursive: true, mode: 0o700 })
  writeFileSync(p.secrets, 'OPENCODE_PASSWORD=made-up\n', { mode: 0o600 })
  const s = http.createServer((req, res) => {
    req.resume()
    if (req.url.startsWith('/api/session/active')) return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: { ses_run: { type: 'running' } } }))
    res.writeHead(200, { 'content-type': 'application/json' }).end('{}')
  })
  await new Promise((r) => s.listen(p.opencode, r))
  return s
}

test('a full machine stops the longest-idle project that is not running anything, and the new one starts', async () => {
  const fake = await executing('room-d')
  const { w, up, calls, lines } = desk(300)
  try {
    // Idle longest to shortest: d (a run executing), b, a; c was used just now.
    for (const s of ['room-d', 'room-b', 'room-a']) (await w.ensureRunning(s), await pause(40))
    await pause(350)
    await w.ensureRunning('room-c')
    assert.deepEqual([...up].sort(), ['room-a', 'room-b', 'room-c', 'room-d'])
    await w.ensureRunning('room-new')
    assert.deepEqual([...up].sort(), ['room-a', 'room-c', 'room-d', 'room-new'])
    assert.ok(calls.includes('stop room-b') && !calls.includes('stop room-d'), calls.join(', '))
    assert.ok(lines.some((l) => /^room-b: stopped after \d+ min idle to make room for room-new$/.test(l)), lines.join('\n'))
    // The stopped one wakes on its next request, making room again (a is now the longest idle).
    await pause(350)
    await w.ensureRunning('room-b')
    assert.ok(up.has('room-b') && !up.has('room-a'), [...up].join(', '))
  } finally {
    w.close()
    fake.close()
  }
})

test('when every running project is in use, the start is refused as machine busy and nothing is stopped', async () => {
  const { w, up, calls } = desk(60_000)
  try {
    for (const s of ['busy-a', 'busy-b', 'busy-c', 'busy-d']) await w.ensureRunning(s)
    await assert.rejects(w.ensureRunning('busy-new'), (e) => e.code === 'MACHINE_BUSY')
    assert.equal(up.size, 4)
    assert.ok(!calls.some((c) => c.startsWith('stop')), calls.join(', '))
  } finally {
    w.close()
  }
})

test('a start that is not use (the update restarting parked projects) keeps the idle clock and never stops another', async () => {
  const { w, up, calls } = desk(300)
  try {
    for (const s of ['park-a', 'park-b', 'park-c', 'park-d']) await w.ensureRunning(s)
    await pause(350)
    // park-a is stopped and started again the way an update's restart does it: still idle.
    await w.ensureRunning('park-x').catch(() => {}) // makes room by stopping one of them
    const gone = ['park-a', 'park-b', 'park-c', 'park-d'].find((s) => !up.has(s))
    assert.ok(gone, 'one idle project was stopped for park-x')
    // Full again; the parked one's restart, not being use, does not stop anyone and is refused.
    await assert.rejects(w.ensureRunning(gone, { use: false }), (e) => e.code === 'MACHINE_BUSY')
    assert.equal(calls.filter((c) => c.startsWith('stop')).length, 1)
    // With a slot free, it starts, and a person's new project then finds it the longest idle.
    up.delete('park-x')
    await pause(2100) // past the 2 s in which a refused start is the answer for the next ask
    await w.ensureRunning(gone, { use: false })
    await w.ensureRunning('park-y')
    assert.ok(!up.has(gone), `${gone} kept its idle clock and was stopped for park-y: ${[...up].join(', ')}`)
  } finally {
    w.close()
  }
})

// OLA-469: the Studio's front desk tried every minute to stop eleven test projects destroyed with
// ws.mjs (2,291 "idle stop failed (START_FAILED)" lines). Only a running project is stopped for
// idleness; one whose state folder is gone is forgotten; and after a restart an idle project is
// not counted as just used (from OLA-546: it held one of the four places 5 more minutes).
test('the idle stop leaves a project that is not running alone, forgets a destroyed one, and a restart does not count every project as just used', async () => {
  const up = new Set()
  const calls = []
  const wsRun = async (cmd, slug) => (calls.push(`${cmd} ${slug}`), cmd === 'stop' ? void up.delete(slug) : void up.add(slug))
  const dir = mkdtempSync(path.join(tmp, 'fd-'))
  const db = openDb(dir)
  db.prepare("INSERT INTO teams (slug, name, created_at) VALUES ('t469', 'T', 0)").run()
  for (const s of ['gone-469', 'down-469', 'up-469']) db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES (?, ?, 1, 'active', 0)").run(s, s)
  for (const s of ['down-469', 'up-469']) mkdirSync(wsPaths(s).dir, { recursive: true, mode: 0o700 })
  up.add('up-469')
  const lines = []
  const mk = () => makeWorkspaces({ db, keys: loadKeys(dir), log: (m) => lines.push(m), idleStopMs: 1000, runCeilingMs: 0, roomIdleMs: 60_000, wsRun, runningIds: () => [...up] })
  // Restarted: the running idle project is held at most roomIdleMs (60 s here) from now, never more.
  let w = mk()
  try {
    await pause(1300)
    await w.sweep()
    await pause(50)
    assert.ok(calls.includes('stop up-469'), `the running idle project is stopped: ${calls.join(', ')}`)
    assert.ok(!calls.some((c) => /down-469|gone-469/.test(c)), `nothing is stopped that is not running: ${calls.join(', ')}`)
    assert.ok(!lines.some((l) => /failed/.test(l)), lines.join('\n'))
    // The destroyed one is not tracked after the restart; a later sweep tries nothing.
    calls.length = 0
    for (let i = 0; i < 3; i++) await w.sweep()
    assert.deepEqual(calls, [])
  } finally {
    w.close()
  }
  // One tracked while running, destroyed afterwards (ws.mjs destroy removes the state folder): forgotten.
  w = mk()
  try {
    up.add('down-469')
    await w.ensureRunning('down-469')
    up.delete('down-469')
    rmSync(wsPaths('down-469').dir, { recursive: true, force: true })
    await pause(1100)
    calls.length = 0
    await w.sweep()
    await w.sweep()
    assert.ok(!calls.some((c) => c.includes('down-469')), calls.join(', '))
    assert.equal(lines.filter((l) => l === 'down-469: its workspace is gone (destroyed), no longer tracked').length, 1, lines.join('\n'))
  } finally {
    w.close()
  }
})

// OLA-603 (Bart, Dec 3: "4 max on the inkmini. next two are offered to run remote OR wait"). The
// stand-in keeps the four places and the two extra ones apart, as ws.mjs does.
function deskWithExtra(roomIdleMs) {
  const up = new Set()
  const extra = new Set() // the projects in an extra place (ws.mjs's mark)
  const calls = []
  const wsRun = async (cmd, slug) => {
    calls.push(`${cmd} ${slug}`)
    if (cmd === 'stop') return void (up.delete(slug), extra.delete(slug))
    if (up.has(slug)) return
    const full = Object.assign(new Error('full'), { code: 'MACHINE_BUSY' })
    if (cmd === 'start-remote') {
      if (extra.size >= 2) throw full
      extra.add(slug)
    } else if (up.size - extra.size >= MAX) throw full
    up.add(slug)
  }
  const dir = mkdtempSync(path.join(tmp, 'fd-'))
  const db = openDb(dir)
  db.prepare("INSERT INTO teams (slug, name, created_at) VALUES ('tm-x', 'X', 0)").run()
  for (const s of ['x-a', 'x-b', 'x-c', 'x-d', 'x-e', 'x-f', 'x-g']) db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES (?, ?, 1, 'active', 0)").run(s, s)
  const lines = []
  const told = []
  const w = makeWorkspaces({ db, keys: loadKeys(dir), log: (m) => lines.push(m), idleStopMs: 0, runCeilingMs: 0, roomIdleMs, wsRun, runningIds: () => [...up], isRemote: (s) => extra.has(s), remoteMax: 2, onRemote: (slug, is) => told.push(`${slug} ${is}`) })
  return { w, db, dir, up, extra, calls, lines, told }
}

test('OLA-603: with the four in use, a project waits unless its person says yes; two may run in the extra places, the seventh waits, and a stop takes the record back', async () => {
  const { w, db, dir, up, extra, calls, told } = deskWithExtra(60_000)
  const { writeHostedGrants } = await import('../hosted.mjs')
  const hc = { file: path.join(dir, 'gateway-hosted'), capMicroUsd: 20_000_000, callers: [] }
  const since = (s) => db.prepare('SELECT remote_since AS at FROM workspaces WHERE slug = ?').get(s).at
  try {
    for (const s of ['x-a', 'x-b', 'x-c', 'x-d']) await w.ensureRunning(s)
    assert.equal(w.remoteFree(), true)
    // No yes: refused as before, nothing started anywhere, no grant.
    await assert.rejects(w.ensureRunning('x-e'), (e) => e.code === 'MACHINE_BUSY')
    assert.ok(!calls.includes('start-remote x-e'), calls.join(', '))
    assert.deepEqual(writeHostedGrants(db, hc), {})
    // The yes: it starts in an extra place, the database says so, the gateway's grant is marked remote.
    await w.chooseRemote('x-e')
    assert.ok(up.has('x-e') && extra.has('x-e') && w.isRemote('x-e'))
    assert.equal(typeof since('x-e'), 'number')
    assert.deepEqual(told, ['x-e true'])
    assert.deepEqual(writeHostedGrants(db, hc), { 'ws-x-e': { cap_micro_usd: 20_000_000, remote: true } })
    // One of the four is untouched by all this.
    assert.equal(since('x-a'), null)
    assert.equal(w.isRemote('x-a'), false)
    // The second extra place, then none: the seventh is refused even with a yes (all are in use).
    await w.chooseRemote('x-f')
    assert.equal(w.remoteFree(), false)
    await assert.rejects(w.chooseRemote('x-g'), (e) => e.code === 'MACHINE_BUSY')
    assert.equal(up.size, 6)
    assert.ok(!calls.some((c) => c.startsWith('stop')), calls.join(', '))
    // It stays where it started while it runs (a later request does not move it)...
    await w.ensureRunning('x-e')
    assert.ok(extra.has('x-e'))
    // ...and a stop takes the record and the grant back; its next start is an ordinary one.
    await w.turnOff('x-e')
    assert.equal(since('x-e'), null)
    assert.equal(writeHostedGrants(db, hc)['ws-x-e'], undefined)
    await w.turnOff('x-a')
    await pause(2100) // the yes for x-e is long over only in real use; here the refused start is forgotten after 2 s
    await w.ensureRunning('x-e')
    assert.ok(up.has('x-e') && !extra.has('x-e') && since('x-e') === null, 'after a stop it starts in one of the four')
  } finally {
    w.close()
  }
})

test('OLA-603: a project the database still shows in an extra place, whose computer is gone, loses the record before an ordinary start', async () => {
  const { w, db, up, extra, told } = deskWithExtra(60_000)
  try {
    db.prepare("UPDATE workspaces SET remote_since = 1 WHERE slug = 'x-a'").run()
    assert.equal(w.reconcileRemote(), 1)
    assert.equal(db.prepare("SELECT remote_since AS at FROM workspaces WHERE slug = 'x-a'").get().at, null)
    db.prepare("UPDATE workspaces SET remote_since = 1 WHERE slug = 'x-b'").run()
    await w.ensureRunning('x-b')
    assert.ok(up.has('x-b') && !extra.has('x-b'))
    assert.equal(db.prepare("SELECT remote_since AS at FROM workspaces WHERE slug = 'x-b'").get().at, null)
    assert.ok(told.includes('x-b false'), told.join(', '))
  } finally {
    w.close()
  }
})
