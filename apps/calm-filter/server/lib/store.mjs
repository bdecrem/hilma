// The shared store: every checked claim, the log of every /check call, and feedback. One SQLite file.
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
  CREATE TABLE IF NOT EXISTS claims (
    id TEXT PRIMARY KEY,
    claim TEXT NOT NULL,
    norm TEXT NOT NULL,              -- lower case, words only: an exact repeat is found without a model
    status TEXT NOT NULL,            -- checking | done | failed
    verdict TEXT, summary TEXT, sources TEXT,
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
    kind TEXT NOT NULL,              -- hit (answered from the store) | new (a new check)
    seconds REAL,                    -- hit: time to answer; new: time the check took, filled in when it ends
    verdict TEXT,                    -- filled in when known
    match_ms INTEGER,                -- time spent finding the same claim in the store
    post_url TEXT, author TEXT
  );
  CREATE TABLE IF NOT EXISTS feedback (
    n INTEGER PRIMARY KEY, at INTEGER NOT NULL, claim_id TEXT NOT NULL, note TEXT NOT NULL
  );
`)

export const norm = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export function record(row) {
  if (!row) return null
  return {
    id: row.id, status: row.status, claim: row.claim,
    verdict: row.verdict ?? null, summary: row.summary ?? null,
    sources: row.sources ? JSON.parse(row.sources) : [],
    checked_at: row.checked_at ? new Date(row.checked_at).toISOString() : null,
  }
}

export const unfinished = () => db.prepare(`SELECT id FROM claims WHERE status = 'checking' ORDER BY created_at`).all()

export const getRow = id => db.prepare('SELECT * FROM claims WHERE id = ?').get(id)

export function exact(claim) {
  return db.prepare(`SELECT * FROM claims WHERE norm = ? AND status != 'failed' ORDER BY created_at DESC LIMIT 1`).get(norm(claim))
}

const STOP = new Set('the a an and or of to in on at for by with from as is are was were be been has have had this that these those it its said says will would than then there their they them he she his her who what when where which about after before over into new'.split(' '))

/** Up to five stored claims that share words with this one, best first. */
export function candidates(claim) {
  const words = [...new Set(norm(claim).split(' ').filter(w => w.length > 2 && !STOP.has(w)))]
  if (!words.length) return []
  const q = words.map(w => `"${w}"`).join(' OR ')
  return db.prepare(`
    SELECT c.* FROM claims_fts f JOIN claims c ON c.id = f.id
    WHERE claims_fts MATCH ? AND c.status != 'failed'
    ORDER BY bm25(claims_fts) LIMIT 5`).all(q)
}

export function addClaim(claim, post) {
  const id = randomUUID()
  db.prepare(`INSERT INTO claims (id, claim, norm, status, post, created_at) VALUES (?, ?, ?, 'checking', ?, ?)`)
    .run(id, claim, norm(claim), JSON.stringify(post ?? {}), Date.now())
  db.prepare('INSERT INTO claims_fts (claim, id) VALUES (?, ?)').run(claim, id)
  return id
}

export function finish(id, { verdict, summary, sources, seconds }) {
  db.prepare(`UPDATE claims SET status = 'done', verdict = ?, summary = ?, sources = ?, checked_at = ?, seconds = ?, error = NULL WHERE id = ?`)
    .run(verdict, summary, JSON.stringify(sources), Date.now(), seconds, id)
  db.prepare(`UPDATE calls SET seconds = ?, verdict = ? WHERE claim_id = ? AND kind = 'new' AND seconds IS NULL`).run(seconds, verdict, id)
}

/** A first check that failed marks the record failed; a failed refresh leaves the old answer standing. */
export function fail(id, error, seconds) {
  const row = getRow(id)
  if (row?.status === 'checking') db.prepare(`UPDATE claims SET status = 'failed', error = ?, seconds = ? WHERE id = ?`).run(error, seconds, id)
  else db.prepare('UPDATE claims SET error = ? WHERE id = ?').run(error, id)
  db.prepare(`UPDATE calls SET seconds = ?, verdict = 'failed' WHERE claim_id = ? AND kind = 'new' AND seconds IS NULL`).run(seconds, id)
}

export function logCall({ claim, claimId, kind, seconds = null, verdict = null, matchMs = null, post }) {
  db.prepare(`INSERT INTO calls (at, claim, claim_id, kind, seconds, verdict, match_ms, post_url, author) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(Date.now(), claim, claimId, kind, seconds, verdict, matchMs, post?.url ?? null, post?.author ?? null)
}

export function addFeedback(id, note) {
  db.prepare('INSERT INTO feedback (at, claim_id, note) VALUES (?, ?, ?)').run(Date.now(), id, note)
}

function pct(sorted, p) {
  if (!sorted.length) return null
  const i = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)
  return Math.round(sorted[Math.max(0, i)] * 10) / 10
}

export function stats() {
  const verdicts = {}
  for (const r of db.prepare(`SELECT COALESCE(verdict, status) AS v, COUNT(*) AS n FROM claims GROUP BY 1`).all()) verdicts[r.v] = r.n
  const calls = {}
  for (const r of db.prepare('SELECT kind, COUNT(*) AS n FROM calls GROUP BY kind').all()) calls[r.kind] = r.n
  const secs = db.prepare(`SELECT seconds FROM calls WHERE kind = 'new' AND seconds IS NOT NULL AND verdict != 'failed' ORDER BY seconds`).all().map(r => r.seconds)
  const match = db.prepare('SELECT match_ms FROM calls WHERE match_ms IS NOT NULL ORDER BY match_ms').all().map(r => r.match_ms)
  return {
    claims: verdicts,
    calls: { hits: calls.hit ?? 0, new_checks: calls.new ?? 0 },
    new_check_seconds: { n: secs.length, median: pct(secs, 0.5), p90: pct(secs, 0.9) },
    match_ms: { n: match.length, median: pct(match, 0.5), p90: pct(match, 0.9) },
    feedback: db.prepare('SELECT COUNT(*) AS n FROM feedback').get().n,
  }
}
