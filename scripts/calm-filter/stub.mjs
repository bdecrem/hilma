// A stand-in for the scorer and the check server with fixed answers, to look at the extension
// without a model or a check server behind it.
//   node scripts/calm-filter/stub.mjs [port]        (default 3299)
// The first four posts it is asked about get, in order:
//   1. muted: inflammatory, "hostile, name-calling"
//   2. a claim the check finds contradicted (answered at once)
//   3. a claim the check finds unconfirmed (answered on the first poll)
//   4. a claim that reads "checking" for 5 seconds, then missing context
// Every other post is neutral and makes no claim. try-extension.mjs --stub starts it itself.
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

const CLAIMS = [
  null,
  'All Marlow public schools close Monday because of a flu outbreak.',
  'A water main burst on Fifth Street in downtown Marlow and the area is flooding.',
  'Bus ridership in Marlow is up 18% since fares went to zero in March.',
]
const hour = (h) => new Date(Date.now() - h * 3600e3).toISOString()
const RECORDS = {
  1: { verdict: 'contradicted', summary: 'The school district says every school is open Monday as usual. Two local outlets report the same; none report a closure.',
       short: 'the school district says otherwise',
       sources: [
         { outlet: 'Marlow Unified School District', title: 'Schools open as usual Monday', url: 'https://example.com/district', published: hour(2) },
         { outlet: 'Harbor Wire', title: 'No school closures planned in Marlow, officials say', url: 'https://example.com/wire', published: hour(1) },
         { outlet: 'Marlow Daily Ledger', title: 'Flu cases in county schools below last winter’s level', url: 'https://example.com/ledger', published: hour(5) },
       ] },
  2: { verdict: 'unconfirmed', summary: 'No reliable outlet reports a burst water main on Fifth Street yet. The city’s water department has posted nothing since this morning.',
       short: 'no reliable outlet reports this yet', sources: [] },
  3: { verdict: 'missing_context', summary: 'Ridership is up 18%, but the count changed in March to include school trips, which were not counted before.',
       short: 'the count changed in March',
       sources: [{ outlet: 'Marlow Transit Authority', title: 'Monthly ridership report, November', url: 'https://example.com/transit', published: hour(30) }] },
}

export function startStub(port = 3299) {
  const order = new Map()    // post id -> 0, 1, 2, ... in the order first seen
  const checks = new Map()   // check id -> { n, started, polls }
  const feedback = []
  const record = (id) => {
    const c = checks.get(id)
    const base = { id, claim: CLAIMS[c.n] }
    const done = c.n === 1 || (c.n === 2 && c.polls > 0) || (c.n === 3 && Date.now() - c.started > 5000)
    if (!done) return { ...base, status: 'checking' }
    return { ...base, status: 'done', ...RECORDS[c.n], checked_at: new Date(c.started - (c.n === 1 ? 6 * 60e3 : 0)).toISOString() }
  }
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      const send = (code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)) }
      if (req.url === '/health') return send(200, { ok: true })
      if (!req.headers['x-calm-key']) return send(401, { error: 'no key' })
      const json = body ? JSON.parse(body) : {}
      if (req.method === 'POST' && req.url === '/api/calm/score') {
        const verdicts = json.posts.map((p) => {
          if (!order.has(p.id)) order.set(p.id, order.size)
          const n = order.get(p.id)
          if (n === 0) return { id: p.id, affect: 'HAN', inflammatory: true, reason: 'hostile, name-calling', about: [], claim: null }
          return { id: p.id, affect: 'NEU', inflammatory: false, reason: 'plain post', about: [], claim: CLAIMS[n] || null }
        })
        return send(200, { verdicts })
      }
      if (req.method === 'POST' && req.url === '/check') {
        const n = CLAIMS.indexOf(json.claim)
        if (n < 1) return send(400, { error: 'unknown claim' })
        const id = 'chk' + n
        if (!checks.has(id)) checks.set(id, { n, started: Date.now(), polls: 0 })
        return send(200, record(id))
      }
      const m = /^\/check\/(.+)$/.exec(req.url)
      if (req.method === 'GET' && m && checks.has(m[1])) {
        const r = record(m[1])
        checks.get(m[1]).polls++
        return send(200, r)
      }
      if (req.method === 'POST' && req.url === '/feedback') { feedback.push(json); return send(200, { ok: true }) }
      send(404, { error: 'not here' })
    })
  })
  return new Promise((resolve) => server.listen(port, () => resolve({ server, feedback, url: `http://localhost:${port}` })))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startStub(Number(process.argv[2]) || 3299)
  console.log('stub scorer and check server at', url)
}
