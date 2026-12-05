/* CASBS Quest: a live ghost leans on one thing in its old study (2026-12-05; SOCIAL.md "A ghost leans").

   Bart: "A ghost can cause trouble in their study: they can click on items and that moves them slightly
   out of place ... We don't want to fat finger this too easily ... we don't want MASSIVE MESSES just
   'something's a little off'."

   What it is. Signed in as a live ghost, in the study that was yours: click a thing, hear its usual line,
   and one quiet control appears under it, "Lean on it". Press that and the thing gives by a pixel or two,
   for everyone, at once. One lean a day per ghost; one thing off per study (a new lean replaces the old);
   always the same small amount. The fellow whose study it is sees nothing announced: the thing is a little
   off. A click on it says so and puts it back. Left alone it rights itself after two days (the server).

   How it is drawn. The room's own drawing is never touched (no Claude, no new room version). After the
   room and its desk are drawn and before whoever is walking in it, this file copies the thing's rectangle
   off the picture and puts it back in three bands, each a pixel further over: a thing on the wall tilts
   (one end up, the other down), a thing lower down leans (the top goes, the foot stays). So it works on
   anything, the game's own furniture and what a fellow had Claude draw, without knowing what is behind it.
   Only a thing that stands nearly clear of every other thing can be leaned on, so little else is taken along.

   State: `off` (room -> { thing, r, dir }) rides on the rooms poll every open game already makes
   (rooms.js hands it over in a 'quest:off' event). POST /api/semibart/lean { room, thing, r } leans,
   { room, right: 1 } puts it back (src/lib/semibart/lean.ts). */
(function () {
'use strict';
const q = window.quest;
if (!q || !q.hooks || !q.gfx) return;
const S = q.S, { g, cv, OY, W, H } = q.gfx;
const API = '/api/semibart/lean';
let off = {};          // room -> { thing, r: [x, y, w, h], dir: 1 | -1 }
let spent = false;     // this ghost has had its lean for today
const moved = {};      // room -> when the thing last changed here, for the two steps of the move

const sameR = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 4 && a.every((v, i) => v === b[i]);
const overlap = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
const roomOfMe = () => { const u = q.me; if (!u) return null; return u.study === '16' ? 'bart' : Object.keys(q.PEOPLE).find(k => String(q.PEOPLE[k].n) === u.study) || null; };
const ghostHere = room => !!q.me && q.me.kind === 'ghost' && roomOfMe() === room;
const mineHere = room => !!q.me && q.me.kind !== 'ghost' && q.occupants(room).includes(q.me.character);

/* ---------- which things give ---------- */
// The game's own furniture and what room code declares (rooms.js marks those `rider`). Never a person, the
// door or the window, never a thing so large that a pixel of it is a mess, and never one a person sits in
// front of (the copy would take a slice of them along).
const NEVER = new Set(['door', 'window', 'my chair', 'me']);
function baseNames(room) { return new Set(((q.PEOPLE[room] && q.PEOPLE[room].spots) || q.ROOM || []).map(h => h.name)); }
function gives(h, all, base) {
  if (!h || h.who || NEVER.has(h.name) || !(h.rider || base.has(h.name))) return false;
  const [x, y, w, hh] = h.r;
  if (w < 5 || hh < 5 || w > 110 || hh > 96 || w * hh > 5200 || x < 2 || y < 2 || x + w > W - 2 || y + hh > H - 2) return false;
  // and only a thing that stands nearly clear of the others: whatever shares its rectangle is taken along
  // (seen on Dec 5: a leaning monstera tore the frame of the picture behind it). A sliver in common is fine.
  let shared = 0;
  for (const o of all) {
    if (o.name === h.name && sameR(o.r, h.r)) continue;
    const ox = Math.min(x + w, o.r[0] + o.r[2]) - Math.max(x, o.r[0]), oy = Math.min(y + hh, o.r[1] + o.r[3]) - Math.max(y, o.r[1]);
    if (ox <= 0 || oy <= 0) continue;
    if (o.who) return false;
    shared += ox * oy;
  }
  return shared <= w * hh * 0.15;
}
// On the upper wall a thing tilts (its ends go up and down, so the wall's own level lines are not crossed);
// anywhere lower it leans sideways, which leaves the skirting and the floor line whole.
const WALL_FOOT = 74;
const tilts = r => r[1] + r[3] <= WALL_FOOT && r[2] >= r[3] * 0.6;

/* ---------- the picture ---------- */
const buf = document.createElement('canvas'), bg = buf.getContext('2d');
function lean(r, dir, step) {
  const [x, y, w, h] = r, wide = tilts(r);
  buf.width = w; buf.height = h;
  bg.drawImage(cv, x, y + OY, w, h, 0, 0, w, h);
  for (let i = 0; i < 3; i++) {
    // wide: -1, 0, +1 down its length (a tilt). tall: 2, 1, 0 from the top (a lean; the foot stays put).
    const full = wide ? (i - 1) * dir : (2 - i) * dir, d = step ? full : Math.sign(full) * Math.min(1, Math.abs(full)) * (wide ? 0 : 1);
    if (!d) continue;
    if (wide) { const a = Math.round(i * w / 3), n = Math.round((i + 1) * w / 3) - a; g.drawImage(buf, a, 0, n, h, x + a, y + d, n, h); }
    else { const a = Math.round(i * h / 3), n = Math.round((i + 1) * h / 3) - a; g.drawImage(buf, 0, a, w, n, x + d, y + a, w, n); }
  }
}
// is the thing still there, where it was leaned on? (a fellow may have redone the room since.) Asked twice a second.
let seen = { key: '', at: 0, yes: false };
function stillThere(room, o) {
  const key = room + '|' + o.thing + '|' + o.r.join(','), now = performance.now();
  if (seen.key !== key || now - seen.at > 500) seen = { key, at: now, yes: q.hot().some(h => h.name === o.thing && sameR(h.r, o.r)) };
  return seen.yes;
}
q.hooks.roomMid.push(room => {
  const o = off[room];
  if (!o || !stillThere(room, o)) return;
  const since = performance.now() - (moved[room] || 0);
  lean(o.r, o.dir, q.gfx.calm || since > 140);
});

/* ---------- state from the server ---------- */
function setOff(next) {
  const was = off; off = {};
  Object.keys(next || {}).forEach(room => { const o = next[room];
    if (!o || typeof o.thing !== 'string' || !sameR(o.r, o.r) || !o.r.every(n => Number.isFinite(n))) return;
    off[room] = { thing: o.thing, r: o.r.map(Math.round), dir: o.dir === -1 ? -1 : 1 };
    if (!was[room] || was[room].thing !== o.thing || !sameR(was[room].r, off[room].r)) moved[room] = performance.now(); });
}
let holdUntil = 0;   // just after this tab changed something, the poll's two-second-old answer is not let to undo it
window.addEventListener('quest:off', e => { if (performance.now() > holdUntil) setOff(e.detail || {}); });
async function post(body) {
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    let d = {}; try { d = await r.json(); } catch (e) {}
    return { ok: r.ok, status: r.status, d };
  } catch (e) { return { ok: false, status: 0, d: {} }; }
}

/* ---------- the control ---------- */
const choicesEl = document.getElementById('choices');
let offered = null;
function withdraw() { if (!offered) return; offered = null; if (choicesEl && !S.choices) { choicesEl.hidden = true; choicesEl.innerHTML = ''; } }
function offer(room, h) {
  if (!choicesEl || S.choices || spent || S.scene !== 'room' || S.room !== room) return;
  const o = off[room]; if (o && o.thing === h.name && sameR(o.r, h.r)) return;
  choicesEl.innerHTML = '';
  const b = document.createElement('button'); b.type = 'button'; b.className = 'choice outlined'; b.textContent = 'Lean on it';
  b.addEventListener('click', e => { e.stopPropagation(); withdraw(); q.SFX.pick(); q.run(() => leanOn(room, h)); });
  choicesEl.appendChild(b); choicesEl.hidden = false; offered = h;
}
// the control goes the moment anything else is clicked, typed or walked to
cv.addEventListener('pointerdown', withdraw, true);
window.addEventListener('keydown', e => { if (e.key === 'Escape') withdraw(); }, true);
q.hooks.abort.push(withdraw);
setInterval(() => { if (offered && (S.scene !== 'room' || !ghostHere(S.room))) withdraw(); }, 500);

async function leanOn(room, h) {
  const r = await post({ room, thing: h.name, r: h.r });
  if (r.ok && r.d.off) {
    holdUntil = performance.now() + 7000; setOff(Object.assign({}, off, { [room]: r.d.off })); spent = true;
    q.SFX.creak();
    await q.wait(0.5);
    await q.say('you', 'It gives, a little. That is all a ghost can manage in a day.');
  } else if (r.status === 429) { spent = true; await q.say('you', r.d.say || 'Nothing. One lean a day is all a ghost has.'); }
  else await q.say('you', r.d.say || 'Nothing. It stays where it is.');
}
async function putBack(room) {
  await q.say('you', 'This is not how I left it.');
  const o = off[room]; if (!o) return;
  holdUntil = performance.now() + 7000; const next = Object.assign({}, off); delete next[room]; setOff(next);
  q.SFX.step(true);
  post({ room, right: 1 });
}

/* ---------- the clicks ---------- */
// For a ghost in its old study, and for a fellow in a study where something is off, this hands back the
// room's whole list of things in its own order with the ones that matter wrapped, ahead of the list itself:
// the first match wins a click, so what is in front stays in front.
const perform = async r => { if (typeof r === 'function') await r(); else if (typeof r === 'string') await q.say('you', r); else if (Array.isArray(r)) for (const l of r) await q.say(l[0], l[1]); };
let inside = false;
q.hooks.roomSpots.unshift(room => {
  if (inside || !q.me) return [];
  const ghost = ghostHere(room), o = off[room], mine = !!o && mineHere(room);
  if (!ghost && !mine) return [];
  let all; inside = true; try { all = q.hot(); } finally { inside = false; }
  const base = baseNames(room);
  return all.map(h => {
    if (mine && h.name === o.thing && sameR(h.r, o.r)) {
      const on = {}; Object.keys(h.on).concat(h.def).forEach(v => { on[v] = () => putBack(room); });
      return Object.assign({}, h, { on, href: undefined });
    }
    if (ghost && !spent && gives(h, all, base)) {
      const on = {}; Object.keys(h.on).forEach(v => { on[v] = async () => { await perform(h.on[v]); offer(room, h); }; });
      return Object.assign({}, h, { on });
    }
    return h;
  });
});

window.questLean = { set: setOff, state: () => off, offered: () => !!offered, gives: room => { let all; inside = true; try { all = q.hot(); } finally { inside = false; } const base = baseNames(room); return all.filter(h => gives(h, all, base)).map(h => ({ name: h.name, r: h.r })); } };
})();
