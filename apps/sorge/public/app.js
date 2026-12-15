// Hannelore (named Sorge until 2026-12-08): the web app. Hash routes: #/ a new conversation, #/list the conversations (a view of its own on a phone),
// #/c/<id> a conversation, #/library[/<chapter>[/<repository>[/offline]]], #/sources[/<chapter>], #/leads[/<chapter>],
// #/how how it works, #/d/<id>[/<page>] one document in the reader. The Library, Sources and Leads show one chapter of the book at a time.
const BASE = document.documentElement.dataset.base   // filled in by the server from lib/config.mjs
const app = document.getElementById('app')
const state = { me: null, approver: false, view: null, stats: null, chapters: null }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const $ = (s, el = document) => el.querySelector(s)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const fmt = n => Number(n || 0).toLocaleString('en-US')
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e }
const plural = (n, w) => `${fmt(n)} ${w}${n === 1 ? '' : 's'}`
const repoCount = n => `${fmt(n)} ${n === 1 ? 'repository' : 'repositories'}`

function when(iso) {
  if (!iso) return ''
  const d = new Date(iso), s = (Date.now() - d) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (d.toDateString() === new Date().toDateString()) return `today ${time}`
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })
}
// a document's date as written in the catalogue (1990-02-24, 1990-02 or 1990), in words
function docDate(s) {
  if (!s) return 'Undated'
  const m = String(s).match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/)
  if (!m) return s
  const d = new Date(Date.UTC(+m[1], m[2] ? +m[2] - 1 : 0, m[3] ? +m[3] : 1))
  const o = { timeZone: 'UTC', year: 'numeric', ...(m[2] ? { month: 'short' } : {}), ...(m[3] ? { day: 'numeric' } : {}) }
  return d.toLocaleDateString('en-US', o)
}

// a tab left open across an update runs the old app against the new server. Every reply names the server's version;
// when it differs from this page's, reload: at once if nothing is being typed, otherwise at the next page change
const BUILD = document.documentElement.dataset.build
let stale = false
const typing = () => [...document.querySelectorAll('textarea, input[type=text], input[type=search], input[type=password]')].some(i => i.value.trim())
function noteBuild(res) {
  const b = res.headers.get('X-Build')
  if (!BUILD || !b || b === BUILD || stale) return
  // once per server version, so a page that somehow comes back old does not reload forever
  try { if (sessionStorage.getItem('sorge:reloaded') === b) return; sessionStorage.setItem('sorge:reloaded', b) } catch { return }
  stale = true
  if (!typing() && !document.querySelector('.working:not([hidden])')) location.reload()
}
window.addEventListener('hashchange', () => { if (stale) location.reload() })
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state.me) api('/api/me').catch(() => {}) })

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
  const data = await res.json().catch(() => ({}))
  noteBuild(res)
  if (res.status === 401 && path !== '/api/login' && path !== '/api/me') { state.me = null; route(); throw new Error('signed out') }
  if (!res.ok) throw new Error(data.error || `${res.status} ${res.statusText}`)
  return data
}

// markdown; doc:ID#page links open the reader at that page
marked.use({ gfm: true, renderer: {
  link({ href, title, tokens }) {
    const inner = this.parser.parseInline(tokens)
    const m = String(href).match(/^doc:([\w.-]+)(?:#p?(\d+))?$/)
    if (m) return `<a class="cite" href="#/d/${esc(m[1])}${m[2] ? `/${m[2]}` : ''}">${inner}</a>`
    return `<a href="${esc(href)}" target="_blank" rel="noopener"${title ? ` title="${esc(title)}"` : ''}>${inner}</a>`
  },
} })
function md(s) {
  const box = el('div')
  box.innerHTML = DOMPurify.sanitize(marked.parse(s || ''), { ADD_ATTR: ['target'] })
  // words quoted from a document get the gold highlight: every text in a blockquote except its citation link
  for (const q of box.querySelectorAll('blockquote')) {
    const walker = document.createTreeWalker(q, NodeFilter.SHOW_TEXT)
    const nodes = []
    while (walker.nextNode()) if (walker.currentNode.textContent.trim() && !walker.currentNode.parentElement.closest('a.cite')) nodes.push(walker.currentNode)
    for (const n of nodes) { const mk = document.createElement('mark'); n.replaceWith(mk); mk.append(n) }
  }
  return box.innerHTML
}
// clicking a citation under a quote carries the quote to the reader, which highlights it on the page
document.addEventListener('click', e => {
  const a = e.target.closest('a.cite'); if (!a) return
  const q = a.closest('blockquote')
  try { sessionStorage.setItem('sorge:quote', q ? [...q.querySelectorAll('mark')].map(m => m.textContent).join(' ') : '') } catch {}
})

function autosize(ta) {
  const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 200) + 'px' }
  ta.addEventListener('input', fit); fit()
}
function submitOnEnter(ta, form) {
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit() }
  })
}

// ---------- shell + routing ----------
function top(active) {
  const link = (href, key, label) => `<a href="${href}" class="${active === key ? 'on' : ''}"${active === key ? ' aria-current="page"' : ''}>${label}</a>`
  const ch = state.chapter ? `/${state.chapter}` : ''
  return `<header class="top"><a class="name word" href="#/">Hannelore</a>
    <button type="button" class="menu-btn" data-act="menu" aria-expanded="false" aria-controls="topnav">Menu</button>
    <nav id="topnav">${link('#/list', 'chats', 'Conversations')}${link(`#/library${ch}`, 'library', 'Library')}${link(`#/sources${ch}`, 'sources', 'Sources')}${link(`#/leads${ch}`, 'leads', 'Leads')}
    <span class="acct"><span class="me">${esc(state.me)}</span><button type="button" data-act="logout">Sign out</button></span></nav></header>`
}
// the phone menu: open and close it; a tap anywhere else, a link or Escape closes it
const setMenu = open => {
  const h = $('.top'); if (!h) return
  h.classList.toggle('open', open)
  $('.menu-btn', h)?.setAttribute('aria-expanded', String(open))
  $('.menu-btn', h) && ($('.menu-btn', h).textContent = open ? 'Close' : 'Menu')
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false) })
app.addEventListener('click', async e => {
  const t = e.target.closest('[data-act]')
  if (t?.dataset.act === 'menu') { setMenu(!$('.top').classList.contains('open')); return }
  if (!e.target.closest('.top nav') || e.target.closest('.top nav a')) setMenu(false)
  if (t?.dataset.act === 'logout') { await api('/api/logout', { method: 'POST' }).catch(() => {}); state.me = null; location.hash = '#/'; route() }
})
function route() {
  state.view?.teardown?.()
  state.view = null
  if (!state.me) return renderSignin()
  const h = location.hash.replace(/^#/, '') || '/'
  let m
  if ((m = h.match(/^\/c\/(\w+)$/))) return renderMain(m[1])
  if (h === '/list') return renderMain(null, true)
  if (h === '/new') return renderMain(null)
  // on a phone the start page is the list of conversations; a new one is a tap away
  if (h === '/' && matchMedia('(max-width: 860px)').matches) return renderMain(null, true)
  if ((m = h.match(/^\/library(?:\/([\w.-]+))?(?:\/([\w.-]+))?(\/offline)?$/))) return renderLibrary(m[1] || '', m[2] || '', !!m[3])
  if ((m = h.match(/^\/sources(?:\/([\w.-]+))?$/))) return renderSources(m[1] || '')
  if ((m = h.match(/^\/leads(?:\/([\w.-]+))?$/))) return renderLeads(m[1] || '')
  if (h === '/how') return renderHow()
  if ((m = h.match(/^\/d\/([\w.-]+)(?:\/(\d+))?$/))) return renderReader(m[1], m[2] ? +m[2] : null)
  return renderMain(null)
}
window.addEventListener('hashchange', route)

// ---------- sign-in ----------
function renderSignin() {
  document.title = 'Hannelore'
  let name = ''
  try { name = localStorage.getItem('sorge:name') || '' } catch {}
  app.innerHTML = `<div class="signin"><form>
    <h1 class="word">Hannelore</h1>
    <label>Name<input type="text" name="name" autocomplete="username" autocapitalize="words" required value="${esc(name)}"></label>
    <label>Passcode<input type="password" name="passcode" autocomplete="current-password" required></label>
    <p class="err" role="alert"></p>
    <button class="btn" type="submit">Sign in</button></form></div>`
  const form = $('form', app)
  ;(name ? form.passcode : form.name).focus()
  form.addEventListener('submit', async e => {
    e.preventDefault()
    const btn = $('button', form); btn.disabled = true
    try {
      const r = await api('/api/login', { method: 'POST', body: { name: form.name.value, passcode: form.passcode.value } })
      try { localStorage.setItem('sorge:name', r.name) } catch {}
      state.me = r.name
      state.approver = !!(await api('/api/me').catch(() => ({}))).approver
      route()
    } catch (err) { $('.err', form).textContent = err.message; btn.disabled = false }
  })
}

// ---------- main screen: the conversations, and one conversation ----------
async function loadSide(currentId) {
  const list = $('#side-list'); if (!list) return
  const chats = await api('/api/chats').catch(() => [])
  list.innerHTML = chats.map(c => `<li><a href="#/c/${c.id}" class="${c.id === currentId ? 'on' : ''}"><div class="t">${esc(c.title)}</div><div class="m">${[c.chapters?.length ? `<span class="ch">${esc(c.chapters.join(', '))}</span>` : '', esc(c.author || ''), when(c.created)].filter(Boolean).join(' · ')}</div></a></li>`).join('')
    || '<li class="empty">No conversations yet.</li>'
}

async function renderMain(id, list = false) {
  const view = { id, alive: true, last: 0, running: false, polling: false, answer: null, stream: null, streamText: '', streamTimer: null,
    steps: new Map(), jobs: new Map(), jobTimer: null, teardown() { this.alive = false; clearTimeout(this.streamTimer); clearTimeout(this.jobTimer) } }
  state.view = view
  app.innerHTML = top(list ? 'chats' : '') + `<div class="chat${list ? ' list' : ''}">
    <aside class="side"><a class="new" href="#/new">New conversation</a><ul id="side-list"></ul><a class="how" href="#/how">How it works</a><a class="namesake" href="${BASE}/static/hannelore.html">Hannelore Kohl</a><button type="button" class="link out" data-act="logout">Sign out</button></aside>
    <div class="convo"><div class="thread" id="thread"><div id="turns"></div><p class="working" hidden>Working on an answer…</p></div>
    <div class="composer"><form><textarea rows="1" placeholder="${id ? 'Ask a follow-up' : 'Ask about the sources'}" aria-label="Your question"></textarea><button class="btn" type="submit">Ask</button></form><p class="err" role="alert"></p></div></div></div>`
  loadSide(id)
  view.thread = $('#thread'); view.turns = $('#turns'); view.workEl = $('.working')
  const form = $('.composer form'), ta = $('textarea', form), btn = $('button', form), errEl = $('.composer .err')
  view.btn = btn
  autosize(ta); submitOnEnter(ta, form)
  form.addEventListener('submit', async e => {
    e.preventDefault()
    errEl.textContent = ''
    if (view.running) { btn.disabled = true; await api(`/api/chats/${id}/stop`, { method: 'POST' }).catch(() => {}); return }
    const text = ta.value.trim(); if (!text) return
    btn.disabled = true
    try {
      if (!id) { const r = await api('/api/chats', { method: 'POST', body: { text } }); location.hash = `#/c/${r.id}`; return }
      await api(`/api/chats/${id}/messages`, { method: 'POST', body: { text } })
      ta.value = ''; ta.dispatchEvent(new Event('input'))
      setRunning(view, true); poll(view)
    } catch (err) { errEl.textContent = err.message } finally { btn.disabled = false }
  })

  if (!id) {
    document.title = 'Hannelore'
    if (!list || matchMedia('(min-width: 861px)').matches) ta.focus()
    return
  }

  let snap
  try { snap = await api(`/api/chats/${id}`) } catch (err) { view.turns.innerHTML = `<p class="note-err">${esc(err.message)}</p>`; return }
  if (!view.alive) return
  document.title = `${snap.chat.title} · Hannelore`
  const meta = el('div', 'meta', `<span>Started by ${esc(snap.chat.author || 'someone')}, ${when(snap.chat.created)}${snap.chat.chapters?.length ? ` · ${esc(snap.chat.chapters.join(', '))}` : ''}</span><button type="button" class="link">Delete</button>`)
  view.thread.prepend(meta)
  $('button', meta).addEventListener('click', ev => confirmInline(ev.target, 'Delete this conversation?', async () => {
    await api(`/api/chats/${id}`, { method: 'DELETE' }); location.hash = '#/'
  }))
  for (const ev of snap.events) apply(view, ev)
  view.last = snap.last
  pollJobs(view)
  if (snap.partial) { ensureStream(view); view.streamText = snap.partial; renderStream(view) }
  setRunning(view, snap.running)
  toBottom(view)
  if (snap.running) poll(view)
  else if (matchMedia('(min-width: 861px)').matches) ta.focus()
}
const nearBottom = v => v.thread.scrollTop + v.thread.clientHeight > v.thread.scrollHeight - 160
const toBottom = v => { v.thread.scrollTop = v.thread.scrollHeight }

function setRunning(view, on) {
  view.running = on
  view.workEl.hidden = !on
  view.btn.textContent = on ? 'Stop' : 'Ask'
  view.btn.classList.toggle('second', on)
  view.btn.disabled = false
}
async function poll(view) {
  if (view.polling) return
  view.polling = true
  while (view.alive && view.running) {
    try {
      const r = await api(`/api/chats/${view.id}/events?after=${view.last}&wait=25`)
      if (!view.alive) break
      const stick = nearBottom(view)
      for (const ev of r.events) if (ev.seq > view.last) { view.last = ev.seq; apply(view, ev) }
      if (!r.running) setRunning(view, false)
      if (stick) toBottom(view)
    } catch { if (!view.alive) break; await sleep(2500) }
  }
  view.polling = false
  if (view.alive) loadSide(view.id)
}
function answerEl(view) {
  if (!view.answer) { const t = el('section', 'turn'); t.append(view.answer = el('div', 'a')); view.turns.append(t) }
  return view.answer
}
function ensureStream(view) { if (!view.stream) { view.stream = el('div', 'md'); answerEl(view).append(view.stream) } }
function renderStream(view) { if (view.stream) view.stream.innerHTML = md(view.streamText) }
function stepsGroup(view) {
  const a = answerEl(view), last = a.lastElementChild
  if (last?.classList.contains('steps')) return last
  const g = el('div', 'steps'); a.append(g); return g
}

// what the agent is doing, in plain words
function describe(name, i = {}) {
  const one = s => String(s ?? '').replace(/\s+/g, ' ').trim()
  switch (name) {
    case 'search': return `Searching the library for “${one(i.query)}”`
    case 'read_document': return `Reading ${one(i.id)}${i.pages ? `, ${/^\d+$/.test(one(i.pages)) ? 'page' : 'pages'} ${one(i.pages)}` : ''}`
    case 'sql': return 'Looking through the catalogue'
    case 'WebSearch': return `Searching the web for “${one(i.query)}”`
    case 'WebFetch': return `Opening a page on ${host(one(i.url))}`
    case 'create_chapter': return `Starting the chapter “${one(i.title)}”`
    case 'save_leads': return 'Saving the sources as leads'
    case 'start_collection': return i.title ? `Collecting ${one(i.title)}` : 'Collecting'
    case 'list_collections': return 'Looking at the collections'
    case 'cancel_collection': return 'Cancelling a collection'
    default: return 'Working'
  }
}
function stepEl(view, id, name, input) {
  if (name === 'label_conversation') return null   // noting the chapter is not a step anyone needs to see
  let s = view.steps.get(id)
  if (!s) { s = el('div', 'step', '<span class="tx"></span><span class="res"></span>'); stepsGroup(view).append(s); view.steps.set(id, s) }
  s.dataset.name = name
  $('.tx', s).textContent = describe(name, input || {})
  if (input) s.dataset.id = input.id || ''
  if (name === 'sql' && input?.query && !$('details', s)) {
    const d = el('details', '', '<summary class="link">Show the query</summary><pre></pre>')
    $('pre', d).textContent = input.query
    s.append(d)
  }
  return s
}
function apply(view, ev) {
  switch (ev.type) {
    case 'user': {
      const t = el('section', 'turn', `<div class="q"><div class="who">${esc(ev.author || '')}</div><div class="qtext">${esc(ev.text)}</div></div>`)
      t.append(view.answer = el('div', 'a'))
      view.turns.append(t)
      view.stream = null; view.streamText = ''
      break
    }
    case 'delta':
      ensureStream(view)
      view.streamText += ev.text
      if (!view.streamTimer) view.streamTimer = setTimeout(() => { view.streamTimer = null; renderStream(view) }, 60)
      break
    case 'text':
      clearTimeout(view.streamTimer); view.streamTimer = null
      if (view.stream) { view.stream.innerHTML = md(ev.text); view.stream = null; view.streamText = '' }
      else answerEl(view).append(el('div', 'md', md(ev.text)))
      break
    case 'tool_start': stepEl(view, ev.id, ev.name); break
    case 'tool': stepEl(view, ev.id, ev.name, ev.input); break
    case 'tool_result': {
      const s = view.steps.get(ev.id); if (!s) break
      const sum = String(ev.summary || '').replace(/^Error:\s*/, '')
      if (!ev.ok) { s.classList.add('bad'); $('.res', s).textContent = `did not work: ${sum}`; break }
      // a collection: the step becomes its progress line, kept up to date while it runs
      if (ev.job) { s.classList.add('job'); s.dataset.job = ev.job; view.jobs.set(ev.job, s); $('.res', s).textContent = ''; if (view.last) pollJobs(view); break }
      if (s.dataset.name === 'read_document') $('.tx', s).textContent = $('.tx', s).textContent.replace(/^Reading [^,]+/, `Reading ${sum}`)
      else $('.res', s).textContent = sum
      break
    }
    case 'done':
      clearTimeout(view.streamTimer); view.streamTimer = null
      if (view.stream) { renderStream(view); view.stream = null }
      if (ev.error) answerEl(view).append(el('p', 'note-err', esc(ev.error)))
      else if (ev.stopped) answerEl(view).append(el('p', 'note-stop', 'Stopped.'))
      break
  }
}
// ---------- collections: one quiet line each, where they were asked for, and in the Library ----------
function jobHtml(j, { decide = false } = {}) {
  const missing = j.final && j.not_got?.length
    ? `<details class="nogot"><summary class="link">What could not be got</summary><ul>${j.not_got.map(x => `<li>${esc(x.what)}${x.why ? `: ${esc(x.why)}` : ''}</li>`).join('')}</ul></details>` : ''
  const ask = decide && state.approver && j.state === 'waiting'
    ? `<span class="decide">About ${esc(j.cost)} in plan usage. <button type="button" class="link yes" data-decide="yes" data-job="${esc(j.id)}">Collect</button><button type="button" class="link" data-decide="no" data-job="${esc(j.id)}">Don't collect</button></span>` : ''
  return `<span class="jl">${esc(j.line)}</span>${ask}${missing}`
}
async function pollJobs(view) {
  clearTimeout(view.jobTimer)
  if (!view.alive || !view.jobs.size) return
  const list = await api(`/api/jobs?chat=${view.id}`).catch(() => null)
  if (!view.alive || !list) return
  let open = false
  for (const j of list) {
    const s = view.jobs.get(j.id); if (!s) continue
    $('.tx', s).innerHTML = jobHtml(j)
    s.classList.toggle('ended', j.final)
    if (!j.final) open = true
  }
  if (open) view.jobTimer = setTimeout(() => pollJobs(view), 4000)
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-decide]'); if (!b) return
  b.parentElement.querySelectorAll('button').forEach(x => { x.disabled = true })
  try { await api(`/api/jobs/${b.dataset.job}/decide`, { method: 'POST', body: { answer: b.dataset.decide } }) }
  catch (err) { b.parentElement.replaceWith(el('span', 'note-err', esc(err.message))); return }
  state.view?.refreshJobs?.()
})

// ---------- chapters ----------
async function loadChapters() {
  state.chapters = await api('/api/chapters')
  return state.chapters
}
// the chapter asked for, or the one last looked at, or the first
function pickChapter(id) {
  const cs = state.chapters
  let c = cs.find(x => x.id === id)
  if (!c) { try { c = cs.find(x => x.id === localStorage.getItem('sorge:chapter')) } catch {} }
  c ||= cs[0]
  state.chapter = c?.id || null
  try { c && localStorage.setItem('sorge:chapter', c.id) } catch {}
  return c
}
// the chapters as one line under the page's heading: the one shown in navy, the others links to the same page
function chapterNav(current, page) {
  return `<nav class="chapters" aria-label="Chapters">${state.chapters.map(c => c.id === current.id
    ? `<span aria-current="page">${esc(c.title)}</span>` : `<a href="#/${page}/${esc(c.id)}">${esc(c.title)}</a>`).join('')}</nav>`
}

function confirmInline(btn, question, action) {
  const box = el('span', 'confirm', `${esc(question)} <button class="yes" type="button">Delete</button><button type="button">Keep</button>`)
  btn.replaceWith(box)
  const [yes, no] = box.querySelectorAll('button')
  yes.addEventListener('click', async () => { yes.disabled = true; try { await action() } catch (e) { box.replaceWith(el('span', 'note-err', esc(e.message))) } })
  no.addEventListener('click', () => box.replaceWith(btn))
}

// ---------- library ----------
const host = u => { try { return new URL(u).host.replace(/^www\./, '') } catch { return u } }
async function renderLibrary(chapterId = '', repo = '', toOffline = false) {
  document.title = 'Library · Hannelore'
  app.innerHTML = top('library') + '<main class="page"><h1>Library</h1><div id="lib"></div></main>'
  const view = { alive: true, timer: null, teardown() { this.alive = false; clearTimeout(this.timer) } }
  state.view = view
  let L, ch
  try {
    await loadChapters()
    // an older address named a repository where the chapter now goes
    if (chapterId && !state.chapters.some(c => c.id === chapterId)) { repo = chapterId; chapterId = '' }
    ch = pickChapter(chapterId)
    if (!ch) { $('#lib').innerHTML = '<p class="empty-docs">No chapters yet.</p>'; return }
    $('.top').outerHTML = top('library')
    L = await api(`/api/library?chapter=${encodeURIComponent(ch.id)}&repo=${encodeURIComponent(repo)}`)
  } catch (e) { $('#lib').innerHTML = `<p class="note-err">${esc(e.message)}</p>`; return }
  if (!view.alive) return
  const offlineItems = o => `<li><div class="ow">${esc(o.description)}</div>
    <div class="oc">${esc([o.collection, o.location_in_collection].filter(Boolean).join(', '))}</div>
    <div class="op">${esc(o.place || '')}</div>${o.how_to_see ? `<div class="oh">${esc(o.how_to_see)}</div>` : ''}
    <div class="os">${esc(o.status || '')}</div></li>`
  const offlineList = r => { const os = L.offline.filter(o => !r || o.repository_id === r)
    return os.length ? `<ul class="offline">${os.map(offlineItems).join('')}</ul>` : '<p class="empty-docs">Nothing listed from this source.</p>' }
  const withDocs = L.repositories.filter(r => r.documents)
  const base = `#/library/${ch.id}`
  $('#lib').innerHTML = `${chapterNav(ch, 'library')}${ch.description ? `<p class="ch-desc">${esc(ch.description)}</p>` : ''}
    <ul class="collections" id="collections"></ul>
    <div class="docs-head"><h2>Documents</h2>${L.total ? `<select class="repo" aria-label="Source"><option value="">All sources</option>${withDocs.map(r => `<option value="${esc(r.id)}"${r.id === repo ? ' selected' : ''}>${esc(r.name)} (${r.documents})</option>`).join('')}</select><input type="search" placeholder="Search titles, people and text" aria-label="Search the documents">` : ''}</div>
    <div id="docs"></div>
    ${L.offline.length || L.total ? `<h2 id="offline">Not online</h2><div id="offline-list">${L.offline.length ? offlineList(repo) : '<p class="empty-docs">Nothing listed.</p>'}</div>` : ''}
    <p class="where"><a href="#/sources/${esc(ch.id)}">Where the sources come from</a></p>`
  const draw = docs => {
    if (!L.total) { $('#docs').innerHTML = '<p class="empty-docs">Nothing collected for this chapter yet.</p>'; return }
    if (!docs.length) { $('#docs').innerHTML = '<p class="empty-docs">Nothing matches.</p>'; return }
    $('#docs').innerHTML = `<table class="docs"><thead><tr><th>Date</th><th>Title</th><th class="ty">Type</th><th class="re">Repository</th></tr></thead><tbody>
      ${docs.map(d => `<tr class="row" data-id="${esc(d.id)}"><td class="date">${esc(docDate(d.doc_date))}</td>
        <td><a href="#/d/${esc(d.id)}">${esc(d.title)}</a><div class="sub">${esc([d.doc_type, d.repository].filter(Boolean).join(' · '))}</div></td>
        <td class="ty">${esc(d.doc_type || '')}</td><td class="re">${esc(d.repository || '')}</td></tr>`).join('')}</tbody></table>`
  }
  draw(L.documents)
  $('#docs').addEventListener('click', e => { const r = e.target.closest('tr.row'); if (r && !e.target.closest('a')) location.hash = `#/d/${r.dataset.id}` })
  const input = $('.docs-head input'), by = $('.docs-head select.by'), rs = $('.docs-head select.repo')
  let t, n = 0
  const refresh = async () => {
    const my = ++n
    const r = await api(`/api/library?chapter=${encodeURIComponent(ch.id)}&q=${encodeURIComponent(input?.value || '')}&by=${encodeURIComponent(by?.value || '')}&repo=${encodeURIComponent(rs?.value || '')}`).catch(() => null)
    if (!r || my !== n || !view.alive) return
    // the first documents of a chapter that was empty: draw the page again, with the search and the sources
    if (!L.total && r.total) { L = r; return renderLibrary(ch.id, repo) }
    L.total = r.total
    draw(r.documents)
    return r
  }
  if (input) input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(refresh, 200) })
  if (by) by.addEventListener('change', refresh)
  // the source chosen also narrows the Not online list, and stays in the address so Back returns to it
  if (rs) rs.addEventListener('change', () => {
    if (L.offline.length) $('#offline-list').innerHTML = offlineList(rs.value)
    history.replaceState(null, '', rs.value ? `${base}/${rs.value}` : base)
    refresh()
  })
  // the chapter's collections: waiting for Bart, running, and those ended in the last week. While one runs, the line and
  // the documents are read again every few seconds, so the Library fills as the documents come in.
  let addedBefore = null
  const drawJobs = js => {
    $('#collections').innerHTML = js.slice().reverse().map(j => `<li class="${j.final ? 'ended' : ''}">${jobHtml(j, { decide: true })}</li>`).join('')
    const open = js.some(j => !j.final)
    const added = js.reduce((a, j) => a + (j.added || 0), 0)
    if (addedBefore !== null && added !== addedBefore) refresh()
    addedBefore = added
    clearTimeout(view.timer)
    if (open) view.timer = setTimeout(async () => { const js2 = await api(`/api/jobs?chapter=${encodeURIComponent(ch.id)}`).catch(() => null); if (js2 && view.alive) drawJobs(js2) }, 4000)
  }
  view.refreshJobs = async () => { const js2 = await api(`/api/jobs?chapter=${encodeURIComponent(ch.id)}`).catch(() => null); if (js2 && view.alive) drawJobs(js2) }
  drawJobs(L.jobs)
  if (toOffline && $('#offline')) $('.page').scrollTop = $('#offline').offsetTop - 24
}

// ---------- sources: one entry per repository, its text from repositories.json, its counts from the documents ----------
function heldLine(r) {
  if (!r.documents) return ''
  const span = r.first ? `, ${r.not_oral ? 'dated' : 'recorded'} ${docDate(r.first)}${r.last && r.last !== r.first ? ` to ${docDate(r.last)}` : ''}` : ''
  return `${plural(r.documents, 'document')}, ${plural(r.pages, 'page')}${span}.`
}
async function renderSources(chapterId = '') {
  document.title = 'Sources · Hannelore'
  app.innerHTML = top('sources') + '<main class="page sources"><h1>Sources</h1><div id="src"></div></main>'
  let S, ch
  try {
    await loadChapters()
    ch = pickChapter(chapterId)
    if (!ch) { $('#src').innerHTML = '<p class="empty-docs">No chapters yet.</p>'; return }
    $('.top').outerHTML = top('sources')
    S = await api(`/api/sources?chapter=${encodeURIComponent(ch.id)}`)
  } catch (e) { $('#src').innerHTML = `<p class="note-err">${esc(e.message)}</p>`; return }
  // the sources we hold documents from first, most documents first; then the rest in the order of repositories.json
  const rs = S.repositories.map((r, i) => ({ ...r, i })).sort((a, b) => (b.documents > 0) - (a.documents > 0) || b.documents - a.documents || a.i - b.i)
  const row = (term, html) => html ? `<dt>${term}</dt><dd>${html}</dd>` : ''
  const p = t => t ? `<p>${esc(t)}</p>` : ''
  const held = rs.filter(r => r.documents)
  const sum = k => held.reduce((n, r) => n + (r[k] || 0), 0)
  const on = ch.id === 'german-reunification' ? 'On unification' : 'On the chapter'
  $('#src').innerHTML = chapterNav(ch, 'sources') + (!rs.length ? '<p class="empty-docs">No sources for this chapter yet.</p>' : `<p class="src-total">${plural(held.length, 'source')}, ${plural(sum('documents'), 'document')}, ${plural(sum('pages'), 'page')}</p><ul class="src-index">${rs.map(r => `<li><a href="#/sources" data-go="${esc(r.id)}">${esc(r.name)}</a><span>${r.documents ? plural(r.documents, 'document') : 'nothing held'}</span></li>`).join('')}</ul>
    ${rs.map(r => `<section class="src" id="src-${esc(r.id)}">
      <h2>${esc(r.name)}</h2>
      <p class="src-where">${esc(r.holder || '')}${r.url ? `${r.holder ? ' · ' : ''}<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(host(r.url))}</a>` : ''}</p>
      <dl>
        ${row('What it is', p(r.description))}
        ${row(on, p(r.relevant))}
        ${row('What we hold', r.documents
          ? `<p>${esc(heldLine(r))} <a href="#/library/${esc(ch.id)}/${esc(r.id)}">Show them in the Library</a></p>${p(r.holding)}`
          : p(r.holding || 'Nothing.'))}
        ${row('What we could not get', p(r.missing) + (r.offline ? `<p><a href="#/library/${esc(ch.id)}/${esc(r.id)}/offline">${plural(r.offline, 'item')} on the Not online list</a></p>` : ''))}
        ${row('How complete', r.completeness ? `<p class="complete">${esc(r.completeness)}</p>` : '<p>Not checked yet.</p>')}
      </dl></section>`).join('')}`)
  $('#src').addEventListener('click', e => {
    const a = e.target.closest('[data-go]'); if (!a) return
    e.preventDefault()
    $('.page').scrollTop = $(`#src-${a.dataset.go}`).offsetTop - 24
  })
}

// ---------- how it works: public/how-it-works.md, its counts filled in by the server ----------
async function renderHow() {
  document.title = 'How it works · Hannelore'
  app.innerHTML = top('') + '<main class="page how-page"><div class="md"></div></main>'
  try { $('.how-page .md').innerHTML = md((await api('/api/how')).text) }
  catch (e) { $('.how-page .md').innerHTML = `<p class="note-err">${esc(e.message)}</p>` }
}

// ---------- leads: sources and documents that are not in the library yet, per chapter ----------
async function renderLeads(chapterId = '') {
  document.title = 'Leads · Hannelore'
  app.innerHTML = top('leads') + '<main class="page sources leads"><h1>Leads</h1><div id="src"></div></main>'
  let L, ch
  try {
    await loadChapters()
    ch = pickChapter(chapterId)
    if (!ch) { $('#src').innerHTML = '<p class="empty-docs">No chapters yet.</p>'; return }
    $('.top').outerHTML = top('leads')
    L = (await api(`/api/leads?chapter=${encodeURIComponent(ch.id)}`)).leads
  } catch (e) { $('#src').innerHTML = `<p class="note-err">${esc(e.message)}</p>`; return }
  const row = (term, html) => html ? `<dt>${term}</dt><dd>${html}</dd>` : ''
  // "state-c06265644 p1" in a citation opens that page of the held document
  const cited = t => esc(t).replace(/\b((?:state|bush|cia|nsa|adst|miller)[\w.-]*-[\w.-]+) p(\d+)/g, (m, id, pg) => `<a href="#/d/${id}/${pg}">${m}</a>`)
  const aside = s => [s.estimate, s.online, s.language].filter(Boolean).join(' · ')
  $('#src').innerHTML = chapterNav(ch, 'leads') + (!L.length ? '<p class="empty-docs">No leads for this chapter yet.</p>' : `<p class="lead-intro">Sources and documents not in the library yet.</p><ul class="src-index">${L.map(s => `<li><a href="#/leads" data-go="${esc(s.id)}">${esc(s.name)}</a><span>${esc(aside(s))}</span></li>`).join('')}</ul>
    ${L.map(s => `<section class="src" id="src-${esc(s.id)}">
      <h2>${esc(s.name)}</h2>
      ${s.where_url ? `<p class="src-where"><a href="${esc(s.where_url)}" target="_blank" rel="noopener">${esc(host(s.where_url))}</a></p>` : ''}
      <dl>
        ${row('What is there', s.what ? `<p>${esc(s.what)}</p>` : '')}
        ${row('How much', s.estimate ? `<p>${esc(s.estimate)}</p>` : '')}
        ${row('Online', s.online ? `<p>${esc(s.online)}</p>` : '')}
        ${row('Language', s.language ? `<p>${esc(s.language)}</p>` : '')}
        ${row('Not online', s.lacking ? `<p>${esc(s.lacking)}</p>` : '')}
      </dl>
      ${s.documents.length ? `<ol class="lead-docs">${s.documents.map(d => `<li>
        <span class="lead-date">${esc(d.date || '')}</span>
        <div>${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.title)}</a>` : esc(d.title)}
          ${d.why ? `<p>${esc(d.why)}</p>` : ''}
          ${d.cited ? `<p>Cited in ${cited(d.cited.replace(/^cited by \d+: /, ''))}</p>` : ''}
          <p class="lead-meta">${[d.who, d.length && (/^\d+$/.test(d.length) ? d.length + ' pages' : d.length), d.language && d.language !== s.language ? d.language : ''].filter(Boolean).map(esc).join(' · ')}</p></div></li>`).join('')}</ol>` : ''}
      </section>`).join('')}`)
  $('#src').addEventListener('click', e => {
    const a = e.target.closest('[data-go]'); if (!a) return
    e.preventDefault()
    $('.page').scrollTop = $(`#src-${a.dataset.go}`).offsetTop - 24
  })
}

// ---------- reader ----------
function highlight(text, quote) {
  const words = String(quote || '').match(/[\p{L}\p{N}]+/gu)
  if (!words || words.length < 2) return esc(text)
  const re = new RegExp(words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^\\p{L}\\p{N}]+'), 'iu')
  const m = re.exec(text)
  if (!m) return esc(text)
  return esc(text.slice(0, m.index)) + `<mark>${esc(m[0])}</mark>` + esc(text.slice(m.index + m[0].length))
}
async function renderReader(id, page) {
  let quote = ''
  try { quote = sessionStorage.getItem('sorge:quote') || ''; sessionStorage.removeItem('sorge:quote') } catch {}
  app.innerHTML = top('library') + '<main class="page reader" id="reader"><a class="back" href="#/library">Library</a><div id="doc"></div></main>'
  let d
  try { d = await api(`/api/documents/${encodeURIComponent(id)}`) } catch (e) { $('#doc').innerHTML = `<p class="note-err" style="margin-top:16px">${esc(e.message)}</p>`; return }
  const m = d.meta
  document.title = `${m.title} · Hannelore`
  if (m.chapter_id) $('#reader .back').href = `#/library/${m.chapter_id}`
  $('#doc').innerHTML = `<h1>${esc(m.title)}</h1>
    <dl class="memo">${[['PARTICIPANTS:', m.participants], ['DATE:', docDate(m.doc_date)], ['TYPE:', m.doc_type],
      ['SOURCE:', m.repository], ['CITATION:', m.citation],
      ['NOTES:', m.notes]].filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${m.file ? `<a class="pdf" href="${BASE}/docs/${encodeURIComponent(m.id)}.pdf${page ? `#page=${page}` : ''}" target="_blank" rel="noopener">Open the PDF</a>` : ''}
    ${m.summary ? `<section class="summary"><h2>Summary in English</h2><p>${esc(m.summary)}</p></section>` : ''}
    ${d.pages.length ? d.pages.map(p => `<section class="pg" id="p${p.page}" data-page="${p.page}"><div class="pg-h"><h2 aria-label="Page ${p.page}">- ${p.page} -</h2>${m.language
      ? `<button type="button" class="link lang" aria-pressed="false">English</button>` : ''}</div><div class="tx">${p.page === page ? highlight(p.text, quote) : esc(p.text)}</div></section>`).join('')
      : '<p class="pg muted">No text for this document.</p>'}`
  if (m.language) englishPages(m.id, d)
  if (page) {
    const target = $('#reader mark') || $(`#p${page}`)
    if (target) $('#reader').scrollTop = target.offsetTop - 24
  }
}

// a page of a document not in English can be read in English: the first time the server has it translated (and keeps
// it), after that it comes straight back. The pages a reader switched to English stay in English on this device.
function englishPages(id, d) {
  const key = `sorge:en:${id}`
  let shown
  try { shown = new Set(JSON.parse(localStorage.getItem(key) || '[]')) } catch { shown = new Set() }
  const remember = () => { try { shown.size ? localStorage.setItem(key, JSON.stringify([...shown])) : localStorage.removeItem(key) } catch {} }
  const original = Object.fromEntries(d.pages.map(p => [p.page, p.text]))
  const english = { ...d.english }
  const show = (sec, en) => {
    const n = +sec.dataset.page, b = $('.lang', sec), tx = $('.tx', sec)
    tx.textContent = en ? english[n] : original[n]
    tx.lang = en ? 'en' : ''
    b.textContent = en ? 'Original' : 'English'
    b.setAttribute('aria-pressed', String(en))
    en ? shown.add(n) : shown.delete(n)
    remember()
  }
  for (const sec of document.querySelectorAll('#doc .pg[data-page]')) if (shown.has(+sec.dataset.page) && english[sec.dataset.page] != null) show(sec, true)
  $('#doc').addEventListener('click', async e => {
    const b = e.target.closest('.lang'); if (!b || b.disabled) return
    const sec = b.closest('.pg'), n = +sec.dataset.page
    $('.pg-err', sec)?.remove()
    if (b.getAttribute('aria-pressed') === 'true') return show(sec, false)
    if (english[n] == null) {
      b.disabled = true; b.textContent = 'Translating…'
      try { english[n] = (await api(`/api/documents/${encodeURIComponent(id)}/pages/${n}/english`, { method: 'POST' })).text }
      catch (err) { b.disabled = false; b.textContent = 'English'; $('.pg-h', sec).after(el('p', 'note-err pg-err', esc(err.message))); return }
      b.disabled = false
      if (!sec.isConnected) return
    }
    show(sec, true)
  })
}

// ---------- start ----------
api('/api/me').then(r => { state.me = r.name; state.approver = !!r.approver }).catch(() => {}).finally(route)
