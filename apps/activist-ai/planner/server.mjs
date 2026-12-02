#!/usr/bin/env node
// The planner (OLA-582): Inkling 2 Small on the Studio writes a big build's master plan, the gateway's
// chat name `planner`. 127.0.0.1:4167 only, no key (the gateway is its only caller).
//
// Small (ops/studio/big-model.sh, llama.cpp, 285 GB read from the SSD, 1.3 to 1.5 tokens a second) does
// not fit beside Ola's own model: `big-model.sh start inkling2-small` unloads Ola's model, and
// `big-model.sh back` loads it again. A plan takes about an hour, longer than any request may stay open
// through the gateway, so the route is asynchronous on the same request:
//
//   POST /v1/chat/completions {messages, max_tokens}   the first time: the plan starts, 425 at once;
//        the same request again (same messages): 425 while it is written, 200 with the plan when it is
//        done (kept for an hour), 500 when it failed (kept for an hour, so it is never started twice);
//        a different request while one is written: 503 (the caller asks Ola's own model instead).
//
// One plan at a time, at most 2.5 hours, and `back` always runs after it: on an answer, an error, the
// time limit, and at start-up when a marker says a plan of this service was in flight when it stopped.
// Nothing about a plan is logged but its length and minutes.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { homedir } from 'node:os'
import path from 'node:path'

const PORT = Number(process.env.OLA_PLANNER_PORT || 4167)
const HOME = homedir()
const BIG = process.env.OLA_PLANNER_BIG || path.join(import.meta.dirname, '../ops/studio/big-model.sh')
const KEY = path.join(HOME, '.ola/bigmodel.key')
const MARK = path.join(HOME, '.ola/planner.busy')
const UP = process.env.OLA_PLANNER_UPSTREAM || 'http://127.0.0.1:8090/v1/chat/completions'
const LIMIT_MS = Number(process.env.OLA_PLANNER_LIMIT_MS || 150 * 60_000)
const KEEP_MS = 60 * 60_000
const CTX = 16384
// At least 9,000 tokens for thinking and the plan (night.mjs, Nov 28); more when the prompt leaves room in 16,384.
const MIN_OUT = 9000
const outFor = (chars) => Math.min(14000, CTX - Math.ceil(chars / 3) - 256)
const log = (m) => console.log(`${new Date().toISOString()} planner: ${m}`)

let busy = null // { key, started, ctrl }
const done = new Map() // key -> { at, status, body }

function bm(...args) {
  return new Promise((resolve) => {
    const c = spawn('/bin/zsh', [BIG, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    c.stdout.on('data', (d) => (out += d))
    c.stderr.on('data', (d) => (out += d))
    c.on('exit', (code) => resolve({ code, out: out.trim().split('\n').slice(-2).join(' ').slice(0, 300) }))
  })
}

async function back(why) {
  const r = await bm('back')
  rmSync(MARK, { force: true })
  log(`Ola's own model loaded again (${why}): ${r.code === 0 ? 'answering' : `NOT answering: ${r.out}`}`)
}

async function plan(key, messages, maxOut) {
  const t0 = Date.now()
  const ctrl = new AbortController()
  busy = { key, started: t0, ctrl }
  writeFileSync(MARK, String(process.pid))
  const timer = setTimeout(() => ctrl.abort(new Error('the 2.5-hour limit passed')), LIMIT_MS)
  let text = ''
  let think = 0
  let err = null
  try {
    log("starting Inkling 2 Small; Ola's own model is unloaded until the plan is written")
    const s = await bm('start', 'inkling2-small')
    if (s.code !== 0) throw new Error(`Inkling 2 Small did not start: ${s.out}`)
    if (ctrl.signal.aborted) throw ctrl.signal.reason
    const res = await fetch(UP, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { authorization: `Bearer ${readFileSync(KEY, 'utf8').trim()}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'big', stream: true, max_tokens: maxOut, reasoning_effort: 'medium', messages }),
    })
    if (!res.ok) throw new Error(`the model server answered ${res.status}`)
    const dec = new TextDecoder()
    let buf = ''
    for await (const chunk of res.body) {
      buf += dec.decode(chunk, { stream: true })
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim()
        buf = buf.slice(i + 1)
        if (!line.startsWith('data: ') || line === 'data: [DONE]') continue
        try {
          const d = JSON.parse(line.slice(6)).choices?.[0]?.delta || {}
          if (d.content) text += d.content
          if (d.reasoning_content || d.reasoning) think += String(d.reasoning_content || d.reasoning).length
        } catch {}
      }
    }
  } catch (e) {
    err = String(e?.message || e).slice(0, 200)
  } finally {
    clearTimeout(timer)
    await back(err ? 'after a failure' : 'after the plan')
    busy = null
  }
  const min = Math.round((Date.now() - t0) / 60000)
  if (err || !text.trim()) {
    log(`no plan after ${min} min: ${err || `an empty answer (${think} characters of thinking)`}`)
    done.set(key, { at: Date.now(), status: 500, body: { error: { message: 'the planner gave no plan', type: 'server_error' } } })
    return
  }
  log(`plan written in ${min} min: ${text.trim().length} characters (${think} characters of thinking before it)`)
  done.set(key, {
    at: Date.now(),
    status: 200,
    body: { id: `plan-${key.slice(0, 12)}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: 'big', minutes: min,
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: text.trim() } }] },
  })
}

const send = (res, status, obj, headers = {}) => {
  const data = Buffer.from(JSON.stringify(obj))
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': data.length, ...headers })
  res.end(data)
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/health' || req.url === '/v1/models'))
    return send(res, 200, { object: 'list', data: [{ id: 'big', object: 'model' }], busy: busy ? Math.round((Date.now() - busy.started) / 60000) : null })
  if (req.method !== 'POST' || req.url.replace(/\/+$/, '') !== '/v1/chat/completions') return send(res, 404, { error: { message: 'not found' } })
  const parts = []
  let n = 0
  req.on('data', (c) => {
    n += c.length
    if (n <= 4 * 1024 * 1024) parts.push(c)
  })
  req.on('end', () => {
    let body
    try {
      body = JSON.parse(Buffer.concat(parts).toString('utf8'))
    } catch {
      return send(res, 400, { error: { message: 'not JSON' } })
    }
    const messages = Array.isArray(body?.messages) ? body.messages.filter((m) => typeof m?.content === 'string').map((m) => ({ role: m.role === 'system' ? 'system' : 'user', content: m.content })) : []
    if (!messages.length) return send(res, 400, { error: { message: 'no messages' } })
    // A plan is asked without tools; anything with tools (an agent's step, the model check) is not a plan.
    if (Array.isArray(body.tools) && body.tools.length) return send(res, 400, { error: { message: 'the planner takes no tools' } })
    // The prompt and the plan must fit Small's 16,384 tokens (about 3 characters a token, counted high).
    const chars = messages.reduce((a, m) => a + m.content.length, 0)
    if (outFor(chars) < MIN_OUT) return send(res, 413, { error: { message: 'the request is too long for the planner' } })
    const key = createHash('sha256').update(JSON.stringify(messages)).digest('hex')
    for (const [k, v] of done) if (Date.now() - v.at > KEEP_MS) done.delete(k)
    const d = done.get(key)
    if (d) return send(res, d.status, d.body)
    if (busy?.key === key) return send(res, 425, { error: { message: `the plan is being written (${Math.round((Date.now() - busy.started) / 60000)} min so far)`, type: 'in_progress' } }, { 'Retry-After': '60' })
    if (busy) return send(res, 503, { error: { message: 'the planner is writing another plan', type: 'overloaded_error' } })
    // The caller's max_tokens when it asks for less (ola-build asks 9,000, as night.mjs did; a check asks 20).
    plan(key, messages, Math.min(outFor(chars), Number(body.max_tokens) > 0 ? Number(body.max_tokens) : Infinity))
    send(res, 425, { error: { message: 'the plan is being written', type: 'in_progress' } }, { 'Retry-After': '60' })
  })
})

// A plan of this service was in flight when it stopped: Ola's own model must come back.
if (existsSync(MARK)) await back('a plan was cut off when the planner stopped')
server.listen(PORT, '127.0.0.1', () => log(`listening on 127.0.0.1:${PORT}`))
for (const sig of ['SIGTERM', 'SIGINT'])
  process.on(sig, async () => {
    if (busy) {
      busy.ctrl.abort(new Error('the planner was stopped'))
      await back('the planner was stopped')
    }
    process.exit(0)
  })
