// Apps with their own address (OLA-576): a page Ola made, opened at https://<project>.ola-app.cx/<path>.
//
// Why a second registrable domain. Under /v/<grant>/ on app.ola.cx (views.mjs) a page has an opaque
// origin: no cookies, no storage, so an app can keep no one signed in and remember nothing. Giving it
// a real origin under ola.cx would make it the same site as app.ola.cx, where the person's Ola
// sign-in lives (SameSite cookies would be sent to and from it). ola-app.cx is another site: the
// person's Ola cookie (__Host-, SameSite=Strict) never goes to it or with any request it starts,
// /api and /oc refuse every cross-site request, and app.ola.cx sends no CORS headers, so nothing
// there can read or act on app.ola.cx as the person. Each project has its own host, so its storage
// and cookies are its own origin's.
//
// How a person gets in. Open on app.ola.cx (a signed-in member) answers a 303 to
// `https://<project>.ola-app.cx/_ola/enter?t=<link>`: a link signed with a key only this process
// holds, good for 60 seconds, once, from the address that asked (a Mac or iPhone's link: any), for that one project. /_ola/enter
// checks it and sets the access cookie on that host alone (__Host-olaapp: HttpOnly, Secure,
// SameSite=Lax, Path=/, no Domain), signed the same way and tied to the person's Ola session (or
// their signed-in Mac): sign-out, the session's end, removal from the team or a closed project end
// it at the next request. Then a page of ours with no script moves on to the app's own address
// (a meta refresh, so the request that follows is same-origin). Anyone else gets a plain sentence
// and a link to sign in at app.ola.cx.
//
// Another project's pages are the same site as this one (both under ola-app.cx), so a request
// started by any other page (Sec-Fetch-Site other than same-origin or none) is refused before the
// cookie is looked at; a navigation from elsewhere gets the "open it from Ola" page.
//
// Cookies an app sets. The front desk rewrites each Set-Cookie from an app's server to a __Host-
// cookie of its own host (Secure, Path=/, no Domain): one with a Domain wider than the host, or with
// the access cookie's name, is dropped. On the way in only __Host- cookies reach the app (without the
// prefix), and never the access cookie. So a cookie another project's page writes for all of
// ola-app.cx (document.cookie with Domain=ola-app.cx, which a browser allows) never reaches this app's
// server, and no app can overwrite the access cookie.
//
// What is served. A file of the project, read from its sealed computer (ola-get, as Open does): the
// path is the file's path in the project. A folder at the top of the project with a `server.py`
// is an app with a server: what is not a file there (and every request but GET and HEAD) goes to
// that server, run inside the project's sealed computer (no network) as the agent's user, with PORT
// and DATA_DIR (<folder>/.data) in its environment, started on the first request and stopped with
// the project, or when Open is pressed on it again (so the newest code runs). The request reaches it
// over `container exec ... socat` to its port on the VM's loopback, as the desk reaches opencode; it
// sees the path without the folder's name in front (/<folder>/api/save arrives as /api/save).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { spawn } from 'node:child_process'
import { Duplex } from 'node:stream'
import http from 'node:http'
import { audit, nameRef } from './db.mjs'
import { CONTAINER, names } from '../workspace/ws.mjs'
import { VIEW_TYPES } from './views.mjs'

export const ACCESS_COOKIE = '__Host-olaapp'
export const ENTER_PATH = '/_ola/enter'
const SLUG = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/
const LINK_MS = 60_000
const ACCESS_S = 7 * 24 * 3600
const FIRST_PORT = 4300
const SERVERS_PER_PROJECT = 4
const AT_ONCE = 8 // execs at once per project (files and requests to its server)
const MAX_BYTES = 32 * 1024 * 1024
const SERVER_FILE = 'server.py'
export const SERVER_START_MS = 15_000

/**
 * OLA_FD_APP_DOMAIN: the apps' domain (ola-app.cx; for a rehearsal on http://localhost, a name under
 * .localhost such as ola-app.localhost). Null when unset: Open stays as it was (views.mjs).
 */
export function appDomainConfig(env, origin) {
  const domain = env.OLA_FD_APP_DOMAIN
  if (!domain) return null
  const o = new URL(origin)
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) throw new Error('OLA_FD_APP_DOMAIN must be a lower-case domain, like ola-app.cx')
  const local = o.protocol === 'http:'
  if (local !== domain.endsWith('.localhost')) throw new Error('OLA_FD_APP_DOMAIN is under .localhost exactly when OLA_FD_ORIGIN is http://localhost')
  // Not the app's own site: neither under the origin's registrable name nor above it.
  const site = o.hostname.split('.').slice(-2).join('.')
  if (local ? domain.split('.').length < 2 || o.hostname.endsWith(`.${domain}`) : domain === site || domain.endsWith(`.${site}`) || o.hostname.endsWith(`.${domain}`)) throw new Error(`OLA_FD_APP_DOMAIN must be another site than ${o.hostname}`)
  return { domain, scheme: o.protocol, port: o.port }
}

/** The host (with the origin's port, when it has one) of a project's apps. */
export const appHost = (app, slug) => `${slug}.${app.domain}${app.port ? `:${app.port}` : ''}`
export const appOrigin = (app, slug) => `${app.scheme}//${appHost(app, slug)}`
/** A Host header: undefined when it is not under the apps' domain, null when it is but names no project, else the project. */
export function slugOfHost(app, host) {
  if (!app || typeof host !== 'string') return undefined
  const m = /^([^:]*)(?::(\d{1,5}))?$/.exec(host.toLowerCase())
  const name = m?.[1] ?? ''
  if (name !== app.domain && !name.endsWith(`.${app.domain}`)) return undefined
  if ((m[2] ?? '') !== app.port) return null
  const slug = name.slice(0, -app.domain.length - 1)
  return SLUG.test(slug) ? slug : null
}

// ---------------------------------------------------------------- signed values
const b64 = (s) => Buffer.from(JSON.stringify(s)).toString('base64url')
export function sign(key, kind, body) {
  const payload = b64(body)
  return `${payload}.${createHmac('sha256', key).update(`${kind}\0${payload}`).digest('base64url')}`
}
export function unsign(key, kind, value) {
  if (typeof value !== 'string' || value.length > 1024) return null
  const [payload, mac, extra] = value.split('.')
  if (!payload || !mac || extra !== undefined) return null
  const want = createHmac('sha256', key).update(`${kind}\0${payload}`).digest()
  const got = Buffer.from(mac, 'base64url')
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null
  try {
    const v = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------- cookies
/**
 * One Set-Cookie line from an app's server, as the browser gets it: renamed to __Host-<name>,
 * Secure, Path=/, no Domain. Null (dropped) for a Domain wider than `host`, our own cookie's name,
 * or a line that is not a cookie.
 */
export function rewriteSetCookie(line, host) {
  if (typeof line !== 'string' || line.length > 4096) return null
  const [pair, ...attrs] = line.split(';')
  const eq = pair.indexOf('=')
  const name = eq > 0 ? pair.slice(0, eq).trim() : ''
  if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/.test(name)) return null
  const bare = name.replace(/^__(Host|Secure)-/i, '')
  if (!bare || `__Host-${bare}`.toLowerCase() === ACCESS_COOKIE.toLowerCase()) return null
  const hostname = host.replace(/:\d+$/, '').toLowerCase()
  const keep = []
  for (const a of attrs) {
    const k = a.split('=')[0].trim().toLowerCase()
    if (k === 'domain') {
      const d = a.slice(a.indexOf('=') + 1).trim().replace(/^\./, '').toLowerCase()
      if (d !== hostname) return null
      continue
    }
    if (k === 'path' || k === 'secure' || k === 'partitioned' || !k) continue
    if (['expires', 'max-age', 'httponly', 'samesite'].includes(k)) keep.push(a.trim())
  }
  return [`__Host-${bare}=${pair.slice(eq + 1).trim()}`, 'Path=/', 'Secure', ...keep].join('; ')
}
/** The Cookie header an app's server gets: its own __Host- cookies, without the prefix; never ours. */
export function cookiesForApp(header) {
  if (typeof header !== 'string') return ''
  const out = []
  for (const part of header.split(';')) {
    const p = part.trim()
    const eq = p.indexOf('=')
    if (eq <= 0) continue
    const name = p.slice(0, eq)
    if (name === ACCESS_COOKIE || !name.startsWith('__Host-') || name.length === 7) continue
    out.push(`${name.slice(7)}=${p.slice(eq + 1)}`)
  }
  return out.join('; ')
}
const accessOf = (header) => {
  for (const part of String(header ?? '').split(';')) {
    const p = part.trim()
    if (p.startsWith(`${ACCESS_COOKIE}=`)) return p.slice(ACCESS_COOKIE.length + 1)
  }
  return null
}

// ---------------------------------------------------------------- headers and pages
export const APP_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "frame-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ')
const OUR_CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
function headers(res, https) {
  if (https) res.setHeader('strict-transport-security', 'max-age=63072000')
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('referrer-policy', 'same-origin')
  res.setHeader('x-frame-options', 'SAMEORIGIN')
  res.setHeader('cross-origin-opener-policy', 'same-origin')
  res.setHeader('cross-origin-resource-policy', 'same-origin')
  res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=(), usb=(), payment=(), interest-cohort=()')
  res.setHeader('content-security-policy', APP_CSP)
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const page = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>${esc(title)}</title>
<style>body{margin:0;padding:48px 20px;background:#f7f0e3;color:#1d1a16;font:18px/1.5 ui-sans-serif,system-ui,-apple-system,sans-serif}main{max-width:560px;margin:0 auto}a{color:#25407a;font-weight:600}</style></head>
<body><main>${body}</main></body></html>
`
function send(res, status, html, extra = {}) {
  if (res.headersSent) return res.destroy()
  const req = res.req
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': OUR_CSP, ...(req && !req.complete ? { connection: 'close' } : {}), ...extra })
  res.end(req?.method === 'HEAD' ? undefined : html)
}

export function makeAppDomain({ app, origin, key, db, keys, auth, devices, membership, workspaces, clientOf, log = () => {}, pageAi = null, pageSearch = null, exec = (args, opts) => spawn(CONTAINER, args, opts), now = () => Date.now() }) {
  if (!app) throw new Error('appdomain: no apps domain set')
  if (!Buffer.isBuffer(key) || key.length < 32) throw new Error('appdomain: a key of 32 bytes is required')
  const https = app.scheme === 'https:'
  const used = new Map() // link nonce -> its expiry (each link works once)
  const servers = new Map() // `${slug}/${folder}` -> { port, child, ready }
  const hasServer = new Map() // `${slug}/${folder}` -> { yes, at }
  const lines = new Map() // slug -> { n, waiting }

  const SIGN_IN = `${origin}/`
  const refused = (res, why) =>
    send(res, 403, page('Open it from Ola', `<p>${esc(why)}</p><p>This app belongs to a project in Ola. Only the people in that project can open it: sign in at <a href="${esc(SIGN_IN)}">${esc(new URL(origin).host)}</a>, go to the project and press Open on it there.</p>`))

  // -------------------------------------------------------------- who: a session, or a signed-in device
  // A session's id is the digest of its cookie (a Buffer in auth.mjs): carried as base64url.
  const whoOf = (sess) => (sess.device ? { k: 'd', i: sess.device.id, x: sess.device.passExp } : Buffer.isBuffer(sess.id) ? { k: 's', b: sess.id.toString('base64url') } : { k: 's', i: sess.id })
  const whoValid = (w) => (w.k === 's' ? (typeof w.b === 'string' ? auth.stillValid({ id: Buffer.from(w.b, 'base64url') }) : typeof w.i === 'string' && auth.stillValid({ id: w.i })) : w.k === 'd' && !!devices && devices.stillValid({ id: w.i, passExp: w.x }))
  /** The person's project, if they may still open its apps. */
  function allowed(v, slug) {
    if (!v || v.s !== slug || !Number.isSafeInteger(v.e) || v.e < now() || !whoValid(v.w ?? {})) return null
    const ws = membership(v.p, slug)
    return ws && ws.status === 'active' ? ws : null
  }

  /** The address Open sends a signed-in member to (a 303 from app.ola.cx or a URL a Mac opens). */
  function link(req, sess, ws, rel) {
    // Open again on an app with a server: its server starts again with the newest code.
    const folder = rel.split('/')[0]
    if (rel.includes('/')) stopServer(ws.slug, folder)
    // A link a signed-in Mac or iPhone asked for (OLA-579) is opened by the device's browser, which may
    // reach us from another address than the app did (Safari's iCloud Private Relay, IPv4 beside IPv6):
    // it is tied to no address (a: null). It is still once, 60 seconds, that project, that person, and
    // only that device's sign-in keeps the cookie it sets valid; the app hands it straight to the browser.
    const t = sign(key, 'link', { s: ws.slug, p: sess.personId, w: whoOf(sess), r: rel, a: sess.device ? null : clientOf(req), n: randomBytes(12).toString('base64url'), e: now() + LINK_MS })
    audit(db, { actor: sess.personId, action: 'page_opened', workspace: ws.id, nameRef: nameRef(keys, ws.id, rel) })
    return `${appOrigin(app, ws.slug)}${ENTER_PATH}?t=${t}`
  }

  function enter(req, res, slug, url) {
    const v = unsign(key, 'link', url.searchParams.get('t'))
    for (const [n, e] of used) if (e < now()) used.delete(n)
    if (!v || typeof v.n !== 'string' || used.has(v.n) || (v.a === null ? v.w?.k !== 'd' : v.a !== clientOf(req)) || typeof v.r !== 'string' || !workspaces.validRel(v.r) || !allowed(v, slug)) return refused(res, 'This link has run out or is not yours.')
    used.set(v.n, v.e)
    const access = sign(key, 'access', { s: slug, p: v.p, w: v.w, e: now() + ACCESS_S * 1000 })
    const to = `/${v.r.split('/').map(encodeURIComponent).join('/')}`
    send(res, 200, page('Opening…', `<p>Opening <a href="${esc(to)}">${esc(v.r.split('/').pop())}</a>…</p>`).replace('<title>', `<meta http-equiv="refresh" content="0;url=${esc(to)}"><title>`), {
      'set-cookie': `${ACCESS_COOKIE}=${access}; Path=/; Max-Age=${ACCESS_S}; HttpOnly; Secure; SameSite=Lax`,
    })
  }

  // -------------------------------------------------------------- one exec at a time per slot
  async function turn(slug) {
    const l = lines.get(slug) ?? lines.set(slug, { n: 0, waiting: [] }).get(slug)
    if (l.n < AT_ONCE) return l.n++, () => release(slug)
    if (l.waiting.length >= 64) return null
    return new Promise((resolve) => {
      const w = { go: () => (clearTimeout(t), l.n++, resolve(() => release(slug))) }
      const t = setTimeout(() => (l.waiting.splice(l.waiting.indexOf(w), 1), resolve(null)), 20_000)
      l.waiting.push(w)
    })
  }
  function release(slug) {
    const l = lines.get(slug)
    l.n--
    l.waiting.shift()?.go()
    if (!l.n && !l.waiting.length) lines.delete(slug)
  }

  // -------------------------------------------------------------- an app's server, in the VM
  // The wrapper the VM runs: starts server.py, says "ready" once its port takes connections, and
  // stops it when its input closes (the front desk let go, or the exec ended with the project).
  const WRAPPER = [
    'import os,sys,socket,subprocess,threading,time',
    "os.makedirs(os.environ['DATA_DIR'],exist_ok=True)",
    `p=subprocess.Popen([sys.executable,'${SERVER_FILE}'],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)`,
    'def watch():',
    '  sys.stdin.read()',
    '  p.terminate()',
    '  try: p.wait(5)',
    '  except Exception: p.kill()',
    '  os._exit(0)',
    'threading.Thread(target=watch,daemon=True).start()',
    "port=int(os.environ['PORT'])",
    `for _ in range(${Math.round(SERVER_START_MS / 100)}):`,
    "  if p.poll() is not None: print('exited',flush=True); os._exit(1)",
    '  try:',
    "    socket.create_connection(('127.0.0.1',port),0.2).close(); print('ready',flush=True); break",
    '  except OSError: time.sleep(0.1)',
    "else: print('slow',flush=True); p.kill(); os._exit(1)",
    'p.wait()',
    "print('exited',flush=True)",
    'os._exit(1)',
  ].join('\n')

  function stopServer(slug, folder) {
    const s = servers.get(`${slug}/${folder}`)
    if (!s) return
    servers.delete(`${slug}/${folder}`)
    s.child.stdin.end()
    setTimeout(() => s.child.kill('SIGKILL'), 5000).unref()
  }
  async function serverFor(slug, folder) {
    const k = `${slug}/${folder}`
    if (servers.has(k)) return servers.get(k).ready
    const taken = new Set([...servers].filter(([kk]) => kk.startsWith(`${slug}/`)).map(([, s]) => s.port))
    if (taken.size >= SERVERS_PER_PROJECT) return 'full'
    let port = FIRST_PORT
    while (taken.has(port)) port++
    const child = exec(['exec', '-i', '--user', '1000:1000', '-w', `/work/${folder}`, '-e', `PORT=${port}`, '-e', `DATA_DIR=/work/${folder}/.data`, names(slug).container, 'python3', '-c', WRAPPER], { stdio: ['pipe', 'pipe', 'ignore'] })
    child.stdin.on('error', () => {})
    const s = { port, child }
    s.ready = new Promise((resolve) => {
      let out = ''
      const t = setTimeout(() => resolve(false), SERVER_START_MS + 10_000)
      child.stdout.on('data', (d) => {
        out += d
        if (out.includes('ready')) clearTimeout(t), resolve(true)
        else if (/exited|slow/.test(out)) clearTimeout(t), resolve(false)
      })
      child.on('error', () => (clearTimeout(t), resolve(false)))
      child.on('close', () => {
        clearTimeout(t)
        resolve(false)
        if (servers.get(k) === s) servers.delete(k), log(`${slug}: the server of ${folder}/ stopped`)
      })
    })
    servers.set(k, s)
    const ok = await s.ready
    if (!ok) stopServer(slug, folder)
    else log(`${slug}: the server of ${folder}/ started on port ${port}`)
    return ok
  }
  async function folderHasServer(slug, folder) {
    const k = `${slug}/${folder}`
    const c = hasServer.get(k)
    if (c && now() - c.at < 5000) return c.yes
    const f = await workspaces.getStream(slug, `${folder}/${SERVER_FILE}`)
    f?.kill()
    hasServer.set(k, { yes: !!f, at: now() })
    if (hasServer.size > 2000) hasServer.delete(hasServer.keys().next().value)
    return !!f
  }

  // A request to an app's server: one `socat` exec to its port, HTTP/1.1 over it, cookies rewritten.
  const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'te', 'trailer', 'upgrade', 'proxy-authorization', 'proxy-authenticate', 'host', 'cookie'])
  function forward(req, res, slug, port, host, path) {
    return new Promise((resolve) => {
      const child = exec(['exec', '-i', names(slug).container, 'socat', '-t', '60', 'STDIO', `TCP:127.0.0.1:${port}`], { stdio: ['pipe', 'pipe', 'ignore'] })
      child.stdin.on('error', () => {})
      const sock = Duplex.from({ readable: child.stdout, writable: child.stdin })
      sock.on('error', () => {})
      const h = {}
      for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k) && !k.startsWith('x-ola-')) h[k] = v
      h.host = host
      const c = cookiesForApp(req.headers.cookie)
      if (c) h.cookie = c
      h.connection = 'close'
      if (req.headers['transfer-encoding'] !== undefined) h['transfer-encoding'] = 'chunked'
      const done = () => (child.kill('SIGKILL'), resolve())
      const up = http.request({ createConnection: () => sock, method: req.method, path, headers: h, timeout: 60_000 }, (r) => {
        const out = {}
        for (const [k, v] of Object.entries(r.headers)) if (!HOP.has(k) && k !== 'set-cookie' && k !== 'content-security-policy' && !k.startsWith('x-frame') && k !== 'strict-transport-security') out[k] = v
        const cookies = (r.headers['set-cookie'] ?? []).map((l) => rewriteSetCookie(l, host)).filter(Boolean)
        if (cookies.length) out['set-cookie'] = cookies
        res.writeHead(r.statusCode, out)
        r.pipe(res)
        r.on('end', done)
        r.on('error', () => (res.destroy(), done()))
      })
      up.on('timeout', () => up.destroy())
      up.on('error', () => {
        if (!res.headersSent) send(res, 502, page('The app did not answer', '<p>The app’s server did not answer. Reload the page in a moment; if it keeps happening, ask Ola to look at the app’s server.</p>'))
        else res.destroy()
        done()
      })
      res.on('close', () => (up.destroy(), done()))
      req.pipe(up)
    })
  }

  // A file of the project, as Open reads it (ola-get in the VM). false when it is not a file there.
  async function file(req, res, slug, rel) {
    const gone = new AbortController()
    res.on('close', () => gone.abort())
    const f = await workspaces.getStream(slug, rel, { signal: gone.signal })
    if (!f) return false
    if (res.destroyed) return f.kill(), true
    if (f.size > MAX_BYTES) return f.kill(), send(res, 413, page('Too large', '<p>That file is too large to show here.</p>')), true
    const ext = rel.includes('.') ? rel.slice(rel.lastIndexOf('.') + 1).toLowerCase() : ''
    res.writeHead(200, { 'content-type': VIEW_TYPES[ext] ?? 'application/octet-stream', 'content-length': String(f.size), 'cache-control': 'no-store' })
    if (req.method === 'HEAD') return f.kill(), res.end(), true
    let sent = 0
    let mark = 0
    const slow = setInterval(() => (sent - mark < 32 * 1024 ? res.destroy() : (mark = sent)), Number(process.env.OLA_FD_SLOW_MS) || 30_000)
    try {
      for await (const c of f.stream) {
        sent += c.length
        if (!res.write(c) && !res.destroyed) await new Promise((r) => (res.once('drain', r), res.once('close', r)))
        if (res.destroyed) break
      }
      res.end()
    } catch {
      res.destroy()
    } finally {
      clearInterval(slow)
      f.kill()
    }
    return true
  }

  /** Every request whose Host is a project under the apps' domain. */
  async function handle(req, res, slug) {
    headers(res, https)
    if (!slug) return send(res, 404, page('Not here', '<p>There is nothing at this address.</p>'))
    const url = new URL(req.url ?? '/', appOrigin(app, slug))
    const p = url.pathname
    const site = req.headers['sec-fetch-site']
    const nav = req.headers['sec-fetch-mode'] === 'navigate'
    if (p === ENTER_PATH) return req.method === 'GET' ? enter(req, res, slug, url) : send(res, 405, page('Not here', '<p>Only opening is possible here.</p>'))
    if (p.startsWith('/_ola/')) return send(res, 404, page('Not here', '<p>There is nothing at this address.</p>'))
    // Started by another page (another project's app is the same site): refused before the cookie.
    if (site && site !== 'same-origin' && site !== 'none') return nav && req.method === 'GET' ? refused(res, 'This app opens only from Ola.') : send(res, 403, page('Refused', '<p>Refused: this request came from another page.</p>'))
    const ws = allowed(unsign(key, 'access', accessOf(req.headers.cookie)), slug)
    if (!ws) return refused(res, 'You are not signed in to this app, or your Ola sign-in has ended.')
    // A page's AI address (pageai.mjs): answered here, the project's computer is not needed for it.
    if (pageAi && pageAi.isAiPath(p)) return pageAi.handle(req, res, { key: slug, address: clientOf(req) })
    // Its web search address (pagesearch.mjs), the same way.
    if (pageSearch && pageSearch.isSearchPath(p)) return pageSearch.handle(req, res, { key: slug, address: clientOf(req) })
    let rel
    try {
      rel = decodeURIComponent(p.slice(1))
    } catch {
      return send(res, 404, page('Not here', '<p>That is not here.</p>'))
    }
    if (rel === '' || rel.endsWith('/')) rel += 'index.html'
    const folder = rel.includes('/') ? rel.split('/')[0] : null
    const read = req.method === 'GET' || req.method === 'HEAD'
    // A hidden name (an app's .data, opencode's own files) is never served nor passed to a server.
    if (rel.split('/').some((x) => x.startsWith('.'))) return send(res, 404, page('Not here', '<p>That is not here.</p>'))
    const done = await turn(slug)
    if (!done) return send(res, 503, page('Busy', '<p>Ola’s computer is busy. Reload the page in a moment.</p>'))
    if (res.destroyed) return done()
    const busy = workspaces.holdBusy(slug)
    try {
      await workspaces.ensureRunning(slug)
      if (read && workspaces.validRel(rel) && (await file(req, res, slug, rel))) return
      // A page in an app's folder that calls its server from the top (/api/save instead of api/save,
      // as models often write it): what is neither a file nor under an app's folder goes to the server
      // of the folder the calling page is in (its same-origin Referer), with the path unchanged.
      let target = folder && SLUG_FOLDER.test(folder) && (await folderHasServer(slug, folder)) ? folder : null
      let whole = false
      if (!target) {
        const from = refererFolder(req.headers.referer, appOrigin(app, slug))
        if (from && from !== folder && SLUG_FOLDER.test(from) && (await folderHasServer(slug, from))) (target = from), (whole = true)
      }
      if (target) {
        const folder = target
        const ok = await serverFor(slug, folder)
        if (ok === 'full') return send(res, 503, page('Too many apps', `<p>This project already runs the servers of ${SERVERS_PER_PROJECT} apps. Open one of them again later.</p>`))
        if (!ok) return send(res, 502, page('The app did not start', '<p>The app’s server did not start. Ask Ola to look at its server.py.</p>'))
        const s = servers.get(`${slug}/${folder}`)
        if (!s) return send(res, 502, page('The app did not start', '<p>The app’s server stopped. Reload the page.</p>'))
        // The path without the folder in front: /<folder>/api/save arrives as /api/save.
        const rest = whole ? p : p.indexOf('/', 1) > 0 ? p.slice(p.indexOf('/', 1)) : '/'
        return await forward(req, res, slug, s.port, appHost(app, slug), `${rest}${url.search}`)
      }
      return send(res, read ? 404 : 405, page('Not here', read ? '<p>That is not here.</p>' : '<p>This app has no server, so it can only be read.</p>'))
    } finally {
      busy()
      done()
    }
  }

  return {
    link,
    handle,
    /** GET /api/open for a page, with the apps' domain on: a 303 to the page's own address. */
    open(req, res, sess, url) {
      const ws = membership(sess.personId, url.searchParams.get('w'))
      const rel = url.searchParams.get('path') ?? ''
      if (!ws || !workspaces.validRel(rel) || rel.split('/').some((x) => x.startsWith('.'))) return send(res, 404, page('Not here', '<p>That file is not here, or it is not yours to open.</p>'))
      if (ws.status !== 'active') return send(res, 423, page('Closed', '<p>This project is closed for now. Your files are kept.</p>'))
      res.writeHead(303, { location: link(req, sess, ws, rel), 'cache-control': 'no-store' })
      res.end()
    },
    servers: () => [...servers].map(([k, s]) => ({ app: k, port: s.port })),
    stopServer,
    close: () => [...servers.keys()].forEach((k) => stopServer(...k.split('/'))),
  }
}
// The top folder of the page that made a request, from its Referer, when that page is on this app's
// own address; else null.
export function refererFolder(referer, origin) {
  if (!referer) return null
  try {
    const r = new URL(referer)
    if (r.origin !== origin) return null
    const parts = decodeURIComponent(r.pathname).split('/').filter(Boolean)
    return parts.length > 1 || (parts.length === 1 && r.pathname.endsWith('/')) ? parts[0] : null
  } catch {
    return null
  }
}
// A folder that may hold an app with a server: a plain name, as the project's files have.
const SLUG_FOLDER = /^[A-Za-z0-9][A-Za-z0-9 ._()+,-]{0,199}$/
