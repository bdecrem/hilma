#!/usr/bin/env node
// A planner's plan, built one job at a time by Inkmini on the Studio; scripts decide (OLA-555; Bart, Nov 28:
// "Great. Let's go! Start the thing. And make sure you collect learnings as the thing runs").
//
// The plan (<plan>/plan.md, written by a planner model: a SPEC, then "### Job N — name" sections, each with
// File / Depends on / Build / Test) is taken as written. For each job, in order:
//   1. the job's test is put in place first, by this script (the plan's own code block, appended to its test file);
//   2. Inkmini (plain OpenCode, the ticket lane's lean setup and sandbox) gets the spec and that one job;
//   3. when it stops, the test files are put back as the script wrote them (an edit to a test never counts),
//      `node --test` runs every test so far, and every page check so far (<plan>/checks.mjs) runs in a
//      headless browser;
//   4. all pass: the work becomes the game (a git commit, a screenshot). Else a fresh try from the game as it
//      was, told what failed; three tries, then the build stops. Nothing replans.
// One line per try in journal.jsonl. Everything is in CITY_BUILD_DIR/<plan> (default ~/city-build).
//
//   node apps/city-build/build.mjs run [--plan pocket-metro] [--from 5] [--tries 3] [--steps 50] [--time 900]
//   node apps/city-build/build.mjs status [--plan pocket-metro]      where it is, job by job
//   node apps/city-build/build.mjs stop                              ends after the try in flight
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, cpSync, readdirSync } from 'node:fs'
import { spawnSync, spawn } from 'node:child_process'
import net from 'node:net'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import { homedir, tmpdir } from 'node:os'

const here = path.dirname(new URL(import.meta.url).pathname), repo = path.resolve(here, '../..')
const [cmd, ...rest] = process.argv.slice(2)
const args = Object.fromEntries(rest.reduce((a, x, i, all) => { if (x.startsWith('--')) a.push([x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]); return a }, []))
const PLAN = args.plan || 'pocket-metro', PLAN_DIR = path.join(process.env.CITY_PLAN_DIR || here, PLAN)   // CITY_PLAN_DIR: a plan kept outside the repo (a night build writes its own)
const ROOT = path.join(process.env.CITY_BUILD_DIR || path.join(homedir(), 'city-build'), PLAN)
const GAME = path.join(ROOT, 'game'), RUNS = path.join(ROOT, 'runs'), SHOTS = path.join(ROOT, 'shots')
const JOURNAL = path.join(ROOT, 'journal.jsonl'), LOG = path.join(ROOT, 'build.log'), PIDF = path.join(ROOT, 'build.pid'), STOPF = path.join(ROOT, 'STOP'), FIXES = path.join(ROOT, 'test-fixes.json')
const BUILDER = 'studio-inkling-2-mini'
const TRIES = Number(args.tries || 3), STEPS = Number(args.steps || 50), TIME = Number(args.time || 900)   // 50 and 15 min since Nov 28: room for jobs of 13 to 20 steps
const stamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Los_Angeles' }).slice(0, 19)
const log = (m) => { const l = `${stamp()} ${m}`; console.log(l); try { appendFileSync(LOG, l + '\n') } catch {} }
const sh = (c, cwd) => { const r = spawnSync('/bin/sh', ['-c', c], { cwd, encoding: 'utf8', maxBuffer: 64 << 20 }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') } }
const journal = () => existsSync(JOURNAL) ? readFileSync(JOURNAL, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
const running = () => { if (!existsSync(PIDF)) return false; try { process.kill(Number(readFileSync(PIDF, 'utf8')), 0); return true } catch { return false } }

// ---------------------------------------------------------------- the plan, as written
export function parsePlan(text) {
  const at = text.search(/^# JOBS\s*$/m), first = text.search(/^### Job \d/m)
  const spec = text.slice(0, at).trim(), conventions = text.slice(at, first).replace(/^# JOBS\s*$/m, '').trim()
  const jobs = []
  for (const part of text.slice(first).split(/^(?=### Job \d+(?:\.\d+)? — )/m)) {
    const m = part.match(/^### Job (\d+(?:\.\d+)?) — (.+)$/m); if (!m) continue
    const body = part.replace(/\n\*\*Build order:\*\*[\s\S]*$/, '').trim()
    const file = (body.match(/\*\*File:\*\* (.+)/) || [, ''])[1]
    const testAt = body.search(/^-\s*(?:\*\*)?(Test|Screenshot check)/m)
    const testPart = body.slice(Math.max(0, testAt)), testFile = (file.match(/test\/[\w.-]+\.js/) || [null])[0]
    // Each code block under Test is a node test (its label names a test file, or the job's File line does)
    // or a page test (the label says "page", or there is no test file): "- **Test (node, test/sim.test.js):**", "- **Test (page):**".
    const nodeBlocks = [], pageBlocks = []
    for (const b of testPart.matchAll(/```js\n([\s\S]*?)```/g)) {
      const label = (testPart.slice(0, b.index).match(/^-\s*(?:\*\*)?(?:Test|Screenshot check)[^\n]*$/gm) || ['']).pop(), named = (label.match(/test\/[\w.-]+\.js/) || [null])[0]
      if (named) nodeBlocks.push({ file: named, code: b[1].trimEnd() })
      // Nov 29: the lead wrote "Test (node):" with no file name and the plain test was run in the page ("require is not defined", both size runs).
      else if (/\(node/i.test(label) || /node:test|\brequire\(|^\s*import\s/m.test(b[1])) nodeBlocks.push({ file: testFile || `test/job${String(m[1]).replace('.', '-')}.test.js`, code: b[1].trimEnd() })
      else if (/\(page/i.test(label) || !testFile) pageBlocks.push(b[1].trimEnd())
      else nodeBlocks.push({ file: testFile, code: b[1].trimEnd() })
    }
    jobs.push({ n: Number(m[1]), name: m[2].trim(), body, file, testFile, nodeBlocks, pageBlocks, blocks: [...nodeBlocks.map((x) => x.code), ...pageBlocks], builds: !/^none\b/i.test(file.replace(/`/g, '')) })
  }
  return { spec, conventions, jobs }
}

// ---------------------------------------------------------------- the browser
// Correction 141 (Bart, Nov 28: "the qwen version doesn't even work on safari - i don't know why you say it
// works"): every test of that plan called the game's own functions, and so did the lead's look; with a real
// mouse a click on a tile did nothing and the clock never moved. So a page test gets a real user from
// outside the page: `user.click(selector)`, `user.type(selector, text)`, `user.drag(from, to)`, `user.wait(ms)` are a real mouse,
// keyboard and clock (Playwright's), and every page test runs in Safari's engine and in Chrome's.
const ENGINES = ['chromium', 'webkit'], browsers = {}
let lastEvidence = ''   // what the page held when the last page check failed, for the planner's ruling
async function getBrowser(engine) {
  if (browsers[engine] && browsers[engine].isConnected()) return browsers[engine]
  browsers[engine] = await createRequire(path.join(homedir(), 'night-town-tools/'))('playwright')[engine].launch({ headless: true })
  return browsers[engine]
}
const closeBrowsers = () => { for (const b of Object.values(browsers)) { try { b.close() } catch {} } }
const within = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: no answer in ${ms / 1000} s`)), ms))])
// A game with a backend has server.js at its root: plain Node, listens on PORT, keeps its data under DATA_DIR,
// serves the page at /. Each page check gets its own server on empty data; restart() keeps the data.
const freePort = () => new Promise((ok, no) => { const srv = net.createServer(); srv.once('error', no); srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => ok(port)) }) })
async function gameServer(dir) {
  if (!existsSync(path.join(dir, 'server.js'))) return null
  const port = await freePort(), data = mkdtempSync(path.join(tmpdir(), 'city-data-')); let child = null, out = ''
  const up = async () => {
    child = spawn(process.execPath, ['server.js'], { cwd: dir, env: { ...process.env, PORT: String(port), DATA_DIR: data, TALK_URL: process.env.TALK_URL || 'http://127.0.0.1:4480/talk', NODE_NO_WARNINGS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stdout.on('data', (d) => { out = (out + d).slice(-2000) }); child.stderr.on('data', (d) => { out = (out + d).slice(-2000) })
    for (let i = 0; i < 50; i++) { await new Promise((r) => setTimeout(r, 200)); if (child.exitCode !== null) break; try { await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }); return } catch {} }
    throw new Error(`server.js did not answer on its PORT within 10 s${out ? `; it printed: ${out.replace(/\s+/g, ' ').slice(-400)}` : ''}`)
  }
  const down = () => new Promise((r) => { if (!child || child.exitCode !== null) return r(); child.once('exit', r); child.kill('SIGTERM'); setTimeout(() => { try { child.kill('SIGKILL') } catch {} r() }, 3000) })
  await up().catch(async (e) => { await down(); rmSync(data, { recursive: true, force: true }); throw e })
  return { url: `http://127.0.0.1:${port}/`, restart: async () => { await down(); await up(); return true }, stop: async () => { await down(); rmSync(data, { recursive: true, force: true }) }, said: () => out }
}
// One page check, in a fresh page in each engine: true, or the reason it is not. `strict`: console errors count too.
async function pageCheck(dir, fn, { strict = false, shot = null } = {}) {
  for (const engine of ENGINES) {
    let server = null
    try { server = await gameServer(dir) } catch (e) { return String(e.message).slice(0, 600) }
    const page = await (await getBrowser(engine)).newPage({ viewport: { width: 1280, height: 1000 } }), errors = []
    page.on('pageerror', (e) => errors.push(`script error: ${String(e.message).slice(0, 200)}`))
    if (strict) page.on('console', (m) => { if (m.type() === 'error') errors.push(`console error: ${m.text().slice(0, 200)}`) })
    try {
      await page.exposeFunction('__userClick', (s) => page.click(s, { timeout: 5000 }).then(() => true))
      await page.exposeFunction('__userType', (s, text) => page.fill(s, String(text), { timeout: 5000 }).then(() => true))
      await page.exposeFunction('__userDrag', (from, to) => page.dragAndDrop(from, to, { timeout: 8000 }).then(() => true))   // a real press, move and release (Nov 29: placing a building by dragging)
      await page.exposeFunction('__userHover', (sel) => page.hover(sel, { timeout: 5000 }).then(() => true))
      await page.exposeFunction('__userPress', (k) => page.keyboard.press(String(k)).then(() => true))
      await page.exposeFunction('__userWait', (ms) => new Promise((r) => setTimeout(() => r(true), Math.min(Number(ms) || 0, 20000))))
      await page.exposeFunction('__userRestart', () => server ? server.restart() : Promise.reject(new Error('this game has no server.js to restart')))
      await page.addInitScript(() => { window.user = { click: (s) => window.__userClick(s), type: (s, t) => window.__userType(s, t), fill: (s, t) => window.__userType(s, t), press: (k) => window.__userPress(k), drag: (from, to) => window.__userDrag(from, to), hover: (sel) => window.__userHover(sel), wait: (ms) => window.__userWait(ms), restartServer: () => window.__userRestart() } })
      await within(page.goto(server ? server.url : `file://${dir}/index.html`), 20000, 'load'); await page.waitForTimeout(300)
      if (fn) await within(fn(page), 90000, 'the check')
      if (shot && engine === 'chromium') await page.screenshot({ path: shot })
      if (errors.length) return `${engine === 'webkit' ? 'in Safari: ' : ''}${errors[0]}`
    } catch (e) {
      try { lastEvidence = await within(page.evaluate(() => { const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules].map((r) => r.cssText) } catch { return [] } }).join(' '); return `the page's body: ${(document.body ? document.body.outerHTML : '').replace(/\s+/g, ' ').slice(0, 4000)}\nits style rules: ${css.slice(0, 3000)}` }), 5000, 'evidence') } catch { lastEvidence = '' }
      return `${engine === 'webkit' ? 'in Safari: ' : ''}${String(e.message).split('\n')[0].slice(0, 300)}`
    } finally { try { await within(page.close(), 5000, 'close') } catch { try { await browsers[engine].close() } catch {} delete browsers[engine] }  if (server) await server.stop() }
  }
  return true
}

// A look starts past the sign-in page (night1: the lead looked 100 times and saw only the sign-in page).
// When the page shows a password box, a new name and password are typed and the sign-up button pressed.
async function signUpFirst(page) {
  try {
    const pw = page.locator('input[type=password]:visible').first(); if (!(await pw.count())) return ''
    const who = `looker${String(Date.now()).slice(-6)}`, fillIn = async () => { const name = page.locator('input:visible:not([type=password]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([type=range])').first(); if (await name.count()) await name.fill(who, { timeout: 3000 }); for (const box of await page.locator('input[type=password]:visible').all()) await box.fill('look-1234', { timeout: 3000 }) }
    const ups = () => page.locator('button:visible, input[type=submit]:visible, [role=button]:visible, a:visible').filter({ hasText: /sign\s*-?\s*up|register|create|join|new (town|game|account)/i })
    const press = async () => { const b = ups().last(); if (await b.count()) await b.click({ timeout: 3000 }); else await pw.press('Enter') }
    const two = (await ups().count()) > 1   // a tab and a button: the first press may only switch to the sign-up form
    await fillIn(); await press(); await page.waitForTimeout(1800)
    // a second press when the first only switched to the sign-up form: two sign-up buttons, or the password box now showing is empty
    const pw2 = page.locator('input[type=password]:visible').first(); if (await pw2.count() && (two || !(await pw2.inputValue().catch(() => 'x')))) { await fillIn(); await press(); await page.waitForTimeout(1800) }
    return (await pw.isVisible().catch(() => false)) ? `(the look signed up as "${who}" with password "look-1234"; the sign-in form is still on the page)\n` : `(signed up first as "${who}" with password "look-1234": this is the game after sign-in, on a new account)\n`
  } catch (e) { return `(the look tried to sign up first and could not: ${String(e.message).split('\n')[0].slice(0, 160)})\n` }
}

// A page test that never touches the sign-in form is run on a signed-up page (Nov 29, night2: tests of game features
// were written without a sign-up, opened on the sign-in screen and failed three tries running). A test that signs in itself is left alone.
const runTest = async (page, code) => { if (!/password|sign\s*-?\s*(up|in)|log\s*-?\s*in|register|auth/i.test(String(code))) { await page.waitForTimeout(800); await signUpFirst(page) } return page.evaluate(code) }

// ---------------------------------------------------------------- one try
const RULES = (job, adds) => `Rules:
1. Do only this job. Do not build what later jobs will build.
2. ${adds ? 'Only add tests; do not change or delete a test that is already there.' : 'Do not change or delete any test.'} If you think a test itself is wrong, do not bend the code to it: stop and say "TEST WRONG:" and why, in one line.
3. Everything that worked before must keep working.
4. No libraries (Node's built-in modules are fine: node:http, node:sqlite, node:crypto), no build step, no network beyond this machine. Write like the code already there.
5. If the game has a server, it is server.js at the root: it listens on process.env.PORT, keeps every file it writes under process.env.DATA_DIR, and serves the page at /. The tests start it themselves, on empty data.
6. If a character talks: only server.js may ask for the words, with a POST to process.env.TALK_URL, body { system, messages: [{ role: 'user' or 'assistant', content }] }, answer { reply }. A reply takes a few seconds and its words differ every time.`

const inPage = (job) => job.pageBlocks.length > 0   // the job has a test that is run in the page
function prompt(plan, job, checks, failed, node) {
  const judged = []
  if (node) judged.push(`- \`node --test\` must pass: every test in test/, the earlier jobs' and this one's.${job.nodeBlocks.length ? ` This job's test is already in ${[...new Set(job.nodeBlocks.map((x) => x.file))].join(', ')}.` : ''}`)
  if (checks.page?.[job.n]) judged.push('- The page is then opened in a browser by a script and checked as the job says under Test. A script error in the page fails it.')
  if (inPage(job)) judged.push("- A script opens index.html in a browser (a window 1280 wide and 1000 tall; what a test clicks by its place on the screen must be inside it without scrolling) and runs this job's test (the code under Test) in the page, and every earlier job's test again. A test that throws fails the job, and so does a script error in the page. In those tests `user.click`, `user.type` and `user.wait` are a real mouse, keyboard and clock. Run `check` in the shell to have this job's page test run in a real browser against your files as they are: it prints PASS or what failed.")
  return `You are building one job of a small city builder in one web page. Other jobs come before and after yours.

THE SPEC

${plan.spec}

${plan.conventions}

YOUR JOB

${job.body}

How it is judged, by a script, after you stop:
${judged.join('\n')}

${RULES(job, checks.addsTests?.includes(job.n))}
${failed ? `\nAn earlier try at this job was rejected by the script:\n${failed}\n` : ''}
${node ? 'Run \`node --test\` yourself before you stop. When it passes, stop' : 'When it is built, stop'} and say in one sentence what you built.`
}

// The test files as the script means them for this job: the game's own, plus this job's blocks appended.
function testsFor(job, checks) {
  const files = {}
  const dir = path.join(GAME, 'test')
  if (existsSync(dir)) for (const f of readdirSync(dir)) if (f.endsWith('.js')) files[`test/${f}`] = readFileSync(path.join(dir, f), 'utf8')
  // A test file must be able to run by itself: where the planner's code uses test() or assert without bringing
  // them in, the two lines every such file needs are put at its top (night1 lost job 3 three times to this).
  const head = (text) => { const need = []; if (/\btest\s*\(/.test(text) && !/\btest\b\s*[,}=]|\{\s*test\b|require\(['"]node:test['"]\)|from ['"]node:test['"]/.test(text)) need.push("const { test } = require('node:test');"); if (/\bassert\b/.test(text) && !/(const|let|var)\s+(\{[^}]*\bassert\b[^}]*\}|assert)\s*=|import\s+assert/.test(text)) need.push("const assert = require('node:assert');"); return need.length ? need.join('\n') + '\n' + text : text }
  const add = (file, code) => { files[file] = head((files[file] ? files[file].trimEnd() + '\n' : '') + code.trimEnd() + '\n') }
  for (const b of job.nodeBlocks) add(b.file, b.code)
  const extra = checks.tests?.[job.n]; if (extra) add(extra.file, extra.code)
  return files
}

// `check`, for the builder: its sandbox has no browser, but it may reach this machine's own loopback. The
// build answers there by running the job's page tests on the builder's files as they are.
let current = null, checkCalls = 0, checkPort = 0
function checkServer() {
  return new Promise((ok) => {
    const srv = createServer(async (req, res) => {
      checkCalls++
      let out = 'PASS'
      try {
        if (!current) out = 'no job is being built'
        else if (!current.job.pageBlocks.length) out = 'this job has no page test; run node --test'
        else for (const code of current.job.pageBlocks) { const r = await pageCheck(current.work, (page) => runTest(page, code)); if (r !== true) { out = `FAILED: ${r}`; break } }
      } catch (e) { out = `the check itself failed: ${String(e.message).slice(0, 200)}` }
      res.end(out + '\n')
    })
    srv.listen(0, '127.0.0.1', () => { checkPort = srv.address().port; ok(srv) })
  })
}

async function attempt(lib, token, plan, job, checks, n, failed) {
  const dir = path.join(RUNS, `job-${String(job.n).padStart(2, '0').replace('.', '_')}-try${n}`)
  rmSync(dir, { recursive: true, force: true })
  const run = lib.runFolders(dir), { work } = run
  cpSync(GAME, work, { recursive: true, filter: (s) => !s.includes('/.git') })
  const tests = testsFor(job, checks)
  for (const [f, c] of Object.entries(tests)) { mkdirSync(path.dirname(path.join(work, f)), { recursive: true }); writeFileSync(path.join(work, f), c) }
  writeFileSync(path.join(work, 'opencode.jsonc'), JSON.stringify(lib.opencodeConfig(BUILDER, { lean: true, steps: STEPS }), null, 2))
  writeFileSync(path.join(work, '.gitignore'), 'opencode.jsonc\n')
  writeFileSync(path.join(run.home, 'bin', 'check'), `#!/bin/sh\nexec /usr/bin/curl -s -m 150 http://127.0.0.1:${checkPort}/check\n`, { mode: 0o755 })
  current = { work, job }; checkCalls = 0
  sh('git init -q && git add -A && git -c user.name=b -c user.email=b@l commit -qm base && git tag base', work)
  const node = Object.keys(tests).length > 0
  const text = prompt(plan, job, checks, failed, node); writeFileSync(path.join(dir, 'prompt.txt'), text)
  const t0 = Date.now()
  let s
  try { s = await lib.runOpencode(run, text, { timeLimit: TIME, tokenLimit: Infinity, model: BUILDER, token, lean: true }) } catch (e) { s = { end: `harness error: ${e.message}`.slice(0, 160), requests: 0, tokens_out: 0, tools: 0, tool_errors: 0, final: '' } }
  const minutes = +((Date.now() - t0) / 60000).toFixed(1)
  // An edit to a test never counts: the script's tests go back. Job 15 may add to them, never change them.
  const notes = []
  for (const [f, c] of Object.entries(tests)) {
    const now = existsSync(path.join(work, f)) ? readFileSync(path.join(work, f), 'utf8') : ''
    if (now === c) continue
    if (checks.addsTests?.includes(job.n) && now.startsWith(c.trimEnd())) continue
    notes.push(`changed ${f}`); writeFileSync(path.join(work, f), c)
  }
  sh('git add -A', work)
  const files = sh('git diff --cached --name-only base', work).out.split('\n').filter(Boolean)
  const diff = sh('git diff --cached base', work).out; writeFileSync(path.join(dir, 'change.diff'), diff)
  // The judgment.
  let failure = null, t = { total: 0, pass: 0, exit: 0 }, out = ''
  if (node) { t = await lib.runTest(run, 'node', 'node --test 2>&1', 120000); out = readFileSync(path.join(dir, 'test-node.txt'), 'utf8') }
  if (node && (t.exit !== 0 || !t.total || t.pass !== t.total)) failure = `node --test: ${t.pass ?? 0} of ${t.total ?? 0} pass\n${(out.match(/^✖ .*$/gm) || []).slice(0, 6).join('\n')}\n${(out.match(/^\s+(Expected values|[+-] |.*(AssertionError|Error:).*)$/gm) || []).slice(0, 12).join('\n')}`.slice(0, 1500)
  if (!failure && checks.addsTests?.includes(job.n)) { const before = Number(journal().filter((j) => j.verdict === 'kept').at(-1)?.tests || 0); if (t.total < before + 4) failure = `job 15 must add edge tests: ${t.total} tests now, ${before} before` }
  if (!failure) for (const k of Object.keys(checks.page || {}).map(Number).filter((k) => k <= job.n).sort((a, b) => a - b)) {
    const r = await pageCheck(work, checks.page[k], { strict: k === 16 })
    if (r !== true) { failure = `page check of job ${k}${k === job.n ? '' : ' (an earlier job: it worked before this change)'}: ${r}`; break }
  }
  // The plan's own page tests: every earlier job's, then this one's, each in a fresh page.
  let checked = 0, evidence = ''
  if (!failure) for (const k of plan.jobs.filter((j) => j.n <= job.n && inPage(j))) for (const code of k.pageBlocks) {
    const r = await pageCheck(work, (page) => runTest(page, code)); checked++
    if (r !== true) { failure = `the test of job ${k.n} "${k.name}"${k.n === job.n ? '' : ' (an earlier job: it passed before this change)'} failed in the page: ${r}${/context was destroyed|navigation/i.test(String(r)) ? ' (the page reloaded or went to another address while the test ran, and a test stops when that happens: the page must stay one page, changing what it shows without a reload, a form post or a new address)' : ''}${k.n === job.n ? '' : `\nThat earlier test, which must keep passing as it is:\n${String(code).slice(0, 3500)}`}`; evidence = lastEvidence; break }
  }
  const asPerson = inPage(job) ? job.pageBlocks.some((b) => /\buser\.(click|type)\(/.test(b)) : !!checks.page?.[job.n]
  const said = String(s.final || '').slice(0, 600)
  return { dir, work, minutes, files, diffLines: diff.split('\n').filter((l) => /^[+-][^+-]/.test(l)).length, failure, said, tests: t.total + checked, notes, asPerson, evidence, checks: checkCalls,
    steps: s.requests, tools: s.tools, toolErrors: s.tool_errors, end: s.end, tokensOut: s.tokens_out, testWrong: /TEST WRONG/i.test(String(s.final || '')) }
}

// A planner's corrected test takes the place of the job's tests of that kind.
function applyFix(job, fix) {
  const f = typeof fix === 'string' ? { kind: 'page', code: fix } : fix
  if (f.kind === 'node') job.nodeBlocks = [{ file: job.nodeBlocks[0]?.file || job.testFile || 'test/job.test.js', code: f.code }]
  else job.pageBlocks = [f.code]
  job.blocks = [...job.nodeBlocks.map((x) => x.code), ...job.pageBlocks]
}

// ---------------------------------------------------------------- the planner's ruling
// Qwen and Inkmini do not fit in memory together: the big model is started for the one question and Ola's
// own model is put back before the next try.
const BM = path.join(repo, 'apps/activist-ai/ops/studio/big-model.sh')
// --rulings qwen: the big model is started for the one question and Ola's own model put back.
// --rulings inkmini: Ola's own model answers (already loaded, no swap), at --effort (default its server's own).
async function askPlanner(ask, effort = 'low') {
  const mini = args.rulings === 'inkmini', bm = (x) => spawnSync(BM, [x, ...(x === 'start' ? ['qwen'] : [])], { encoding: 'utf8' })
  let text = ''
  try {
    if (!mini && bm('start').status !== 0) throw new Error('the planner did not start')
    const key = readFileSync(path.join(homedir(), mini ? '.ola/model-key' : '.ola/bigmodel.key'), 'utf8').trim()
    const res = await fetch(`http://127.0.0.1:${mini ? 8080 : 8090}/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: mini ? 'inkling' : 'big', messages: [{ role: 'user', content: ask }], max_tokens: 40000, ...(mini ? (typeof args.effort === 'string' ? { reasoning_effort: args.effort } : {}) : { reasoning_effort: effort }) }), signal: AbortSignal.timeout(30 * 60000) })
    text = (await res.json()).choices?.[0]?.message?.content || ''
  } catch (e) { text = ''; log(`  the planner did not answer: ${String(e.message).slice(0, 120)}`) }
  if (!mini) bm('back')
  return text
}
const tried = (job, a) => `${job.body}

WHAT HAPPENED

The builder took ${a.steps} steps and ${a.minutes} min and stopped ${a.end === 'done' ? 'by itself' : `at a limit (${a.end})`}. The script reported:
${a.failure}

${a.evidence ? `WHAT THE PAGE HELD WHEN THE TEST FAILED (as the browser itself reports it: a color written #f4c95d reads back as rgb(244, 201, 93), an empty attribute may be missing)\n\n${a.evidence}\n\n` : ''}WHAT THE BUILDER SAID WHEN IT STOPPED

${a.said || '(nothing)'}`

async function diagnose(plan, job, a) {
  const t0 = Date.now(); let diff = ''
  try { diff = spawnSync('diff', ['-ruN', '--exclude=.git', '--exclude=node_modules', '--exclude=opencode.jsonc', '--exclude=art', GAME, a.work], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).stdout.slice(0, 24000) } catch {}
  const text = await askPlanner(`A small model is building a program one job at a time. A script runs each job's tests and throws away a change that fails. This try was thrown away. Find out why, so the next try does not repeat it.

THE SPEC

${plan.spec}

THE JOB, with its tests as the script runs them

${tried(job, a)}

THE CHANGE THE BUILDER MADE (a diff against the program as it stood; thrown away now)

${diff || '(no change at all)'}

Answer in at most six sentences, plain text: the exact cause (name the file, the function, the element or the value), then what the next try must do differently. The next try starts from the program as it stood, without this change, so say also what was right and should be done again. If the test itself cannot pass for a reason that is not the builder's, begin your answer with the words TEST WRONG and say what is wrong with it.`)
  return { text: String(text || '').trim().slice(0, 1500), seconds: Math.round((Date.now() - t0) / 1000) }
}

async function ruling(plan, job, a) {
  const t0 = Date.now()
  const text = await askPlanner(`You wrote the build plan below from this spec. A smaller model is building it one job at a time, and a script runs each job's tests. One job is in trouble; decide whether its test is wrong.

THE SPEC

${plan.spec}

THE JOB, with its tests as the script runs them now

${tried(job, a)}

Work the expected values out from the spec's own rules, and from what the page held. If a test contradicts the spec, expects something the job does not ask for, or cannot pass for a reason that is not the builder's, the test is wrong: correct it. If the tests are right, say what the builder must do.
Reply with JSON only, nothing before or after:
{"test": "wrong" or "right", "why": "one or two sentences", "fixed_test": "the whole corrected test, same form as the failing test above (only when wrong)", "hint": "one or two sentences for the builder (only when right)"}`)
  let out = { test: 'unknown', why: 'no ruling' }
  try { const m = text.match(/\{[^]*\}/); if (m) out = JSON.parse(m[0]) } catch {}
  return { ...out, seconds: Math.round((Date.now() - t0) / 1000) }
}

// A job the builder could not do in all its tries is cut into smaller ones by the planner (OLA-559): the
// same thing built in parts, numbered <n>.1, <n>.2 ..., each with its tests, in the plan's own format.
async function split(plan, job, a) {
  const t0 = Date.now()
  const text = await askPlanner(`You wrote the build plan below from this spec. One job was too much for the builder: it failed every try. Cut that job into smaller jobs.

THE BUILDER (measured on this machine): it passes 9 in 10 jobs that take 8 steps or fewer, 6 in 10 at 11 to 12 steps, and 1 in 10 over 20 steps. One function, one part of the page, one rule at a time.

THE SPEC

${plan.spec}

THE JOB THAT FAILED, with its tests

${tried(job, a)}

Write the smaller jobs that together build exactly what this job builds, in build order, numbered ${job.n}.1, ${job.n}.2 and so on. Every test of the failed job must end up in the part that makes it pass (corrected if it was wrong); a part with no test gets one. Same format as the job above:

### Job ${job.n}.1 — <name>
- **File:** ...
- **Depends on:** ...
- **Build:** ...
- **Test (node, test/<name>.test.js):** or **Test (page):**, each followed by its code block

Output only the jobs: start with "### Job ${job.n}.1" and end with the last test. No text before or after.`, 'medium')
  const parts = parsePlan(`# JOBS\n\n${text.slice(Math.max(0, text.search(/^### Job \d/m)))}`).jobs.filter((j) => Math.floor(j.n) === Math.floor(job.n) && j.n !== job.n && j.blocks.length)
  return { parts, text, seconds: Math.round((Date.now() - t0) / 1000) }
}

// ---------------------------------------------------------------- the build
async function build() {
  if (running()) { console.error(`a build is already running (pid ${readFileSync(PIDF, 'utf8')})`); process.exit(1) }
  for (const d of [ROOT, RUNS, SHOTS]) mkdirSync(d, { recursive: true })
  if (!existsSync(GAME)) { mkdirSync(GAME); writeFileSync(path.join(GAME, '.gitignore'), 'opencode.jsonc\n'); sh('git init -q && git add -A && git -c user.name=b -c user.email=b@l commit -qm "empty"', GAME) }
  rmSync(STOPF, { force: true }); writeFileSync(PIDF, String(process.pid))
  Object.assign(process.env, { GATEWAY_TOTAL_TIMEOUT_MS: '2400000', GATEWAY_FIRST_BYTE_TIMEOUT_MS: '1800000', GATEWAY_READ_TIMEOUT_MS: '600000' })
  const lib = await import(path.join(repo, 'apps/activist-ai/tickets/lib.mjs'))
  const plan = parsePlan(readFileSync(path.join(PLAN_DIR, 'plan.md'), 'utf8')), checks = existsSync(path.join(PLAN_DIR, 'checks.mjs')) ? await import(path.join(PLAN_DIR, 'checks.mjs')) : {}
  const fixes = existsSync(FIXES) ? JSON.parse(readFileSync(FIXES, 'utf8')) : {}
  for (const j of plan.jobs) if (fixes[j.n]) applyFix(j, fixes[j.n])
  const gw = sh(`${JSON.stringify(path.join(repo, 'apps/activist-ai/tickets/gateway.sh'))} ${BUILDER}`).out
  const gwPid = Number((gw.match(/gateway pid (\d+)/) || [])[1]) || null
  const finish = (why) => { log(`build ends: ${why}`); if (gwPid) { try { process.kill(gwPid) } catch {} } closeBrowsers(); rmSync(PIDF, { force: true }); setTimeout(() => process.exit(0), 2000).unref() }
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => { finish(`signal ${sig}`); process.exit(1) })
  for (const ev of ['uncaughtException', 'unhandledRejection']) process.on(ev, (e) => { finish(`crash: ${String(e && e.stack || e).split('\n').slice(0, 3).join(' ')}`); process.exit(3) })
  await new Promise((r) => setTimeout(r, 2500))
  await checkServer()
  const token = lib.gatewayToken()
  const kept = new Set(journal().filter((j) => j.verdict === 'kept').map((j) => j.job))
  const RULE = !!args.rulings
  const from = Number(args.from || 0)
  log(`build starts: ${plan.jobs.length} jobs, ${TRIES} tries each, ${STEPS} steps and ${TIME} s a try; ${gw.trim().split('\n').pop()}`)
  const SPLITS = path.join(ROOT, 'splits.json'), splits = existsSync(SPLITS) ? JSON.parse(readFileSync(SPLITS, 'utf8')) : {}
  const cut = (job, md) => { const parts = parsePlan(`# JOBS\n\n${md}`).jobs; const at = plan.jobs.indexOf(job); if (at >= 0 && parts.length) plan.jobs.splice(at, 1, ...parts); return parts }
  for (let again = true; again;) { again = false; for (const j of [...plan.jobs]) if (splits[j.n]) { cut(j, splits[j.n]); delete splits[j.n]; again = true } }
  const queue = [...plan.jobs]
  while (queue.length) {
    const job = queue.shift(); let last = null
    if (job.n < from || (!args.from && kept.has(job.n))) continue
    if (existsSync(STOPF)) return finish('stopped by hand')
    let failed = null, ok = false, ruled = false
    for (let n = 1; n <= TRIES && !ok; n++) {
      log(`job ${job.n} "${job.name}", try ${n}`)
      let a
      if (job.builds) a = await attempt(lib, token, plan, job, checks, n, failed)
      else { // a job that only verifies: the game as it is, its tests and its page checks
        const run = lib.runFolders(path.join(RUNS, `job-${String(job.n).padStart(2, '0')}-try${n}`)); cpSync(GAME, run.work, { recursive: true, filter: (s) => !s.includes('/.git') })
        const t = await lib.runTest(run, 'node', 'node --test 2>&1', 120000)
        let failure = t.exit !== 0 || t.pass !== t.total ? `node --test: ${t.pass} of ${t.total} pass` : null
        if (!failure && checks.page?.[job.n]) { const r = await pageCheck(run.work, checks.page[job.n], { strict: true }); if (r !== true) failure = `page check of job ${job.n}: ${r}` }
        a = { dir: run.dir, work: run.work, minutes: 0, files: [], diffLines: 0, failure, said: '', tests: t.total, notes: [], steps: 0, tools: 0, toolErrors: 0, end: 'no builder', tokensOut: 0, testWrong: false }
      }
      ok = !a.failure; last = a
      appendFileSync(JOURNAL, JSON.stringify({ at: stamp(), job: job.n, name: job.name, try: n, verdict: ok ? 'kept' : 'rejected', failure: a.failure, minutes: a.minutes, steps: a.steps, tools: a.tools, toolErrors: a.toolErrors, end: a.end,
        tokensOut: a.tokensOut, asPerson: !!a.asPerson, checkCalls: a.checks || 0, files: a.files, diffLines: a.diffLines, tests: a.tests, testWrong: a.testWrong, notes: a.notes, said: a.said, dir: a.dir }) + '\n')
      log(`  ${ok ? 'KEPT' : 'rejected'}: ${a.minutes} min, ${a.steps} steps, ${a.diffLines} lines changed, ${a.tests ?? 0} tests${a.testWrong ? ', the builder said TEST WRONG' : ''}${a.notes.length ? `, ${a.notes.join(', ')} (put back)` : ''}${ok ? '' : `\n  why: ${String(a.failure).split('\n')[0]}`}`)
      if (ok) {
        sh(`rsync -a --delete --exclude .git --exclude opencode.jsonc --exclude node_modules ${JSON.stringify(a.work + '/')} ${JSON.stringify(GAME + '/')}`)
        sh(`git add -A && git -c user.name=b -c user.email=b@l commit -qm ${JSON.stringify(`job ${job.n}: ${job.name}`)}`, GAME)
        await pageCheck(GAME, checks.demo || null, { shot: path.join(SHOTS, `job-${String(job.n).padStart(2, '0')}.png`) })
      } else {
        failed = a.failure
        // Before the second try someone reads what the builder changed and why it failed (Nov 29: until now the
        // next try got only the error; night1 lost 25 tries to one earlier test nobody diagnosed).
        if (RULE && n === 1 && n < TRIES && job.builds && !a.testWrong) {
          const d = await diagnose(plan, job, a)
          appendFileSync(JOURNAL, JSON.stringify({ at: stamp(), job: job.n, name: job.name, diagnosis: d.text, seconds: d.seconds }) + '\n')
          log(`  diagnosis (${d.seconds} s): ${d.text.replace(/\s+/g, ' ').slice(0, 240) || '(none)'}`)
          if (d.text) failed = `${failed}\nA reviewer read the rejected change and says: ${d.text}`
          if (/TEST WRONG/.test(d.text)) a.testWrong = true
        }
        // A disputed test, or a second rejection: the planner looks once per job (OLA-557).
        if (RULE && !ruled && (a.testWrong || n === 2) && n < TRIES) {
          ruled = true
          const r = await ruling(plan, job, a)
          appendFileSync(JOURNAL, JSON.stringify({ at: stamp(), job: job.n, name: job.name, ruling: r.test, why: r.why, hint: r.hint || null, fixed: !!r.fixed_test, seconds: r.seconds, asked: a.testWrong ? 'the builder said TEST WRONG' : 'two tries rejected' }) + '\n')
          log(`  the planner ruled (${r.seconds} s): the test is ${r.test}${r.why ? `: ${String(r.why).slice(0, 200)}` : ''}`)
          if (r.test === 'wrong' && r.fixed_test) { const fix = { kind: /^node --test/.test(a.failure) ? 'node' : 'page', code: r.fixed_test }; applyFix(job, fix); fixes[job.n] = fix; writeFileSync(FIXES, JSON.stringify(fixes, null, 2)); failed = `${failed}\nThe planner looked at this and corrected the test (it is under Test now in its corrected form): ${r.why || ''}` }
          else if (r.test === 'right') failed = `${failed}\nThe planner looked at this and says the test is right: ${r.why || ''} ${r.hint || ''}`
        }
      }
      if (existsSync(STOPF)) return finish('stopped by hand')
    }
    if (!ok && RULE && job.builds && String(job.n).split('.').length < 3) { // too much for the builder: the planner cuts it smaller, once per level
      const s = await split(plan, job, last)
      appendFileSync(JOURNAL, JSON.stringify({ at: stamp(), job: job.n, name: job.name, split: s.parts.map((p) => `${p.n} ${p.name}`), seconds: s.seconds }) + '\n')
      if (s.parts.length >= 2) {
        log(`  the planner cut job ${job.n} into ${s.parts.length} (${s.seconds} s): ${s.parts.map((p) => p.name).join(' | ').slice(0, 300)}`)
        const all = JSON.parse(existsSync(SPLITS) ? readFileSync(SPLITS, 'utf8') : '{}'); all[job.n] = s.text.slice(Math.max(0, s.text.search(/^### Job \d/m))); writeFileSync(SPLITS, JSON.stringify(all, null, 2))
        queue.unshift(...cut(job, all[job.n])); continue
      }
      log(`  the planner gave no usable split (${s.seconds} s)`)
    }
    if (!ok) { writeFileSync(path.join(ROOT, 'STOPPED.txt'), `job ${job.n} "${job.name}" failed ${TRIES} tries\n${failed}\n`); return finish(`job ${job.n} failed ${TRIES} tries; the game stands at the last kept job`) }
  }
  finish('every job kept')
}

function status() {
  if (!existsSync(JOURNAL)) return console.log(`no build yet in ${ROOT}`)
  const J = journal().filter((j) => j.verdict), R = journal().filter((j) => j.ruling), CUT = journal().filter((j) => j.split), plan = parsePlan(readFileSync(path.join(PLAN_DIR, 'plan.md'), 'utf8'))
  const kept = J.filter((j) => j.verdict === 'kept'), min = J.reduce((s, j) => s + j.minutes, 0)
  const walked = kept.filter((j) => j.asPerson).length
  console.log(walked ? `used as a person (real clicks, in Safari's engine and Chrome's): the tests of ${walked} kept job(s)` : 'NOT USED AS A PERSON: no kept test clicks the page with a real mouse. "Kept" means its tests passed, not that a person can use it.')
  console.log(`${running() ? 'RUNNING' : 'not running'} · ${kept.length} of ${plan.jobs.length} jobs kept · ${J.length} tries (${J.length - kept.length} rejected) · ${min.toFixed(0)} min of building`)
  const SP = path.join(ROOT, 'splits.json'), sp = existsSync(SP) ? JSON.parse(readFileSync(SP, 'utf8')) : {}
  for (let again = true; again;) { again = false; for (const j of [...plan.jobs]) if (sp[j.n]) { const parts = parsePlan(`# JOBS\n\n${sp[j.n]}`).jobs; plan.jobs.splice(plan.jobs.indexOf(j), 1, ...parts); delete sp[j.n]; again = true } }
  for (const c of CUT) console.log(`  job ${c.job} "${c.name}" was too much for the builder (${J.filter((j) => j.job === c.job).length} tries rejected); the planner cut it into ${c.split.length}`)
  for (const job of plan.jobs) {
    const t = J.filter((j) => j.job === job.n); if (!t.length) { console.log(`  ${String(job.n).padStart(2)} ${job.name}: not started`); continue }
    console.log(`  ${String(job.n).padStart(2)} ${job.name}: ${t.map((j) => `${j.verdict === 'kept' ? 'KEPT' : 'rejected'} (${j.minutes} min, ${j.steps} steps${j.testWrong ? ', said TEST WRONG' : ''})`).join(', ')}`)
    for (const r of R.filter((r) => r.job === job.n)) console.log(`       planner (${r.asked}): the test is ${r.ruling}${r.fixed ? ', corrected' : ''}: ${String(r.why || '').slice(0, 180)}`)
    for (const j of t.filter((j) => j.verdict !== 'kept')) console.log(`       try ${j.try}: ${String(j.failure).split('\n').slice(0, 2).join(' | ').slice(0, 220)}`)
  }
  if (existsSync(LOG)) console.log(readFileSync(LOG, 'utf8').trim().split('\n').slice(-2).join('\n'))
}

if (cmd === 'run') await build()
else if (cmd === 'status') status()
else if (cmd === 'stop') { writeFileSync(STOPF, ''); console.log('stops after the try in flight') }
else if (cmd === 'lookpage') { // what a person sees: build.mjs lookpage <folder> [shot.png] ['<page test run first, e.g. to sign in>'] prints the page's words, its controls and any errors
  let seen = '', note = ''
  const r = await pageCheck(path.resolve(process.argv[3]), async (page) => { await page.waitForTimeout(1500); const signed = await signUpFirst(page); let firstNote = ''; if (process.argv[5]) { try { await page.evaluate(process.argv[5]); await page.waitForTimeout(800) } catch (e) { firstNote = `(your page test, run before the look, threw: ${String(e.message).split('\n')[0].slice(0, 200)})\n` } } note = signed + firstNote; seen = await page.evaluate(() => { const vis = (e) => { const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden' && e.getClientRects().length > 0 }; const ctl = [...document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]')].filter(vis).slice(0, 60).map((e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.type ? `[${e.type}]` : ''} "${(e.innerText || e.placeholder || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 40)}"`); return `TITLE: ${document.title}\nWORDS ON THE PAGE: ${(document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 2500)}\nCONTROLS A PERSON CAN SEE: ${ctl.join(' | ') || '(none)'}\nSIZE: page ${document.documentElement.scrollWidth}x${document.documentElement.scrollHeight} in a 1280x1000 window; ${document.images.length} pictures, ${[...document.images].filter((i) => !i.naturalWidth).length} of them broken; ${document.querySelectorAll('canvas').length} canvas` }) }, { strict: true, shot: process.argv[4] || null })
  console.log(note + (seen || '(the page could not be read)')); console.log(r === true ? 'ERRORS: none, in both engines' : `PROBLEM: ${r}`); closeBrowsers(); process.exit(0)
}
else if (cmd === 'trypage') { // run one page test against a folder: build.mjs trypage <folder> '<expression>'
  const r = await pageCheck(path.resolve(process.argv[3]), (page) => runTest(page, process.argv[4])); console.log(r === true ? 'passed in both engines' : `FAILED: ${r}`); closeBrowsers(); process.exit(r === true ? 0 : 1)
}
else if (cmd === 'trycheck') { // can a sandboxed builder reach `check`? one try
  const lib = await import(path.join(repo, 'apps/activist-ai/tickets/lib.mjs')); await checkServer()
  const run = lib.runFolders(path.join(ROOT, 'runs', 'trycheck')); writeFileSync(path.join(run.home, 'bin', 'check'), `#!/bin/sh\nexec /usr/bin/curl -s -m 20 http://127.0.0.1:${checkPort}/check\n`, { mode: 0o755 })
  await lib.runTest(run, 'check', 'check 2>&1', 30000); console.log('the sandboxed builder got:', readFileSync(path.join(run.dir, 'test-check.txt'), 'utf8').trim() || '(nothing)'); closeBrowsers(); process.exit(0)
}
else if (cmd === 'plan') { const p = parsePlan(readFileSync(path.join(PLAN_DIR, 'plan.md'), 'utf8')); for (const j of p.jobs) console.log(j.n, j.name, '|', j.file, '| node tests', j.nodeBlocks.length, '| page tests', j.pageBlocks.length, j.pageBlocks.some((b) => /\buser\./.test(b)) ? '(as a person)' : '', '| builds', j.builds) }
else console.log('usage: build.mjs run|status|stop|plan [--plan pocket-metro]')
