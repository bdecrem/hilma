// The second model on this machine (second.mjs): GET /api/fallback's `second`, and one run on it with
// the hosted run's machinery (switch to ola/second, prompt, watch, back to ola/general), audited with
// the gateway's token count. No VM, no gateway: a stand-in for the project's opencode and a small
// server that answers /v1/usage as the gateway does.
// Run: node --test test/second.test.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const tmp = mkdtempSync(path.join(tmpdir(), 'ola-second-'))
process.env.OLA_HOME = path.join(tmp, 'ola')
after(() => rmSync(tmp, { recursive: true, force: true }))
const { openDb } = await import('../db.mjs')
const { makeHosted } = await import('../hosted.mjs')
const { makeSecond, secondConfig } = await import('../second.mjs')

const pause = (ms) => new Promise((r) => setTimeout(r, ms))

test('second: offered when the gateway serves it; a run switches, prompts, switches back, and is audited with tokens only', async () => {
  // The gateway's usage answer: `second` and, per caller, this week's tokens by model.
  const gw = { second: false, tokens: 0 }
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ claude_modes: { oauth: false, api_key: false }, second: gw.second, hosted: null, data: [{ caller: 'ws-p-one', by_model: gw.tokens ? { second: { requests: 1, tokens_in: gw.tokens, tokens_out: 7 } } : {} }] }))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  after(() => server.close())
  const cc = { gateway: `http://127.0.0.1:${server.address().port}`, usageToken: 'u'.repeat(40) }

  const db = openDb(path.join(tmp, 'fd'))
  db.prepare("INSERT INTO teams (slug, name, created_at) VALUES ('tea', 'T', 0)").run()
  const wsId = Number(db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES ('p-one', 'One', 1, 'active', 0)").run().lastInsertRowid)
  const ws = { id: wsId, slug: 'p-one', role: 'member' }

  // The project's opencode: the session's model, the prompts, and whether it is executing.
  const oc = { model: 'general', calls: [], executing: new Set() }
  const workspaces = {
    ensureRunning: async () => {},
    notePrompt: () => {},
    executing: async () => new Set(oc.executing),
    async oc(slug, method, p, body) {
      oc.calls.push(`${method} ${p}${body?.model ? ` ${body.model.providerID}/${body.model.id}` : ''}`)
      if (p.endsWith('/model')) oc.model = body.model.id
      if (p.endsWith('/prompt')) oc.executing.add('ses_a')
      if (method === 'GET' && p === '/api/session/ses_a') return { status: 200, json: { model: { id: oc.model } } }
      return { status: 200, json: {} }
    },
  }
  const turns = []
  const madeBy = { noteFor: () => '', begin: async (slug, t) => (turns.push(t), 't1'), end: async () => {} }
  const lines = []
  const hosted = makeHosted({ db, hc: { file: path.join(tmp, 'gateway-hosted'), capMicroUsd: 0, callers: [] }, cc, workspaces, runCeilingMs: 0, log: (m) => lines.push(m), madeBy })
  after(() => hosted.close())
  const second = makeSecond({ db, sc: secondConfig({}), cc, runner: hosted.runner, log: (m) => lines.push(m) })

  assert.deepEqual(await second.info(), { available: false, name: 'Qwen4' })
  const off = await second.start(ws, null, { request: 'Make a page', conversation: 'ses_a' })
  assert.equal(off.status, 503, 'not set up: refused, nothing sent')
  assert.equal(oc.calls.length, 0)

  gw.second = true
  const r = await second.start(ws, null, { request: 'Make a page', conversation: 'ses_a' })
  assert.equal(r.status, 200)
  assert.equal(r.body.name, 'Qwen4')
  assert.deepEqual(oc.calls.slice(0, 2), ['POST /api/session/ses_a/model ola/second', 'POST /api/session/ses_a/prompt'])
  assert.deepEqual(turns[0], { engine: 'hosted', session: 'ses_a', request: 'Make a page', model: 'second:Qwen4' })
  // While it works: the page's own prompts there wait, and a second run is refused.
  assert.match(hosted.busy('p-one', 'ses_a'), /^Qwen4 is still working/)
  assert.equal((await second.start(ws, null, { request: 'again', conversation: 'ses_a' })).status, 409)
  // It finishes: back to Ola's own model, audited with the tokens the gateway counted during it.
  await pause(800)
  gw.tokens = 120
  oc.executing.clear()
  for (let i = 0; i < 40 && hosted.busy('p-one', 'ses_a'); i++) await pause(100)
  await pause(300)
  assert.equal(oc.model, 'general')
  const row = db.prepare("SELECT tokens_in, tokens_out, cost_micro_usd, name_ref FROM audit WHERE action = 'second_used'").get()
  assert.deepEqual({ ...row }, { tokens_in: 120, tokens_out: 7, cost_micro_usd: null, name_ref: null })
})
