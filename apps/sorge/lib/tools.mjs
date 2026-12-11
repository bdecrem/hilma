// The agent's tools. No shell, no file system: it reads the library through read-only queries (sql, search,
// read_document). Since 2026-12-11 it also starts chapters, saves leads, starts and cancels collections and labels the
// conversation: those write through the app's own code (lib/libwrite.mjs, lib/jobs.mjs, lib/store.mjs), never through
// SQL of its own. Every result starts with a one-line summary in plain words, which the chat shows under the step.
import { tool, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { runDb, refreshStats } from './db.mjs'
import { chapters, leads, mustChapter } from './libwrite.mjs'
import * as jobs from './jobs.mjs'
import * as store from './store.mjs'

const text = s => ({ content: [{ type: 'text', text: s }] })
const fail = s => ({ content: [{ type: 'text', text: `Error: ${s}` }], isError: true })
const safe = fn => async args => { try { return await fn(args) } catch (e) { return fail(String(e?.message || e)) } }
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`

export const TOOL_NAMES = ['sql', 'search', 'read_document', 'create_chapter', 'save_leads', 'start_collection', 'list_collections',
  'cancel_collection', 'label_conversation']

// ctx: the conversation (chatId) and who wrote the message being answered (author)
export function sorgeServer(ctx = {}) {
  const by = String(ctx.author || 'someone').toLowerCase()
  const tools = [
    tool('sql', 'Run one read-only SQL query (SQLite) against the library: the catalogue of repositories and documents, and the page texts. Use it for counts, lists by date, type, participant or repository, and to find documents by their metadata.',
      { query: z.string().describe('one SELECT (or WITH ... SELECT) statement'), max_rows: z.number().int().min(1).max(2000).optional().describe('default 200') },
      safe(async ({ query, max_rows }) => {
        const r = await runDb('sql', { query, maxRows: max_rows ?? 200 })
        return text(`${plural(r.rows.length, 'row')}${r.more ? ' shown, more exist' : ''}\n` + JSON.stringify({ columns: r.columns, rows: r.rows }))
      })),

    tool('search', 'Full-text search over the text of every page in the library. SQLite FTS5 syntax: "exact phrase", AND, OR, NOT, prefix*, NEAR(a b, 10). Stemmed and accent-blind, so Genscher matches Genschers and Schauble matches Schäuble. Returns pages by relevance with a snippet; matched words are in [brackets]. Also searches the English summaries of the documents in German, Russian or French and lists the matching documents after the pages.',
      { query: z.string(),
        where: z.string().optional().describe("extra SQL condition on the documents table, alias d, e.g. d.doc_date BETWEEN '1990-01' AND '1990-06' or d.doc_type = 'memcon'"),
        limit: z.number().int().min(1).max(200).optional().describe('default 25') },
      safe(async ({ query, where, limit }) => {
        const r = await runDb('search', { query, where, limit: limit ?? 25 })
        if (!r.total && !r.sumTotal) return text('Nothing found')
        const lines = r.hits.map(h => `${h.id} | ${h.chapter_id} | ${h.doc_date ?? 'undated'} | ${h.doc_type ?? '-'} | ${h.title} | page ${h.page}: ${h.snippet}`)
        const sums = r.summaries.map(h => `${h.id} | ${h.doc_date ?? 'undated'} | ${h.doc_type ?? '-'} | ${h.title} | in ${h.language}: ${h.snippet}`)
        const head = [r.total ? `${plural(r.total, 'page')} in ${plural(r.docs, 'document')}, showing ${r.hits.length}` : 'No page matches',
          r.sumTotal ? `${r.sumTotal.toLocaleString('en-US')} English ${r.sumTotal === 1 ? 'summary' : 'summaries'}` : ''].filter(Boolean).join('; ')
        return text(head + '\n' + lines.join('\n')
          + (sums.length ? `\n\nEnglish summaries (machine-written; to find the document, never to quote: read its pages with read_document and quote the original):\n${sums.join('\n')}` : ''))
      })),

    tool('read_document', 'Read a document: its catalogue entry (title, date, type, participants, repository, citation) and its text, page by page ([page N] markers). Ask for a page range on long documents.',
      { id: z.string().describe('document id'), pages: z.string().optional().describe('e.g. "1-3,9"; default all') },
      safe(async ({ id, pages }) => {
        const { meta: m, pages: pp } = await runDb('document', { id, pages })
        const sum = m.summary ? `English summary (machine-written, not a source of quotes): ${m.summary}` : ''
        let body = pp.map(p => `[page ${p.page}]\n${p.text}`).join('\n\n')
        if (body.length > 250000) body = body.slice(0, 250000) + '\n…[cut; ask for a page range]'
        const head = [`id ${m.id}; chapter ${m.chapter_id}; ${m.doc_type || 'document'}; dated ${m.doc_date || 'unknown'}; ${m.pages ?? pp.length} pages`,
          `Participants: ${m.participants || '-'}`, `Repository: ${m.repository || m.repository_id || '-'}`,
          `Citation: ${m.citation || '-'}`, m.source_url ? `Found at: ${m.source_url}` : '', m.notes ? `Notes: ${m.notes}` : '', sum].filter(Boolean).join('\n')
        return text(`${m.title}\n${head}\n\n${pp.length ? body : '(No text for this document.)'}`)
      })),

    tool('create_chapter', 'Start a new chapter of the book, when the person writing asks for one in so many words ("start a chapter on PEPFAR"). Never on your own initiative and never as a suggestion: the chapters are Jim\'s to choose.',
      { title: z.string().describe('the chapter\'s name as the person gave it, e.g. "PEPFAR"'),
        description: z.string().describe('one line on what the chapter is about, from the person\'s own words') },
      safe(async ({ title, description }) => {
        const c = chapters.create({ title, description, by })
        refreshStats()
        return text(`Chapter "${c.title}" started. It holds nothing yet. [chapter ${c.id}]`)
      })),

    tool('save_leads', 'Save sources worth collecting for a chapter as its leads (they show on the Leads page). Use it when you propose sources for a chapter: save what you proposed.',
      { chapter_id: z.string(),
        leads: z.array(z.object({
          name: z.string().describe('the source, e.g. "Public Papers of President George W. Bush"'),
          what: z.string().describe('what it holds that bears on the chapter, one to three plain sentences'),
          where: z.string().optional().describe('its address on the web'),
          estimate: z.string().optional().describe('roughly how many documents, in words: "about 120 documents"'),
          online: z.string().optional().describe('online, partly online, or not online'),
          language: z.string().optional(),
          lacking: z.string().optional().describe('what of it is not online, if any'),
          documents: z.array(z.object({ title: z.string(), date: z.string().optional(), url: z.string().optional(), why: z.string().optional() })).optional()
            .describe('particular documents worth having, only ones you found and can link'),
        })).min(1) },
      safe(async ({ chapter_id, leads: items }) => {
        const c = mustChapter(chapter_id)
        const ids = leads.save(c.id, items, by)
        return text(`${plural(ids.length, 'lead')} saved for ${c.title}`)
      })),

    tool('start_collection', `Collect the documents of one source into a chapter: a separate collector finds them, downloads them and the app adds them to the library, while the conversation goes on. One call per source. Up to ${jobs.RULES.autoLimit} documents starts at once (and adds at most ${jobs.RULES.autoLimit}). More than ${jobs.RULES.autoLimit}, or any request once more than ${jobs.RULES.weekLimit} documents were collected in the last 7 days, waits for Bart's OK: the app texts him, and the result says so. A single PDF or link is a collection of one. Start one only when the person asks for it.`,
      { chapter_id: z.string(),
        title: z.string().describe('what is being collected, as it will read in "Collecting <title>": e.g. "Bush\'s public papers on PEPFAR"'),
        what: z.string().describe('for the collector: the source and its address, exactly what to get and what to leave out, dates, and anything you already know about where the documents are listed'),
        estimate: z.number().int().min(1).describe('how many documents you expect, your honest best guess'),
        their_words: z.string().describe('the person\'s own words asking for it') },
      safe(async ({ chapter_id, title, what, estimate, their_words }) => {
        const r = await jobs.request({ chapter: chapter_id, chat: ctx.chatId, by, title, what, note: their_words, estimate })
        const j = r.job
        const head = r.reason
          ? `Waiting for Bart's OK (${r.reason}): about ${estimate} documents, about ${j.cost} in plan usage.`
          : 'Collecting has started.'
        const told = r.reason ? (r.textError ? ` ${r.textError}; he can say yes in the app's Library.` : ' Bart has been sent a text; he answers yes or no, or in the app.') : ''
        return text(`${head}${told} [collection ${j.id}]`)
      })),

    tool('list_collections', 'List the collections (running, waiting for Bart, finished) of a chapter or of all chapters, with their progress, what came in and what could not be got.',
      { chapter_id: z.string().optional() },
      safe(async ({ chapter_id }) => {
        const all = store.jobs.list(chapter_id ? { chapter: chapter_id } : {}).map(jobs.view)
        if (!all.length) return text('No collections')
        return text(`${plural(all.length, 'collection')}\n` + all.map(j => `${j.id} | ${j.chapter_id} | ${j.state} | asked by ${j.requested_by} | ${j.line}${j.summary ? ` | ${j.summary}` : ''}`).join('\n'))
      })),

    tool('cancel_collection', 'Cancel a collection that is waiting or running, when the person asks. Documents already added stay in the library.',
      { id: z.string() },
      safe(async ({ id }) => text(jobs.cancel(id, by).line))),

    tool('label_conversation', 'Set the chapter or chapters this conversation is about, shown beside it in the list of conversations. Call it once you know (and again if it changes); an empty list when it is about no chapter.',
      { chapter_ids: z.array(z.string()) },
      safe(async ({ chapter_ids }) => {
        if (!ctx.chatId) throw new Error('no conversation')
        const cs = [...new Set(chapter_ids)].map(mustChapter)
        store.chats.setChapters(ctx.chatId, cs.map(c => c.id))
        return text(cs.length ? `Labelled ${cs.map(c => c.title).join(', ')}` : 'Label removed')
      })),
  ]
  return createSdkMcpServer({ name: 'sorge', version: '1.0.0', tools, alwaysLoad: true })
}
