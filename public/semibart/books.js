/* CASBS Quest, books (2026-11-13; written by the ghosts since 2026-12-03). The one thing to collect.
   Everyone at CASBS is supposed to be writing a book. Yours is written by your ghosts: pick five
   from the card on your door (ghosts.js), really talk with each, and the five write it together
   (src/lib/semibart/ghost-book.ts): one the preface, three a chapter each with notes in each
   other's margins, each in their own ink, one every drawing. Progress shows quietly on your shelf:
   beside your book's spine, a thin grey spine for each ghost you have really talked with. Finished,
   the book stands face-out on your desk, anyone who walks in can read it, and you can ask Claude on
   the door frame to change it. Admins can read every book, from every desk.
   The books written ahead of time and finished from loose leaves (2026-11-13 to 12-03; no leaf falls
   any more) stay on their owners' desks until their ghosts write a new one.
   The catch is that you start to talk like an author: footnotes, then hedges, then citing yourself,
   then mentioning the book.
   Server: GET /api/semibart/pages (whose book is done, how many ghosts each has really talked with),
   GET /api/semibart/books/:who (social-handlers.ts). Rides on the game through quest.hooks (sayYou,
   roomBack, roomMid, roomSpots, keyBlock). Loaded by notes.js. */
(() => {
'use strict';
const q = window.quest;
if (!q || !q.hooks || !q.gfx || !Array.isArray(q.hooks.roomBack) || window.questBooks) return;
const G = q.gfx, g = G.g, R = (x, y, w, h, c) => G.rect(g, x, y, w, h, c);
const API = '/api/semibart/pages';
const done = new Set();    // whose book is finished: ten leaves, or written by their ghosts
const talks = {};          // character -> how many of their own five they have really talked with
const me = () => (q.me ? q.me.character : null);
const mine = () => (me() ? talks[me()] || 0 : 0);
const nameOf = c => c === 'bart' ? 'Bart' : c === 'check' ? 'Check' : q.PEOPLE[c] ? q.PEOPLE[c].name : q.FELLOWS[c] ? q.FELLOWS[c].name : c;
// FNV-1a with a final stir, so that lines that differ a little land far apart
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return h >>> 0; };

async function load() {
  try {
    const r = await fetch(API, { cache: 'no-store' }); if (!r.ok) return; const d = await r.json(); if (!d) return;
    done.clear(); (d.done || []).forEach(c => done.add(c));
    Object.keys(talks).forEach(k => { if (k !== me()) delete talks[k]; });
    Object.keys(d.talked || {}).forEach(k => { talks[k] = Math.max(k === me() ? talks[k] || 0 : 0, d.talked[k]); });
  } catch (e) {}
}
load(); setInterval(() => { if (!document.hidden) load(); }, 60000);
window.addEventListener('semibart:user', load);
window.addEventListener('semibart:event', e => { if (e.detail && e.detail.kind === 'system') load(); });

/* ---------- in a study: the book on the shelf, then on the desk ----------
   Until it is finished, a fellow's book is the first spine on the top shelf of their study's
   bookshelf (in a shared study, one spine each, left to right), drawn like the books around it,
   and beside it a thin grey spine for each of their five ghosts they have really talked with.
   Nothing marks them and nothing happens when they are clicked; only an admin gets the book's name
   and can read it. Finished, it leaves the shelf, a gap where it stood, and stands face-out on its
   owner's desk, where anyone can read it. The grey spines stay. */
const ELSEWHERE = { read: [229, 95], stand: [236, 80] };   // no desk: the side table, the standing desk
const isAdmin = () => !!(q.me && q.me.role === 'admin');
const hiddenIn = room => (window.questRooms && typeof window.questRooms.hidden === 'function' ? window.questRooms.hidden(room) || [] : []);
const SPINE = ['#7d2e2e', '#34446e', '#2f6b45', '#5c3a6e', '#8a5a1e'];
const GREY = ['#8b8d94', '#a6a8ae'];
// each occupant's group on the top shelf: their book (4 wide), then five thin grey spines
const greyW = n => (n >= 3 ? 1 : 2), stride = n => 4 + 1 + 5 * greyW(n) + 1;
function spineAt(room, i) {
  const fx = typeof q.fixtures === 'function' ? q.fixtures(room) : { bookshelf: [266, 10, 48, 97] };
  if (hiddenIn(room).includes('bookshelf')) return null;
  return [fx.bookshelf[0] + 4 + i * stride(q.occupants(room).length), 15, 4, 14];   // top shelf: books stand on y 29, the shelf board
}
function standAt(room, slug) {   // where a finished book stands, face-out: [x, y of its foot]
  const d = (typeof q.desks === 'function' ? q.desks(room) || [] : []).find(e => e.slug === slug);
  if (d) return d.hidden ? null : [room === 'bart' ? 165 : d.x + d.w - (d.w < 50 ? 13 : 18), d.top];   // a squeezed desk: at its very end
  const p = q.PEOPLE[room];
  return p && slug === room && ELSEWHERE[p.scene] ? ELSEWHERE[p.scene] : null;
}
const books = room => q.occupants(room).map((slug, i) => ({ slug, i, done: done.has(slug) }));
// The spines go on behind everyone (the shelf is part of the room); the finished books on the desks.
q.hooks.roomBack.push(room => {
  const n = q.occupants(room).length, gw = greyW(n);
  books(room).forEach(({ slug, i, done }) => {
    const sp = spineAt(room, i); if (!sp) return;
    const [x, y, w, h] = sp;
    if (done) { R(x, y, w, h, '#3d2112'); R(x, y + h - 1, w, 1, '#2e180c'); }   // the gap
    else {
      const c = SPINE[(slug.length * 7 + slug.charCodeAt(0)) % SPINE.length];
      R(x, y, w, h, c); R(x, y, 1, h, 'rgba(255,255,255,0.18)'); R(x + 1, y + 3, w - 2, 1, '#e6b547'); R(x + 1, y + h - 4, w - 2, 1, '#e6b547');
    }
    const k = Math.min(5, talks[slug] || 0);
    for (let j = 0; j < k; j++) { const t = j % 2 ? 2 : 1; R(x + w + 1 + j * gw, y + t, gw, h - t, GREY[j % 2]); }
  });
});
q.hooks.roomMid.push((room, t) => {
  books(room).forEach(({ slug, done }) => {
    if (!done) return;
    const at = standAt(room, slug); if (!at) return;
    const [x, foot] = at;   // a cover 12 x 15 on a little stand
    R(x - 1, foot - 17, 14, 17, '#141414'); R(x, foot - 16, 12, 15, '#2b3fff'); R(x, foot - 16, 1, 15, '#1f2c9e');
    R(x + 2, foot - 13, 8, 1, '#ffd93b'); R(x + 2, foot - 11, 6, 1, '#ffd93b'); R(x + 3, foot - 7, 6, 4, '#fff7e6'); R(x + 4, foot - 6, 4, 2, '#ff5a1f');
    R(x + 3, foot - 1, 8, 1, '#5c3a20');
    if (!G.calm && (t + slug.length) % 4.5 < 0.18) { R(x + 12, foot - 19, 1, 3, '#ffffff'); R(x + 11, foot - 18, 3, 1, '#ffffff'); }
  });
});
q.hooks.roomSpots.push(room => {
  const out = [];
  books(room).forEach(({ slug, i, done }) => {
    const own = slug === me(), who = own ? 'my' : nameOf(slug) + "'s";
    if (done) {
      const at = standAt(room, slug); if (!at) return;
      const pr = slug === 'bart' ? 'he' : q.FELLOWS[slug] && q.FELLOWS[slug].pron, Pr = pr === 'he' ? 'He' : pr === 'she' ? 'She' : 'They';
      const line = own ? 'My book. Finished. I will be mentioning it.' : `${nameOf(slug)}'s book. Finished. ${Pr} will be mentioning it.`;
      out.push({ name: `${who} book`, r: [at[0] - 3, at[1] - 19, 18, 21], walk: { x: Math.max(40, Math.min(300, at[0] - 16)), y: 134 }, def: 'read', on: { look: line, read: () => openBook(slug) } });
    } else if (isAdmin()) {   // an admin can take it down before it is done; nobody else knows it is there
      // a room that painted its own bookshelf has no spine: the spot moves to where the finished book will stand
      const sp = spineAt(room, i), at = sp ? null : standAt(room, slug); if (!sp && !at) return;
      const r = sp ? [sp[0] - 1, sp[1] - 1, sp[2] + 2, sp[3] + 2] : [at[0] - 3, at[1] - 19, 18, 21];
      out.push({ name: `${who} book (not finished)`, r, walk: { x: Math.max(40, Math.min(300, r[0] + 3)), y: sp ? 132 : 134 }, def: 'read', on: { look: `${nameOf(slug)}'s book. Not written yet. ${talks[slug] || 0} of five ghosts talked with.`, read: () => openBook(slug) } });
    }
  });
  return out;
});

/* ---------- reading a book ----------
   A cream page on the dark, one at a time: the cover, then the pages. Arrows or a click on either
   half to turn, Esc or a click outside to put it down. A book by the ghosts is a little wider: each
   page has its heading, each chapter is in its writer's ink, the other two writers' notes stand in
   the margin in theirs (the words a note answers underlined in its ink), and the last page credits
   all five. */
const css = document.createElement('style');
css.textContent = `
.bk-veil { position: absolute; inset: 0; z-index: 7; display: grid; place-items: center; background: rgba(8, 7, 5, 0.82); }
.bk-page { position: relative; width: 52cqw; height: 47cqw; box-sizing: border-box; padding: 3cqw 3.6cqw 2.4cqw; background: #fff7e6; color: #2a2416; display: flex; flex-direction: column; gap: 1.6cqw; box-shadow: 0.8cqw 0.8cqw 0 #000; cursor: pointer; }
.bk-page.cover { background: #2b3fff; color: #fff7e6; }
.bk-form { color: #ffd93b; font-size: 2.1cqw; letter-spacing: 0.12em; text-transform: uppercase; }
.bk-title { margin: 0; font-weight: 400; font-size: 5cqw; line-height: 0.95; }
.bk-sub { font-size: 2.6cqw; line-height: 1.05; color: #d8dcff; }
.bk-by { margin-top: auto; font-size: 2.4cqw; }
.bk-link { font-size: 1.9cqw; color: #ffd93b; text-decoration: none; }
.bk-link:hover { color: #fff; }
.bk-text { white-space: pre-wrap; font-size: 2.75cqw; line-height: 1.1; }
.bk-page canvas { image-rendering: pixelated; align-self: center; flex: 1 1 auto; min-height: 0; max-width: 100%; object-fit: contain; }
.bk-blank { margin: auto; color: #a39c8c; font-size: 2.5cqw; text-align: center; }
.bk-n { position: absolute; right: 2cqw; bottom: 1.2cqw; font-size: 1.9cqw; color: #9a917e; }
.bk-page.cover .bk-n { color: #9aa2ff; }
.bk-page.gb { width: 64cqw; height: 49cqw; padding: 2.6cqw 3.2cqw 2.6cqw; gap: 1.2cqw; }
.bk-page.gb .bk-text { font-size: 2.45cqw; line-height: 1.08; }
.bk-head { flex: none; font-size: 2cqw; line-height: 1; letter-spacing: 0.04em; color: #8a8273; }
.bk-body { flex: 1 1 auto; min-height: 0; display: flex; gap: 2cqw; }
.bk-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1.2cqw; }
.bk-margin { flex: 0 0 16cqw; display: flex; flex-direction: column; gap: 1.6cqw; padding-left: 1.6cqw; border-left: 0.2cqw solid #d8ccb0; }
.bk-note { font-size: 2.05cqw; line-height: 1.02; }
.bk-on { border-bottom: 0.25cqw solid; }
.bk-cap { font-size: 2.3cqw; line-height: 1.05; text-align: center; color: #5c5442; }
.bk-lines { display: flex; flex-direction: column; gap: 1.4cqw; font-size: 2.5cqw; line-height: 1.05; margin-top: 1cqw; }
`;
document.head.appendChild(css);
let reader = null;
function closeBook() { if (!reader) return; reader.el.remove(); reader = null; const cv = document.getElementById('cv'); cv && cv.focus && cv.focus(); }
function drawArt(art) {
  const c = document.createElement('canvas'), w = Math.max(...art.rows.map(r => r.length)), h = art.rows.length;
  c.width = w; c.height = h; const x = c.getContext('2d');
  art.rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const col = art.palette[r[i]]; if (col) { x.fillStyle = col; x.fillRect(i, j, 1, 1); } } });
  c.style.aspectRatio = w + ' / ' + h; return c;
}
function paint() {
  const { book, i, el } = reader, pg = el.querySelector('.bk-page'), total = book.pages.length, gb = !!book.ghosts;
  pg.className = 'bk-page' + (gb ? ' gb' : '') + (i === 0 ? ' cover' : ''); pg.textContent = '';
  const add = (cls, text, to = pg) => { const d = document.createElement('div'); d.className = cls; if (text) d.textContent = text; to.appendChild(d); return d; };
  if (i === 0) {
    add('bk-form', book.form);
    const t = document.createElement('h2'); t.className = 'bk-title'; t.textContent = book.title; pg.appendChild(t);
    if (book.subtitle) add('bk-sub', book.subtitle);
    add('bk-by', gb ? 'for ' + nameOf(book.character) : 'by ' + nameOf(book.character) + (book.unlocked ? '' : ' · not finished'));
    if (book.link) { const a = document.createElement('a'); a.className = 'bk-link'; a.href = book.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = book.link.replace('https://', ''); a.addEventListener('click', e => e.stopPropagation()); pg.appendChild(a); }
  } else if (!gb) {
    const p = book.pages[i - 1];
    if (!p) add('bk-blank', 'Not found yet.');
    else { if (p.art) pg.appendChild(drawArt(p.art)); if (p.text) add('bk-text', p.text); }
  } else {
    // a page by the ghosts: heading, the text in its writer's ink, the margin, the credits
    const p = book.pages[i - 1];
    if (p.head) { const h = add('bk-head', p.head); if (p.ink) h.style.color = p.ink; }
    const body = add('bk-body'), main = add('bk-main', '', body);
    if (p.art) main.appendChild(drawArt(p.art));
    if (p.text) {
      const tx = add(p.lines || !p.ink && p.art ? 'bk-text bk-cap' : 'bk-text', '', main); if (p.ink) tx.style.color = p.ink;
      // the words each margin note answers, underlined in that note's ink
      const marks = (p.notes || []).filter(n => n.on && p.text.includes(n.on)).map(n => ({ at: p.text.indexOf(n.on), len: n.on.length, ink: n.ink })).sort((a, b) => a.at - b.at);
      let from = 0;
      marks.forEach(m => { if (m.at < from) return; tx.appendChild(document.createTextNode(p.text.slice(from, m.at))); const u = document.createElement('span'); u.className = 'bk-on'; u.style.borderBottomColor = m.ink; u.textContent = p.text.slice(m.at, m.at + m.len); tx.appendChild(u); from = m.at + m.len; });
      tx.appendChild(document.createTextNode(p.text.slice(from)));
    }
    if (p.lines) { const ls = add('bk-lines', '', main); p.lines.forEach(l => { const d = add('', l.text, ls); if (l.ink) d.style.color = l.ink; }); }
    if (p.notes && p.notes.length) { const m = add('bk-margin', '', body); p.notes.forEach(n => { const d = add('bk-note', n.text, m); d.style.color = n.ink; }); }
  }
  add('bk-n', i === 0 ? '' : `${i} / ${total}`);
}
function turn(d) { if (!reader) return; const n = reader.book.pages.length; reader.i = Math.max(0, Math.min(n, reader.i + d)); paint(); }
async function openBook(slug) {
  closeBook();
  let book = null;
  try { const r = await fetch('/api/semibart/books/' + encodeURIComponent(slug), { credentials: 'same-origin', cache: 'no-store' }); if (r.ok) book = await r.json(); } catch (e) {}
  if (!book) { await q.say('you', 'The pages are stuck together. Later.'); return; }
  const el = document.createElement('div'); el.className = 'bk-veil'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', book.title);
  el.innerHTML = '<div class="bk-page"></div>';
  ['pointerdown', 'pointerup', 'contextmenu', 'wheel', 'mousemove'].forEach(ev => el.addEventListener(ev, e => e.stopPropagation()));
  el.addEventListener('click', e => { e.stopPropagation(); if (e.target === el) return closeBook(); const b = el.querySelector('.bk-page').getBoundingClientRect(); turn(e.clientX < b.left + b.width / 3 ? -1 : 1); });
  document.getElementById('stage').appendChild(el);
  reader = { el, book, i: 0 };
  q.SFX.pick(); paint();
}
q.hooks.keyBlock.push(e => {
  if (!reader) return false;
  if (e.key === 'Escape') closeBook(); else if (e.key === 'ArrowRight' || e.key === ' ') turn(1); else if (e.key === 'ArrowLeft') turn(-1);
  return true;
});

/* ---------- how you talk: more like an author with every ghost you really talk with ---------- */
function reword(text) {
  const n = mine(), finished = me() && done.has(me());
  if ((!n && !finished) || text.length < 8 || /[\]\)]$/.test(text)) return text;
  // one line in five takes each habit, by the line itself, so the same line always comes out the same
  const h = hash(text), k = h % 5;
  if (finished) return k === 0 ? text + ' As I say in the book.' : k === 1 ? `${text} (See chapter ${['I', 'II', 'III'][h % 3]}.)` : text;
  if (n >= 4) return k === 0 ? text + ' (Me, forthcoming.)' : k === 1 ? text + ' Arguably.' : text;
  if (n >= 2) return k === 1 ? text + ' Arguably.' : k === 2 ? `${text}[${1 + h % (n * 2)}]` : text;
  return k === 2 ? `${text}[${1 + h % 3}]` : text;
}
q.hooks.sayYou.push(reword);

window.questBooks = {
  done, load, reword, openBook, closeBook,
  /** a real talk just finished in the browser: the grey spine shows before the next load */
  talked: n => { if (me()) talks[me()] = Math.max(talks[me()] || 0, n); },
  talks, reading: () => (reader ? { who: reader.book.character, i: reader.i } : null), state: () => ({ mine: mine(), done: !!(me() && done.has(me())) }),
};
})();
