/* CASBS Quest, the ghosts in the studies (2026-12-02). Rides on the game through window.quest.
   Outside every real study at CASBS hangs a list of the fellows who had it before: the Ghosts in
   the Study. Ten of them haunt the game's studies. A while after you walk into a haunted study a
   grey sheet ghost drifts in, hangs about, and fades. They all look the same: you tell them apart
   by what they say. Click one and it says a line of its own; type, and it answers in character
   (POST /api/semibart/ghost, src/lib/semibart/ghosts.ts). It never gives its name unless you ask.
   Ten to meet; which ones you have met is kept in this browser.
   Since Dec 3 each fellow also picks five from everyone who had their study: the "Ghosts in the
   Study" card beside the door (GET/POST /api/semibart/ghosts, src/lib/semibart/ghost-picks.ts).
   In your own study one of your five drifts through a few seconds after you walk in, the ones you
   have not really talked with (three exchanges) first; in someone else's study one of theirs, on
   about one visit in four. A study whose people have picked nobody keeps the ten. Every
   conversation is kept on the server, and the ghosts talk in their own voice, not for laughs.
   Bart, Dec 2: "they should look like stereotypical ghosts, just a grey bag", "we don't advertise
   their name, but you can tell from what they say, and if you ask they'll tell".
   The chat uses the door-frame Claude's one line (claude.js's styles). Loaded by notes.js. */
(() => {
'use strict';
const q = window.quest;
if (!q || !q.hooks || !q.gfx || window.questGhosts) return;
const G = q.gfx, g = G.g, S = q.S;
const stage = document.getElementById('stage');

// who haunts which study (the room key is the study's host), with the lines each opens on
const GHOSTS = {
  parsons: { room: 'alison', lines: ['Every room is a social system. This one has four functions and one chair.', 'I wrote very long sentences in here. Some of them are still going.'] },
  koopmans: { room: 'alison', lines: ['I spent my year on the best use of scarce resources. Mostly the good chair.', 'Measure, by all means. But bring a theory. I said so once. People were cross.'] },
  foot: { room: 'alison', lines: ['There was a runaway tram. I only asked a question about it. Everyone else did the rest.', 'Ask what a good human being needs. Then ask the tram.'] },
  riker: { room: 'alison', lines: ['A winning coalition should be no bigger than it has to be. Count yours.', 'Politics is choosing what the choice is about. I wrote that down in here.'] },
  friedman: { room: 'andrius', lines: ['There is no such thing as a free lunch. I checked. In this very building.', 'Whatever went wrong, look at the money supply first. Then keep looking at it.'] },
  bronfenbrenner: { room: 'andrius', lines: ['A child grows up inside circles within circles. So does a fellow. This study is the smallest one.', 'Everyone needs one person who is irrationally crazy about them. Even a ghost.'] },
  wallerstein: { room: 'andrius', lines: ['This hill is the core. The parking lot is the periphery. It has been so since the sixteenth century.', 'I do not do disciplines. I do five hundred years at a time.'] },
  feferman: { room: 'henry', lines: ['Some things are true and cannot be proved from in here. I mean the system. Also the study.', 'I edited another man\'s collected works. He was harder to pin down than I am.'] },
  brodbeck: { room: 'james', lines: ['Before you explain anything, say what you mean by it. I can wait. I have time now.', 'Is a committee anything more than its members. Take your time.'] },
  shannon: { room: 'shigehiro', lines: ['Everything you just thought fits in a few bits. I counted.', 'I built a machine once. Its only job was to switch itself off. I think of it often.'] },
};
const IDS = Object.keys(GHOSTS);
const inRoom = room => IDS.filter(id => GHOSTS[id].room === room);

// ---------- the picked ghosts of the study you are in (from the server) ----------
const studyOf = room => room === 'bart' ? '16' : q.PEOPLE[room] && /^\d+$/.test(String(q.PEOPLE[room].n)) ? String(q.PEOPLE[room].n) : null;
const studies = {};   // study -> { d: the server's answer, at, loading }
async function loadStudy(study, force) {
  if (!study || !q.me) return null;
  const c = studies[study] || (studies[study] = { d: null, at: 0, loading: false });
  if (c.loading || (!force && Date.now() - c.at < 30000)) return c.d;
  c.loading = true;
  try { const r = await fetch('/api/semibart/ghosts?study=' + study, { credentials: 'same-origin' }); if (r.ok) { c.d = await r.json(); c.at = Date.now(); } else if (r.status === 404) { c.d = { list: [] }; c.at = Date.now(); } }
  catch (e) {}
  c.loading = false;
  return c.d;
}
const dataOf = room => { const st = studyOf(room); return st && studies[st] ? studies[st].d : null; };
// Who may drift through this room, and how: 'own' (your five, the ones you have not really talked with
// first), 'visit' (the owners' picks, one roll per visit), 'ten' (the hand-written ghosts), or none.
function poolOf(room) {
  const d = dataOf(room);
  if (d && d.list && d.list.length) {
    const ready = id => d.ready && d.ready[id];
    if (d.canPick && d.mine.length) return { mode: 'own', ids: d.mine.filter(ready) };
    const theirs = [...new Set((d.owners || []).flatMap(o => o.picks))];
    if (theirs.length) return { mode: 'visit', ids: theirs.filter(ready) };
  }
  return { mode: 'ten', ids: inRoom(room) };
}
const isPicked = id => !GHOSTS[id];

// ---------- who you have met (this browser) ----------
const KEY = 'semibart:ghosts';
let met = new Set();
try { met = new Set(JSON.parse(localStorage.getItem(KEY) || '[]').filter(id => GHOSTS[id])); } catch (e) {}
const saveMet = () => { try { localStorage.setItem(KEY, JSON.stringify([...met])); } catch (e) {} };

// ---------- the ghost: a grey sheet, 16 x 20, two hems ----------
const PAL = { w: 'rgba(214,218,226,0.82)', s: 'rgba(160,166,180,0.82)', k: 'rgba(30,30,38,0.9)' };
const TOP = ['.....wwwwww.....', '...wwwwwwwwww...', '..wwwwwwwwwwww..', '.wwwwwwwwwwwwws.', '.wwwwwwwwwwwwws.', 'wwwkkwwwwkkwwwss', 'wwwkkwwwwkkwwwss', 'wwwkkwwwwkkwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwkkwwwwwss', 'wwwwwwwkkwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss'];
const HEM = [['wwwwwwwwwwwwwwss', 'www.wwww.wwww.ss', '.w...ww...ww...s'], ['wwwwwwwwwwwwwwss', 'w.wwww.wwww.wwss', '...ww...ww...ws.']];
const FADE = 1.2, STAY = 26;
// one haunting at a time: who, since when (seconds, the game's clock), and where it drifts
const H = { room: null, id: null, from: 0, due: 0, turn: {}, x: 0, y: 0, a: 0 };
const now = () => performance.now() / 1000;
const chat = { open: false, id: null, busy: false, logs: {} };
function next(room) {
  const P = poolOf(room), d = dataOf(room), talked = id => isPicked(id) ? ((d && d.exchanges && d.exchanges[id]) || 0) >= ((d && d.realTalk) || 3) : met.has(id);
  const ids = P.ids, fresh = ids.filter(id => !talked(id)), pool = fresh.length ? fresh : ids;
  if (!pool.length) return null;
  if (P.mode === 'visit') return pool[Math.floor(Math.random() * pool.length)];
  const i = (H.turn[room] = (H.turn[room] || 0) + 1);
  return pool[i % pool.length];
}
function tick(room) {
  const t = now();
  // walking in: ask the server about this study, and (as a visitor) roll the one-in-four once
  if (H.room !== room) { H.room = room; H.id = null; H.due = t + 4 + Math.random() * 3; H.roll = Math.random(); H.done = false; loadStudy(studyOf(room), true); }
  if (!H.id) {
    // a numbered study: nothing drifts until the server has said whose ghosts these are
    const st = studyOf(room); if (st && q.me && !(studies[st] && studies[st].at)) { H.a = 0; return; }
    const P = poolOf(room);
    if (t < H.due || H.done || !P.ids.length || (P.mode === 'visit' && H.roll >= 0.25)) { H.a = 0; return; }
    H.id = next(room); H.from = t; H.mode = P.mode; if (!H.id) return;
  }
  const age = t - H.from;
  const leaving = !chat.open && age > STAY;
  if (leaving && age > STAY + FADE) { H.id = null; H.due = t + 25 + Math.random() * 20; H.a = 0; if (H.mode === 'visit') H.done = true; return; }
  H.a = leaving ? 1 - (age - STAY) / FADE : Math.min(1, age / FADE);
  // it comes out of the left wall and wanders the room; while you talk it holds still and bobs
  if (!chat.open) H.x = 150 + Math.round(Math.sin(age * 0.23 - 1.5) * 96);
  H.y = 62 + Math.round(Math.sin(t * 1.6) * 3);
}
q.hooks.roomFront.push(room => {
  if (S.scene !== 'room') return;
  tick(room);
  if (!H.id || H.a <= 0) return;
  const frame = G.calm ? 0 : Math.floor(now() * 3) % 2;
  g.save(); g.globalAlpha = Math.max(0, Math.min(1, H.a));
  G.sprite(g, TOP.concat(HEM[frame]), PAL, H.x, H.y);
  g.restore();
});
q.hooks.roomSpots.push(room => (H.room === room && H.id && H.a > 0.5) ? [{ name: 'ghost', r: [H.x - 2, H.y - 2, 20, 24], walk: { x: Math.max(40, Math.min(290, H.x - 22)), y: 134 }, def: 'talk', on: {
  look: 'A ghost. Grey. Shaped like a sheet. It looks like it has been here longer than I have.',
  talk: () => openChat(H.id), open: () => openChat(H.id)
} }] : []);

// ---------- talking to one ----------
const css = document.createElement('style');
css.textContent = `.gh-say { left: 14cqw; top: 9cqw; max-width: 72cqw; color: #d6dae2; }
.gh-say.wait::after { background: #d6dae2; }
.gh-panel { border-top-color: #a0a6b4; } .gh-panel .cl-gt { color: #a0a6b4; } .gh-panel input { caret-color: #d6dae2; }`;
document.head.appendChild(css);
const ASK = ['who are you?', 'what did you work on?', 'what was it like here?', 'any advice?'];
let bubble = null, panel = null, asks = 0;
function setBubble(text, waiting) { if (!bubble) return; bubble.classList.toggle('wait', !!waiting); bubble.textContent = text; }
function closeChat() {
  if (!chat.open) return;
  chat.open = false; const id = chat.id;
  if (bubble) bubble.remove(); if (panel) panel.remove(); bubble = panel = null;
  H.from = now() - STAY + 4;   // it lingers a moment, then goes
  const cv = document.getElementById('cv'); cv.focus && cv.focus();
  const c = chat.counted; chat.counted = null;
  const W = ['none', 'one', 'two', 'three', 'four', 'five'];
  if (c && window.questBooks) window.questBooks.talked(c.talked);   // a grey spine on the shelf
  if (c) q.run(() => q.say('you', c.of === 1 ? 'My one ghost. A real conversation.' : c.talked >= c.of ? `All ${W[c.of]} of my ghosts. Real conversations, every one.` : `${W[c.talked].replace(/^./, x => x.toUpperCase())} of my ${W[c.of]} ghosts. Real conversations.`));
  if (id && GHOSTS[id] && !met.has(id)) { met.add(id); saveMet(); const n = met.size; q.run(() => q.say('you', n >= IDS.length ? 'Ten ghosts. That is all of them. I should get out more.' : n === 1 ? 'A ghost. One of ten, if the lists by the doors are right.' : `Ghost ${n} of ten.`)); }
}
function openChat(id) {
  const d = dataOf(H.room);
  const lines = GHOSTS[id] ? GHOSTS[id].lines : d && d.ready && d.ready[id] ? d.ready[id].openers : null;
  if (!id || !lines || !lines.length) return; closeChat();
  chat.open = true; chat.id = id;
  const log = chat.logs[id] || (chat.logs[id] = []);
  bubble = document.createElement('p'); bubble.className = 'cl-say gh-say outlined'; bubble.setAttribute('aria-live', 'polite');
  panel = document.createElement('div'); panel.className = 'cl-panel gh-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Talk to the ghost');
  panel.innerHTML = '<form><span class="cl-gt" aria-hidden="true">&gt;</span><input type="text" maxlength="400" autocomplete="off" spellcheck="false" aria-label="Say something to the ghost"><button class="cl-x" type="button" aria-label="Done talking to the ghost">esc</button></form>';
  stage.appendChild(bubble); stage.appendChild(panel);
  ['pointerdown', 'pointerup', 'click', 'contextmenu', 'keyup', 'wheel', 'mousemove'].forEach(ev => panel.addEventListener(ev, e => e.stopPropagation()));
  const inp = panel.querySelector('input');
  inp.placeholder = ASK[asks++ % ASK.length];
  // it opens on a line of its own: a different one each visit, and the conversation starts there
  // the server keeps the conversation; the opener is sent with the first line of this visit so it is kept too
  const L = lines, opener = L[(chat.logs[id + ':n'] = (chat.logs[id + ':n'] || 0) + 1) % L.length];
  let unsent = opener;
  log.push({ role: 'ghost', text: opener }); setBubble(opener);
  async function send(text) {
    text = text.trim(); if (!text || chat.busy) return;
    chat.busy = true; inp.disabled = true; setBubble('...', true);
    let reply = 'It opens its mouth. Nothing. Try again.', got = {};
    try {
      const r = await fetch('/api/semibart/ghost', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ghost: id, text, opener: unsent || undefined }) });
      got = await r.json().catch(() => ({}));
      if (typeof got.reply === 'string' && got.reply) reply = got.reply;
      if (r.ok) { unsent = null; log.push({ role: 'user', text }, { role: 'ghost', text: reply }); }
    } catch (e) {}
    chat.busy = false;
    if (got.real && d && d.exchanges) { d.exchanges[id] = d.realTalk || 3; d.talked = got.talked; }
    if (!chat.open || chat.id !== id) return;
    inp.disabled = false; inp.value = ''; inp.placeholder = ''; setBubble(reply); inp.focus();
    // the third exchange with one of your own five is a real conversation: the player counts them
    if (got.real && got.of) chat.counted = got;
  }
  panel.querySelector('form').addEventListener('submit', e => { e.preventDefault(); send(inp.value); });
  panel.querySelector('.cl-x').addEventListener('click', closeChat);
  panel.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') closeChat(); });
  setTimeout(() => inp.focus(), 30);
}
q.hooks.keyBlock.push(e => { if (!chat.open) return false; if (e.key === 'Escape') closeChat(); return true; });
setInterval(() => { if (chat.open && (S.scene !== 'room' || S.room !== H.room)) closeChat(); if (S.scene !== 'room' && !chat.open) { H.room = null; H.id = null; } }, 300);

// ---------- the card beside the door: Ghosts in the Study ----------
/* At the Center the list hangs outside each study, framed, by the door. Here it is pinned to the
   inside of the door, on the upper panel (the door is x 4-35, from y 30; the wall beside it is the
   window): a dark frame 14 x 11 with a cream card, a title bar and the lines of names. Every numbered
   study on the Center's list has one; its people tick their five on it, anyone else may read it. */
const CARD = [13, 37, 14, 11];
const hasCard = room => { const d = dataOf(room); return !!(d && d.list && d.list.length); };
q.hooks.roomBack.push(room => {
  if (S.scene !== 'room' || !hasCard(room)) return;
  const [x, y, w, h] = CARD, R = (x, y, w, h, c) => G.rect(g, x, y, w, h, c);
  R(x, y, w, h, '#1c1712'); R(x + 1, y + 1, w - 2, h - 2, '#efe6cf');
  R(x + 2, y + 2, w - 4, 2, '#3a2f26');
  for (let i = 0; i < 3; i++) R(x + 2, y + 5 + i * 2, i % 2 ? w - 7 : w - 4, 1, '#8c8270');
  R(x + w, y + 1, 1, h, 'rgba(0,0,0,0.35)');
});
q.hooks.roomSpots.push(room => hasCard(room) ? [{ name: 'Ghosts in the Study', r: [CARD[0] - 1, CARD[1] - 1, CARD[2] + 2, CARD[3] + 2], walk: { x: 40, y: 134 }, def: 'read', on: {
  look: (dataOf(room) || {}).canPick ? 'The list of everyone who had this study before me. I can pick five to keep me company.' : 'The list of everyone who had this study before. Somebody has ticked a few.',
  read: () => openCard(room)
} }] : []);

const ccss = document.createElement('style');
ccss.textContent = `
.gc-veil { position: absolute; inset: 0; z-index: 7; display: grid; place-items: center; background: rgba(0, 0, 0, 0.6); }
.gc-card { width: 62cqw; height: 50cqw; display: flex; flex-direction: column; background: #efe6cf; color: #1c1712; border: 0.6cqw solid #1c1712; box-shadow: 1.2cqw 1.2cqw 0 #000; }
.gc-top { flex: none; background: #3a2f26; color: #efe6cf; padding: 1cqw 2cqw 0.8cqw; display: flex; align-items: baseline; gap: 2cqw; }
.gc-top h2 { margin: 0; font-weight: 400; font-size: 3.6cqw; line-height: 1; letter-spacing: 0.04em; }
.gc-top span { font-size: 2.4cqw; opacity: 0.8; }
.gc-top button { margin-left: auto; color: #efe6cf; font-size: 2.2cqw; border: 0.25cqw solid #efe6cf; padding: 0.1cqw 1.1cqw; }
.gc-top button:hover { background: #efe6cf; color: #3a2f26; }
.gc-list { flex: 1; min-height: 0; overflow-y: auto; margin: 0; padding: 1cqw 2cqw; list-style: none; }
.gc-list li { display: grid; grid-template-columns: 3cqw 8.4cqw 1fr auto 3.4cqw; align-items: baseline; gap: 1cqw; font-size: 2.45cqw; line-height: 1.12; padding: 0.15cqw 0; border-bottom: 0.15cqw solid #d8ccb0; }
.gc-list li.gc-on { background: #ffe566; }
.gc-tick { width: 2.2cqw; height: 2.2cqw; border: 0.25cqw solid #1c1712; padding: 0; align-self: center; position: relative; background: #fff7e6; }
.gc-tick[aria-pressed="true"]::after { content: ''; position: absolute; inset: 0.3cqw; background: #1c1712; }
.gc-tick:disabled { opacity: 0.35; cursor: default; }
.gc-tick.gc-ro { border-style: solid; cursor: default; }
.gc-year { color: #6b604f; }
.gc-field { color: #6b604f; font-size: 2.05cqw; text-align: right; }
.gc-who { font-size: 1.9cqw; color: #8a3560; margin-left: 0.6cqw; }
.gc-live { width: 2.8cqw; height: 2.8cqw; padding: 0.3cqw; align-self: center; justify-self: end; background: var(--hot); color: #1c1712; border: 0.25cqw solid #1c1712; display: grid; place-items: center; }
.gc-live:hover, .gc-live:focus-visible { background: #fff; outline: none; }
.gc-live svg { width: 100%; height: 100%; display: block; }
.gc-live.gc-back { background: transparent; border-color: transparent; color: #8c8270; cursor: default; }
.gc-live.gc-again { background: #efe6cf; }
.gc-list li.gc-linkrow { display: block; background: #fff7e6; padding: 0.6cqw 1cqw 0.8cqw; border-bottom: 0.25cqw solid #1c1712; }
.gc-linkrow div { display: flex; gap: 1cqw; align-items: center; }
.gc-linkrow input { flex: 1; min-width: 0; font: inherit; font-size: max(16px, 1.9cqw); padding: 0.3cqw 0.8cqw; background: #1c1712; color: #efe6cf; border: 0; outline: none; }
.gc-linkrow button { font-size: 2.1cqw; padding: 0.2cqw 1.2cqw; background: var(--hot); color: #1c1712; border: 0.25cqw solid #1c1712; }
.gc-linkrow p { margin: 0.5cqw 0 0; font-size: 2.05cqw; color: #3a2f26; }
.gc-foot { flex: none; padding: 0.6cqw 2cqw 1cqw; font-size: 2.2cqw; color: #3a2f26; border-top: 0.25cqw solid #1c1712; min-height: 2.4cqw; }
`;
document.head.appendChild(ccss);
let card = null;
function closeCard() { if (!card) return; card.remove(); card = null; const cv = document.getElementById('cv'); cv.focus && cv.focus(); }
const cesc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Bring to life (2026-12-04, live-ghosts.ts): a small sheet ghost on each row of the card
const GH_ICON = '<svg viewBox="0 0 8 9" shape-rendering="crispEdges" aria-hidden="true"><path d="M2 0h4v1h1v1h1v7H7V8H6v1H5V8H3v1H2V8H1v1H0V2h1V1h1z" fill="currentColor"/><path d="M2 3h1v2H2zM5 3h1v2H5z" fill="#1c1712"/></svg>';
function liveCell(g, live) {
  const st = live && live[g.id];
  if (!q.me || q.me.kind === 'ghost') return st ? `<span class="gc-live gc-back" aria-label="Back to life">${GH_ICON}</span>` : '<span></span>';
  if (!st) return g.inv ? `<button type="button" class="gc-live" data-live="${cesc(g.id)}" aria-label="Bring to life">${GH_ICON}</button>` : '<span></span>';   // no link for this one (GHOST-INVITES.md)
  if (st.again) return `<button type="button" class="gc-live gc-again" data-live="${cesc(g.id)}" aria-label="Copy the link again">${GH_ICON}</button>`;
  return `<span class="gc-live gc-back" aria-label="Back to life">${GH_ICON}</span>`;
}
const liveWho = st => !st ? '' : st.mine ? (st.signedIn ? (st.again ? 'brought back by you. No passcode yet.' : 'back, brought by you') : 'brought back by you. Not here yet.') : `back, brought by ${st.byName}`;
function showLink(li, link, name) {
  const old = li.nextElementSibling; if (old && old.classList.contains('gc-linkrow')) old.remove();
  const row = document.createElement('li'); row.className = 'gc-linkrow';
  row.innerHTML = `<div><input readonly aria-label="The link for ${cesc(name)}" value="${cesc(link)}"><button type="button">Copy</button></div><p>Send it to whoever should be ${cesc(name)}. It keeps working for a day after it is first opened.</p>`;
  li.after(row);
  const inp = row.querySelector('input'), b = row.querySelector('button');
  inp.addEventListener('focus', () => inp.select());
  b.addEventListener('click', async () => { inp.select(); try { await navigator.clipboard.writeText(link); b.textContent = 'Copied'; } catch (e) { document.execCommand && document.execCommand('copy'); b.textContent = 'Copied'; } });
}
async function openCard(room) {
  const study = studyOf(room); if (!study) return;
  const d = await loadStudy(study, true); if (!d || !d.list || !d.list.length) return;
  closeCard(); closeChat();
  const mine = new Set(d.mine), others = {};
  (d.owners || []).forEach(o => o.picks.forEach(id => (others[id] = others[id] || []).push(o.name)));
  const shared = (d.owners || []).length > 0;
  card = document.createElement('div'); card.className = 'gc-veil';
  card.innerHTML = `<div class="gc-card" role="dialog" aria-modal="true" aria-label="Ghosts in the Study ${cesc(study)}">
    <div class="gc-top"><h2>Ghosts in the Study</h2><span>Study ${cesc(study)}</span><button type="button" data-close>esc</button></div>
    <ul class="gc-list">${d.list.map(g => {
      const on = mine.has(g.id), by = others[g.id] || [];
      const tick = d.canPick ? `<button type="button" class="gc-tick" aria-pressed="${on}" aria-label="Pick ${cesc(g.name)}" data-id="${cesc(g.id)}"></button>`
        : `<span class="gc-tick gc-ro" aria-hidden="true" ${by.length ? 'data-on' : ''}></span>`;
      const st = d.live && d.live[g.id];
      return `<li class="${on || (!d.canPick && by.length) ? 'gc-on' : ''}" data-row="${cesc(g.id)}">${tick}<span class="gc-year">${cesc(g.year)}</span><span>${cesc(g.name)}${by.length && (d.canPick || shared) ? `<span class="gc-who">${cesc(by.join(', '))}</span>` : ''}${st ? `<span class="gc-who gc-alive">${cesc(liveWho(st))}</span>` : ''}</span><span class="gc-field">${cesc(g.field)}</span>${liveCell(g, d.live)}</li>`;
    }).join('')}</ul>
    <p class="gc-foot"></p>
  </div>`;
  ['pointerdown', 'pointerup', 'click', 'contextmenu', 'keyup', 'wheel', 'mousemove'].forEach(ev => card.addEventListener(ev, e => e.stopPropagation()));
  card.addEventListener('click', e => { if (e.target === card) closeCard(); });
  card.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeCard(); } });
  stage.appendChild(card);
  card.querySelectorAll('.gc-ro[data-on]').forEach(t => { t.style.background = '#1c1712'; });
  card.querySelector('[data-close]').addEventListener('click', closeCard);
  const foot = card.querySelector('.gc-foot');
  const say = () => { foot.textContent = d.canPick ? (mine.size ? `${mine.size} of ${d.max} picked.` : `Pick up to ${d.max}. They will keep you company.`) : ''; };
  const sync = () => card && card.querySelectorAll('.gc-tick[data-id]').forEach(b => { const on = mine.has(b.dataset.id); b.setAttribute('aria-pressed', on); b.disabled = !on && mine.size >= d.max; b.closest('li').classList.toggle('gc-on', on); });
  say(); sync();
  // the whole row is the tick: a finger does not hit a small square
  card.querySelectorAll('.gc-list li').forEach(li => li.addEventListener('click', e => { const b = li.querySelector('.gc-tick[data-id]'); if (b && !b.disabled && !e.target.closest('.gc-tick, .gc-live')) b.click(); }));
  const revive = async b => {
    b.disabled = true;
    const id = b.dataset.live, li = b.closest('li'), name = (d.list.find(x => x.id === id) || {}).name || 'them';
    try {
      const r = await fetch('/api/semibart/ghosts', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ study, revive: id }) });
      const got = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(got.error || 'That did not work.');
      studies[study] = { d: got, at: Date.now(), loading: false }; d.live = got.live;
      const st = got.live && got.live[id];
      let who = li.querySelector('.gc-alive'); if (!who) { who = document.createElement('span'); who.className = 'gc-who gc-alive'; li.children[2].appendChild(who); }
      who.textContent = liveWho(st);
      b.outerHTML = liveCell({ id }, got.live);
      const nb = li.querySelector('.gc-live[data-live]'); if (nb) nb.addEventListener('click', e => { e.stopPropagation(); revive(nb); });
      if (got.revived && got.revived.link) showLink(li, got.revived.link, name);
      else foot.textContent = st && st.signedIn ? `${name} is already back.` : `Someone else brought ${name} back.`;
      q.SFX && q.SFX.pick && q.SFX.pick();
    } catch (x) { b.disabled = false; foot.textContent = x.message; }
  };
  card.querySelectorAll('.gc-live[data-live]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); revive(b); }));
  card.querySelectorAll('.gc-tick[data-id]').forEach(b => b.addEventListener('click', async () => {
    const id = b.dataset.id; mine.has(id) ? mine.delete(id) : mine.add(id); sync(); say();
    try {
      const r = await fetch('/api/semibart/ghosts', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ study, picks: [...mine] }) });
      const got = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(got.error || 'That did not save.');
      studies[study] = { d: got, at: Date.now(), loading: false };
      q.SFX && q.SFX.pick && q.SFX.pick();
    } catch (x) { mine.has(id) ? mine.delete(id) : mine.add(id); sync(); foot.textContent = x.message; }
  }));
  setTimeout(() => { const f = card && card.querySelector('.gc-tick[data-id], [data-close]'); f && f.focus(); }, 30);
}
q.hooks.keyBlock.push(e => { if (!card) return false; if (e.key === 'Escape') closeCard(); return true; });
setInterval(() => { if (card && S.scene !== 'room') closeCard(); }, 300);

window.questGhosts = { GHOSTS, H, met, openChat, closeChat, chat, studies, loadStudy, poolOf, openCard: room => openCard(room || S.room),
  summon: (room, id) => { H.room = room; H.id = id || next(room); H.mode = poolOf(room).mode; H.from = now() - FADE; } };
})();
