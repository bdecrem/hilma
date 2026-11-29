#!/usr/bin/env node
// Three tries and one round of feedback (OLA-520). Bart, Nov 27: "send our first test issue with the
// tests to 3 inkmini agents and run the full loop".
//   Round 1: three runs of one model on one case at once, each in its own copy of the code.
//   A try that passes every test is the fix: stop.
//   Else pick the best try (most tests passing, none broken that passed on the untouched code, tie:
//   the smaller change); none better than the untouched code: start from the untouched code.
//   Round 2: three fresh runs seeded with that code and the failing tests' output, "fix exactly what
//   these tests report, change nothing else". Then stop, pass or not.
// No judge model, no lessons, no queue. The Studio's memory is written to <out>/memory.txt each minute.
//   apps/activist-ai/tickets/gateway.sh studio-inkling-2-mini   (first)
//   node apps/activist-ai/tickets/three.mjs --model studio-inkling-2-mini --case ola-337-deepseek [--time 1500] [--max-usd 1] [--steps 120]
//   node apps/activist-ai/tickets/three.mjs --model studio-inkling-2-mini --case-file apps/activist-ai/tickets/given/<id>.json
import { writeFileSync, readFileSync, appendFileSync, symlinkSync, existsSync } from 'node:fs'
import path from 'node:path'
import { here, repo, root, nmRoot, nmOla, MODELS, sh, q, runFolders, opencodeConfig, runOpencode, runTest, gatewayToken, LEAN } from './lib.mjs'

// The picking rule (unit-tested in three.test.mjs). tries: [{ pass, failed: Set|array of names, size }];
// base: the untouched code's { pass, failed }. Returns the index of the try to build on, or -1 (untouched).
export function pick(tries, base) {
  const baseFailed = new Set(base.failed)
  let best = -1
  tries.forEach((t, i) => {
    if (!(t.pass > base.pass)) return
    if ([...t.failed].some((n) => !baseFailed.has(n))) return // broke a test that passed before
    const b = tries[best]
    if (best < 0 || t.pass > b.pass || (t.pass === b.pass && t.size < b.size)) best = i
  })
  return best
}

// Top-level ✔ / ✖ lines of node:test's spec output, and the "failing tests" block trimmed for a reader.
export function parseTests(out, limit = 4000) {
  const head = out.split('\nℹ tests ')[0]
  const failed = [...head.matchAll(/^✖ (.*?)(?: \([\d.]+ms\))?$/gm)].map((m) => m[1])
  const block = out.includes('✖ failing tests:') ? out.slice(out.indexOf('✖ failing tests:')) : ''
  const report = block.split('\n').filter((l) => !/^\s+at /.test(l)).join('\n').trim().slice(0, limit)
  return { failed, report }
}

// How a try ended, in words (OLA-520, Nov 27: on the first run every round-1 try "ended done" at the step cap
// with no edit, and every round-2 try "model_error" was the connection's weekly allowance).
export function whyEnded(t, cap, events = '') {
  if (/insufficient_quota|allowance of/.test(events) && t.end !== 'done') return 'cut off: the model connection\'s allowance is used up'
  if (t.end === 'done' && t.requests >= cap && !t.size) return `stopped at the ${cap}-step cap with no edit`
  if (t.end === 'done' && !t.size) return 'stopped with no edit'
  return t.end
}

// What a seeded second round is told about the held-back tests (written by the test's author, never shown
// to the model that fixes): how many fail and of which kind, never the examples themselves.
// h: { pass, total, bug, stays } (failing tests by the start of their name).
export function heldNote(h) {
  if (!h || h.pass === h.total) return ''
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`
  const kinds = [h.bug ? `${n(h.bug, 'other example of the same bug still goes', 'other examples of the same bug still go')} wrong (the change is too narrow: it fits the test's examples, not the cause)` : '',
    h.stays ? `${n(h.stays, 'thing that must stay as it is today now comes', 'things that must stay as they are today now come')} out differently (the change is too broad)` : ''].filter(Boolean)
  return `Examples you cannot see were run as well, and ${h.total - h.pass} of ${h.total} of those checks fail${kinds.length ? `: ${kinds.join('; and ')}` : ''}. Rework the change so that it follows from the cause.\n\n`
}

// A test command that ends badly while reporting no failing test (a crash before any test ran) counts as one failure.
export const tally = (r) => ({ pass: r.pass || 0, total: (r.total || 0) + (r.exit !== 0 && (r.total || 0) === (r.pass || 0) ? 1 : 0) })

if (import.meta.url === `file://${process.argv[1]}`) await main()

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => {
    if (x.startsWith('--')) a.push([x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true])
    return a
  }, []))
  // --case-file: one case kept apart from cases.json (trial.mjs runs every case there), whose given tests
  // live in the folder its giveDir names (tests written for a bug that is still open are on no commit).
  const model = args.model, c = args['case-file'] ? JSON.parse(readFileSync(path.resolve(args['case-file']), 'utf8'))
    : JSON.parse(readFileSync(path.join(here, 'cases.json'), 'utf8')).find((x) => x.id === args.case)
  const put = (work) => { for (const f of c.give) {
    sh(`mkdir -p ${q(path.dirname(path.join(work, f)))}`)
    sh(c.giveDir ? `cp ${q(path.join(here, c.giveDir, f))} ${q(path.join(work, f))}` : `git -C ${q(repo)} show ${c.commit}:${f} > ${q(path.join(work, f))}`)
  } }
  // Held-back tests (c.hold, c.holdTests): in the folder only while a finished try is scored.
  const hold = c?.hold || [], holdTests = c?.holdTests || []
  const RULES = readFileSync(path.join(here, 'brief-fix.md'), 'utf8').trim()
  if (!MODELS[model] || !c) { console.error('--model <models.json name> --case <cases.json id>'); process.exit(2) }
  const timeLimit = Number(args.time || 1500), N = 3
  // A priced model (OpenRouter, Together) stops each try at --max-usd (default $1); the Studio's own models cost nothing.
  const steps = args.steps ? Number(args.steps) : null // the step cap, LEAN's 60 unless given
  const usdLimit = MODELS[model].in > 0 ? Number(args['max-usd'] || 1) : Infinity
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const out = path.join(root, 'three', `${c.id}-${stamp}`)
  const token = gatewayToken()
  const log = (m) => { console.log(m); appendFileSync(path.join(out, 'log.txt'), m + '\n') }

  function prepare(name, seedDiff) {
    const run = runFolders(path.join(out, name)), { work } = run
    sh(`git -C ${q(repo)} archive ${c.base || `${c.commit}^`} -- ${c.paths.map((x) => `'${x}'`).join(' ')} | tar -x -C ${q(work)}`)
    put(work)
    symlinkSync(nmRoot, path.join(work, 'node_modules'))
    if (existsSync(path.join(work, 'apps/activist-ai'))) symlinkSync(nmOla, path.join(work, 'apps/activist-ai/node_modules'))
    writeFileSync(path.join(work, '.gitignore'), 'node_modules\n', { flag: 'a' })
    writeFileSync(path.join(work, 'opencode.jsonc'), JSON.stringify(opencodeConfig(model, { lean: true, steps }), null, 2))
    sh('git init -q && git add -A && git commit -qm base && git tag config', work)
    if (seedDiff) { writeFileSync(path.join(run.dir, 'seed.diff'), seedDiff); sh('git apply --whitespace=nowarn ../seed.diff && git add -A && git commit -qm seed', work) }
    return run
  }

  // Tests on a run: the given tests put back first (an edit to one never counts), then each case test.
  async function score(run) {
    put(run.work)
    let pass = 0, total = 0, failed = [], report = ''
    for (const t of c.tests) {
      const r = await runTest(run, t.name, t.cmd)
      const p = parseTests(readFileSync(path.join(run.dir, `test-${t.name}.txt`), 'utf8'))
      const y = tally(r); pass += y.pass; total += y.total; failed.push(...p.failed.map((n) => `${t.name}: ${n}`)); report += p.report + '\n'
    }
    const shown = { pass, total }
    // The change against the untouched code, the given tests left out.
    const diff = sh(`git add -A >/dev/null 2>&1; git diff --cached config -- . ${c.give.map((f) => `':!${f}'`).join(' ')}`, run.work)
    writeFileSync(path.join(run.dir, 'change.diff'), diff)
    const size = diff.split('\n').filter((l) => /^[+-](?![+-]{2} )/.test(l)).length
    // The held-back tests, after the change is recorded: put in, run, taken out again.
    let held = null
    if (holdTests.length) {
      held = { pass: 0, total: 0, bug: 0, stays: 0 }
      for (const f of hold) sh(`mkdir -p ${q(path.dirname(path.join(run.work, f)))} && cp ${q(path.join(here, c.giveDir, f))} ${q(path.join(run.work, f))}`)
      for (const t of holdTests) {
        const y = tally(await runTest(run, t.name, t.cmd))
        const p = parseTests(readFileSync(path.join(run.dir, `test-${t.name}.txt`), 'utf8'))
        held.pass += y.pass; held.total += y.total
        for (const n of p.failed) { if (/^stays\b/i.test(n)) held.stays++; else if (/^bug\b/i.test(n)) held.bug++; failed.push(`${t.name}: ${n}`) }
      }
      for (const f of hold) sh(`rm -f ${q(path.join(run.work, f))}`)
      pass += held.pass; total += held.total
    }
    return { pass, total, shown, held, failed, report: report.trim().slice(0, 4000), size, diff }
  }

  const cmds = c.tests.map((t) => t.cmd).join('; ')
  const unseen = holdTests.length ? ' When you are done, other examples of the same bug that you cannot see are run as well, and so are checks that what works today still works.' : ''
  const ask = (seeded, report, held) => seeded === null
    ? `${c.request}\n\nFix the bug this ticket describes: its cause, for every case of that kind, not only the examples in the ticket and the test. ` +
      `A test is in place (${c.give.join(', ')}); it shows some examples.${unseen}\n\n${RULES}\n\n` +
      `Run the tests yourself: ${cmds}. ${LEAN.reading} Work only in this folder. When it is done, commit your change with git and say in two sentences what you changed and why that was the cause.`
    : `${c.request}\n\n${seeded ? 'Work on this ticket has started: the change so far is committed in this folder. ' : ''}` +
      (report ? `These tests still fail (${cmds}):\n\n${report}\n\nFix what these tests report. ` : `The tests you can see pass (${cmds}). `) + `${seeded ? heldNote(held) : ''}\n\n${RULES}\n\n` +
      `Do not change ${c.give.join(', ')}. ${LEAN.reading} Work only in this folder. When it is right, commit with git and say in one sentence what you changed.`

  async function round(r, seedDiff, text) {
    log(`round ${r}: ${N} tries at once, ${timeLimit / 60} min each`)
    return Promise.all(Array.from({ length: N }, async (_, i) => {
      const run = prepare(`r${r}-try${i + 1}`, seedDiff), t0 = Date.now()
      const s = await runOpencode(run, text, { timeLimit, tokenLimit: Infinity, usdLimit, model, token, lean: true })
      const res = { round: r, try: i + 1, end: s.end, requests: s.requests, minutes: +((Date.now() - t0) / 60000).toFixed(1), final: (s.final || '').slice(0, 500), ...(await score(run)) }
      res.why = whyEnded(res, steps || LEAN.config.agents.build.steps, readFileSync(path.join(run.dir, 'events.jsonl'), 'utf8'))
      log(`  round ${r} try ${i + 1}: ${res.pass}/${res.total}${res.held ? ` (shown ${res.shown.pass}/${res.shown.total}, held back ${res.held.pass}/${res.held.total})` : ''}, ${res.minutes} min, ${res.why}, change ${res.size} lines`)
      return res
    }))
  }

  sh(`mkdir -p ${q(out)}`)
  const mem = () => { try { appendFileSync(path.join(out, 'memory.txt'), `${new Date().toISOString()} ${sh('top -l 1 -n 0 | grep PhysMem').trim()}\n`) } catch {} }
  mem(); const memTimer = setInterval(mem, 60000)

  const base = await score(prepare('untouched', null))
  log(`untouched code: ${base.pass}/${base.total}`)
  const rows = []
  const done = (line) => { clearInterval(memTimer); mem(); writeFileSync(path.join(out, 'result.json'), JSON.stringify({ case: c.id, model, base: { pass: base.pass, total: base.total }, tries: rows.map(({ diff, ...x }) => x), line }, null, 2)); log(line); process.exit(0) }
  const win = (rs) => rs.filter((t) => t.total > 0 && t.pass === t.total).sort((a, b) => a.size - b.size)[0]
  const best = (rs) => Math.max(...rs.map((t) => t.pass))

  const r1 = await round(1, null, ask(null)); rows.push(...r1)
  if (win(r1)) { const w = win(r1); done(`fixed: round 1, try ${w.try}, ${w.size} changed lines (${path.join(out, `r1-try${w.try}`, 'change.diff')})`) }
  const k = pick(r1, base)
  const seed = k >= 0 ? r1[k] : null
  log(k >= 0 ? `round 2 starts from try ${k + 1} (${seed.pass}/${seed.total}, ${seed.size} lines)` : `no try beat the untouched code (${base.pass}): round 2 starts from the untouched code`)
  const r2 = await round(2, seed ? seed.diff : null, ask(!!seed, (seed || base).report, seed?.held)); rows.push(...r2)
  if (win(r2)) { const w = win(r2); done(`fixed: round 2 (from ${seed ? `try ${k + 1}` : 'the untouched code'}), try ${w.try}, ${w.size} changed lines (${path.join(out, `r2-try${w.try}`, 'change.diff')})`) }
  const cut = r2.every((t) => /allowance|quota/.test(t.why))
  done(`not fixed: best ${best(r1)}/${base.total} in round 1; ${cut ? 'round 2 cut off by the model connection\'s allowance, not measured' : `${best(r2)}/${base.total} in round 2`} (from ${seed ? `try ${k + 1}` : 'the untouched code'})`)
}
