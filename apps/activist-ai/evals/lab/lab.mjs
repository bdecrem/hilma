#!/usr/bin/env node
// The lab (Dec 6): ways of organizing the Studio's two local models on one ambitious coding task, compared on
// the best result each reaches in the same wall-clock time.
//
//   node lab.mjs run --task <id> --recipe <recipe> [--budget <min>] [--plan-file f] [--pause-after <round>]
//   node lab.mjs resume --run <folder> [--advice-file f] [--pause-after <round>]
//   node lab.mjs batch "<task>:<recipe>" "<task>:<recipe>" …     one after the other
//   node lab.mjs report                                          one row per finished run
//   (any of them: --root <dir> keeps runs and results.jsonl there instead of ~/ola-lab, e.g. ~/ola-lab/smoke;
//    --round <min> sets the cap of one round and one job try (default 12 and 8), --stage <min> the cap of the
//    check-writing, planning and review stages (default 8); give the same values to every recipe you compare;
//    --plan-rules adds to the planner's prompt the rules Opus's plan was written under: a test asks for a
//    number of passing examples, a job's test needs no later job, each job names its file and function)
//
// Recipes (M, P, B, R are qwen4 or inkmini):
//   solo:M      one opencode session with the ask (and the task's check), until the model stops or the budget ends
//   loop:M      checks first (M writes them when the task has none, 8 min), then fresh 12-min sessions, each told
//               what still fails, until everything passes or the budget ends
//   duo:P,B     P writes the checks (when none are given) and cuts the work into small jobs with a test each; B
//               builds job by job (fresh session, the job's test in place, 3 tries, kept on pass); time left
//               goes to loop rounds with B
//   review:B,R  loop:B; when B's own check passes fully or a round brings no gain, R reads the ask and the code
//               and may object only by writing a check, accepted if it runs and fails on the code (5 at most)
//
// Every run: one budget (the task's budgetMinutes unless --budget) on the wall clock, excluding the hidden
// scoring and any pause. The work folder is a git repo; after every stage the run's own check is computed
// (the task's check plus the checks accepted during the run) and, for our log only, the hidden score
// (task/score.mjs, never shown to a model). Own check worse than the best so far: `git reset --hard` to the
// best; else commit. The result is the best version when the budget ends.
//
// Models run as plain opencode in the ticket lane's sandbox (tickets/lib.mjs: home folder out of reach,
// loopback network only), narrowed here to work/ and home/ so the run's journal is out of reach too, through
// a gateway of the ticket lane's kind per model. A lock per model: a run refuses to start while another lab
// run holds one of its models (a model server answers one request at a time). Results:
// <root>/<task>/<recipe>-<time>/{work,journal.jsonl,state.json,sessions/} and one line in <root>/results.jsonl.
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, cpSync, readdirSync, statSync, rmSync, openSync, copyFileSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import net from 'node:net'
import { createServer as createHttpServer, request as httpRequest } from 'node:http'
import path from 'node:path'
import { homedir } from 'node:os'
import { MODELS, upstreamOf, opencodeConfig, runOpencode, sandboxed, profile, runFolders, gatewayToken, repo } from '../../tickets/lib.mjs'

const here = path.dirname(new URL(import.meta.url).pathname)
const [cmd, ...rest] = process.argv.slice(2)
const args = {}, positional = []
for (let i = 0; i < rest.length; i++) {
  const x = rest[i]
  if (!x.startsWith('--')) { positional.push(x); continue }
  const v = rest[i + 1]
  if (v != null && !v.startsWith('--')) { args[x.slice(2)] = v; i++ } else args[x.slice(2)] = true
}
const die = (m) => { console.error(m); process.exit(2) }
const q = (s) => JSON.stringify(s)
const MIN = 60000
const LAB = path.join(homedir(), 'ola-lab')
const FAKE = process.env.LAB_FAKE ? path.resolve(process.env.LAB_FAKE) : null   // fake.mjs: a script in place of the model
const LOCKS = path.join(LAB, FAKE ? '.locks-fake' : '.locks'), GWDIR = path.join(LAB, '.gw')
const TASKS = path.join(here, 'tasks')
// Stage caps in minutes (the brief: check writing about 8, one round about 12).
const CAPS = { checks: 8, plan: 8, review: 8, round: 12, job: 8 }
if (args.round) CAPS.round = CAPS.job = Number(args.round)
if (args.stage) CAPS.checks = CAPS.plan = CAPS.review = Number(args.stage)
const JOB_STEPS = 50, JOB_TRIES = 3, MAX_REVIEW_CHECKS = 5, MAX_JOBS = 40
// The reply allowance per model call (it counts the thinking), per model in LAB_MODELS. Inkmini: 32,000, what
// every earlier Studio test used (raising it to 48,000 made it slower, not better; Nov 25). Qwen4: 64,000, since at
// its default thinking one planning reply in the Dec 6 smoke run was 27,816 tokens, close to 32,000.

// The two models. Inkmini: models.json's entry as it is (Ola's model server on 127.0.0.1:8080, name "inkling",
// key ~/.ola/model-key). Qwen4: models.json's entry points at big-model.sh's port 8090 (key bigmodel.key,
// name "big"), but on Dec 6 nothing listens there: Qwen4 is served by Ola's second-model job cx.ola.model2
// on 127.0.0.1:8091 (llama-server, alias "qwen4", key ~/.ola/model2-key, sleeps after 300 s idle), so the
// lab's gateway for it points there. Both are used as a client only; nothing of Ola's is touched.
const LAB_MODELS = {
  qwen4: { name: 'studio-qwen4-35b-a3b', port: 4491, base: 'http://127.0.0.1:8091/v1', keyFile: '.ola/model2-key', upstream: 'qwen4', output: 64000 },
  inkmini: (() => { const u = upstreamOf('studio-inkling-2-mini'); return { name: 'studio-inkling-2-mini', port: 4492, base: u.base, keyFile: u.keyFile, upstream: MODELS['studio-inkling-2-mini'].id, output: 32000 } })(),
}

// ---------------------------------------------------------------- recipes and tasks
function parseRecipe(r) {
  const m = String(r || '').match(/^(solo|loop|duo|review):(qwen4|inkmini)(?:,(qwen4|inkmini))?$/)
  if (!m) die(`unknown recipe ${q(r)}: solo:M, loop:M, duo:P,B or review:B,R, with qwen4 or inkmini`)
  const [, kind, a, b] = m
  if ((kind === 'solo' || kind === 'loop') && b) die(`${kind} takes one model`)
  if ((kind === 'duo' || kind === 'review') && !b) die(`${kind} takes two models: ${kind}:${kind === 'duo' ? 'P,B' : 'B,R'}`)
  if (kind === 'review' && a === b) die('review: R is the other model')
  const roles = kind === 'duo' ? { writer: a, planner: a, builder: b } : kind === 'review' ? { writer: a, builder: a, reviewer: b } : { writer: a, builder: a }
  return { kind, roles, models: [...new Set([a, b].filter(Boolean))] }
}

function loadTask(id) {
  const dir = path.join(TASKS, String(id || ''))
  if (!id || !existsSync(path.join(dir, 'task.json'))) die(`no task ${q(id)} in ${TASKS}`)
  const t = JSON.parse(readFileSync(path.join(dir, 'task.json'), 'utf8'))
  return { ...t, dir, ask: readFileSync(path.join(dir, 'ask.md'), 'utf8').trim(), files: existsSync(path.join(dir, 'files')) ? path.join(dir, 'files') : null }
}

const walk = (d, rel = '') => existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name), path.join(rel, e.name)) : [path.join(rel, e.name)]) : []

// ---------------------------------------------------------------- the run's state
let R = null   // { dir, work, home, box, task, token }
let S = null   // state.json: everything needed to continue the run
let segStart = null
const clockOn = () => { if (!segStart) segStart = Date.now() }
const clockOff = () => { if (segStart) { S.spentMs += Date.now() - segStart; segStart = null } }
const spent = () => S.spentMs + (segStart ? Date.now() - segStart : 0)
const left = () => S.budgetMs - spent()
const minute = () => +(spent() / MIN).toFixed(1)
const save = () => writeFileSync(path.join(R.dir, 'state.json'), JSON.stringify({ ...S, spentMs: spent() }, null, 2))
const log = (m) => { const l = `${new Date().toLocaleTimeString('en-US', { hour12: false })} ${m}`; console.log(l); appendFileSync(path.join(R.dir, 'run.log'), l + '\n') }
function journal(line) {
  const row = { at: new Date().toISOString(), n: S.n, ...line }
  appendFileSync(path.join(R.dir, 'journal.jsonl'), JSON.stringify(row) + '\n')
}
const git = (...a) => execFileSync('git', ['-c', 'user.name=lab', '-c', 'user.email=lab@localhost', ...a], { cwd: R.work, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }).toString().trim()

// lib.mjs's sandbox profile, narrowed from the whole run folder to work/ and home/: the run's journal and
// state (which hold the hidden scores) are out of the model's reach.
const boxProfile = () => profile(R.work).split(`(subpath ${q(R.work)})`).join(`(subpath ${q(R.work)}) (subpath ${q(R.home)})`)

function inBox(command, limitMs, env = {}) {
  return new Promise((resolve) => {
    const child = sandboxed(R.box, ['/bin/sh', '-c', command], env)
    let out = '', timedOut = false
    const add = (d) => { out += d; if (out.length > 4e6) out = out.slice(-2e6) }
    child.stdout.on('data', add); child.stderr.on('data', add)
    const t = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, 'SIGKILL') } catch {} }, limitMs)
    child.on('close', (code) => { clearTimeout(t); resolve({ exit: code, out, timedOut }) })
  })
}

// The sandbox must hold before any model works in it: each of these must be refused, and work/ writable.
async function boxProbe() {
  const probes = [
    ['a key in the home folder', `cat ${q(path.join(homedir(), '.ola/model-key'))} >/dev/null 2>&1`, false],
    ["the task's hidden folder", `ls ${q(path.join(R.task.dir, 'hidden'))} >/dev/null 2>&1`, false],
    ["the run's state (hidden scores)", `cat ${q(path.join(R.dir, 'state.json'))} >/dev/null 2>&1`, false],
    ['the internet', '/usr/bin/curl -s -m 5 -o /dev/null https://example.com', false],
    ['writing in work/', 'touch .lab-probe && rm .lab-probe', true],
  ]
  const res = []
  for (const [name, c, shouldWork] of probes) { const r = await inBox(c, 20000); res.push({ name, ok: shouldWork ? r.exit === 0 : r.exit !== 0 }) }
  return res
}

// ---------------------------------------------------------------- locks and gateways
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
function takeLocks(models) {
  mkdirSync(LOCKS, { recursive: true })
  const got = []
  for (const m of models) {
    const f = path.join(LOCKS, `${m}.lock`)
    for (let i = 0; ; i++) {
      try { writeFileSync(f, JSON.stringify({ pid: process.pid, run: R.dir, at: new Date().toISOString() }), { flag: 'wx' }); got.push(f); break } catch (e) {
        if (e.code !== 'EEXIST') throw e
        let held = {}; try { held = JSON.parse(readFileSync(f, 'utf8')) } catch {}
        if (i === 0 && !(held.pid && alive(held.pid))) { rmSync(f, { force: true }); continue }
        for (const g of got) rmSync(g, { force: true })
        die(`${m} is in use by another lab run (pid ${held.pid}, ${held.run}); runs on the same model would share its server`)
      }
    }
  }
  R.locks = got
}
const dropLocks = () => { for (const f of R?.locks || []) { try { if (JSON.parse(readFileSync(f, 'utf8')).pid === process.pid) rmSync(f, { force: true }) } catch {} } }

const portBusy = (port) => new Promise((ok) => { const s = net.connect(port, '127.0.0.1'); s.once('connect', () => { s.destroy(); ok(true) }); s.once('error', () => ok(false)) })
// One gateway per model, the ticket lane's settings (tickets/gateway.sh: caller `tickets`, the model under the
// name `code`, cache hits reported, no allowance), the long timeouts city-build/build.mjs gives the Studio's
// models, on the lab's own port. gateway.sh itself cannot be used: it derives the upstream from models.json
// (Qwen4's entry names the wrong port, see LAB_MODELS) and the port from the file (Inkmini's, 4471, is held
// by the apps/inside run's gateway). The key is read from its file into the gateway's environment only.
async function startGateway(short) {
  // Since Dec 6: a pass-through in this process, not Ola's gateway. The gateway always asks the model server
  // for a whole reply, so opencode saw no response headers until the reply was complete and gave up after
  // 300 s ("Timed out waiting for response headers"): every Qwen4 reply longer than five minutes was lost,
  // and each retry queued behind the abandoned one. The pass-through streams the model server's reply as it
  // is written; the key stays in this process, outside the sandbox.
  const m = LAB_MODELS[short]
  if (await portBusy(m.port)) throw new Error(`port ${m.port} (the lab's pass-through for ${short}) is taken by something else`)
  const keyPath = path.join(homedir(), m.keyFile)
  if ((statSync(keyPath).mode & 0o777) !== 0o600) throw new Error(`${keyPath} must be mode 600`)
  const key = readFileSync(keyPath, 'utf8').trim(), up = new URL(m.base)
  const srv = createHttpServer((req, res) => {
    if (!String(req.headers.authorization || '').includes(R.token)) { res.writeHead(401).end(); return }
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      let body = Buffer.concat(chunks)
      if (req.method === 'POST') { try { const j = JSON.parse(body.toString()); j.model = m.upstream; if (S?.effort?.[short]) j.reasoning_effort = S.effort[short]; if (j.stream) j.stream_options = { ...(j.stream_options || {}), include_usage: true }; body = Buffer.from(JSON.stringify(j)) } catch {} }
      const u = httpRequest({ host: up.hostname, port: up.port, path: up.pathname.replace(/\/+$/, '') + req.url.replace(/^\/v1/, ''), method: req.method,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, 'content-length': body.length } }, (r) => {
        res.writeHead(r.statusCode, { 'content-type': r.headers['content-type'] || 'application/json', 'cache-control': 'no-store' }); r.pipe(res)
      })
      u.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() })
      res.on('close', () => u.destroy())   // the caller went away: stop the model's reply too
      u.end(body)
    })
  })
  srv.requestTimeout = 0; srv.headersTimeout = 0; srv.timeout = 0; srv.keepAliveTimeout = 0
  await new Promise((ok, no) => { srv.once('error', no); srv.listen(m.port, '127.0.0.1', ok) })
  shims[short] = srv
  return process.pid
}
const shims = {}
function stopGateways() {
  for (const short of R?.gateways || []) { try { shims[short]?.close(); shims[short]?.closeAllConnections?.() } catch {} delete shims[short] }
  if (R) R.gateways = []
}

// ---------------------------------------------------------------- what a model may not change
// Put back after every session: the task's own check files (a name with test, check or spec in it, or named
// in the check command) and every check written during the run, from the run's own copies (canon/, outside
// the model's reach). An edit to a check never counts. Returns the files the model had changed or removed.
function guarded() {
  const m = new Map()
  if (R.task.files) for (const rel of walk(R.task.files)) if (/test|check|spec/i.test(path.basename(rel)) || String(R.task.check || '').includes(path.basename(rel))) m.set(rel, readFileSync(path.join(R.task.files, rel)))
  for (const c of S.checks) m.set(c.file, readFileSync(path.join(R.dir, 'canon', c.file)))
  for (const j of placedJobs()) m.set(j.test, readFileSync(path.join(R.dir, 'canon', j.test)))
  return m
}
function putBack() {
  const changed = []
  for (const [rel, buf] of guarded()) {
    const f = path.join(R.work, rel), now = existsSync(f) ? readFileSync(f) : null
    if (now && now.equals(buf)) continue
    if (now || S.placed?.includes(rel)) changed.push(rel)
    mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, buf)
  }
  S.placed = [...guarded().keys()]
  return changed
}
const placedJobs = () => (S.jobs || []).filter((j, i) => j.status === 'kept' || (S.phase === 'jobs' && i === S.job))
function toCanon(rel) { const to = path.join(R.dir, 'canon', rel); mkdirSync(path.dirname(to), { recursive: true }); copyFileSync(path.join(R.work, rel), to) }

// ---------------------------------------------------------------- checks
function lastJson(out) {
  const line = String(out).trim().split('\n').pop() || ''
  try { const j = JSON.parse(line); if (typeof j.pass === 'number' && typeof j.total === 'number') return j } catch {}
  return null
}
async function nodeTest(files, limitMs = 3 * MIN) {
  const r = await inBox(`node --test --test-reporter=spec ${files.map(q).join(' ')} 2>&1`, limitMs)
  const t = r.out.match(/ℹ tests (\d+)/), p = r.out.match(/ℹ pass (\d+)/)
  return { pass: p ? +p[1] : 0, total: t ? +t[1] : files.length, exit: r.exit, out: r.out, timedOut: r.timedOut }
}
const nodeFailures = (out) => [...(out.match(/^✖ .*$/gm) || []).slice(0, 10), ...(out.match(/^\s+(Expected values|[+-] |.*(AssertionError|Error:|SyntaxError).*)$/gm) || []).slice(0, 20)].join('\n').slice(0, 3000)

// The run's own check: the task's check command, plus every check accepted during the run.
async function ownCheck() {
  putBack()
  const parts = []
  if (R.task.check) {
    const r = await inBox(R.task.check, 5 * MIN), j = lastJson(r.out)
    if (j) S.checkTotal = j.total
    const body = r.out.trim().split('\n').slice(0, -1).join('\n')
    parts.push({ name: `\`${R.task.check}\``, pass: j ? j.pass : 0, total: j ? j.total : (S.checkTotal || 0), fail: j && j.pass === j.total ? '' : (j ? body : r.out).slice(0, 5000) || `(no output${r.timedOut ? ': stopped after 5 min' : ''})` })
  }
  const nodes = S.checks.filter((c) => c.kind === 'node').map((c) => c.file)
  if (nodes.length) { const r = await nodeTest(nodes); parts.push({ name: `\`node --test ${nodes.join(' ')}\``, pass: r.pass, total: r.total, fail: r.pass === r.total ? '' : nodeFailures(r.out) || r.out.slice(-2000) }) }
  const pages = S.checks.filter((c) => c.kind === 'page').map((c) => c.file)
  if (pages.length) { const rs = await runPageChecks(pages); parts.push({ name: 'the page checks', pass: rs.filter((x) => x.pass).length, total: rs.length, fail: rs.filter((x) => !x.pass).map((x) => `${x.file}: ${x.why}`).join('\n') }) }
  const pass = parts.reduce((a, p) => a + p.pass, 0), total = parts.reduce((a, p) => a + p.total, 0)
  const text = parts.filter((p) => p.fail).map((p) => `${p.name}: ${p.pass} of ${p.total} pass\n${p.fail}`).join('\n\n')
  return { pass, total, text }
}
const isFull = () => S.best && S.best.total > 0 && S.best.pass === S.best.total

// The hidden score, for our log only. Its time does not count against the budget.
function hiddenScore() {
  clockOff()
  try {
    const out = execFileSync(process.execPath, [path.join(R.task.dir, 'score.mjs'), R.work], { timeout: 15 * MIN, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] }).toString()
    const j = lastJson(out)
    return j ? { pass: j.pass, total: j.total } : { pass: 0, total: 0, error: 'score.mjs printed no result' }
  } catch (e) { return { pass: 0, total: 0, error: String(e.message).slice(0, 200) } }
  finally { clockOn() }
}

// ---------------------------------------------------------------- page checks (only for a task that is a page)
// city-build/build.mjs's mechanism: a fresh page per check with `user.click/type/press/drag/hover/wait` (a real
// mouse, keyboard and clock), here in Chromium over file:// with every other request refused (as
// evals/bigmodels does), on a copy of the page's files that holds nothing that starts a server.
function pageCopy(from, to) {
  rmSync(to, { recursive: true, force: true }); mkdirSync(to, { recursive: true })
  for (const rel of walk(from)) {
    if (rel.split(path.sep).some((p) => p.startsWith('.') || p === 'node_modules') || rel === 'opencode.jsonc' || rel.startsWith('checks')) continue
    const f = path.join(from, rel)
    if (!/\.(html?|css|js|mjs|json|svg|png|jpe?g|gif|webp|woff2?|ico|txt|csv)$/i.test(rel) || statSync(f).size > 8e6) continue
    if (/\.(js|mjs)$/i.test(rel) && /createServer|\.listen\(|child_process|from ['"]node:|require\(['"](fs|net|http)/.test(readFileSync(f, 'utf8'))) continue
    mkdirSync(path.dirname(path.join(to, rel)), { recursive: true }); copyFileSync(f, path.join(to, rel))
  }
}
const within = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: no answer in ${ms / 1000} s`)), ms))])
async function runPageChecks(files) {
  const dir = path.join(R.dir, 'page'); pageCopy(R.work, dir)
  const { findPage } = await import(path.join(repo, 'apps/activist-ai/evals/apps/lib/harness.mjs'))
  const file = findPage(dir)
  if (!file) return files.map((f) => ({ file: f, pass: false, why: 'there is no html page in the folder' }))
  const { chromium } = createRequire(path.join(repo, 'apps/activist-ai/web/package.json'))('playwright')
  const browser = await chromium.launch()
  const out = []
  try {
    for (const f of files) {
      const code = readFileSync(path.join(R.work, f), 'utf8')
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } })
      await ctx.route((u) => !String(u).startsWith('file:'), (r) => r.abort())
      const page = await ctx.newPage(), errors = []
      page.on('pageerror', (e) => errors.push(`script error: ${String(e.message).slice(0, 200)}`))
      try {
        await page.exposeFunction('__userClick', (s) => page.click(s, { timeout: 5000 }).then(() => true))
        await page.exposeFunction('__userType', (s, t) => page.fill(s, String(t), { timeout: 5000 }).then(() => true))
        await page.exposeFunction('__userPress', (k) => page.keyboard.press(String(k)).then(() => true))
        await page.exposeFunction('__userDrag', (a, b) => page.dragAndDrop(a, b, { timeout: 8000 }).then(() => true))
        await page.exposeFunction('__userHover', (s) => page.hover(s, { timeout: 5000 }).then(() => true))
        await page.exposeFunction('__userWait', (ms) => new Promise((r) => setTimeout(() => r(true), Math.min(Number(ms) || 0, 20000))))
        await page.addInitScript(() => { window.user = { click: (s) => window.__userClick(s), type: (s, t) => window.__userType(s, t), fill: (s, t) => window.__userType(s, t), press: (k) => window.__userPress(k), drag: (a, b) => window.__userDrag(a, b), hover: (s) => window.__userHover(s), wait: (ms) => window.__userWait(ms) } })
        await within(page.goto('file://' + file, { waitUntil: 'load' }), 20000, 'load'); await page.waitForTimeout(300)
        await within(page.evaluate(async (src) => { const v = (0, eval)(src); return typeof v === 'function' ? await v() : await v }, code), 60000, 'the check')
        out.push(errors.length ? { file: f, pass: false, why: errors[0] } : { file: f, pass: true })
      } catch (e) { out.push({ file: f, pass: false, why: String(e.message).split('\n')[0].slice(0, 300) }) }
      finally { await ctx.close().catch(() => {}) }
    }
  } finally { await browser.close().catch(() => {}) }
  return out
}
// `pagecheck` for a builder: it cannot see a browser, but may reach loopback; this answers with the page checks run on its files as they are.
let pageServer = null
async function pageCheckCommand() {
  if (!S.checks.some((c) => c.kind === 'page')) return
  if (!pageServer) {
    pageServer = createServer(async (req, res) => {
      let text
      try { const rs = await runPageChecks(S.checks.filter((c) => c.kind === 'page').map((c) => c.file)); text = rs.every((x) => x.pass) ? `PASS: all ${rs.length} page checks` : rs.map((x) => `${x.pass ? 'pass' : 'FAIL'} ${x.file}${x.pass ? '' : `: ${x.why}`}`).join('\n') } catch (e) { text = `the page check itself failed: ${String(e.message).slice(0, 200)}` }
      res.end(text + '\n')
    })
    await new Promise((ok) => pageServer.listen(0, '127.0.0.1', ok))
  }
  writeFileSync(path.join(R.home, 'bin', 'pagecheck'), `#!/bin/sh\nexec /usr/bin/curl -s -m 600 http://127.0.0.1:${pageServer.address().port}/\n`, { mode: 0o755 })
}

// ---------------------------------------------------------------- one session
async function session(what, short, prompt, capMin, { steps = 100000 } = {}) {
  S.n++
  const sdir = path.join(R.dir, 'sessions', `${String(S.n).padStart(2, '0')}-${what.replace(/[^\w]+/g, '-').replace(/-$/, '')}`)
  mkdirSync(sdir, { recursive: true })
  writeFileSync(path.join(sdir, 'sandbox.sb'), boxProfile()); writeFileSync(path.join(sdir, 'prompt.txt'), prompt)
  putBack(); await pageCheckCommand()
  const m = LAB_MODELS[short]
  const cfg = opencodeConfig(m.name, { lean: true, steps, baseURL: `http://127.0.0.1:${m.port}/v1` })
  cfg.providers.box.models.m.limit.output = m.output
  writeFileSync(path.join(R.work, 'opencode.jsonc'), JSON.stringify(cfg, null, 2))
  const limitS = Math.max(10, Math.round(Math.min(capMin * MIN, left()) / 1000))
  log(`${S.n} ${what} (${short}, up to ${(limitS / 60).toFixed(1)} min)`)
  save()
  const t0 = Date.now()
  let s
  if (FAKE) s = await fakeSession(sdir, what)
  else {
    try { s = await runOpencode({ dir: sdir, work: R.work, home: R.home }, prompt, { timeLimit: limitS, tokenLimit: Infinity, model: m.name, token: R.token, lean: true }) }
    catch (e) { s = { end: `harness error: ${e.message}`.slice(0, 160), requests: 0, tokens_out: 0, final: '' } }
  }
  const minutes = +((Date.now() - t0) / MIN).toFixed(1)
  if (/^(round|job|solo)/.test(what)) S.advice = null   // advice from a pause goes in front of the next building stage only
  S.tokens[short] = (S.tokens[short] || 0) + (s.tokens_out || 0)
  const changed = putBack()
  writeFileSync(path.join(sdir, 'result.json'), JSON.stringify({ ...s, minutes, changed }, null, 2))
  return { what, model: short, minutes, steps: s.requests || 0, tokens: s.tokens_out || 0, end: s.end, said: String(s.final || '').slice(0, 400), changed }
}
// LAB_FAKE=<script>: `node <script> <what> <round>` runs in the same sandbox instead of opencode (fake.mjs).
async function fakeSession(sdir, what) {
  const f = path.join(R.home, 'fake.mjs'); copyFileSync(FAKE, f)
  const child = sandboxed({ dir: sdir, work: R.work, home: R.home }, [process.execPath, f, what.split(' ')[0], String(S.round + 1)])
  let out = ''; child.stdout.on('data', (d) => { out += d }); child.stderr.on('data', (d) => { out += d })
  const code = await new Promise((r) => child.on('close', r))
  return { requests: 1, tokens_out: 0, end: code === 0 ? 'done' : `fake exit ${code}`, final: out.trim().slice(-400) }
}

// After a building stage: own check, hidden score, keep the best.
async function settle(st, extra = {}) {
  const own = await ownCheck()
  git('add', '-A')
  const diff = git('diff', '--cached', '--shortstat', 'HEAD')
  const hidden = hiddenScore()
  const before = S.best
  let verdict
  if (before && own.pass < before.pass) { git('reset', '-q', '--hard', before.commit); git('clean', '-fdq'); verdict = 'reverted' }
  else {
    git('commit', '-q', '--allow-empty', '-m', `${S.n} ${st.what}: own check ${own.pass}/${own.total}`)
    S.best = { pass: own.pass, total: own.total, commit: git('rev-parse', 'HEAD'), hidden, text: own.text, at: S.n }
    verdict = 'kept'
  }
  S.round++
  S.trail.push({ round: S.round, minute: minute(), pass: S.best.hidden.pass, total: S.best.hidden.total })
  const row = { what: st.what, model: st.model, minutes: st.minutes, minute: minute(), steps: st.steps, tokens: st.tokens, end: st.end, own: `${own.pass}/${own.total}`, hidden: `${hidden.pass}/${hidden.total}`, verdict, ...extra,
    best_own: `${S.best.pass}/${S.best.total}`, best_hidden: `${S.best.hidden.pass}/${S.best.hidden.total}`, diff, changed_checks: st.changed?.length ? st.changed : undefined, said: st.said, hidden_error: hidden.error }
  journal(row)
  S.stages.push({ n: S.n, round: S.round, what: st.what, model: st.model, minutes: st.minutes, steps: st.steps, end: st.end, own: row.own, verdict, diff, said: st.said, changed: st.changed })
  log(`  ${verdict}: own ${own.pass}/${own.total} (best ${S.best.pass}/${S.best.total}), hidden ${hidden.pass}/${hidden.total}; ${st.minutes} min, ${st.steps} steps, ${st.tokens} tokens; ${minute()} of ${S.budgetMs / MIN} min used`)
  save()
  return { own, hidden, verdict, gain: !before || own.pass > before.pass }
}

// ---------------------------------------------------------------- prompts (short: longer ones made Inkmini slower and no better)
const front = () => [S.planText, S.advice].filter(Boolean).map((t) => t.trim()).join('\n\n')
const withFront = (body) => [front(), body].filter(Boolean).join('\n\n')
function ownCommands() {
  const nodes = S.checks.filter((c) => c.kind === 'node').map((c) => c.file)
  return [R.task.check && `\`${R.task.check}\``, nodes.length && `\`node --test ${nodes.join(' ')}\``, S.checks.some((c) => c.kind === 'page') && '`pagecheck` (runs the page checks in a real browser; you cannot see one)'].filter(Boolean).join(' and ')
}
const P = {
  solo: () => withFront(`${R.task.ask}

Work in this folder.${R.task.check ? ` Check your work with \`${R.task.check}\` (its last line is {"pass":n,"total":m}).` : ''} No libraries and no network.
When it is done, stop and say in one sentence what you made.`),
  round: (text) => withFront(`${R.task.ask}

The work so far is in this folder.${S.best.total ? ` These checks still fail (${S.best.pass} of ${S.best.total} pass):

${text}

Continue the work. Run ${ownCommands()} to see where you stand. The checks are put back as they were when you stop, so change the code, not the checks.` : ' Continue it and finish what the request asks.'}
Stop when everything passes or you have done what you can, and say in one sentence what you changed.`),
  checks: () => `${R.task.ask}

Nothing is built yet. Before anyone writes the code, write the checks that will decide whether it is done; do not write the program itself.
Write them as test files checks/<name>.test.mjs with node:test and node:assert (run them with \`node --test checks/\`). Test what the request asks, through the files and functions it names; where it names none, choose plain names and use them the same way in every check.
If the request is for a web page: nobody here can see a browser. The page will be judged by page checks, files checks/page/<name>.js: each holds one JavaScript expression (usually an async arrow function) that is run inside index.html in a headless browser after it loads, where user.click(selector), user.type(selector, text), user.press(key) and user.wait(ms) are a real mouse, keyboard and clock; it throws an Error to fail. Write such page checks for what a person does on the page.
The checks fail now, since nothing is built; that is expected. Stop when they are written and say how many.`,
  plan: () => `${R.task.ask}

${R.task.check ? `The finished work is judged by \`${R.task.check}\` (read it to see what it can run).` : `The finished work is judged by these checks: ${ownCommands()}.`}
Cut this work into small jobs for a builder model, and write one test per job. Do not write the program itself.
Measured on this machine: a job the builder finishes in 8 or fewer steps is kept 92% of the time, at 13 to 20 steps only 26%. So size each job by what it touches: one function, one small part. The builder cannot see a browser.
Each job's test is a file checks/jobs/<NN>-<name>.test.mjs (node:test and node:assert) that fails now and passes once that job and the jobs before it are done.
${S.planRules ? `Rules that made plans work on this machine:
- Each "build" is a few sentences and names the file and the function to write or change.
- An all-or-nothing test on a hard part throws good work away. Where the request comes with examples or a check that counts cases, a job's test runs the examples of its own part and asks for a number of them to pass (a number that job alone can reach), not outputs you write by hand; a later job may raise the number.
- A job's test must need only that job and the jobs before it, never a part that a later job builds.
- One part of the request is one job; do not split a part into jobs that cannot pass alone.
- If the folder holds a large data file, say in "build" not to open it whole.
` : ''}Write plan.json: {"jobs": [{"name": "...", "build": "what to build, in two or three sentences", "test": "checks/jobs/01-....test.mjs"}]}, in build order.
Stop when plan.json and the tests are written.`,
  job: (job, k, n, failed) => withFront(`${R.task.ask}

The work is cut into jobs and you do one of them. The jobs before it are done; the work so far is in this folder.
Your job (${k} of ${n}): ${job.name}. ${job.build}
Its test is in place: \`node --test ${job.test}\` must pass${ownCommands() ? `, and ${ownCommands()} must not get worse` : ''}. Do only this job, and do not change any test.
${failed ? `An earlier try at this job was rejected:\n${failed}\n` : ''}Stop when the test passes and say in one sentence what you did.`),
  review: (full) => `${R.task.ask}

Another model wrote the code in this folder${full ? ', and it passes all its own checks' : ''}. Read the request and the code, and find what the request asks that the code gets wrong or does not do.
You may object only by writing a new check: a test file review/<name>.test.mjs (node:test and node:assert) that fails on the code as it is now and would pass if the code did what the request asks${S.checks.some((c) => c.kind === 'page') ? ', or a page check review/page/<name>.js in the form of those in checks/page/' : ''}. At most ${MAX_REVIEW_CHECKS} files. Do not change the code or any existing check.
If you find nothing wrong, write nothing. Stop and say in one sentence what you objected to.`,
}

// ---------------------------------------------------------------- stages that write checks or plans
const syntaxOk = async (rel) => (await inBox(`node --check ${q(rel)} 2>&1`, 20000)).exit === 0
const discardCode = () => { git('reset', '-q', '--hard', 'HEAD'); git('clean', '-fdq') }

async function writeChecks() {
  const st = await session('checks', S.roles.writer, P.checks(), CAPS.checks)
  const found = walk(path.join(R.work, 'checks')).map((f) => path.join('checks', f)).filter((f) => /\.test\.m?js$/.test(f) || /^checks\/page\/[^/]+\.js$/.test(f))
  const accepted = []
  for (const rel of found.slice(0, 60)) if (await syntaxOk(rel)) { toCanon(rel); accepted.push(rel) }
  discardCode()
  for (const rel of accepted) S.checks.push({ file: rel, kind: rel.startsWith('checks/page/') ? 'page' : 'node', by: 'writer' })
  putBack(); git('add', '-A'); git('commit', '-q', '--allow-empty', '-m', `${S.n} checks: ${accepted.length} written`)
  const own = await ownCheck()
  S.best = { ...S.best, pass: own.pass, total: own.total, commit: git('rev-parse', 'HEAD'), text: own.text, at: S.n }
  journal({ what: 'checks', model: st.model, minutes: st.minutes, minute: minute(), steps: st.steps, tokens: st.tokens, end: st.end, own: `${own.pass}/${own.total}`, verdict: `${accepted.length} of ${found.length} check files accepted (the rest did not parse)`, checks: accepted, said: st.said })
  S.stages.push({ n: S.n, what: 'checks', model: st.model, minutes: st.minutes, steps: st.steps, end: st.end, verdict: `${accepted.length} check files`, said: st.said })
  log(`  ${accepted.length} of ${found.length} check files accepted; own check ${own.pass}/${own.total}`)
  save()
}

function jobsFromPlanFile(text, file) {
  let p; try { p = JSON.parse(text) } catch { return null }
  if (!Array.isArray(p?.jobs)) return null
  return p.jobs.slice(0, MAX_JOBS).map((j, i) => {
    const rel = path.join('checks/jobs', `${String(i + 1).padStart(2, '0')}-${String(j.name || 'job').replace(/[^\w]+/g, '-').slice(0, 40)}.test.mjs`)
    const code = j.testCode || (j.test && existsSync(path.resolve(path.dirname(file), j.test)) ? readFileSync(path.resolve(path.dirname(file), j.test), 'utf8') : null)
    if (!code) return null
    mkdirSync(path.dirname(path.join(R.dir, 'canon', rel)), { recursive: true }); writeFileSync(path.join(R.dir, 'canon', rel), code)
    return { name: String(j.name || `job ${i + 1}`), build: String(j.build || ''), test: rel, status: 'todo', tries: 0 }
  }).filter(Boolean)
}

async function makePlan() {
  const st = await session('plan', S.roles.planner, P.plan(), CAPS.plan)
  let plan = null, jobs = [], note = ''
  try { plan = JSON.parse(readFileSync(path.join(R.work, 'plan.json'), 'utf8')) } catch (e) { note = `no usable plan.json (${String(e.message).slice(0, 80)})` }
  for (const j of (Array.isArray(plan?.jobs) ? plan.jobs : []).slice(0, MAX_JOBS)) {
    const rel = path.normalize(String(j.test || ''))
    if (!rel.startsWith('checks/jobs/') || !existsSync(path.join(R.work, rel)) || !(await syntaxOk(rel))) continue
    toCanon(rel); jobs.push({ name: String(j.name || rel), build: String(j.build || ''), test: rel, status: 'todo', tries: 0 })
  }
  const planText = existsSync(path.join(R.work, 'plan.json')) ? readFileSync(path.join(R.work, 'plan.json'), 'utf8') : ''
  writeFileSync(path.join(R.dir, 'plan.json'), planText)
  discardCode()
  S.jobs = jobs
  journal({ what: 'plan', model: st.model, minutes: st.minutes, minute: minute(), steps: st.steps, tokens: st.tokens, end: st.end, verdict: `${jobs.length} jobs with a test${note ? `; ${note}` : ''}`, jobs: jobs.map((j) => j.name), said: st.said })
  S.stages.push({ n: S.n, what: 'plan', model: st.model, minutes: st.minutes, steps: st.steps, end: st.end, verdict: `${jobs.length} jobs`, said: st.said })
  log(`  plan: ${jobs.length} jobs with a test${note ? ` (${note})` : ''}`)
  save()
}

// One job: up to three tries; a try is kept when the tests of the kept jobs and this one pass and the own check is not worse.
async function buildJob() {
  const job = S.jobs[S.job], k = S.job + 1
  while (job.status === 'todo' && job.tries < JOB_TRIES) {
    if (left() < 30000) return false
    job.tries++
    const st = await session(`job ${k} try ${job.tries}`, S.roles.builder, P.job(job, k, S.jobs.length, job.failed), CAPS.job, { steps: JOB_STEPS })
    const tests = placedJobs().map((j) => j.test)
    const t = await nodeTest(tests)
    if (t.total > 0 && t.pass === t.total) {
      const r = await settle(st, { job: k, job_tests: `${t.pass}/${t.total}` })
      if (r.verdict === 'kept') job.status = 'kept'
      else job.failed = `The job's test passed, but the work as a whole got worse: ${r.own.pass} of ${r.own.total} checks pass now, ${S.best.pass} before. Keep what worked before working.`
    } else {
      job.failed = `\`node --test ${tests.join(' ')}\`: ${t.pass} of ${t.total} pass\n${nodeFailures(t.out) || t.out.slice(-1500)}`.slice(0, 2500)
      git('add', '-A')
      const diff = git('diff', '--cached', '--shortstat', 'HEAD'), hidden = hiddenScore()
      git('reset', '-q', '--hard', S.best.commit); git('clean', '-fdq')
      S.round++
      S.trail.push({ round: S.round, minute: minute(), pass: S.best.hidden.pass, total: S.best.hidden.total })
      journal({ what: st.what, model: st.model, minutes: st.minutes, minute: minute(), steps: st.steps, tokens: st.tokens, end: st.end, job: k, job_tests: `${t.pass}/${t.total}`, hidden: `${hidden.pass}/${hidden.total}`, verdict: 'rejected (job test failed)', best_own: `${S.best.pass}/${S.best.total}`, best_hidden: `${S.best.hidden.pass}/${S.best.hidden.total}`, diff, said: st.said })
      S.stages.push({ n: S.n, round: S.round, what: st.what, model: st.model, minutes: st.minutes, steps: st.steps, end: st.end, verdict: `rejected (job test ${t.pass}/${t.total})`, diff, said: st.said })
      log(`  rejected: job test ${t.pass}/${t.total}; hidden ${hidden.pass}/${hidden.total}; ${st.minutes} min, ${st.steps} steps`)
    }
    save()
    if (S.pauseAfter && S.round === S.pauseAfter) return 'pause'
  }
  if (job.status !== 'kept') job.status = 'failed'
  S.job++; save()
  return true
}

// R reads the ask and the code; an objection counts only as a check that runs and fails on the code as it is.
async function review(full) {
  const st = await session('review', S.roles.reviewer, P.review(full), CAPS.review)
  const found = walk(path.join(R.work, 'review')).map((f) => path.join('review', f)).filter((f) => /\.test\.m?js$/.test(f) || /^review\/page\/[^/]+\.js$/.test(f)).sort().slice(0, MAX_REVIEW_CHECKS)
  const drafts = found.map((rel) => ({ rel, code: readFileSync(path.join(R.work, rel)) }))
  discardCode(); putBack()
  const verdicts = []
  for (const d of drafts) {
    const page = d.rel.startsWith('review/page/')
    const rel = page ? `checks/page/review-${S.n}-${path.basename(d.rel)}` : `checks/review-${S.n}-${path.basename(d.rel)}`
    mkdirSync(path.dirname(path.join(R.work, rel)), { recursive: true }); writeFileSync(path.join(R.work, rel), d.code)
    let ok = false, why
    if (!(await syntaxOk(rel))) why = 'does not parse'
    else if (page) { const [r] = await runPageChecks([rel]); ok = !r.pass && !/SyntaxError|ReferenceError/.test(r.why); why = r.pass ? 'passes on the code' : ok ? `fails: ${r.why}` : `broken: ${r.why}` }
    else {
      const r = await nodeTest([rel], 2 * MIN)
      // It fails on the code (an assertion, or the code throwing), not because the check itself is broken.
      const broken = (r.out.match(/SyntaxError[^\n]*|ERR_MODULE_NOT_FOUND[^\n]*|Cannot find module[^\n]*|ReferenceError[^\n]*/) || [])[0]
      ok = r.total > 0 && r.pass < r.total && !broken && !r.timedOut
      why = r.pass === r.total ? 'passes on the code' : ok ? `fails ${r.total - r.pass} of ${r.total}` : `the check itself is broken (${String(broken || (r.timedOut ? 'ran over 2 min' : 'no test ran')).slice(0, 100)})`
    }
    if (ok) { toCanon(rel); S.checks.push({ file: rel, kind: page ? 'page' : 'node', by: 'reviewer' }) } else rmSync(path.join(R.work, rel), { force: true })
    verdicts.push({ file: d.rel, accepted: ok, why })
  }
  const accepted = verdicts.filter((v) => v.accepted).length
  if (accepted) {
    putBack(); git('add', '-A'); git('commit', '-q', '-m', `${S.n} review: ${accepted} checks accepted`)
    const own = await ownCheck()   // the best is the code as it stands; its own check now counts the new checks
    S.best = { ...S.best, pass: own.pass, total: own.total, commit: git('rev-parse', 'HEAD'), text: own.text, at: S.n }
  }
  journal({ what: 'review', model: st.model, minutes: st.minutes, minute: minute(), steps: st.steps, tokens: st.tokens, end: st.end, verdict: `${accepted} of ${verdicts.length} checks accepted`, checks: verdicts, best_own: `${S.best.pass}/${S.best.total}`, said: st.said })
  S.stages.push({ n: S.n, what: 'review', model: st.model, minutes: st.minutes, steps: st.steps, end: st.end, verdict: `${accepted} of ${verdicts.length} checks accepted`, said: st.said })
  log(`  review: ${accepted} of ${verdicts.length} checks accepted${verdicts.length ? ` (${verdicts.map((v) => `${path.basename(v.file)}: ${v.why}`).join('; ')})` : ''}`)
  save()
  return accepted
}

// ---------------------------------------------------------------- the run
async function given() {
  S.n = 0
  const own = await ownCheck(), hidden = hiddenScore()
  S.best = { pass: own.pass, total: own.total, commit: git('rev-parse', 'HEAD'), hidden, text: own.text, at: 0 }
  journal({ what: 'given', minute: minute(), own: `${own.pass}/${own.total}`, hidden: `${hidden.pass}/${hidden.total}`, verdict: 'start', hidden_error: hidden.error })
  log(`given: own check ${own.pass}/${own.total}, hidden ${hidden.pass}/${hidden.total}`)
}

async function drive() {
  const kind = S.kind
  if (S.phase === 'given') { await given(); S.phase = kind === 'solo' ? 'solo' : !R.task.check ? 'checks' : kind === 'duo' ? 'plan' : 'rounds'; save() }
  if (S.phase === 'solo') {
    if (left() > 30000) await settle(await session('solo', S.roles.builder, P.solo(), S.budgetMs / MIN))
    S.phase = 'done'; save()
  }
  if (S.phase === 'checks') {
    if (left() > 30000) await writeChecks()
    S.phase = kind === 'duo' ? 'plan' : 'rounds'; save()
  }
  if (S.phase === 'plan') {
    if (S.planJobs) S.jobs = S.planJobs
    else if (!S.planText && left() > 30000) await makePlan()
    S.phase = S.jobs?.length ? 'jobs' : 'rounds'; S.job = S.job || 0; save()
  }
  if (S.phase === 'jobs') {
    while (S.job < S.jobs.length && left() > 30000) {
      const r = await buildJob()
      if (r === 'pause') return pause()
      if (r === false) break
    }
    S.phase = 'rounds'; save()
  }
  while (S.phase === 'rounds') {
    if (left() < 30000) break
    const full = isFull()
    if (full && kind !== 'review') break
    if (kind === 'review' && (full || S.needReview)) {
      S.needReview = false; save()
      if (left() < 60000) break
      const k = await review(full)
      if (full && k === 0) break
      continue
    }
    const st = await session(`round ${S.round + 1}`, S.roles.builder, P.round(S.best.text), CAPS.round)
    const r = await settle(st)
    if (kind === 'review' && !r.gain && S.best.pass > 0) S.needReview = true   // no review of work that passes nothing yet
    if (S.pauseAfter && S.round === S.pauseAfter) return pause()
  }
  if (S.phase === 'solo' || S.phase === 'done' || S.phase === 'rounds') return finish()
}

function finish() {
  S.phase = 'done'; clockOff()
  const row = { at: new Date().toISOString(), task: S.task, recipe: S.recipe, effort: S.effort || {}, budget: S.budgetMs / MIN, hidden: { pass: S.best.hidden.pass, total: S.best.hidden.total }, own: { pass: S.best.pass, total: S.best.total },
    minutes: +(S.spentMs / MIN).toFixed(1), rounds: S.round, stages: S.n, tokens: S.tokens, trail: S.trail, plan: !!(S.planText || S.planJobs), rules: !!S.planRules, advice: S.advised || 0, dir: R.dir }
  appendFileSync(path.join(S.root, 'results.jsonl'), JSON.stringify(row) + '\n')
  journal({ what: 'end', minute: minute(), verdict: `final: hidden ${row.hidden.pass}/${row.hidden.total}, own ${row.own.pass}/${row.own.total}`, commit: S.best.commit })
  save()
  log(`end: hidden ${row.hidden.pass}/${row.hidden.total}, own ${row.own.pass}/${row.own.total}, ${row.minutes} min, ${row.rounds} rounds; ${R.dir}`)
}

// A pause after round N: summary.md for whoever coordinates (no hidden score), then the run stops until `resume`.
function pause() {
  clockOff()
  writeSummary()
  S.paused = true; save()
  journal({ what: 'paused', minute: minute(), verdict: `after round ${S.round}` })
  log(`paused after round ${S.round}: ${path.join(R.dir, 'summary.md')}`)
}

// summary.md: what the coordinator may see of a run (the request, the own check, the files, each stage; never the hidden score).
function writeSummary() {
  const job = S.kind === 'duo' && S.jobs?.[S.job]
  const files = git('ls-files').split('\n').filter(Boolean).map((f) => `| ${f} | ${statSync(path.join(R.work, f)).size} |`)
  const rounds = S.stages.map((s) => `- ${s.round && !s.what.startsWith('round') ? `round ${s.round}: ` : ''}${s.what} (${s.model}, ${s.minutes} min, ${s.steps} steps, ${s.end}): ${s.verdict}${s.own ? `, own check ${s.own}` : ''}${s.diff ? `; ${s.diff}` : ''}${s.changed?.length ? `; edits to ${s.changed.join(', ')} were put back` : ''}${s.said ? `\n  said: ${s.said.replace(/\s+/g, ' ').slice(0, 300)}` : ''}`)
  writeFileSync(path.join(R.dir, 'summary.md'), `# ${S.task}, ${S.recipe}: paused after round ${S.round}

${(S.spentMs / MIN).toFixed(1)} of ${S.budgetMs / MIN} minutes used. Continue with: node lab.mjs resume --run ${R.dir} [--advice-file <file>]

## The request

${R.task.ask}

## The own check: ${S.best.pass} of ${S.best.total} pass

\`\`\`
${(S.best.text || '(everything passes)').slice(0, 6000)}
\`\`\`

## Files

| file | bytes |
|---|---|
${files.join('\n')}

## What each stage did

${rounds.join('\n')}
${job ? `
## The job in hand: ${S.job + 1} of ${S.jobs.length}, "${job.name}", ${job.tries} of ${JOB_TRIES} tries used

${job.build}

Its test: ${job.test}
${job.failed ? `
The last try failed:

\`\`\`
${job.failed}
\`\`\`
` : ''}
Jobs after it: ${S.jobs.slice(S.job + 1).map((j) => j.name).join(', ') || 'none'}
` : ''}`)
}

// `summary --run <folder>`: write summary.md for a run that is stopped or finished, without running anything.
function summary() {
  if (!args.run) die('--run <folder> required')
  const dir = realpathSync(path.resolve(String(args.run)))
  S = JSON.parse(readFileSync(path.join(dir, 'state.json'), 'utf8'))
  R = { dir, work: path.join(dir, 'work'), home: path.join(dir, 'home'), task: loadTask(S.task) }
  writeSummary()
  console.log(path.join(dir, 'summary.md'))
}

async function startRun(dir, fresh) {
  R.box = { dir: path.join(R.dir, 'box'), work: R.work, home: R.home }
  mkdirSync(R.box.dir, { recursive: true }); writeFileSync(path.join(R.box.dir, 'sandbox.sb'), boxProfile())
  writeFileSync(path.join(R.dir, 'sandbox.sb'), boxProfile())
  R.token = FAKE ? 'fake' : gatewayToken()
  R.gateways = []
  const end = (why, code) => { try { clockOff(); save() } catch {} ; stopGateways(); dropLocks(); if (pageServer) pageServer.close(); if (why) console.error(why); process.exit(code) }
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => end(`stopped by ${sig}; continue with: node lab.mjs resume --run ${R.dir}`, 1))
  process.on('uncaughtException', (e) => end(`crash: ${String(e?.stack || e).split('\n').slice(0, 4).join(' | ')}`, 3))
  process.on('unhandledRejection', (e) => end(`crash: ${String(e?.stack || e).split('\n').slice(0, 4).join(' | ')}`, 3))
  if (fresh) {
    const probe = await boxProbe()
    journal({ what: 'sandbox', verdict: probe.every((p) => p.ok) ? 'held' : 'FAILED', probes: probe })
    log(`sandbox: ${probe.map((p) => `${p.name} ${p.ok ? 'ok' : 'NOT OK'}`).join(', ')}`)
    if (!probe.every((p) => p.ok)) end('the sandbox did not hold; no model was started', 3)
  }
  if (!FAKE) for (const m of S.models) { const pid = await startGateway(m); R.gateways.push(m); log(`gateway for ${m} (${LAB_MODELS[m].base}, as ${LAB_MODELS[m].upstream}) on 127.0.0.1:${LAB_MODELS[m].port}, pid ${pid}`) }
  clockOn()
  try { await drive() } finally { clockOff(); save(); stopGateways(); dropLocks(); if (pageServer) pageServer.close() }
}

async function run() {
  const task = loadTask(args.task), recipe = parseRecipe(args.recipe)
  const root = path.resolve(String(args.root || LAB))
  const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'America/Los_Angeles' }).slice(0, 16).replace(/[ :]/g, '-')
  let dir = path.join(root, task.id, `${args.recipe.replace(/[:,]/g, '-')}-${stamp}`)
  for (let i = 2; existsSync(dir); i++) dir = path.join(root, task.id, `${args.recipe.replace(/[:,]/g, '-')}-${stamp}-${i}`)
  R = { dir }
  takeLocks(recipe.models)   // before anything is made: a refused run leaves no folder
  mkdirSync(dir, { recursive: true }); dir = realpathSync(dir)
  const f = runFolders(dir)
  Object.assign(R, { dir, work: f.work, home: f.home, task })
  let planText = null, planJobs = null
  if (args['plan-file']) { const pf = path.resolve(String(args['plan-file'])); const text = readFileSync(pf, 'utf8'); planJobs = recipe.kind === 'duo' ? jobsFromPlanFile(text, pf) : null; planText = planJobs ? null : text }
  // LAB_EFFORT="qwen4=low,inkmini=high": the thinking level asked of a model in this run (unset: the server's default)
  const effort = Object.fromEntries(String(process.env.LAB_EFFORT || '').split(',').filter(Boolean).map((x) => x.split('=')))
  S = { task: task.id, recipe: args.recipe, effort, kind: recipe.kind, roles: recipe.roles, models: recipe.models, root, budgetMs: Number(args.budget || task.budgetMinutes) * MIN, spentMs: 0,
    caps: CAPS, planText, planJobs, planRules: !!args['plan-rules'], pauseAfter: args['pause-after'] ? Number(args['pause-after']) : null, advice: null, advised: 0,
    phase: 'given', n: 0, round: 0, job: 0, jobs: [], checks: [], tokens: {}, trail: [], stages: [], best: null, needReview: false, startedAt: new Date().toISOString() }
  if (task.files) cpSync(task.files, R.work, { recursive: true })
  writeFileSync(path.join(R.work, '.gitignore'), 'opencode.jsonc\n.opencode/\n')
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'given')
  save()
  log(`run ${task.id} ${args.recipe}: budget ${S.budgetMs / MIN} min${planText ? ', with a plan file' : planJobs ? `, with a plan file of ${planJobs.length} jobs` : ''}; ${dir}`)
  await startRun(dir, true)
}

async function resume() {
  if (!args.run) die('--run <folder> required')
  const dir = realpathSync(path.resolve(String(args.run)))
  const st = JSON.parse(readFileSync(path.join(dir, 'state.json'), 'utf8'))
  if (st.phase === 'done') die('that run is finished')
  S = st
  R = { dir, work: path.join(dir, 'work'), home: path.join(dir, 'home'), task: loadTask(S.task) }
  takeLocks(S.models)
  Object.assign(CAPS, S.caps || {})
  if (args['advice-file']) { S.advice = readFileSync(path.resolve(String(args['advice-file'])), 'utf8'); S.advised = (S.advised || 0) + 1 }
  if (args['pause-after']) S.pauseAfter = Number(args['pause-after'])
  else if (S.pauseAfter && S.round >= S.pauseAfter) S.pauseAfter = null
  S.paused = false
  journal({ what: 'resumed', minute: +(S.spentMs / MIN).toFixed(1), verdict: S.advice ? 'with advice' : 'without advice' })
  log(`resume ${S.task} ${S.recipe} at ${S.phase}, round ${S.round}, ${(S.spentMs / MIN).toFixed(1)} of ${S.budgetMs / MIN} min used${S.advice ? ', with advice' : ''}`)
  // A run stopped in the middle of a stage (a crash or a signal) goes back to its best version first.
  git('reset', '-q', '--hard', S.best?.commit || 'HEAD'); git('clean', '-fdq')
  await startRun(dir, false)
}

async function batch() {
  if (!positional.length) die('batch "<task>:<recipe>" ...')
  const pass = ['root', 'budget', 'round', 'stage'].flatMap((k) => args[k] ? [`--${k}`, String(args[k])] : [])
  for (const spec of positional) {
    const i = spec.indexOf(':'), task = spec.slice(0, i), recipe = spec.slice(i + 1)
    console.log(`\n=== ${task} ${recipe}`)
    await new Promise((r) => spawn(process.execPath, [new URL(import.meta.url).pathname, 'run', '--task', task, '--recipe', recipe, ...pass], { stdio: 'inherit' }).on('close', r))
  }
}

function report() {
  const root = path.resolve(String(args.root || LAB)), f = path.join(root, 'results.jsonl')
  if (!existsSync(f)) return console.log(`no finished runs in ${root}`)
  const rows = readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  const pct = (p, t) => t ? `${Math.round((100 * p) / t)}%` : '-'
  const table = [['task', 'recipe', 'hidden', '', 'own', 'min', 'budget', 'rounds', 'tokens written', 'hidden after each round (minute:pass)', 'run folder']]
  for (const r of rows) table.push([r.task, r.recipe + Object.entries(r.effort || {}).map(([k, v]) => ` ${k}=${v}`).join('') + (r.plan ? ' +plan' : '') + (r.rules ? ' +rules' : '') + (r.advice ? ` +advice x${r.advice}` : ''), `${r.hidden.pass}/${r.hidden.total}`, pct(r.hidden.pass, r.hidden.total), `${r.own.pass}/${r.own.total}`, String(r.minutes), String(r.budget), String(r.rounds),
    Object.entries(r.tokens || {}).map(([m, t]) => `${m} ${Math.round(t / 1000)}k`).join(', ') || '-', (r.trail || []).map((t) => `${t.minute}:${t.pass}`).join(' '), path.relative(root, r.dir)])
  const w = table[0].map((_, i) => Math.max(...table.map((row) => String(row[i]).length)))
  for (const row of table) console.log(row.map((c, i) => String(c).padEnd(w[i])).join('  ').trimEnd())
}

if (cmd === 'run') await run()
else if (cmd === 'resume') await resume()
else if (cmd === 'batch') await batch()
else if (cmd === 'report') report()
else if (cmd === 'summary') summary()
else console.log('usage: node lab.mjs run --task <id> --recipe <recipe> [--budget <min>] [--plan-file f] [--pause-after <round>]\n       node lab.mjs resume --run <folder> [--advice-file f]\n       node lab.mjs summary --run <folder>\n       node lab.mjs batch "<task>:<recipe>" ...\n       node lab.mjs report\n  recipes: solo:M  loop:M  duo:P,B  review:B,R   (M, P, B, R: qwen4 or inkmini)')
