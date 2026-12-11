// Only for the chapters whose translate is 1 (German reunification; Bart decides about any other, 2026-12-11).
// Writes a short English summary of every document not in English (German, Russian, French: lib/language.mjs) into
// library.db's summaries table, so the documents can be found in English (the chat's search tool and the Library's
// search read summaries_fts). One model call per document with its whole text, through the Agent SDK on Bart's
// Max login (lib/model.mjs). Documents that already have a summary are skipped, so a stopped run resumes.
// On the mini, detached (a run takes about an hour):
//   cd ~/hilma-deploy/apps/sorge && nohup bash -c 'set -a; . ~/.sorge.env; set +a; unset ANTHROPIC_API_KEY;
//     exec /opt/homebrew/bin/node --no-warnings ingest/summarize.mjs' > ~/Library/Logs/sorge/summarize.log 2>&1 & disown
// Options: --only <id> (and --redo to replace its summary), --limit <n>, --concurrency <n> (default 4), --model <id>.
import { DatabaseSync } from 'node:sqlite'
import { LIBRARY_DB } from '../lib/config.mjs'
import { LANG_SQL } from '../lib/language.mjs'
import { ask, isLimit } from '../lib/model.mjs'
import { initLibrary } from '../db/init.mjs'

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const ONLY = arg('--only'), LIMIT = Number(arg('--limit', 0)), CONC = Number(arg('--concurrency', 4))
const MODEL = arg('--model', 'claude-sonnet-5-5'), REDO = process.argv.includes('--redo')
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)

initLibrary(LIBRARY_DB)
const db = new DatabaseSync(LIBRARY_DB)
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 30000;')

let todo = db.prepare(`SELECT d.id, d.title, d.doc_type, d.doc_date, d.participants, d.citation, d.notes, d.pages,
    r.name AS repository, ${LANG_SQL} AS language
  FROM documents d LEFT JOIN repositories r ON r.id = d.repository_id
  WHERE ${LANG_SQL} IS NOT NULL ${ONLY ? 'AND d.id = :only' : ''}
    AND d.chapter_id IN (SELECT id FROM chapters WHERE translate = 1)
    ${REDO ? '' : 'AND d.id NOT IN (SELECT document_id FROM summaries)'}
    AND EXISTS (SELECT 1 FROM pages p WHERE p.document_id = d.id)
  ORDER BY d.id`).all(ONLY ? { only: ONLY } : {})
if (LIMIT) todo = todo.slice(0, LIMIT)
const pagesOf = db.prepare('SELECT page, text FROM pages WHERE document_id = ? ORDER BY page')
const save = db.prepare(`INSERT INTO summaries (document_id, language, text, model, made_at) VALUES (?,?,?,?,?)
  ON CONFLICT(document_id) DO UPDATE SET language = excluded.language, text = excluded.text, model = excluded.model, made_at = excluded.made_at`)

const SYSTEM = `You write English summaries of archival documents on German unification, 1989-90, for two historians (a scholar of US foreign policy writing a book chapter on unification, and his collaborator). The documents are in German, Russian or French; the summary is how they will find a document when they search in English.

Write one paragraph of 3 to 6 sentences, in plain English:
- what the document is (a memo, a cable, a record of conversation, a Volkskammer debate, a Stasi report...), who wrote it or who speaks, to whom, and when;
- the main points that bear on German unification: positions taken, proposals, decisions, disagreements, numbers;
- the names, places, institutions, treaties and terms a researcher would search for. Give the key original-language terms in parentheses after their English, e.g. "the Two plus Four talks (Zwei-plus-Vier-Gespräche)", "the treaty on monetary, economic and social union (Staatsvertrag über die Währungs-, Wirtschafts- und Sozialunion)".
Only what the document says; do not add background or judge it. For a long debate, name the main speakers and what each argued. If the text is too garbled to read, say what can be made out.
Answer with the paragraph only: no heading, no preamble, no markdown.`

function prompt(d) {
  const text = pagesOf.all(d.id).map(p => `[page ${p.page}]\n${p.text}`).join('\n\n')
  return [`Title (from the catalogue): ${d.title}`, `Date: ${d.doc_date || 'undated'}`, `Type: ${d.doc_type || '-'}`,
    `Participants: ${d.participants || '-'}`, `Source: ${d.repository || '-'}`, `Citation: ${d.citation || '-'}`,
    `Catalogue notes: ${d.notes || '-'}`, `Language: ${d.language}`, '', 'The document:', '', text].join('\n')
}

const t0 = Date.now()
log(`${todo.length} documents to summarize with ${MODEL}, ${CONC} at a time`)
let next = 0, done = 0, failed = 0, stop = ''
async function worker() {
  while (!stop && next < todo.length) {
    const d = todo[next++]
    let last = ''
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const s = (await ask({ system: SYSTEM, prompt: prompt(d), model: MODEL })).replace(/\s*\n+\s*/g, ' ')
        if (s.length < 120) throw new Error(`too short: ${s}`)
        save.run(d.id, d.language, s, MODEL, new Date().toISOString())
        done++; last = ''
        log(`ok ${done}/${todo.length} ${d.id} (${d.pages} pages)`)
        break
      } catch (e) {
        last = String(e?.message || e).slice(0, 300)
        if (isLimit(last)) { stop = last; break }
      }
    }
    if (last && !stop) { failed++; log(`failed ${d.id}: ${last}`) }
  }
}
await Promise.all(Array.from({ length: CONC }, worker))
const n = db.prepare('SELECT count(*) AS n FROM summaries').get().n
log(`${stop ? `stopped (${stop})` : 'finished'}: ${done} written, ${failed} failed, ${n} summaries in the library, ${Math.round((Date.now() - t0) / 60e3)} min`)
