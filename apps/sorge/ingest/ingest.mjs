// Adds the documents listed in a manifest to the library: downloads each file, takes its text page by page, keeps the
// PDF under docs/<id>.pdf and writes documents + pages (+ the full-text index, by trigger) into library.db.
//   node ingest/ingest.mjs ingest/manifests/<name>.json [more.json ...] --chapter <id> [--only <id>] [--dry-run] [--pause <seconds>]
//     [--meta] [--clean]
// --chapter: the chapter the documents belong to (an entry's own chapter_id wins); every document must have one. The
//   manifests made before 2026-12-11 are all German reunification's: --chapter german-reunification.
// --meta: for documents already in, rewrite their catalogue entry from the manifest (title, date, notes...), keep the text.
// --clean: delete each downloaded file (and a handed-over local_file) once its document is in (the mini's disk is small);
//   lib/jobs.mjs runs collections with it.
// Data folder: $SORGE_DATA, default ~/sorge. Runs on the Mac mini (it has pdftotext, pdftoppm and tesseract).
//
// A manifest is a JSON array, one entry per document:
//   { id, chapter_id, repository_id, title, doc_type, doc_date, participants, source_url, file_url, format, citation, notes,
//     ocr_lang, collected, request_note }
// file_url is the file that is downloaded (defaults to source_url); format is "pdf" (default) or "html".
// For "html", the entry may give `selector_start` / `selector_end`: text markers between which the transcript lies.
// For "pdf", `file_pages: "94-114"` keeps only those pages of the downloaded file (one document out of a compendium);
// entries that share a file give the same `file_key`, so it is downloaded once.
// `local_file: "incoming/<folder>/<name>.pdf"` (relative to the data folder) takes a file handed over by hand instead
// of downloading one; such files are copied to the mini by hand and never committed.
//
// Idempotent: a document already in the library with its pages is skipped; files already downloaded are reused.
// Polite: one request at a time, a pause between requests (default 3 s), a plain User-Agent, and the run stops at the
// first 429 or 503 instead of retrying.
import { DatabaseSync } from 'node:sqlite'
import { execFileSync, execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { initLibrary } from '../db/init.mjs'

const UA = 'Mozilla/5.0 (compatible; research-library-fetcher/1.0)'
const args = process.argv.slice(2)
const flag = n => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v }
const has = n => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true }
const only = flag('--only'), pause = Number(flag('--pause') ?? 3) * 1000, dry = has('--dry-run'), metaOnly = has('--meta')
const chapterFlag = flag('--chapter'), clean = has('--clean')
if (!args.length) { console.error('usage: node ingest/ingest.mjs <manifest.json> [...] --chapter <id> [--only id] [--dry-run] [--pause s] [--clean]'); process.exit(1) }

const DATA = process.env.SORGE_DATA || path.join(os.homedir(), 'sorge')
const DOCS = path.join(DATA, 'docs'), CACHE = path.join(DATA, 'cache', 'files')
fs.mkdirSync(DOCS, { recursive: true }); fs.mkdirSync(CACHE, { recursive: true })
const LIB = path.join(DATA, 'library.db')
initLibrary(LIB)
const db = new DatabaseSync(LIB)
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 10000;')
const ENV = { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH}` }
const run = (cmd, a, opts = {}) => execFileSync(cmd, a, { env: ENV, maxBuffer: 1 << 28, ...opts })
const runAsync = (cmd, a) => new Promise((res, rej) => execFile(cmd, a, { env: ENV, maxBuffer: 1 << 28 }, (e, out) => e ? rej(e) : res(out)))

const sleep = ms => new Promise(r => setTimeout(r, ms))
let lastFetch = 0
class Stop extends Error {}
async function download(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return 'cached'
  const wait = lastFetch + pause - Date.now()
  if (wait > 0) await sleep(wait)
  lastFetch = Date.now()
  const r = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' })
  if (r.status === 429 || r.status === 503) throw new Stop(`${r.status} from ${new URL(url).host}: stopping the run`)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const buf = Buffer.from(await r.arrayBuffer())
  fs.writeFileSync(dest + '.part', buf); fs.renameSync(dest + '.part', dest)
  return 'fetched'
}

// a page's own text is usable when it has a fair number of real words
const words = t => (t.match(/\p{L}{3,}/gu) || []).length   // any script: Latin, Cyrillic...
const tidy = t => t.replace(/\f/g, '').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim()

// OCR of one page: render at 300 dpi, tesseract it. A language other than English (an entry's `ocr_lang`, e.g. "deu",
// "rus", "deu+eng") is read with the models in <data>/tessdata/ (tessdata_fast files, eng included).
const TESSDATA = path.join(DATA, 'tessdata')
async function ocrPage(file, p, lang = 'eng') {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sorge-ocr-'))
  try {
    await runAsync('pdftoppm', ['-r', '300', '-gray', '-f', String(p), '-l', String(p), '-png', file, path.join(tmp, 'p')])
    const img = fs.readdirSync(tmp).find(f => f.endsWith('.png'))
    const langArgs = lang === 'eng' ? [] : ['--tessdata-dir', TESSDATA, '-l', lang]
    return tidy(await runAsync('tesseract', [path.join(tmp, img), '-', '--psm', '6', ...langArgs]))
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

// pages without a usable text layer are read by OCR, OCR_JOBS at a time (default 4)
async function pdfPages(file, lang) {
  const info = run('pdfinfo', [file]).toString()
  const n = Number(info.match(/^Pages:\s+(\d+)/m)?.[1] || 0)
  const pages = [], ocred = [], need = []
  for (let p = 1; p <= n; p++) {
    pages.push(tidy(run('pdftotext', ['-layout', '-f', String(p), '-l', String(p), file, '-']).toString()))
    if (words(pages[p - 1]) < 25) need.push(p)
  }
  const jobs = Number(process.env.OCR_JOBS || 4)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(jobs, need.length) }, async () => {
    while (next < need.length) {
      const p = need[next++]
      const o = await ocrPage(file, p, lang)
      if (words(o) > words(pages[p - 1])) { pages[p - 1] = o; ocred.push(p) }
    }
  }))
  ocred.sort((a, b) => a - b)
  return { pages, ocred }
}

// where a marker stands in the text, whatever the spaces and line breaks between its words (tags leave them behind)
function findMarker(s, marker) {
  const m = s.match(new RegExp(marker.trim().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*')))
  return m ? m.index : -1
}
// HTML transcript: the text between two markers, split into pages of about 4,000 characters at paragraph breaks.
// Headers, footers and menus are left out; when the start marker stands in one of them (an article's own <header> with
// its byline: Zoellick's essays, 2026-12-15), the page is read again with them in.
function htmlPages(file, e) {
  const raw = fs.readFileSync(file, 'utf8')
  let s = htmlText(raw, 'script|style|nav|header|footer')
  if (e.selector_start) {
    let i = findMarker(s, e.selector_start)
    if (i < 0) { s = htmlText(raw, 'script|style'); i = findMarker(s, e.selector_start) }
    if (i < 0) throw new Error('start marker not found')
    s = s.slice(i)
  }
  if (e.selector_end) { const i = findMarker(s, e.selector_end); if (i > 0) s = s.slice(0, i) }
  const paras = s.split(/\n\s*\n/).map(x => x.replace(/[ \t]+/g, ' ').trim()).filter(Boolean)
  const pages = []; let cur = ''
  for (const p of paras) { if (cur && cur.length + p.length > 4000) { pages.push(cur); cur = '' } cur += (cur ? '\n\n' : '') + p }
  if (cur) pages.push(cur)
  return { pages, ocred: [] }
}
function htmlText(raw, drop) {
  let s = raw.replace(new RegExp(`<(${drop})\\b[\\s\\S]*?<\\/\\1>`, 'gi'), '')
  s = s.replace(/<\/(p|div|h\d|li|tr|blockquote)>|<br\s*\/?>/gi, '\n\n').replace(/<[^>]+>/g, '')
  s = s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#0?39;|&rsquo;|&lsquo;/g, "'").replace(/&ldquo;|&rdquo;/g, '"').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&sect;/g, '§').replace(/&pound;/g, '£')
  return s
}

const has_ = db.prepare('SELECT pages, (SELECT count(*) FROM pages WHERE document_id = ?1) AS n FROM documents WHERE id = ?1')
const insDoc = db.prepare(`INSERT INTO documents (id, chapter_id, repository_id, title, doc_type, doc_date, participants, source_url, citation, file,
  pages, added_at, notes, collected, request_note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(id) DO UPDATE SET chapter_id = excluded.chapter_id, repository_id = excluded.repository_id, title = excluded.title, doc_type = excluded.doc_type,
  doc_date = excluded.doc_date, participants = excluded.participants, source_url = excluded.source_url, citation = excluded.citation,
  file = excluded.file, pages = excluded.pages, notes = excluded.notes, collected = excluded.collected, request_note = excluded.request_note`)
const updMeta = db.prepare(`UPDATE documents SET title = ?, doc_type = ?, doc_date = ?, participants = ?, source_url = ?, citation = ?,
  notes = ?, collected = ?, request_note = ? WHERE id = ?`)
const delPages = db.prepare('DELETE FROM pages WHERE document_id = ?')
const insPage = db.prepare('INSERT INTO pages (document_id, page, text) VALUES (?,?,?)')
const repos = new Set(db.prepare('SELECT id FROM repositories').all().map(r => r.id))
const chapterIds = new Set(db.prepare('SELECT id FROM chapters').all().map(r => r.id))
if (chapterFlag && !chapterIds.has(chapterFlag)) { console.error(`no chapter "${chapterFlag}"; the chapters are: ${[...chapterIds].join(', ')}`); process.exit(1) }

const tally = { added: 0, skipped: 0, failed: [] }
try {
  for (const m of args) {
    const entries = JSON.parse(fs.readFileSync(m, 'utf8'))
    console.log(`${m}: ${entries.length} entries`)
    for (const e of entries) {
      if (only && e.id !== only) continue
      if (!e.id || !e.title || !repos.has(e.repository_id)) { tally.failed.push([e.id, 'bad entry (id, title or repository)']); console.log(`FAILED ${e.id}: bad entry (id, title or repository)`); continue }
      const chapter = e.chapter_id || chapterFlag
      if (!chapterIds.has(chapter)) { tally.failed.push([e.id, chapter ? `no chapter "${chapter}"` : 'no chapter: give --chapter']); console.log(`FAILED ${e.id}: no chapter`); continue }
      const have = has_.get(e.id)
      if (have && have.n > 0) {
        if (metaOnly) {
          const old = db.prepare('SELECT notes FROM documents WHERE id = ?').get(e.id).notes || ''
          const ocr = old.match(/Text of pages? [\d, ]+ read by OCR[^.]*\.[^.]*\./)?.[0]
          updMeta.run(e.title, e.doc_type ?? null, e.doc_date ?? null, e.participants ?? null, e.source_url ?? e.file_url ?? null, e.citation ?? null,
            [e.notes, ocr].filter(Boolean).join(' ') || null, e.collected ?? 'agent', e.request_note ?? null, e.id)
          tally.updated = (tally.updated || 0) + 1
        } else tally.skipped++
        continue
      }
      const fmt = e.format || 'pdf', url = e.file_url || e.source_url
      if (dry) { console.log(`would add ${e.id} from ${url}`); continue }
      try {
        let cached = path.join(CACHE, `${e.file_key || e.id}.${fmt === 'html' ? 'html' : 'pdf'}`)
        let how
        if (e.local_file) {   // a file handed over by hand, already on this machine under the data folder
          const src = path.join(DATA, e.local_file)
          if (!fs.existsSync(src)) throw new Error(`local file missing: ${src}`)
          fs.copyFileSync(src, cached); how = 'local'
        } else how = await download(url, cached)
        if (fmt === 'pdf' && e.file_pages) {
          const [a, b] = String(e.file_pages).split('-').map(Number)
          const cut = path.join(CACHE, `${e.id}.pdf`)
          if (!fs.existsSync(cut)) run('qpdf', ['--warning-exit-0', '--empty', '--pages', cached, `${a}-${b || a}`, '--', cut])
          cached = cut
        }
        const { pages, ocred } = fmt === 'html' ? htmlPages(cached, e) : await pdfPages(cached, e.ocr_lang)
        if (!pages.some(p => words(p) > 0)) throw new Error('no text on any page')
        let file = null
        if (fmt === 'pdf') { fs.copyFileSync(cached, path.join(DOCS, `${e.id}.pdf`)); file = `${e.id}.pdf` }
        const notes = [e.notes, ocred.length ? `Text of page${ocred.length > 1 ? 's' : ''} ${ocred.join(', ')} read by OCR (tesseract) from the scan: rough, check against the PDF.` : '']
          .filter(Boolean).join(' ')
        db.exec('BEGIN')
        insDoc.run(e.id, chapter, e.repository_id, e.title, e.doc_type ?? null, e.doc_date ?? null, e.participants ?? null, e.source_url ?? url,
          e.citation ?? null, file, pages.length, new Date().toISOString(), notes || null, e.collected ?? 'agent', e.request_note ?? null)
        delPages.run(e.id)
        pages.forEach((t, i) => insPage.run(e.id, i + 1, t))
        db.exec('COMMIT')
        tally.added++
        console.log(`added ${e.id}: ${pages.length} pages${ocred.length ? `, OCR on ${ocred.length}` : ''} (${how})`)
        if (clean) {
          // shared files (file_key) stay until the run ends; a document's own download goes now
          if (!e.file_key) fs.rmSync(path.join(CACHE, `${e.id}.${fmt === 'html' ? 'html' : 'pdf'}`), { force: true })
          if (e.file_pages) fs.rmSync(path.join(CACHE, `${e.id}.pdf`), { force: true })
          if (e.local_file && e.local_file.startsWith('jobs/')) fs.rmSync(path.join(DATA, e.local_file), { force: true })
        }
      } catch (err) {
        if (db.isTransaction) db.exec('ROLLBACK')
        if (err instanceof Stop) throw err
        tally.failed.push([e.id, String(err.message || err)])
        console.log(`FAILED ${e.id}: ${err.message || err}`)
      }
    }
  }
} catch (err) {
  console.log(`STOPPED: ${err.message}`)
}
if (clean) for (const m of args) for (const e of JSON.parse(fs.readFileSync(m, 'utf8'))) if (e.file_key) {
  for (const x of ['pdf', 'html']) fs.rmSync(path.join(CACHE, `${e.file_key}.${x}`), { force: true })
}
console.log(`\n${tally.added} added, ${tally.skipped} already in${tally.updated ? `, ${tally.updated} catalogue entries rewritten` : ''}, ${tally.failed.length} failed`)
for (const [id, why] of tally.failed) console.log(`  ${id}: ${why}`)
const n = db.prepare('SELECT count(*) AS d, (SELECT count(*) FROM pages) AS p FROM documents').get()
console.log(`library: ${n.d} documents, ${n.p} pages`)
db.close()
