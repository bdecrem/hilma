#!/usr/bin/env node
// The long big-build check (OLA-575). Bart, Nov 30: the big build was called working after one
// 25-minute try; his 6-hour city builder then ended in 21 minutes. This runs one real big build at
// length, on this machine, as a made-up person in a new project: the fixed ask in lib.mjs (sign-up and
// saved data, 45 minutes) typed into app.ola.cx (web/bart-test.mjs, every card answered yes), then waits
// for the build to end, reads its summary and report, and judges it (lib.mjs judge).
//
//   node evals/bigbuild/run.mjs [--after-deploy --changed <file>]
//
// Runs on the Studio (or the test server) as the account that runs Ola. Never while a person's big build
// runs on the machine (it is skipped, and says so). The made-up person is suspended and the project's
// computer destroyed at the end, whatever happened.
//
// Result: one line in ~/ola-bigbuild/history.log; the walk, the summary and the report in
// ~/ola-bigbuild/runs/<time>/ (last ten kept). Exit 0 passed or skipped, 1 failed, 2 broken.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { ASK, BUDGET_MINUTES, ENDED, busy, judge, line, shouldRun } from './lib.mjs'

const AI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
const arg = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null)
const HOME = homedir()
const DIR = path.join(HOME, 'ola-bigbuild')
const STAMP = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
const RUN = path.join(DIR, 'runs', STAMP)
mkdirSync(RUN, { recursive: true })
const say = (m) => console.log(`${new Date().toLocaleTimeString('en-US', { hour12: false })} bigbuild: ${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const release = (() => {
  try {
    return JSON.parse(readFileSync(path.join(HOME, 'ola-staging/deployed.json'), 'utf8')).commit.slice(0, 12)
  } catch {
    return null
  }
})()
const history = (text) => (appendFileSync(path.join(DIR, 'history.log'), text + '\n'), say(text))

if (args.includes('--after-deploy')) {
  const f = arg('--changed')
  const d = shouldRun(f && existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null)
  say(`${d.run ? 'runs' : 'not run'}: ${d.why}`)
  if (!d.run) process.exit(0)
}

// ---------------------------------------------------------------- a person's build has priority
function runningRows() {
  const envFile = path.join(HOME, '.ola/frontdesk.env')
  const envData = existsSync(envFile) ? readFileSync(envFile, 'utf8').match(/^OLA_FD_DATA=(.*)$/m)?.[1]?.trim().replace(/^"|"$/g, '') : null
  const file = path.join(envData || path.join(HOME, '.ola-frontdesk'), 'platform.db')
  if (!existsSync(file)) return null
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    return db.prepare("SELECT kind, state FROM batch_jobs WHERE state IN ('trial', 'running')").all()
  } finally {
    db.close()
  }
}
const rows = runningRows()
if (rows === null) (say('no front desk database on this machine: this machine runs no Ola'), process.exit(2))
if (busy(rows)) {
  history(`${new Date().toISOString()} ${release ?? '?'} SKIPPED a person's big build is running on this machine`)
  process.exit(0)
}

// ---------------------------------------------------------------- the walk: the ask typed in, every card answered yes
const ws = await import(path.join(AI, 'workspace/ws.mjs'))
const TURN = await import(path.join(AI, 'ops/turn.mjs'))
const tag = randomBytes(3).toString('hex')
const env = { ...process.env, OLA_WALK_SSH: process.env.OLA_WALK_SSH || 'local', OLA_WALK_WHO: `bigbuild${tag}`, OLA_WALK_ID: `bigbuild-${tag}`, OLA_WALK_NAME: 'Reading log', OLA_WALK_TEAM_NAME: 'Big build check' }
const ID = env.OLA_WALK_ID
function walk(extra) {
  return new Promise((res) => {
    const p = spawn(process.execPath, [path.join(AI, 'web/bart-test.mjs'), ...extra], { cwd: AI, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    p.stdout.on('data', (d) => (out += d))
    p.stderr.on('data', (d) => (out += d))
    p.on('close', (code) => res({ code, out }))
  })
}

let verdict = null
let summary = null
let report = []
try {
  say(`walk as ${env.OLA_WALK_WHO} in ${ID}: "${ASK}"`)
  const held = process.env.OLA_TURN === 'off' ? null : await TURN.acquire({ label: 'big build check', on: (m) => say(`turn: ${m}`) })
  let w
  try {
    w = await walk([ASK, '--shots', path.join(RUN, 'walk'), '--limit', '900', '--keep'])
  } finally {
    held?.release()
  }
  writeFileSync(path.join(RUN, 'walk.log'), w.out)
  // The build, from the project's own computer (ola-build api), until it ends or its time plus 15 minutes has passed.
  const end = Date.now() + (BUDGET_MINUTES + 20) * 60_000
  let id = null
  for (;;) {
    try {
      const list = await ws.buildApi(ID, ['list'])
      summary = (list.builds ?? [])[0] ?? null
      id = summary?.id ?? null
    } catch (e) {
      say(`the build could not be read (${e?.code ?? e?.message}); trying again`)
    }
    if (!summary || summary.state === 'proposed' || ENDED.includes(summary.state) || Date.now() > end) break
    say(`${summary.state}: ${summary.outcome}`)
    await sleep(60_000)
  }
  if (summary?.state === 'proposed') {
    // The walk's yes may come while the plan was written: wait a little for it to start.
    for (let i = 0; i < 5 && summary?.state === 'proposed'; i++) await sleep(20_000), (summary = await ws.buildApi(ID, ['status', '--job', id]).catch(() => summary))
  }
  if (id) report = (await ws.buildApi(ID, ['report', '--job', id]).catch(() => ({ report: [] }))).report ?? []
  verdict = judge(summary)
} catch (e) {
  say(`broke: ${e?.message ?? e}`)
  verdict = { pass: false, why: [`the check broke: ${String(e?.message ?? e).slice(0, 200)}`], facts: null }
} finally {
  // The made-up person and the project go, whatever happened (a build still running ends with its computer).
  const c = await walk(['--cleanup'])
  say(`cleanup: ${c.out.trim().split('\n').slice(-2).join(' / ')}`)
}

writeFileSync(path.join(RUN, 'result.json'), JSON.stringify({ at: new Date().toISOString(), release, ask: ASK, summary, report, verdict }, null, 2))
for (const l of report) say(`  ${l}`)
history(line(new Date().toISOString(), release, verdict))
const runs = readdirSync(path.join(DIR, 'runs')).sort()
for (const old of runs.slice(0, -10)) rmSync(path.join(DIR, 'runs', old), { recursive: true, force: true })
process.exit(verdict.pass ? 0 : 1)
