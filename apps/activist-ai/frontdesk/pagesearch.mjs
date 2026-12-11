// Web search in pages Ola builds (2026-12-09; README "Web search in pages Ola builds"), the twin of
// pageai.mjs. Bart asked that apps Ola builds can call web search and AI; a "latest news" page with a
// refresh button called a search address that did not exist. A page asks `ola/search/` beside it
// (POST, JSON) and gets results from the same web search Ola itself uses (the gateway's /web/search,
// Brave), through the gateway as the caller `pages`, which may search without a project's grant:
// the caps here are the gate. A search never waits behind the model's queue (it is not a model call).
//
//   request   {"q": "…", "count": 1..10} (count optional, 6); any content type (text/plain: no preflight)
//   answer    200 {"results": [{"title", "url", "snippet", "date"}]} (date: the search's own "age" of
//             the result, e.g. "2 days ago" or "December 8, 2026", or null); 400 {"error":"bad_request"},
//             413 {"error":"too_long"}, 429 {"error":"limit"} (Retry-After), 503 {"error":"busy"}
//             (Retry-After); each with a plain "message" the page can show as it is
//
// Caps (LIMITS, one place): searches cost money, so tighter than AI. Counts only are kept (in
// page_ai_counts, keys `search:page:<page>` and `search:ip:<keyed hash>`), never the words, never
// the address. Nothing a page sends is logged.
import { createHmac } from 'node:crypto'
import { pagesToken } from './pageai.mjs'

export const LIMITS = {
  perPageDay: 100, // searches a day for one project's pages (preview, app and published page together)
  perAddressMinute: 3,
  perAddressDay: 20,
  maxQueryChars: 200,
  maxCount: 10,
  defaultCount: 6,
  bodyBytes: 4 * 1024,
  timeoutMs: 30_000,
}

/** LIMITS with any of OLA_FD_PAGE_SEARCH_PER_PAGE_DAY, _PER_ADDRESS_MINUTE, _PER_ADDRESS_DAY set. */
export function pageSearchLimits(env = process.env) {
  const n = (k, d) => (/^\d+$/.test(env[k] ?? '') && Number(env[k]) > 0 ? Number(env[k]) : d)
  return { ...LIMITS, perPageDay: n('OLA_FD_PAGE_SEARCH_PER_PAGE_DAY', LIMITS.perPageDay), perAddressMinute: n('OLA_FD_PAGE_SEARCH_PER_ADDRESS_MINUTE', LIMITS.perAddressMinute), perAddressDay: n('OLA_FD_PAGE_SEARCH_PER_ADDRESS_DAY', LIMITS.perAddressDay) }
}

export const MESSAGES = {
  bad: 'The page sent a search that cannot be read. Send {"q": "your words"}.',
  tooLong: 'These search words are too long. Use fewer words and try again.',
  minute: 'Too many searches in a minute. Wait a minute and try again.',
  addressDay: 'You have reached today’s limit of searches on this page. Try again tomorrow.',
  pageDay: 'This page has reached today’s limit of searches. Try again tomorrow.',
  busy: 'The search is busy right now. Try again in a minute.',
  failed: 'The search could not be done just now. Try again in a minute.',
}

/** A path that is a page's search address: "ola/search" as its last two parts (a trailing slash too). */
export const isSearchPath = (p) => /(?:^|\/)ola\/search\/?$/.test(p)

const day = (ms) => new Date(ms).toISOString().slice(0, 10)

/** The search a page sent, checked: { q, count } or { error, status, message }. */
export function readSearch(body, limits = LIMITS) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.q !== 'string') return { status: 400, error: 'bad_request', message: MESSAGES.bad }
  const q = body.q.replace(/\s+/g, ' ').trim()
  if (!q) return { status: 400, error: 'bad_request', message: MESSAGES.bad }
  if (q.length > limits.maxQueryChars) return { status: 413, error: 'too_long', message: MESSAGES.tooLong }
  if (body.count !== undefined && !(Number.isSafeInteger(body.count) && body.count > 0)) return { status: 400, error: 'bad_request', message: MESSAGES.bad }
  return { q, count: Math.min(body.count ?? limits.defaultCount, limits.maxCount) }
}

export function makePageSearch({ db, gateway, tokensFile, hashKey, limits = LIMITS, log = () => {}, request = fetch, now = Date.now }) {
  const minute = new Map() // address hash -> times in the last minute (memory only)
  const get = db.prepare('SELECT n FROM page_ai_counts WHERE day = ? AND key = ?')
  const bump = db.prepare('INSERT INTO page_ai_counts (day, key, n) VALUES (?, ?, 1) ON CONFLICT (day, key) DO UPDATE SET n = n + 1')
  const countOf = (d, key) => get.get(d, key)?.n ?? 0
  const addressRef = (address) => createHmac('sha256', hashKey).update(`page search\0${address}`).digest('hex').slice(0, 24)

  function send(res, status, body, headers = {}) {
    if (res.req && !res.req.complete) headers = { connection: 'close', ...headers }
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'x-content-type-options': 'nosniff', ...headers })
    res.end(JSON.stringify(body))
  }

  async function readBody(req) {
    const chunks = []
    let n = 0
    for await (const c of req) {
      n += c.length
      if (n > limits.bodyBytes) return { tooBig: true }
      chunks.push(c)
    }
    try {
      return { body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }
    } catch {
      return { body: null }
    }
  }

  async function search(q, count) {
    for (let tries = 0; tries < 2; tries++) {
      const token = pagesToken(tokensFile)
      if (!token) return { status: 502 }
      const r = await request(`${gateway}/web/search`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ q, count }),
        signal: AbortSignal.timeout(limits.timeoutMs),
      })
      if (r.status === 401 && tries === 0) {
        await new Promise((ok) => setTimeout(ok, 3500))
        continue
      }
      const j = await r.json().catch(() => null)
      return { status: r.status, results: Array.isArray(j?.results) ? j.results : null }
    }
    return { status: 502 }
  }

  return {
    limits,
    isSearchPath,
    /** One search from a page. `key` names the page's project or site; `address` is the visitor's (only its keyed hash is kept). */
    async handle(req, res, { key, address }) {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600', 'cache-control': 'no-store' })
        return res.end()
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'bad_request', message: MESSAGES.bad }, { allow: 'POST' })
      const t = now()
      const d = day(t)
      const who = addressRef(address)
      const times = (minute.get(who) ?? []).filter((x) => x > t - 60_000)
      if (times.length >= limits.perAddressMinute) return minute.set(who, times), send(res, 429, { error: 'limit', message: MESSAGES.minute }, { 'retry-after': '60' })
      times.push(t)
      minute.set(who, times)
      if (minute.size > 50_000) for (const [k, v] of minute) if (!v.some((x) => x > t - 60_000)) minute.delete(k)
      const untilTomorrow = String(Math.max(60, Math.ceil((Date.parse(`${d}T00:00:00Z`) + 86_400_000 - t) / 1000)))
      if (countOf(d, `search:ip:${who}`) >= limits.perAddressDay) return send(res, 429, { error: 'limit', message: MESSAGES.addressDay }, { 'retry-after': untilTomorrow })
      if (countOf(d, `search:page:${key}`) >= limits.perPageDay) return send(res, 429, { error: 'limit', message: MESSAGES.pageDay }, { 'retry-after': untilTomorrow })
      const got = await readBody(req)
      if (got.tooBig) return send(res, 413, { error: 'too_long', message: MESSAGES.tooLong }, { connection: 'close' })
      const s = readSearch(got.body, limits)
      if (s.error) return send(res, s.status, { error: s.error, message: s.message })
      // Counted before the call: a search costs whether or not it comes back.
      bump.run(d, `search:page:${key}`)
      bump.run(d, `search:ip:${who}`)
      const started = now()
      let r
      try {
        r = await search(s.q, s.count)
      } catch {
        r = { status: 504 }
      }
      log(`page search: ${r.status} in ${Math.round((now() - started) / 100) / 10} s`)
      if (r.status === 200 && r.results) {
        const results = r.results
          .filter((x) => x && typeof x.url === 'string')
          .slice(0, s.count)
          .map((x) => ({ title: String(x.title ?? ''), url: x.url, snippet: String(x.snippet ?? ''), date: typeof x.age === 'string' && x.age ? x.age : null }))
        return send(res, 200, { results })
      }
      if (r.status === 429) return send(res, 503, { error: 'busy', message: MESSAGES.busy }, { 'retry-after': '30' })
      return send(res, 503, { error: 'busy', message: MESSAGES.failed }, { 'retry-after': '30' })
    },
    /** Today's searches for one page's key (admin, tests). */
    countToday: (key) => countOf(day(now()), `search:page:${key}`),
  }
}
