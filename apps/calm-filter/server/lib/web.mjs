// The web pages, under /calm-filter/ (https://ola.cx/calm-filter is forwarded here): the landing page for the team,
// accounts (user / editor / admin), the stories in the store with their reviews and ratings, Known Knowledge, People,
// and the extension's download. Plain server-rendered HTML; the only script reloads a story while it is being checked.
//
// Settings, in ~/.calm-filter.env on the mini:
//   CALM_SESSION_SECRET  signs the sign-in cookie
//   CALM_INVITE_CODE     the team's code, needed to sign up
//   CALM_EDITOR_EMAILS   comma-separated; these emails become editors when they sign up
//   CALM_INVITED_EMAILS  comma-separated; these emails sign up without the invite code
//   CALM_ADMIN_EMAILS    comma-separated; an account with one of these emails is an admin from sign-up
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import * as store from './store.mjs'

const BASE = '/calm-filter'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC = path.join(HERE, '..', 'public')
const FONTS = path.join(HERE, '..', '..', '..', '..', 'src', 'fonts')
const SITE = 'https://ola.cx'
const COOKIE = 'calm_session'
const MAX_FAILS = 5
const LOCK_MS = 15 * 60e3
const ROLES = ['user', 'editor', 'admin']
const LABEL = { supported: 'Supported', contradicted: 'Contradicted', unconfirmed: 'Unconfirmed', missing_context: 'Missing context', checking: 'Checking', failed: 'Could not be checked' }

const env = () => ({
  secret: process.env.CALM_SESSION_SECRET || '',
  invite: process.env.CALM_INVITE_CODE || '',
  admins: (process.env.CALM_ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  editors: (process.env.CALM_EDITOR_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  invited: (process.env.CALM_INVITED_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
})

// ---------- small helpers ----------

const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const httpUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null } catch { return null } }
const pacific = (ms, opts) => new Date(ms).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', ...opts })
const day = ms => pacific(ms, { month: 'short', day: 'numeric' })
const dayTime = ms => pacific(ms, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
function ago(ms) {
  const s = (Date.now() - ms) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return day(ms)
}
const rating = v => `<span class="r r-${h(v)}">${h(LABEL[v] || v)}</span>`
const current = row => row.human_verdict || (row.status === 'done' ? row.verdict : row.status)
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// ---------- sign-in ----------

const sign = v => crypto.createHmac('sha256', env().secret).update(v).digest('base64url')
function sessionCookie(userId) {
  const v = `${userId}.${Date.now()}`
  return `${COOKIE}=${v}.${sign(v)}; Path=${BASE}; HttpOnly; Secure; SameSite=Lax; Max-Age=${90 * 86400}`
}
const clearCookie = `${COOKIE}=; Path=${BASE}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
function whoIs(req) {
  if (!env().secret) return null
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))
  if (!m) return null
  const [id, at, mac] = m[1].split('.')
  const v = `${id}.${at}`
  const want = Buffer.from(sign(v)), got = Buffer.from(mac || '')
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null
  return store.userById(Number(id)) || null
}
function hashPw(pw) {
  const salt = crypto.randomBytes(16)
  return `${salt.toString('base64url')}:${crypto.scryptSync(pw, salt, 32).toString('base64url')}`
}
function pwOk(pw, stored) {
  const [salt, hash] = stored.split(':')
  const a = crypto.scryptSync(pw, Buffer.from(salt, 'base64url'), 32), b = Buffer.from(hash, 'base64url')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
const isEditor = u => u && (u.role === 'editor' || u.role === 'admin')
const isAdmin = u => u && u.role === 'admin'
const safeNext = n => (typeof n === 'string' && n.startsWith(BASE + '/') && !n.startsWith('//') ? n : `${BASE}/stories`)

// ---------- responses ----------

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', ...headers })
  res.end(body)
}
const redirect = (res, to, headers = {}) => send(res, 303, '', { Location: to, ...headers })

async function form(req) {
  let size = 0
  const chunks = []
  for await (const c of req) { size += c.length; if (size > 64e3) throw new Error('too large'); chunks.push(c) }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'))
}
const field = (f, k, max) => { const v = (f.get(k) || '').trim(); return v ? v.slice(0, max) : '' }

/** A form post must come from one of our own pages. */
function sameSite(req) {
  const o = req.headers.origin
  if (!o || o === 'null') return true
  try { return ['ola.cx', 'www.ola.cx', 'calm-mini.tunn3l.sh', 'localhost', '127.0.0.1'].includes(new URL(o).hostname) } catch { return false }
}

function fileOut(res, file, type, maxAge = 3600) {
  if (!fs.existsSync(file)) return send(res, 404, 'Not found')
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': `public, max-age=${maxAge}` })
  fs.createReadStream(file).pipe(res)
}

// ---------- the page frame ----------

function page({ title, user, at = '', body, landing = false }) {
  const nav = [
    ['stories', 'Stories'], ['knowledge', 'Known Knowledge'], ...(isAdmin(user) ? [['people', 'People']] : []),
  ].map(([p, t]) => `<a href="${BASE}/${p}"${at === p ? ' aria-current="page"' : ''}>${t}</a>`).join('')
  const acct = user
    ? `<span class="me">${h(user.name)}</span><form method="post" action="${BASE}/signout"><button class="linkish">Sign out</button></form>`
    : `<a href="${BASE}/signin"${at === 'signin' ? ' aria-current="page"' : ''}>Sign in</a>`
  const desc = 'A Chrome extension for X and Bluesky that mutes inflammatory posts and marks news claims that do not hold up.'
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#eceff1">
<meta name="robots" content="noindex, nofollow">
<title>${h(title ? `${title} · Calm Filter` : 'Calm Filter')}</title>
<meta name="description" content="${h(desc)}">
<meta property="og:title" content="${h(title || 'Calm Filter')}">
<meta property="og:description" content="${h(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}${BASE}/">
<meta property="og:image" content="${SITE}${BASE}/og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${BASE}/icon.png">
<link rel="stylesheet" href="${BASE}/style.css?v=1">
</head><body>
<header class="top"><a class="brand" href="${BASE}/">Calm Filter</a><nav>${nav}</nav><div class="acct">${acct}</div></header>
<main${landing ? ' class="landing"' : ''}>
${body}
</main>
</body></html>`
}

const notice = msg => msg ? `<p class="notice" role="alert">${h(msg)}</p>` : ''

// ---------- the landing page ----------

function landing(user) {
  const dl = user ? `<a href="${BASE}/download">Download the extension</a>` : `<a href="${BASE}/signin?next=${encodeURIComponent(BASE + '/download')}">Sign in to download the extension</a>`
  const rel = (() => { try { return JSON.parse(fs.readFileSync(path.join(store.DATA, 'release', 'current.json'), 'utf8')) } catch { return null } })()
  return `
<h1>Calm Filter</h1>
<p class="lead">A Chrome extension for X and Bluesky. It folds away posts written to make you angry, and it marks news claims that reliable sources contradict, have not reported, or report with missing context.</p>
<p class="actions">${user ? `<a class="btn" href="${BASE}/stories">See the stories</a>` : `<a class="btn" href="${BASE}/signup">Sign up</a><a href="${BASE}/signin">Sign in</a>`}</p>

<h2>What it does</h2>
<p>A post written to provoke (an insult, a pile-on, outrage bait) folds into one grey line: Muted, who posted it, and why. Show opens it. A post that reports bad news plainly is not muted. You can also list topics you would rather not see, and people whose own posts are never muted.</p>
<p>When a post states something as news that can be checked, a line under it says how the claim holds up: ${rating('contradicted')}, ${rating('unconfirmed')} or ${rating('missing_context')}, with a few words. Click it for the sources. A claim that holds up gets no line.</p>

<h2>How it works</h2>
<ol class="steps">
<li>A fast model reads each post as it scrolls into view: the text, the post it quotes, the descriptions of its pictures and its link card. It says whether the post is inflammatory and picks out the claim it makes, if any.</li>
<li>The claim goes to our check server. If anyone has seen the same claim before, in any wording, the stored answer comes back at once.</li>
<li>A new claim is looked up on the web, in wire services, major outlets and fact-checkers. That takes about 15 seconds; meanwhile the post says Checking this claim.</li>
<li>Every morning the server finds the ten stories trending on X in the US and writes a brief on each: what is established, what is still unknown, and the false versions going around. A claim about one of those stories is answered from its brief when the brief settles it, in a few seconds.</li>
<li>People review the stories here. Anyone with an account can add a story or a review. Editors can change a story's rating; from then on the extension shows their rating instead of the AI's.</li>
</ol>

<h2>The first test</h2>
<p>We ran 213 posts from a new account's For You feed on X through it.</p>
<table class="numbers">
<tr><td>Posts read</td><td>213</td></tr>
<tr><td>Muted</td><td>25</td></tr>
<tr><td>With a checkable claim</td><td>77</td></tr>
<tr class="sub"><td>${rating('supported')}</td><td>31</td></tr>
<tr class="sub"><td>${rating('unconfirmed')}</td><td>28</td></tr>
<tr class="sub"><td>${rating('missing_context')}</td><td>12</td></tr>
<tr class="sub"><td>${rating('contradicted')}</td><td>6</td></tr>
<tr><td>Time for a new check, median</td><td>15 s</td></tr>
<tr><td>9 in 10 new checks under</td><td>27 s</td></tr>
</table>

<h2>Install it</h2>
<ol class="steps">
<li>${dl}${rel ? ` <span class="quiet">(version ${h(rel.version)})</span>` : ''}.</li>
<li>Unzip it.</li>
<li>In Chrome, open <code>chrome://extensions</code>.</li>
<li>Turn on Developer mode, top right.</li>
<li>Click Load unpacked and pick the unzipped folder.</li>
<li>Open X or Bluesky. The extension's button in Chrome's toolbar has its settings.</li>
</ol>
<p class="quiet">The download carries the team's key, so keep it inside the team.</p>
`
}

// ---------- accounts ----------

function signinPage(user, { msg = '', email = '', next = '' } = {}) {
  return page({ title: 'Sign in', user, at: 'signin', body: `
<h1>Sign in</h1>
${notice(msg)}
<form class="form narrow" method="post" action="${BASE}/signin">
<input type="hidden" name="next" value="${h(next)}">
<label>Email<input type="email" name="email" value="${h(email)}" autocomplete="email" required></label>
<label>Password<input type="password" name="password" autocomplete="current-password" required></label>
<button class="btn">Sign in</button>
</form>
<p class="quiet">No account yet? <a href="${BASE}/signup">Sign up</a></p>` })
}

function signupPage(user, { msg = '', name = '', email = '' } = {}) {
  return page({ title: 'Sign up', user, body: `
<h1>Sign up</h1>
${notice(msg)}
<form class="form narrow" method="post" action="${BASE}/signup">
<label>Name<input name="name" value="${h(name)}" autocomplete="name" maxlength="80" required></label>
<label>Email<input type="email" name="email" value="${h(email)}" autocomplete="email" required></label>
<label>Password<span class="hint">At least 10 characters</span><input type="password" name="password" autocomplete="new-password" minlength="10" required></label>
<label>Invite code<span class="hint">Leave empty if the team added your email</span><input name="invite" autocomplete="off"></label>
<button class="btn">Sign up</button>
</form>
<p class="quiet">Have an account? <a href="${BASE}/signin">Sign in</a></p>` })
}

async function signin(req, res) {
  const f = await form(req)
  const email = field(f, 'email', 200).toLowerCase(), pw = f.get('password') || '', next = f.get('next') || ''
  const u = email && store.userByEmail(email)
  const wrong = 'That email and password do not match.'
  if (!u) { pwOk(pw, hashPw('x')); return send(res, 401, signinPage(null, { msg: wrong, email, next })) }
  if (u.locked_until && u.locked_until > Date.now()) {
    return send(res, 429, signinPage(null, { msg: `Too many wrong passwords. Try again after ${pacific(u.locked_until, { hour: 'numeric', minute: '2-digit' })}.`, email, next }))
  }
  if (!pwOk(pw, u.pw)) {
    const fails = (u.locked_until && u.locked_until <= Date.now() ? 0 : u.fails) + 1
    store.signInFailed(u.id, fails, fails >= MAX_FAILS ? Date.now() + LOCK_MS : null)
    return send(res, 401, signinPage(null, { msg: fails >= MAX_FAILS ? 'Too many wrong passwords. Try again in 15 minutes.' : wrong, email, next }))
  }
  store.signInOk(u.id)
  return redirect(res, safeNext(next), { 'Set-Cookie': sessionCookie(u.id) })
}

async function signup(req, res) {
  const f = await form(req)
  const name = field(f, 'name', 80), email = field(f, 'email', 200).toLowerCase(), pw = f.get('password') || '', invite = field(f, 'invite', 200)
  const again = msg => send(res, 400, signupPage(null, { msg, name, email }))
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return again('Fill in your name and email.')
  if (pw.length < 10) return again('The password needs at least 10 characters.')
  const code = env().invite
  const a = Buffer.from(invite), b = Buffer.from(code)
  const added = env().invited.includes(email) || env().admins.includes(email)
  if (!added && (!code || a.length !== b.length || !crypto.timingSafeEqual(a, b))) return again(invite ? 'That invite code is not right.' : 'That email has not been added yet. Use the invite code, or ask the team.')
  if (store.userByEmail(email)) return again('There is already an account with that email. Sign in instead.')
  const id = store.addUser({ name, email, pw: hashPw(pw), role: env().admins.includes(email) ? 'admin' : env().editors.includes(email) ? 'editor' : 'user' })
  return redirect(res, `${BASE}/stories`, { 'Set-Cookie': sessionCookie(id) })
}

// ---------- stories ----------

function storiesPage(user, url) {
  const q = (url.searchParams.get('q') || '').slice(0, 200), r = url.searchParams.get('rating') || ''
  const offset = Math.max(0, Number(url.searchParams.get('from')) || 0)
  const rows = store.listStories({ q, rating: r, offset })
  const more = rows.length > 50
  const opts = [['', 'All ratings'], ...store.VERDICTS.map(v => [v, LABEL[v]]), ['checking', 'Checking']]
    .map(([v, t]) => `<option value="${v}"${v === r ? ' selected' : ''}>${t}</option>`).join('')
  const items = rows.slice(0, 50).map(s => {
    const who = s.human_verdict ? h(s.human_name || 'An editor') : s.status === 'checking' ? '' : 'AI'
    const meta = [rating(current(s)), who, s.reviews ? plural(s.reviews, 'review', 'reviews') : '', ago(s.created_at)].filter(Boolean).join(' · ')
    return `<li><a href="${BASE}/stories/${s.id}">${h(s.claim)}</a><p class="meta">${meta}</p></li>`
  }).join('')
  const qs = n => `${BASE}/stories?${new URLSearchParams({ ...(q && { q }), ...(r && { rating: r }), from: String(n) })}`
  return page({ title: 'Stories', user, at: 'stories', body: `
<div class="head"><h1>Stories</h1><a class="btn" href="${BASE}/stories/new">Add a story</a></div>
<form class="filter" method="get" action="${BASE}/stories">
<input type="search" name="q" value="${h(q)}" placeholder="Search the claims" aria-label="Search the claims">
<select name="rating" aria-label="Rating" onchange="this.form.submit()">${opts}</select>
<button class="btn quiet-btn">Search</button>
</form>
${items ? `<ol class="stories">${items}</ol>` : `<p class="empty">${q || r ? 'No story matches.' : 'No stories yet.'}</p>`}
${offset || more ? `<p class="pager">${offset ? `<a href="${qs(Math.max(0, offset - 50))}">Newer</a>` : ''}${more ? `<a href="${qs(offset + 50)}">Older</a>` : ''}</p>` : ''}` })
}

function newStoryPage(user, { msg = '', claim = '', link = '' } = {}) {
  return page({ title: 'Add a story', user, at: 'stories', body: `
<h1>Add a story</h1>
${notice(msg)}
<form class="form" method="post" action="${BASE}/stories">
<label>The claim<span class="hint">One sentence, as a fact that can be checked</span><textarea name="claim" rows="3" maxlength="500" required>${h(claim)}</textarea></label>
<label>Link to the post<span class="hint">Optional</span><input type="url" name="link" value="${h(link)}" placeholder="https://x.com/…"></label>
<button class="btn">Add story</button>
</form>` })
}

async function addStory(req, res, user, newClaim) {
  const f = await form(req)
  const claim = field(f, 'claim', 500).replace(/\s+/g, ' '), rawLink = field(f, 'link', 500)
  const link = rawLink ? httpUrl(rawLink) : null
  if (claim.length < 12) return send(res, 400, newStoryPage(user, { msg: 'Write the claim as a sentence.', claim, link: rawLink }))
  if (rawLink && !link) return send(res, 400, newStoryPage(user, { msg: 'That link is not a web address.', claim, link: rawLink }))
  const same = store.exact(claim)
  if (same) return redirect(res, `${BASE}/stories/${same.id}`)
  const out = await newClaim(claim, { url: link || undefined }, { addedBy: user.id })
  return redirect(res, `${BASE}/stories/${out.id}`)
}

function storyPage(user, id, msg = '') {
  const s = store.story(id)
  if (!s) return null
  const post = (() => { try { return JSON.parse(s.post || '{}') } catch { return {} } })()
  const reviews = store.reviews(id)
  const history = store.ratingChanges(id)
  const checking = s.status === 'checking' && !s.human_verdict
  const postUrl = httpUrl(post.url)
  const from = [
    postUrl ? `<a href="${h(postUrl)}" rel="noopener noreferrer" target="_blank">${post.author ? `The post by ${h(post.author)}` : 'The post'}</a>` : '',
    s.added_name ? `added by ${h(s.added_name)}` : '', `first seen ${ago(s.created_at)}`,
  ].filter(Boolean).join(' · ')

  let top
  if (checking) top = `<p class="rating-line"><span class="spin" aria-hidden="true"></span>Checking this claim</p>`
  else if (s.human_verdict) top = `<p class="rating-line">${rating(s.human_verdict)}</p><p class="summary">${h(s.human_summary)}</p><p class="meta">Set by ${h(s.human_name)}, editor, ${ago(s.human_at)}. The AI said ${h(LABEL[s.verdict] || 'nothing')}.</p>`
  else if (s.status === 'failed') top = `<p class="rating-line">${rating('failed')}</p><p class="meta">The web check did not finish. A review or an editor's rating can still settle it.</p>`
  else top = `<p class="rating-line">${rating(s.verdict)}</p><p class="meta">Set by the AI, ${ago(s.checked_at)}${s.brief_id ? ', from a brief on a trending story' : ''}.</p>`

  const change = isEditor(user) ? `
<details class="edit"${msg ? ' open' : ''}><summary>Change the rating</summary>
${notice(msg)}
<form class="form" method="post" action="${BASE}/stories/${id}/rating">
<fieldset class="choices"><legend>Rating</legend>${store.VERDICTS.map(v => `<label class="choice"><input type="radio" name="verdict" value="${v}" required${current(s) === v ? ' checked' : ''}>${rating(v)}</label>`).join('')}</fieldset>
<label>Reason<span class="hint">One line; the extension shows it under the rating</span><input name="reason" maxlength="240" required></label>
<button class="btn">Save rating</button>
</form></details>` : ''

  const hist = history.length ? `<h2>Rating history</h2><ol class="history">${history.map(c => `<li>${c.from_verdict ? `${rating(c.from_verdict)} to ` : ''}${rating(c.to_verdict)} by ${h(c.user_name)}, ${dayTime(c.at)}<p>${h(c.reason)}</p></li>`).join('')}</ol>` : ''

  const items = reviews.map(r => {
    const who = r.by_kind === 'ai' ? 'AI' : r.by_kind === 'reader' ? 'A reader' : h(r.user_name || 'Someone')
    const srcs = r.by_kind === 'ai' && r.sources ? JSON.parse(r.sources) : []
    const link = httpUrl(r.link)
    return `<li><p class="who"><b>${who}</b>${r.verdict ? ` · ${rating(r.verdict)}` : ''} · ${ago(r.at)}</p>${r.note ? `<p>${h(r.note)}</p>` : ''}${link ? `<p><a href="${h(link)}" rel="noopener noreferrer" target="_blank">${h(new URL(link).hostname.replace(/^www\./, ''))}</a></p>` : ''}${srcs.length ? `<ul class="sources">${srcs.map(x => { const u = httpUrl(x.url); return `<li><a href="${h(u || '#')}" rel="noopener noreferrer" target="_blank"><b>${h(x.outlet)}</b> ${h(x.title)}</a>${x.published ? ` <span class="quiet">${h(x.published)}</span>` : ''}</li>` }).join('')}</ul>` : ''}</li>`
  }).join('')

  const add = `
<h2>Add a review</h2>
<form class="form" method="post" action="${BASE}/stories/${id}/reviews">
<fieldset class="choices"><legend>Your rating</legend>${store.VERDICTS.map(v => `<label class="choice"><input type="radio" name="verdict" value="${v}" required>${rating(v)}</label>`).join('')}</fieldset>
<label>Note<textarea name="note" rows="3" maxlength="2000" required></textarea></label>
<label>Source<span class="hint">Optional link</span><input type="url" name="link" placeholder="https://"></label>
<button class="btn">Add review</button>
</form>`

  return page({ title: s.claim.slice(0, 60), user, at: 'stories', body: `
<p class="back"><a href="${BASE}/stories">Stories</a></p>
<h1 class="claim">${h(s.claim)}</h1>
<p class="meta from">${from}</p>
<section class="rating-block">${top}</section>
${change}
${hist}
<h2 id="reviews">Reviews</h2>
${items ? `<ol class="reviews">${items}</ol>` : '<p class="empty">No reviews yet.</p>'}
${add}
${checking ? `<script>setTimeout(function () { location.reload() }, 4000)</script>` : ''}` })
}

async function addReview(req, res, user, id) {
  const f = await form(req)
  const verdict = f.get('verdict'), note = field(f, 'note', 2000), rawLink = field(f, 'link', 500)
  if (!store.VERDICTS.includes(verdict) || !note) return redirect(res, `${BASE}/stories/${id}`)
  store.addReview(id, user.id, { verdict, note, link: rawLink ? httpUrl(rawLink) : null })
  return redirect(res, `${BASE}/stories/${id}#reviews`)
}

async function changeRating(req, res, user, id) {
  const f = await form(req)
  const verdict = f.get('verdict'), reason = field(f, 'reason', 240).replace(/\s+/g, ' ')
  if (!store.VERDICTS.includes(verdict) || !reason) return send(res, 400, storyPage(user, id, 'Pick a rating and give a reason.'))
  store.setRating(id, user.id, verdict, reason)
  return redirect(res, `${BASE}/stories/${id}`)
}

// ---------- Known Knowledge ----------

function knowledgePage(user) {
  const all = store.briefs()
  const last = store.lastTrendRun()
  const items = all.map(b => `<li><a href="${BASE}/knowledge/${b.id}">${h(b.topic)}</a>${b.story ? `<p>${h(b.story)}</p>` : ''}<p class="meta">Trending ${day(Date.parse(b.trended_on + 'T12:00:00Z'))} · written ${dayTime(b.updated_at)}${b.edited_at ? ` · corrected by ${h(b.edited_name)}` : ''} · ${plural(b.established.length, 'fact', 'facts')}</p></li>`).join('')
  return page({ title: 'Known Knowledge', user, at: 'knowledge', body: `
<h1>Known Knowledge</h1>
<p class="lead small">Briefs on the stories trending on X in the US, written every morning and kept for two weeks. A claim about one of them is answered from its brief when the brief settles it.</p>
${last?.error && !JSON.parse(last.topics || '[]').length ? `<p class="notice">This morning's briefs could not be written: ${h(last.error.slice(0, 200))}</p>` : ''}
${items ? `<ol class="stories">${items}</ol>` : '<p class="empty">No briefs yet.</p>'}` })
}

const linesOf = s => String(s || '').split('\n').map(l => l.trim()).filter(Boolean)
const cells = l => l.split('|').map(c => c.trim())

function briefPage(user, id, msg = '') {
  const b = store.brief(id)
  if (!b) return null
  const link = (u, t) => { const x = httpUrl(u); return x ? `<a href="${h(x)}" rel="noopener noreferrer" target="_blank">${h(t || new URL(x).hostname)}</a>` : h(t) }
  const edit = isEditor(user) ? `
<details class="edit"${msg ? ' open' : ''}><summary>Correct this brief</summary>
${notice(msg)}
<form class="form" method="post" action="${BASE}/knowledge/${id}">
<label>Story<input name="topic" value="${h(b.topic)}" maxlength="120" required></label>
<label>What happened<textarea name="story" rows="2" maxlength="400">${h(b.story)}</textarea></label>
<label>Also called<span class="hint">One per line</span><textarea name="names" rows="4">${h(b.names.join('\n'))}</textarea></label>
<label>Established<span class="hint">One per line: date | fact | outlet | link</span><textarea name="established" rows="8">${h(b.established.map(f => [f.date || '', f.fact, f.outlet, f.url].join(' | ')).join('\n'))}</textarea></label>
<label>Still unknown<span class="hint">One per line</span><textarea name="unknown" rows="4">${h(b.unknown.join('\n'))}</textarea></label>
<label>Going around<span class="hint">One per line: what is claimed | what reliable sources say | outlet | link</span><textarea name="misleading" rows="5">${h(b.misleading.map(m => [m.version, m.sources_say, m.outlet, m.url].join(' | ')).join('\n'))}</textarea></label>
<button class="btn">Save brief</button>
</form></details>` : ''
  return page({ title: b.topic, user, at: 'knowledge', body: `
<p class="back"><a href="${BASE}/knowledge">Known Knowledge</a></p>
<h1>${h(b.topic)}</h1>
${b.story ? `<p class="lead small">${h(b.story)}</p>` : ''}
<p class="meta">Trending ${day(Date.parse(b.trended_on + 'T12:00:00Z'))} · written ${dayTime(b.updated_at)}${b.edited_at ? ` · corrected by ${h(b.edited_name)}, ${dayTime(b.edited_at)}` : ''}</p>
${edit}
<h2>Also called</h2>
<p>${b.names.map(h).join(' · ')}</p>
<h2>Established</h2>
<ol class="facts">${b.established.map(f => `<li><span class="quiet">${h(f.date || '')}</span><p>${h(f.fact)} ${link(f.url, f.outlet)}</p></li>`).join('')}</ol>
<h2>Still unknown</h2>
${b.unknown.length ? `<ul class="plain">${b.unknown.map(u => `<li>${h(u)}</li>`).join('')}</ul>` : '<p class="empty">Nothing listed.</p>'}
<h2>Going around</h2>
${b.misleading.length ? `<ul class="plain">${b.misleading.map(m => `<li><p><b>${h(m.version)}</b></p><p>${h(m.sources_say)} ${link(m.url, m.outlet)}</p></li>`).join('')}</ul>` : '<p class="empty">No false or misleading versions found.</p>'}` })
}

async function editBrief(req, res, user, id) {
  const f = await form(req)
  const b = {
    topic: field(f, 'topic', 120), story: field(f, 'story', 400),
    names: linesOf(f.get('names')).slice(0, 30),
    established: linesOf(f.get('established')).map(cells).map(([date, fact, outlet, url]) => ({ date: date || null, fact: fact || '', outlet: outlet || '', url: httpUrl(url) || '' })).filter(x => x.fact),
    unknown: linesOf(f.get('unknown')),
    misleading: linesOf(f.get('misleading')).map(cells).map(([version, sources_say, outlet, url]) => ({ version: version || '', sources_say: sources_say || '', outlet: outlet || '', url: httpUrl(url) || '' })).filter(x => x.version),
  }
  if (!b.topic || !b.established.length) return send(res, 400, briefPage(user, id, 'A brief needs a name and at least one established fact.'))
  store.editBrief(id, user.id, b)
  return redirect(res, `${BASE}/knowledge/${id}`)
}

// ---------- People ----------

function peoplePage(user) {
  const rows = store.users().map(u => `<tr>
<td><b>${h(u.name)}</b><span class="quiet">${h(u.email)}</span></td>
<td>${u.id === user.id ? h(u.role) : `<form class="role" method="post" action="${BASE}/people/${u.id}"><select name="role" aria-label="Role of ${h(u.name)}">${ROLES.map(r => `<option${r === u.role ? ' selected' : ''}>${r}</option>`).join('')}</select><button class="btn quiet-btn">Save</button></form>`}</td>
<td class="num">${u.reviews}</td>
<td class="quiet">${day(u.created_at)}</td></tr>`).join('')
  return page({ title: 'People', user, at: 'people', body: `
<h1>People</h1>
<p class="lead small">Users add stories and reviews. Editors can also change a story's rating and correct a brief. Admins can also change roles here.</p>
<div class="scroll"><table class="people"><thead><tr><th>Name</th><th>Role</th><th class="num">Reviews</th><th>Joined</th></tr></thead><tbody>${rows}</tbody></table></div>` })
}

// ---------- the router ----------

export function makeWeb({ newClaim }) {
  return async function web(req, res, url) {
    const p = url.pathname
    if (p === BASE) return redirect(res, `${BASE}/`)
    const at = p.slice(BASE.length)

    // files
    if (at === '/style.css') return fileOut(res, path.join(PUBLIC, 'style.css'), 'text/css; charset=utf-8', 300)
    if (at === '/og.png') return fileOut(res, path.join(PUBLIC, 'og.png'), 'image/png', 86400)
    if (at === '/icon.png') return fileOut(res, path.join(HERE, '..', '..', 'extension', 'icon', 'image64.png'), 'image/png', 86400)
    if (at === '/fonts/inter.woff2') return fileOut(res, path.join(FONTS, 'inter', 'Inter.woff2'), 'font/woff2', 30 * 86400)
    if (at === '/fonts/inter-tight.woff2') return fileOut(res, path.join(FONTS, 'inter-tight', 'InterTight.woff2'), 'font/woff2', 30 * 86400)

    if (!env().secret) return send(res, 503, 'Not set up: CALM_SESSION_SECRET is missing.')
    if (req.method === 'POST' && !sameSite(req)) return send(res, 403, 'Forbidden')
    const user = whoIs(req)
    const signedIn = () => redirect(res, `${BASE}/signin?next=${encodeURIComponent(p + url.search)}`)

    if (at === '/' && req.method === 'GET') return send(res, 200, page({ user, landing: true, body: landing(user) }))
    if (at === '/signin') return req.method === 'POST' ? signin(req, res) : send(res, 200, signinPage(user, { next: url.searchParams.get('next') || '' }))
    if (at === '/signup') return req.method === 'POST' ? signup(req, res) : send(res, 200, signupPage(user))
    if (at === '/signout' && req.method === 'POST') return redirect(res, `${BASE}/`, { 'Set-Cookie': clearCookie })

    if (!user) return signedIn()

    if (at === '/download') {
      let cur
      try { cur = JSON.parse(fs.readFileSync(path.join(store.DATA, 'release', 'current.json'), 'utf8')) } catch { return send(res, 404, page({ user, title: 'Download', body: '<h1>Download</h1><p class="empty">There is no release yet.</p>' })) }
      const file = path.join(store.DATA, 'release', cur.file)
      if (!fs.existsSync(file)) return send(res, 404, 'Not found')
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${cur.file}"`, 'Cache-Control': 'private, no-store', 'Content-Length': fs.statSync(file).size })
      return fs.createReadStream(file).pipe(res)
    }

    if (at === '/stories' && req.method === 'GET') return send(res, 200, storiesPage(user, url))
    if (at === '/stories' && req.method === 'POST') return addStory(req, res, user, newClaim)
    if (at === '/stories/new') return send(res, 200, newStoryPage(user))
    let m = at.match(/^\/stories\/([0-9a-f-]{36})(\/reviews|\/rating)?$/)
    if (m) {
      if (!store.getRow(m[1])) return send(res, 404, page({ user, title: 'Not found', body: '<h1>No such story</h1>' }))
      if (!m[2] && req.method === 'GET') return send(res, 200, storyPage(user, m[1]))
      if (m[2] === '/reviews' && req.method === 'POST') return addReview(req, res, user, m[1])
      if (m[2] === '/rating' && req.method === 'POST') return isEditor(user) ? changeRating(req, res, user, m[1]) : send(res, 403, 'Editors only')
    }

    if (at === '/knowledge') return send(res, 200, knowledgePage(user))
    m = at.match(/^\/knowledge\/([0-9a-f-]{36})$/)
    if (m) {
      if (!store.brief(m[1])) return send(res, 404, page({ user, title: 'Not found', body: '<h1>No such brief</h1>' }))
      if (req.method === 'GET') return send(res, 200, briefPage(user, m[1]))
      if (req.method === 'POST') return isEditor(user) ? editBrief(req, res, user, m[1]) : send(res, 403, 'Editors only')
    }

    if (at === '/people' && req.method === 'GET') return isAdmin(user) ? send(res, 200, peoplePage(user)) : send(res, 403, 'Admins only')
    m = at.match(/^\/people\/(\d+)$/)
    if (m && req.method === 'POST') {
      if (!isAdmin(user)) return send(res, 403, 'Admins only')
      const f = await form(req)
      const role = f.get('role'), id = Number(m[1])
      if (ROLES.includes(role) && id !== user.id && store.userById(id)) store.setRole(id, role)
      return redirect(res, `${BASE}/people`)
    }

    return send(res, 404, page({ user, title: 'Not found', body: '<h1>Not found</h1>' }))
  }
}
