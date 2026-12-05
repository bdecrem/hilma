/* CASBS Quest: the announcement board by the dining room (2026-12-04). Rides on the game through
   window.quest; notes.js loads it.
   Bart: "Add an announcement board ... Put it in front of the cafeteria, because that's where our real
   announcement board lives ... let anybody be able to post to it and write on it." And the checkbox,
   corrected the same day: "it's to be emailed periodic updates on new features".
   - On the map it stands in the court outside the dining room's door: two posts, a little roof, cork, a
     few papers. When a notice is newer than the last time you looked, one paper is the yellow accent.
   - Clicking it walks you up to it, close up (index.html, "the announcement board": the scene, the layout,
     the painter). This file holds the notices, reads one large, pins one, pages, and the news checkbox.
   Server: src/lib/semibart/board.ts behind /api/semibart/board; the checkbox is `news` on /api/semibart/notify. */
(() => {
'use strict';
const q = window.quest;
if (!q || !q.hooks || !q.gfx || !window.questNotes) return;
const G = q.gfx, g = G.g, S = q.S, rect = (x, y, w, h, c) => G.rect(g, x, y, w, h, c);
const N = window.questNotes;
const API = '/api/semibart/board', MAX = 280;
const stage = document.getElementById('stage');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SEEN = () => 'semibart:board-seen:' + (q.me ? q.me.character : '');

// where it stands: in the court, right of the dining room's door (door x 201, walk y 309)
const AT = { x: 214, y: 311 }, SPOT = { name: 'Announcement board', r: [211, 309, 21, 17], walk: { x: 210, y: 309 } };

const st = { notices: [], more: false, page: 0, cursors: [], newest: null, at: 0, loading: false };
async function load(before) {
  if (!q.me || st.loading) return;
  st.loading = true;
  try {
    const r = await fetch(API + (before ? '?before=' + encodeURIComponent(before) : ''), { credentials: 'same-origin' });
    if (r.ok) { const d = await r.json(); st.notices = d.notices || []; st.more = !!d.more; st.newest = d.newest; st.at = Date.now(); }
  } catch (e) {}
  st.loading = false;
}
const seenAt = () => { try { return localStorage.getItem(SEEN()) || ''; } catch (e) { return ''; } };
function seen() { if (st.newest) try { localStorage.setItem(SEEN(), st.newest); } catch (e) {} }
const fresh = () => !!st.newest && st.newest > seenAt();
window.addEventListener('semibart:user', () => { st.page = 0; st.cursors = []; load(); });
window.addEventListener('semibart:event', e => { const ev = e.detail; if (ev && ev.room === 'board' && st.page === 0) load(); });

/* ---------- on the map ---------- */
q.hooks.mapOver.push(() => {
  if (S.scene !== 'map') return;
  if (q.me && st.page === 0 && Date.now() - st.at > 60000) load();
  const { x, y } = AT;
  rect(x - 1, y + 13, 18, 2, 'rgba(60,40,20,0.3)');                                   // its shadow
  rect(x + 1, y + 7, 2, 7, '#3d2112'); rect(x + 13, y + 7, 2, 7, '#3d2112');           // the posts
  rect(x, y + 2, 16, 7, '#3d2112'); rect(x + 1, y + 3, 14, 5, '#c8955a');              // frame, cork
  rect(x - 1, y, 18, 2, '#2e170c'); rect(x, y, 16, 1, '#8e3b26'); rect(x + 3, y - 1, 10, 1, '#2e170c');  // the roof
  const hot = fresh();
  rect(x + 2, y + 4, 3, 3, hot ? '#ffff55' : '#fbf6e8'); rect(x + 6, y + 3, 3, 4, '#9fd8ff'); rect(x + 10, y + 4, 4, 3, '#ff9ccf');
  rect(x + 7, y + 4, 1, 1, '#2f5f86'); rect(x + 11, y + 5, 2, 1, '#8a3560');
});
q.hooks.mapSpots.push(() => [Object.assign({}, SPOT, { def: 'read',
  on: { look: 'The board outside the dining room. Lunch, lost keys, talks. Whatever people pin.', read: go } })]);
async function go() {
  if (!q.me) { await q.say('you', 'A board for the fellows. I should sign in before I pin anything.'); return; }
  st.page = 0; st.cursors = [];
  await load();
  await q.toBoard({ walk: SPOT.walk, name: SPOT.name });
}

/* ---------- close up: read, pin, page, the checkbox ---------- */
function view() { return { notices: st.notices, more: st.more, page: st.page, news: !!(q.me && q.me.notify && q.me.notify.news) }; }
async function older() {
  const last = st.notices[st.notices.length - 1]; if (!last) return;
  st.cursors.push(last.created_at); st.page++; q.SFX.pick && q.SFX.pick();
  await load(last.created_at);
}
async function newest() { st.page = 0; st.cursors = []; q.SFX.pick && q.SFX.pick(); await load(); }

const ago = iso => { const m = Math.max(0, (Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return Math.floor(m) + ' min ago'; if (m < 1440) return Math.floor(m / 60) + ' h ago';
  const d = Math.floor(m / 1440); return d === 1 ? 'yesterday' : d + ' days ago'; };
async function read(n) {
  const done = N.openVeil(`<div class="nb-board nb-cork" role="dialog" aria-modal="true" aria-label="The board by the cafeteria">
    <div class="nb-top"><span>The board by the cafeteria</span><button type="button" data-close>Close</button></div>
    <div class="nb-notes"><div class="nb-note ${n.from && n.from.ghost ? 'nb-ghost' : 'nb-' + esc(N.PAPER[n.color] && n.color !== 'ghost' ? n.color : 'yellow')} bd-big" data-id="${esc(n.id)}">${n.from && n.from.ghost ? '<i class="nb-sheet"></i>' : ''}
      <p>${esc(n.body)}</p>
      <div class="nb-by"><span>${esc(n.from.name)}, ${esc(ago(n.created_at))}</span>${n.canRemove ? '<button type="button" class="nb-off">take it down</button>' : ''}</div>
    </div></div>
    <div class="nb-bottom"><span class="nb-hint">Pinned outside the dining room. Everyone walks past it.</span></div>
  </div>`);
  const el = N.veil();
  el.querySelector('[data-close]').addEventListener('click', () => N.closeVeil());
  const off = el.querySelector('.nb-off');
  if (off) off.addEventListener('click', async () => {
    off.disabled = true;
    try {
      const r = await fetch(API + '?id=' + encodeURIComponent(n.id), { method: 'DELETE', credentials: 'same-origin' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'That did not come off.');
      q.SFX.pick && q.SFX.pick(); N.closeVeil('off');
    } catch (x) { off.disabled = false; off.textContent = x.message; }
  });
  if ((await done) === 'off') { await load(st.cursors[st.cursors.length - 1]); await q.say('you', 'Unpinned. The cork remembers.'); }
}

async function write() {
  if (!q.me) return;
  const done = N.openVeil(`<form class="nb-pad bd-pad" role="dialog" aria-modal="true" aria-label="Pin a notice">
    <h2>A notice for everyone</h2>
    <textarea maxlength="400" aria-label="Your notice" placeholder="Lunch, a talk, lost keys. Everyone walks past it."></textarea>
    <p class="nb-err" role="alert"></p>
    <div class="nb-row"><button class="nb-btn" type="submit">Pin it up</button><button class="nb-quiet" type="button" data-close>Never mind</button><span class="nb-count">${MAX}</span></div>
  </form>`);
  const el = N.veil(), ta = el.querySelector('textarea'), count = el.querySelector('.nb-count'), err = el.querySelector('.nb-err'), btn = el.querySelector('[type=submit]');
  const paint = () => { const left = MAX - ta.value.trim().length; count.textContent = left; count.classList.toggle('over', left < 0); };
  ta.addEventListener('input', paint);
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); btn.click(); } });
  el.querySelector('[data-close]').addEventListener('click', () => N.closeVeil());
  el.querySelector('form').addEventListener('submit', async e => {
    e.preventDefault();
    const body = ta.value.trim().replace(/\s+/g, ' ');
    if (!body) { err.textContent = 'It is blank. The board has enough of those.'; return; }
    if (body.length > MAX) { err.textContent = `Too long for the board: ${MAX} characters.`; return; }
    btn.disabled = true; err.textContent = '';
    try {
      const r = await fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.notice) throw new Error(d.error || 'That did not stick. Try again.');
      N.closeVeil(d.notice);
    } catch (x) { btn.disabled = false; err.textContent = x.message; }
  });
  paint(); setTimeout(() => ta.focus(), 30);
  const notice = await done;
  if (!notice) return;
  st.page = 0; st.cursors = []; await load(); seen();
  q.SFX.pick && q.SFX.pick();
  await q.say('you', 'Pinned. Everyone walks past it. Some will read it.');
}

// The card: ticking with no address asks for one on the game's typing line; the address is the one
// Notifications holds (one per account). Unticking turns it off.
async function saveNews(news, email) {
  const n = (q.me && q.me.notify) || { email: null, on: false, news: false };
  const r = await fetch('/api/semibart/notify', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: email || n.email || '', on: !!n.on, news }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.notify) throw new Error(d.error || 'That did not save.');
  q.me = Object.assign({}, q.me, { notify: d.notify });
  window.dispatchEvent(new CustomEvent('semibart:user', { detail: q.me }));
  return d.notify;
}
let line = null;
function askEmail() {
  return new Promise(res => {
    line = document.createElement('div'); line.className = 'cl-panel bd-panel'; line.setAttribute('role', 'dialog'); line.setAttribute('aria-label', 'Your email address');
    line.innerHTML = '<form><span class="cl-gt" aria-hidden="true">@</span><input type="email" maxlength="200" autocomplete="email" spellcheck="false" autocapitalize="off" aria-label="Your email address, for news of new things" placeholder="your email address. Nobody else sees it."><button class="cl-x" type="button" aria-label="Never mind">esc</button></form>';
    stage.appendChild(line);
    ['pointerdown', 'pointerup', 'click', 'contextmenu', 'keyup', 'wheel', 'mousemove'].forEach(ev => line.addEventListener(ev, e => e.stopPropagation()));
    const inp = line.querySelector('input'), close = v => { if (!line) return; line.remove(); line = null; const cv = document.getElementById('cv'); cv && cv.focus && cv.focus(); res(v); };
    line.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const v = inp.value.trim(); if (v) close(v); });
    line.querySelector('.cl-x').addEventListener('click', () => close(null));
    line.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') close(null); });
    setTimeout(() => inp.focus(), 30);
  });
}
q.hooks.keyBlock.push(e => !!line);
setInterval(() => { if (line && (S.scene !== 'room' || S.room !== q.BOARD_ROOM)) { line.remove(); line = null; } }, 400);
async function toggleNews() {
  if (!q.me) return;
  const n = q.me.notify || {};
  if (n.news) { await saveNews(false); q.SFX.pick && q.SFX.pick(); await q.say('you', 'Unticked. I will hear about new things the old way. Late.'); return; }
  let email = n.email;
  if (!email) { await q.say('you', 'It wants an address.'); email = await askEmail(); if (!email) return; }
  try { await saveNews(true, n.email ? null : email); q.SFX.pick && q.SFX.pick(); await q.say('you', 'Ticked. When something new is built, I hear first.'); }
  catch (x) { await q.say('you', x.message); }
}

const css = document.createElement('style');
css.textContent = `
.nb-note.bd-big { width: 56cqw; min-height: 0; font-size: 3.2cqw; line-height: 1.12; padding: 2.6cqw 2.4cqw 1.4cqw; }
.nb-note.bd-big .nb-by { font-size: 2.3cqw; margin-top: 2cqw; }
.nb-note.bd-big .nb-off { font-size: 2.2cqw; }
.bd-pad textarea { height: 19cqw; }
.bd-panel { border-top-color: var(--hot); }
.bd-panel .cl-gt { color: var(--hot); }
.bd-panel input { caret-color: var(--hot); }
`;
document.head.appendChild(css);

window.questBoard = { view, go, seen, older, newest, read, write, toggleNews, st };
})();
