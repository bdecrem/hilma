#!/usr/bin/env node
// OLA-379: how much more work does the Studio's one model do when several agents call it at once?
//
// Sends agent-shaped requests (a long prompt, like an opencode step with the repo's context, and a
// few hundred tokens back) to the model server at 1, 2, 3 and 4 at once, several rounds each, and
// prints per level: requests done, total output tokens a second, the median and slowest request,
// and the speed-up over one at a time. A server that serves one request at a time (MTPLX's serial
// scheduler, what cx.ola.model ran on Nov 25) shows a speed-up near 1.0; a batching one more.
//
// As ola on the Studio (the key is read from the file, never printed):
//   node parallel-bench.mjs --url http://127.0.0.1:8080/v1 --key-file ~/.ola/model-key --model inkling
//   node parallel-bench.mjs ... --levels 1,2,3,4 --rounds 2 --prompt-tokens 6000 --out-tokens 300
//   node parallel-bench.mjs ... --json results.json
// A second engine to compare (batching scheduler, a different port, the Ola model left alone):
//   mtplx serve <pack> --port 8090 --scheduler-mode ar_batch   (then --url http://127.0.0.1:8090/v1)
// Self-test, no model: node parallel-bench.mjs --selftest
import http from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'

const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const has = (k) => args.includes(k)

// A long, varied prompt (each request its own, so no shared prefix cache flatters the numbers).
function prompt(n, salt) {
  const words = []
  for (let i = 0; words.length < n * 0.75; i++) words.push(`line${(i * 7919 + salt) % 100003}`, 'const', 'x', '=', 'f(y)', ';')
  return `Request ${salt}. Below is code. Reply with a plain summary of about 250 words.\n\n${words.join(' ')}`
}

async function one(cfg, salt) {
  const t0 = performance.now()
  const r = await fetch(`${cfg.url}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cfg.key ? { authorization: `Bearer ${cfg.key}` } : {}) },
    body: JSON.stringify({ model: cfg.model, messages: [{ role: 'user', content: prompt(cfg.promptTokens, salt) }], max_tokens: cfg.outTokens, stream: false }),
    signal: AbortSignal.timeout(cfg.timeout * 1000),
  })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const j = await r.json()
  const out = j.usage?.completion_tokens ?? 0
  return { seconds: (performance.now() - t0) / 1000, out, in: j.usage?.prompt_tokens ?? 0 }
}

export async function bench(cfg) {
  const rows = []
  let salt = 1
  for (const n of cfg.levels) {
    const t0 = performance.now(), done = [], errors = []
    for (let round = 0; round < cfg.rounds; round++) {
      const rs = await Promise.allSettled(Array.from({ length: n }, () => one(cfg, salt++)))
      for (const x of rs) x.status === 'fulfilled' ? done.push(x.value) : errors.push(x.reason.message)
    }
    const wall = (performance.now() - t0) / 1000
    const secs = done.map((d) => d.seconds).sort((a, b) => a - b)
    const out = done.reduce((s, d) => s + d.out, 0)
    rows.push({ at_once: n, requests: done.length, errors: errors.length, error: errors[0] ?? null, wall_s: +wall.toFixed(1), out_tokens: out,
      tok_s: +(out / wall).toFixed(1), median_s: +(secs[Math.floor(secs.length / 2)] ?? 0).toFixed(1), slowest_s: +(secs.at(-1) ?? 0).toFixed(1) })
    if (!cfg.quiet) console.error(`  ${n} at once: ${done.length} done, ${errors.length} failed, ${wall.toFixed(0)} s`)
  }
  const base = rows.find((r) => r.at_once === 1)?.tok_s
  for (const r of rows) r.speedup = base ? +(r.tok_s / base).toFixed(2) : null
  return rows
}

function table(rows) {
  const h = 'at once | done | failed | output tok/s | speed-up | median s | slowest s'
  return [h, ...rows.map((r) => `${r.at_once} | ${r.requests} | ${r.errors} | ${r.tok_s} | ${r.speedup ?? '-'} | ${r.median_s} | ${r.slowest_s}`)].join('\n')
}

// ---------------------------------------------------------------- self-test against a stand-in server
// Two stand-ins that answer at a fixed 100 tokens a second: one serves one request at a time (the rest
// wait, like a serial scheduler), the other serves up to 4 together at the same speed each (ideal
// batching). The bench must see ~1x and ~Nx.
function standIn(batch) {
  let busy = 0
  const queue = []
  const startNext = () => { while (queue.length && busy < batch) { busy++; queue.shift()() } }
  return http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const { max_tokens } = JSON.parse(body)
      queue.push(() => setTimeout(() => {
        busy--
        res.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 10, completion_tokens: max_tokens } }))
        startNext()
      }, max_tokens * 10))
      startNext()
    })
  })
}

async function selftest() {
  let pass = 0, fail = 0
  const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`) }
  for (const [batch, want] of [[1, [1, 1, 1, 1]], [4, [1, 2, 3, 4]]]) {
    const s = standIn(batch)
    await new Promise((r) => s.listen(0, '127.0.0.1', r))
    const rows = await bench({ url: `http://127.0.0.1:${s.address().port}/v1`, model: 'x', key: null, levels: [1, 2, 3, 4], rounds: 2, promptTokens: 50, outTokens: 30, timeout: 30, quiet: true })
    s.close()
    ok(rows.every((r) => r.errors === 0 && r.requests === r.at_once * 2), `batch ${batch}: every request answered`)
    ok(rows.every((r, i) => Math.abs(r.speedup - want[i]) < 0.25 * want[i]), `batch ${batch}: speed-ups ${rows.map((r) => r.speedup).join(', ')} near ${want.join(', ')}`)
    if (batch === 1) ok(rows[3].slowest_s > rows[3].median_s * 1.3, 'serial: the last of four waits for the others')
  }
  const bad = await bench({ url: 'http://127.0.0.1:1/v1', model: 'x', key: null, levels: [1], rounds: 1, promptTokens: 10, outTokens: 5, timeout: 5, quiet: true })
  ok(bad[0].errors === 1 && bad[0].requests === 0, 'a server that does not answer is counted as failed, not as fast')
  console.log(`${pass} of ${pass + fail}`)
  process.exit(fail ? 1 : 0)
}

if (has('--selftest')) await selftest()
else {
  const keyFile = opt('--key-file')
  const cfg = {
    url: opt('--url', 'http://127.0.0.1:8080/v1'), model: opt('--model', 'inkling'),
    key: keyFile ? readFileSync(keyFile.replace(/^~/, homedir()), 'utf8').trim() : null,
    levels: opt('--levels', '1,2,3,4').split(',').map(Number), rounds: +opt('--rounds', '2'),
    promptTokens: +opt('--prompt-tokens', '6000'), outTokens: +opt('--out-tokens', '300'), timeout: +opt('--timeout', '1200'),
  }
  console.error(`parallel-bench: ${cfg.url} ${cfg.model}, ${cfg.promptTokens} prompt tokens, ${cfg.outTokens} out, ${cfg.rounds} rounds a level`)
  const rows = await bench(cfg)
  console.log(table(rows))
  if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ at: new Date().toISOString(), cfg: { ...cfg, key: undefined }, rows }, null, 2))
}
