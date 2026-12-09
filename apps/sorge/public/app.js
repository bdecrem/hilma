// Sorge: the web app. Hash routes: #/ a new conversation, #/list the conversations (a view of its own on a phone),
// #/c/<id> a conversation, #/library, #/d/<id>[/<page>] one document in the reader.
const BASE = '/sorge'
const app = document.getElementById('app')
const state = { me: null, view: null, stats: null }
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

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
  const data = await res.json().catch(() => ({}))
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
  return `<header class="top"><a class="name word" href="#/">Sorge</a>
    <nav><a href="#/list" class="${active === 'chats' ? 'on' : ''}">Conversations</a><a href="#/library" class="${active === 'library' ? 'on' : ''}">Library</a>
    <span class="me">${esc(state.me)}</span><button type="button" data-act="logout">Sign out</button></nav></header>`
}
app.addEventListener('click', async e => {
  const t = e.target.closest('[data-act]')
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
  if (h === '/library') return renderLibrary()
  if ((m = h.match(/^\/d\/([\w.-]+)(?:\/(\d+))?$/))) return renderReader(m[1], m[2] ? +m[2] : null)
  return renderMain(null)
}
window.addEventListener('hashchange', route)

// ---------- sign-in ----------
function renderSignin() {
  document.title = 'Sorge'
  let name = ''
  try { name = localStorage.getItem('sorge:name') || '' } catch {}
  app.innerHTML = `<div class="signin"><form>
    <h1 class="word">Sorge</h1>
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
      route()
    } catch (err) { $('.err', form).textContent = err.message; btn.disabled = false }
  })
}

// ---------- main screen: the conversations, and one conversation ----------
async function loadSide(currentId) {
  const list = $('#side-list'); if (!list) return
  const chats = await api('/api/chats').catch(() => [])
  list.innerHTML = chats.map(c => `<li><a href="#/c/${c.id}" class="${c.id === currentId ? 'on' : ''}"><div class="t">${esc(c.title)}</div><div class="m">${esc(c.author || '')} · ${when(c.created)}</div></a></li>`).join('')
    || '<li class="empty">No conversations yet.</li>'
}

async function renderMain(id, list = false) {
  const view = { id, alive: true, last: 0, running: false, polling: false, answer: null, stream: null, streamText: '', streamTimer: null,
    steps: new Map(), teardown() { this.alive = false; clearTimeout(this.streamTimer) } }
  state.view = view
  app.innerHTML = top(list ? 'chats' : '') + `<div class="chat${list ? ' list' : ''}">
    <aside class="side"><a class="new" href="#/">New conversation</a><ul id="side-list"></ul><a class="village" href="/sorge/static/about.html">Sorge, Harz</a></aside>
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
    document.title = 'Sorge'
    const intro = el('p', 'intro', '')
    view.turns.append(intro)
    const s = state.stats || (state.stats = await api('/api/stats').catch(() => null))
    if (s) intro.textContent = s.totals.documents
      ? `The library holds ${plural(s.totals.documents, 'document')} from ${repoCount(s.repositories.filter(r => r.documents).length)}.`
      : 'The library has no documents yet.'
    if (!list || matchMedia('(min-width: 861px)').matches) ta.focus()
    return
  }

  let snap
  try { snap = await api(`/api/chats/${id}`) } catch (err) { view.turns.innerHTML = `<p class="note-err">${esc(err.message)}</p>`; return }
  if (!view.alive) return
  document.title = `${snap.chat.title} · Sorge`
  const meta = el('div', 'meta', `<span>Started by ${esc(snap.chat.author || 'someone')}, ${when(snap.chat.created)}</span><button type="button" class="link">Delete</button>`)
  view.thread.prepend(meta)
  $('button', meta).addEventListener('click', ev => confirmInline(ev.target, 'Delete this conversation?', async () => {
    await api(`/api/chats/${id}`, { method: 'DELETE' }); location.hash = '#/'
  }))
  for (const ev of snap.events) apply(view, ev)
  view.last = snap.last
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
    default: return 'Working'
  }
}
function stepEl(view, id, name, input) {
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
function confirmInline(btn, question, action) {
  const box = el('span', 'confirm', `${esc(question)} <button class="yes" type="button">Delete</button><button type="button">Keep</button>`)
  btn.replaceWith(box)
  const [yes, no] = box.querySelectorAll('button')
  yes.addEventListener('click', async () => { yes.disabled = true; try { await action() } catch (e) { box.replaceWith(el('span', 'note-err', esc(e.message))) } })
  no.addEventListener('click', () => box.replaceWith(btn))
}

// ---------- library ----------
const host = u => { try { return new URL(u).host.replace(/^www\./, '') } catch { return u } }
// how a document or a box came to be in the library
const NAMES = { jim: 'Jim', bart: 'Bart' }
const howCame = c => !c || c === 'agent' ? 'Collected by the agent' : `Requested by ${NAMES[c] || c}`
async function renderLibrary() {
  document.title = 'Library · Sorge'
  app.innerHTML = top('library') + '<main class="page"><h1>Library</h1><div id="lib"></div></main>'
  let L
  try { L = await api('/api/library') } catch (e) { $('#lib').innerHTML = `<p class="note-err">${esc(e.message)}</p>`; return }
  const repos = L.repositories.map(r => `<li><div><div class="rn">${esc(r.name)}</div><div class="rh">${esc(r.holder || '')}</div></div>
    <div><div class="ra">${esc(r.access || '')}</div>${r.url ? `<div class="ra"><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(host(r.url))}</a></div>` : ''}</div></li>`).join('')
  const offline = L.offline.map(o => `<li><div class="ow">${esc(o.description)}</div>
    <div class="oc">${esc([o.collection, o.location_in_collection].filter(Boolean).join(', '))}</div>
    <div class="op">${esc(o.place || '')}</div>${o.how_to_see ? `<div class="oh">${esc(o.how_to_see)}</div>` : ''}
    <div class="ob">${esc(howCame(o.collected))}${o.request_note ? `: “${esc(o.request_note)}”` : ''}</div>
    <div class="os">${esc(o.status || '')}</div></li>`).join('')
  $('#lib').innerHTML = `<div class="docs-head"><h2>Documents</h2>${L.total ? `${L.collectors.length > 1 ? `<select aria-label="Show documents"><option value="">All documents</option>${L.collectors.map(c => `<option value="${esc(c.value)}">${esc(howCame(c.value))} (${c.n})</option>`).join('')}</select>` : ''}<input type="search" placeholder="Search titles, people and text" aria-label="Search the documents">` : ''}</div>
    <div id="docs"></div>
    <h2>Not online</h2>${L.offline.length ? `<ul class="offline">${offline}</ul>` : '<p class="empty-docs">Nothing listed.</p>'}
    <details class="where"><summary>Where the sources come from</summary><ul class="repos">${repos}</ul></details>`
  const draw = docs => {
    if (!L.total) { $('#docs').innerHTML = '<p class="empty-docs">No documents yet.</p>'; return }
    if (!docs.length) { $('#docs').innerHTML = '<p class="empty-docs">Nothing matches.</p>'; return }
    $('#docs').innerHTML = `<table class="docs"><thead><tr><th>Date</th><th>Title</th><th class="ty">Type</th><th class="re">Repository</th><th class="co">How it got here</th></tr></thead><tbody>
      ${docs.map(d => `<tr class="row" data-id="${esc(d.id)}"><td class="date">${esc(docDate(d.doc_date))}</td>
        <td><a href="#/d/${esc(d.id)}">${esc(d.title)}</a><div class="sub">${esc([d.doc_type, d.repository].filter(Boolean).join(' · '))}</div></td>
        <td class="ty">${esc(d.doc_type || '')}</td><td class="re">${esc(d.repository || '')}</td><td class="co">${esc(howCame(d.collected))}</td></tr>`).join('')}</tbody></table>`
  }
  draw(L.documents)
  $('#docs').addEventListener('click', e => { const r = e.target.closest('tr.row'); if (r && !e.target.closest('a')) location.hash = `#/d/${r.dataset.id}` })
  const input = $('.docs-head input'), by = $('.docs-head select')
  let t, n = 0
  const refresh = async () => {
    const my = ++n
    const r = await api(`/api/library?q=${encodeURIComponent(input?.value || '')}&by=${encodeURIComponent(by?.value || '')}`).catch(() => null)
    if (r && my === n) draw(r.documents)
  }
  if (input) input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(refresh, 200) })
  if (by) by.addEventListener('change', refresh)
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
  document.title = `${m.title} · Sorge`
  $('#doc').innerHTML = `<h1>${esc(m.title)}</h1>
    <dl class="memo">${[['PARTICIPANTS:', m.participants], ['DATE:', docDate(m.doc_date)], ['TYPE:', m.doc_type],
      ['SOURCE:', m.repository], ['CITATION:', m.citation],
      ['NOTES:', m.notes], ['ADDED:', howCame(m.collected) + (m.request_note ? `: “${m.request_note}”` : '')]].filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${m.file ? `<a class="pdf" href="${BASE}/docs/${encodeURIComponent(m.id)}.pdf${page ? `#page=${page}` : ''}" target="_blank" rel="noopener">Open the PDF</a>` : ''}
    ${d.pages.length ? d.pages.map(p => `<section class="pg" id="p${p.page}"><h2 aria-label="Page ${p.page}">- ${p.page} -</h2><div class="tx">${p.page === page ? highlight(p.text, quote) : esc(p.text)}</div></section>`).join('')
      : '<p class="pg muted">No text for this document.</p>'}`
  if (page) {
    const target = $('#reader mark') || $(`#p${page}`)
    if (target) $('#reader').scrollTop = target.offsetTop - 24
  }
}

// ---------- start ----------
api('/api/me').then(r => { state.me = r.name }).catch(() => {}).finally(route)
