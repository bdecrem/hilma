// Add files, Delete and "This was wrong" in the Mac and iPhone apps (Dec 8): the website's own routes
// through a device pass (deviceCloud in server.mjs), with the website's limits, sentences and rule
// (owners and members). The app server in this process, two made-up people signed in on their Macs.
// Nothing here turns a project's computer on: every case is decided before that.
// Run: node --test test/files-device.test.mjs
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

const run = mkdtempSync(path.join(tmpdir(), 'ola-files-device-'))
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

test('another person’s project: every new route answers 404', async () => {
  assert.equal((await asMac('nell', 'elsewhere-cd34/api/files?name=a.txt', { body: 'hello', headers: { 'content-type': 'application/octet-stream' } })).status, 404)
  assert.equal((await asMac('nell', 'elsewhere-cd34/api/files/a.txt', { method: 'DELETE' })).status, 404)
  assert.equal((await asMac('nell', 'elsewhere-cd34/api/uploads', { body: JSON.stringify({ name: 'a.zip', size: 10 }) })).status, 404)
  assert.equal((await asMac('nell', 'elsewhere-cd34/api/wrong?conversation=ses_a', { method: 'GET' })).status, 404)
})

test('no pass: refused', async () => {
  assert.equal((await call('/api/device/w/tenants-ab12/api/files?name=a.txt', { body: 'hello' })).status, 401)
})

test('a reader: adding, deleting and marking are refused in the website’s words', async () => {
  for (const [p, o] of [
    ['tenants-ab12/api/files?name=a.txt', { body: 'hello', headers: { 'content-type': 'application/octet-stream' } }],
    ['tenants-ab12/api/uploads', { body: JSON.stringify({ name: 'a.zip', size: 10 }) }],
    ['tenants-ab12/api/files/notes.txt', { method: 'DELETE' }],
    ['tenants-ab12/api/wrong', { body: JSON.stringify({ conversation: 'ses_a', turn: 'msg_a', why: '', yes: true }) }],
    ['tenants-ab12/api/wrong', { method: 'DELETE', body: JSON.stringify({ conversation: 'ses_a', turn: 'msg_a' }) }],
  ]) {
    const r = await asMac('omar', p, o)
    assert.equal(r.status, 403, `${o.method ?? 'POST'} ${p}: ${r.text}`)
    assert.equal(r.json.message, READ_ONLY)
  }
})

test('its owner: the website’s name rule and size limit, before anything is sent on', async () => {
  const bad = await asMac('nell', `tenants-ab12/api/files?name=${encodeURIComponent('../secret')}`, { body: 'x', headers: { 'content-type': 'application/octet-stream' } })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.message, 'The file name has characters Ola does not accept. Rename it with letters, digits and spaces.')
  const big = await asMac('nell', 'tenants-ab12/api/files?name=big.pdf', { length: 2 * 1024 * 1024, headers: { 'content-type': 'application/octet-stream' } })
  assert.equal(big.status, 413)
  assert.equal(big.json.message, 'That file is larger than 1 MB, the most Ola accepts.')
})

test('"This was wrong": the owner reads and takes back their own mark', async () => {
  db.prepare("INSERT INTO wrong_marks (at, workspace_id, person_id, session, turn_id, engine, work, kinds, request, answer, why) VALUES (0, ?, ?, 'ses_a', 'msg_a', 'ola', 'other', '', 'Made-up request', 'Made-up answer', NULL)").run(wsId, ids.nell)
  const seen = await asMac('nell', 'tenants-ab12/api/wrong?conversation=ses_a', { method: 'GET', headers: { 'x-ola-look': '1' } })
  assert.equal(seen.status, 200, seen.text)
  assert.deepEqual(seen.json, { marked: ['msg_a'] })
  // Another person's marks are their own.
  assert.deepEqual((await asMac('omar', 'tenants-ab12/api/wrong?conversation=ses_a', { method: 'GET' })).json, { marked: [] })
  const back = await asMac('nell', 'tenants-ab12/api/wrong', { method: 'DELETE', body: JSON.stringify({ conversation: 'ses_a', turn: 'msg_a' }) })
  assert.equal(back.status, 200, back.text)
  assert.deepEqual(back.json, { ok: true, deleted: 1 })
  assert.deepEqual((await asMac('nell', 'tenants-ab12/api/wrong?conversation=ses_a', { method: 'GET' })).json, { marked: [] })
})

test('what a device still cannot reach', async () => {
  assert.equal((await asMac('nell', 'tenants-ab12/api/activity', { method: 'GET' })).status, 404)
  assert.equal((await asMac('nell', 'tenants-ab12/api/jobs', { method: 'GET' })).status, 404)
  assert.equal((await asMac('nell', 'tenants-ab12/api/files', { method: 'PUT', body: 'x' })).status, 404)
  assert.equal((await asMac('nell', 'tenants-ab12/api/uploads/not-an-id', { method: 'GET' })).status, 404)
})
