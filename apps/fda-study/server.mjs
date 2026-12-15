// The FDA study: a private site over study.db for Bart and Robert. Every table as a sheet you can sort and search,
// a page per drug (its facts, its trials, FDA's documents on it), a reader for the documents and a search of their text.
//   node server.mjs          http://localhost:3940/fda-study/
// Environment (on the mini from ~/.fda-study.env, loaded by launchd):
//   FDA_STUDY_USERS   "Bart:1102,Robert:"   name:access code; an empty code means that person picks one at first sign-in
//   FDA_STUDY_SECRET  a long random string that signs the sign-in cookie
//   FDA_STUDY_DATA    the data folder, default ~/fda-study (study.db, app.db)     FDA_STUDY_PORT  default 3940
// Reads study.db, never writes it. app.db holds only the access codes people picked (hashed).
import { DatabaseSync } from 'node:sqlite'
import crypto from 'node:crypto'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BASE = '/fda-study'
const DATA = process.env.FDA_STUDY_DATA || path.join(os.homedir(), 'fda-study')
const PORT = Number(process.env.FDA_STUDY_PORT || 3940)
const SECRET = process.env.FDA_STUDY_SECRET
const USERS = new Map(String(process.env.FDA_STUDY_USERS || '').split(',').map(s => s.trim()).filter(Boolean).map(s => {
  const i = s.indexOf(':')
  if (i < 1) throw new Error(`FDA_STUDY_USERS: "${s}" is not name:code`)
  return [s.slice(0, i).trim().toLowerCase(), { name: s.slice(0, i).trim(), code: s.slice(i + 1) }]
}))
if (!USERS.size || !SECRET) throw new Error('FDA_STUDY_USERS and FDA_STUDY_SECRET must be set (see ~/.fda-study.env)')

const db = new DatabaseSync(path.join(DATA, 'study.db'), { readOnly: true })
db.exec('PRAGMA busy_timeout = 5000')
const app = new DatabaseSync(path.join(DATA, 'app.db'))
app.exec('PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS codes (name TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL, set_at TEXT NOT NULL)')
const log = (...a) => console.log(new Date().toISOString().slice(0, 19), ...a)

// ---- sign-in: a signed cookie holding the name
const COOKIE = 'fda_study_session'
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url')
function sessionCookie(name) {
  const v = `${Buffer.from(name).toString('base64url')}.${Date.now() + 180 * 864e5}`
  return `${COOKIE}=${v}.${sign(v)}; Path=${BASE}; HttpOnly; SameSite=Lax; Max-Age=${180 * 86400}`
}
function whoIs(req) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))
  if (!m) return null
  const [n, exp, sig] = m[1].split('.')
  if (!sig || sign(`${n}.${exp}`) !== sig || Number(exp) < Date.now()) return null
  const who = Buffer.from(n, 'base64url').toString()
  return USERS.get(who.toLowerCase())?.name === who ? who : null
}
const safeEqual = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))
const hashCode = (code, salt) => crypto.scryptSync(code, salt, 32).toString('base64url')
let failures = []
async function login(req, res) {
  failures = failures.filter(t => t > Date.now() - 10 * 60e3)
  if (failures.length >= 20) return send(res, 429, { error: 'Too many tries. Wait ten minutes.' })
  const { name, code, choose } = await readJson(req)
  const user = USERS.get(String(name || '').trim().toLowerCase())
  const bad = () => { failures.push(Date.now()); send(res, 401, { error: 'That name and access code do not match.' }) }
  if (!user) return bad()
  const ok = () => { log('sign-in', user.name); send(res, 200, { name: user.name }, { 'Set-Cookie': sessionCookie(user.name) }) }
  if (user.code) return safeEqual(String(code || ''), user.code) ? ok() : bad()
  const row = app.prepare('SELECT salt, hash FROM codes WHERE name = ?').get(user.name)
  if (row) return safeEqual(hashCode(String(code || ''), row.salt), row.hash) ? ok() : bad()
  // no code yet: this person picks one now
  const picked = String(choose || '')
  if (!picked) return send(res, 200, { choose: true, name: user.name })
  if (picked.length < 4) return send(res, 400, { error: 'Pick at least 4 characters.' })
  const salt = crypto.randomBytes(16).toString('base64url')
  app.prepare('INSERT INTO codes (name, salt, hash, set_at) VALUES (?,?,?,?)').run(user.name, salt, hashCode(picked, salt), new Date().toISOString())
  log('access code picked by', user.name)
  ok()
}

// ---- the sheets, in the order shown; a table with no rows yet is left out
const SHEETS = [
  ['drugs', 'Drugs'],
  ['trials', 'Trials'],
  ['drug_trial_timing', 'Trials by drug'],
  ['documents', 'FDA documents'],
  ['fda_approvals', 'All FDA approvals since 1985'],
  ['submissions', 'Submissions'],
  ['sheet_rows', 'Spreadsheet as received'],
  ['sources', 'Sources'],
]
const NAMES = new Set(SHEETS.map(s => s[0]))
// the drugs sheet leads with what is read most; every other column follows in the table's own order
const DRUGS_FIRST = ['name', 'active_ingredient', 'approval_date', 'indication', 'sponsor', 'application_number', 'review_priority',
  'orphan', 'accelerated_approval', 'breakthrough', 'fast_track', 'ac_vote', 'ac_for', 'ac_against', 'ac_abstain', 'ac_vote_on',
  'boxed_at_approval', 'boxed_warning_about', 'boxed_warning', 'withdrawn', 'trials_in_approval', 'trials_found']
const HIDDEN = { drugs: ['approval_year', 'application_type'], applications: ['products'], drug_trial_timing: ['drug_id'], documents: ['id'] }
function columns(t) {
  let cols = db.prepare(`PRAGMA table_xinfo(${t})`).all().map(c => c.name).filter(c => !(HIDDEN[t] || []).includes(c))
  if (t === 'drugs') cols = ['id', ...DRUGS_FIRST, ...cols.filter(c => c !== 'id' && !DRUGS_FIRST.includes(c))]
  if (t === 'documents') cols = ['id', ...cols]
  return cols
}
const count = t => db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n

// the spreadsheet's rows are stored whole as JSON: opened up here into its own columns
function sheetRows() {
  const rows = db.prepare('SELECT row, data FROM sheet_rows ORDER BY row').all().map(r => ({ 'Sheet row': r.row, ...JSON.parse(r.data) }))
  const cols = []
  for (const r of rows) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k)
  return { cols: cols.filter(c => rows.some(r => r[c] != null && r[c] !== '')), rows }
}
function cmp(a, b) {
  if (a == null || a === '') return b == null || b === '' ? 0 : 1
  if (b == null || b === '') return -1
  const x = Number(a), y = Number(b)
  return !Number.isNaN(x) && !Number.isNaN(y) ? x - y : String(a).localeCompare(String(b))
}
function rows(table, { q, sort, dir, offset, limit }) {
  const desc = dir === 'desc'
  if (table === 'sheet_rows') {
    let { cols, rows } = sheetRows()
    if (q) { const s = q.toLowerCase(); rows = rows.filter(r => cols.some(c => r[c] != null && String(r[c]).toLowerCase().includes(s))) }
    if (cols.includes(sort)) rows.sort((a, b) => cmp(a[sort], b[sort]) * (desc ? -1 : 1))
    return { cols, total: rows.length, rows: rows.slice(offset, offset + limit).map(r => cols.map(c => r[c] ?? null)) }
  }
  const cols = columns(table)
  // long text is cut for the grid; a cell's whole text is on the drug or document page
  const pick = cols.map(c => `CASE WHEN typeof("${c}") = 'text' AND length("${c}") > 600 THEN substr("${c}", 1, 600) || '…' ELSE "${c}" END AS "${c}"`).join(', ')
  const where = q ? `WHERE ${cols.map(c => `CAST("${c}" AS TEXT) LIKE ?1`).join(' OR ')}` : ''
  const args = q ? [`%${q}%`] : []
  const order = cols.includes(sort) ? `ORDER BY "${sort}" IS NULL, "${sort}" ${desc ? 'DESC' : 'ASC'}` : ''
  const total = db.prepare(`SELECT count(*) AS n FROM ${table} ${where}`).get(...args).n
  const out = db.prepare(`SELECT ${pick} FROM ${table} ${where} ${order} LIMIT ${limit} OFFSET ${offset}`).all(...args)
  return { cols, total, rows: out.map(r => cols.map(c => r[c])) }
}

function drug(id) {
  const d = db.prepare('SELECT * FROM drugs WHERE id = ?').get(id)
  if (!d) return null
  return {
    drug: d,
    trials: db.prepare(`SELECT nct_id, title, phases, study_type, allocation, enrollment, status, sponsor_class, in_sheet, start_date,
      primary_completion_date, results_first_posted, primary_done_before_approval FROM drug_trial_timing WHERE drug_id = ?
      ORDER BY primary_completion_date IS NULL, primary_completion_date`).all(id),
    documents: db.prepare('SELECT id, doc_type, doc_date, pages, source_url, notes FROM documents WHERE drug_id = ? ORDER BY doc_type').all(id),
    submissions: d.application_number ? db.prepare(`SELECT submission_type, submission_number, status_date, class_description, review_priority
      FROM submissions WHERE application_number = ? ORDER BY status_date`).all(d.application_number) : [],
  }
}
function documentPage(id, page) {
  const d = db.prepare(`SELECT d.id, d.drug_id, d.title, d.doc_type, d.doc_date, d.pages, d.source_url, d.notes, g.name AS drug
    FROM documents d LEFT JOIN drugs g ON g.id = d.drug_id WHERE d.id = ?`).get(id)
  if (!d) return null
  const p = Math.min(Math.max(1, page || 1), d.pages || 1)
  return { ...d, page: p, text: db.prepare('SELECT text FROM pages WHERE document_id = ? AND page = ?').get(id, p)?.text ?? '' }
}
// full text over the documents' pages: every word must be on the page; "quoted words" stay together
function search(q, type) {
  const terms = (q.match(/"[^"]+"|[\p{L}\p{N}][\p{L}\p{N}\-']*/gu) || []).map(t => `"${t.replace(/"/g, '')}"`)
  if (!terms.length) return { total: 0, hits: [], types: [] }
  const match = terms.join(' ')
  const filter = type ? 'AND d.doc_type = ?2' : ''
  const args = type ? [match, type] : [match]
  const total = db.prepare(`SELECT count(*) AS n FROM pages_fts f JOIN documents d ON d.id = f.document_id WHERE pages_fts MATCH ?1 ${filter}`).get(...args).n
  const hits = db.prepare(`SELECT f.document_id AS id, f.page, d.title, d.doc_type, g.name AS drug, g.approval_date,
    snippet(pages_fts, 2, '\u0001', '\u0002', ' … ', 40) AS snippet
    FROM pages_fts f JOIN documents d ON d.id = f.document_id LEFT JOIN drugs g ON g.id = d.drug_id
    WHERE pages_fts MATCH ?1 ${filter} ORDER BY rank LIMIT 100`).all(...args)
  const types = db.prepare('SELECT doc_type AS type, count(*) AS n FROM documents GROUP BY 1 ORDER BY 2 DESC').all()
  return { total, hits, types }
}

// ---- http
function send(res, status, body, headers = {}) {
  const raw = Buffer.isBuffer(body) || typeof body === 'string'
  res.writeHead(status, { 'Cache-Control': 'no-store', ...(raw ? {} : { 'Content-Type': 'application/json; charset=utf-8' }), ...headers })
  res.end(raw ? body : JSON.stringify(body))
}
async function readJson(req) {
  let size = 0; const chunks = []
  for await (const c of req) { size += c.length; if (size > 1e5) throw new Error('too large'); chunks.push(c) }
  try { return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {} } catch { return {} }
}
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  const p = u.pathname
  try {
    if (p === BASE) return send(res, 302, '', { Location: BASE + '/' })
    if (!p.startsWith(BASE + '/')) return send(res, 404, 'Not found')
    const at = p.slice(BASE.length)
    if (at === '/health') return send(res, 200, { ok: true })
    if (at === '/') {
      const html = fs.readFileSync(path.join(HERE, 'public', 'index.html'), 'utf8').replaceAll('{{BASE}}', BASE)
      return send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8' })
    }
    if (at === '/api/login' && req.method === 'POST') return await login(req, res)
    if (at === '/api/logout' && req.method === 'POST') return send(res, 200, { ok: true }, { 'Set-Cookie': `${COOKIE}=; Path=${BASE}; Max-Age=0` })
    const who = whoIs(req)
    // a year's report (reports/<year>/ in the data folder: the page and its spreadsheet), for people signed in
    const rep = at.match(/^\/reports\/(\d{4})(?:\/([^/]*))?$/)   // ola.cx drops a trailing slash, so both forms
    if (rep) {
      if (!who) return send(res, 302, '', { Location: BASE + '/' })
      const name = decodeURIComponent(rep[2] || '') || 'index.html'
      const file = path.join(DATA, 'reports', rep[1], path.basename(name))
      if (!fs.existsSync(file)) return send(res, 404, 'Not found')
      const type = { '.html': 'text/html; charset=utf-8', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.json': 'application/json; charset=utf-8' }[path.extname(file)] || 'application/octet-stream'
      return send(res, 200, fs.readFileSync(file), { 'Content-Type': type })
    }
    if (at === '/api/me') return send(res, who ? 200 : 401, who ? { name: who } : { error: 'signed out' })
    if (!who) return send(res, 401, { error: 'signed out' })
    if (at === '/api/sheets') return send(res, 200, {
      sheets: SHEETS.map(([id, name]) => ({ id, name, rows: count(id) })).filter(s => s.rows > 0),
      pages: count('pages'),
    })
    if (at === '/api/rows') {
      const table = u.searchParams.get('sheet')
      if (!NAMES.has(table)) return send(res, 404, { error: 'no such sheet' })
      return send(res, 200, rows(table, {
        q: (u.searchParams.get('q') || '').trim(), sort: u.searchParams.get('sort'), dir: u.searchParams.get('dir'),
        offset: Math.max(0, Number(u.searchParams.get('offset')) || 0), limit: Math.min(1000, Number(u.searchParams.get('limit')) || 300),
      }))
    }
    if (at === '/api/drug') { const d = drug(u.searchParams.get('id')); return send(res, d ? 200 : 404, d || { error: 'no such drug' }) }
    if (at === '/api/document') {
      const d = documentPage(u.searchParams.get('id'), Number(u.searchParams.get('page')))
      return send(res, d ? 200 : 404, d || { error: 'no such document' })
    }
    if (at === '/api/search') return send(res, 200, search(u.searchParams.get('q') || '', u.searchParams.get('type') || ''))
    send(res, 404, { error: 'not found' })
  } catch (e) { log('error', p, e.message); send(res, 500, { error: String(e.message || e) }) }
}).listen(PORT, '127.0.0.1', () => log(`FDA study: http://localhost:${PORT}${BASE}/`))
