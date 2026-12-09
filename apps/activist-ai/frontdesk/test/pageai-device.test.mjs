// AI in pages Ola builds, from the Mac and iPhone apps' own page view (Dec 9): the app passes the
// page's POST to ola/ai/ on as the signed-in device, POST /api/device/w/<project>/api/page-ai. The
// same call and caps as the preview's (pageai.mjs): a member gets the model's answer, counted for the
// project; anyone else 404, no pass 401; the caps refuse in the page's words. A made-up gateway
// stands in for the model. Run: node --test test/pageai-device.test.mjs
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

const run = mkdtempSync(path.join(tmpdir(), 'ola-pageai-device-'))
let fd, db, gw
const asked = []
const free = () => new Promise((r) => {
  const s = http.createServer().listen(0, '127.0.0.1', () => (r(s.address().port), s.close()))
})
const PORT = await free()
const ORIGIN = `http://localhost:${PORT}`
const PW = { nell: 'seven green ferries at dawn' }
const pass = {}

before(async () => {
  gw = http.createServer((req, res) => {
    let b = ''
    req.on('data', (c) => (b += c))
    req.on('end', () => {
      asked.push({ path: req.url, auth: req.headers.authorization, body: JSON.parse(b) })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ choices: [{ message: { content: ' A made-up summary. ' } }] }))
    })
  })
  await new Promise((r) => gw.listen(0, '127.0.0.1', r))
  mkdirSync(path.join(run, 'ola'), { mode: 0o700 })
  Object.assign(process.env, {
    OLA_HOME: path.join(run, 'ola'),
    OLA_FD_DATA: path.join(run, 'fd'),
    OLA_FD_ORIGIN: ORIGIN,
    OLA_FD_GATEWAY_URL: `http://127.0.0.1:${gw.address().port}`,
    OLA_GATE_PASS_KEY: randomBytes(32).toString('hex'),
    OLA_FD_PEOPLE_TOKENS_FILE: path.join(run, 'gateway-people'),
    OLA_FD_PAGES_TOKENS_FILE: path.join(run, 'gateway-tokens'),
    OLA_FD_SIGNIN_BURST: '200',
    OLA_FD_SIGNIN_PER_MIN: '200',
    OLA_FD_IDLE_STOP_MIN: '0',
    OLA_FD_SITES_FILE: path.join(run, 'no-sites.env'),
    OLA_FD_PAGE_AI_PER_PAGE_DAY: '2',
  })
  const { makeFrontDesk } = await import('../server.mjs')
  const { makePasswordLink } = await import('../auth.mjs')
  fd = makeFrontDesk()
  db = fd.db
  await new Promise((r) => fd.listener.listen(PORT, '127.0.0.1', r))
  const id = Number(db.prepare("INSERT INTO people (handle, display_name, status, webauthn_user_id, created_at) VALUES ('nell', 'nell', 'invited', randomblob(32), 0)").run().lastInsertRowid)
  const { raw } = makePasswordLink(db, id, 3600_000)
  assert.equal((await call('/api/auth/reset', { body: JSON.stringify({ token: raw, password: PW.nell }), origin: ORIGIN })).status, 200)
  const r = await call('/api/device/login', { body: JSON.stringify({ handle: 'nell', password: PW.nell, name: 'nell’s made-up iPhone', kind: 'phone' }) })
  assert.equal(r.status, 200, r.text)
  pass.nell = r.json.token
  const team = Number(db.prepare("INSERT INTO teams (slug, name, created_at) VALUES ('tenants', 'Made-up tenants', 0)").run().lastInsertRowid)
  const other = Number(db.prepare("INSERT INTO teams (slug, name, created_at) VALUES ('others', 'Made-up others', 0)").run().lastInsertRowid)
  db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES ('tenants-ab12', 'Made-up tenants', ?, 'active', 0)").run(team)
  db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES ('elsewhere-cd34', 'Made-up elsewhere', ?, 'active', 0)").run(other)
  db.prepare("INSERT INTO memberships (team_id, person_id, role, added_at) VALUES (?, ?, 'viewer', 0)").run(team, id)
})
after(() => (fd?.close(), gw?.close()))

function call(p, { method = 'POST', body, bearer, origin, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const h = { ...headers }
    if (bearer) h.authorization = `Bearer ${bearer}`
    if (origin) h.origin = origin
    if (typeof body === 'string' && !h['content-type']) h['content-type'] = 'application/json'
    const data = body === undefined ? null : Buffer.from(body)
    h['content-length'] = String(data?.length ?? 0)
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
    req.end(data ?? undefined)
  })
}
const ask = (slug, body, bearer = pass.nell) => call(`/api/device/w/${slug}/api/page-ai`, { body: JSON.stringify(body), bearer, headers: { 'content-type': 'text/plain' } })

test('no pass: refused; another person’s project: 404; nothing reaches the model', async () => {
  assert.equal((await ask('tenants-ab12', { prompt: 'hi' }, null)).status, 401)
  assert.equal((await ask('elsewhere-cd34', { prompt: 'hi' })).status, 404)
  assert.equal(asked.length, 0)
})

test('a member (a viewer too) gets the model’s answer, as the pages caller, counted for the project; the caps refuse in the page’s words', async () => {
  const r = await ask('tenants-ab12', { system: 'Answer briefly.', prompt: 'Dear tenant, the rent goes up on March 1.' })
  assert.equal(r.status, 200, r.text)
  assert.deepEqual(r.json, { text: 'A made-up summary.' })
  assert.equal(asked.length, 1)
  assert.equal(asked[0].path, '/v1/chat/completions')
  assert.equal(asked[0].body.model, 'general')
  assert.match(asked[0].auth, /^Bearer [0-9a-f]{48}$/)
  const long = await ask('tenants-ab12', { prompt: 'x'.repeat(13_000) })
  assert.equal(long.status, 413)
  assert.match(long.json.message, /too long/)
  assert.equal((await ask('tenants-ab12', { prompt: 'again' })).status, 200)
  // The project's cap (2 a day here) holds for the apps as for the preview.
  const over = await ask('tenants-ab12', { prompt: 'a third time' })
  assert.equal(over.status, 429)
  assert.equal(over.json.message, 'This page has reached today’s limit of AI answers. Try again tomorrow.')
  assert.equal(asked.length, 2)
})
