// The six-version test (apps/mrd/TEST-STEPS-2026-12-15.md): runs the check jobs test6/test6.py emits, on the plan's login.
//
//   node cc/test6.mjs <country> <job> <research> <check> [--workers 4] [--only k1,k2]
//
// Each job's result goes to test6/results/<name>.json (output + meta: cost at API prices, minutes, pages, searches).
// Never touches a database. Stops starting new jobs when the plan's limit is hit (exit 3).
import { query, tool, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { execFile } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const DOSSIERS = dirname(dirname(fileURLToPath(import.meta.url)))
const RESULTS = join(DOSSIERS, 'test6', 'results'); mkdirSync(RESULTS, { recursive: true })
const args = process.argv.slice(2)
const [country, job, research, check] = args
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const WORKERS = Number(opt('--workers', 4))
const LIMIT_RE = /usage limit|limit reached|reached your limit|hit your (?:[\w-]+ )?limit|limit will reset|out of (?:extra )?usage|rate_limit|API Error: 429/i
const say = (...a) => console.log(`[${new Date().toTimeString().slice(0, 8)}]`, ...a)
const childEnv = () => { const e = { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: 'mrd-test6/0.1' }; for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX']) delete e[k]; return e }
const run = (cmd, argv, timeout = 240_000) => new Promise(res => execFile(cmd, argv, { cwd: DOSSIERS, maxBuffer: 64 << 20, timeout, env: { ...process.env, MRD_SUPABASE_URL: 'http://unused.invalid', MRD_SUPABASE_SERVICE_KEY: 'unused' } },
  (err, stdout, stderr) => res({ code: err ? 1 : 0, stdout: String(stdout), stderr: String(stderr) })))

const tmp = mkdtempSync(join(tmpdir(), 'mrd-t6-')), jobsFile = join(tmp, 'jobs.json')
const emit = await run('python3', [join(DOSSIERS, 'test6', 'test6.py'), 'emit', country, job, research, check, jobsFile, ...(opt('--only') ? ['--only', opt('--only')] : [])])
say(emit.stdout.trim() || emit.stderr.slice(-600))
if (emit.code) process.exit(1)
const JOBS = JSON.parse(readFileSync(jobsFile, 'utf8')).jobs
rmSync(tmp, { recursive: true, force: true })
let limit = false

function reader(meta) {
  return createSdkMcpServer({ name: 'reader', tools: [tool('read', "Fetch a web page or PDF and return its text. Pass `find` (terms separated by ' | ', e.g. 'Artículo 16 | reunificación familiar') to get the passages around those terms; long laws need `find`. Blocked sites are retried in a real browser.",
    { url: z.string(), find: z.string().nullable().describe("terms separated by ' | '"), max_chars: z.number().int().nullable().describe('2000-20000, default 8000') },
    async ({ url, find, max_chars }) => {
      const argv = [join(DOSSIERS, 'history.py'), country, '--read', url, '--max-chars', String(max_chars || 8000), ...(find ? ['--find', find] : [])]
      const r = await run('python3', argv)
      meta.pages.push({ url, find: find || null, ok: !!r.stdout.trim() })
      if (!r.stdout.trim()) return { content: [{ type: 'text', text: `read failed: ${r.stderr.slice(-300)}` }], isError: true }
      return { content: [{ type: 'text', text: r.stdout }] }
    })] })
}

async function one(j) {
  const meta = { model: j.model, effort: j.effort, started: new Date().toISOString(), pages: [], searches: [], cost_usd: 0, error: null, limit: false }
  const t0 = Date.now(); let output = null
  say(`start ${j.name} (${j.qids.length} answers, ${j.model} ${j.effort})`)
  try {
    const q = query({ prompt: j.user, options: {
      model: j.model, effort: j.effort, systemPrompt: j.system,
      tools: j.web ? ['WebSearch'] : [], mcpServers: { reader: reader(meta) },
      allowedTools: j.web ? ['WebSearch', 'mcp__reader__read'] : ['mcp__reader__read'],
      permissionMode: 'dontAsk', settingSources: [], strictMcpConfig: true, settings: { disableClaudeAiConnectors: true }, persistSession: false,
      outputFormat: { type: 'json_schema', schema: j.schema }, maxTurns: j.max_turns, cwd: tmpdir(), env: childEnv() } })
    for await (const m of q) {
      if (m.type === 'assistant') for (const b of m.message?.content || []) { if (b.type === 'tool_use' && b.name === 'WebSearch') meta.searches.push(String(b.input?.query || '')) }
      else if (m.type === 'rate_limit_event' && m.rate_limit_info?.status === 'rejected') meta.limit = true
      else if (m.type === 'result') {
        meta.cost_usd = m.total_cost_usd || 0; meta.turns = m.num_turns; meta.usage = m.usage
        if (m.subtype === 'success' && m.structured_output) output = m.structured_output
        else meta.error = `${m.subtype} ${m.result ? String(m.result).slice(0, 400) : ''}`
      }
    }
  } catch (e) { meta.error = String(e.message || e).slice(0, 600) }
  if (!output && LIMIT_RE.test(meta.error || '')) meta.limit = true
  meta.minutes = Math.round((Date.now() - t0) / 600) / 100
  if (meta.limit) limit = true
  writeFileSync(join(RESULTS, j.name + '.json'), JSON.stringify({ name: j.name, key: j.key, country, job, research, check, qids: j.qids, meta, output }, null, 1))
  say(`${output ? 'done ' : 'FAIL '} ${j.name} · $${meta.cost_usd.toFixed(2)} · ${meta.minutes} min · ${meta.pages.length} reads · ${meta.searches.length} searches${meta.error ? ' · ' + meta.error.slice(0, 200) : ''}`)
}

const queue = [...JOBS]
await Promise.all(Array.from({ length: Math.min(WORKERS, queue.length) }, async () => {
  while (queue.length && !limit) await one(queue.shift())
}))
if (limit) { say('the plan limit was hit: stopping'); process.exit(3) }
say('all done')
