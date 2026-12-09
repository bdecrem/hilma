// The agent's tools. No shell, no file system: it reads the library through read-only queries. Every result
// starts with a one-line summary in plain words, which the chat shows under the step.
import { tool, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { runDb } from './db.mjs'

const text = s => ({ content: [{ type: 'text', text: s }] })
const fail = s => ({ content: [{ type: 'text', text: `Error: ${s}` }], isError: true })
const safe = fn => async args => { try { return await fn(args) } catch (e) { return fail(String(e?.message || e)) } }
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`

export const TOOL_NAMES = ['sql', 'search', 'read_document']

export function sorgeServer() {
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
        const lines = r.hits.map(h => `${h.id} | ${h.doc_date ?? 'undated'} | ${h.doc_type ?? '-'} | ${h.title} | page ${h.page}: ${h.snippet}`)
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
        const head = [`id ${m.id}; ${m.doc_type || 'document'}; dated ${m.doc_date || 'unknown'}; ${m.pages ?? pp.length} pages`,
          `Participants: ${m.participants || '-'}`, `Repository: ${m.repository || m.repository_id || '-'}`,
          `Citation: ${m.citation || '-'}`, m.source_url ? `Found at: ${m.source_url}` : '', m.notes ? `Notes: ${m.notes}` : '', sum].filter(Boolean).join('\n')
        return text(`${m.title}\n${head}\n\n${pp.length ? body : '(No text for this document.)'}`)
      })),
  ]
  return createSdkMcpServer({ name: 'sorge', version: '1.0.0', tools, alwaysLoad: true })
}
