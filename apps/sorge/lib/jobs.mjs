// Collections: bringing the documents of one source into one chapter, asked for in plain words in a conversation (or
// from the command line, jobs-cli.mjs). Each one is a row in app.db's jobs table and goes:
//   waiting (for Bart's OK) → queued → collecting (a collector, a second Claude Code, finds and downloads the documents
//   in its own folder ~/sorge/jobs/<id>/ and writes manifest.json + source-note.md) → adding (this server checks the
//   manifest and runs ingest/ingest.mjs on it, a document at a time, so the Library fills as it goes) → done
// or failed / cancelled. The collector never writes to the library; it runs confined (lib/confine.mjs).
//
// Bart's OK is a fail-safe against accidents, for large requests only (Bart, 2026-12-15: "only LARGE requests should
// require my signup ... over $200 or 500 documents"; before, 50 in one request or 250 in a week), enforced here:
//   - up to 500 documents, which is about $200: collected at once, and the most it may add is 500;
//   - more than 500: the request waits; Bart gets a text (lib/notify.mjs) and answers yes or no, or in the app;
//   - no single collecting run spends more than $200 (more only when he approved more): it stops there;
//   - what the collector found and did not bring in is collected next by itself, until the source as a whole passes
//     500 (or the number he approved); then the rest waits for him.
// A collector that goes silent for 20 minutes is stopped and started again, at most twice.
import { query } from '@anthropic-ai/claude-agent-sdk'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as store from './store.mjs'
import { chapters, repositories, documentIds, documentExists, mustChapter } from './libwrite.mjs'
import { confinedOptions } from './confine.mjs'
import { textBart } from './notify.mjs'
import { DATA, MODEL } from './config.mjs'
import { refreshStats } from './db.mjs'

export const RULES = { autoLimit: 500, maxDollars: 200, dollarsPerDoc: 0.4, concurrency: 2, silentMs: 20 * 60e3, restarts: 2 }
const HERE = path.dirname(fileURLToPath(import.meta.url))
const APP = path.join(HERE, '..')
const JOBS = path.join(DATA, 'jobs')
export const JOB_LOGS = path.join(os.homedir(), 'Library', 'Logs', 'sorge', 'jobs')
const BRIEF = fs.readFileSync(path.join(HERE, 'collector-brief.md'), 'utf8')
const FINAL = ['done', 'failed', 'cancelled']
const ID_RE = /^[a-z0-9][a-z0-9.-]{2,90}$/
const running = new Map()   // job id → { abort, child }
const stalls = new Map()    // job id → how often its collector went silent
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), 'collect', ...a)
const plural = (n, w) => `${Number(n).toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`
const who = s => s ? s[0].toUpperCase() + s.slice(1) : 'Someone'
export const cost = n => `$${Math.round(n * RULES.dollarsPerDoc).toLocaleString('en-US')}`

// ---------- what people see ----------
// a title read inside a sentence: "Two of Bush's papers" → "two of Bush's papers"; names keep their capital
const COMMON = /^(A|An|The|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|One|All|Every|Some|Each|About)\b/
export function line(job) {
  const j = { ...job, title: String(job.title || '').replace(COMMON, w => w.toLowerCase()) }
  switch (j.state) {
    case 'waiting': return `Waiting for Bart's OK: ${j.title}, about ${plural(j.estimate, 'document')}`
    case 'queued': return `Collecting ${j.title}: about to start`
    case 'collecting': return j.found ? `Collecting ${j.title}: ${j.found} of about ${plural(j.estimate, 'document')} found` : `Collecting ${j.title}: looking through the source`
    case 'adding': return `Collecting ${j.title}: ${j.added} of ${plural(j.total || 0, 'document')} in the library`
    case 'done': return `Collected ${j.title}: ${plural(j.added, 'document')} added${j.not_got.length ? `; ${j.not_got.length} could not be got` : ''}`
    case 'failed': return `Collecting ${j.title} stopped: ${j.error || 'something went wrong'}`
    case 'cancelled': return j.approval === 'no' ? `Not collected: Bart said no to ${j.title}`
      : `Collecting ${j.title} was cancelled${j.added ? `; ${plural(j.added, 'document')} had already been added` : ''}`
  }
  return j.title
}
export const view = j => j && ({ id: j.id, title: j.title, state: j.state, line: line(j), final: FINAL.includes(j.state),
  chapter_id: j.chapter_id, chat_id: j.chat_id, requested_by: j.requested_by, request_note: j.request_note, estimate: j.estimate,
  limit: j.limit_docs, found: j.found, added: j.added, total: j.total, not_got: j.not_got, summary: j.summary,
  approval: j.approval, approval_reason: j.approval_reason, cost: cost(j.estimate), created: j.created, finished: j.finished })

// ---------- asking ----------
export async function request({ chapter, chat = null, by, title, what, note = null, estimate, approvedBy = null, mustAsk = null, parent = null, startNow = true }) {
  const c = mustChapter(chapter)
  const n = Math.round(Number(estimate))
  if (!Number.isFinite(n) || n < 1) throw new Error('give an estimate of how many documents (a whole number, at least 1)')
  if (!String(title || '').trim() || !String(what || '').trim()) throw new Error('a collection needs a title and what to get')
  const reason = approvedBy ? null : mustAsk ? mustAsk : n > RULES.autoLimit ? `more than ${RULES.autoLimit} documents` : null
  const id = store.jobs.create({ chapter_id: c.id, chat_id: chat, requested_by: String(by).toLowerCase(), request_note: note,
    title: String(title).trim(), what: String(what).trim(), estimate: n,
    limit_docs: approvedBy ? Math.max(n, RULES.autoLimit) : reason ? 0 : RULES.autoLimit,
    state: reason ? 'waiting' : 'queued', approval: approvedBy ? 'yes' : reason ? 'asked' : null, approval_reason: reason,
    asked_at: reason ? new Date().toISOString() : null, parent_id: parent,
    ...(approvedBy ? { decided_by: approvedBy, decided_at: new Date().toISOString() } : {}) })
  let textError = null
  if (reason) {
    try { await askBart(store.jobs.get(id)) } catch (e) { textError = String(e.message || e); store.jobs.update(id, { error: textError }); log(id, textError) }
  } else if (startNow) kick()
  log(id, reason ? `waiting: ${reason}` : 'queued', title)
  return { job: view(store.jobs.get(id)), reason, textError }
}

async function askBart(j, opts) {
  const c = chapters.get(j.chapter_id)
  return textBart(`${who(j.requested_by)} asks to collect ${j.title} for the chapter ${c?.title || j.chapter_id}: about ${plural(j.estimate, 'document')}, about ${cost(j.estimate)} in plan usage. Reply yes or no.`, opts)
}
// for check/approval: the text a waiting request sends, built and stopped before it leaves (dry: 'local' or 'remote')
export const previewText = (id, dry) => askBart(store.jobs.get(id), { dry })

// startNow false: from the command line, where the collecting would die with the command; the server picks it up
export function decide(id, yes, by, { startNow = true } = {}) {
  const j = store.jobs.get(id)
  if (!j) throw new Error('no such collection')
  const t = new Date().toISOString()
  const ok = yes
    ? store.jobs.move(id, ['waiting'], { state: 'queued', approval: 'yes', decided_by: by, decided_at: t, limit_docs: Math.max(j.estimate, RULES.autoLimit), error: null })
    : store.jobs.move(id, ['waiting'], { state: 'cancelled', approval: 'no', decided_by: by, decided_at: t, finished: t })
  if (!ok) throw new Error(`that request is no longer waiting (it is ${j.state})`)
  log(id, yes ? 'approved' : 'refused', 'by', by)
  if (yes && startNow) kick()
  return view(store.jobs.get(id))
}

// Bart's "yes" or "no" by text answers the most recently asked request still waiting
export function replyByText(answer) {
  const j = store.jobs.lastAsked()
  if (!j) return { handled: false }
  const yes = answer === 'yes'
  decide(j.id, yes, 'bart (text)')
  return { handled: true, reply: yes ? 'Started.' : 'Cancelled.', job: j.id }
}

export function cancel(id, by) {
  const j = store.jobs.get(id)
  if (!j) throw new Error('no such collection')
  if (FINAL.includes(j.state)) throw new Error(`that collection has already ${j.state === 'done' ? 'finished' : 'ended'}`)
  store.jobs.update(id, { state: 'cancelled', finished: new Date().toISOString(), decided_by: j.decided_by || by })
  const r = running.get(id)
  if (r) { r.abort.abort(); r.child?.kill('SIGTERM') }
  log(id, 'cancelled by', by)
  return view(store.jobs.get(id))
}

// ---------- running ----------
export function kick() {
  for (const j of store.jobs.list({ states: ['queued'] })) {
    if (running.size >= RULES.concurrency) break
    if (running.has(j.id)) continue
    runJob(j.id).catch(e => { log(j.id, 'failed', e.stack || e); fail(j.id, String(e.message || e)) })
  }
}
function fail(id, error) { if (store.jobs.get(id)?.state !== 'cancelled') store.jobs.update(id, { state: 'failed', error: error.slice(0, 400), finished: new Date().toISOString() }) }
const cancelled = id => store.jobs.get(id)?.state === 'cancelled'

function prepareFolder(j) {
  const dir = path.join(JOBS, j.id)
  fs.mkdirSync(path.join(dir, 'files'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'examples'), { recursive: true })
  for (const f of ['build-public-papers.py', 'build-nsarchive.py', 'build-bush-foia.py'])
    fs.copyFileSync(path.join(APP, 'ingest', f), path.join(dir, 'examples', f))
  const sample = JSON.parse(fs.readFileSync(path.join(APP, 'ingest', 'manifests', 'public-papers.json'), 'utf8')).slice(0, 2)
    .concat(JSON.parse(fs.readFileSync(path.join(APP, 'ingest', 'manifests', 'bush-memcons.json'), 'utf8')).slice(0, 1))
    .map(({ collected, ...e }) => e)
  fs.writeFileSync(path.join(dir, 'examples', 'sample-manifest-entries.json'), JSON.stringify(sample, null, 1))
  const c = chapters.get(j.chapter_id)
  fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify({
    chapter: { id: c.id, title: c.title, description: c.description },
    source: j.title, what: j.what, asked_by: j.requested_by, their_words: j.request_note,
    limit: j.limit_docs, estimate: j.estimate, today: new Date().toISOString().slice(0, 10),
    already_in_library: documentIds(j.chapter_id),
    repositories: repositories.list().map(r => ({ id: r.id, name: r.name })),
  }, null, 1))
  return dir
}

async function runJob(id) {
  if (!store.jobs.move(id, ['queued'], { state: 'collecting', started: new Date().toISOString() })) return
  const abort = new AbortController()
  running.set(id, { abort })
  try {
    const j = store.jobs.get(id)
    const dir = prepareFolder(j)
    fs.mkdirSync(JOB_LOGS, { recursive: true })
    const logf = fs.createWriteStream(path.join(JOB_LOGS, `${id}.log`), { flags: 'a' })
    const w = s => logf.write(`${new Date().toISOString().slice(11, 19)} ${s}\n`)
    w(`collecting ${j.title} (limit ${j.limit_docs}) in ${dir}`)
    const status = setInterval(() => {
      try {
        const s = JSON.parse(fs.readFileSync(path.join(dir, 'status.json'), 'utf8'))
        const found = Math.max(0, Math.min(100000, Math.round(Number(s.found) || 0)))
        if (found !== store.jobs.get(id).found && store.jobs.get(id).state === 'collecting') store.jobs.update(id, { found })
      } catch {}
    }, 4000)
    let result = null, error = null, silent = false, quiet = null
    const heard = () => { clearTimeout(quiet); quiet = setTimeout(() => { silent = true; abort.abort() }, RULES.silentMs) }
    heard()
    try {
      for await (const m of query({ prompt: 'Read job.json in your folder and do the collection it describes.', options: {
        ...confinedOptions(dir), model: MODEL, effort: 'high', systemPrompt: BRIEF, maxTurns: 600, persistSession: false, abortController: abort,
        maxBudgetUsd: Math.max(RULES.maxDollars, j.estimate * RULES.dollarsPerDoc) } })) {
        heard()
        if (m.type === 'assistant') for (const b of m.message?.content || []) {
          if (b.type === 'text' && b.text.trim()) w(`say: ${b.text.trim().slice(0, 2000)}`)
          if (b.type === 'tool_use') w(`${b.name}: ${JSON.stringify(b.input).slice(0, 600)}`)
        }
        if (m.type === 'user') for (const b of m.message?.content || []) if (b.type === 'tool_result') {
          const t = typeof b.content === 'string' ? b.content : (b.content || []).map(c => c.text || '').join(' ')
          w(`  ${b.is_error ? 'refused/error' : 'ok'}: ${t.replace(/\s+/g, ' ').slice(0, 300)}`)
        }
        if (m.type === 'result') result = m
      }
    } catch (e) { error = abort.signal.aborted ? 'cancelled' : String(e?.message || e) }
    finally { clearInterval(status); clearTimeout(quiet) }
    w(`collector ended: ${result?.subtype || error} cost ${result?.total_cost_usd ?? '?'}`)
    logf.end()
    if (result?.total_cost_usd != null) store.jobs.update(id, { cost_usd: result.total_cost_usd })
    if (cancelled(id)) return
    if (silent && result?.subtype !== 'success') {
      const n = (stalls.get(id) || 0) + 1
      stalls.set(id, n)
      log(id, 'silent for 20 minutes,', n <= RULES.restarts ? 'starting it again' : 'giving up')
      if (n > RULES.restarts) return fail(id, 'the collecting kept stopping halfway; ask again later')
      store.jobs.update(id, { state: 'queued' })   // it carries on from its own folder
      return
    }
    if (error || result?.subtype !== 'success') {
      const why = error || [result?.subtype, ...(result?.errors || [])].join(': ')
      return fail(id, /budget/i.test(why) ? `it reached $${Math.max(RULES.maxDollars, j.estimate * RULES.dollarsPerDoc)} in plan usage and was stopped` : /limit|429|overloaded/i.test(why) ? 'the plan\'s usage limit was reached; ask again later' : `the collecting did not finish (${why.slice(0, 200)})`)
    }
    await addPhase(id, dir)
  } finally { running.delete(id); kick() }
}

// the manifest, checked; then ingest.mjs on what may be added, a document at a time
async function addPhase(id, dir, resumed = false) {
  const j = store.jobs.get(id)
  let man
  try { man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')) }
  catch { return fail(id, 'no list of documents came back from the collecting') }
  const notGot = Array.isArray(man.not_got) ? man.not_got.filter(x => x && x.what).map(x => ({ what: String(x.what).slice(0, 300), why: String(x.why || '').slice(0, 300) })) : []
  const known = repositories.ids()
  for (const r of Array.isArray(man.repositories) ? man.repositories : []) {
    if (r && ID_RE.test(String(r.id)) && r.name && !known.has(r.id)) { repositories.add(r, j.chapter_id); known.add(r.id) }
  }
  const seen = new Set(), ok = []
  let already = 0
  for (const e of Array.isArray(man.documents) ? man.documents : []) {
    const name = String(e?.title || e?.id || 'a document').slice(0, 200)
    const bad = why => notGot.push({ what: name, why })
    if (!e || !ID_RE.test(String(e.id))) { bad('its description had no usable id'); continue }
    if (seen.has(e.id)) continue
    seen.add(e.id)
    if (documentExists(e.id)) { already++; continue }
    if (!e.title || !known.has(e.repository_id)) { bad('its description was incomplete (title or source)'); continue }
    const out = { ...e, chapter_id: j.chapter_id, collected: j.requested_by, request_note: j.request_note || null }
    delete out.file
    if (e.file) {
      const f = path.resolve(dir, String(e.file))
      if (!f.startsWith(path.join(dir, 'files') + path.sep) || !fs.existsSync(f)) { bad('its file was not there'); continue }
      out.local_file = path.relative(DATA, f)
      delete out.file_url
    } else if (!/^https?:\/\//.test(String(e.file_url || ''))) { bad('no file and no link to one'); continue }
    if (!['pdf', 'html', undefined].includes(e.format)) { bad(`an unknown format (${e.format})`); continue }
    delete out.file_key; delete out.file_pages
    ok.push(out)
  }
  const room = Math.max(0, j.limit_docs - (resumed ? already : 0))
  const take = ok.slice(0, room), over = ok.slice(room)
  const more = (Array.isArray(man.more) ? man.more : []).filter(x => x && x.title)
  store.jobs.update(id, { state: 'adding', total: take.length + (resumed ? already : 0), added: resumed ? already : 0, not_got: notGot, found: ok.length + more.length + already })
  if (cancelled(id)) return
  fs.writeFileSync(path.join(dir, 'approved.json'), JSON.stringify(take, null, 1))
  let added = resumed ? already : 0
  if (take.length) {
    const lines = await new Promise(resolve => {
      const child = spawn(process.execPath, ['--no-warnings', path.join(APP, 'ingest', 'ingest.mjs'), path.join(dir, 'approved.json'), '--clean', '--pause', '3'],
        { cwd: APP, env: { ...process.env, SORGE_DATA: DATA }, stdio: ['ignore', 'pipe', 'pipe'] })
      running.get(id) && (running.get(id).child = child)
      const out = []
      let buf = ''
      const take_ = chunk => {
        buf += chunk
        let i
        while ((i = buf.indexOf('\n')) >= 0) {
          const l = buf.slice(0, i); buf = buf.slice(i + 1); out.push(l)
          if (/^added /.test(l)) { added++; store.jobs.update(id, { added }) }
        }
      }
      child.stdout.on('data', d => take_(d.toString()))
      child.stderr.on('data', d => out.push(String(d)))
      child.on('close', code => { if (buf) out.push(buf); resolve({ code, out }) })
    })
    fs.appendFileSync(path.join(JOB_LOGS, `${id}.log`), lines.out.join('\n') + '\n')
    const byId = Object.fromEntries(take.map(e => [e.id, e.title]))
    for (const l of lines.out) {
      const m = l.match(/^FAILED ([^:]+): (.*)$/)
      if (m) notGot.push({ what: byId[m[1]] || m[1], why: plainFailure(m[2]) })
      const s = l.match(/^STOPPED: (.*)$/)
      if (s) notGot.push({ what: 'the rest of this collection', why: `the site refused further requests (${s[1]})` })
    }
  }
  // the downloads and the collector's working files go; the request, the manifest and the source note stay
  const KEEP = new Set(['job.json', 'manifest.json', 'approved.json', 'source-note.md', 'status.json'])
  for (const f of fs.readdirSync(dir)) if (!KEEP.has(f)) fs.rmSync(path.join(dir, f), { recursive: true, force: true })
  refreshStats()
  const rest = over.length + more.length
  if (rest && !added) notGot.push(...over.concat(more).map(x => ({ what: String(x.title).slice(0, 300), why: 'found, not collected' })))
  if (cancelled(id)) { store.jobs.update(id, { added, not_got: notGot }); return }
  store.jobs.update(id, { state: 'done', added, not_got: notGot, finished: new Date().toISOString(),
    summary: `${plural(added, 'document')} added${notGot.length ? `; could not be got: ${notGot.map(x => `${x.what} (${x.why})`).join('; ')}` : ''}.` })
  log(id, 'done', added, 'added', notGot.length, 'not got')
  // what the collector found and did not bring in is a new request, which starts by itself while the source as a whole
  // stays inside 500 or the number Bart said yes to; past that it waits for him. A run that added nothing ends there.
  let total = added
  for (let p = j.parent_id && store.jobs.get(j.parent_id); p; p = p.parent_id && store.jobs.get(p.parent_id)) total += p.added || 0
  const within = total + rest <= Math.max(RULES.autoLimit, j.approval === 'yes' ? j.limit_docs : 0)
  if (rest && added) {
    const list = [...over.map(e => `${e.title}${e.doc_date ? ` (${e.doc_date})` : ''}: ${e.source_url || e.file_url || ''}`),
      ...more.map(x => `${x.title}${x.date ? ` (${x.date})` : ''}: ${x.url || ''}`)].slice(0, 300).join('\n')
    const r = await request({ chapter: j.chapter_id, chat: j.chat_id, by: j.requested_by, note: j.request_note, estimate: rest,
      title: `${j.title.replace(/ \(the rest\)$/, '')} (the rest)`,
      what: `${j.what}\n\nAn earlier collection of this source brought in ${added}; these were found and not yet collected:\n${list}`,
      ...(within ? (j.approval === 'yes' ? { approvedBy: j.decided_by } : {}) : { mustAsk: `the rest of a collection, past ${RULES.autoLimit} documents in all` }), parent: id })
    log(id, within ? 'the rest starts:' : 'the rest waits for Bart:', r.job.id)
  }
}
const plainFailure = s => /HTTP 404/.test(s) ? 'the link no longer works' : /HTTP 40[13]/.test(s) ? 'the site refused it'
  : /no text/.test(s) ? 'the file has no readable text' : s.slice(0, 200)

// at start: a collection interrupted by a restart carries on (the collector picks up its own folder; the adding is
// idempotent, documents already in are counted, not added twice)
export function resume() {
  for (const j of store.jobs.list({ states: ['collecting'] })) store.jobs.update(j.id, { state: 'queued' })
  for (const j of store.jobs.list({ states: ['adding'] })) {
    running.set(j.id, { abort: new AbortController() })
    addPhase(j.id, path.join(JOBS, j.id), true).catch(e => fail(j.id, String(e.message || e))).finally(() => { running.delete(j.id); kick() })
  }
  kick()
  // requests queued from the command line (jobs-cli.mjs) are picked up here, and a collecting nobody runs any more is
  // started again: only this server runs them
  setInterval(() => {
    for (const j of store.jobs.list({ states: ['collecting'] })) if (!running.has(j.id)) { log(j.id, 'was running nowhere, starts again'); store.jobs.update(j.id, { state: 'queued' }) }
    kick()
  }, 10000).unref()
}
