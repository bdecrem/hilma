#!/usr/bin/env node
// Inside Inkmini: the runner. Runs on the Mac Studio and works through plan/plan.json, one step at a time.
// (Bart, Dec 4: "Yes but you are managing inkmini to do all the work. And I can tell you to pause at any time
// when I have other jobs to run".) The lead writes the plan and the checks; Inkmini does the rest.
//
// Two kinds of step:
//   build  Inkmini (opencode, sandboxed, the factory's lean setup) writes one small script from the step's ask.
//          Then the step's check runs. PASS: the work is kept (a commit in ~/inside/proj). Else a fresh try,
//          told what failed; three tries, then the step waits for the lead.
//   run    a script Inkmini wrote runs for real, sandboxed, for as long as it takes (hours); then its check.
//          Every script can be killed and started again, which is what a pause does.
//
//   node apps/inside/run.mjs start             (start detached with nohup; one at a time)
//   node apps/inside/run.mjs status
//   node apps/inside/run.mjs pause | resume    pause kills the step in flight within seconds; resume redoes it
//   node apps/inside/run.mjs retry <id>        clear a step that is waiting for the lead
//   node apps/inside/run.mjs stop
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, rmSync, cpSync } from 'node:fs'
import { spawnSync, spawn } from 'node:child_process'
import path from 'node:path'
import { homedir } from 'node:os'

const here = path.dirname(new URL(import.meta.url).pathname), repo = path.resolve(here, '../..')
const ROOT = process.env.INSIDE_ROOT || path.join(homedir(), 'inside')
const PROJ = path.join(ROOT, 'proj'), DATA = path.join(ROOT, 'data'), RUNS = path.join(ROOT, 'runs')
const JOURNAL = path.join(ROOT, 'journal.jsonl'), LOG = path.join(ROOT, 'run.log'), PIDF = path.join(ROOT, 'run.pid')
const PAUSE = path.join(ROOT, 'PAUSE'), STOP = path.join(ROOT, 'STOP'), NOW = path.join(ROOT, 'now.json')
const PLAN = path.join(here, 'plan'), LIB = path.join(here, 'lib')
const MODEL_DIR = path.join(homedir(), 'ola-models/Inkling-2-Mini-MTPLX-Optimized-Quality')
const PYTHON = '/opt/homebrew/var/mtplx/venv-2.13.3/bin/python'
const BUILDER = 'studio-inkling-2-mini', TRIES = 3
const [cmd, arg] = process.argv.slice(2)

const stamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Los_Angeles' }).slice(0, 19)
const log = (m) => { const l = `${stamp()} ${m}`; console.log(l); try { appendFileSync(LOG, l + '\n') } catch {} }
const sh = (c, cwd) => { const r = spawnSync('/bin/sh', ['-c', c], { cwd, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const journal = () => existsSync(JOURNAL) ? readFileSync(JOURNAL, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
const note = (o) => appendFileSync(JOURNAL, JSON.stringify({ at: stamp(), ...o }) + '\n')
const plan = () => JSON.parse(readFileSync(path.join(PLAN, 'plan.json'), 'utf8')).steps
const alive = () => { if (!existsSync(PIDF)) return false; try { process.kill(Number(readFileSync(PIDF, 'utf8')), 0); return true } catch { return false } }
// where each step stands, from the journal: kept, or waiting for the lead (three failed tries and no retry since)
function standing() {
  const s = {}
  for (const j of journal()) {
    const e = (s[j.step] ||= { tries: 0, kept: false, blocked: false, minutes: 0 })
    if (j.event === 'try') { e.tries++; e.minutes += j.minutes || 0; if (j.kept) e.kept = true; else if (e.tries >= TRIES) e.blocked = true; e.last = j }
    if (j.event === 'retry') { e.tries = 0; e.blocked = false }
  }
  return s
}

// ---------------------------------------------------------------- the sandbox
// The home folder is out of reach except: this run's folder (write), the model's weights and the helper library
// and plan (read), the project's data (read for a build, write for a run). Network: this machine only.
const q = JSON.stringify
function profile(runDir, lib, dataWrite) {
  return `(version 1)
(allow default)
(deny file-read* file-write* (subpath ${q(homedir())}) (subpath "/Volumes"))
(allow file-read* (literal ${q(homedir())}) (subpath ${q(lib.nmRoot)}) (subpath ${q(lib.nmOla)}) (subpath ${q(runDir)}) (subpath ${q(MODEL_DIR)}) (subpath ${q(here)}) (subpath ${q(DATA)})${dataWrite ? ` (subpath ${q(PROJ)})` : ''})
(allow file-read-metadata (subpath ${q(homedir())}))
(allow file-write* (subpath ${q(runDir)})${dataWrite ? ` (subpath ${q(DATA)})` : ''})
(deny network-outbound)
(allow network-outbound (remote ip "localhost:*") (remote unix-socket))
`
}
// `py` is Python with the helpers on its path and the project's settings; `check <step>` runs the lead's check.
function tools(run, lib, token, data) {
  const env = { INSIDE_DATA: data, INSIDE_REAL_DATA: DATA, INSIDE_PLAN: PLAN, INKMINI_DIR: MODEL_DIR, INSIDE_LLM_URL: `http://127.0.0.1:${lib.portOf(BUILDER)}/v1`, INSIDE_LLM_KEY: token, PYTHONDONTWRITEBYTECODE: '1', PYTHONUNBUFFERED: '1' }
  const exports = Object.entries(env).map(([k, v]) => `export ${k}=${q(v)}`).join('\n')
  writeFileSync(path.join(run.home, 'bin', 'py'), `#!/bin/sh\n${exports}\nexport PYTHONPATH=${q(LIB)}:"$PWD/src":${q(path.join(PLAN, 'checks'))}\nexec ${PYTHON} "$@"\n`, { mode: 0o755 })
  writeFileSync(path.join(run.home, 'bin', 'check'), `#!/bin/sh\nC=${q(path.join(PLAN, 'checks'))}\nif [ -f "$C/$1.py" ]; then exec py "$C/$1.py"; else exec py "$C/_generic.py" "$1"; fi\n`, { mode: 0o755 })
}
// one command in a run's sandbox; killed on pause, stop or its time limit. Returns {code, out, why}
function boxed(lib, run, cmdline, cwd, limitMs, logFile) {
  return new Promise((done) => {
    const child = spawn('/usr/bin/sandbox-exec', ['-f', path.join(run.dir, 'sandbox.sb'), '/bin/sh', '-c', cmdline],
      { cwd, env: lib.isolatedEnv(run.home, { PATH: `${path.join(run.home, 'bin')}:/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin` }), stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    let out = '', why = ''
    const take = (d) => { out = (out + d).slice(-20000); if (logFile) appendFileSync(logFile, d) }
    child.stdout.on('data', take); child.stderr.on('data', take)
    const kill = (w) => { why ||= w; try { process.kill(-child.pid, 'SIGKILL') } catch {} }
    const t0 = Date.now(), watch = setInterval(() => { if (existsSync(PAUSE)) kill('paused'); else if (existsSync(STOP)) kill('stopped'); else if (Date.now() - t0 > limitMs) kill('time') }, 2000)
    child.on('close', (code) => { clearInterval(watch); done({ code, out, why }) })
  })
}

// ---------------------------------------------------------------- one try of a build step
async function build(lib, token, step, n, failed) {
  const dir = path.join(RUNS, `${step.id}-try${n}`)
  rmSync(dir, { recursive: true, force: true })
  const run = lib.runFolders(dir), { work } = run
  const scratch = path.join(dir, 'data'); mkdirSync(scratch)
  writeFileSync(path.join(dir, 'sandbox.sb'), profile(dir, lib, false))
  cpSync(PROJ, work, { recursive: true, filter: (s) => !s.includes('/.git') })
  writeFileSync(path.join(work, 'opencode.jsonc'), JSON.stringify(lib.opencodeConfig(BUILDER, { lean: true, steps: step.steps || 30 }), null, 2))
  tools(run, lib, token, scratch)
  const text = `${readFileSync(path.join(PLAN, 'SPEC.md'), 'utf8').trim()}

YOUR JOB: ${step.id}

${step.ask.trim()}

When you think it works, run:  check ${step.id}
It prints PASS, or what is wrong. Stop as soon as it prints PASS. You may read the check: ${existsSync(path.join(PLAN, 'checks', step.id + '.py')) ? path.join(PLAN, 'checks', step.id + '.py') : path.join(PLAN, 'checks', '_generic.py')}
${failed ? `\nAN EARLIER TRY AT THIS JOB FAILED ITS CHECK. This is a fresh start from before that try. What the check said:\n${failed.slice(-1800)}\n` : ''}`
  writeFileSync(path.join(dir, 'prompt.txt'), text)
  // lib.runOpencode starts opencode as the leader of its own process group; a pause finds it by its prompt and kills the group
  const t0 = Date.now(), watch = setInterval(() => { if (existsSync(PAUSE) || existsSync(STOP)) sh(`for p in $(pgrep -f ${q('YOUR JOB: ' + step.id + '$')}); do kill -9 -$(ps -o pgid= -p $p | tr -d ' ') 2>/dev/null; done`) }, 2000)
  let s
  try { s = await lib.runOpencode(run, text, { timeLimit: step.time || 720, tokenLimit: Infinity, model: BUILDER, token, lean: true }) } catch (e) { s = { end: `harness error: ${e.message}`.slice(0, 160), requests: 0, tokens_out: 0, tools: 0 } }
  clearInterval(watch)
  if (existsSync(PAUSE) || existsSync(STOP)) return { paused: true }
  rmSync(scratch, { recursive: true, force: true }); mkdirSync(scratch)   // the check starts from empty data, not from what the builder left
  const c = await boxed(lib, run, `check ${step.id} 2>&1`, work, (step.checkTime || 600) * 1000)
  if (c.why === 'paused' || c.why === 'stopped') return { paused: true }
  const kept = c.code === 0 && /PASS/.test(c.out)
  const minutes = +((Date.now() - t0) / 60000).toFixed(1)
  if (kept) {
    sh(`rsync -a --delete --exclude .git --exclude opencode.jsonc --exclude __pycache__ ${q(work + '/')} ${q(PROJ + '/')}`)
    sh(`git add -A && git -c user.name=inkmini -c user.email=inkmini@ola commit -qm ${q(step.id)}`, PROJ)
  }
  return { kept, minutes, steps: s.requests, tools: s.tools, tool_errors: s.tool_errors, end: s.end, said: (c.out || '').trim().slice(-1800) }
}

// ---------------------------------------------------------------- one try of a run step
async function runStep(lib, token, step, n) {
  const dir = path.join(RUNS, `${step.id}-run`)
  const run = lib.runFolders(dir)
  writeFileSync(path.join(dir, 'sandbox.sb'), profile(dir, lib, true))
  tools(run, lib, token, DATA)
  const logFile = path.join(RUNS, `${step.id}.log`), t0 = Date.now()
  appendFileSync(logFile, `\n---- ${stamp()} try ${n}: ${step.cmd}\n`)
  const r = await boxed(lib, run, step.cmd, PROJ, (step.hours || 2) * 3600 * 1000, logFile)
  if (r.why === 'paused' || r.why === 'stopped') return { paused: true }
  // at its time limit a long stage is taken as far as it got; its check says whether that is enough
  const c = await boxed(lib, run, `check ${step.id} 2>&1`, PROJ, (step.checkTime || 900) * 1000)
  if (c.why === 'paused' || c.why === 'stopped') return { paused: true }
  const kept = c.code === 0 && /PASS/.test(c.out)
  return { kept, minutes: +((Date.now() - t0) / 60000).toFixed(1), end: r.why || `exit ${r.code}`, said: ((kept ? '' : r.out.slice(-900) + '\n') + c.out).trim().slice(-1800) }
}

// ---------------------------------------------------------------- the loop
async function main() {
  if (alive()) { console.log('already running'); process.exit(1) }
  for (const d of [ROOT, DATA, RUNS]) mkdirSync(d, { recursive: true })
  if (!existsSync(PROJ)) { mkdirSync(path.join(PROJ, 'src'), { recursive: true }); writeFileSync(path.join(PROJ, '.gitignore'), 'opencode.jsonc\n__pycache__\n'); sh('git init -q && git add -A && git -c user.name=inkmini -c user.email=inkmini@ola commit -qm empty', PROJ) }
  writeFileSync(PIDF, String(process.pid)); rmSync(STOP, { force: true })
  const lib = await import(path.join(repo, 'apps/activist-ai/tickets/lib.mjs'))
  const up = async () => { try { await fetch(`http://127.0.0.1:${lib.portOf(BUILDER)}/v1/models`, { signal: AbortSignal.timeout(3000) }); return true } catch { return false } }
  if (!(await up())) log(sh(`${q(path.join(repo, 'apps/activist-ai/tickets/gateway.sh'))} ${BUILDER}`).out.trim())
  const token = lib.gatewayToken()
  log('runner up')
  let said = ''
  for (;;) {
    if (existsSync(STOP)) { log('stopped'); break }
    const state = (s) => { if (s !== said) { said = s; log(s) } writeFileSync(NOW, JSON.stringify({ at: stamp(), state: s })) }
    if (existsSync(PAUSE)) { state('paused'); await sleep(3000); continue }
    let steps; try { steps = plan() } catch (e) { state(`plan.json does not read: ${e.message}`); await sleep(15000); continue }
    const st = standing(), step = steps.find((x) => !st[x.id]?.kept)
    if (!step) { state('plan finished: waiting for more steps'); await sleep(20000); continue }
    if (st[step.id]?.blocked) { state(`NEEDS THE LEAD: ${step.id} failed ${TRIES} tries`); await sleep(20000); continue }
    const n = (st[step.id]?.tries || 0) + 1
    state(`${step.type} ${step.id}, try ${n}`)
    const r = step.type === 'build' ? await build(lib, token, step, n, st[step.id]?.last?.said) : await runStep(lib, token, step, n)
    if (r.paused) { log(`${step.id}: cut short by a pause or stop; it will be redone`); continue }
    note({ event: 'try', step: step.id, type: step.type, n, ...r })
    log(`${step.id} try ${n}: ${r.kept ? 'KEPT' : 'failed'} in ${r.minutes} min${r.steps ? `, ${r.steps} steps` : ''}${r.kept ? '' : ` :: ${(r.said || '').split('\n').filter(Boolean).pop() || r.end}`}`)
  }
  rmSync(PIDF, { force: true })
}

if (cmd === 'start') await main()
else if (cmd === 'pause') { mkdirSync(ROOT, { recursive: true }); writeFileSync(PAUSE, stamp()); console.log('paused: the step in flight is killed within seconds; "resume" carries on') }
else if (cmd === 'resume') { rmSync(PAUSE, { force: true }); console.log(alive() ? 'resumed' : 'pause lifted, but the runner is not running: start it') }
else if (cmd === 'stop') { writeFileSync(STOP, stamp()); console.log('stopping') }
else if (cmd === 'retry') { note({ event: 'retry', step: arg }); console.log(`${arg}: tries cleared`) }
else if (cmd === 'status') {
  const st = standing(), steps = plan(), now = existsSync(NOW) ? JSON.parse(readFileSync(NOW, 'utf8')) : null
  console.log(`runner: ${alive() ? 'running' : 'NOT running'}${existsSync(PAUSE) ? ' (PAUSED)' : ''}${now ? ` :: ${now.state} (${now.at})` : ''}`)
  for (const x of steps) { const e = st[x.id]; console.log(`${e?.kept ? 'done   ' : e?.blocked ? 'BLOCKED' : e?.tries ? 'trying ' : '       '} ${x.type.padEnd(5)} ${x.id.padEnd(22)} ${e ? `${e.tries} ${e.tries === 1 ? 'try' : 'tries'}, ${e.minutes.toFixed(1)} min` : ''}`) }
  const d = steps.filter((x) => st[x.id]?.kept).length; console.log(`${d} of ${steps.length} steps done`)
} else { console.log('usage: run.mjs start | status | pause | resume | retry <id> | stop'); process.exit(1) }
