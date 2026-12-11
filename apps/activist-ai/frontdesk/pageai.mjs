// AI in pages Ola builds (2026-12-09; README "AI in pages Ola builds"). Bart: "add commands for ... 2, AI
// features". A page Ola built asks its own address, `ola/ai` beside it (POST, JSON), and gets the model's
// answer: in the preview (/v/<grant>/…/ola/ai on app.ola.cx), an app on <project>.ola-app.cx (…/ola/ai)
// and a page published on sites.ola.cx (…/ola/ai, which the site's vercel.json passes on to
// <app server>/ola/ai/site/<name>). The model is Ola's own (the gateway's `general`, on this machine),
// through the gateway as the caller `pages`, which the gateway serves second in line to people, one at
// a time, with a short wait then "busy" (gateway/server.mjs, the page line).
//
//   request   {"prompt": "…"} or {"messages": [{"role": "user"|"assistant", "content": "…"}, …]},
//             optional "system" and "max_tokens"; any content type (a page sends text/plain so the
//             browser asks no preflight)
//   answer    200 {"text": "…"}; 400 {"error":"bad_request"}, 413 {"error":"too_long"},
//             429 {"error":"limit"} (Retry-After), 503 {"error":"busy"} (Retry-After); each with a
//             plain "message" the page can show as it is
//
// Caps (LIMITS, one place): per page a day, per visitor's address a minute and a day; input size;
// reply length. Counts only are kept (page_ai_counts): the page's key and a keyed hash of the address,
// never words, never the address. Nothing a page sends is logged.
import { createHmac, randomBytes } from 'node:crypto'
import { chmodSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

export const LIMITS = {
  perPageDay: 300, // answers a day for one project's pages (preview, app and published page together)
  perAddressMinute: 6,
  perAddressDay: 60,
  maxInputChars: 12_000, // the system text and every message together
  maxMessages: 24,
  maxTokens: 800, // the reply's length; the gateway caps it again (GATEWAY_PAGES_MAX_TOKENS)
  bodyBytes: 64 * 1024,
  timeoutMs: 120_000,
}
export const CALLER = 'pages'

/** LIMITS with any of OLA_FD_PAGE_AI_PER_PAGE_DAY, _PER_ADDRESS_MINUTE, _PER_ADDRESS_DAY set in the environment. */
export function pageAiLimits(env = process.env) {
  const n = (k, d) => (/^\d+$/.test(env[k] ?? '') && Number(env[k]) > 0 ? Number(env[k]) : d)
  return { ...LIMITS, perPageDay: n('OLA_FD_PAGE_AI_PER_PAGE_DAY', LIMITS.perPageDay), perAddressMinute: n('OLA_FD_PAGE_AI_PER_ADDRESS_MINUTE', LIMITS.perAddressMinute), perAddressDay: n('OLA_FD_PAGE_AI_PER_ADDRESS_DAY', LIMITS.perAddressDay) }
}

export const MESSAGES = {
  bad: 'The page sent a request the AI cannot read.',
  tooLong: 'This text is too long for the AI here. Shorten it and try again.',
  minute: 'Too many tries in a minute. Wait a minute and try again.',
  addressDay: 'You have reached today’s limit of AI answers on this page. Try again tomorrow.',
  pageDay: 'This page has reached today’s limit of AI answers. Try again tomorrow.',
  busy: 'The AI is busy right now. Try again in a minute.',
  failed: 'The AI could not answer just now. Try again in a minute.',
}

/** A path that is a page's AI address: "ola/ai" as its last two parts (a trailing slash too). */
export const isAiPath = (p) => /(?:^|\/)ola\/ai\/?$/.test(p)

const day = (ms) => new Date(ms).toISOString().slice(0, 10)

/** The request a page sent, checked and turned into chat messages; or { error, status }. */
export function readAsk(body, limits = LIMITS) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { status: 400, error: 'bad_request', message: MESSAGES.bad }
  let messages
  if (typeof body.prompt === 'string' && body.messages === undefined) messages = [{ role: 'user', content: body.prompt }]
  else if (Array.isArray(body.messages)) messages = body.messages
  else return { status: 400, error: 'bad_request', message: MESSAGES.bad }
  if (!messages.length || messages.length > limits.maxMessages) return { status: messages.length ? 413 : 400, error: messages.length ? 'too_long' : 'bad_request', message: messages.length ? MESSAGES.tooLong : MESSAGES.bad }
  const clean = []
  for (const m of messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') return { status: 400, error: 'bad_request', message: MESSAGES.bad }
    clean.push({ role: m.role, content: m.content })
  }
  if (clean.at(-1).role !== 'user' || !clean.at(-1).content.trim()) return { status: 400, error: 'bad_request', message: MESSAGES.bad }
  if (body.system !== undefined && typeof body.system !== 'string') return { status: 400, error: 'bad_request', message: MESSAGES.bad }
  const system = body.system ?? ''
  const size = system.length + clean.reduce((n, m) => n + m.content.length, 0)
  if (size > limits.maxInputChars) return { status: 413, error: 'too_long', message: MESSAGES.tooLong }
  const asked = Number.isSafeInteger(body.max_tokens) && body.max_tokens > 0 ? body.max_tokens : limits.maxTokens
  return { messages: system.trim() ? [{ role: 'system', content: system }, ...clean] : clean, maxTokens: Math.min(asked, limits.maxTokens) }
}

/**
 * The app server's caller for the gateway: `pages:<token>` in the gateway's tokens file (ws.mjs keeps
 * an entry that is not a workspace's byte for byte). Added once, by rename, mode 600; read on each use.
 */
export function pagesToken(file, { add = true } = {}) {
  let text = ''
  try {
    text = readFileSync(file, 'utf8').trim()
  } catch {}
  if (text && !/^GATEWAY_TOKENS=[^\n]*$/.test(text)) return null
  const entries = text ? text.slice('GATEWAY_TOKENS='.length).split(',').filter(Boolean) : []
  const have = entries.find((e) => e.startsWith(`${CALLER}:`))
  if (have) return have.slice(CALLER.length + 1)
  if (!add) return null
  const token = randomBytes(24).toString('hex')
  writeFileSync(`${file}.pages.tmp`, `GATEWAY_TOKENS=${[...entries, `${CALLER}:${token}`].join(',')}\n`, { mode: 0o600 })
  chmodSync(`${file}.pages.tmp`, 0o600)
  renameSync(`${file}.pages.tmp`, file)
  return token
}

export function makePageAi({ db, gateway, tokensFile, hashKey, limits = LIMITS, log = () => {}, request = fetch, now = Date.now }) {
  const minute = new Map() // address hash -> times in the last minute (memory only)
  const get = db.prepare('SELECT n FROM page_ai_counts WHERE day = ? AND key = ?')
  const bump = db.prepare('INSERT INTO page_ai_counts (day, key, n) VALUES (?, ?, 1) ON CONFLICT (day, key) DO UPDATE SET n = n + 1')
  const prune = db.prepare('DELETE FROM page_ai_counts WHERE day < ?')
  let pruned = ''
  const countOf = (d, key) => get.get(d, key)?.n ?? 0
  const addressRef = (address) => createHmac('sha256', hashKey).update(`page ai\0${address}`).digest('hex').slice(0, 24)

  function send(res, status, body, headers = {}) {
    // Answered before the body was read (a limit): the connection closes, so no unread body is left on it.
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

  async function ask(messages, maxTokens) {
    for (let tries = 0; tries < 2; tries++) {
      const token = pagesToken(tokensFile)
      if (!token) return { status: 502 }
      const r = await request(`${gateway}/v1/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'general', messages, max_tokens: maxTokens, stream: false }),
        signal: AbortSignal.timeout(limits.timeoutMs),
      })
      // A token the gateway does not know yet (it reloads the file within seconds) or an entry a
      // workspace's write raced away: written again, asked once more after a moment.
      if (r.status === 401 && tries === 0) {
        await new Promise((ok) => setTimeout(ok, 3500))
        continue
      }
      const j = await r.json().catch(() => null)
      return { status: r.status, text: j?.choices?.[0]?.message?.content }
    }
    return { status: 502 }
  }

  return {
    limits,
    isAiPath,
    /**
     * One call from a page. `key` names the page's project or site for its daily count; `address`
     * is the visitor's address (only its keyed hash is kept).
     */
    async handle(req, res, { key, address }) {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600', 'cache-control': 'no-store' })
        return res.end()
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'bad_request', message: MESSAGES.bad }, { allow: 'POST' })
      const t = now()
      const d = day(t)
      if (pruned !== d) (pruned = d), prune.run(day(t - 2 * 86_400_000))
      const who = addressRef(address)
      const times = (minute.get(who) ?? []).filter((x) => x > t - 60_000)
      if (times.length >= limits.perAddressMinute) return minute.set(who, times), send(res, 429, { error: 'limit', message: MESSAGES.minute }, { 'retry-after': '60' })
      times.push(t)
      minute.set(who, times)
      if (minute.size > 50_000) for (const [k, v] of minute) if (!v.some((x) => x > t - 60_000)) minute.delete(k)
      const untilTomorrow = String(Math.max(60, Math.ceil((Date.parse(`${d}T00:00:00Z`) + 86_400_000 - t) / 1000)))
      if (countOf(d, `ip:${who}`) >= limits.perAddressDay) return send(res, 429, { error: 'limit', message: MESSAGES.addressDay }, { 'retry-after': untilTomorrow })
      if (countOf(d, `page:${key}`) >= limits.perPageDay) return send(res, 429, { error: 'limit', message: MESSAGES.pageDay }, { 'retry-after': untilTomorrow })
      const got = await readBody(req)
      if (got.tooBig) return send(res, 413, { error: 'too_long', message: MESSAGES.tooLong }, { connection: 'close' })
      const a = readAsk(got.body, limits)
      if (a.error) return send(res, a.status, { error: a.error, message: a.message })
      const started = now()
      let r
      try {
        r = await ask(a.messages, a.maxTokens)
      } catch {
        r = { status: 504 }
      }
      log(`page ai: ${r.status} in ${Math.round((now() - started) / 100) / 10} s`)
      if (r.status === 200 && typeof r.text === 'string') {
        bump.run(d, `page:${key}`)
        bump.run(d, `ip:${who}`)
        return send(res, 200, { text: r.text.trim() })
      }
      if (r.status === 503 || r.status === 429) return send(res, 503, { error: 'busy', message: MESSAGES.busy }, { 'retry-after': '30' })
      return send(res, 503, { error: 'busy', message: MESSAGES.failed }, { 'retry-after': '30' })
    },
    /** Today's counts for one page's key (admin, tests). */
    countToday: (key) => countOf(day(now()), `page:${key}`),
  }
}
