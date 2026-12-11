// Web search in pages Ola builds (pagesearch.mjs): a search answers with results; the caps refuse in
// plain words; the words are capped; busy is said, never a hang; only counts are kept.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { openDb } from '../db.mjs'
import { LIMITS, MESSAGES, isSearchPath, makePageSearch, pageSearchLimits, readSearch } from '../pagesearch.mjs'
import { pagesToken } from '../pageai.mjs'

const RESULTS = [
  { title: 'Made-up river news', url: 'https://made-up.invalid/a', snippet: 'A made-up story.', age: '2 hours ago' },
  { title: 'Another', url: 'https://made-up.invalid/b', snippet: 'Second.', age: null },
]

async function setup({ limits = LIMITS, gatewayAnswer = () => ({ status: 200, json: { object: 'search', results: RESULTS } }) } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'ola-pagesearch-test-'))
  const db = openDb(path.join(dir, 'data'))
  const tokensFile = path.join(dir, 'gateway-tokens')
  writeFileSync(tokensFile, 'GATEWAY_TOKENS=ws-abc:xyz\n', { mode: 0o600 })
  const sent = []
  const request = async (url, init) => {
    sent.push({ url, auth: init.headers.authorization, body: JSON.parse(init.body) })
    const a = gatewayAnswer(sent.length)
    return { status: a.status, json: async () => a.json ?? {} }
  }
  let t = Date.parse('2026-12-09T12:00:00Z')
  const ps = makePageSearch({ db, gateway: 'http://127.0.0.1:4180', tokensFile, hashKey: randomBytes(32), limits, request, now: () => t })
  const server = http.createServer((req, res) => ps.handle(req, res, { key: 'proj-a', address: req.headers['x-test-address'] ?? '203.0.113.7' }))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${server.address().port}/v/x/ola/search/`
  const call = async (body, address) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain', ...(address ? { 'x-test-address': address } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) })
    return { status: r.status, json: await r.json().catch(() => null), headers: r.headers }
  }
  return { db, ps, sent, call, tokensFile, close: () => server.close(), advance: (ms) => (t += ms) }
}

test('a search answers: results with title, address, snippet and date; the gateway gets /web/search as the caller pages', async () => {
  const s = await setup()
  try {
    const r = await s.call({ q: '  made-up   river news ', count: 50 })
    assert.equal(r.status, 200)
    assert.deepEqual(r.json.results[0], { title: 'Made-up river news', url: 'https://made-up.invalid/a', snippet: 'A made-up story.', date: '2 hours ago' })
    assert.equal(r.json.results[1].date, null)
    assert.equal(r.headers.get('access-control-allow-origin'), '*')
    assert.equal(s.sent[0].url, 'http://127.0.0.1:4180/web/search')
    assert.deepEqual(s.sent[0].body, { q: 'made-up river news', count: LIMITS.maxCount })
    assert.equal(s.sent[0].auth, `Bearer ${pagesToken(s.tokensFile, { add: false })}`)
    assert.equal(s.ps.countToday('proj-a'), 1)
    assert.equal((await s.call({ q: 'x' })).status, 200)
    assert.equal(s.sent[1].body.count, LIMITS.defaultCount)
  } finally {
    s.close()
  }
})

test('the caps refuse in plain words: per address a minute and a day, per page a day; counts only are kept', async () => {
  const s = await setup({ limits: { ...LIMITS, perAddressMinute: 2, perAddressDay: 3, perPageDay: 4 } })
  try {
    assert.equal((await s.call({ q: 'a' })).status, 200)
    assert.equal((await s.call({ q: 'b' })).status, 200)
    const m = await s.call({ q: 'c' })
    assert.deepEqual([m.status, m.json.error, m.json.message, m.headers.get('retry-after')], [429, 'limit', MESSAGES.minute, '60'])
    s.advance(61_000)
    assert.equal((await s.call({ q: 'd' })).status, 200)
    s.advance(61_000)
    const d = await s.call({ q: 'e' })
    assert.deepEqual([d.status, d.json.message], [429, MESSAGES.addressDay])
    assert.equal((await s.call({ q: 'f' }, '198.51.100.9')).status, 200)
    const p = await s.call({ q: 'g' }, '198.51.100.10')
    assert.deepEqual([p.status, p.json.message], [429, MESSAGES.pageDay])
    s.advance(86_400_000)
    assert.equal((await s.call({ q: 'h' }, '198.51.100.10')).status, 200)
    const rows = s.db.prepare('SELECT key FROM page_ai_counts').all()
    assert.ok(rows.every((r) => /^search:(page:proj-a|ip:[0-9a-f]{24})$/.test(r.key)))
    assert.ok(!JSON.stringify(rows).includes('198.51.100'))
    assert.equal(s.sent.length, 5, 'a refused search never reached the gateway')
  } finally {
    s.close()
  }
})

test('words too long, a bad request and a busy search each get their plain answer; nothing hangs', async () => {
  const s = await setup({ limits: { ...LIMITS, perAddressMinute: 100 }, gatewayAnswer: (n) => (n === 1 ? { status: 429 } : { status: 502 }) })
  try {
    assert.deepEqual([(await s.call({ q: 'x'.repeat(LIMITS.maxQueryChars + 1) })).status], [413])
    assert.equal((await s.call('not json')).status, 400)
    assert.equal((await s.call({ q: '   ' })).status, 400)
    assert.equal((await s.call({ q: 'a', count: -1 })).status, 400)
    const b = await s.call({ q: 'hello' })
    assert.deepEqual([b.status, b.json.error, b.json.message, b.headers.get('retry-after')], [503, 'busy', MESSAGES.busy, '30'])
    assert.equal((await s.call({ q: 'again' })).json.message, MESSAGES.failed)
  } finally {
    s.close()
  }
})

test('the address: ola/search beside a page, at any depth; the limits can be set in the environment', () => {
  for (const p of ['/ola/search', '/news/ola/search', '/v/abc/news/ola/search/', '/x/ola/search/']) assert.ok(isSearchPath(p), p)
  for (const p of ['/ola/searches', '/ola/search/x', '/ola/ai', '/kola/search']) assert.ok(!isSearchPath(p), p)
  assert.equal(readSearch({ q: 'a', count: 3 }).count, 3)
  assert.equal(pageSearchLimits({ OLA_FD_PAGE_SEARCH_PER_PAGE_DAY: '7' }).perPageDay, 7)
})
