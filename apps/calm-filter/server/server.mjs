// Calm Filter's check server, on the Mac mini (port 3950, https://calm-mini.tunn3l.sh). The extension sends the
// checkable claim a post makes; a claim already in the store is answered at once, a claim about one of the day's
// trending stories is answered from its brief when the brief settles it, and a new one is checked on the web and
// stored for everyone after. The same server has the web pages under /calm-filter/ (lib/web.mjs), reached at
// https://ola.cx/calm-filter. Contract and deploy: ../README.md, "Check server".
import http from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import * as store from './lib/store.mjs'
import { sameClaim, checkClaim, fromBrief, CHECK_MODEL, CHECK_EFFORT } from './lib/model.mjs'
import { makeWeb } from './lib/web.mjs'

const PORT = Number(process.env.CALM_PORT || 3950)
const KEY = process.env.CALM_FILTER_KEY
if (!KEY) { console.error('CALM_FILTER_KEY is not set'); process.exit(1) }
const MAX_RUNNING = 4
const STALE_UNCONFIRMED_MS = 10 * 60e3

// ---- the queue: at most four checks at once ----
const waiting = []
const active = new Set() // claim ids being checked (first check or refresh)
let running = 0

function enqueue(id) {
  if (active.has(id)) return
  active.add(id)
  waiting.push(id)
  pump()
}

function pump() {
  while (running < MAX_RUNNING && waiting.length) {
    const id = waiting.shift()
    running++
    runCheck(id).finally(() => { running--; active.delete(id); pump() })
  }
}

async function runCheck(id) {
  const row = store.getRow(id)
  if (!row) return
  const t = Date.now()
  try {
    const brief = row.brief_id ? store.brief(row.brief_id) : null
    const out = await checkClaim(row.claim, JSON.parse(row.post || '{}'), brief)
    const seconds = (Date.now() - t) / 1000
    store.finish(id, { ...out, seconds })
    console.log(`[check] ${out.verdict} in ${seconds.toFixed(1)} s (${out.sources.length} sources${out.dropped ? `, ${out.dropped} unseen dropped` : ''}): ${row.claim}`)
  } catch (e) {
    const seconds = (Date.now() - t) / 1000
    store.fail(id, String(e.message || e).slice(0, 500), seconds)
    console.error(`[check] failed after ${seconds.toFixed(1)} s: ${row.claim}: ${e.message || e}`)
  }
}

/** An unconfirmed answer older than ten minutes is checked again behind the old one (not when an editor has rated it). */
function refreshIfStale(row) {
  if (!row.human_verdict && row.status === 'done' && row.verdict === 'unconfirmed' && Date.now() - row.checked_at > STALE_UNCONFIRMED_MS) enqueue(row.id)
}

// ---- http ----
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, x-calm-key',
  'Access-Control-Max-Age': '86400',
}

function send(res, status, body) {
  res.writeHead(status, { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

function keyOk(given) {
  if (typeof given !== 'string') return false
  const a = Buffer.from(given), b = Buffer.from(KEY)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function body(req) {
  let size = 0
  const chunks = []
  for await (const c of req) { size += c.length; if (size > 64e3) throw new Error('too large'); chunks.push(c) }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') } catch { return null }
}

const str = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)

async function check(req, res) {
  const t = Date.now()
  const b = await body(req)
  const claim = str(b?.claim, 500)
  if (!claim) return send(res, 400, { error: 'send { claim, post: { url, author, text, quoted, time } }' })
  const p = b.post && typeof b.post === 'object' ? b.post : {}
  const post = { url: str(p.url, 500), author: str(p.author, 200), text: str(p.text, 4000), quoted: str(p.quoted, 4000), time: str(p.time, 60) }

  // the same claim already in the store: an exact repeat, else the words in common and Haiku's judgment
  let found = store.exact(claim)
  let matchMs = null // only when Haiku was asked
  if (!found) {
    const rows = store.candidates(claim)
    if (rows.length) {
      const m = Date.now()
      try { found = await sameClaim(claim, rows) } catch (e) { console.error(`[match] failed: ${e.message || e}`) }
      matchMs = Date.now() - m
    }
  }

  if (found) {
    store.logCall({ claim, claimId: found.id, kind: 'hit', seconds: (Date.now() - t) / 1000, verdict: found.verdict ?? found.status, matchMs, post })
    refreshIfStale(found)
    return send(res, 200, store.record(found))
  }
  return send(res, 200, await newClaim(claim, post, { t, matchMs }))
}

/**
 * A claim not in the store. When a brief on today's trending stories is about it, Haiku answers from the brief if the
 * brief settles it; otherwise the web check runs, with the brief as its starting point.
 */
async function newClaim(claim, post, { t = Date.now(), matchMs = null, addedBy = null } = {}) {
  const brief = store.briefFor(claim)
  if (brief) {
    try {
      const out = await fromBrief(claim, brief)
      if (out) {
        const seconds = (Date.now() - t) / 1000
        const id = store.addClaim(claim, post, { addedBy, briefId: brief.id })
        store.finish(id, { ...out, seconds })
        store.logCall({ claim, claimId: id, kind: 'knowledge', seconds, verdict: out.verdict, matchMs, post, briefId: brief.id })
        console.log(`[knowledge] ${out.verdict} in ${seconds.toFixed(1)} s from "${brief.topic}": ${claim}`)
        return store.record(store.getRow(id))
      }
    } catch (e) { console.error(`[knowledge] failed: ${e.message || e}`) }
  }
  const id = store.addClaim(claim, post, { addedBy, briefId: brief?.id ?? null })
  store.logCall({ claim, claimId: id, kind: 'new', matchMs, post, briefId: brief?.id ?? null })
  enqueue(id)
  return { id, status: 'checking' }
}

const web = makeWeb({ newClaim })

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x')
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end() }
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true })
    if (url.pathname === '/calm-filter' || url.pathname.startsWith('/calm-filter/')) return await web(req, res, url)
    if (!keyOk(req.headers['x-calm-key'])) return send(res, 401, { error: 'wrong key' })

    if (req.method === 'POST' && url.pathname === '/check') return await check(req, res)
    const m = url.pathname.match(/^\/check\/([0-9a-f-]{36})$/)
    if (req.method === 'GET' && m) {
      const row = store.getRow(m[1])
      if (!row) return send(res, 404, { error: 'no such check' })
      refreshIfStale(row)
      return send(res, 200, store.record(row))
    }
    if (req.method === 'POST' && url.pathname === '/feedback') {
      const b = await body(req)
      const id = str(b?.id, 40), note = str(b?.note, 2000)
      if (!id || !note) return send(res, 400, { error: 'send { id, note }' })
      if (!store.getRow(id)) return send(res, 404, { error: 'no such check' })
      store.addFeedback(id, note)
      return send(res, 200, { ok: true })
    }
    if (req.method === 'GET' && url.pathname === '/stats') return send(res, 200, { ...store.stats(), running, waiting: waiting.length })
    return send(res, 404, { error: 'not found' })
  } catch (e) {
    console.error('[http]', e)
    if (!res.headersSent) send(res, 500, { error: 'server error' })
  }
})

// a check cut off by a restart is started again
for (const row of store.unfinished()) enqueue(row.id)

server.listen(PORT, () => console.log(`calm-filter check server on :${PORT} (${CHECK_MODEL}, effort ${CHECK_EFFORT})`))
