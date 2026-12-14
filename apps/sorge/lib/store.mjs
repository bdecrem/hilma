// The app's own state (conversations and their events, translations, collections) in app.db. The library itself is library.db, which
// this process only ever reads (see db.mjs).
import { DatabaseSync } from 'node:sqlite'
import crypto from 'node:crypto'
import { APP_DB } from './config.mjs'

const db = new DatabaseSync(APP_DB)
db.exec(`
PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, title TEXT, author TEXT, created TEXT, updated TEXT,
  session_id TEXT, last_seq INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS events (chat_id TEXT, seq INTEGER, t TEXT, type TEXT, data TEXT, PRIMARY KEY (chat_id, seq));
-- English translations of pages of the documents not in English, made when a reader asks for one, kept for the next
CREATE TABLE IF NOT EXISTS translations (document_id TEXT, page INTEGER, text TEXT NOT NULL, model TEXT, made_at TEXT,
  by_user TEXT, PRIMARY KEY (document_id, page));
-- collections (2026-12-11): one request to bring documents from one source into one chapter. lib/jobs.mjs runs them.
-- state: waiting (for Bart's OK), queued, collecting (the collector is at work), adding (into the library), done,
-- failed, cancelled. approval: null (not needed), asked, yes, no. limit_docs: the most it may add (50, or what Bart approved)
CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, chapter_id TEXT NOT NULL, chat_id TEXT, requested_by TEXT NOT NULL,
  request_note TEXT, title TEXT NOT NULL, what TEXT NOT NULL, estimate INTEGER NOT NULL, limit_docs INTEGER NOT NULL,
  state TEXT NOT NULL, approval TEXT, approval_reason TEXT, asked_at TEXT, decided_by TEXT, decided_at TEXT,
  found INTEGER DEFAULT 0, added INTEGER DEFAULT 0, total INTEGER, not_got TEXT, summary TEXT, error TEXT, parent_id TEXT,
  cost_usd REAL, created TEXT, updated TEXT, started TEXT, finished TEXT);
CREATE INDEX IF NOT EXISTS jobs_chat ON jobs(chat_id);
-- week_reset: Bart set the count of the week's collecting back to 0 at this time (jobs-cli reset-week)
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
`)
// the chapters a conversation is about, set by the agent (label_conversation): a JSON array of chapter ids. When the
// column is new, the conversations already there were all about German reunification.
if (!db.prepare('PRAGMA table_info(chats)').all().some(c => c.name === 'chapters')) {
  db.exec('ALTER TABLE chats ADD COLUMN chapters TEXT')
  db.prepare(`UPDATE chats SET chapters = '["german-reunification"]'`).run()
}

export const now = () => new Date().toISOString()
export const newId = () => crypto.randomBytes(5).toString('hex')

export const chats = {
  list: () => db.prepare('SELECT id, title, author, created, updated, chapters FROM chats ORDER BY updated DESC').all()
    .map(c => ({ ...c, chapters: JSON.parse(c.chapters || '[]') })),
  setChapters: (id, ids) => db.prepare('UPDATE chats SET chapters = ? WHERE id = ?').run(JSON.stringify(ids), id),
  get: id => db.prepare('SELECT * FROM chats WHERE id = ?').get(id),
  create({ title, author }) {
    const id = newId(), t = now()
    db.prepare('INSERT INTO chats (id, title, author, created, updated) VALUES (?,?,?,?,?)').run(id, title, author, t, t)
    return id
  },
  setSession: (id, sid) => db.prepare('UPDATE chats SET session_id = ? WHERE id = ?').run(sid, id),
  touch: id => db.prepare('UPDATE chats SET updated = ? WHERE id = ?').run(now(), id),
  nextSeq: id => db.prepare('UPDATE chats SET last_seq = last_seq + 1 WHERE id = ? RETURNING last_seq').get(id).last_seq,
  remove(id) {
    db.prepare('DELETE FROM events WHERE chat_id = ?').run(id)
    db.prepare('DELETE FROM chats WHERE id = ?').run(id)
  },
}

export const events = {
  add(chatId, ev) {
    const { seq, t, type, ...data } = ev
    db.prepare('INSERT INTO events (chat_id, seq, t, type, data) VALUES (?,?,?,?,?)').run(chatId, seq, t, type, JSON.stringify(data))
  },
  list(chatId, after = 0) {
    return db.prepare('SELECT seq, t, type, data FROM events WHERE chat_id = ? AND seq > ? ORDER BY seq').all(chatId, after)
      .map(r => ({ seq: r.seq, t: r.t, type: r.type, ...JSON.parse(r.data) }))
  },
}

export const translations = {
  get: (id, page) => db.prepare('SELECT text FROM translations WHERE document_id = ? AND page = ?').get(id, page)?.text ?? null,
  // every translated page of a document, as { page: text }
  forDocument: id => Object.fromEntries(db.prepare('SELECT page, text FROM translations WHERE document_id = ?').all(id).map(r => [r.page, r.text])),
  save: (id, page, text, model, by) => db.prepare(`INSERT INTO translations (document_id, page, text, model, made_at, by_user) VALUES (?,?,?,?,?,?)
    ON CONFLICT(document_id, page) DO UPDATE SET text = excluded.text, model = excluded.model, made_at = excluded.made_at, by_user = excluded.by_user`)
    .run(id, page, text, model, now(), by),
}

const JOB_FIELDS = ['chapter_id', 'chat_id', 'requested_by', 'request_note', 'title', 'what', 'estimate', 'limit_docs', 'state',
  'approval', 'approval_reason', 'asked_at', 'decided_by', 'decided_at', 'found', 'added', 'total', 'not_got', 'summary', 'error',
  'parent_id', 'cost_usd', 'started', 'finished']
const jobRow = r => r && ({ ...r, not_got: JSON.parse(r.not_got || '[]') })
export const jobs = {
  create(j) {
    const id = newId(), t = now()
    const cols = JOB_FIELDS.filter(k => j[k] !== undefined)
    db.prepare(`INSERT INTO jobs (id, created, updated, ${cols.join(', ')}) VALUES (?,?,?,${cols.map(() => '?').join(',')})`)
      .run(id, t, t, ...cols.map(k => k === 'not_got' ? JSON.stringify(j[k]) : j[k]))
    return id
  },
  get: id => jobRow(db.prepare('SELECT * FROM jobs WHERE id = ?').get(id)),
  update(id, fields) {
    const cols = Object.keys(fields).filter(k => JOB_FIELDS.includes(k))
    if (!cols.length) return
    db.prepare(`UPDATE jobs SET updated = ?, ${cols.map(k => `${k} = ?`).join(', ')} WHERE id = ?`)
      .run(now(), ...cols.map(k => k === 'not_got' ? JSON.stringify(fields[k]) : fields[k]), id)
  },
  // only moves a job on when it is still in one of the states given (so two hands cannot both start or cancel it)
  move(id, from, fields) {
    const cols = Object.keys(fields).filter(k => JOB_FIELDS.includes(k))
    return db.prepare(`UPDATE jobs SET updated = ?, ${cols.map(k => `${k} = ?`).join(', ')} WHERE id = ? AND state IN (${from.map(() => '?').join(',')})`)
      .run(now(), ...cols.map(k => fields[k]), id, ...from).changes === 1
  },
  list({ chat, chapter, states } = {}) {
    const w = [], a = []
    if (chat) { w.push('chat_id = ?'); a.push(chat) }
    if (chapter) { w.push('chapter_id = ?'); a.push(chapter) }
    if (states) { w.push(`state IN (${states.map(() => '?').join(',')})`); a.push(...states) }
    return db.prepare(`SELECT * FROM jobs ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY created`).all(...a).map(jobRow)
  },
  // the request Bart answers with a text: the most recently asked one still waiting
  lastAsked: () => jobRow(db.prepare(`SELECT * FROM jobs WHERE state = 'waiting' AND approval = 'asked' ORDER BY asked_at DESC LIMIT 1`).get()),
  // documents collected in the last 7 days, counting what running and queued collections may still add
  committedWeek() {
    let since = new Date(Date.now() - 7 * 864e5).toISOString()
    const reset = db.prepare(`SELECT value FROM settings WHERE key = 'week_reset'`).get()?.value
    if (reset > since) since = reset
    return db.prepare(`SELECT coalesce(sum(CASE WHEN state IN ('queued', 'collecting', 'adding') THEN max(limit_docs, added) ELSE added END), 0) AS n
      FROM jobs WHERE state IN ('queued', 'collecting', 'adding') OR (coalesce(finished, updated) >= ? AND added > 0)`).get(since).n
  },
  resetWeek: () => db.prepare(`INSERT INTO settings (key, value) VALUES ('week_reset', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(new Date().toISOString()),
  remove: id => db.prepare('DELETE FROM jobs WHERE id = ?').run(id),
}
