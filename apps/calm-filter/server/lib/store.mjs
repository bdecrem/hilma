// The shared store: every checked claim (a "story" in the web pages), the log of every /check call, the people who
// review stories, their reviews and rating changes, and the daily briefs on trending topics (Known Knowledge).
// One SQLite file.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export const DATA = process.env.CALM_DATA || path.join(os.homedir(), 'calm-filter')
fs.mkdirSync(DATA, { recursive: true })
export const WORK = path.join(DATA, 'work') // the empty folder the checks run in
fs.mkdirSync(WORK, { recursive: true })

const db = new DatabaseSync(path.join(DATA, 'claims.db'))
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS claims (
    id TEXT PRIMARY KEY,
    claim TEXT NOT NULL,
    norm TEXT NOT NULL,              -- lower case, words only: an exact repeat is found without a model
    status TEXT NOT NULL,            -- checking | done | failed
    verdict TEXT, summary TEXT, sources TEXT,   -- the AI's own answer
    checked_at INTEGER,              -- ms
    seconds REAL,                    -- how long the last check took
    error TEXT,
    post TEXT,                       -- the first post that asked, as JSON
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS claims_norm ON claims(norm);
  CREATE VIRTUAL TABLE IF NOT EXISTS claims_fts USING fts5(claim, id UNINDEXED);
  CREATE TABLE IF NOT EXISTS calls (
    n INTEGER PRIMARY KEY,
    at INTEGER NOT NULL,
    claim TEXT NOT NULL,             -- as asked
    claim_id TEXT,
    kind TEXT NOT NULL,              -- hit (answered from the store) | knowledge (answered from a brief) | new (a new check)
    seconds REAL,                    -- hit/knowledge: time to answer; new: time the check took, filled in when it ends
    verdict TEXT,                    -- filled in when known
    match_ms INTEGER,                -- time spent finding the same claim in the store
    post_url TEXT, author TEXT
  );
  CREATE TABLE IF NOT EXISTS feedback (
    n INTEGER PRIMARY KEY, at INTEGER NOT NULL, claim_id TEXT NOT NULL, note TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    pw TEXT NOT NULL,                -- salt:scrypt hash, both base64url
    role TEXT NOT NULL,              -- user | editor | admin
    fails INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS reviews (
    n INTEGER PRIMARY KEY,
    claim_id TEXT NOT NULL,
    by_kind TEXT NOT NULL,           -- ai | person | reader (a "Wrong? Tell us" note from the extension)
    user_id INTEGER,
    verdict TEXT,                    -- the rating proposed; none for a reader's note
    note TEXT,
    link TEXT,
    sources TEXT,                    -- the AI's sources, as JSON
    at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS reviews_claim ON reviews(claim_id, at);
  CREATE TABLE IF NOT EXISTS rating_changes (
    n INTEGER PRIMARY KEY, claim_id TEXT NOT NULL, user_id INTEGER NOT NULL,
    from_verdict TEXT, to_verdict TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS knowledge (
    id TEXT PRIMARY KEY,
    topic TEXT NOT NULL,
    story TEXT,                      -- one sentence: what the story is
    names TEXT NOT NULL,             -- JSON: the names and phrases people use for it
    established TEXT NOT NULL,       -- JSON: [{ fact, date, outlet, url }]
    unknown TEXT NOT NULL,           -- JSON: [string]
    misleading TEXT NOT NULL,        -- JSON: [{ version, sources_say, outlet, url }]
    trended_on TEXT NOT NULL,        -- the last day it was in the top ten (YYYY-MM-DD, Pacific)
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    edited_by INTEGER, edited_at INTEGER
  );
  CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5(topic, names, facts, id UNINDEXED);
  CREATE TABLE IF NOT EXISTS trend_runs (
    n INTEGER PRIMARY KEY, at INTEGER NOT NULL, seconds REAL, topics TEXT, error TEXT
  );
`)

// columns added after the first version (2026-12-18)
for (const sql of [
  'ALTER TABLE claims ADD COLUMN human_verdict TEXT',   // an editor's rating: it stands over the AI's
  'ALTER TABLE claims ADD COLUMN human_summary TEXT',
  'ALTER TABLE claims ADD COLUMN human_by INTEGER',
  'ALTER TABLE claims ADD COLUMN human_at INTEGER',
  'ALTER TABLE claims ADD COLUMN added_by INTEGER',     // a person who added it on the web; null when from the extension
  'ALTER TABLE claims ADD COLUMN brief_id TEXT',        // the brief it was checked with
  'ALTER TABLE calls ADD COLUMN brief_id TEXT',
]) { try { db.exec(sql) } catch (e) { if (!/duplicate column/.test(e.message)) throw e } }

// the AI's check is the first review of every story; "Wrong? Tell us" notes are reviews by a reader
db.exec(`
  INSERT INTO reviews (claim_id, by_kind, verdict, note, sources, at)
    SELECT id, 'ai', verdict, summary, sources, checked_at FROM claims
    WHERE status = 'done' AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.claim_id = claims.id AND r.by_kind = 'ai');
  INSERT INTO reviews (claim_id, by_kind, note, at)
    SELECT claim_id, 'reader', note, at FROM feedback f
    WHERE NOT EXISTS (SELECT 1 FROM reviews r WHERE r.claim_id = f.claim_id AND r.by_kind = 'reader' AND r.at = f.at);
`)

export const norm = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export const VERDICTS = ['supported', 'contradicted', 'unconfirmed', 'missing_context']

/** What the extension gets: an editor's rating stands over the AI's. */
export function record(row) {
  if (!row) return null
  const human = !!row.human_verdict
  return {
    id: row.id, status: human ? 'done' : row.status, claim: row.claim,
    verdict: (human ? row.human_verdict : row.verdict) ?? null,
    summary: (human ? row.human_summary : row.summary) ?? null,
    sources: row.sources ? JSON.parse(row.sources) : [],
    checked_at: (human ? row.human_at : row.checked_at) ? new Date(human ? row.human_at : row.checked_at).toISOString() : null,
  }
}

export const unfinished = () => db.prepare(`SELECT id FROM claims WHERE status = 'checking' ORDER BY created_at`).all()

export const getRow = id => db.prepare('SELECT * FROM claims WHERE id = ?').get(id)

export function exact(claim) {
  return db.prepare(`SELECT * FROM claims WHERE norm = ? AND status != 'failed' ORDER BY created_at DESC LIMIT 1`).get(norm(claim))
}

const STOP = new Set('the a an and or of to in on at for by with from as is are was were be been has have had this that these those it its said says will would than then there their they them he she his her who what when where which about after before over into new not but just more most very can could did does how why our your you we all one two out up'.split(' '))
export const words = s => [...new Set(norm(s).split(' ').filter(w => w.length > 2 && !STOP.has(w)))]

/** Up to five stored claims that share words with this one, best first. */
export function candidates(claim) {
  const ws = words(claim)
  if (!ws.length) return []
  const q = ws.map(w => `"${w}"`).join(' OR ')
  return db.prepare(`
    SELECT c.* FROM claims_fts f JOIN claims c ON c.id = f.id
    WHERE claims_fts MATCH ? AND c.status != 'failed'
    ORDER BY bm25(claims_fts) LIMIT 5`).all(q)
}

export function addClaim(claim, post, { addedBy = null, briefId = null } = {}) {
  const id = randomUUID()
  db.prepare(`INSERT INTO claims (id, claim, norm, status, post, created_at, added_by, brief_id) VALUES (?, ?, ?, 'checking', ?, ?, ?, ?)`)
    .run(id, claim, norm(claim), JSON.stringify(post ?? {}), Date.now(), addedBy, briefId)
  db.prepare('INSERT INTO claims_fts (claim, id) VALUES (?, ?)').run(claim, id)
  return id
}

export function finish(id, { verdict, summary, sources, seconds }) {
  const at = Date.now()
  db.prepare(`UPDATE claims SET status = 'done', verdict = ?, summary = ?, sources = ?, checked_at = ?, seconds = ?, error = NULL WHERE id = ?`)
    .run(verdict, summary, JSON.stringify(sources), at, seconds, id)
  db.prepare(`UPDATE calls SET seconds = ?, verdict = ? WHERE claim_id = ? AND kind = 'new' AND seconds IS NULL`).run(seconds, verdict, id)
  // the AI's review: written once, brought up to date by a re-check
  const ai = db.prepare(`SELECT n FROM reviews WHERE claim_id = ? AND by_kind = 'ai'`).get(id)
  if (ai) db.prepare('UPDATE reviews SET verdict = ?, note = ?, sources = ? WHERE n = ?').run(verdict, summary, JSON.stringify(sources), ai.n)
  else db.prepare(`INSERT INTO reviews (claim_id, by_kind, verdict, note, sources, at) VALUES (?, 'ai', ?, ?, ?, ?)`).run(id, verdict, summary, JSON.stringify(sources), at)
}

/** A first check that failed marks the record failed; a failed refresh leaves the old answer standing. */
export function fail(id, error, seconds) {
  const row = getRow(id)
  if (row?.status === 'checking') db.prepare(`UPDATE claims SET status = 'failed', error = ?, seconds = ? WHERE id = ?`).run(error, seconds, id)
  else db.prepare('UPDATE claims SET error = ? WHERE id = ?').run(error, id)
  db.prepare(`UPDATE calls SET seconds = ?, verdict = 'failed' WHERE claim_id = ? AND kind = 'new' AND seconds IS NULL`).run(seconds, id)
}

export function logCall({ claim, claimId, kind, seconds = null, verdict = null, matchMs = null, post, briefId = null }) {
  db.prepare(`INSERT INTO calls (at, claim, claim_id, kind, seconds, verdict, match_ms, post_url, author, brief_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(Date.now(), claim, claimId, kind, seconds, verdict, matchMs, post?.url ?? null, post?.author ?? null, briefId)
}

export function addFeedback(id, note) {
  const at = Date.now()
  db.prepare('INSERT INTO feedback (at, claim_id, note) VALUES (?, ?, ?)').run(at, id, note)
  db.prepare(`INSERT INTO reviews (claim_id, by_kind, note, at) VALUES (?, 'reader', ?, ?)`).run(id, note, at)
}

function pct(sorted, p) {
  if (!sorted.length) return null
  const i = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)
  return Math.round(sorted[Math.max(0, i)] * 10) / 10
}

export function stats() {
  const verdicts = {}
  for (const r of db.prepare(`SELECT COALESCE(human_verdict, verdict, status) AS v, COUNT(*) AS n FROM claims GROUP BY 1`).all()) verdicts[r.v] = r.n
  const calls = {}
  for (const r of db.prepare('SELECT kind, COUNT(*) AS n FROM calls GROUP BY kind').all()) calls[r.kind] = r.n
  const secs = db.prepare(`SELECT seconds FROM calls WHERE kind = 'new' AND seconds IS NOT NULL AND verdict != 'failed' ORDER BY seconds`).all().map(r => r.seconds)
  const ksecs = db.prepare(`SELECT seconds FROM calls WHERE kind = 'knowledge' AND seconds IS NOT NULL ORDER BY seconds`).all().map(r => r.seconds)
  const match = db.prepare('SELECT match_ms FROM calls WHERE match_ms IS NOT NULL ORDER BY match_ms').all().map(r => r.match_ms)
  return {
    claims: verdicts,
    calls: {
      hits: calls.hit ?? 0, new_checks: calls.new ?? 0, from_knowledge: calls.knowledge ?? 0,
      new_checks_with_brief: db.prepare(`SELECT COUNT(*) AS n FROM calls WHERE kind = 'new' AND brief_id IS NOT NULL`).get().n,
    },
    new_check_seconds: { n: secs.length, median: pct(secs, 0.5), p90: pct(secs, 0.9) },
    knowledge_seconds: { n: ksecs.length, median: pct(ksecs, 0.5), p90: pct(ksecs, 0.9) },
    match_ms: { n: match.length, median: pct(match, 0.5), p90: pct(match, 0.9) },
    feedback: db.prepare('SELECT COUNT(*) AS n FROM feedback').get().n,
    editor_ratings: db.prepare('SELECT COUNT(*) AS n FROM claims WHERE human_verdict IS NOT NULL').get().n,
    briefs: db.prepare('SELECT COUNT(*) AS n FROM knowledge').get().n,
  }
}

// ---------- the web pages: stories ----------

/** Newest first; q searches the claim's words; rating is a verdict, or "checking". */
export function listStories({ q = '', rating = '', limit = 50, offset = 0 } = {}) {
  const where = [`c.status != 'failed' OR c.human_verdict IS NOT NULL`]
  const args = []
  if (rating === 'checking') where.push(`c.status = 'checking' AND c.human_verdict IS NULL`)
  else if (VERDICTS.includes(rating)) { where.push('COALESCE(c.human_verdict, c.verdict) = ?'); args.push(rating) }
  for (const w of norm(q).split(' ').filter(Boolean).slice(0, 8)) { where.push('c.norm LIKE ?'); args.push(`%${w}%`) }
  const sql = `
    SELECT c.*, u.name AS human_name,
      (SELECT COUNT(*) FROM reviews r WHERE r.claim_id = c.id AND r.by_kind != 'ai') AS reviews
    FROM claims c LEFT JOIN users u ON u.id = c.human_by
    WHERE ${where.map(w => `(${w})`).join(' AND ')}
    ORDER BY c.created_at DESC LIMIT ? OFFSET ?`
  return db.prepare(sql).all(...args, limit + 1, offset)
}

export function story(id) {
  return db.prepare(`
    SELECT c.*, u.name AS human_name, a.name AS added_name
    FROM claims c LEFT JOIN users u ON u.id = c.human_by LEFT JOIN users a ON a.id = c.added_by
    WHERE c.id = ?`).get(id)
}

export function reviews(id) {
  return db.prepare(`
    SELECT r.*, u.name AS user_name, u.role AS user_role FROM reviews r LEFT JOIN users u ON u.id = r.user_id
    WHERE r.claim_id = ? ORDER BY (r.by_kind = 'ai') DESC, r.at, r.n`).all(id)
}

export function addReview(claimId, userId, { verdict, note, link }) {
  db.prepare(`INSERT INTO reviews (claim_id, by_kind, user_id, verdict, note, link, at) VALUES (?, 'person', ?, ?, ?, ?, ?)`)
    .run(claimId, userId, verdict, note, link, Date.now())
}

export function ratingChanges(id) {
  return db.prepare(`
    SELECT h.*, u.name AS user_name FROM rating_changes h JOIN users u ON u.id = h.user_id
    WHERE h.claim_id = ? ORDER BY h.at DESC`).all(id)
}

/** An editor's rating: it stands, and the AI's re-checks no longer change what the extension shows. */
export function setRating(claimId, userId, verdict, reason) {
  const row = getRow(claimId)
  const from = row.human_verdict || row.verdict || null
  const at = Date.now()
  db.prepare('UPDATE claims SET human_verdict = ?, human_summary = ?, human_by = ?, human_at = ? WHERE id = ?').run(verdict, reason, userId, at, claimId)
  db.prepare('INSERT INTO rating_changes (claim_id, user_id, from_verdict, to_verdict, reason, at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(claimId, userId, from, verdict, reason, at)
}

// ---------- people ----------

export const userById = id => db.prepare('SELECT * FROM users WHERE id = ?').get(id)
export const userByEmail = email => db.prepare('SELECT * FROM users WHERE email = ?').get(email)
export const users = () => db.prepare(`
  SELECT u.*, (SELECT COUNT(*) FROM reviews r WHERE r.user_id = u.id) AS reviews FROM users u ORDER BY u.created_at`).all()

export function addUser({ name, email, pw, role }) {
  return Number(db.prepare('INSERT INTO users (name, email, pw, role, created_at) VALUES (?, ?, ?, ?, ?)').run(name, email, pw, role, Date.now()).lastInsertRowid)
}
export const setRole = (id, role) => db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id)
export const signInFailed = (id, fails, lockedUntil) => db.prepare('UPDATE users SET fails = ?, locked_until = ? WHERE id = ?').run(fails, lockedUntil, id)
export const signInOk = id => db.prepare('UPDATE users SET fails = 0, locked_until = NULL WHERE id = ?').run(id)

// ---------- Known Knowledge: the daily briefs ----------

export const BRIEF_DAYS = 14
const briefRow = r => r && ({
  ...r, names: JSON.parse(r.names), established: JSON.parse(r.established),
  unknown: JSON.parse(r.unknown), misleading: JSON.parse(r.misleading),
})

export const briefs = () => db.prepare(`
  SELECT k.*, u.name AS edited_name FROM knowledge k LEFT JOIN users u ON u.id = k.edited_by ORDER BY k.trended_on DESC, k.updated_at DESC`).all().map(briefRow)
export const brief = id => briefRow(db.prepare(`SELECT k.*, u.name AS edited_name FROM knowledge k LEFT JOIN users u ON u.id = k.edited_by WHERE k.id = ?`).get(id))

function indexBrief(b) {
  db.prepare('DELETE FROM knowledge_fts WHERE id = ?').run(b.id)
  db.prepare('INSERT INTO knowledge_fts (topic, names, facts, id) VALUES (?, ?, ?, ?)').run(
    b.topic, b.names.join(' · '),
    [b.story, ...b.established.map(f => f.fact), ...b.misleading.map(m => m.version)].filter(Boolean).join(' '), b.id)
}

/** A new brief, or a refresh of one that trends again (same id). */
export function saveBrief(b) {
  const now = Date.now()
  const old = b.id && db.prepare('SELECT id FROM knowledge WHERE id = ?').get(b.id)
  const id = old ? b.id : randomUUID()
  const vals = [b.topic, b.story ?? null, JSON.stringify(b.names), JSON.stringify(b.established), JSON.stringify(b.unknown), JSON.stringify(b.misleading), b.trended_on]
  if (old) db.prepare('UPDATE knowledge SET topic = ?, story = ?, names = ?, established = ?, unknown = ?, misleading = ?, trended_on = ?, updated_at = ? WHERE id = ?').run(...vals, now, id)
  else db.prepare('INSERT INTO knowledge (topic, story, names, established, unknown, misleading, trended_on, created_at, updated_at, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(...vals, now, now, id)
  indexBrief({ ...b, id })
  return id
}

/** An editor's correction of a brief's text. */
export function editBrief(id, userId, b) {
  db.prepare('UPDATE knowledge SET topic = ?, story = ?, names = ?, established = ?, unknown = ?, misleading = ?, edited_by = ?, edited_at = ? WHERE id = ?')
    .run(b.topic, b.story, JSON.stringify(b.names), JSON.stringify(b.established), JSON.stringify(b.unknown), JSON.stringify(b.misleading), userId, Date.now(), id)
  indexBrief({ ...b, id })
}

/** Briefs older than two weeks are dropped. */
export function pruneBriefs() {
  const cut = Date.now() - BRIEF_DAYS * 86400e3
  const old = db.prepare('SELECT id FROM knowledge WHERE updated_at < ?').all(cut)
  for (const { id } of old) { db.prepare('DELETE FROM knowledge WHERE id = ?').run(id); db.prepare('DELETE FROM knowledge_fts WHERE id = ?').run(id) }
  return old.length
}

/**
 * The brief a claim is about, or null: found by its words in the briefs' names, topic and facts, then kept only
 * when one of the brief's names appears in the claim or two of the claim's words are in its names and topic.
 */
export function briefFor(claim) {
  const ws = words(claim)
  if (!ws.length) return null
  const rows = db.prepare(`
    SELECT k.* FROM knowledge_fts f JOIN knowledge k ON k.id = f.id
    WHERE knowledge_fts MATCH ? AND k.updated_at > ?
    ORDER BY bm25(knowledge_fts, 4.0, 3.0, 1.0) LIMIT 3`).all(ws.map(w => `"${w}"`).join(' OR '), Date.now() - BRIEF_DAYS * 86400e3)
  const c = ` ${norm(claim)} `
  for (const r of rows.map(briefRow)) {
    const names = [r.topic, ...r.names].map(norm).filter(n => n.length > 2)
    if (names.some(n => c.includes(` ${n} `))) return r
    const nameWords = new Set(words(names.join(' ')))
    if (ws.filter(w => nameWords.has(w)).length >= 2) return r
  }
  return null
}

export function logTrendRun({ seconds, topics, error }) {
  db.prepare('INSERT INTO trend_runs (at, seconds, topics, error) VALUES (?, ?, ?, ?)').run(Date.now(), seconds, JSON.stringify(topics ?? []), error ?? null)
}
export const lastTrendRun = () => db.prepare('SELECT * FROM trend_runs ORDER BY at DESC LIMIT 1').get()
