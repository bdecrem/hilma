#!/usr/bin/env node
// The shape of a night job (OLA-540). Bart, Nov 27: "If we can find specific shapes of tickets and tests and types of
// problems, then can we create issues and select issues to match." Every job gets the same few labels beside its
// result, so a night's journal becomes a table of which shapes the Studio's models land:
//   change   new file or an edit of one
//   lines    lines the change added or removed (≤20, 21-50, 51-100, over 100)
//   files    files it touched
//   leans    how many other parts it leans on: named in the ask and check (known before building) / read in the code (after)
//   check    what the check reads (another part, events, people, buildings, only its own part) and how long it waits
//   ask      how exact the ask is: numbers and code names in it (loose < 4, specific 4-9, exact 10 and up)
// Labels from the ask and the check exist before a job is built (they can pick jobs); the rest is what came of it.
//   node apps/night-town/shapes.mjs table [journal.jsonl]       every job of a night, kept and rejected (the real rates)
//   node apps/night-town/shapes.mjs table --git <town folder>   kept jobs only, from the town's history (no rates)
//   node apps/night-town/shapes.mjs table ... --md <file>       also write the tables as markdown
//   node apps/night-town/shapes.mjs fit OLA-n …                 Ola's real tickets: the shape from their words, and a fit score
//   node apps/night-town/shapes.mjs test                        the labeler on fixed cases
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { homedir } from 'node:os'

export const SEED_PARTS = ['ground', 'road', 'houses', 'people']
const nameOf = (file) => path.basename(String(file || ''), '.js')
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Other parts a piece of text reads: town.state.parts.x / ['x'], town.part('x'), and (in the ask) a known part's name as a word.
export function leansOn(text, own, known, { words = false } = {}) {
  const t = String(text || ''), hit = new Set()
  for (const m of t.matchAll(/town\.state\.parts(?:\.([A-Za-z_$][\w$]*)|\[\s*['"]([^'"]+)['"]\s*\])/g)) hit.add(m[1] || m[2])
  for (const m of t.matchAll(/town\.part\(\s*['"]([^'"]+)['"]\s*\)/g)) hit.add(m[1])
  if (words) for (const k of known) if (k.length > 2 && !SEED_PARTS.includes(k) && new RegExp(`(^|[^\\w-])${esc(k)}(?![\\w-])`, 'i').test(t)) hit.add(k)
  hit.delete(own)
  for (const s of SEED_PARTS) if (!known.includes(s)) hit.delete(s)
  return [...hit].filter((k) => known.includes(k)).sort()
}

export function checkKind(check, own, known) {
  const c = String(check || '')
  const kind = leansOn(c, own, known).length ? 'another part' : /\bevents\b/.test(c) ? 'events' : /\bpeople\b/.test(c) ? 'people'
    : /\bbuildings(Of)?\b/.test(c) ? 'buildings' : 'own part only'
  const waits = [...c.matchAll(/town\.advance\(\s*([\d.+\s*]+)\s*\)/g)].reduce((a, m) => { try { return a + Number(Function(`return (${m[1]})`)()) } catch { return a } }, 0)
  return { kind, waits: waits === 0 ? 'no wait' : waits <= 12 ? 'up to 12 h' : waits <= 30 ? '13-30 h' : 'over 30 h' }
}

// Concrete details in the ask: numbers, code names (a.b, f(), quoted names), hours.
export function exactness(what) {
  const w = String(what || '')
  const n = (w.match(/\b\d+(\.\d+)?\b/g) || []).length + (w.match(/\b[a-z_$][\w$]*(\.[\w$]+)+\b|\b\w+\(|'[^'\s]{2,30}'/gi) || []).length
  return { details: n, label: n < 4 ? 'loose' : n < 10 ? 'specific' : 'exact', words: w.split(/\s+/).filter(Boolean).length }
}
const linesBucket = (n) => n == null ? '?' : n <= 20 ? '≤20' : n <= 50 ? '21-50' : n <= 100 ? '51-100' : 'over 100'
const leansBucket = (n) => n === 0 ? '0' : n === 1 ? '1' : n === 2 ? '2' : '3+'

// The whole shape. job: { name, file, change, what, check, files?, diffLines?, diffText? }; known: part names that existed before it.
export function shapeOf(job, known) {
  const own = nameOf(job.file), k = known.filter((x) => x !== own)
  const ask = leansOn(`${job.what}\n${job.check}`, own, k, { words: true })
  const code = job.diffText != null ? leansOn(job.diffText.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n'), own, k) : null
  const ck = checkKind(job.check, own, k), ex = exactness(job.what)
  return {
    change: job.change || '?', lines: linesBucket(job.diffLines), diffLines: job.diffLines ?? null, files: job.files ? job.files.length : null,
    leansAsk: ask.length, leansAskOn: ask, leansCode: code ? code.length : null, leansCodeOn: code,
    check: ck.kind, checkWaits: ck.waits, ask: ex.label, askDetails: ex.details, askWords: ex.words,
  }
}

// ---------------------------------------------------------------- reading a night
export function fromJournal(file) {
  const rows = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
  const known = [...SEED_PARTS], out = []
  for (const j of rows) {
    let diffText = null
    try { if (j.diff && existsSync(j.diff)) diffText = readFileSync(j.diff, 'utf8') } catch {}
    const shape = j.shape || shapeOf({ ...j, diffText }, known)
    out.push({ round: j.round, cell: j.cell || null, name: j.name, kind: j.kind, kept: j.verdict === 'kept', failure: j.failure || null, minutes: j.minutes, shape })
    if (j.verdict === 'kept' && !known.includes(nameOf(j.file))) known.push(nameOf(j.file))
  }
  return { rows: out, keptOnly: false }
}

export function fromGit(dir) {
  const g = (a) => { const r = spawnSync('git', a, { cwd: dir, encoding: 'utf8', maxBuffer: 64 << 20 }); if (r.status) throw new Error(`git ${a.join(' ')}: ${r.stderr}`); return r.stdout }
  const shas = g(['rev-list', '--reverse', 'HEAD']).trim().split('\n').slice(1)
  const out = []
  for (const sha of shas) {
    const msg = g(['log', '-1', '--format=%B', sha]).replace(/\\n/g, '\n')
    const m = msg.match(/^round (\d+): (.+?) \((parts\/[^)]+)\)\s*([\s\S]*)$/); if (!m) continue
    const [, round, name, file, what] = m
    const known = g(['ls-tree', '--name-only', `${sha}^`, 'parts/']).split('\n').filter((f) => f.endsWith('.js') && !f.endsWith('/index.js')).map(nameOf)
    const files = g(['diff', '--name-only', `${sha}^`, sha]).split('\n').filter((f) => f && !['parts/index.js', 'checks.json'].includes(f))
    const diffText = g(['diff', `${sha}^`, sha, '--', '.', ':!parts/index.js', ':!checks.json'])
    const diffLines = diffText.split('\n').filter((l) => /^[+-](?![+-]{2} )/.test(l)).length
    const checks = JSON.parse(g(['show', `${sha}:checks.json`])), check = (checks[checks.length - 1] || {}).check || ''
    const job = { name, file, change: known.includes(nameOf(file)) ? 'edit' : 'new', what: what.trim(), check, files, diffLines, diffText }
    out.push({ round: Number(round), name, kind: null, kept: true, failure: null, minutes: null, shape: shapeOf(job, known) })
  }
  return { rows: out, keptOnly: true }
}

// ---------------------------------------------------------------- the tables
const DIMS = [
  ['change', 'new file or edit', (s) => s.change],
  ['leansAsk', 'other parts named in the ask and check (before building)', (s) => leansBucket(s.leansAsk)],
  ['check', 'what the check reads', (s) => s.check],
  ['checkWaits', 'how long the check waits', (s) => s.checkWaits],
  ['ask', 'how exact the ask is', (s) => s.ask],
  ['lines', 'lines changed (after)', (s) => s.lines],
  ['leansCode', 'other parts the code reads (after)', (s) => s.leansCode == null ? '?' : leansBucket(s.leansCode)],
  ['files', 'files touched (after)', (s) => s.files == null ? '?' : String(s.files)],
]
export function tables({ rows, keptOnly }) {
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0)
  const blocks = []
  for (const [key, title, f] of DIMS) {
    const groups = new Map()
    for (const r of rows) { const v = f(r.shape); if (!groups.has(v)) groups.set(v, []); groups.get(v).push(r) }
    if (groups.size < 2 && key === 'files') continue
    const lines = [...groups.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'en', { numeric: true })).map(([v, xs]) => {
      const kept = xs.filter((x) => x.kept).length, mins = xs.filter((x) => x.minutes != null), dl = xs.filter((x) => x.shape.diffLines != null)
      return keptOnly ? `| ${v} | ${xs.length} | ${pct(xs.length, rows.length)}% | ${dl.length ? Math.round(dl.reduce((a, x) => a + x.shape.diffLines, 0) / dl.length) : '-'} |`
        : `| ${v} | ${xs.length} | ${kept} | ${pct(kept, xs.length)}% | ${mins.length ? (mins.reduce((a, x) => a + x.minutes, 0) / mins.length).toFixed(1) : '-'} |`
    })
    blocks.push(`### ${title}\n\n${keptOnly ? '| shape | kept jobs | share of kept | avg lines |\n|---|---|---|---|' : '| shape | jobs | kept | kept share | avg min |\n|---|---|---|---|---|'}\n${lines.join('\n')}`)
  }
  // The two labels known before building, against each other: the first cut at a fit score.
  if (!keptOnly) {
    const cells = new Map()
    for (const r of rows) { const k = `${r.shape.change} · leans ${leansBucket(r.shape.leansAsk)} · check ${r.shape.check}`; if (!cells.has(k)) cells.set(k, [0, 0]); const c = cells.get(k); c[0]++; if (r.kept) c[1]++ }
    const best = [...cells.entries()].filter(([, c]) => c[0] >= 3).sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0])
    blocks.push(`### cells with three or more jobs (change · leans · check), best first\n\n| cell | jobs | kept | share |\n|---|---|---|---|\n${best.map(([k, c]) => `| ${k} | ${c[0]} | ${c[1]} | ${pct(c[1], c[0])}% |`).join('\n') || '| (none) | | | |'}`)
    const fails = new Map(); for (const r of rows.filter((x) => !x.kept)) fails.set(r.failure, (fails.get(r.failure) || 0) + 1)
    blocks.push(`Rejected for: ${[...fails.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ') || 'nothing'}.`)
  }
  const head = keptOnly
    ? `${rows.length} kept jobs from the town's history. Rejected jobs are not in the history, so these are the shapes that landed, not rates: the rates need the journal.`
    : `${rows.length} jobs, ${rows.filter((r) => r.kept).length} kept (${pct(rows.filter((r) => r.kept).length, rows.length)}%).`
  return `${head}\n\n${blocks.join('\n\n')}\n`
}

// ---------------------------------------------------------------- Ola's real tickets (step 4)
// The same questions asked of a tracker ticket, from its words alone (before anyone builds it), and a fit score:
// how likely the Studio's small builder is to land it whole. PROVISIONAL weights, each from a measured gap:
//   night 1 (270 town jobs): ask names the exact field +17 points; must read another part's state -17; a time
//   window in the ask -16; over 100 lines -26 (not known before building, so not used here).
//   Nov 21-22 trial (apps/activist-ai/tickets): whole tickets whose cause is not known failed on every model; the
//   same tickets cut into pieces that name the file, the function and the change passed.
// The grid night and a real-work night replace these numbers; until then a score orders tickets, it is not a rate.
const PLACES = [['front desk', /front ?desk|frontdesk/i], ['web app', /web app|web\/src|website|app\.ola\.cx/i], ['machine', /\bVM\b|virtual machine|sandbox|workspace|container/i],
  ['model server', /model server|gateway|model-log|bigmodel/i], ['Studio', /\bStudio\b/], ['Mac app', /Mac app|OlaKit|SwiftUI/i], ['phone', /iPhone|phone app/i],
  ['publish', /publish/i], ['test server', /test server|the mini\b|Mac mini/i]]
export function ticketShape(text) {
  const t = String(text || '')
  const files = [...new Set(t.match(/\b[\w.-]+(?:\/[\w.-]+)*\.(?:mjs|cjs|js|ts|tsx|swift|json|sh|py|md)\b/g) || [])]
  const code = [...new Set(t.match(/`[^`\s]{2,40}`|\b[a-z_$][\w$]*\([^)\s]{0,20}\)|\b[a-z_$][\w$]*\.[a-z_$][\w$]+\b/gi) || [])].filter((x) => !files.includes(x) && !/^(e\.g|i\.e|app\.ola|ola\.cx)/i.test(x))
  const places = PLACES.filter(([, re]) => re.test(t)).map(([n]) => n)
  const unclear = /cause (is )?(unknown|unclear|not known)|not reproduced|could not reproduce|sometimes|intermittent|now and then|find (out )?(whether|why)/i.test(t)
  const timing = /time ?zone|timing|\bUTC\b|race|while another|at the same time|retr(y|ies)|queue|after \d+ ?(s|sec|min)/i.test(t)
  const example = (t.match(/['"‘“][^'"’”]{6,120}['"’”]/g) || []).length
  const ex = exactness(t)
  let fit = 0.6
  const why = []
  if (files.length || code.length) { fit += 0.17; why.push(`names ${files.length ? `${files.length} file${files.length > 1 ? 's' : ''}` : ''}${files.length && code.length ? ' and ' : ''}${code.length ? `${code.length} code name${code.length > 1 ? 's' : ''}` : ''} +17`) }
  const extra = Math.max(0, places.length - 1); if (extra) { fit -= Math.min(0.34, 0.09 * extra); why.push(`${places.length} places (${places.join(', ')}) -${Math.min(34, 9 * extra)}`) }
  if (timing) { fit -= 0.16; why.push('timing or time zone -16') }
  if (unclear) { fit -= 0.25; why.push('cause not known -25') }
  if (example) { fit += 0.05; why.push('quotes what is seen +5') }
  fit = Math.max(0.05, Math.min(0.95, fit))
  return { files: files.length, code: code.length, places, unclear, timing, example, details: ex.details, fit: +fit.toFixed(2), verdict: fit >= 0.7 ? 'fits' : fit >= 0.45 ? 'maybe' : 'split it first', why }
}

// ---------------------------------------------------------------- the command line
function selftest() {
  const known = ['ground', 'road', 'houses', 'people', 'cat', 'market', 'pond', 'food-cart']
  const cases = [
    [shapeOf({ file: 'parts/dog.js', change: 'new', what: 'A dog that follows the cat. Read the cat from town.state.parts.cat.', check: 'town.advance(6); return town.state.parts.dog.following === "cat"', diffLines: 30, files: ['parts/dog.js'], diffText: '+const c = town.state.parts.cat\n+town.part(\'market\')' }, known),
      { change: 'new', leansAsk: 1, leansCode: 2, check: 'own part only', checkWaits: 'up to 12 h', lines: '21-50', ask: 'loose' }],
    [shapeOf({ file: 'parts/cat-ducks.js', change: 'new', what: 'When the cat is near the pond, ducks flee', check: "town.advance(40); return town.state.events.some(e => e.kind === 'duck-flee') && town.state.parts['food-cart']", diffLines: 120 }, known),
      { leansAsk: 3, check: 'another part', checkWaits: 'over 30 h', lines: 'over 100', ask: 'loose', leansCode: null }],
    [shapeOf({ file: 'parts/cat.js', change: 'edit', what: 'Make the cat orange, radius 4, on layer 35 at x 12 y 16.', check: 'return town.state.people.length > 0', diffLines: 8 }, known),
      { change: 'edit', leansAsk: 0, check: 'people', checkWaits: 'no wait', lines: '≤20', ask: 'specific' }],
  ]
  const tk = [
    [ticketShape("The log line in frontdesk/clickthrough.mjs quotes button labels: name the kind and position, not the words, e.g. 'button 3 of 11'."), { verdict: 'fits', unclear: false }],
    [ticketShape('New projects stay on Opening for minutes while another starts; cause unknown, across the front desk, the VM and the web app, with retries.'), { verdict: 'split it first', unclear: true, timing: true }],
  ]
  cases.push(...tk)
  let ok = 0
  for (const [got, want] of cases) { const bad = Object.entries(want).filter(([k, v]) => got[k] !== v); if (bad.length) console.log(`FAIL: ${bad.map(([k, v]) => `${k} ${JSON.stringify(got[k])} (want ${JSON.stringify(v)})`).join(', ')}`); else ok++ }
  console.log(`shapes selftest: ${ok} of ${cases.length}`); process.exit(ok === cases.length ? 0 : 1)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...rest] = process.argv.slice(2)
  const flag = (n) => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : null }
  if (cmd === 'test') selftest()
  else if (cmd === 'fit') {
    const ids = rest.filter((x) => /^(OLA-)?\d+$/.test(x)).map((x) => `OLA-${x.replace(/^OLA-/, '')}`)
    const trk = path.join(path.dirname(new URL(import.meta.url).pathname), '../../scripts/venture/issues.mjs')
    const rows = ids.map((id) => {
      const r = spawnSync('node', [trk, 'show', id], { encoding: 'utf8' })
      const lines = r.stdout.split('\n'), title = lines[0].replace(/^OLA-\d+\s+/, '')
      // Title and description only: the thread is mostly where checkers saw the fault (machines, releases), not where the code is.
      const cut = lines.findIndex((l) => /^area /.test(l)), body = (rest.includes('--thread') ? lines.filter((l) => !/^(area|opened|commit|proof|part of) |moved this to|changed (who|difficulty|priority)/.test(l)) : lines.slice(0, cut < 0 ? lines.length : cut)).join('\n')
      const meta = (lines.find((l) => /^area /.test(l)) || '').replace(/^area /, '')
      return { id, title, meta, ...ticketShape(body) }
    }).sort((a, b) => b.fit - a.fit)
    const md = `| ticket | fit | verdict | why | tracker |\n|---|---|---|---|---|\n` + rows.map((r) => `| ${r.id} ${r.title.slice(0, 70).replace(/\|/g, '/')} | ${r.fit} | ${r.verdict} | ${r.why.join('; ') || 'base'} | ${r.meta.replace(/\|/g, '/')} |`).join('\n')
    console.log(md)
    if (flag('md')) { writeFileSync(flag('md'), md + '\n'); console.log(`written: ${flag('md')}`) }
  }
  else if (cmd === 'table') {
    const night = flag('git') ? fromGit(path.resolve(flag('git'))) : fromJournal(rest.find((x) => !x.startsWith('--')) || path.join(process.env.NIGHT_TOWN_DIR || path.join(homedir(), 'night-town'), 'journal.jsonl'))
    const md = tables(night); console.log(md)
    if (flag('md')) { writeFileSync(flag('md'), md); console.log(`written: ${flag('md')}`) }
    if (flag('json')) writeFileSync(flag('json'), JSON.stringify(night.rows, null, 1))
  } else { console.error('shapes.mjs table [journal.jsonl] | table --git <town folder> [--md file] [--json file] | fit OLA-n … [--md file] | test'); process.exit(2) }
}
