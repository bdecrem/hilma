/* CASBS Quest, the gong in the seminar room (2026-12-03). Rides on the game through window.quest.
   Bart: "we want a Gong feature in the seminar room. Where you bang the gong (that's how we start
   each seminar)." "we could send a message to anyone in the game at that time telling them it's
   gong time and if they click a button it takes them straight there. So it's like starting a group chat."
   - A brass gong on a stand by the screen. Click it and you bang it: the room goes quiet, the
     seminar stops, and your five ghosts come through the wall and take the back row.
   - Every open game hears it within one poll of the wire (ticker.js shows the one message and the
     one control; go() below is where the control takes you).
   - In the room it is one conversation: the one line to type on, and every line floats over its
     speaker's head for everyone in the room, people in their own colour, ghosts in grey. At most one
     ghost answers a line. A question always gets one (the server picks who fits), and so does any
     line when you are alone with them.
   - Click a ghost and the line is to that ghost: its name is on the line, a gold mark is over its
     head, and it is the one who answers, whatever you say. Click a person or the gong: the room again.
   - No log: nothing here keeps what was said, and the server forgets a line in thirty seconds.
   - A revived ghost's bang starts a band instead (2026-12-05): band.js asks what it plays and what kind of
     music, then draws and plays the band; here only the few lines marked "band".
   Server: src/lib/semibart/gong.ts, GET/POST /api/semibart/gong. Loaded by notes.js. */
(() => {
'use strict';
const q = window.quest;
if (!q || !q.hooks || !q.hooks.seminarWall || !q.seminar || window.questGong) return;
const G = q.gfx, g = G.g, S = q.S, R = (x, y, w, h, c) => G.rect(g, x, y, w, h, c);
const stage = document.getElementById('stage');
const API = '/api/semibart/gong', POLL_MS = 2000;
const me = () => (q.me && q.me.character) || '';
const now = () => performance.now() / 1000;
const SEAT_X = [80, 112, 144, 176, 208];
const BACK_Y = 36;                       // the back row: the ghosts, above the chairs
const PALETTE = ['#7ee0ff', '#b9f27c', '#ffb3d9', '#9ec5ff', '#ffd08a', '#c9a6ff', '#ff9c7a', '#a6ffe0', '#ffe27a'];
const hashK = k => { let h = 7; for (const c of k) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const colorOf = k => k === me() ? '#ffffff' : (q.PEOPLE[k] && q.PEOPLE[k].color) || PALETTE[hashK(k) % 9];
const lookOf = k => (q.lookOf && q.lookOf(k)) || q.LOOKS[k] || { skin: '#e8b08f', skinD: '#c98d6c', hair: '#3b2416', hairD: '#2a190f', shirt: '#7d8597', shirtD: '#5d6474', trim: '#fff7e6' };

// The state. live: the gong as the wire last told it (any game); in: this game is in the room for it.
const st = { live: null, in: false, gong: null, people: [], after: 0, recent: [], ghosts: [], names: [], to: null, hitT: -9, polling: false, endedT: -1 };
const nameOf = i => st.names[i] || 'a ghost';
S.sem.gong = null;

/* ---------- the sound: a gong, synthesized ---------- */
function au() { const s = q.sound && q.sound(); return s && s.ac && !(q.isMuted && q.isMuted()) ? s : null; }
function gongSound() {
  const s = au(); if (!s) return;
  const ac = s.ac, t = ac.currentTime + 0.01, out = ac.createGain();
  out.gain.value = 0.55; out.connect(s.master);
  // inharmonic partials of a large tam-tam, the low ones ring longest; a slow beat between pairs
  [[73, 0.5, 7], [74.2, 0.35, 7], [112, 0.32, 5.5], [151, 0.26, 4.5], [197, 0.2, 3.6], [243, 0.16, 3], [301, 0.12, 2.4], [389, 0.08, 1.8], [512, 0.05, 1.2]].forEach(([f, v, d]) => {
    const o = ac.createOscillator(), gn = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f * 1.012, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.6);
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v, t + 0.02); gn.gain.exponentialRampToValueAtTime(v * 0.6, t + 0.5); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(gn).connect(out); o.start(t); o.stop(t + d + 0.05);
  });
  // the mallet: a soft thud and a breath of noise that blooms, as a gong's shimmer does
  const n = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(), fl = ac.createBiquadFilter(), gn = ac.createGain();
  src.buffer = n; fl.type = 'bandpass'; fl.Q.value = 1.4; fl.frequency.setValueAtTime(400, t); fl.frequency.exponentialRampToValueAtTime(1800, t + 0.9);
  gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.12, t + 0.01); gn.gain.exponentialRampToValueAtTime(0.05, t + 0.15); gn.gain.linearRampToValueAtTime(0.07, t + 0.8); gn.gain.exponentialRampToValueAtTime(0.0001, t + 2);
  src.connect(fl).connect(gn).connect(out); src.start(t); src.stop(t + 2);
}

/* ---------- the gong, in the room's pixels: a brass disc on a dark wood stand, right of the screen ---------- */
const GX = 309, GY = 101, GR = 8;      // the disc's centre and radius; the stand's feet on the floor at y 128
const INK = '#141414';
q.hooks.seminarMid.push(t => {
  const a = now() - st.hitT, shiver = a < 2.5 && !G.calm ? Math.round(Math.sin(a * 40) * (2.5 - a) * 0.6) : 0;
  R(299, 129, 21, 1, 'rgba(20,20,20,0.25)');
  R(300, 84, 2, 45, INK); R(316, 84, 2, 45, INK); R(301, 84, 1, 45, '#5c3a22'); R(317, 84, 1, 45, '#5c3a22');   // the posts
  R(298, 82, 22, 3, INK); R(299, 83, 20, 1, '#7a4e2c');   // the crossbar
  R(297, 127, 8, 2, INK); R(313, 127, 8, 2, INK);   // the feet
  R(305, 85, 1, 6, '#3a2a1a'); R(312, 85, 1, 6, '#3a2a1a');   // the cords
  const cx = GX + shiver, cy = GY;
  G.disc(g, cx, cy, GR + 1, INK); G.disc(g, cx, cy, GR, '#b8862b'); G.disc(g, cx, cy, GR - 2, '#d6a440'); G.disc(g, cx, cy, 3, '#b8862b'); G.disc(g, cx, cy, 2, '#e9c46a');
  R(cx - 5, cy - 6, 3, 1, '#f3dc96'); R(cx - 6, cy - 5, 1, 2, '#f3dc96');   // the light on the brass
  // the mallet leans on the right post
  R(318, 104, 1, 22, '#7a4e2c'); R(317, 101, 3, 4, '#efe6cf');
  // ringing: the air shimmers
  if (a < 2.5 && !G.calm) for (let i = 0; i < 3; i++) { const r = GR + 3 + ((a * 14 + i * 4) % 12); if (Math.floor(a * 10 + i) % 2) { R(cx - r, cy, 1, 1, 'rgba(255,230,150,0.7)'); R(cx + r, cy - 1, 1, 1, 'rgba(255,230,150,0.7)'); R(cx, cy - r, 1, 1, 'rgba(255,230,150,0.7)'); } }
});
q.hooks.seminarSpots.push(() => {
  const out = [{ name: 'gong', r: [296, 80, 24, 50], walk: { x: 280, y: 134 }, def: 'use', on: {
    look: () => st.in ? q.say('you', 'The gong. It has done its job.') : q.say('you', 'The gong. That is how a seminar starts here.'),
    use: () => bang(), talk: () => bang(), open: () => bang(), pick: "It's bolted to the floor. Of course it is."
  } }];
  if (!st.in) return out;
  st.ghosts.forEach((gh, i) => { if (gh.a > 0.5 && !gh.leaving) out.push({ name: st.names[i] || 'ghost', r: [gh.x - 2, BACK_Y - 2, 20, 24], walk: { x: Math.max(40, Math.min(290, gh.x + 8)), y: 134 }, def: 'talk', on: { look: st.names[i] ? `The ghost of ${st.names[i]}. Listening.` : 'A ghost in the back row. Listening.', talk: () => aim(i), open: () => aim(i), use: () => aim(i) } }); });
  seated().forEach(p => out.push({ name: p.name, r: [p.x, 60, 28, 36], walk: { x: p.x + 14, y: 134 }, def: 'talk', on: { look: `${p.name}. Came for the gong.`, talk: () => aim(null) } }));
  return out;
});

/* ---------- the back row and the people who came ---------- */
const GHOST_TOP = ['.....wwwwww.....', '...wwwwwwwwww...', '..wwwwwwwwwwww..', '.wwwwwwwwwwwwws.', '.wwwwwwwwwwwwws.', 'wwwkkwwwwkkwwwss', 'wwwkkwwwwkkwwwss', 'wwwkkwwwwkkwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwkkwwwwwss', 'wwwwwwwkkwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss'];
const HEMS = [['wwwwwwwwwwwwwwss', 'www.wwww.wwww.ss', '.w...ww...ww...s'], ['wwwwwwwwwwwwwwss', 'w.wwww.wwww.wwss', '...ww...ww...ws.']];
const GPAL = { w: 'rgba(214,218,226,0.82)', s: 'rgba(160,166,180,0.82)', k: 'rgba(30,30,38,0.9)' };
const seatX = i => SEAT_X[i] + 6;
// each ghost comes in through the left wall to its seat, one after another, and leaves the same way
function stepGhosts() {
  const t = now();
  st.ghosts.forEach((gh, i) => {
    const target = gh.leaving ? -24 : seatX(i), k = Math.min(1, Math.max(0, (t - gh.t0) / 2.4));
    gh.x = Math.round(gh.from + (target - gh.from) * k);
    gh.a = gh.leaving ? 1 - k : Math.min(1, k * 1.5);
  });
  st.ghosts = st.ghosts.filter(gh => !(gh.leaving && gh.a <= 0));
}
q.hooks.seminarWall.push(t => {
  if (!st.ghosts.length) return;
  stepGhosts();
  const frame = G.calm ? 0 : Math.floor(t * 3) % 2;
  st.ghosts.forEach((gh, i) => {
    const bob = G.calm ? 0 : Math.round(Math.sin(t * 1.4 + i) * 1.5);
    g.save(); g.globalAlpha = Math.max(0, Math.min(1, gh.a)); G.sprite(g, GHOST_TOP.concat(HEMS[(frame + i) % 2]), GPAL, gh.x, BACK_Y + bob); g.restore();
    // the one you are talking to: a gold mark over its head
    if (st.to === i && st.in && gh.a > 0.5 && !gh.leaving) { const mx = gh.x + 5, my = BACK_Y + bob - 6; R(mx, my, 5, 1, '#e6b547'); R(mx + 1, my + 1, 3, 1, '#e6b547'); R(mx + 2, my + 2, 1, 1, '#e6b547'); }
  });
});
// who came, apart from you, in the order they arrived: a seat each
function seated() {
  if (st.gong && st.gong.band) return [];   // band: nobody sits at the table
  return st.people.filter(p => p.character !== me()).slice(0, SEAT_X.length).map((p, i) => ({ k: p.character, name: p.name, x: SEAT_X[i] }));
}
q.hooks.seminarBack.push(t => {
  if (!st.in) return;
  seated().forEach(p => {
    const talk = floats.some(f => f.who === p.k && t - f.t0 < f.dur) && (G.calm || Math.floor(t * 8) % 2 === 0);
    G.bust(lookOf(p.k), p.x, 66, { talk, look: Math.sign(S.x - p.x - 14), blink: !G.calm && (t + p.x) % 4.7 < 0.12 });
  });
});

/* ---------- the lines, floating over each speaker for a few seconds ---------- */
const css = document.createElement('style');
css.textContent = `
.gg-say { position: absolute; width: 36%; margin: 0; text-align: center; font-size: 3cqw; line-height: 1.08; letter-spacing: 0.02em; word-spacing: 0.06em; transform: translateY(-100%); pointer-events: none; text-wrap: balance; z-index: 4; }
.gg-panel { border-top-color: var(--gold); } .gg-panel .cl-gt { color: var(--gold); width: auto; min-width: var(--h); padding: 0 1.2cqw; white-space: nowrap; } .gg-panel input { caret-color: var(--gold); }
`;
document.head.appendChild(css);
let floats = [];   // { who, el, t0, dur }
function posOf(who) {
  if (/^g\d$/.test(who)) { const gh = st.ghosts[Number(who[1])]; return gh ? [gh.x + 8, BACK_Y - 2] : null; }
  if (who === me()) return [S.x, S.y - 80];
  const p = seated().find(s => s.k === who);
  return p ? [p.x + 14, 62] : null;
}
function float(who, text) {
  const at = posOf(who); if (!at) return;
  floats.filter(f => f.who === who).forEach(f => f.el.remove());
  floats = floats.filter(f => f.who !== who);
  const el = document.createElement('p'); el.className = 'gg-say outlined'; el.textContent = text;
  el.style.color = /^g\d$/.test(who) ? '#d6dae2' : colorOf(who);
  stage.appendChild(el);
  floats.push({ who, el, t0: now(), dur: Math.min(12, Math.max(4, 1.5 + text.length * 0.07)) });
  placeFloats();
}
function placeFloats() {
  const t = now();
  floats = floats.filter(f => { if (t - f.t0 < f.dur && st.in) return true; f.el.remove(); return false; });
  const sw = stage.clientWidth, sh = stage.clientHeight, placed = [];
  // the newest line sits by its speaker; an older one in its way moves up above it, or goes
  floats.slice().sort((a, b) => b.t0 - a.t0).forEach(f => {
    const p = posOf(f.who); if (!p) { f.el.style.opacity = '0'; return; }
    // on a phone held upright the picture is a window at the top of the stage, twice the size (phone.js)
    const V = window.questView, tall = !!(V && V.tall), w = (tall ? 0.6 : 0.36) * sw, h = f.el.offsetHeight;
    const left = tall ? Math.max(0.02 * sw, Math.min(0.98 * sw - w, V.sx(p[0]) - w / 2)) : Math.max(0.01, Math.min(0.63, p[0] / G.W - 0.18)) * sw;
    // a long line grows upward from the head (top is its bottom edge, the text is translated up)
    let bottom = Math.max(h + 4, tall ? V.sy(p[1] + G.OY) : (p[1] + G.OY) / G.FH * sh);
    for (let moved = true, n = 0; moved && n < 6; n++) {
      moved = false;
      for (const o of placed) if (left < o.left + o.w && o.left < left + w && bottom - h < o.bottom && o.bottom - o.h < bottom) { bottom = o.bottom - o.h - 4; moved = true; }
    }
    f.el.style.opacity = bottom - h < 0 ? '0' : '1';
    f.el.style.left = left + 'px'; f.el.style.top = bottom + 'px';
    placed.push({ left, w, h, bottom });
  });
  requestAnimationFrame(placeFloats);
}

/* ---------- the one line to type on ---------- */
let panel = null;
// who the line is to: a ghost's seat, or null for the room
const lineHint = () => st.to !== null ? `say something to ${nameOf(st.to)}` : st.gong && st.gong.ghosts ? 'say something to the room. the ghosts are listening.' : 'say something to the room';
function aim(i) {
  if (!st.in) return;
  st.to = i !== null && st.ghosts[i] ? i : null;
  openLine();
  if (!panel) return;
  panel.querySelector('.cl-gt').textContent = st.to !== null ? nameOf(st.to).split(' ').pop() + ' >' : '>';
  const inp = panel.querySelector('input'); inp.placeholder = lineHint(); inp.setAttribute('aria-label', st.to !== null ? `Say something to the ghost of ${nameOf(st.to)}` : 'Say something to the room');
}
function openLine() {
  if (!st.in) return;
  if (panel) { panel.querySelector('input').focus(); return; }
  panel = document.createElement('div'); panel.className = 'cl-panel gg-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Talk to the room');
  panel.innerHTML = '<form><span class="cl-gt" aria-hidden="true">&gt;</span><input type="text" maxlength="200" autocomplete="off" spellcheck="false" aria-label="Say something to the room"><button class="cl-x" type="button" aria-label="Stop typing">esc</button></form>';
  stage.appendChild(panel);
  ['pointerdown', 'pointerup', 'click', 'contextmenu', 'keyup', 'wheel', 'mousemove'].forEach(ev => panel.addEventListener(ev, e => e.stopPropagation()));
  const inp = panel.querySelector('input');
  inp.placeholder = lineHint();
  if (st.to !== null) panel.querySelector('.cl-gt').textContent = nameOf(st.to).split(' ').pop() + ' >';
  panel.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return; inp.value = ''; inp.placeholder = st.to !== null ? lineHint() : ''; send(v); });
  panel.querySelector('.cl-x').addEventListener('click', closeLine);
  panel.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') closeLine(); });
  setTimeout(() => inp.focus(), 30);
}
function closeLine() { if (!panel) return; panel.remove(); panel = null; const cv = document.getElementById('cv'); cv && cv.focus && cv.focus(); }
q.hooks.keyBlock.push(e => { if (!panel) return false; if (e.key === 'Escape') closeLine(); return true; });
async function send(text) {
  float(me(), text);
  const recent = st.recent.slice(-8);
  remember(me(), text);
  try {
    const r = await fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'say', text, recent, to: st.to }) });
    const d = await r.json().catch(() => ({}));
    if (d.id) st.mine.add(d.id);
    if (r.status === 404) end();
  } catch (e) {}
}
// what the ghosts are shown of the conversation: the last few lines on this screen, never stored
function remember(who, text) {
  const p = st.people.find(x => x.character === who);
  st.recent.push({ who: /^g\d$/.test(who) ? who : (p ? p.name : (who === me() && q.me ? q.me.name.split(' ')[0] : who)), text });
  if (st.recent.length > 8) st.recent.shift();
}

/* ---------- in the room ---------- */
function begin(gong, rang) {
  st.in = true; st.gong = gong; st.live = gong; S.sem.gong = gong; st.after = 0; st.recent = []; st.mine = new Set(); st.people = []; st.to = null; st.names = [];
  // the room goes quiet: the seminar stops, its people leave the table to whoever came
  for (const k of q.seminar.cast()) S.sem.gone.add(k);
  if (window.questMusic && window.questMusic.playing()) window.questMusic.stop();
  st.ghosts = [];
  if (gong.band && window.questBand) { poll(); window.questBand.start(gong, rang); return; }   // band: no back row, no line to type on
  for (let i = 0; i < (gong.ghosts || 0); i++) st.ghosts.push({ from: -24 - i * 6, t0: now() + (rang ? 1.6 : 0) + i * 0.7, x: -24, a: 0 });
  poll();
  openLine();
}
function end() {
  if (!st.in) return;
  st.in = false; st.gong = null; st.live = null; S.sem.gong = null; st.people = []; st.recent = []; st.to = null;
  closeLine();
  if (window.questBand) window.questBand.stop();   // band: the theme comes back with the lights
  const t = now(); st.ghosts.forEach((gh, i) => { gh.from = gh.x; gh.t0 = t + i * 0.3; gh.leaving = true; });
  floats.forEach(f => f.el.remove()); floats = [];
  if (window.questMusic && !window.questMusic.playing() && S.started) window.questMusic.play();
}
async function poll() {
  if (!st.in || st.polling) return;
  st.polling = true;
  try {
    const r = await fetch(`${API}?after=${st.after}`, { credentials: 'same-origin', cache: 'no-store' });
    const d = await r.json().catch(() => null);
    if (r.ok && d) {
      if (!d.gong) {
        if (st.in && S.scene === 'room' && S.room === 'seminar') { end(); q.run(() => q.say('you', 'Quiet again.')); }
        else end();
      } else {
        st.gong = d.gong; st.people = d.people || []; if (d.names) st.names = d.names;
        for (const l of d.lines || []) {
          st.after = Math.max(st.after, l.id);
          if (l.who === me() && l.kind === 'person') continue;   // already floating
          float(l.who, l.text); remember(l.who, l.text);
          if (l.kind === 'ghost' && q.SFX && q.SFX.pick) q.SFX.pick();
        }
      }
    }
  } catch (e) {}
  st.polling = false;
}
setInterval(() => {
  if (!st.in) return;
  if (S.scene !== 'room' || S.room !== 'seminar') {
    // left the room: the server is told, and the ringer leaving ends the gong
    fetch(API, { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'leave' }) }).catch(() => {});
    st.in = false; st.gong = null; S.sem.gong = null; st.ghosts = []; st.people = []; st.recent = []; st.to = null; closeLine();
    if (window.questBand) window.questBand.stop();
    if (window.questTicker && window.questTicker.poll) setTimeout(window.questTicker.poll, 500);
    return;
  }
  poll();
}, POLL_MS);
window.addEventListener('pagehide', () => { if (st.in) fetch(API, { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'leave' }) }).catch(() => {}); });

/* ---------- the bang ---------- */
async function bang() {
  if (st.in) { if (st.gong && st.gong.band) await q.say('you', 'The band has it from here.'); else aim(null); return; }
  if (!q.me) { await q.say('you', 'I should sign in before I start anything.'); return; }
  await q.walkTo([{ x: 280, y: 134 }]); S.face = 1;
  // band: a revived ghost starts a band; band.js asks what it plays and what kind of music
  const band = q.me.kind === 'ghost' && window.questBand ? await window.questBand.ask() : null;
  if (q.me.kind === 'ghost' && window.questBand && !band) return;
  let d = null;
  try { const r = await fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ action: 'ring' }, band || {})) }); d = await r.json().catch(() => ({})); }
  catch (e) { d = {}; }
  if (!d || !d.gong) { await q.say('you', (d && d.say) || 'The mallet slips. Nothing.'); return; }
  st.hitT = now(); gongSound();
  begin(d.gong, true); if (d.names) st.names = d.names;
  if (window.questTicker && window.questTicker.poll) setTimeout(window.questTicker.poll, 400);
}

/* ---------- walking in while it rings ---------- */
// the wire tells every game (ticker.js dispatches semibart:gong with the live gong or null)
window.addEventListener('semibart:gong', e => {
  const gong = e.detail || null;
  st.live = gong; if (!st.in) S.sem.gong = gong;
  // band: one that starts while this game stands in the seminar room plays here too (the feed has no players)
  if (gong && gong.band && !st.in && S.started && S.scene === 'room' && S.room === 'seminar')
    fetch(API, { credentials: 'same-origin', cache: 'no-store' }).then(r => r.json()).then(d => { if (d && d.gong && !st.in && S.scene === 'room' && S.room === 'seminar') { begin(d.gong, false); st.people = d.people || []; } }).catch(() => {});
});
q.hooks.seminarEnter.push(() => {
  if (!q.me) return null;
  return fetch(API, { credentials: 'same-origin', cache: 'no-store' }).then(r => r.json()).then(d => {
    if (!d || !d.gong) { st.live = null; S.sem.gong = null; return null; }
    const takeover = async () => { begin(d.gong, false); st.people = d.people || []; if (d.names) st.names = d.names; };
    takeover.first = true;
    return takeover;
  }).catch(() => null);
});
// the control on the wire: straight into the seminar room, from wherever you are
function go() {
  if (!S.started || !st.live) return;
  if (S.scene === 'room' && S.room === 'seminar') return;
  if (q.abort) q.abort();
  if (S.seated && q.standUp) q.standUp();
  S.sem.gong = st.live;
  q.run(q.enterSeminar);
}

window.questGong = { go, st, bang, aim, openLine, closeLine, live: () => st.live };
})();
