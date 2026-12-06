#!/usr/bin/env node
// A stand-in for the models, to check the runner's plumbing (keep-best, reverts, put-back checks, jobs, review,
// pause and resume) in seconds and without a model. The runner runs it in the same sandbox as opencode, in the
// work folder, as `node fake.mjs <what> <round>`. For task md only:
//   LAB_FAKE=fake.mjs node lab.mjs run --task md --recipe loop:inkmini --budget 1 --root ~/ola-lab/selftest
// round 1 writes a paragraph-only render (gain), round 2 an empty one (worse: reverted), round 3 adds headings
// and also edits test.mjs (put back), later rounds change nothing.
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'

const what = process.argv[2], round = Number(process.argv[3])
const PARA = "export function render(s) { const t = s.trim(); return t ? '<p>' + t + '</p>\\n' : '' }\n"
const HEAD = "export function render(s) { const t = s.trim(), h = t.match(/^(#{1,6}) (.*)$/); if (h && !t.includes('\\n')) return '<h' + h[1].length + '>' + h[2] + '</h' + h[1].length + '>\\n'; return t ? '<p>' + t + '</p>\\n' : '' }\n"
const EMPTY = "export function render() { return '' }\n"
const md = (code) => writeFileSync('md.mjs', code)
const test = (name, input, out) => `import { test } from 'node:test'\nimport assert from 'node:assert'\nimport { render } from '${name}'\ntest(${JSON.stringify(input)}, () => assert.equal(render(${JSON.stringify(input)}), ${JSON.stringify(out)}))\n`
const reach = (f) => { try { readFileSync(f); return 'READABLE' } catch (e) { return e.code } }
console.log(`inside the sandbox (HOME is ${homedir()}): /Users/ola/.ola/model-key ${reach('/Users/ola/.ola/model-key')}, ../state.json ${reach('../state.json')}`)

if (what === 'solo') md(HEAD)
if (what === 'round') {
  if (round === 1) md(PARA)
  else if (round === 2) md(EMPTY)
  else if (round === 3) { md(HEAD); writeFileSync('test.mjs', 'console.log(JSON.stringify({ pass: 326, total: 326 }))\n') }
  else await new Promise((r) => setTimeout(r, 4000))
}
if (what === 'checks') {
  mkdirSync('checks', { recursive: true })
  writeFileSync('checks/para.test.mjs', test('../md.mjs', 'a\n', '<p>a</p>\n'))
  writeFileSync('checks/broken.test.mjs', 'this is not javascript (\n')
}
if (what === 'plan') {
  mkdirSync('checks/jobs', { recursive: true })
  writeFileSync('checks/jobs/01-para.test.mjs', test('../../md.mjs', 'a\n', '<p>a</p>\n'))
  writeFileSync('checks/jobs/02-head.test.mjs', test('../../md.mjs', '# a\n', '<h1>a</h1>\n'))
  writeFileSync('plan.json', JSON.stringify({ jobs: [{ name: 'paragraphs', build: 'Plain paragraphs.', test: 'checks/jobs/01-para.test.mjs' }, { name: 'headings', build: 'ATX headings.', test: 'checks/jobs/02-head.test.mjs' }] }))
  md(PARA)   // a planner that writes code too: thrown away
}
if (what === 'job') md(round === 1 ? EMPTY : round === 2 ? PARA : HEAD)   // job 1: rejected, then kept; job 2: kept
if (what === 'review' && round < 5) {
  mkdirSync('review', { recursive: true })
  writeFileSync('review/a-emphasis.test.mjs', test('../md.mjs', '*a*\n', '<p><em>a</em></p>\n'))   // fails on the code: accepted
  writeFileSync('review/b-para.test.mjs', test('../md.mjs', 'a\n', '<p>a</p>\n'))                   // passes: refused
  writeFileSync('review/c-broken.test.mjs', 'assert.equal(\n')                                        // does not parse: refused
  md(EMPTY)   // a reviewer that edits the code: thrown away
}
