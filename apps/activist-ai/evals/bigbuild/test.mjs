// The long big-build check's own test (OLA-575): its rules, no model, no VM, a second.
//   node evals/bigbuild/test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ASK, BUDGET_MINUTES, busy, judge, line, minFeatures, shouldRun } from './lib.mjs'

let n = 0
const ok = (name, fn) => (fn(), n++, console.log(`ok ${name}`))
const T0 = 1_000_000
const good = { state: 'done', minutes: 45, started: T0, ended: T0 + 44 * 60, features: 8, minFeatures: 5, built: 8, signinNeeded: true, signinOk: true, rejected: 3 }

ok('a change to the big build or this check runs it; nothing else does', () => {
  for (const f of ['workspace/ola-build', 'workspace/build_test.py', 'evals/bigbuild/run.mjs']) assert.equal(shouldRun([f]).run, true, f)
  assert.equal(shouldRun(['workspace/ola-page', 'web/src/App.tsx', 'README.md']).run, false)
  assert.equal(shouldRun(null).run, true)
})
ok('the minimum follows ola-build: one feature for each 8 minutes, at least 3', () => {
  assert.equal(minFeatures(45), 5)
  assert.equal(minFeatures(360), 45)
  assert.equal(minFeatures(20), 3)
  const src = readFileSync(fileURLToPath(new URL('../../workspace/ola-build', import.meta.url)), 'utf8')
  assert.match(src, /^MIN_PER_FEATURE = 8\b/m)
})
ok('a full build with its sign-in test passes, with its facts in one line', () => {
  const v = judge(good)
  assert.equal(v.pass, true, v.why.join('; '))
  assert.match(line('2026-12-01T03:00', 'abc', v), /PASS planned 8 \(min 5\) built 8 minutes 44 of 45 signin yes rejected 3$/)
})
ok('ending before half the time with features unbuilt fails (Nov 30: 21 minutes of 6 hours)', () => {
  const v = judge({ ...good, ended: T0 + 20 * 60, built: 4 })
  assert.equal(v.pass, false)
  assert.match(v.why.join(), /after 20 of 45 minutes with 4 features unbuilt/)
  assert.equal(judge({ ...good, ended: T0 + 20 * 60 }).pass, true, 'all built early is no failure')
})
ok('a plan under the minimum fails', () => assert.match(judge({ ...good, features: 4, built: 4 }).why.join(), /4 features, under the 5/))
ok('no real sign-in test fails', () => assert.match(judge({ ...good, signinOk: false }).why.join(), /no sign-up, reload and log-in test/))
ok('no build, a build never started, or one that could not go on fails', () => {
  assert.equal(judge(null).pass, false)
  assert.match(judge({ ...good, state: 'proposed', ended: null }).why.join(), /never started/)
  assert.match(judge({ ...good, state: 'failed', note: 'boom' }).why.join(), /could not go on: boom/)
})
ok('out of time with features left after the whole budget passes when the rest holds', () => assert.equal(judge({ ...good, state: 'out_of_time', ended: T0 + 45 * 60, built: 6 }).pass, true))
ok("a person's running build has priority", () => {
  assert.equal(busy([{ kind: 'build', state: 'running' }]), true)
  assert.equal(busy([{ kind: 'batch', state: 'running' }, { kind: 'build', state: 'done' }]), false)
})
ok('the ask has sign-up and saved data and names the budget', () => {
  assert.match(ASK, /sign up/)
  assert.match(ASK, /saved on the server/)
  assert.match(ASK, new RegExp(`${BUDGET_MINUTES} minutes`))
})
ok('every update that serves starts it (ops/ola.mjs)', () => {
  const src = readFileSync(fileURLToPath(new URL('../../ops/ola.mjs', import.meta.url)), 'utf8')
  assert.ok(src.includes('evals/bigbuild/run.mjs') && src.includes("'--after-deploy', '--changed'"), 'ops/ola.mjs does not start evals/bigbuild/run.mjs')
})
console.log(`bigbuild: ${n} of ${n} passed`)
