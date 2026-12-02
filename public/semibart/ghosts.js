/* CASBS Quest, the ghosts in the studies (2026-12-02). Rides on the game through window.quest.
   Outside every real study at CASBS hangs a list of the fellows who had it before: the Ghosts in
   the Study. Ten of them haunt the game's studies. A while after you walk into a haunted study a
   grey sheet ghost drifts in, hangs about, and fades. They all look the same: you tell them apart
   by what they say. Click one and it says a line of its own; type, and it answers in character
   (POST /api/semibart/ghost, src/lib/semibart/ghosts.ts). It never gives its name unless you ask.
   Ten to meet; which ones you have met is kept in this browser.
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
  const ids = inRoom(room), fresh = ids.filter(id => !met.has(id)), pool = fresh.length ? fresh : ids;
  const i = (H.turn[room] = (H.turn[room] || 0) + 1);
  return pool[i % pool.length];
}
function tick(room) {
  const t = now();
  if (H.room !== room) { H.room = room; H.id = null; H.due = t + 4 + Math.random() * 3; }
  if (!H.id) { if (t < H.due || !inRoom(room).length) { H.a = 0; return; } H.id = next(room); H.from = t; }
  const age = t - H.from;
  const leaving = !chat.open && age > STAY;
  if (leaving && age > STAY + FADE) { H.id = null; H.due = t + 25 + Math.random() * 20; H.a = 0; return; }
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
  if (id && !met.has(id)) { met.add(id); saveMet(); const n = met.size; q.run(() => q.say('you', n >= IDS.length ? 'Ten ghosts. That is all of them. I should get out more.' : n === 1 ? 'A ghost. One of ten, if the lists by the doors are right.' : `Ghost ${n} of ten.`)); }
}
function openChat(id) {
  if (!id || !GHOSTS[id]) return; closeChat();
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
  const L = GHOSTS[id].lines, opener = L[(chat.logs[id + ':n'] = (chat.logs[id + ':n'] || 0) + 1) % L.length];
  log.push({ role: 'ghost', text: opener }); setBubble(opener);
  async function send(text) {
    text = text.trim(); if (!text || chat.busy) return;
    log.push({ role: 'user', text });
    chat.busy = true; inp.disabled = true; setBubble('...', true);
    let reply = 'It opens its mouth. Nothing. Try again.';
    try {
      const r = await fetch('/api/semibart/ghost', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ghost: id, messages: log.slice(-16) }) });
      const d = await r.json().catch(() => ({}));
      if (typeof d.reply === 'string' && d.reply) reply = d.reply;
      if (r.ok) log.push({ role: 'ghost', text: reply }); else log.pop();
    } catch (e) { log.pop(); }
    chat.busy = false;
    if (!chat.open || chat.id !== id) return;
    inp.disabled = false; inp.value = ''; inp.placeholder = ''; setBubble(reply); inp.focus();
  }
  panel.querySelector('form').addEventListener('submit', e => { e.preventDefault(); send(inp.value); });
  panel.querySelector('.cl-x').addEventListener('click', closeChat);
  panel.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') closeChat(); });
  setTimeout(() => inp.focus(), 30);
}
q.hooks.keyBlock.push(e => { if (!chat.open) return false; if (e.key === 'Escape') closeChat(); return true; });
setInterval(() => { if (chat.open && (S.scene !== 'room' || S.room !== H.room)) closeChat(); }, 300);

window.questGhosts = { GHOSTS, H, met, openChat, closeChat, chat, summon: (room, id) => { H.room = room; H.id = id || next(room); H.from = now() - FADE; } };
})();
