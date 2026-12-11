// The few writes the app itself makes to library.db: a new chapter, a chapter's leads, a repository a collection
// brings in. Documents are only ever written by ingest/ingest.mjs (run by lib/jobs.mjs). The chat agent reaches these
// through its tools (lib/tools.mjs), never through SQL of its own.
import { DatabaseSync } from 'node:sqlite'
import { LIBRARY_DB } from './config.mjs'

let _db
const db = () => {
  if (!_db) { _db = new DatabaseSync(LIBRARY_DB); _db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 10000;') }
  return _db
}
const now = () => new Date().toISOString()
export const slug = s => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)

export const chapters = {
  list: () => db().prepare(`SELECT c.*, (SELECT count(*) FROM documents d WHERE d.chapter_id = c.id) AS documents,
      (SELECT count(*) FROM offline_materials o WHERE o.chapter_id = c.id) AS offline,
      (SELECT count(*) FROM leads l WHERE l.chapter_id = c.id) AS leads
    FROM chapters c ORDER BY c.position, c.created_at`).all(),
  get: id => db().prepare('SELECT * FROM chapters WHERE id = ?').get(String(id)),
  titles: () => Object.fromEntries(db().prepare('SELECT id, title FROM chapters').all().map(c => [c.id, c.title])),
  create({ title, description, by }) {
    const t = String(title || '').replace(/\s+/g, ' ').trim()
    if (!t) throw new Error('a chapter needs a title')
    const id = slug(t)
    if (!id) throw new Error(`cannot make an id from "${t}"`)
    if (chapters.get(id)) throw new Error(`there is already a chapter "${chapters.get(id).title}" (${id})`)
    const pos = db().prepare('SELECT coalesce(max(position), 0) + 1 AS p FROM chapters').get().p
    db().prepare(`INSERT INTO chapters (id, title, description, position, translate, created_at, created_by) VALUES (?,?,?,?,0,?,?)`)
      .run(id, t, String(description || '').trim() || null, pos, now(), by)
    return chapters.get(id)
  },
  // removes a chapter that holds nothing (for a check, or one started by mistake)
  removeEmpty(id) {
    const c = chapters.list().find(x => x.id === id)
    if (!c) throw new Error(`no chapter ${id}`)
    if (c.documents || c.offline) throw new Error(`chapter ${id} still holds ${c.documents} documents and ${c.offline} materials not online`)
    db().prepare('DELETE FROM leads WHERE chapter_id = ?').run(id)
    // repositories added for it go too, unless another chapter's documents come from them
    db().prepare(`DELETE FROM repositories WHERE chapter_id = ? AND id NOT IN (SELECT repository_id FROM documents WHERE repository_id IS NOT NULL)
      AND id NOT IN (SELECT repository_id FROM offline_materials WHERE repository_id IS NOT NULL)`).run(id)
    db().prepare('UPDATE repositories SET chapter_id = NULL WHERE chapter_id = ?').run(id)
    db().prepare('DELETE FROM chapters WHERE id = ?').run(id)
  },
}

export function mustChapter(id) {
  const c = chapters.get(id)
  if (!c) throw new Error(`no chapter "${id}"; the chapters are: ${chapters.list().map(x => `${x.id} (${x.title})`).join(', ')}`)
  return c
}

export const leads = {
  list: chapter => db().prepare('SELECT * FROM leads WHERE chapter_id = ? ORDER BY rowid').all(String(chapter))
    .map(l => ({ ...l, documents: JSON.parse(l.documents || '[]') })),
  save(chapter, items, by, note) {
    mustChapter(chapter)
    const ins = db().prepare(`INSERT INTO leads (id, chapter_id, name, language, what, where_url, lacking, estimate, online, documents,
      added_at, collected, request_note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    const ids = []
    db().exec('BEGIN')
    try {
      for (const l of items) {
        let id = `${chapter}-${slug(l.name)}`.slice(0, 90), n = 2
        while (db().prepare('SELECT 1 FROM leads WHERE id = ?').get(id)) id = `${chapter}-${slug(l.name)}-${n++}`
        ins.run(id, chapter, l.name, l.language ?? null, l.what ?? null, l.where ?? null, l.lacking ?? null, l.estimate ?? null,
          l.online ?? null, JSON.stringify(l.documents || []), now(), by, note ?? null)
        ids.push(id)
      }
      db().exec('COMMIT')
    } catch (e) { db().exec('ROLLBACK'); throw e }
    return ids
  },
}

export const repositories = {
  ids: () => new Set(db().prepare('SELECT id FROM repositories').all().map(r => r.id)),
  list: () => db().prepare('SELECT id, name, chapter_id FROM repositories ORDER BY rowid').all(),
  // a repository a collection found: added once, never overwritten here
  add(r, chapter) {
    const cols = ['id', 'chapter_id', 'name', 'holder', 'url', 'access', 'notes', 'description', 'relevant', 'holding', 'missing', 'completeness', 'last_checked']
    const v = { ...r, chapter_id: chapter }
    db().prepare(`INSERT OR IGNORE INTO repositories (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(',')})`)
      .run(...cols.map(c => v[c] == null ? null : String(v[c])))
  },
}

// for a check chapter: its documents, pages and PDFs go (the PDFs are removed by the caller)
export function removeChapterDocuments(chapter) {
  const ids = db().prepare('SELECT id FROM documents WHERE chapter_id = ?').all(chapter).map(r => r.id)
  db().exec('BEGIN')
  for (const id of ids) {
    db().prepare('DELETE FROM pages WHERE document_id = ?').run(id)
    db().prepare('DELETE FROM summaries WHERE document_id = ?').run(id)
    db().prepare('DELETE FROM documents WHERE id = ?').run(id)
  }
  db().prepare('DELETE FROM offline_materials WHERE chapter_id = ?').run(chapter)
  db().exec('COMMIT')
  return ids
}

export const documentIds = chapter => db().prepare('SELECT id FROM documents WHERE chapter_id = ?').all(chapter).map(r => r.id)
export const documentExists = id => !!db().prepare('SELECT 1 FROM documents WHERE id = ?').get(id)
