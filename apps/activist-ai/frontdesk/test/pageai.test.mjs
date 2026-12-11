// AI in pages Ola builds (pageai.mjs): a call answers; the caps refuse in plain words; the input and reply
// are capped; busy is said, never a hang; the app server's gateway caller is kept in the tokens file; a
// published page's address is passed on by the site's own rules (sites.mjs aiRewrites).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { openDb } from '../db.mjs'
import { LIMITS, MESSAGES, isAiPath, makePageAi, pagesToken, readAsk } from '../pageai.mjs'
import { vercelJson } from '../sites.mjs'

async function setup({ limits = LIMITS, gatewayAnswer = () => ({ status: 200, json: { choices: [{ message: { content: ' A plain summary. ' } }] } }) } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'ola-pageai-test-'))
  const db = openDb(path.join(dir, 'data'))
  const tokensFile = path.join(dir, 'gateway-tokens')
  writeFileSync(tokensFile, 'GATEWAY_TOKENS=ws-abc:xyz\n', { mode: 0o600 })
  const sent = []
  const request = async (url, init) => {
    const body = JSON.parse(init.body)
    sent.push({ url, auth: init.headers.authorization, body })
    const a = gatewayAnswer(body, sent.length)
    return { status: a.status, json: async () => a.json ?? {} }
  }
  let t = Date.parse('2026-12-09T12:00:00Z')
  const ai = makePageAi({ db, gateway: 'http://127.0.0.1:4180', tokensFile, hashKey: randomBytes(32), limits, request, now: () => t })
  const server = http.createServer((req, res) => ai.handle(req, res, { key: 'proj-a', address: req.headers['x-test-address'] ?? '203.0.113.7' }))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${server.address().port}/v/x/ola/ai`
  const call = async (body, address) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain', ...(address ? { 'x-test-address': address } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) })
    return { status: r.status, json: await r.json().catch(() => null), headers: r.headers }
  }
  return { db, ai, sent, call, tokensFile, url, close: () => server.close(), advance: (ms) => (t += ms) }
}

test('a call answers: the page gets the model’s text; the gateway gets general, the page’s words and a capped reply, as the caller pages', async () => {
  const s = await setup()
  try {
    const r = await s.call({ system: 'Summarize letters from landlords in plain words.', prompt: 'Dear tenant, the rent goes up by 4% on March 1.', max_tokens: 99999 })
    assert.equal(r.status, 200)
    assert.deepEqual(r.json, { text: 'A plain summary.' })
    assert.equal(r.headers.get('access-control-allow-origin'), '*')
    const g = s.sent[0]
    assert.equal(g.url, 'http://127.0.0.1:4180/v1/chat/completions')
    assert.equal(g.body.model, 'general')
    assert.equal(g.body.max_tokens, LIMITS.maxTokens)
    assert.deepEqual(g.body.messages.map((m) => m.role), ['system', 'user'])
    assert.ok(!('tools' in g.body))
    const token = pagesToken(s.tokensFile, { add: false })
    assert.equal(g.auth, `Bearer ${token}`)
    // The caller is added beside the workspaces' entries, which stay; mode 600.
    assert.match(readFileSync(s.tokensFile, 'utf8'), /^GATEWAY_TOKENS=ws-abc:xyz,pages:[0-9a-f]{48}\n$/)
    assert.equal(statSync(s.tokensFile).mode & 0o777, 0o600)
    assert.equal(s.ai.countToday('proj-a'), 1)
    // A conversation, too.
    assert.equal((await s.call({ messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello.' }, { role: 'user', content: 'Summarize: x' }] })).status, 200)
  } finally {
    s.close()
  }
})

test('the caps refuse in plain words: per address a minute and a day, per page a day; counts only are kept', async () => {
  const s = await setup({ limits: { ...LIMITS, perAddressMinute: 2, perAddressDay: 3, perPageDay: 4 } })
  try {
    assert.equal((await s.call({ prompt: 'a' })).status, 200)
    assert.equal((await s.call({ prompt: 'b' })).status, 200)
    const m = await s.call({ prompt: 'c' })
    assert.deepEqual([m.status, m.json.error, m.json.message, m.headers.get('retry-after')], [429, 'limit', MESSAGES.minute, '60'])
    s.advance(61_000)
    assert.equal((await s.call({ prompt: 'd' })).status, 200)
    s.advance(61_000)
    const d = await s.call({ prompt: 'e' })
    assert.deepEqual([d.status, d.json.message], [429, MESSAGES.addressDay])
    // Another visitor still gets one, then the page's day is used up for everyone.
    assert.equal((await s.call({ prompt: 'f' }, '198.51.100.9')).status, 200)
    const p = await s.call({ prompt: 'g' }, '198.51.100.10')
    assert.deepEqual([p.status, p.json.message], [429, MESSAGES.pageDay])
    // Tomorrow it answers again.
    s.advance(86_400_000)
    assert.equal((await s.call({ prompt: 'h' }, '198.51.100.10')).status, 200)
    // Only counts: a key and a number, no words, no address.
    const rows = s.db.prepare('SELECT day, key, n FROM page_ai_counts').all()
    assert.ok(rows.every((r) => /^(page:proj-a|ip:[0-9a-f]{24})$/.test(r.key)))
    assert.ok(!JSON.stringify(rows).includes('198.51.100'))
  } finally {
    s.close()
  }
})

test('input too long, a bad request and a busy model each get their plain answer; nothing hangs', async () => {
  const s = await setup({ gatewayAnswer: (_b, n) => (n === 1 ? { status: 503 } : { status: 500 }) })
  try {
    const long = await s.call({ prompt: 'x'.repeat(LIMITS.maxInputChars + 1) })
    assert.deepEqual([long.status, long.json.message], [413, MESSAGES.tooLong])
    const huge = await s.call({ prompt: 'x'.repeat(LIMITS.bodyBytes + 10) })
    assert.equal(huge.status, 413)
    assert.equal((await s.call('not json')).status, 400)
    assert.equal((await s.call({ messages: [{ role: 'system', content: 'x' }] })).status, 400)
    assert.equal((await s.call({ messages: [{ role: 'user', content: 'x' }], tools: [] })).status, 503, 'tools are not passed on; the model is asked plainly (busy here)')
    assert.ok(!('tools' in s.sent[0].body))
    const b = await s.call({ prompt: 'hello' })
    assert.deepEqual([b.status, b.json.error, b.headers.get('retry-after')], [503, 'busy', '30'])
    assert.equal(s.ai.countToday('proj-a'), 0, 'an answer that did not come is not counted')
  } finally {
    s.close()
  }
})

test('the address: ola/ai beside a page, at any depth; the published site passes it on to the app server', () => {
  for (const p of ['/ola/ai', '/journal/ola/ai', '/v/abc/flyer/ola/ai', '/x/ola/ai/']) assert.ok(isAiPath(p), p)
  for (const p of ['/ola/aid', '/ola/ai/x', '/cola/ai', '/ola']) assert.ok(!isAiPath(p), p)
  assert.equal(readAsk({ prompt: 'hi', max_tokens: 50 }).maxTokens, 50)
  const v = JSON.parse(vercelJson('https://app.ola.cx'))
  assert.ok(v.rewrites.filter((r) => r.source.includes('/ola/ai')).every((r) => r.destination === 'https://app.ola.cx/ola/ai/site/:name'))
  assert.ok(v.rewrites.filter((r) => r.source.includes('/ola/search')).every((r) => r.destination === 'https://app.ola.cx/ola/search/site/:name'))
  assert.ok(v.rewrites.some((r) => r.source === '/:name/ola/ai') && v.rewrites.some((r) => r.source === '/:name/:path*/ola/ai'))
  assert.equal(JSON.parse(vercelJson()).rewrites, undefined)
})
