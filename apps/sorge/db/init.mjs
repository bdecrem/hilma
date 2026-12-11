// Creates the library database (library.db), fills the repositories from repositories.json and adds the
// materials that are not online from offline-materials.json and the leads from leads.json. Also the English summaries'
// table (summaries) and the book's chapters (chapters): every document, material not online, lead and repository
// belongs to one chapter (chapter_id). Everything made before 2026-12-11 is German reunification's.
// The library holds two kinds of things: documents we hold (documents + pages: metadata and, in most cases, the
// full text) and materials not available digitally (offline_materials: things in the world we want, seen in person).
// Both record how each item came to be here (collected: agent, jim or bart; request_note: what was asked for).
// Safe to run any number of times: tables and indexes are created only when missing, the repositories are updated
// from their JSON file, and an offline material is added only if its id is new (so a status changed in the database,
// e.g. to "seen", is kept). Documents and pages are never touched here (ingest scripts add them).
//   node db/init.mjs [path/to/library.db]     default: $SORGE_DATA/library.db, SORGE_DATA default ~/sorge
// The server runs this at start-up.
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))

export const SCHEMA = `
-- the book's chapters, one per moment Jim chose. translate = 1: summarize.mjs and the reader's English button work on
-- its documents (only German reunification; Bart decides about any other, by setting it here by hand)
CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,        -- short slug, e.g. german-reunification
  title TEXT NOT NULL,
  description TEXT,           -- one line, from the words of the person who started it
  position INTEGER,
  translate INTEGER NOT NULL DEFAULT 0,
  created_at TEXT,
  created_by TEXT
);
-- sources and documents not in the library yet, per chapter (the Leads page); documents is a JSON array of
-- { title, date, who, url, why, length, language, cited }
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL REFERENCES chapters(id),
  name TEXT NOT NULL,
  language TEXT,
  what TEXT,                  -- what is there
  where_url TEXT,
  lacking TEXT,               -- what is not online
  estimate TEXT,              -- roughly how many documents, in words
  online TEXT,                -- online, partly online, not online
  documents TEXT,
  added_at TEXT,
  collected TEXT,             -- who proposed it: agent, jim, bart
  request_note TEXT
);
CREATE TABLE IF NOT EXISTS repositories (
  id TEXT PRIMARY KEY,        -- short slug, e.g. bush-library
  name TEXT NOT NULL,
  holder TEXT,                -- the institution that holds it
  url TEXT,                   -- its home page or finding aid
  access TEXT,                -- how to get at it, in plain words: online, in person at Stanford, subscription
  notes TEXT,
  -- what the Sources view shows, written in repositories.json (counts come from the documents at request time)
  description TEXT,           -- what the source is
  relevant TEXT,              -- what it has that bears on German unification, 1989-90
  holding TEXT,               -- what kinds of records we hold from it
  missing TEXT,               -- what we could not get, and why
  completeness TEXT,          -- how complete our holding is, one plain sentence with its reason
  last_checked TEXT           -- ISO date the source was last looked at
);
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,        -- short slug, also the PDF's name: docs/<id>.pdf
  repository_id TEXT REFERENCES repositories(id),
  title TEXT NOT NULL,
  doc_type TEXT,              -- memcon, telcon, cable, memo, estimate, oral history, ...
  doc_date TEXT,              -- ISO date, as precise as known: 1990-02-24, 1990-02, 1990
  participants TEXT,          -- who spoke or wrote, separated by "; "
  source_url TEXT,            -- where it was found online, if it was
  citation TEXT,              -- the full citation as a footnote would give it
  file TEXT,                  -- the PDF under SORGE_DATA/docs/, by convention <id>.pdf; NULL when there is none
  pages INTEGER,
  added_at TEXT,
  notes TEXT,
  collected TEXT DEFAULT 'agent', -- how it came to be here: agent (found by the agent), jim or bart (that person asked for it)
  request_note TEXT             -- what the person asked for, in their words, when collected is jim or bart
);
CREATE INDEX IF NOT EXISTS documents_repository ON documents(repository_id);
CREATE INDEX IF NOT EXISTS documents_date ON documents(doc_date);
-- materials not available digitally: things in the real world we want, which can only be seen in person
CREATE TABLE IF NOT EXISTS offline_materials (
  id TEXT PRIMARY KEY,
  repository_id TEXT REFERENCES repositories(id),
  place TEXT,                   -- where it is: Hoover Institution Library & Archives, Stanford
  collection TEXT,
  location_in_collection TEXT,  -- box / folder
  description TEXT NOT NULL,
  how_to_see TEXT,
  why_wanted TEXT,
  status TEXT,                  -- in plain words: to see, requested, seen
  notes TEXT,
  added_at TEXT,
  collected TEXT DEFAULT 'agent', -- as in documents: agent, jim or bart
  request_note TEXT
);
CREATE TABLE IF NOT EXISTS pages (
  document_id TEXT NOT NULL REFERENCES documents(id),
  page INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (document_id, page)
);
CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(
  document_id UNINDEXED, page UNINDEXED, text,
  content='pages', content_rowid='rowid', tokenize='porter unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS pages_ai AFTER INSERT ON pages BEGIN
  INSERT INTO pages_fts (rowid, document_id, page, text) VALUES (new.rowid, new.document_id, new.page, new.text);
END;
CREATE TRIGGER IF NOT EXISTS pages_ad AFTER DELETE ON pages BEGIN
  INSERT INTO pages_fts (pages_fts, rowid, document_id, page, text) VALUES ('delete', old.rowid, old.document_id, old.page, old.text);
END;
CREATE TRIGGER IF NOT EXISTS pages_au AFTER UPDATE ON pages BEGIN
  INSERT INTO pages_fts (pages_fts, rowid, document_id, page, text) VALUES ('delete', old.rowid, old.document_id, old.page, old.text);
  INSERT INTO pages_fts (rowid, document_id, page, text) VALUES (new.rowid, new.document_id, new.page, new.text);
END;
-- an English summary of each document not in English, written by a model (ingest/summarize.mjs), so it can be found
-- in English; never a source of quotes
CREATE TABLE IF NOT EXISTS summaries (
  document_id TEXT PRIMARY KEY REFERENCES documents(id),
  language TEXT,              -- the document's language: German, Russian, French
  text TEXT NOT NULL,
  model TEXT,
  made_at TEXT
);
CREATE VIRTUAL TABLE IF NOT EXISTS summaries_fts USING fts5(
  document_id UNINDEXED, text,
  content='summaries', content_rowid='rowid', tokenize='porter unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS summaries_ai AFTER INSERT ON summaries BEGIN
  INSERT INTO summaries_fts (rowid, document_id, text) VALUES (new.rowid, new.document_id, new.text);
END;
CREATE TRIGGER IF NOT EXISTS summaries_ad AFTER DELETE ON summaries BEGIN
  INSERT INTO summaries_fts (summaries_fts, rowid, document_id, text) VALUES ('delete', old.rowid, old.document_id, old.text);
END;
CREATE TRIGGER IF NOT EXISTS summaries_au AFTER UPDATE ON summaries BEGIN
  INSERT INTO summaries_fts (summaries_fts, rowid, document_id, text) VALUES ('delete', old.rowid, old.document_id, old.text);
  INSERT INTO summaries_fts (rowid, document_id, text) VALUES (new.rowid, new.document_id, new.text);
END;
`

// the Sources view's text per repository, added after the first databases were made
const REPO_TEXT = ['description', 'relevant', 'holding', 'missing', 'completeness', 'last_checked']
const FIRST = { id: 'german-reunification', title: 'German reunification', description: 'US policy toward the unification of Germany, 1989-90.' }
const need = (x, k, f) => { if (!x[k]) throw new Error(`${f}: entry ${x.id || '?'} has no ${k}`); return x[k] }

export function initLibrary(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
  db.exec(SCHEMA)
  // columns added after the first databases were made: add them where missing
  const added = {}
  for (const t of ['documents', 'offline_materials']) {
    const cols = new Set(db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name))
    if (!cols.has('collected')) { db.exec(`ALTER TABLE ${t} ADD COLUMN collected TEXT DEFAULT 'agent'`); added[t] = true }
    if (!cols.has('request_note')) db.exec(`ALTER TABLE ${t} ADD COLUMN request_note TEXT`)
  }
  const repoCols = new Set(db.prepare('PRAGMA table_info(repositories)').all().map(c => c.name))
  for (const c of REPO_TEXT) if (!repoCols.has(c)) db.exec(`ALTER TABLE repositories ADD COLUMN ${c} TEXT`)
  // the chapters (2026-12-11): the first chapter, and chapter_id on everything. When the column is new, every row
  // already there is German reunification's (all of it was, until the book had more chapters)
  db.exec('BEGIN')
  db.prepare(`INSERT OR IGNORE INTO chapters (id, title, description, position, translate, created_at, created_by)
    VALUES (?,?,?,1,1,?, 'bart')`).run(FIRST.id, FIRST.title, FIRST.description, new Date().toISOString())
  for (const t of ['documents', 'offline_materials', 'repositories']) {
    const cols = new Set(db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name))
    if (cols.has('chapter_id')) continue
    db.exec(`ALTER TABLE ${t} ADD COLUMN chapter_id TEXT REFERENCES chapters(id)`)
    db.prepare(`UPDATE ${t} SET chapter_id = ?`).run(FIRST.id)
    added[`${t}.chapter`] = true
  }
  db.exec(`CREATE INDEX IF NOT EXISTS documents_chapter ON documents(chapter_id);
    CREATE INDEX IF NOT EXISTS leads_chapter ON leads(chapter_id)`)
  db.exec('COMMIT')
  // every field is taken from the JSON on every run: the text is revised there as the library grows. Repositories a
  // collection added (not in the JSON) are left as they are.
  const repos = JSON.parse(fs.readFileSync(path.join(HERE, 'repositories.json'), 'utf8'))
  const cols = ['id', 'chapter_id', 'name', 'holder', 'url', 'access', 'notes', ...REPO_TEXT]
  const up = db.prepare(`INSERT INTO repositories (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(',')})
    ON CONFLICT(id) DO UPDATE SET ${cols.slice(1).map(c => `${c} = excluded.${c}`).join(', ')}`)
  db.exec('BEGIN')
  for (const r of repos) { need(r, 'chapter_id', 'repositories.json'); up.run(...cols.map(c => r[c] ?? null)) }
  const offline = JSON.parse(fs.readFileSync(path.join(HERE, 'offline-materials.json'), 'utf8'))
  const add = db.prepare(`INSERT OR IGNORE INTO offline_materials (id, chapter_id, repository_id, place, collection, location_in_collection,
    description, how_to_see, why_wanted, status, notes, added_at, collected, request_note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  for (const m of offline) add.run(m.id, need(m, 'chapter_id', 'offline-materials.json'), m.repository_id ?? null, m.place ?? null, m.collection ?? null, m.location_in_collection ?? null,
    m.description, m.how_to_see ?? null, m.why_wanted ?? null, m.status ?? 'to see', m.notes ?? null, new Date().toISOString(),
    m.collected ?? 'agent', m.request_note ?? null)
  // the leads of the first chapter (they were public/leads.json until 2026-12-11); a lead already in is kept as it is
  const leads = JSON.parse(fs.readFileSync(path.join(HERE, 'leads.json'), 'utf8'))
  const addLead = db.prepare(`INSERT OR IGNORE INTO leads (id, chapter_id, name, language, what, where_url, lacking, documents, added_at, collected)
    VALUES (?,?,?,?,?,?,?,?,?, 'agent')`)
  for (const l of leads) addLead.run(l.id, need(l, 'chapter_id', 'leads.json'), l.name, l.language ?? null, l.what ?? null, l.where ?? null,
    l.lacking ?? null, JSON.stringify(l.documents || []), new Date().toISOString())
  // when the column was just added, the rows already there take who collected them from the JSON file
  if (added.offline_materials) {
    const set = db.prepare('UPDATE offline_materials SET collected = ?, request_note = ? WHERE id = ?')
    for (const m of offline) set.run(m.collected ?? 'agent', m.request_note ?? null, m.id)
  }
  db.exec('COMMIT')
  const n = db.prepare(`SELECT (SELECT count(*) FROM repositories) AS repositories, (SELECT count(*) FROM documents) AS documents,
    (SELECT count(*) FROM offline_materials) AS offline, (SELECT count(*) FROM chapters) AS chapters, (SELECT count(*) FROM leads) AS leads,
    (SELECT count(*) FROM documents WHERE chapter_id IS NULL) AS unchaptered`).get()
  if (n.unchaptered) throw new Error(`${n.unchaptered} documents have no chapter`)
  db.close()
  return n
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const file = process.argv[2] || path.join(process.env.SORGE_DATA || path.join(os.homedir(), 'sorge'), 'library.db')
  const n = initLibrary(file)
  console.log(`${file}: ${n.chapters} chapters, ${n.repositories} repositories, ${n.documents} documents, ${n.offline} materials not online, ${n.leads} leads`)
}
