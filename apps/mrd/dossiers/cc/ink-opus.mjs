// The Inkmini test, the Claude side (OLA-601): the same Chile job on a Claude model through the plan's login.
//
//   node cc/ink-opus.mjs chile --mode scratch --tag opus   [--model claude-opus-5-5] [--effort high] [--workers 3] [--only labor_c,family]
//   node cc/ink-opus.mjs chile --mode packet  --tag packet
//   node cc/ink-opus.mjs argentina --mode packet --step back2000 --tag back-fill-packet --fill 8     (the decider may fetch a missing text: 8 search/read calls)
//   node cc/ink-opus.mjs argentina --mode packet --step forward --tag fwd-packet     (forward / back2000: Opus decides the history job from Inkmini's packet)
//
// scratch: the model searches, reads and decides, with the brief and the tools Inkmini had (ink/ink.py job|tool|accept:
//          the Studio's Brave search, compile.py's reader, the MRD's site blocked, at most 30 calls a job).
// packet:  no web; the model decides from what Inkmini found (ink.py builds the packet from ink/results/).
// Writes ink/results-<tag>/code-<slug>-<key>.json in the shape ink/grade.py reads, with the cost of each job. Restartable.
// Nothing is written to a database. strictMcpConfig + disableClaudeAiConnectors keep the account's connectors out of the
// session: without them every turn carried about 200,000 tokens of their tool lists ($3.20 for a two-turn job, Dec 3).
import { query, tool, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const DOSSIERS = dirname(dirname(fileURLToPath(import.meta.url)))
const args = process.argv.slice(2), slug = args[0]
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const MODE = opt('--mode', 'scratch'), TAG = opt('--tag'), MODEL = opt('--model', 'claude-opus-5-5'), EFFORT = opt('--effort', 'high')
const STEP = opt('--step', 'code')
const EXTRA = [...(opt('--leads') ? ['--leads', opt('--leads')] : []), ...(opt('--from') ? ['--from', opt('--from')] : []), ...(opt('--fill') ? ['--fill', opt('--fill')] : [])]   // the acts list, and which Inkmini run the packets come from
const WORKERS = Number(opt('--workers', MODE === 'packet' ? 2 : 3)), ONLY = opt('--only') ? opt('--only').split(',') : null
if (!slug || !TAG || !['scratch', 'packet'].includes(MODE)) { console.error('usage: node cc/ink-opus.mjs <slug> --mode scratch|packet --tag <name> [--model m] [--effort e] [--workers n] [--only keys]'); process.exit(2) }
const RESULTS = join(DOSSIERS, 'ink', `results-${TAG}`); mkdirSync(RESULTS, { recursive: true })
const say = (...a) => console.log(`[${new Date().toTimeString().slice(0, 8)}]`, ...a)
const childEnv = () => { const e = { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: 'mrd-ink-test/0.1' }; for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX']) delete e[k]; return e }

function py(argv, input) {
  return new Promise(res => {
    const p = spawn('python3', [join(DOSSIERS, 'ink', 'ink.py'), ...argv, '--mode', MODE, '--step', STEP, '--tag', TAG, ...EXTRA], { cwd: DOSSIERS })
    let out = '', err = ''
    p.stdout.on('data', d => { out += d }); p.stderr.on('data', d => { err += d })
    const t = setTimeout(() => p.kill(), 300_000)
    p.on('close', code => { clearTimeout(t); res({ code, out, err }) })
    if (input != null) p.stdin.write(JSON.stringify(input)); p.stdin.end()
  })
}
const done = name => { const f = join(RESULTS, name + '.json'); return existsSync(f) && JSON.parse(readFileSync(f, 'utf8')).output != null }
const text = t => ({ content: [{ type: 'text', text: t }] })
let limit = false

async function runJob(key) {
  const r = await py(['job', slug, key])
  if (r.code !== 0) { say(`${key}: no job (${r.err.slice(-300)})`); return }
  const job = JSON.parse(r.out), name = job.name
  if (done(name)) return
  const meta = { turns: 0, calls: 0, searches: 0, reads: 0, rejected: 0, error: null, model: MODEL, effort: EFFORT, mode: MODE }
  const opened = [], queries = []; let output = null
  const t0 = Date.now()
  const over = () => meta.calls >= job.budget ? text('The budget of search and read calls is used up. Call `submit` now with what you have; mark low confidence where you could not read the text.') : null
  const tools = [tool('submit', 'Your final answer, once, when the work is done.', { answer: z.any().describe('the object described by this JSON schema: ' + JSON.stringify(job.schema)) },
    async ({ answer }) => {
      if (typeof answer === 'string') { try { answer = JSON.parse(answer) } catch { return text('Not accepted: `answer` must be the JSON object itself.') } }
      const a = await py(['accept', slug, key], answer)
      let v; try { v = JSON.parse(a.out) } catch { return text(`Not accepted: the checker failed (${a.err.slice(-200)}). Call submit again.`) }
      if (v.error) { meta.rejected++; say(`${name}: submit not accepted (${v.error.slice(0, 160)})`); return text(v.error) }
      output = v.ok
      return text('Accepted. You are done: reply with the single word "done" and nothing else.')
    })]
  if (job.web) tools.push(
    tool('web_search', 'Web search. Eight results with snippets; `read` the ones that matter.', { query: z.string() }, async ({ query: q }) => {
      const o = over(); if (o) return o
      meta.calls++; meta.searches++; queries.push(q); say(`${name}: search  ${q.slice(0, 110)}`)
      return text((await py(['tool', 'search', name], { query: q })).out || 'The search failed. Try once more.')
    }),
    tool('read', "Fetch a web page or PDF and return its text. Pass `find` (terms separated by ' | ', e.g. 'Artículo 16 | reunificación familiar') to get the passages around those terms; long laws need `find`.",
      { url: z.string(), find: z.string().nullable().optional().describe("terms separated by ' | '"), max_chars: z.number().int().nullable().optional().describe('2000-20000') }, async inp => {
        const o = over(); if (o) return o
        meta.calls++; meta.reads++; opened.push({ url: String(inp.url || '').trim(), find: inp.find || null }); say(`${name}: read    ${String(inp.url).slice(0, 110)}`)
        const left = job.budget - meta.calls
        return text(((await py(['tool', 'read', name], inp)).out || 'Could not read that page.') + ([10, 5, 2].includes(left) ? `\n\n(${left} search/read calls left. Then submit.)` : ''))
      }))
  const names = tools.map(t => 'mcp__t__' + t.name)
  let result = null
  try {
    for await (const m of query({ prompt: job.user, options: { model: MODEL, effort: EFFORT, systemPrompt: job.system, tools: [], mcpServers: { t: createSdkMcpServer({ name: 't', tools }) },
      allowedTools: names, permissionMode: 'dontAsk', settingSources: [], strictMcpConfig: true, settings: { disableClaudeAiConnectors: true }, persistSession: false, maxTurns: 90, cwd: tmpdir(), env: childEnv() } })) {
      if (m.type === 'rate_limit_event' && m.rate_limit_info?.status === 'rejected') { limit = true; say(`plan limit: ${JSON.stringify(m.rate_limit_info)}`) }
      if (m.type === 'result') { result = m; if (m.subtype !== 'success' && output == null) meta.error = `${m.subtype} ${String(m.result || '').slice(0, 300)}` }
    }
  } catch (e) { if (output == null) meta.error = String(e.message || e).slice(0, 600) }
  if (output == null && !meta.error) meta.error = 'ended without an accepted submit: ' + String(result?.result || '').slice(0, 300)
  if (/usage limit|limit reached|reached your limit|out of (?:extra )?usage/i.test(meta.error || '')) limit = true
  const u = { input: 0, output: 0, cache_read: 0, cache_write: 0 }
  for (const v of Object.values(result?.modelUsage || {})) { u.input += v.inputTokens || 0; u.output += v.outputTokens || 0; u.cache_read += v.cacheReadInputTokens || 0; u.cache_write += v.cacheCreationInputTokens || 0 }
  Object.assign(meta, { turns: result?.num_turns ?? 0, seconds: Math.round((Date.now() - t0) / 1000), out_tokens: u.output, tokens: u, cost_usd: Math.round((result?.total_cost_usd || 0) * 10000) / 10000 })
  writeFileSync(join(RESULTS, name + '.json'), JSON.stringify({ name, output, meta, opened, searches: queries }, null, 1))
  say(`${name}: ${output != null ? 'done' : 'no output'} in ${meta.seconds} s, ${meta.turns} turns, ${meta.searches} searches, ${meta.reads} reads, ${u.output} tokens written, $${meta.cost_usd.toFixed(2)}${meta.error ? ' · ' + meta.error.slice(0, 200) : ''}`)
}

const keys = ONLY?.includes('acts') ? ['acts'] : JSON.parse(readFileSync(join(DOSSIERS, 'codebook.json'), 'utf8')).chunks.map(c => c.key).filter(k => !ONLY || ONLY.includes(k))
if (MODE === 'scratch' && !ONLY) await runJob('map')
const queue = [...keys]
await Promise.all(Array.from({ length: WORKERS }, async () => { while (queue.length && !limit) await runJob(queue.shift()) }))
say(limit ? 'STOPPED AT THE PLAN LIMIT' : 'OPUS DONE')
