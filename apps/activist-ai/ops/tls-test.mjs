// The TLS front's tests: node --test ops/tls-test.mjs (about 10 s). Each starts the real program
// (ops/tls.mjs as a child process, its settings from the environment) in front of a stub front
// desk that reads the PROXY line the way the front desk does, with certificates from a throwaway
// CA made by openssl. Needs openssl on PATH (LibreSSL or OpenSSL).
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import tls from 'node:tls'
import { fileURLToPath } from 'node:url'
import { makePass } from './pass.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const T = mkdtempSync(path.join(tmpdir(), 'ola-tls-test-'))
const NAME = 'app.ola.cx'
const PASS = 'k7Hm3Qp9Wx2Rt8Vn4Zc6'
const BASIC = `Basic ${Buffer.from(`ola:${PASS}`).toString('base64')}`
const ssl = (...a) => {
  const r = spawnSync('openssl', a, { cwd: T, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`openssl ${a[0]}: ${r.stderr}`)
}
/** A leaf for `name`, signed by the test CA, in its own folder (key.pem, cert.pem = leaf + CA). */
function leaf(dir, name) {
  mkdirSync(path.join(T, dir))
  ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', `${dir}/key.pem`)
  ssl('req', '-new', '-sha256', '-key', `${dir}/key.pem`, '-subj', `/CN=${name}`, '-out', `${dir}/csr.pem`)
  writeFileSync(path.join(T, dir, 'ext.cnf'), `subjectAltName=DNS:${name}\nextendedKeyUsage=serverAuth\n`)
  ssl('x509', '-req', '-sha256', '-in', `${dir}/csr.pem`, '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '2', '-extfile', `${dir}/ext.cnf`, '-out', `${dir}/leaf.pem`)
  writeFileSync(path.join(T, dir, 'cert.pem'), readFileSync(path.join(T, dir, 'leaf.pem'), 'utf8') + readFileSync(path.join(T, 'ca.pem'), 'utf8'))
  return new X509Certificate(readFileSync(path.join(T, dir, 'leaf.pem'))).serialNumber
}
let CA, SERIAL_A, SERIAL_B
const LIVE = path.join(T, 'current')
const swap = (dir) => (rmSync(`${LIVE}.new`, { force: true }), symlinkSync(path.join(T, dir), `${LIVE}.new`), renameSync(`${LIVE}.new`, LIVE))

// ------------------------------------------------------------------ the stub front desk
// Reads a PROXY v1 line (refusing a connection without one, as OLA_FD_PROXY_PROTOCOL=1 does), then
// serves: /who (the client address it was told), /upload (counts the body as it streams), /sse
// (an event every 200 ms until the client goes).
let stub, STUB_PORT
const stubHttp = http.createServer((req, res) => {
  const client = req.socket.olaClient ?? null
  if (req.url === '/who' || req.url === '/api/health' || req.url.startsWith('/api/device/') || req.url.startsWith('/v/') || req.url === '/.well-known/apple-app-site-association') return res.end(JSON.stringify({ client, host: req.headers.host, authorization: req.headers.authorization ?? null, pass: req.headers['x-ola-pass'] ?? null }))
  if (req.url === '/upload') {
    let n = 0
    req.on('data', (d) => (n += d.length))
    req.on('end', () => res.end(JSON.stringify({ bytes: n, client })))
    return
  }
  if (req.url === '/sse') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
    let i = 0
    const t = setInterval(() => res.write(`data: ${i++}\n\n`), 200)
    res.on('close', () => clearInterval(t))
    return
  }
  res.statusCode = 404
  res.end()
})
function startStub() {
  return new Promise((resolve) => {
    stub = net.createServer({ pauseOnConnect: true }, (sock) => {
      let head = Buffer.alloc(0)
      const onData = (d) => {
        head = Buffer.concat([head, d])
        const nl = head.indexOf('\r\n')
        if (nl < 0) return head.length > 107 && sock.destroy()
        sock.off('data', onData)
        sock.pause()
        const m = /^PROXY (TCP4|TCP6) (\S+) (\S+) (\d+) (\d+)$/.exec(head.subarray(0, nl).toString('latin1'))
        if (!m) return sock.destroy()
        sock.olaClient = m[2]
        const rest = head.subarray(nl + 2)
        if (rest.length) sock.unshift(rest)
        if (sock._handle) sock._handle._consumed = true
        stubHttp.emit('connection', sock)
        sock.resume()
      }
      sock.on('data', onData)
      sock.on('error', () => {})
      sock.resume()
    })
    stub.listen(0, '127.0.0.1', () => resolve((STUB_PORT = stub.address().port)))
  })
}

// ------------------------------------------------------------------ the program under test
const kids = []
// The gate is off by default since 2026-11-17; these tests start it switched on (OLA_TLS_GATE=1),
// so everything they prove about it holds the day it is turned back on. A key given as undefined is
// left out of the environment (to start the front with its own defaults).
function startFront(env = {}) {
  return new Promise((resolve, reject) => {
    const c = spawn(process.execPath, [path.join(HERE, 'tls.mjs')], {
      env: Object.fromEntries(Object.entries({ PATH: process.env.PATH, HOME: process.env.HOME, OLA_TLS_LISTEN: '127.0.0.1:0', OLA_TLS_UPSTREAM: `127.0.0.1:${STUB_PORT}`, OLA_TLS_CERT_DIR: LIVE, OLA_TLS_GATE: '1', OLA_TLS_GATE_PASSCODE: PASS, ...env }).filter(([, v]) => v !== undefined)),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    kids.push(c)
    let out = ''
    c.stdout.on('data', (d) => {
      out += d
      const m = /"msg":"start","listen":"127\.0\.0\.1:(\d+)"/.exec(out)
      if (m) resolve({ port: +m[1], proc: c, out: () => out })
    })
    c.stderr.on('data', (d) => (out += d))
    c.on('exit', (code) => reject(new Error(`tls.mjs exited ${code}: ${out}`)))
  })
}
/** A TLS connection to the front, after a PROXY line naming `from` (or none). */
function connect(port, { from = '100.101.102.103', proxy = true, servername = NAME, ...opts } = {}) {
  return new Promise((resolve, reject) => {
    const raw = net.connect(port, '127.0.0.1', () => {
      if (proxy) raw.write(net.isIP(from) === 6 ? `PROXY TCP6 ${from} ::1 51000 8443\r\n` : `PROXY TCP4 ${from} 100.95.51.98 51000 8443\r\n`)
      const s = tls.connect({ socket: raw, servername, ca: CA, ALPNProtocols: ['http/1.1'], ...opts })
      s.once('secureConnect', () => resolve(s))
      s.once('error', reject)
    })
    raw.once('error', reject)
  })
}
function get(port, p, { auth = `ola:${PASS}`, headers = {}, ...opts } = {}, body) {
  return connect(port, opts).then(
    (sock) =>
      new Promise((resolve, reject) => {
        const req = https.request({ host: NAME, defaultPort: 443, path: p, method: body ? 'POST' : 'GET', createConnection: () => sock, headers: { ...(body ? { 'content-length': body.length } : {}), ...(auth ? { authorization: `Basic ${Buffer.from(auth).toString('base64')}` } : {}), ...headers } }, (res) => {
          let t = ''
          res.on('data', (d) => (t += d))
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: t, serial: sock.getPeerX509Certificate()?.serialNumber, protocol: sock.getProtocol() }))
        })
        req.on('error', reject)
        req.end(body)
      }),
  )
}

before(async () => {
  ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'ca.key')
  ssl('req', '-x509', '-new', '-sha256', '-key', 'ca.key', '-subj', '/CN=Ola test CA', '-days', '2', '-out', 'ca.pem')
  CA = readFileSync(path.join(T, 'ca.pem'))
  SERIAL_A = leaf('a', NAME)
  SERIAL_B = leaf('b', NAME)
  leaf('wrong', 'other.example')
  swap('a')
  await startStub()
})
after(() => {
  for (const k of kids) k.kill('SIGKILL')
  stub?.close()
  rmSync(T, { recursive: true, force: true })
})

test('a request reaches the front desk with the client address from the relay, over TLS 1.3 by default', async () => {
  const f = await startFront()
  const r = await get(f.port, '/who', { from: '100.64.7.9' })
  assert.equal(r.status, 200)
  // The passcode got it through, and the front desk never sees it.
  assert.deepEqual(JSON.parse(r.body), { client: '100.64.7.9', host: NAME, authorization: null, pass: null })
  assert.equal(r.serial, SERIAL_A)
  assert.equal(r.protocol, 'TLSv1.3')
  const r6 = await get(f.port, '/who', { from: 'fd7a:115c:a1e0::1' })
  assert.equal(JSON.parse(r6.body).client, 'fd7a:115c:a1e0::1')
  // TLS 1.2 with a modern cipher works.
  const r12 = await get(f.port, '/who', { maxVersion: 'TLSv1.2' })
  assert.equal(r12.status, 200)
  assert.equal(r12.protocol, 'TLSv1.2')
})

test('without OLA_TLS_PROXY_IN the client is the socket peer', async () => {
  const f = await startFront({ OLA_TLS_PROXY_IN: '0' })
  const r = await get(f.port, '/who', { proxy: false })
  assert.equal(JSON.parse(r.body).client, '127.0.0.1')
})

test('server-sent events arrive as they are written, not when the stream ends', async () => {
  const f = await startFront()
  const sock = await connect(f.port)
  const times = []
  await new Promise((resolve, reject) => {
    const t0 = Date.now()
    const req = https.request({ host: NAME, defaultPort: 443, path: '/sse', createConnection: () => sock, headers: { authorization: BASIC } }, (res) => {
      res.on('data', (d) => {
        for (const _ of String(d).match(/data: /g) ?? []) times.push(Date.now() - t0)
        if (times.length >= 4) (req.destroy(), resolve())
      })
    })
    req.on('error', (e) => (times.length >= 4 ? resolve() : reject(e)))
    req.end()
  })
  assert.ok(times[0] < 600, `first event after ${times[0]} ms`)
  assert.ok(times[3] - times[0] >= 450, `events came in a burst: ${times}`)
})

test('a 20 MB upload passes, streamed', async () => {
  const f = await startFront()
  const body = Buffer.alloc(20 * 1024 * 1024, 7)
  const r = await get(f.port, '/upload', {}, body)
  assert.equal(r.status, 200)
  assert.equal(JSON.parse(r.body).bytes, body.length)
})

test('refused: plain HTTP, TLS 1.1, no PROXY line, a malformed one, another server name', async () => {
  const f = await startFront()
  // Plain HTTP after a good PROXY line: no HTTP answer of any kind, the connection is closed.
  const plain = await new Promise((resolve) => {
    const s = net.connect(f.port, '127.0.0.1', () => s.write(`PROXY TCP4 100.64.0.2 100.95.51.98 1 8443\r\nGET /who HTTP/1.1\r\nHost: ${NAME}\r\n\r\n`))
    let got = ''
    s.on('data', (d) => (got += d.toString('latin1')))
    s.on('close', () => resolve(got))
    s.on('error', () => {})
  })
  assert.ok(!plain.includes('HTTP/'), `plain HTTP was answered: ${plain.slice(0, 40)}`)
  // TLS 1.1: the client offers only 1.1 (and 1.0); the server must answer with an alert.
  const old = await connect(f.port, { minVersion: 'TLSv1', maxVersion: 'TLSv1.1', ciphers: 'DEFAULT@SECLEVEL=0' }).then(
    () => 'connected',
    (e) => e.code ?? e.message,
  )
  assert.match(old, /ALERT_PROTOCOL_VERSION|protocol version|ECONNRESET|SOCKET_CLOSED|UNSUPPORTED_PROTOCOL/i, `TLS 1.1: ${old}`)
  assert.notEqual(old, 'connected')
  // TLS 1.2 with a non-forward-secret cipher (RSA key exchange) only: no shared cipher.
  const weak = await connect(f.port, { maxVersion: 'TLSv1.2', ciphers: 'AES128-SHA:AES256-SHA' }).then(() => 'connected', (e) => e.code ?? e.message)
  assert.notEqual(weak, 'connected')
  const noProxy = await connect(f.port, { proxy: false }).then(() => 'connected', (e) => e.code ?? e.message)
  assert.notEqual(noProxy, 'connected')
  const bad = await new Promise((resolve) => {
    const s = net.connect(f.port, '127.0.0.1', () => s.write('PROXY TCP4 999.1.1.1 127.0.0.1 1 1\r\n'))
    s.on('close', () => resolve('closed'))
    s.on('error', () => {})
  })
  assert.equal(bad, 'closed')
  const otherName = await connect(f.port, { servername: 'evil.example', checkServerIdentity: () => undefined }).then(() => 'connected', (e) => e.code ?? e.message)
  assert.notEqual(otherName, 'connected')
})

test('a new certificate is picked up (poll and SIGHUP) without dropping an open connection; a bad one is not used', async () => {
  swap('a')
  const f = await startFront()
  assert.equal((await get(f.port, '/who')).serial, SERIAL_A)
  // An open event stream on certificate A.
  const sock = await connect(f.port)
  let events = 0
  const req = https.request({ host: NAME, defaultPort: 443, path: '/sse', createConnection: () => sock, headers: { authorization: BASIC } }, (res) => res.on('data', (d) => (events += (String(d).match(/data: /g) ?? []).length)))
  req.on('error', () => {})
  req.end()
  await new Promise((r) => setTimeout(r, 500))
  swap('b')
  f.proc.kill('SIGHUP')
  await new Promise((r) => setTimeout(r, 300))
  assert.equal((await get(f.port, '/who')).serial, SERIAL_B)
  const before = events
  await new Promise((r) => setTimeout(r, 700))
  assert.ok(events > before && !sock.destroyed, `the open stream stopped after the reload (${before} -> ${events})`)
  assert.equal(sock.getPeerX509Certificate().serialNumber, SERIAL_A)
  req.destroy()
  // A pair that does not match (B's certificate, A's key) and a certificate for another name are refused; B stays.
  mkdirSync(path.join(T, 'mixed'))
  writeFileSync(path.join(T, 'mixed/key.pem'), readFileSync(path.join(T, 'a/key.pem')))
  writeFileSync(path.join(T, 'mixed/cert.pem'), readFileSync(path.join(T, 'b/cert.pem')))
  for (const dir of ['mixed', 'wrong']) {
    swap(dir)
    f.proc.kill('SIGHUP')
    await new Promise((r) => setTimeout(r, 300))
    assert.equal((await get(f.port, '/who')).serial, SERIAL_B, `${dir} was used`)
  }
  assert.match(f.out(), /certificate NOT reloaded/)
  // Back to A by the 10-second poll alone, no signal.
  swap('a')
  await new Promise((r) => setTimeout(r, 10_500))
  assert.equal((await get(f.port, '/who')).serial, SERIAL_A)
})

test('settings: refuses a non-loopback listen address, an unknown setting, and a certificate that does not load', async () => {
  for (const env of [{ OLA_TLS_LISTEN: '0.0.0.0:4743' }, { OLA_TLS_LISTEN: '100.95.51.98:443' }, { OLA_TLS_PROXYIN: '1' }, { OLA_TLS_CERT_DIR: path.join(T, 'wrong') }, { OLA_TLS_UPSTREAM: '10.0.0.1:4700' }]) {
    await assert.rejects(startFront(env), /exited 78/, JSON.stringify(env))
  }
  // Switched on, the gate wants a real passcode.
  for (const env of [{ OLA_TLS_GATE_PASSCODE: '' }, { OLA_TLS_GATE_PASSCODE: 'short' }, { OLA_TLS_GATE_PASSCODE: 'has a space in it 1234567' }, { OLA_TLS_GATE: 'yes' }]) {
    await assert.rejects(startFront(env), /exited 78/, JSON.stringify(env))
  }
})

// ------------------------------------------------------------------ the door passcode
const challenge = 'Basic realm="Ola", charset="UTF-8"'
test('the gate: no passcode is 401 with a challenge and a tiny page, and nothing reaches the front desk', async () => {
  const f = await startFront()
  const r = await get(f.port, '/who', { auth: null })
  assert.equal(r.status, 401)
  assert.equal(r.headers['www-authenticate'], challenge)
  assert.equal(r.headers.connection, 'close')
  assert.ok(r.body.length < 200 && !r.body.includes('client'), r.body)
  // The user name does not matter; a wrong passcode is 401 too.
  assert.equal((await get(f.port, '/who', { auth: `x:${PASS}x`, from: '100.64.9.1' })).status, 401)
  assert.equal((await get(f.port, '/who', { auth: `someone-else:${PASS}`, from: '100.64.9.1' })).status, 200)
  assert.equal((await get(f.port, '/who', { auth: PASS, from: '100.64.9.2' })).status, 401, 'no colon is no passcode')
  // A POST with a 20 MB body and no passcode: refused without reading the body.
  const t0 = Date.now()
  const p = await get(f.port, '/upload', { auth: null }, Buffer.alloc(20 * 1024 * 1024)).catch((e) => ({ status: e.code }))
  assert.ok(p.status === 401 || p.status === 'EPIPE' || p.status === 'ECONNRESET', `upload without a passcode: ${p.status}`)
  assert.ok(Date.now() - t0 < 3000)
  // A WebSocket upgrade with the passcode is refused.
  const up = await connect(f.port).then(
    (s) =>
      new Promise((resolve) => {
        let got = ''
        s.on('data', (d) => (got += d))
        s.on('close', () => resolve(got))
        s.on('error', () => {})
        s.write(`GET /who HTTP/1.1\r\nHost: ${NAME}\r\nAuthorization: ${BASIC}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`)
      }),
  )
  assert.equal(up, '')
})

test('the gate: /api/health passes without the passcode from loopback only; OLA_TLS_GATE=0 lets everything through', async () => {
  const f = await startFront()
  assert.equal((await get(f.port, '/api/health', { auth: null, from: '127.0.0.1' })).status, 200)
  assert.equal((await get(f.port, '/api/health', { auth: null, from: '100.64.3.3' })).status, 401)
  assert.equal((await get(f.port, '/api/health?x', { auth: null, from: '127.0.0.1' })).status, 401)
  const open = await startFront({ OLA_TLS_GATE: '0', OLA_TLS_GATE_PASSCODE: '' })
  assert.equal((await get(open.port, '/who', { auth: null })).status, 200)
})

test('the gate is off unless switched on: with no OLA_TLS_GATE and no passcode, the sign-in page and the API answer without one', async () => {
  const f = await startFront({ OLA_TLS_GATE: undefined, OLA_TLS_GATE_PASSCODE: undefined })
  assert.equal((await get(f.port, '/who', { auth: null })).status, 200)
  assert.equal((await get(f.port, '/api/health', { auth: null, from: '100.64.3.4' })).status, 200)
  const r = await get(f.port, '/who', { auth: null })
  assert.ok(!r.headers['www-authenticate'], 'a passcode challenge with the gate off')
})

test('the gate: wrong passcodes get slower, then that name is blocked on that address (the right passcode too); other names there, and other addresses, are not (OLA-95)', async () => {
  const f = await startFront()
  const time = async (auth, from) => {
    const t = Date.now()
    const r = await get(f.port, '/who', { auth, from })
    return { status: r.status, ms: Date.now() - t }
  }
  const a = '100.64.20.1'
  const t1 = await time('u:wrong', a)
  const t2 = await time('u:wrong', a)
  const t3 = await time('u:wrong', a)
  assert.deepEqual([t1.status, t2.status, t3.status], [401, 401, 401])
  assert.ok(t1.ms >= 240 && t2.ms >= 490 && t3.ms >= 990, `delays ${t1.ms} ${t2.ms} ${t3.ms}`)
  // A near miss and a far miss from fresh addresses get the same answer in the same time.
  const near = await time(`u:${PASS.slice(0, -1)}X`, '100.64.30.1')
  const far = await time('u:zzzzzzzzzzzzzzzzzzzzzzzz', '100.64.30.2')
  assert.equal(near.status, far.status)
  assert.ok(Math.abs(near.ms - far.ms) < 80, `near ${near.ms} ms, far ${far.ms} ms`)
  // Ten wrong tries for one name (sent at once) block that name from that address: then its right
  // passcode is 429 too, with a page that says so and for how long. The same name typed with other
  // case or spaces is the same name.
  const b = '100.64.40.1'
  await Promise.all(Array.from({ length: 10 }, () => time('maria:nope', b)))
  const blocked = await get(f.port, '/who', { auth: `maria:${PASS}`, from: b })
  assert.equal(blocked.status, 429)
  assert.ok(+blocked.headers['retry-after'] > 800 && +blocked.headers['retry-after'] <= 900, blocked.headers['retry-after'])
  assert.match(blocked.body, /Too many wrong passcodes for this name\. Try again in 15 minutes\. Other people here are not affected\./)
  assert.equal((await get(f.port, '/who', { auth: ` Maria :${PASS}`, from: b })).status, 429)
  // Everyone else behind the same address (an office NAT) still gets in.
  assert.equal((await get(f.port, '/who', { auth: `dana:${PASS}`, from: b })).status, 200)
  assert.equal((await get(f.port, '/who', { auth: `ola:${PASS}`, from: b })).status, 200)
  // And the same name from another address is not blocked (a stranger cannot lock Maria out).
  assert.equal((await get(f.port, '/who', { auth: `maria:${PASS}`, from: '100.64.40.2' })).status, 200)
  // Another address in the same IPv6 /64 is the same client; another /64 is not.
  await Promise.all(Array.from({ length: 10 }, () => time('u:nope', '2001:db8:1:2::10')))
  assert.equal((await get(f.port, '/who', { auth: `u:${PASS}`, from: '2001:db8:1:2::99' })).status, 429)
  assert.equal((await get(f.port, '/who', { auth: `v:${PASS}`, from: '2001:db8:1:2::99' })).status, 200)
  assert.equal((await get(f.port, '/who', { auth: `u:${PASS}`, from: '2001:db8:1:3::10' })).status, 200)
  // A right passcode resets the count of an address that is not blocked.
  const d = '100.64.50.1'
  await time('u:wrong', d)
  await get(f.port, '/who', { auth: `u:${PASS}`, from: d })
  assert.ok((await time('u:wrong', d)).ms < 450, 'the count was not reset by a right passcode')
})

// OLA-95: a page Ola made runs in a sandboxed frame (an opaque origin), so its own fetch() of a
// data file beside it is cross-origin and the browser sends no Basic credentials with it. With the
// gate on, that fetch got the 401 and the page showed no data. A GET or HEAD under /v/<grant>/ (a
// 256-bit grant the front desk checks against the session, the team and the address that opened it)
// now passes the door without the passcode; nothing near it does.
test('the gate: a page Ola made loads its data: GET under /v/<grant>/ with no passcode reaches the front desk; nothing near it does', async () => {
  const f = await startFront()
  const g = 'A'.repeat(21) + '_' + 'b-'.repeat(10) + 'z'
  assert.equal(g.length, 43)
  for (const where of [`/v/${g}/data.json`, `/v/${g}/sub/rows.csv?x=1`, `/v/${g}/page.html`]) {
    const r = await get(f.port, where, { auth: null, from: '100.64.80.1' })
    assert.equal(r.status, 200, where)
    assert.equal(JSON.parse(r.body).authorization, null, `${where}: an Authorization went on`)
  }
  // A Basic header (a wrong one too) never reaches the front desk and never counts.
  for (let i = 0; i < 12; i++) assert.equal((await get(f.port, `/v/${g}/data.json`, { auth: 'u:wrong', from: '100.64.80.2' })).status, 200)
  assert.equal((await get(f.port, '/who', { from: '100.64.80.2' })).status, 200, 'wrong Basic on /v/ counted toward a block')
  // Near spellings need the passcode as before.
  const near = [
    ['POST', `/v/${g}/data.json`],
    ['GET', `/v/${g.slice(1)}/data.json`],
    ['GET', `/v/${g}x/data.json`],
    ['GET', `/v/${g}`],
    ['GET', `/v/${g}/../../who`],
    ['GET', `/v/${g}/%2e%2e/%2e%2e/who`],
    ['GET', `//v/${g}/data.json`],
    ['GET', `/V/${g}/data.json`],
    ['GET', `http://${NAME}/v/${g}/data.json`],
  ]
  for (const [method, where] of near) {
    const r = await connect(f.port, { from: '100.64.80.3' }).then(
      (s) =>
        new Promise((resolve) => {
          let got = ''
          s.on('data', (d) => (got += d))
          s.on('close', () => resolve(got))
          s.on('error', () => resolve(got))
          s.write(`${method} ${where} HTTP/1.1\r\nHost: ${NAME}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`)
        }),
    )
    assert.match(r, /^HTTP\/1\.1 (401|400)/, `${method} ${where}: ${r.slice(0, 40)}`)
  }
})

test('the gate: a guesser who changes the name at every try is stopped by the address backstop (100 wrong tries in 15 minutes)', async () => {
  const f = await startFront()
  const a = '100.64.45.1'
  // One wrong try each for 100 names: no name gets slow, but the address is then blocked for all.
  for (let i = 0; i < 100; i += 20) await Promise.all(Array.from({ length: 20 }, (_, j) => get(f.port, '/who', { auth: `guess${i + j}:nope`, from: a })))
  const r = await get(f.port, '/who', { auth: `someone:${PASS}`, from: a })
  assert.equal(r.status, 429)
  assert.match(r.body, /Too many wrong passcodes from your internet address\. Try again in 15 minutes\./)
  assert.equal((await get(f.port, '/who', { auth: `someone:${PASS}`, from: '100.64.45.2' })).status, 200)
})

test('slow clients: headers a byte at a time are cut after about 5 s; a connection that never shakes hands, after 10 s', async () => {
  const f = await startFront()
  const sock = await connect(f.port)
  const t0 = Date.now()
  const got = await new Promise((resolve) => {
    let out = ''
    sock.on('data', (d) => (out += d))
    sock.on('close', () => resolve(out))
    sock.on('error', () => {})
    sock.write(`GET /who HTTP/1.1\r\nHost: ${NAME}\r\n`)
    const t = setInterval(() => (sock.destroyed ? clearInterval(t) : sock.write('X')), 500)
  })
  const ms = Date.now() - t0
  assert.ok(ms < 8000, `slow headers held ${ms} ms`)
  assert.ok(!got.includes('200 OK'), got.slice(0, 40))
  const raw = await new Promise((resolve) => {
    const t = Date.now()
    const s = net.connect(f.port, '127.0.0.1', () => s.write('PROXY TCP4 100.64.0.9 100.95.51.98 1 8443\r\n'))
    s.on('close', () => resolve(Date.now() - t))
    s.on('error', () => {})
  })
  assert.ok(raw >= 9000 && raw < 12_500, `no handshake held ${raw} ms`)
})

// ------------------------------------------------------------------ device passes (ops/pass.mjs)
const KEY = 'ab'.repeat(32)
const KEYBUF = Buffer.from(KEY, 'hex')
const soon = () => Math.floor(Date.now() / 1000) + 3600
const bearer = (p) => ({ authorization: `Bearer ${p}` })

test('device passes: a valid pass passes with no passcode and arrives as X-Ola-Pass; Authorization and a client-sent X-Ola-Pass never arrive', async () => {
  const f = await startFront({ OLA_GATE_PASS_KEY: KEY })
  const p = makePass(KEYBUF, 'device', soon()).pass
  const r = await get(f.port, '/api/device/me', { auth: null, headers: { ...bearer(p), 'x-ola-pass': 'olap1.forged.forged' }, from: '100.64.61.1' })
  assert.equal(r.status, 200, r.body)
  assert.deepEqual(JSON.parse(r.body), { client: '100.64.61.1', host: NAME, authorization: null, pass: p })
  const code = makePass(KEYBUF, 'code', Math.floor(Date.now() / 1000) + 120).pass
  assert.equal(JSON.parse((await get(f.port, '/api/device/token', { auth: null, headers: bearer(code) })).body).pass, code)
  // With the passcode, a pass a client puts in X-Ola-Pass itself is removed, on any path.
  for (const where of ['/api/device/me', '/who']) assert.equal(JSON.parse((await get(f.port, where, { headers: { 'x-ola-pass': p } })).body).pass, null, where)
  // The same with the gate off (the day the passcode goes): the pass is checked, the header is the front's.
  const open = await startFront({ OLA_TLS_GATE: '0', OLA_TLS_GATE_PASSCODE: '', OLA_GATE_PASS_KEY: KEY })
  assert.equal(JSON.parse((await get(open.port, '/api/device/me', { auth: null, headers: bearer(p) })).body).pass, p)
  assert.equal(JSON.parse((await get(open.port, '/who', { auth: null, headers: { 'x-ola-pass': p } })).body).pass, null)
  assert.match(f.out(), /"devicePasses":true/)
})

test('device passes: the apps’ probe (GET /api/device/me, no credential) gets a fixed 401 when sign-in is open and 404 when it is not, from the front itself; nothing else passes without a credential', async () => {
  const on = await startFront({ OLA_GATE_PASS_KEY: KEY })
  const off = await startFront()
  const a = await get(on.port, '/api/device/me', { auth: null })
  const b = await get(off.port, '/api/device/me', { auth: null })
  assert.equal(a.status, 401)
  assert.deepEqual(JSON.parse(a.body), { error: 'signed_out' }) // the front's own reply: the stub would add "client"
  assert.equal(a.headers['www-authenticate'], undefined)
  assert.match(a.headers['content-type'], /^application\/json/)
  assert.equal(b.status, 404)
  assert.deepEqual(JSON.parse(b.body), { error: 'not_found' })
  // Exactly that method and path: a query, another path or a POST is the gate's usual 401 page.
  for (const [p, body] of [['/api/device/me?x=1'], ['/api/device/token'], ['/api/device/me', Buffer.from('{}')]]) {
    const r = await get(on.port, p, { auth: null }, body)
    assert.equal(r.status, 401, p)
    assert.equal(r.headers['www-authenticate'], challenge, `${p} ${body ? 'POST' : 'GET'}`)
  }
})

test('the Mac app’s password sign-in: exactly POST /api/device/login with no credential passes the door, only while sign-in is on; nothing near it does', async () => {
  const on = await startFront({ OLA_GATE_PASS_KEY: KEY })
  const off = await startFront()
  const body = Buffer.from('{"handle":"maria","password":"x"}')
  const ok = await get(on.port, '/api/device/login', { auth: null, from: '100.64.30.1' }, body)
  assert.equal(ok.status, 200)
  assert.deepEqual([JSON.parse(ok.body).authorization, JSON.parse(ok.body).pass], [null, null])
  assert.equal((await get(off.port, '/api/device/login', { auth: null, from: '100.64.30.2' }, body)).status, 401, 'with device sign-in off')
  // A query, a GET, another spelling, a neighbor, or a browser's passcode on the side: the gate's usual 401.
  const near = [['/api/device/login?x=1', body], ['/api/device/login', null], ['/api/device/login/', body], ['/api/device//login', body], ['/api/device/../me', body], ['/api/device/login%2f', body], ['/API/device/login', body], ['/api/device/logins', body], ['/api/device/grant', body]]
  for (const [i, [p, b]] of near.entries()) {
    const r = await get(on.port, p, { auth: null, from: `100.64.31.${i + 1}` }, b)
    assert.equal(r.status, 401, `${b ? 'POST' : 'GET'} ${p}`)
    assert.equal(r.headers['www-authenticate'], challenge, p)
  }
  // With the door passcode it is an ordinary request (the passcode itself never arrives).
  const basic = await get(on.port, '/api/device/login', { from: '100.64.30.3' }, body)
  assert.equal(basic.status, 200)
  assert.equal(JSON.parse(basic.body).authorization, null)
})

test('the Mac app’s passkey step: exactly POST /api/device/login/passkey with no credential passes the door, only while sign-in is on; nothing near it does', async () => {
  const on = await startFront({ OLA_GATE_PASS_KEY: KEY })
  const off = await startFront()
  const body = Buffer.from('{"ceremony":"c","response":{}}')
  const ok = await get(on.port, '/api/device/login/passkey', { auth: null, from: '100.64.32.1' }, body)
  assert.equal(ok.status, 200)
  assert.deepEqual([JSON.parse(ok.body).authorization, JSON.parse(ok.body).pass], [null, null])
  assert.equal((await get(off.port, '/api/device/login/passkey', { auth: null, from: '100.64.32.2' }, body)).status, 401, 'with device sign-in off')
  const near = [['/api/device/login/passkey?x=1', body], ['/api/device/login/passkey', null], ['/api/device/login/passkey/', body], ['/api/device/login//passkey', body], ['/api/device/login/passkeys', body], ['/api/device/login/passkey/../../me', body], ['/api/device/login/%70asskey', body], ['/api/device/passkey/options', body], ['/api/device/passkey/verify', body]]
  for (const [i, [p, b]] of near.entries()) {
    const r = await get(on.port, p, { auth: null, from: `100.64.33.${i + 1}` }, b)
    assert.equal(r.status, 401, `${b ? 'POST' : 'GET'} ${p}`)
    assert.equal(r.headers['www-authenticate'], challenge, p)
  }
})

test('Apple’s site check: exactly GET /.well-known/apple-app-site-association with no credential passes the door; nothing else under it does', async () => {
  for (const env of [{ OLA_GATE_PASS_KEY: KEY }, {}]) {
    const f = await startFront(env)
    const ok = await get(f.port, '/.well-known/apple-app-site-association', { auth: null, from: '100.64.34.1' })
    assert.equal(ok.status, 200)
    assert.deepEqual([JSON.parse(ok.body).authorization, JSON.parse(ok.body).pass], [null, null])
    const near = [
      ['/.well-known/apple-app-site-association?x=1'],
      ['/.well-known/apple-app-site-association', Buffer.from('{}')],
      ['/.well-known/apple-app-site-association/'],
      ['/.well-known/apple-app-site-association.json'],
      ['/.well-known//apple-app-site-association'],
      ['/.well-known/apple-app-site-association/../../api/me'],
      ['/.well-known/%61pple-app-site-association'],
      ['/.WELL-KNOWN/apple-app-site-association'],
      ['/.well-known/'],
      ['/apple-app-site-association'],
      ['/'],
    ]
    for (const [i, [p, b]] of near.entries()) {
      const r = await get(f.port, p, { auth: null, from: `100.64.35.${i + 1}` }, b)
      assert.equal(r.status, 401, `${b ? 'POST' : 'GET'} ${p}`)
      assert.equal(r.headers['www-authenticate'], challenge, p)
    }
    // A bearer on it is still a wrong credential, never let through.
    assert.equal((await get(f.port, '/.well-known/apple-app-site-association', { auth: null, headers: bearer('olap1.x.y'), from: '100.64.36.1' })).status, 401)
  }
})

test('device passes: a bad MAC, an expired pass, a path outside /api/device/ and any pass with no key set are refused like a wrong passcode, and block that device, not its address', async () => {
  const f = await startFront({ OLA_GATE_PASS_KEY: KEY })
  const p = makePass(KEYBUF, 'device', soon()).pass
  const forged = makePass(Buffer.from('cd'.repeat(32), 'hex'), 'device', soon()).pass
  const expired = makePass(KEYBUF, 'device', Math.floor(Date.now() / 1000) - 5).pass
  const tampered = p.slice(0, -2) + (p.endsWith('AA') ? 'AB' : 'AA')
  const cases = [
    ['a bad MAC', forged, '/api/device/me'],
    ['a changed MAC', tampered, '/api/device/me'],
    ['expired', expired, '/api/device/me'],
    ['the web app', p, '/'],
    ['another API', p, '/api/me'],
    ['dot segments out of /api/device/', p, '/api/device/../me'],
    ['encoded dot segments', p, '/api/device/%2e%2e/me'],
    ['not a pass', 'k7Hm3Qp9Wx2Rt8Vn4Zc6', '/api/device/me'],
  ]
  let n = 0
  for (const [what, pass, where] of cases) {
    const t = Date.now()
    const r = await get(f.port, where, { auth: null, headers: bearer(pass), from: `100.64.70.${++n}` })
    assert.equal(r.status, 401, what)
    assert.equal(r.headers['www-authenticate'], challenge, what)
    assert.ok(!r.body.includes('client'), `${what}: reached the front desk`)
    assert.ok(Date.now() - t >= 240, `${what}: answered at once, not as a wrong passcode`)
  }
  // No key: the feature is off, and a pass made with any key is a wrong credential.
  const nokey = await startFront()
  assert.equal((await get(nokey.port, '/api/device/me', { auth: null, headers: bearer(p) })).status, 401)
  assert.match(nokey.out(), /"devicePasses":false/)
  // Ten bad tries with one pass block that pass on the address (OLA-95: not the address): a good
  // pass from another device there and the right passcode still get in.
  const b = '100.64.71.1'
  await Promise.all(Array.from({ length: 10 }, () => get(f.port, '/api/device/me', { auth: null, headers: bearer(forged), from: b })))
  const r = await get(f.port, '/api/device/me', { auth: null, headers: bearer(forged), from: b })
  assert.equal(r.status, 429)
  assert.match(r.body, /Too many wrong sign-ins from this device\. Try again in 15 minutes\./)
  assert.equal((await get(f.port, '/api/device/me', { auth: null, headers: bearer(p), from: b })).status, 200)
  assert.equal((await get(f.port, '/who', { from: b })).status, 200)
  // A bad key setting is refused at start.
  for (const env of [{ OLA_GATE_PASS_KEY: 'abc' }, { OLA_GATE_PASS_KEY: 'zz'.repeat(32) }]) await assert.rejects(startFront(env), /exited 78/, JSON.stringify(env))
})

// ------------------------------------------------------------------ a deploy restarts the front desk (OLA-94)
/** A front desk on `port` (0: any): reads the PROXY line, then hands the connection to `handler`. */
function deskOn(port, handler) {
  const h = http.createServer(handler)
  return new Promise((resolve) => {
    const s = net.createServer({ pauseOnConnect: true }, (sock) => {
      let head = Buffer.alloc(0)
      const onData = (d) => {
        head = Buffer.concat([head, d])
        const nl = head.indexOf('\r\n')
        if (nl < 0) return
        sock.off('data', onData)
        sock.pause()
        const rest = head.subarray(nl + 2)
        if (rest.length) sock.unshift(rest)
        if (sock._handle) sock._handle._consumed = true
        h.emit('connection', sock)
        sock.resume()
      }
      sock.on('data', onData)
      sock.on('error', () => {})
      sock.resume()
    })
    s.listen(port, '127.0.0.1', () => resolve(s))
  })
}

test('while the front desk restarts, requests wait for it instead of failing: a GET, and a POST with a body (OLA-94)', async () => {
  // A port with nothing on it yet: the front desk is "restarting".
  const probe = await deskOn(0, () => {})
  const port = probe.address().port
  await new Promise((r) => probe.close(r))
  const f = await startFront({ OLA_TLS_UPSTREAM: `127.0.0.1:${port}` })
  const t0 = Date.now()
  const pending = [get(f.port, '/who'), get(f.port, '/upload', {}, Buffer.alloc(100_000, 1))]
  await new Promise((r) => setTimeout(r, 1500))
  const desk = await deskOn(port, (req, res) => {
    let n = 0
    req.on('data', (d) => (n += d.length))
    req.on('end', () => res.end(JSON.stringify({ url: req.url, bytes: n })))
  })
  const [a, b] = await Promise.all(pending)
  desk.close()
  assert.equal(a.status, 200)
  assert.deepEqual(JSON.parse(a.body), { url: '/who', bytes: 0 })
  assert.equal(b.status, 200)
  assert.deepEqual(JSON.parse(b.body), { url: '/upload', bytes: 100_000 })
  assert.ok(Date.now() - t0 >= 1400, 'answered before the front desk was back')
})

test('a GET the stopping front desk cuts before answering is sent again; a POST is not (OLA-94)', async () => {
  const seen = []
  const desk = await deskOn(0, (req, res) => {
    seen.push(`${req.method} ${req.url}`)
    // The first request of each kind is cut, as a front desk that stops mid-request would.
    if (seen.filter((s) => s === `${req.method} ${req.url}`).length === 1) return req.socket.destroy()
    req.resume()
    req.on('end', () => res.end('second try'))
  })
  const f = await startFront({ OLA_TLS_UPSTREAM: `127.0.0.1:${desk.address().port}` })
  const g = await get(f.port, '/page')
  assert.equal(g.status, 200)
  assert.equal(g.body, 'second try')
  const p = await get(f.port, '/change', {}, Buffer.from('x'))
  assert.equal(p.status, 502, 'a POST must not be sent twice')
  desk.close()
  assert.deepEqual(seen, ['GET /page', 'GET /page', 'POST /change'])
})

// ------------------------------------------------------------------ a deploy restarts the TLS front itself (OLA-94)
test('a stop (SIGTERM) lets the requests in flight finish, a slow POST and an upload, and does not wait for an open event stream (OLA-94)', async () => {
  const desk = await deskOn(0, (req, res) => {
    if (req.url === '/sse') return res.writeHead(200, { 'content-type': 'text/event-stream' }), res.write('data: 0\n\n')
    let n = 0
    req.on('data', (d) => (n += d.length))
    req.on('end', () => setTimeout(() => res.end(JSON.stringify({ url: req.url, bytes: n })), req.url === '/slow' ? 1200 : 0))
  })
  const f = await startFront({ OLA_TLS_UPSTREAM: `127.0.0.1:${desk.address().port}` })
  // The stream is open and has its first event before the stop.
  const sse = await connect(f.port)
  const sseCut = new Promise((r) => sse.once('close', r))
  await new Promise((r) => {
    sse.write(`GET /sse HTTP/1.1\r\nhost: ${NAME}\r\nauthorization: ${BASIC}\r\n\r\n`)
    sse.once('data', r)
  })
  const t0 = Date.now()
  const slow = get(f.port, '/slow', {}, Buffer.from('a prompt'))
  // An upload whose second half is sent only after the stop.
  const upSock = await connect(f.port)
  let upBody = ''
  const up = new Promise((resolve, reject) => {
    const req = https.request({ host: NAME, defaultPort: 443, path: '/upload', method: 'POST', createConnection: () => upSock, headers: { authorization: BASIC, 'content-length': 2_000_000 } }, (res) => {
      res.on('data', (d) => (upBody += d))
      res.on('end', () => resolve({ status: res.statusCode, body: upBody }))
    })
    req.on('error', reject)
    req.write(Buffer.alloc(1_000_000, 1))
    setTimeout(() => req.end(Buffer.alloc(1_000_000, 1)), 800)
  })
  await new Promise((r) => setTimeout(r, 300))
  const exited = new Promise((r) => f.proc.once('exit', (code) => r({ code, ms: Date.now() - t0 })))
  f.proc.kill('SIGTERM')
  const [a, b] = await Promise.all([slow, up]).finally(() => setTimeout(() => (sse.destroy(), desk.close()), 3000).unref())
  assert.equal(a.status, 200)
  assert.deepEqual(JSON.parse(a.body), { url: '/slow', bytes: 8 })
  assert.equal(b.status, 200)
  assert.deepEqual(JSON.parse(b.body), { url: '/upload', bytes: 2_000_000 })
  const e = await exited
  assert.equal(e.code, 0)
  assert.ok(e.ms >= 1100 && e.ms < 4000, `exited ${e.ms} ms after the requests went: after they finished, not held by the stream`)
  await sseCut
  assert.match(f.out(), /"msg":"stopped".*"in_flight":2,"cut":0/)
  desk.close()
})

test('a stop waits no longer than OLA_TLS_DRAIN_MS for a request that does not finish (OLA-94)', async () => {
  const desk = await deskOn(0, () => {}) // never answers
  const f = await startFront({ OLA_TLS_UPSTREAM: `127.0.0.1:${desk.address().port}`, OLA_TLS_DRAIN_MS: '600' })
  const hung = get(f.port, '/never').catch((e) => e)
  await new Promise((r) => setTimeout(r, 300))
  const t0 = Date.now()
  const exited = new Promise((r) => f.proc.once('exit', () => r(Date.now() - t0)))
  f.proc.kill('SIGTERM')
  const ms = await exited
  assert.ok(ms >= 550 && ms < 2000, `exited after ${ms} ms`)
  assert.ok((await hung) instanceof Error, 'the hung request is cut at the exit')
  assert.match(f.out(), /"msg":"stopped".*"cut":1/)
  desk.close()
})

test('the apps domain (OLA-576): its own certificate for one label under it, its Host only, no gate, Authorization kept; never crossed with app.ola.cx', async () => {
  const D = 'ola-app.test'
  mkdirSync(path.join(T, 'apps'))
  ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'apps/key.pem')
  ssl('req', '-new', '-sha256', '-key', 'apps/key.pem', '-subj', `/CN=${D}`, '-out', 'apps/csr.pem')
  writeFileSync(path.join(T, 'apps/ext.cnf'), `subjectAltName=DNS:*.${D},DNS:${D}\nextendedKeyUsage=serverAuth\n`)
  ssl('x509', '-req', '-sha256', '-in', 'apps/csr.pem', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '2', '-extfile', 'apps/ext.cnf', '-out', 'apps/leaf.pem')
  writeFileSync(path.join(T, 'apps/cert.pem'), readFileSync(path.join(T, 'apps/leaf.pem'), 'utf8') + readFileSync(path.join(T, 'ca.pem'), 'utf8'))
  const appSerial = new X509Certificate(readFileSync(path.join(T, 'apps/leaf.pem'))).serialNumber
  const f = await startFront({ OLA_TLS_APP_DOMAIN: D, OLA_TLS_APP_CERT_DIR: path.join(T, 'apps') })
  assert.match(f.out(), /apps certificate loaded/)
  // A project's name: its certificate, no passcode asked (the gate is on), its Authorization passed on.
  const a = await get(f.port, '/who', { servername: `journal.${D}`, auth: 'app-user:app-pass', headers: { host: `journal.${D}` } })
  assert.equal(a.status, 200)
  assert.equal(a.serial, appSerial)
  const who = JSON.parse(a.body)
  assert.equal(who.host, `journal.${D}`)
  assert.equal(who.authorization, `Basic ${Buffer.from('app-user:app-pass').toString('base64')}`)
  // A browser's second and third connection resume the TLS session (no certificate asked again): the same
  // project's Host is served there too. (Nov 30: an app's app.js got 421 on a resumed connection, so its
  // buttons did nothing; a one-file page never opened a second connection.)
  const first = await connect(f.port, { servername: `journal.${D}` })
  const session = await new Promise((resolve) => (first.getProtocol() === 'TLSv1.3' ? first.once('session', resolve) : resolve(first.getSession())))
  first.destroy()
  const again = await connect(f.port, { servername: `journal.${D}`, session })
  assert.equal(again.isSessionReused(), true, 'the second connection resumed the session')
  again.destroy()
  const r2 = await get(f.port, '/who', { servername: `journal.${D}`, session, headers: { host: `journal.${D}` } })
  assert.equal(r2.status, 200)
  assert.equal(JSON.parse(r2.body).host, `journal.${D}`)
  assert.equal((await get(f.port, '/who', { servername: `journal.${D}`, session, headers: { host: NAME } })).status, 421)
  // Another Host on that connection, app.ola.cx's included: 421, nothing reaches the front desk.
  assert.equal((await get(f.port, '/who', { servername: `journal.${D}`, headers: { host: `other.${D}` } })).status, 421)
  assert.equal((await get(f.port, '/who', { servername: `journal.${D}`, headers: { host: NAME } })).status, 421)
  // An apps' Host on app.ola.cx's connection: 421.
  assert.equal((await get(f.port, '/who', { headers: { host: `journal.${D}` } })).status, 421)
  // app.ola.cx itself: its own certificate, the gate as before.
  const m = await get(f.port, '/who')
  assert.equal(m.status, 200)
  assert.notEqual(m.serial, appSerial)
  assert.equal((await get(f.port, '/who', { auth: null })).status, 401)
  // Two labels under the domain: no certificate at all.
  await assert.rejects(connect(f.port, { servername: `a.b.${D}` }))
  f.proc.kill('SIGTERM')
  // Without its certificate the apps' names are refused, and app.ola.cx still starts and serves.
  const g = await startFront({ OLA_TLS_APP_DOMAIN: D, OLA_TLS_APP_CERT_DIR: path.join(T, 'nothing-here') })
  assert.match(g.out(), /apps certificate NOT loaded; their names are refused/)
  await assert.rejects(connect(g.port, { servername: `journal.${D}` }))
  assert.equal((await get(g.port, '/who')).status, 200)
  g.proc.kill('SIGTERM')
})
