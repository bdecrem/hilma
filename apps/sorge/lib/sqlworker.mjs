// Runs one read-only operation against library.db in a child process, so a slow query never blocks the server
// and a runaway one can be killed (a worker thread can't be stopped while SQLite is busy).
import { DatabaseSync } from 'node:sqlite'
import { LANG_SQL } from './language.mjs'

let db
function open(libraryDb) {
  db = new DatabaseSync(libraryDb, { readOnly: true })
  db.exec('PRAGMA query_only = 1;')
}

function oneStatement(q) {
  const s = String(q).trim().replace(/;\s*$/, '')
  const bare = s.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"/g, '')
  if (/;\s*\S/.test(bare)) throw new Error('one statement at a time')
  return s
}
function cell(v, max) {
  if (typeof v === 'bigint') return Number(v)
  if (v instanceof Uint8Array) return `<blob ${v.length} bytes>`
  if (typeof v === 'string' && max && v.length > max) return v.slice(0, max) + `…[+${v.length - max} chars]`
  return v
}
function select(query, maxRows, cellMax) {
  const stmt = db.prepare(oneStatement(query))
  const columns = stmt.columns().map(c => c.name)
  stmt.setReturnArrays(true)
  const rows = []; let more = false
  for (const r of stmt.iterate()) {
    if (rows.length >= maxRows) { more = true; break }
    rows.push(r.map(v => cell(v, cellMax)))
  }
  return { columns, rows, more }
}
function pageRange(spec, last) {
  if (!spec) return null
  const keep = new Set()
  for (const part of String(spec).split(',')) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if (!m) throw new Error(`pages: cannot read "${part}" (use e.g. "1-3,7")`)
    for (let p = +m[1]; p <= Math.min(+(m[2] || m[1]), last); p++) keep.add(p)
  }
  return keep
}
// words typed in the app's search box, made safe for FTS5: each word a quoted prefix
const ftsWords = q => String(q).split(/\s+/).map(w => w.replace(/"/g, '')).filter(Boolean).map(w => `"${w}"*`).join(' ')

const DOC_COLS = `d.id, d.chapter_id, d.title, d.doc_type, d.doc_date, d.participants, d.repository_id, r.name AS repository,
  d.source_url, d.citation, d.file, d.pages, d.added_at, d.notes, d.collected, d.request_note`

const ops = {
  sql: ({ query, maxRows = 200, cellMax = 1500 }) => select(query, maxRows, cellMax),

  // full text over the pages, best matches first, one row per page
  search({ query, where = '1=1', limit = 25 }) {
    const base = `FROM pages_fts f JOIN pages p ON p.rowid = f.rowid JOIN documents d ON d.id = p.document_id
      WHERE pages_fts MATCH ?1 AND (${where})`
    const total = db.prepare(`SELECT count(*) AS n ${base}`).get(query).n
    const docs = db.prepare(`SELECT count(DISTINCT p.document_id) AS n ${base}`).get(query).n
    const hits = db.prepare(`SELECT d.id, d.chapter_id, d.title, d.doc_date, d.doc_type, p.page,
      snippet(pages_fts, 2, '[', ']', '…', 24) AS snippet ${base} ORDER BY f.rank LIMIT ?2`).all(query, limit)
    for (const h of hits) h.snippet = h.snippet.replace(/\s+/g, ' ')
    // the English summaries of the documents not in English (machine-written; for finding, never for quoting)
    const sbase = `FROM summaries_fts f JOIN summaries s ON s.rowid = f.rowid JOIN documents d ON d.id = s.document_id
      WHERE summaries_fts MATCH ?1 AND (${where})`
    let sumTotal = 0, summaries = []
    try {
      sumTotal = db.prepare(`SELECT count(*) AS n ${sbase}`).get(query).n
      if (sumTotal) summaries = db.prepare(`SELECT d.id, d.title, d.doc_date, d.doc_type, s.language,
        snippet(summaries_fts, 1, '[', ']', '…', 40) AS snippet ${sbase} ORDER BY f.rank LIMIT ?2`).all(query, Math.min(limit, 15))
    } catch {}   // a condition written for pages (p.) does not apply here; the page search above stands
    return { total, docs, hits, sumTotal, summaries }
  },

  document({ id, pages }) {
    // the language is given (and with it the reader's English button) only in a chapter where Bart turned translation on
    const meta = db.prepare(`SELECT ${DOC_COLS}, CASE WHEN (SELECT translate FROM chapters c WHERE c.id = d.chapter_id) = 1 THEN ${LANG_SQL} END AS language,
      s.text AS summary
      FROM documents d LEFT JOIN repositories r ON r.id = d.repository_id LEFT JOIN summaries s ON s.document_id = d.id WHERE d.id = ?`).get(String(id))
    if (!meta) throw new Error(`no document with id ${id}`)
    const all = db.prepare('SELECT page, text FROM pages WHERE document_id = ? ORDER BY page').all(String(id))
    const keep = pageRange(pages, Math.max(meta.pages || 0, all.at(-1)?.page || 0))
    return { meta, pages: keep ? all.filter(p => keep.has(p.page)) : all }
  },

  // the Library screen for one chapter: its repositories, and its documents (all, or those matching what was typed)
  library({ chapter, q, by, repo }) {
    if (!db.prepare('SELECT 1 FROM chapters WHERE id = ?').get(String(chapter))) throw new Error(`no chapter ${chapter}`)
    const repositories = db.prepare(`SELECT r.*, (SELECT count(*) FROM documents d WHERE d.repository_id = r.id AND d.chapter_id = :c) AS documents
      FROM repositories r ORDER BY r.rowid`).all({ c: chapter })
    const total = db.prepare('SELECT count(*) AS n FROM documents WHERE chapter_id = ?').get(chapter).n
    // who brought them in, with a count each, for the filter
    const collectors = db.prepare(`SELECT coalesce(collected, 'agent') AS value, count(*) AS n FROM documents WHERE chapter_id = ? GROUP BY 1 ORDER BY n DESC`).all(chapter)
    const conds = ['d.chapter_id = :chapter'], args = { chapter: String(chapter) }
    if (q && String(q).trim()) {
      args.like = `%${String(q).trim()}%`
      args.fts = ftsWords(q) || '""'
      conds.push(`(d.title LIKE :like OR d.participants LIKE :like OR d.doc_type LIKE :like OR d.citation LIKE :like OR r.name LIKE :like
          OR d.id IN (SELECT document_id FROM pages_fts WHERE pages_fts MATCH :fts)
          OR d.id IN (SELECT document_id FROM summaries_fts WHERE summaries_fts MATCH :fts))`)
    }
    if (by && String(by).trim()) { args.by = String(by).trim(); conds.push(`coalesce(d.collected, 'agent') = :by`) }
    if (repo && String(repo).trim()) { args.repo = String(repo).trim(); conds.push('d.repository_id = :repo') }
    const documents = db.prepare(`SELECT ${DOC_COLS} FROM documents d LEFT JOIN repositories r ON r.id = d.repository_id
      WHERE ${conds.join(' AND ')} ORDER BY d.doc_date, d.title LIMIT 2000`).all(args)
    const offline = db.prepare(`SELECT o.*, r.name AS repository FROM offline_materials o
      LEFT JOIN repositories r ON r.id = o.repository_id WHERE o.chapter_id = ? ORDER BY o.rowid`).all(chapter)
    return { repositories, total, collectors, documents, offline }
  },

  // the Sources view: each repository's text (from repositories.json) with what we hold from it, counted now
  // for one chapter: the repositories added for it or holding anything of it, counted for that chapter only
  sources({ chapter }) {
    if (!db.prepare('SELECT 1 FROM chapters WHERE id = ?').get(String(chapter))) throw new Error(`no chapter ${chapter}`)
    const repos = db.prepare(`SELECT * FROM (SELECT r.*,
        (SELECT count(*) FROM documents d WHERE d.repository_id = r.id AND d.chapter_id = :c) AS documents,
        (SELECT count(*) FROM pages p JOIN documents d ON d.id = p.document_id WHERE d.repository_id = r.id AND d.chapter_id = :c) AS pages,
        (SELECT min(doc_date) FROM documents d WHERE d.repository_id = r.id AND d.chapter_id = :c AND coalesce(doc_date, '') <> '') AS first,
        (SELECT max(doc_date) FROM documents d WHERE d.repository_id = r.id AND d.chapter_id = :c AND coalesce(doc_date, '') <> '') AS last,
        (SELECT count(*) FROM documents d WHERE d.repository_id = r.id AND d.chapter_id = :c AND coalesce(doc_type, '') <> 'oral history') AS not_oral,
        (SELECT count(*) FROM offline_materials o WHERE o.repository_id = r.id AND o.chapter_id = :c) AS offline
      FROM repositories r ORDER BY r.rowid) WHERE chapter_id = :c OR documents > 0 OR offline > 0`).all({ c: String(chapter) })
    const by = db.prepare(`SELECT coalesce(collected, 'agent') AS value, count(*) AS n FROM documents WHERE repository_id = ? AND chapter_id = ? GROUP BY 1 ORDER BY n DESC`)
    for (const r of repos) r.collected = by.all(r.id, chapter)
    return { repositories: repos }
  },

  stats() {
    const chapters = db.prepare(`SELECT c.id, c.title, c.description, c.translate,
      (SELECT count(*) FROM documents d WHERE d.chapter_id = c.id) AS documents,
      (SELECT min(doc_date) FROM documents d WHERE d.chapter_id = c.id AND coalesce(doc_date, '') <> '') AS first,
      (SELECT max(doc_date) FROM documents d WHERE d.chapter_id = c.id AND coalesce(doc_date, '') <> '') AS last,
      (SELECT count(*) FROM offline_materials o WHERE o.chapter_id = c.id) AS offline,
      (SELECT count(*) FROM leads l WHERE l.chapter_id = c.id) AS leads
      FROM chapters c ORDER BY c.position, c.created_at`).all()
    const repositories = db.prepare(`SELECT r.id, r.chapter_id, r.name, r.holder, r.access,
      (SELECT count(*) FROM documents d WHERE d.repository_id = r.id) AS documents FROM repositories r ORDER BY r.rowid`).all()
    const totals = db.prepare(`SELECT count(*) AS documents, min(doc_date) AS first, max(doc_date) AS last,
      (SELECT count(*) FROM pages) AS pages, (SELECT count(*) FROM summaries) AS summaries FROM documents`).get()
    const types = db.prepare(`SELECT doc_type AS value, count(*) AS n FROM documents GROUP BY doc_type ORDER BY n DESC`).all()
    const withText = db.prepare('SELECT count(DISTINCT document_id) AS n FROM pages').get().n
    const offline = db.prepare(`SELECT id, chapter_id, place, collection, location_in_collection, description, status FROM offline_materials ORDER BY rowid`).all()
    return { chapters, repositories, totals: { ...totals, with_text: withText }, types, offline }
  },
}

process.once('message', ({ libraryDb, op, args }) => {
  let out
  try {
    if (!ops[op]) throw new Error(`unknown op ${op}`)
    open(libraryDb)
    out = { result: ops[op](args || {}) }
  } catch (e) { out = { error: String(e?.message || e) } }
  process.send(out, () => process.exit(0))
})
