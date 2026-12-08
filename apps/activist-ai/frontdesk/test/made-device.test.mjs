// Made by Ola, Publish and a cloud project's Settings in the Mac and iPhone apps (Dec 8): the
// website's own routes through a device pass (deviceCloud in server.mjs), with the website's rules
// (Publish and the fallbacks: the owner; web search and downloads: owners and members). The app
// server in this process, two made-up people signed in on their Macs. Nothing here turns a project's
// computer on: the reads are looks answered while it is off, and every change is decided before that.
// Run: node --test test/made-device.test.mjs
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

const run = mkdtempSync(path.join(tmpdir(), 'ola-made-device-'))
let fd, db
const PORT = await new Promise((r) => {
  const s = http.createServer().listen(0, '127.0.0.1', () => (r(s.address().port), s.close()))
})
const ORIGIN = `http://localhost:${PORT}`
const PW = { nell: 'seven green ferries at dawn', omar: 'a quiet orange tram at noon' }
const pass = {}
const ids = {}
let wsId

before(async () => {
  mkdirSync(path.join(run, 'ola'), { mode: 0o700 })
  Object.assign(process.env, {
    OLA_HOME: path.join(run, 'ola'),
    OLA_FD_DATA: path.join(run, 'fd'),
    OLA_FD_ORIGIN: ORIGIN,
    OLA_FD_GATEWAY_URL: 'http://127.0.0.1:9',
    OLA_GATE_PASS_KEY: randomBytes(32).toString('hex'),
    OLA_FD_PEOPLE_TOKENS_FILE: path.join(run, 'gateway-people'),
    OLA_FD_SIGNIN_BURST: '200',
    OLA_FD_SIGNIN_PER_MIN: '200',
    OLA_FD_IDLE_STOP_MIN: '0',
    OLA_FD_SITES_FILE: path.join(run, 'no-sites.env'),
    OLA_FD_MAX_UPLOAD_MB: '1',
  })
  const { makeFrontDesk } = await import('../server.mjs')
  const { makePasswordLink } = await import('../auth.mjs')
  fd = makeFrontDesk()
  db = fd.db
  await new Promise((r) => fd.listener.listen(PORT, '127.0.0.1', r))
  const add = (handle) => Number(db.prepare("INSERT INTO people (handle, display_name, status, webauthn_user_id, created_at) VALUES (?, ?, 'invited', randomblob(32), 0)").run(handle, handle).lastInsertRowid)
  for (const handle of ['nell', 'omar']) {
    ids[handle] = add(handle)
    const { raw } = makePasswordLink(db, ids[handle], 3600_000)
    assert.equal((await call('/api/auth/reset', { body: JSON.stringify({ token: raw, password: PW[handle] }), origin: ORIGIN })).status, 200)
    const r = await call('/api/device/login', { body: JSON.stringify({ handle, password: PW[handle], name: `${handle}’s made-up Mac`, kind: 'mac' }) })
    assert.equal(r.status, 200, r.text)
    pass[handle] = r.json.token
  }
  // nell owns the made-up tenants' project; omar can only read it. A third project is nobody's here.
  const team = Number(db.prepare("INSERT INTO teams (slug, name, created_at) VALUES ('tenants', 'Made-up tenants', 0)").run().lastInsertRowid)
  const other = Number(db.prepare("INSERT INTO teams (slug, name, created_at) VALUES ('others', 'Made-up others', 0)").run().lastInsertRowid)
  wsId = Number(db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES ('tenants-ab12', 'Made-up tenants', ?, 'active', 0)").run(team).lastInsertRowid)
  db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES ('elsewhere-cd34', 'Made-up elsewhere', ?, 'active', 0)").run(other)
  db.prepare("INSERT INTO memberships (team_id, person_id, role, added_at) VALUES (?, ?, 'owner', 0)").run(team, ids.nell)
  db.prepare("INSERT INTO memberships (team_id, person_id, role, added_at) VALUES (?, ?, 'viewer', 0)").run(team, ids.omar)
  const { addLink } = await import('../links.mjs')
  addLink(db, wsId, { label: 'Made-up almanac', url: 'https://almanac.example.org/', note: 'A made-up library' })
})
after(() => fd?.close())

/** One request; `length` declares a body larger than the one sent (the size check comes first). */
function call(p, { method = 'POST', body, bearer, origin, headers = {}, length } = {}) {
  return new Promise((resolve, reject) => {
    const h = { ...headers }
    if (bearer) h.authorization = `Bearer ${bearer}`
    if (origin) h.origin = origin
    if (typeof body === 'string' && !h['content-type']) h['content-type'] = 'application/json'
    const data = body === undefined ? null : Buffer.from(body)
    h['content-length'] = String(length ?? data?.length ?? 0)
    const req = http.request(ORIGIN + p, { method, headers: { host: `localhost:${PORT}`, ...h } }, (res) => {
      let text = ''
      res.on('data', (c) => (text += c))
      res.on('end', () => {
        let json = null
        try {
          json = JSON.parse(text)
        } catch {}
        resolve({ status: res.statusCode, json, text })
      })
    })
    req.on('error', reject)
    if (data && length === undefined) req.end(data)
    else if (length !== undefined) req.write(Buffer.alloc(16)) // the rest never comes: the answer must not wait for it
    else req.end()
  })
}
const asMac = (who, p, o = {}) => call(`/api/device/w/${p}`, { ...o, bearer: pass[who] })
const READ_ONLY = 'You can read this project, but not change it or ask Ola to work in it. Ask its owner if you need more.'
const OWNER_PUBLISH = 'Only the project’s owner can publish its pages, or take them down.'
const OWNER_CHANGE = 'Only the project’s owner can change this.'
const LOOK = { 'x-ola-look': '1' }

test('another person’s project: every new route answers 404', async () => {
  for (const [p, o] of [
    ['elsewhere-cd34/api/project', { method: 'GET', headers: LOOK }],
    ['elsewhere-cd34/api/site', { method: 'GET', headers: LOOK }],
    ['elsewhere-cd34/api/site/publish', { body: JSON.stringify({ page: 'index.html', fingerprint: 'x', confirm: true }) }],
    ['elsewhere-cd34/api/site/unpublish', { body: '{}' }],
    ['elsewhere-cd34/api/settings', { method: 'GET', headers: LOOK }],
    ['elsewhere-cd34/api/disk', { method: 'GET', headers: LOOK }],
    ['elsewhere-cd34/api/settings/web', { body: JSON.stringify({ always: true }) }],
    ['elsewhere-cd34/api/fallback/settings', { body: JSON.stringify({ stretch: 'never' }) }],
    ['elsewhere-cd34/api/hosted/settings', { body: JSON.stringify({ enabled: false }) }],
    ['elsewhere-cd34/api/claude/settings', { body: JSON.stringify({ enabled: false }) }],
  ]) assert.equal((await asMac('nell', p, o)).status, 404, p)
})

test('no pass: refused', async () => {
  assert.equal((await call('/api/device/w/tenants-ab12/api/project', { method: 'GET', headers: LOOK })).status, 401)
  assert.equal((await call('/api/device/w/tenants-ab12/api/settings/web', { body: JSON.stringify({ always: true }) })).status, 401)
})

test('Made by Ola: a look while the computer is off is answered from what was kept, and it stays off', async () => {
  const r = await asMac('nell', 'tenants-ab12/api/project', { method: 'GET', headers: LOOK })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.off, true)
  assert.deepEqual(r.json.things, [])
  assert.equal(r.json.role, 'owner')
  assert.deepEqual(r.json.links, [{ label: 'Made-up almanac', url: 'https://almanac.example.org/', note: 'A made-up library' }])
  // The reader sees the same list.
  assert.equal((await asMac('omar', 'tenants-ab12/api/project', { method: 'GET', headers: LOOK })).json.role, 'viewer')
  // The room it takes is not a reason to turn the computer on either.
  const d = await asMac('nell', 'tenants-ab12/api/disk', { method: 'GET', headers: LOOK })
  assert.equal(d.status, 503)
  assert.equal(d.json.error, 'off')
})

test('Publish: what is published, for anyone in the project; publishing and taking down, the owner only', async () => {
  const mine = await asMac('nell', 'tenants-ab12/api/site', { method: 'GET', headers: LOOK })
  assert.equal(mine.status, 200, mine.text)
  assert.equal(mine.json.canPublish, true)
  assert.equal(mine.json.published, null)
  assert.equal((await asMac('omar', 'tenants-ab12/api/site', { method: 'GET', headers: LOOK })).json.canPublish, false)
  for (const p of ['tenants-ab12/api/site/publish', 'tenants-ab12/api/site/unpublish']) {
    const r = await asMac('omar', p, { body: JSON.stringify({ page: 'index.html', fingerprint: 'x', confirm: true }) })
    assert.equal(r.status, 403, p)
    assert.equal(r.json.message, OWNER_PUBLISH)
  }
  // The owner's publish needs the yes for the list the sheet showed.
  const noYes = await asMac('nell', 'tenants-ab12/api/site/publish', { body: JSON.stringify({ page: 'index.html', fingerprint: 'x' }) })
  assert.equal(noYes.status, 400)
  assert.equal(noYes.json.message, 'Publishing needs your yes in the sheet.')
})

test('Settings: web search and downloads, read by anyone, changed by owners and members', async () => {
  const seen = await asMac('omar', 'tenants-ab12/api/settings', { method: 'GET', headers: LOOK })
  assert.equal(seen.status, 200, seen.text)
  assert.equal(seen.json.web.always, false)
  assert.equal(seen.json.role, 'viewer')
  const no = await asMac('omar', 'tenants-ab12/api/settings/web', { body: JSON.stringify({ always: true }) })
  assert.equal(no.status, 403)
  assert.equal(no.json.message, READ_ONLY)
  const yes = await asMac('nell', 'tenants-ab12/api/settings/web', { body: JSON.stringify({ always: true }) })
  assert.equal(yes.status, 200, yes.text)
  assert.equal(yes.json.web.always, true)
  assert.equal(yes.json.web.changedBy, 'nell')
})

test('Settings: the fallbacks and the stretch, the owner only, a switch turned on only with the consent', async () => {
  for (const p of ['tenants-ab12/api/fallback/settings', 'tenants-ab12/api/hosted/settings', 'tenants-ab12/api/claude/settings']) {
    const r = await asMac('omar', p, { body: JSON.stringify({ stretch: 'never', enabled: false }) })
    assert.equal(r.status, 403, p)
    assert.equal(r.json.message, OWNER_CHANGE)
  }
  const s = await asMac('nell', 'tenants-ab12/api/fallback/settings', { body: JSON.stringify({ stretch: 'never' }) })
  assert.equal(s.status, 200, s.text)
  assert.equal(s.json.stretch, 'never')
  const c = await asMac('nell', 'tenants-ab12/api/claude/settings', { body: JSON.stringify({ enabled: true }) })
  assert.equal(c.status, 400)
  assert.equal(c.json.message, 'Read the note and confirm to turn this on.')
  const f = await asMac('nell', 'tenants-ab12/api/fallback', { method: 'GET', headers: LOOK })
  assert.equal(f.status, 200, f.text)
  assert.equal(f.json.stretch, 'never')
  assert.equal(f.json.canChange, true)
})

test('what a device still cannot reach', async () => {
  assert.equal((await asMac('nell', 'tenants-ab12/api/activity', { method: 'GET' })).status, 404)
  assert.equal((await asMac('nell', 'tenants-ab12/api/settings', { body: '{}' })).status, 404)
  assert.equal((await asMac('nell', 'tenants-ab12/api/compare/settings', { body: '{}' })).status, 404)
  assert.equal((await asMac('nell', 'tenants-ab12/api/project/wake', { body: '{}' })).status, 404)
})
