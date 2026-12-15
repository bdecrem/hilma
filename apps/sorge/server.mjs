// Hannelore (named Sorge until 2026-12-08): a research agent over a library of primary sources for Jim Goldgeier's book
// on US foreign policy, chapter by chapter (German reunification first), for Jim and Bart. It also runs the collections
// that fill a chapter (lib/jobs.mjs). One Node process on the Mac mini: the web app under BASE (/hannelore), its JSON API and
// the documents' PDFs; the old /sorge addresses redirect there. See README.md.
import http from 'node:http'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { PORT, BASE, OLD_BASES, USERS, SECRET, DOCS, LIBRARY_DB, MODEL, TRANSLATE_MODEL, APPROVER } from './lib/config.mjs'
import { ask } from './lib/model.mjs'
import { initLibrary } from './db/init.mjs'
import * as store from './lib/store.mjs'
import { runDb, libraryStats } from './lib/db.mjs'
import { startTurn, stopTurn, snapshot, waitEvents, removeChat, isRunning, HttpError } from './lib/agent.mjs'
import * as jobs from './lib/jobs.mjs'
import { chapters, leads } from './lib/libwrite.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC = path.join(HERE, 'public')
const NM = path.join(HERE, 'node_modules')
const VENDOR = { 'marked.js': 'marked/lib/marked.umd.js', 'purify.js': 'dompurify/dist/purify.min.js' }
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.pdf': 'application/pdf',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' }
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)

// the library: created on first start, repositories refreshed from db/repositories.json on every start
const lib = initLibrary(LIBRARY_DB)

// --- sessions: a signed cookie holding the name typed at sign-in ---
const COOKIE = 'sorge_session'
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url')
function sessionCookie(name) {
  const v = `${Buffer.from(name).toString('base64url')}.${Date.now() + 180 * 864e5}`
  return `${COOKIE}=${v}.${sign(v)}; Path=${BASE}; HttpOnly; SameSite=Lax; Max-Age=${180 * 86400}`
}
function whoIs(req) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))
  if (!m) return null
  const [n, exp, sig] = m[1].split('.')
  if (!sig || sign(`${n}.${exp}`) !== sig || Number(exp) < Date.now()) return null
  const who = Buffer.from(n, 'base64url').toString()
  return USERS.get(who.toLowerCase())?.name === who ? who : null  // a removed account is signed out
}
let failures = []
const safeEqual = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

// --- helpers ---
// which version of the app this server hands out. Every reply carries it, so a tab left open across an update notices
// and reloads (Dec 12: Jim's tab from before the chapters update kept showing "which chapter?" on the Library)
const BUILD = crypto.createHash('sha1').update(['index.html', 'app.js', 'app.css'].map(f => fs.readFileSync(path.join(PUBLIC, f))).join('')).digest('hex').slice(0, 12)
function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body) || typeof body === 'string'
  res.writeHead(status, { 'Cache-Control': 'no-store', 'X-Build': BUILD, ...(isBuf ? {} : { 'Content-Type': 'application/json; charset=utf-8' }), ...headers })
  res.end(isBuf ? body : JSON.stringify(body))
}
async function readJson(req) {
  let size = 0; const chunks = []
  for await (const c of req) { size += c.length; if (size > 2e6) throw new HttpError(413, 'too large'); chunks.push(c) }
  try { return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {} } catch { throw new HttpError(400, 'bad JSON') }
}
async function sendFile(req, res, file, { type, headers = {}, cache = 'no-store' } = {}) {
  let st
  try { st = await fsp.stat(file) } catch { return send(res, 404, { error: 'not found' }) }
  if (!st.isFile()) return send(res, 404, { error: 'not found' })
  const ct = type || TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream'
  // the pages carry {{BASE}} where the app's address goes, so it is set in one place (lib/config.mjs)
  if (ct.startsWith('text/html')) {
    const html = Buffer.from((await fsp.readFile(file, 'utf8')).replaceAll('{{BASE}}', BASE).replaceAll('{{BUILD}}', BUILD))
    res.writeHead(200, { 'Content-Type': ct, 'Content-Length': html.length, 'Cache-Control': cache, ...headers })
    return res.end(req.method === 'HEAD' ? undefined : html)
  }
  const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/)
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2]))
    const end = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1
    if (start > end || start >= st.size) return send(res, 416, '', { 'Content-Range': `bytes */${st.size}` })
    res.writeHead(206, { 'Content-Type': ct, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': cache, ...headers })
    return fs.createReadStream(file, { start, end }).pipe(res)
  }
  res.writeHead(200, { 'Content-Type': ct, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': cache, ...headers })
  if (req.method === 'HEAD') return res.end()
  fs.createReadStream(file).pipe(res)
}

// --- routes ---
const routes = []
const route = (method, pattern, handler, open = false) =>
  routes.push({ method, re: new RegExp(`^${BASE}${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), handler, open })

route('GET', '/health', (req, res) => send(res, 200, { ok: true, model: MODEL }), true)

route('POST', '/api/login', async (req, res) => {
  failures = failures.filter(t => t > Date.now() - 10 * 60e3)
  if (failures.length >= 20) return send(res, 429, { error: 'Too many tries. Wait ten minutes.' })
  const { name, passcode } = await readJson(req)
  const typed = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 40)
  if (!typed) return send(res, 400, { error: 'Type your name.' })
  const user = USERS.get(typed.toLowerCase())
  if (!user || !safeEqual(String(passcode || ''), user.passcode)) { failures.push(Date.now()); return send(res, 401, { error: 'That name and passcode do not match.' }) }
  log('sign-in', user.name)
  send(res, 200, { name: user.name }, { 'Set-Cookie': sessionCookie(user.name) })
}, true)
route('POST', '/api/logout', (req, res) => send(res, 200, { ok: true }, { 'Set-Cookie': `${COOKIE}=; Path=${BASE}; Max-Age=0` }), true)
route('GET', '/api/me', (req, res) => { const who = whoIs(req); send(res, who ? 200 : 401, who ? { name: who, approver: who === APPROVER } : { error: 'signed out' }) }, true)

// the page "How it works": its text is public/how-it-works.md, the counts are the library's of the moment
route('GET', '/api/how', async (req, res) => {
  const s = await libraryStats(), n = x => Number(x).toLocaleString('en-US')
  const per = s.chapters.filter(c => c.documents).map(c => `${n(c.documents)} on ${c.title}`)
  const fill = { documents: n(s.totals.documents), pages: n(s.totals.pages), summaries: n(s.totals.summaries),
    chapters: per.length > 1 ? `${per.slice(0, -1).join(', ')} and ${per.at(-1)}` : per.join('') }
  const text = await fsp.readFile(path.join(PUBLIC, 'how-it-works.md'), 'utf8')
  send(res, 200, { text: text.replace(/\{\{(\w+)\}\}/g, (m, k) => fill[k] ?? m) })
})
route('GET', '/api/stats', async (req, res) => send(res, 200, await libraryStats()))
const chapterParam = url => {
  const c = url.searchParams.get('chapter')
  if (!c) throw new HttpError(400, 'which chapter?')
  if (!chapters.get(c)) throw new HttpError(404, 'No such chapter.')
  return c
}
route('GET', '/api/chapters', (req, res) => send(res, 200, chapters.list().map(c => ({ id: c.id, title: c.title, description: c.description,
  documents: c.documents, offline: c.offline, leads: c.leads }))))
route('GET', '/api/library', async (req, res, p, who, url) => {
  const chapter = chapterParam(url)
  const L = await runDb('library', { chapter, q: url.searchParams.get('q') || '', by: url.searchParams.get('by') || '', repo: url.searchParams.get('repo') || '' })
  send(res, 200, { ...L, jobs: collectionsOf(chapter) })
})
route('GET', '/api/sources', async (req, res, p, who, url) => send(res, 200, await runDb('sources', { chapter: chapterParam(url) })))
route('GET', '/api/leads', (req, res, p, who, url) => send(res, 200, { leads: leads.list(chapterParam(url)) }))

// collections: those of a conversation or of a chapter (the Library shows the ones waiting, running, and those that
// ended in the last seven days)
const collectionsOf = chapter => {
  const since = new Date(Date.now() - 7 * 864e5).toISOString()
  return store.jobs.list({ chapter }).filter(j => !['done', 'failed', 'cancelled'].includes(j.state) || (j.finished || j.updated) >= since).map(jobs.view)
}
route('GET', '/api/jobs', (req, res, p, who, url) => {
  const chat = url.searchParams.get('chat'), chapter = url.searchParams.get('chapter')
  if (!chat && !chapter) throw new HttpError(400, 'chat or chapter')
  send(res, 200, chat ? store.jobs.list({ chat }).map(jobs.view) : collectionsOf(chapter))
})
// Bart's OK or no, in the app
route('POST', '/api/jobs/:id/decide', async (req, res, p, who) => {
  if (who !== APPROVER) throw new HttpError(403, `Only ${APPROVER} can answer this.`)
  const { answer } = await readJson(req)
  if (answer !== 'yes' && answer !== 'no') throw new HttpError(400, 'yes or no')
  try { send(res, 200, jobs.decide(p.id, answer === 'yes', APPROVER.toLowerCase())) } catch (e) { throw new HttpError(409, e.message) }
})
route('POST', '/api/jobs/:id/cancel', (req, res, p, who) => {
  try { send(res, 200, jobs.cancel(p.id, who.toLowerCase())) } catch (e) { throw new HttpError(409, e.message) }
})
// Bart's text "yes" or "no", passed on by the iMessage dispatcher on ola.cx (src/lib/imessage/dispatch.ts) with the shared
// secret. It answers the most recently asked request still waiting; with none waiting it says so and the text goes on
// to whoever would have had it.
route('POST', '/api/approvals/reply', async (req, res) => {
  const secret = process.env.SORGE_BRIDGE_SECRET
  if (!secret) return send(res, 503, { error: 'SORGE_BRIDGE_SECRET is not set' })
  if (!safeEqual(String(req.headers['x-hannelore-secret'] || ''), secret)) return send(res, 401, { error: 'no' })
  const { answer } = await readJson(req)
  const a = String(answer || '').trim().toLowerCase().replace(/\.$/, '')
  if (a !== 'yes' && a !== 'no') return send(res, 400, { error: 'yes or no' })
  const r = jobs.replyByText(a)
  log('text from Bart:', a, r.handled ? `→ ${r.job}` : '(nothing waiting)')
  send(res, 200, r)
}, true)
route('GET', '/api/documents/:id', async (req, res, p) => {
  const id = decodeURIComponent(p.id)
  let d
  try { d = await runDb('document', { id }) }
  catch (e) { throw new HttpError(404, String(e.message).startsWith('no document') ? 'No such document.' : e.message) }
  send(res, 200, { ...d, english: d.meta.language ? store.translations.forDocument(id) : {} })
})

// the English of one page of a document not in English: made once by the model, then kept in app.db. A second
// request for the same page while the first is being made waits for it instead of asking the model again.
const TRANSLATE = `You translate pages of archival documents on German unification, 1989-90, into English for two historians.
Translate the whole page faithfully and completely: every sentence, in order, nothing summarized, left out or added. No commentary, no notes, no heading, no preamble, no markdown: only the translation.
Keep the paragraph breaks of the page; lines broken only by the typewriter or the page layout inside a sentence may be joined. Keep headings, numbered points, speaker names, file numbers, dates, abbreviations and footnote numbers where they are. Names stay as written. Where the scan is garbled beyond reading, write [illegible]. A passage already in English stays as it is.`
// what is left in the original language: a paragraph of German, Cyrillic or French running text, or a note to itself
const STOP = { German: /^(der|die|das|und|ist|nicht|mit|den|dem|des|sich|auch|wir|ein|eine|zu|von|für|auf|daß|dass|wird|werden)$/i,
  French: /^(le|la|les|et|est|des|du|une|pour|dans|qui|que|sur|avec|aux|nous|sont)$/i }
function untranslated(text, language) {
  if (/^\s*\[(correction|note)/im.test(text)) return 'a note to itself'
  if (language === 'Russian') {
    const cyr = (text.match(/\p{Script=Cyrillic}/gu) || []).length, all = (text.match(/\p{L}/gu) || []).length
    return cyr > all * 0.05 ? 'Russian' : ''
  }
  const stop = STOP[language]; if (!stop) return ''
  for (const para of text.split(/\n\s*\n/)) {
    const words = para.match(/\p{L}+/gu) || []
    if (words.length >= 12 && words.filter(w => stop.test(w)).length > words.length * 0.2) return language
  }
  return ''
}
const translating = new Map()
async function translatePage(id, page, who) {
  const { meta, pages } = await runDb('document', { id, pages: String(page) })
  if (!meta.language) throw new HttpError(400, 'This document is in English.')
  const pg = pages.find(x => x.page === page)
  if (!pg || !pg.text.trim()) throw new HttpError(404, 'No text on this page.')
  const t0 = Date.now()
  const prompt = `A page of: ${meta.title} (${meta.doc_type || 'document'}, ${meta.doc_date || 'undated'}), in ${meta.language}.\n\n`
    + `<page number="${page}">\n${pg.text}\n</page>\n\nTranslate the page above into English. Begin the answer with the first words of the page in English.`
  // a model sometimes starts by copying the original, then corrects itself in a bracket: such an answer is asked again
  let text = '', bad = ''
  for (let attempt = 0; attempt < 3; attempt++) {
    text = await ask({ system: TRANSLATE, model: TRANSLATE_MODEL, timeoutMs: 5 * 60e3, prompt })
    if (!(bad = untranslated(text, meta.language))) break
    log('translation retried', id, page, bad)
  }
  if (bad) throw new Error(`still ${bad} after three tries`)
  store.translations.save(id, page, text, TRANSLATE_MODEL, who)
  log('translated', id, 'page', page, `${((Date.now() - t0) / 1000).toFixed(1)} s`)
  return text
}
route('POST', '/api/documents/:id/pages/:page/english', async (req, res, p, who) => {
  const id = decodeURIComponent(p.id), page = Number(p.page)
  if (!Number.isInteger(page) || page < 1) throw new HttpError(400, 'bad page')
  const cached = store.translations.get(id, page)
  if (cached != null) return send(res, 200, { text: cached })
  const key = `${id}#${page}`
  let job = translating.get(key)
  if (!job) {
    job = translatePage(id, page, who).finally(() => translating.delete(key))
    translating.set(key, job)
  }
  try { send(res, 200, { text: await job }) }
  catch (e) {
    if (e instanceof HttpError) throw e
    log('translation failed', id, page, String(e?.message || e).slice(0, 300))
    throw new HttpError(502, 'The translation did not come through. Try again.')
  }
})

route('GET', '/api/chats', (req, res) => {
  const titles = chapters.titles()
  send(res, 200, store.chats.list().map(c => ({ ...c, chapters: c.chapters.map(id => titles[id]).filter(Boolean), running: isRunning(c.id) })))
})
route('POST', '/api/chats', async (req, res, p, who) => {
  const { text } = await readJson(req)
  const q = String(text || '').trim()
  if (!q) return send(res, 400, { error: 'Ask something.' })
  const title = q.replace(/\s+/g, ' ').slice(0, 90) + (q.length > 90 ? '…' : '')
  const id = store.chats.create({ title, author: who })
  startTurn(id, q, who)
  send(res, 200, { id })
})
route('GET', '/api/chats/:id', (req, res, p) => {
  const snap = snapshot(p.id), titles = chapters.titles()
  snap.chat.chapters = snap.chat.chapters.map(id => titles[id]).filter(Boolean)
  send(res, 200, snap)
})
route('DELETE', '/api/chats/:id', (req, res, p) => { removeChat(p.id); send(res, 200, { ok: true }) })
route('POST', '/api/chats/:id/messages', async (req, res, p, who) => {
  const { text } = await readJson(req)
  const q = String(text || '').trim()
  if (!q) return send(res, 400, { error: 'Ask something.' })
  startTurn(p.id, q, who)
  send(res, 200, { ok: true })
})
route('POST', '/api/chats/:id/stop', (req, res, p) => send(res, 200, { stopped: stopTurn(p.id) }))
route('GET', '/api/chats/:id/events', async (req, res, p, who, url) => {
  const after = Number(url.searchParams.get('after') || 0)
  const wait = Math.min(Number(url.searchParams.get('wait') || 0), 30) * 1000
  if (!store.chats.get(p.id)) return send(res, 404, { error: 'no such conversation' })
  send(res, 200, await waitEvents(p.id, after, wait))
})

// a document's PDF, for signed-in readers only: SORGE_DATA/docs/<id>.pdf
route('GET', '/docs/:file', (req, res, p) => {
  const m = decodeURIComponent(p.file).match(/^([\w.-]+)\.pdf$/)
  if (!m) return send(res, 404, { error: 'not found' })
  sendFile(req, res, path.join(DOCS, `${m[1]}.pdf`), { headers: { 'Content-Disposition': `inline; filename="${m[1]}.pdf"` }, cache: 'private, max-age=86400' })
})

route('GET', '/vendor/:file', (req, res, p) => {
  const rel = VENDOR[p.file]
  rel ? sendFile(req, res, path.join(NM, rel), { type: TYPES['.js'], cache: 'public, max-age=86400' }) : send(res, 404, { error: 'not found' })
}, true)
route('GET', '/static/(?<file>.+)', (req, res, p) => {
  const file = path.normalize(path.join(PUBLIC, decodeURIComponent(p.file)))
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 404, { error: 'not found' })
  sendFile(req, res, file, { cache: p.file.startsWith('fonts/') ? 'public, max-age=604800' : 'no-cache' })
}, true)
route('GET', '/', (req, res) => sendFile(req, res, path.join(PUBLIC, 'index.html'), { cache: 'no-cache' }), true)

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  // the old address: /sorge and everything under it, to the same place under BASE (the hash stays in the browser)
  const old = OLD_BASES.find(b => url.pathname === b || url.pathname.startsWith(b + '/'))
  if (old) return send(res, 301, '', { Location: BASE + url.pathname.slice(old.length) + url.search })
  if (url.pathname === '/' || url.pathname === BASE) return send(res, 302, '', { Location: `${BASE}/` })
  const method = req.method === 'HEAD' ? 'GET' : req.method
  for (const r of routes) {
    if (r.method !== method) continue
    const m = url.pathname.match(r.re)
    if (!m) continue
    const who = whoIs(req)
    if (!r.open && !who) return send(res, 401, { error: 'signed out' })
    try { return await r.handler(req, res, m.groups || {}, who, url) } catch (e) {
      if (!(e instanceof HttpError)) log('error', req.method, url.pathname, e?.stack || e)
      if (!res.headersSent) return send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong on the server.' })
      return res.end()
    }
  }
  send(res, 404, { error: 'not found' })
})
server.requestTimeout = 0
server.headersTimeout = 60e3
server.listen(PORT, () => {
  log(`Hannelore on http://localhost:${PORT}${BASE}/ (model ${MODEL}; library ${lib.repositories} repositories, ${lib.documents} documents)`)
  libraryStats().catch(e => log('stats failed', e.message))
  jobs.resume()
})
