#!/usr/bin/env node
// Runs the CommonMark examples in tests.json against render() from md.mjs and compares the HTML exactly.
//
//   node test.mjs                       every example
//   node test.mjs --section "Tabs"      only the sections whose name contains this text (may be given more than once)
//
// Prints how many pass in each section, the first 15 failures, and on its last line {"pass":n,"total":m}.
// Each example has a time limit (2 s): a render() that never returns on one example fails that example
// and the others still run.
import { Worker } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const argv = process.argv.slice(2)
const opts = (name) => argv.flatMap((a, i) => (a === name && argv[i + 1] != null ? [argv[i + 1]] : []))
const FILE = path.resolve(opts('--file')[0] || path.join(here, 'md.mjs'))
const TESTS_ARG = opts('--tests')[0] || path.join(here, 'tests.json')   // "-": read from stdin (the hidden judge pipes its examples in)
const TESTS = TESTS_ARG === '-' ? 'tests.json' : path.resolve(TESTS_ARG)
const JSON_ONLY = argv.includes('--json')
const sections = opts('--section').map((s) => s.toLowerCase())
const LIMIT_MS = 2000, LOAD_MS = 10000, MAX_HUNG = 10, SHOW = 15, CUT = 240

const readStdin = async () => { let t = ''; for await (const c of process.stdin) t += c; return t }
const all = JSON.parse(TESTS_ARG === '-' ? await readStdin() : readFileSync(TESTS, 'utf8'))
const list = sections.length ? all.filter((e) => sections.some((s) => e.section.toLowerCase().includes(s))) : all

// The worker: loads md.mjs, then renders one example per message. Its own prints are not shown.
const WORKER = `
const { parentPort, workerData } = require('node:worker_threads')
let render = null
parentPort.on('message', async (msg) => {
  if (msg.load) {
    try {
      const m = await import(workerData.url)
      render = typeof m.render === 'function' ? m.render : typeof m.default?.render === 'function' ? m.default.render : typeof m.default === 'function' ? m.default : null
      if (!render) throw new Error('md.mjs has no export named render')
      parentPort.postMessage({ loaded: true })
    } catch (e) { parentPort.postMessage({ loadError: String((e && e.stack) || e).split('\\n').slice(0, 4).join('\\n') }) }
    return
  }
  try {
    let got = render(msg.markdown)
    if (got && typeof got.then === 'function') got = await got
    parentPort.postMessage({ k: msg.k, got: typeof got === 'string' ? got : String(got) })
  } catch (e) { parentPort.postMessage({ k: msg.k, error: String((e && e.message) || e).slice(0, 300) }) }
})
`

function startWorker() {
  return new Worker(WORKER, { eval: true, workerData: { url: pathToFileURL(FILE).href }, stdout: true, stderr: true, resourceLimits: { maxOldGenerationSizeMb: 512 } })
}

// One request to the worker, with a time limit. Resolves to its answer, or { timeout } or { crash }.
function ask(w, msg, ms) {
  return new Promise((resolve) => {
    const done = (r) => { clearTimeout(t); w.off('message', onMsg); w.off('error', onErr); w.off('exit', onExit); resolve(r) }
    const onMsg = (m) => done(m), onErr = (e) => done({ crash: String((e && e.message) || e).slice(0, 200) }), onExit = () => done({ crash: 'the worker stopped' })
    const t = setTimeout(() => done({ timeout: true }), ms)
    w.on('message', onMsg); w.on('error', onErr); w.on('exit', onExit)
    w.postMessage(msg)
  })
}
const stop = (w) => Promise.race([w.terminate().catch(() => {}), new Promise((r) => setTimeout(r, 1000))])

async function load() {
  const w = startWorker()
  w.stdout.resume(); w.stderr.resume()
  const r = await ask(w, { load: true }, LOAD_MS)
  if (r.loaded) return { w }
  await stop(w)
  return { error: r.loadError || (r.timeout ? 'md.mjs took more than 10 s to load' : `md.mjs could not be loaded: ${r.crash}`) }
}

const results = []
let loadError = null, hung = 0
let cur = await load()
if (cur.error) loadError = cur.error
for (let k = 0; k < list.length; k++) {
  const e = list[k]
  if (loadError) { results.push({ e, pass: false, why: 'md.mjs did not load' }); continue }
  if (hung >= MAX_HUNG) { results.push({ e, pass: false, why: `not run: ${MAX_HUNG} examples already took more than 2 s` }); continue }
  if (!cur.w) { cur = await load(); if (cur.error) { results.push({ e, pass: false, why: cur.error }); cur = {}; continue } }
  const r = await ask(cur.w, { k, markdown: e.markdown }, LIMIT_MS)
  if (r.timeout || r.crash) {
    if (r.timeout) hung++
    results.push({ e, pass: false, why: r.timeout ? 'took more than 2 s (stopped)' : `crashed: ${r.crash}` })
    await stop(cur.w); cur = {}
    continue
  }
  if ('error' in r) results.push({ e, pass: false, why: `threw: ${r.error}` })
  else results.push({ e, pass: r.got === e.html, got: r.got })
}
if (cur.w) await stop(cur.w)

const pass = results.filter((r) => r.pass).length, total = results.length
const bySection = new Map()
for (const r of results) { const s = bySection.get(r.e.section) || [0, 0]; s[0] += r.pass ? 1 : 0; s[1]++; bySection.set(r.e.section, s) }

if (JSON_ONLY) {
  console.log(JSON.stringify({ pass, total, sections: Object.fromEntries(bySection), hung, ...(loadError ? { load: loadError.slice(0, 400) } : {}) }))
  process.exit(0)
}
const cut = (s) => { const j = JSON.stringify(s); return j.length > CUT ? j.slice(0, CUT) + '…' : j }
console.log(`CommonMark examples from ${path.basename(TESTS)} against ${path.basename(FILE)}: ${pass} of ${total} pass${sections.length ? ` (sections matching ${opts('--section').map((s) => JSON.stringify(s)).join(', ')})` : ''}`)
if (loadError) console.log(`\n${path.basename(FILE)} did not load:\n${loadError}\n`)
for (const [name, [p, t]] of bySection) console.log(`  ${(name + ' ').padEnd(40, '.')} ${p}/${t}`)
const failed = results.filter((r) => !r.pass)
if (failed.length && !loadError) {
  console.log(`\nThe first ${Math.min(SHOW, failed.length)} of ${failed.length} failures:`)
  for (const r of failed.slice(0, SHOW)) {
    console.log(`--- example ${r.e.example} (${r.e.section})`)
    console.log(`markdown: ${cut(r.e.markdown)}`)
    console.log(`expected: ${cut(r.e.html)}`)
    console.log(r.why ? `got:      ${r.why}` : `got:      ${cut(r.got)}`)
  }
}
if (hung) console.log(`\n${hung} example(s) took more than 2 s and were stopped.`)
console.log(JSON.stringify({ pass, total }))
