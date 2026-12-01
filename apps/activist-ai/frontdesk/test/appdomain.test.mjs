// Apps with their own address (OLA-576) without a VM: node --test frontdesk/test/appdomain.test.mjs.
// The host routing, the access link (made, used, used twice, expired, another project's, a person
// not in the project), the access cookie, requests started by another page, and the cookie rule for
// an app's server (reached here through a stand-in for `container exec ... socat`). The end-to-end
// proof with a real VM and Chromium is in ../check.mjs ("apps with their own address").
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import http from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { test } from 'node:test'
import { loadKeys } from '../db.mjs'
import { ACCESS_COOKIE, appDomainConfig, cookiesForApp, makeAppDomain, rewriteSetCookie, slugOfHost } from '../appdomain.mjs'

const ORIGIN = 'https://app.ola.cx'
const APP = appDomainConfig({ OLA_FD_APP_DOMAIN: 'ola-app.cx' }, ORIGIN)

test('the apps domain is another site, and a host names one project', () => {
  assert.deepEqual(APP, { domain: 'ola-app.cx', scheme: 'https:', port: '' })
  assert.equal(appDomainConfig({}, ORIGIN), null)
  for (const d of ['ola.cx', 'apps.ola.cx', 'cx', 'Ola-App.cx', 'ola-app.localhost']) assert.throws(() => appDomainConfig({ OLA_FD_APP_DOMAIN: d }, ORIGIN), undefined, d)
  assert.throws(() => appDomainConfig({ OLA_FD_APP_DOMAIN: 'ola-app.cx' }, 'http://localhost:4790'))
  assert.deepEqual(appDomainConfig({ OLA_FD_APP_DOMAIN: 'ola-app.localhost' }, 'http://localhost:4790'), { domain: 'ola-app.localhost', scheme: 'http:', port: '4790' })
  assert.equal(slugOfHost(APP, 'journal-1.ola-app.cx'), 'journal-1')
  assert.equal(slugOfHost(APP, 'JOURNAL-1.ola-app.cx'), 'journal-1')
  assert.equal(slugOfHost(APP, 'app.ola.cx'), undefined)
  assert.equal(slugOfHost(APP, 'evil-ola-app.cx'), undefined)
  assert.equal(slugOfHost(null, 'x.ola-app.cx'), undefined)
  for (const h of ['ola-app.cx', 'a.b.ola-app.cx', 'x.ola-app.cx:8443', '-ab.ola-app.cx', 'a_b.ola-app.cx']) assert.equal(slugOfHost(APP, h), null, h)
  const local = appDomainConfig({ OLA_FD_APP_DOMAIN: 'ola-app.localhost' }, 'http://localhost:4790')
  assert.equal(slugOfHost(local, 'fd-a.ola-app.localhost:4790'), 'fd-a')
  assert.equal(slugOfHost(local, 'fd-a.ola-app.localhost'), null)
})

test('the cookie rule: an app’s cookies become __Host- cookies of its own host; wider ones and ours are dropped', () => {
  const H = 'journal.ola-app.cx'
  assert.equal(rewriteSetCookie('sid=abc; HttpOnly; SameSite=Lax; Max-Age=60', H), '__Host-sid=abc; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=60')
  assert.equal(rewriteSetCookie('sid=abc; Path=/app; Domain=journal.ola-app.cx', H), '__Host-sid=abc; Path=/; Secure')
  assert.equal(rewriteSetCookie('sid=abc; Domain=ola-app.cx', H), null)
  assert.equal(rewriteSetCookie('sid=abc; Domain=.ola-app.cx', H), null)
  assert.equal(rewriteSetCookie('sid=abc; Domain=other.ola-app.cx', H), null)
  assert.equal(rewriteSetCookie(`${ACCESS_COOKIE}=forged`, H), null)
  assert.equal(rewriteSetCookie('olaapp=forged', H), null)
  assert.equal(rewriteSetCookie('__Secure-OLAAPP=forged', H), null)
  assert.equal(rewriteSetCookie('no equals sign', H), null)
  assert.equal(cookiesForApp(`${ACCESS_COOKIE}=secret; __Host-sid=abc; sid=tossed; other=x; __Host-n=1`), 'sid=abc; n=1')
  assert.equal(cookiesForApp(undefined), '')
})

// ---------------------------------------------------------------- the whole module, over HTTP
const FILES = { 'journal/index.html': '<!doctype html><p>made-up journal</p>', 'journal/server.py': 'pass', 'notes/index.html': '<p>notes</p>', 'journal/.data/users.json': '{}' }
// Session ids are Buffers, as auth.mjs makes them (the digest of the cookie).
const SESS = { alice: { id: Buffer.from('sess-alice'), personId: 7 }, bob: { id: Buffer.from('sess-bob'), personId: 8 } }
const PROJECTS = { journal: { id: 3, slug: 'journal', status: 'active', members: [7] }, other: { id: 4, slug: 'other', status: 'active', members: [7, 8] } }

async function setup() {
  let clock = Date.now()
  const valid = new Set(['sess-alice', 'sess-bob'])
  // The app's server, on this machine: answers with the cookies it got, and sets three.
  const upstream = http.createServer((q, r) => {
    let b = ''
    q.on('data', (d) => (b += d))
    q.on('end', () => {
      r.writeHead(200, { 'content-type': 'application/json', 'set-cookie': ['sid=s1; HttpOnly; SameSite=Lax', 'wide=1; Domain=ola-app.cx', `${ACCESS_COOKIE}=forged`], 'content-security-policy': "default-src *" })
      r.end(JSON.stringify({ method: q.method, url: q.url, cookie: q.headers.cookie ?? '', host: q.headers.host, body: b }))
    })
  })
  await new Promise((r) => upstream.listen(0, '127.0.0.1', r))
  const execs = []
  // `container exec`: the wrapper says ready at once; socat becomes a relay to `upstream`.
  const exec = (args) => {
    execs.push(args)
    if (args.includes('python3')) {
      const c = new EventEmitter()
      c.stdin = new PassThrough()
      c.stdout = new PassThrough()
      c.kill = () => c.emit('close')
      c.stdin.on('finish', () => c.emit('close'))
      setImmediate(() => c.stdout.write('ready\n'))
      return c
    }
    const relay = `const s=require('net').connect(${upstream.address().port},'127.0.0.1');process.stdin.pipe(s);s.pipe(process.stdout);s.on('error',()=>process.exit(1));s.on('close',()=>process.exit(0))`
    return spawn(process.execPath, ['-e', relay], { stdio: ['pipe', 'pipe', 'ignore'] })
  }
  const appdomain = makeAppDomain({
    app: APP,
    origin: ORIGIN,
    key: loadKeys(mkdtempSync(path.join(tmpdir(), 'ola-app-test-'))).app,
    db: { prepare: () => ({ run() {} }) },
    keys: { names: Buffer.alloc(32) },
    auth: { stillValid: (s) => Buffer.isBuffer(s.id) && valid.has(s.id.toString()) },
    devices: { stillValid: (d) => d.id === 'dev-mac' && d.passExp === 99 },
    membership: (personId, slug) => (PROJECTS[slug]?.members.includes(personId) ? PROJECTS[slug] : undefined),
    workspaces: {
      validRel: (rel) => typeof rel === 'string' && rel.length > 0 && !rel.includes('..'),
      ensureRunning: async () => {},
      holdBusy: () => () => {},
      getStream: async (_slug, rel) => (rel in FILES ? { size: Buffer.byteLength(FILES[rel]), stream: Readable.from([Buffer.from(FILES[rel])]), kill() {} } : null),
    },
    clientOf: (req) => req.headers['x-test-client'] ?? '127.0.0.1',
    exec,
    now: () => clock,
  })
  const server = http.createServer((req, res) => {
    const slug = slugOfHost(APP, req.headers.host)
    if (slug === undefined) return res.writeHead(421).end()
    appdomain.handle(req, res, slug).catch((e) => (res.writeHead(500), res.end(String(e))))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const port = server.address().port
  /** A request to <slug>.ola-app.cx; `site` is Sec-Fetch-Site. */
  const get = (slug, p, { cookie, client, site = 'same-origin', method = 'GET', body, mode } = {}) =>
    new Promise((resolve, reject) => {
      const headers = { host: `${slug}.ola-app.cx`, 'sec-fetch-site': site, ...(mode ? { 'sec-fetch-mode': mode } : {}), ...(cookie ? { cookie } : {}), ...(client ? { 'x-test-client': client } : {}), ...(body ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } : {}) }
      const r = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => {
        let t = ''
        res.on('data', (d) => (t += d))
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: t }))
      })
      r.on('error', reject)
      r.end(body)
    })
  /** Open, as the website's /api/open does it for a signed-in member: the link's path and query. */
  const open = (who, slug, rel, client = '127.0.0.1') => {
    const res = { status: 0, headers: {}, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); return this }, end() {} }
    appdomain.open({ headers: { 'x-test-client': client } }, res, SESS[who], new URL(`${ORIGIN}/api/open?w=${slug}&path=${encodeURIComponent(rel)}`))
    if (res.status !== 303) return { status: res.status }
    const u = new URL(res.headers.location)
    return { status: 303, host: u.host, path: `${u.pathname}${u.search}` }
  }
  /** The device route's link (GET /api/device/w/<p>/api/open-link): a signed-in Mac or iPhone, from its own address. */
  const deviceLink = (personId, slug, rel, device = { id: 'dev-mac', passExp: 99 }) => {
    const u = new URL(appdomain.link({ headers: { 'x-test-client': '198.51.100.7' } }, { personId, device }, PROJECTS[slug], rel))
    return { host: u.host, path: `${u.pathname}${u.search}` }
  }
  const cookieOf = (r) => (r.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; ')
  return { appdomain, get, open, deviceLink, cookieOf, execs, valid, tick: (ms) => (clock += ms), close: () => (appdomain.close(), server.close(), upstream.close()) }
}

test('the access link: made for a member, used once, from the address that asked, for its own project', async () => {
  const t = await setup()
  try {
    // Made: Open sends the person to the project's own host.
    const l = t.open('alice', 'journal', 'journal/index.html')
    assert.equal(l.status, 303)
    assert.equal(l.host, 'journal.ola-app.cx')
    // Not a member: no link at all.
    assert.equal(t.open('bob', 'journal', 'journal/index.html').status, 404)
    // Another project's host refuses it (and does not use it up).
    assert.equal((await t.get('other', l.path)).status, 403)
    // Another address refuses it.
    assert.equal((await t.get('journal', l.path, { client: '203.0.113.9' })).status, 403)
    // Used: the access cookie, host-only, HttpOnly, Secure, Lax; a page with no script moves on.
    const e = await t.get('journal', l.path, { site: 'cross-site', mode: 'navigate' })
    assert.equal(e.status, 200, e.text)
    const set = e.headers['set-cookie'][0]
    assert.match(set, new RegExp(`^${ACCESS_COOKIE}=[^;]+; Path=/; Max-Age=\\d+; HttpOnly; Secure; SameSite=Lax$`))
    assert.doesNotMatch(set, /domain/i)
    assert.match(e.text, /http-equiv="refresh" content="0;url=\/journal\/index.html"/)
    assert.doesNotMatch(e.headers['content-security-policy'], /script-src/)
    // Used twice: refused.
    assert.equal((await t.get('journal', l.path)).status, 403)
    const cookie = t.cookieOf(e)
    // With it: the page, under the apps' CSP (nothing but its own origin), not framable by others.
    const page = await t.get('journal', '/journal/', { cookie })
    assert.equal(page.status, 200)
    assert.equal(page.text, FILES['journal/index.html'])
    assert.match(page.headers['content-security-policy'], /connect-src 'self'/)
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'self'/)
    assert.equal(page.headers['x-frame-options'], 'SAMEORIGIN')
    // The cookie does not open another project, even one the same person is in.
    assert.equal((await t.get('other', '/notes/index.html', { cookie })).status, 403)
    // Hidden files are never served.
    assert.equal((await t.get('journal', '/journal/.data/users.json', { cookie })).status, 404)
    // A request started by another page (another project's app is the same site) is refused.
    assert.equal((await t.get('journal', '/journal/index.html', { cookie, site: 'same-site' })).status, 403)
    assert.equal((await t.get('journal', '/journal/index.html', { cookie, site: 'cross-site' })).status, 403)
    // Sign-out (the session ends) ends it at the next request.
    t.valid.delete('sess-alice')
    assert.equal((await t.get('journal', '/journal/index.html', { cookie })).status, 403)
    t.valid.add('sess-alice')
    assert.equal((await t.get('journal', '/journal/index.html', { cookie })).status, 200)
    // Removed from the team: the same.
    PROJECTS.journal.members = []
    const gone = await t.get('journal', '/journal/index.html', { cookie })
    assert.equal(gone.status, 403)
    assert.match(gone.text, /sign in at <a href="https:\/\/app.ola.cx\/">app.ola.cx<\/a>/)
    PROJECTS.journal.members = [7]
    // No cookie, a forged one: refused.
    assert.equal((await t.get('journal', '/journal/index.html')).status, 403)
    assert.equal((await t.get('journal', '/journal/index.html', { cookie: `${ACCESS_COOKIE}=${cookie.split('=')[1].slice(0, -2)}xx` })).status, 403)
  } finally {
    t.close()
  }
})

test('the access link runs out after a minute', async () => {
  const t = await setup()
  try {
    const l = t.open('alice', 'journal', 'journal/index.html')
    t.tick(61_000)
    assert.equal((await t.get('journal', l.path)).status, 403)
  } finally {
    t.close()
  }
})

test('an app with a server: what is not a file goes to it, without the folder in front; its cookies follow the rule', async () => {
  const t = await setup()
  try {
    const l = t.open('alice', 'journal', 'journal/index.html')
    const cookie = t.cookieOf(await t.get('journal', l.path))
    const r = await t.get('journal', '/journal/api/save?x=1', { cookie: `${cookie}; __Host-sid=s0; tossed=1`, method: 'POST', body: '{"text":"made-up"}' })
    assert.equal(r.status, 200, r.text)
    const got = JSON.parse(r.text)
    assert.deepEqual(got, { method: 'POST', url: '/api/save?x=1', cookie: 'sid=s0', host: 'journal.ola-app.cx', body: '{"text":"made-up"}' })
    assert.deepEqual(r.headers['set-cookie'], ['__Host-sid=s1; Path=/; Secure; HttpOnly; SameSite=Lax'])
    assert.match(r.headers['content-security-policy'], /connect-src 'self'/)
    // It runs as the agent's user, in the app's folder, with PORT and DATA_DIR, in that project's computer.
    const start = t.execs.find((a) => a.includes('python3'))
    assert.deepEqual(start.slice(0, 10), ['exec', '-i', '--user', '1000:1000', '-w', '/work/journal', '-e', 'PORT=4300', '-e', 'DATA_DIR=/work/journal/.data'])
    assert.equal(start[10], 'ola-journal')
    assert.deepEqual(t.appdomain.servers(), [{ app: 'journal/journal', port: 4300 }])
    // Open again: the server stops, so the next request runs the newest code.
    t.open('alice', 'journal', 'journal/index.html')
    assert.deepEqual(t.appdomain.servers(), [])
    // A folder without a server: only its files, and nothing can be written.
    assert.equal((await t.get('journal', '/notes/api/save', { cookie, method: 'POST', body: '{}' })).status, 405)
  } finally {
    t.close()
  }
})

test('a page in an app folder that calls /api/... from the top reaches its own folder (refererFolder)', async () => {
  const { refererFolder } = await import('../appdomain.mjs')
  const o = 'https://p.ola-app.cx'
  assert.equal(refererFolder('https://p.ola-app.cx/journal/index.html', o), 'journal')
  assert.equal(refererFolder('https://p.ola-app.cx/my%20app/', o), 'my app')
  assert.equal(refererFolder('https://p.ola-app.cx/index.html', o), null)
  assert.equal(refererFolder('https://q.ola-app.cx/journal/index.html', o), null)
  assert.equal(refererFolder(undefined, o), null)
  assert.equal(refererFolder('not a url', o), null)
})

test('a Mac or iPhone’s link (OLA-579): its browser may come from another address; still once, and the device’s sign-in keeps it', async () => {
  const t = await setup()
  try {
    // The app asked from one address; the browser (Private Relay, IPv4 beside IPv6) comes from another.
    const l = t.deviceLink(7, 'journal', 'journal/index.html')
    assert.equal(l.host, 'journal.ola-app.cx')
    const e = await t.get('journal', l.path, { client: '203.0.113.9', site: 'none', mode: 'navigate' })
    assert.equal(e.status, 200, e.text)
    const cookie = t.cookieOf(e)
    assert.equal((await t.get('journal', '/journal/index.html', { cookie, client: '203.0.113.9' })).status, 200)
    // Once.
    assert.equal((await t.get('journal', l.path, { client: '203.0.113.9' })).status, 403)
    // Runs out after a minute.
    const late = t.deviceLink(7, 'journal', 'journal/index.html')
    t.tick(61_000)
    assert.equal((await t.get('journal', late.path)).status, 403)
    // A device that is signed out (or another device's pass): no way in.
    const gone = t.deviceLink(7, 'journal', 'journal/index.html', { id: 'dev-old', passExp: 1 })
    assert.equal((await t.get('journal', gone.path)).status, 403)
    // Another project's host refuses it.
    const mine = t.deviceLink(7, 'journal', 'journal/index.html')
    assert.equal((await t.get('other', mine.path)).status, 403)
    // The website's Open is still tied to the address that asked.
    const web = t.open('alice', 'journal', 'journal/index.html', '127.0.0.1')
    assert.equal((await t.get('journal', web.path, { client: '203.0.113.9' })).status, 403)
  } finally {
    t.close()
  }
})
