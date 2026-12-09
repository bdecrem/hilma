// The app's own state (conversations and their events) in app.db. The library itself is library.db, which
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
`)

export const now = () => new Date().toISOString()
export const newId = () => crypto.randomBytes(5).toString('hex')

export const chats = {
  list: () => db.prepare('SELECT id, title, author, created, updated FROM chats ORDER BY updated DESC').all(),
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
