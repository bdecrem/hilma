// The projects' column in the Mac and iPhone apps (Dec 8): "+", Rename, Delete and Turn off through a
// device pass, under the website's own rules (newProject, changeProject and turnOffProject in
// server.mjs, one copy for both). The app server in this process, two made-up people signed in on
// their Macs. Nothing here makes or destroys a project's computer: the refusals come first.
// Run: node --test test/projects-device.test.mjs
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

const run = mkdtempSync(path.join(tmpdir(), 'ola-projects-device-'))
let fd, db
const PORT = await new Promise((r) => {
  const s = http.createServer().listen(0, '127.0.0.1', () => (r(s.address().port), s.close()))
})
const ORIGIN = `http://localhost:${PORT}`
const PW = { nell: 'seven green ferries at dawn', omar: 'a quiet orange tram at noon' }
const pass = {}
let nellCookie, nellCsrf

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
  })
  const { makeFrontDesk } = await import('../server.mjs')
  const { makePasswordLink } = await import('../auth.mjs')
  fd = makeFrontDesk()
  db = fd.db
  await new Promise((r) => fd.listener.listen(PORT, '127.0.0.1', r))
  const add = (handle) => Number(db.prepare("INSERT INTO people (handle, display_name, status, webauthn_user_id, created_at) VALUES (?, ?, 'invited', randomblob(32), 0)").run(handle, handle).lastInsertRowid)
  const ids = {}
  for (const handle of ['nell', 'omar']) {
    ids[handle] = add(handle)
    const { raw } = makePasswordLink(db, ids[handle], 3600_000)
    assert.equal((await call('/api/auth/reset', { body: { token: raw, password: PW[handle] } })).status, 200)
    const r = await call('/api/device/login', { body: { handle, password: PW[handle], name: `${handle}’s made-up Mac`, kind: 'mac' }, origin: null })
    assert.equal(r.status, 200, r.text)
    pass[handle] = r.json.token
  }
  // nell owns the made-up tenants' projects; omar can only read them. A third project is nobody's here.
  const team = Number(db.prepare("INSERT INTO teams (slug, name, created_at) VALUES ('tenants', 'Made-up tenants', 0)").run().lastInsertRowid)
  const other = Number(db.prepare("INSERT INTO teams (slug, name, created_at) VALUES ('others', 'Made-up others', 0)").run().lastInsertRowid)
  db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES ('tenants-ab12', 'Made-up tenants', ?, 'active', 0)").run(team)
  db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES ('elsewhere-cd34', 'Made-up elsewhere', ?, 'active', 0)").run(other)
  db.prepare("INSERT INTO memberships (team_id, person_id, role, added_at) VALUES (?, ?, 'owner', 0)").run(team, ids.nell)
  db.prepare("INSERT INTO memberships (team_id, person_id, role, added_at) VALUES (?, ?, 'viewer', 0)").run(team, ids.omar)
  const s = await call('/api/auth/password', { body: { handle: 'nell', password: PW.nell } })
  nellCookie = s.cookies.map((c) => c.split(';')[0]).join('; ')
  nellCsrf = (await call('/api/me', { method: 'GET', cookie: nellCookie })).json.csrf
})
after(() => fd?.close())

async function call(p, { method = 'POST', body, bearer, cookie, csrf, origin = method === 'GET' ? undefined : ORIGIN } = {}) {
  const h = {}
  if (body !== undefined) h['content-type'] = 'application/json'
  if (bearer) h.authorization = `Bearer ${bearer}`
  if (cookie) h.cookie = cookie
  if (csrf) h['x-ola-csrf'] = csrf
  if (origin) h.origin = origin
  const r = await fetch(ORIGIN + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await r.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {}
  return { status: r.status, json, text, cookies: r.headers.getSetCookie() }
}
const asMac = (who, p, body) => call(p, { body, bearer: pass[who], origin: null })
const nameOf = (slug) => db.prepare('SELECT name FROM workspaces WHERE slug = ?').get(slug).name
const projectCount = () => db.prepare('SELECT COUNT(*) AS n FROM workspaces').get().n

test('no pass: refused; GET on a change: refused', async () => {
  assert.equal((await call('/api/device/projects/rename', { body: { slug: 'tenants-ab12', name: 'X' }, origin: null })).status, 401)
  assert.equal((await call('/api/device/projects/delete', { method: 'GET', bearer: pass.nell })).status, 405)
})

test('"+": only an admin may make a project; anyone else hears 404 and nothing is made', async () => {
  const before = projectCount()
  assert.equal((await asMac('nell', '/api/device/projects', {})).status, 404)
  assert.equal(projectCount(), before)
})

test('Rename and Delete: the owner only; a reader is told so in the website’s words, a stranger hears 404', async () => {
  const r = await asMac('omar', '/api/device/projects/rename', { slug: 'tenants-ab12', name: 'Taken over' })
  assert.equal(r.status, 403)
  assert.equal(r.json.message, 'Only this project’s owner can rename it.')
  const d = await asMac('omar', '/api/device/projects/delete', { slug: 'tenants-ab12' })
  assert.equal(d.status, 403)
  assert.equal(d.json.message, 'Only this project’s owner can delete it.')
  assert.equal((await asMac('nell', '/api/device/projects/delete', { slug: 'elsewhere-cd34' })).status, 404)
  assert.equal((await asMac('nell', '/api/device/projects/rename', { slug: 'elsewhere-cd34', name: 'Mine now' })).status, 404)
  assert.equal(nameOf('tenants-ab12'), 'Made-up tenants')
  assert.equal(nameOf('elsewhere-cd34'), 'Made-up elsewhere')
  // Turn off: a reader may not either.
  assert.equal((await asMac('omar', '/api/device/projects/off', { slug: 'tenants-ab12' })).json.error, 'read_only')
  // Turn on (the dot's yes, Dec 9): a reader may not, a stranger hears 404, and it is a POST.
  const on = await asMac('omar', '/api/device/projects/wake', { slug: 'tenants-ab12' })
  assert.equal(on.status, 403)
  assert.equal(on.json.message, 'You can read this project, but not turn its computer on. Ask its owner.')
  assert.equal((await asMac('nell', '/api/device/projects/wake', { slug: 'elsewhere-cd34' })).status, 404)
  assert.equal((await asMac('nell', '/api/device/projects/wake', { slug: '../x' })).status, 404)
})

test('Rename by its owner from the Mac, then from the website: the same rule, the same answer', async () => {
  assert.equal((await asMac('nell', '/api/device/projects/rename', { slug: 'tenants-ab12', name: 'line\nbreak' })).status, 400)
  const r = await asMac('nell', '/api/device/projects/rename', { slug: 'tenants-ab12', name: 'Made-up rent strike' })
  assert.equal(r.status, 200, r.text)
  assert.deepEqual(r.json, { ok: true, name: 'Made-up rent strike' })
  assert.equal(nameOf('tenants-ab12'), 'Made-up rent strike')
  const w = await call('/api/projects/rename', { body: { slug: 'tenants-ab12', name: 'Made-up tenants' }, cookie: nellCookie, csrf: nellCsrf })
  assert.equal(w.status, 200, w.text)
  assert.equal(nameOf('tenants-ab12'), 'Made-up tenants')
})
