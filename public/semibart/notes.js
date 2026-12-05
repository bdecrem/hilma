/* CASBS Quest sticky notes (2026-11-12). Rides on the game through window.quest.
   - Every desk has a pad of sticky notes and a pen. Click it in someone's study to leave them a
     note (140 characters); it is pinned to the message board on their wall, where anyone who
     walks in can read it. In a shared study you choose who it is for, and the room has one board. A live ghost of the study is one of the choices; its note goes on its own board.
     A room whose code takes the board down ('board') gets the old way: notes on the desk.
   - The pad and pen are the one thing on a desk that does something, so they are drawn to say
     so: an ink outline, a pen in the game's orange, and a small twinkle every few seconds.
   - Click a note to read the desk close up: every note, who left it, when. Its reader, its
     author and an admin can peel one off.
   - New notes on your own desk wiggle until you have read them, and the ticker tells you.
   Server: src/lib/semibart/social.ts behind /api/semibart/desk. This file also loads the two
   other social files (ticker.js, claude.js, books.js, flamewar.js, ghosts.js, gong.js, board.js, lean.js, wardrobe.js, band.js), so index.html needs one script tag for all of them. */
(() => {
'use strict';
const q = window.quest;
if (!q || !q.hooks || !q.gfx) return;
const G = q.gfx, g = G.g, S = q.S, rect = (x, y, w, h, c) => G.rect(g, x, y, w, h, c);
const API = '/api/semibart/desk';
const stage = document.getElementById('stage');
const base = (document.currentScript && document.currentScript.src || '/semibart/notes.js').replace(/[^/]*$/, '');
['ticker.js', 'claude.js', 'books.js', 'flamewar.js', 'ghosts.js', 'gong.js', 'board.js', 'lean.js', 'wardrobe.js', 'band.js'].forEach(f => { const s = document.createElement('script'); s.src = base + f; s.async = false; document.body.appendChild(s); });

const INK = '#141414';
const PAPER = {
  yellow: { f: '#ffe566', s: '#d9b93a', i: '#8a7420' }, pink: { f: '#ff9ccf', s: '#d9709f', i: '#8a3560' },
  blue: { f: '#9fd8ff', s: '#6aa9d6', i: '#2f5f86' }, green: { f: '#b6f2a0', s: '#7fc46a', i: '#3b7a2c' },
  // a note a live ghost wrote (2026-12-05, Bart: "When a ghost leaves a note somewhere, it should look special.
  // A different background color and/or decoration to the note, when you see it from afar and when you read
  // it."): a scrap of the sheet. Pale, violet ink, and its bottom edge is the sheet's own scalloped hem.
  // The colour the ghost picked is not used; what marks the note is who wrote it (the server's `from.ghost`).
  ghost: { f: '#edeaf8', s: '#c6c0de', i: '#6c6690' }
};
const byGhost = n => !!(n && n.from && n.from.ghost);
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sceneOf = room => room === 'bart' ? 'bart' : q.PEOPLE[room] ? q.PEOPLE[room].scene : null;
const GNAMES = {};   // live ghosts (2026-12-04): character -> full name, from the boards loaded
const nameOf = c => GNAMES[c] ? GNAMES[c] : c === 'bart' ? 'Bart' : q.PEOPLE[c] ? q.PEOPLE[c].name : q.FELLOWS[c] ? q.FELLOWS[c].name : c;
const mine = room => !!(q.me && q.occupants(room).includes(q.me.character));
function ago(iso) {
  const m = Math.max(0, (Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return Math.floor(m) + ' min ago';
  if (m < 60 * 24) return Math.floor(m / 60) + ' h ago';
  const d = Math.floor(m / 1440); return d === 1 ? 'yesterday' : d + ' days ago';
}

/* ---------- where things go, per kind of room (room coordinates) ----------
   A note is 9 x 9. Desk rooms: the front panel is x 151-260, y 101-122, two rows of nine
   (pitch 11, from x 156: 156 + 8 * 11 + 9 = 253). Bart's panel has a drawer at x 226-255, so
   six across. The reading room has no desk: notes go on the arms and back of the chair and one
   on the lampshade. At the standing desk they hang off the front edge, either side of the legs. */
function grid(x0, cols, ys) { const out = []; ys.forEach(y => { for (let i = 0; i < cols; i++) out.push([x0 + i * 11, y]); }); return out; }
const PLACES = {
  desk: { pad: [250, 92], slots: grid(156, 9, [103, 113]) },
  bart: { pad: [156, 92], slots: grid(156, 6, [103, 113]) },
  read: { pad: [214, 79], slots: [[149, 86], [214, 86], [149, 98], [214, 98], [158, 55], [205, 55], [241, 48]] },
  stand: { pad: [159, 77], slots: [[146, 86], [157, 86], [168, 86], [207, 86], [218, 86], [229, 86], [238, 86]] }
};
// When the room's own code has hidden the desk (or the reading chair) and its board, the notes go on
// the wall under the window: two rows of six from x 50, the pad on the sill.
const WALL = { pad: [48, 69], slots: grid(50, 6, [78, 89]) };
/* The message board (2026-11-13): every study has one on the wall, and the notes people leave are
   pinned to it; the pad stays on the desk. A board is a frame, x, y, w, h in room coordinates:
   a walnut frame 2 wide, a bevel, cork inside. Where it hangs, per kind of room, clear of heads,
   monitors and the room's own things (src/lib/semibart/room-agent.ts repeats these numbers for
   the decorator; change both):
   - desk: centred over the occupant's head (x 172-205, top y 56), bottom at y 45: four notes
     across, two down, and a stack when there are more. A board is a thing on the wall, not a
     billboard: at 76 x 44 it was the biggest, brightest thing in every room (2026-11-13).
   - read: over the armchair (x 146-225, top y 50), the same size.
   - stand: the wall behind the standing desk is all monitors, so the board hangs low under the
     window sill (x 44-105, y 77-102), five across and two down.
   - duo: above the second desk, right of the bookshelf; Ian's map is there, so his is narrower, at
     the far right. Study 27 (trio) keeps the board it had between the poster and the arcade
     cabinet. Bart's is painted into his room (BOARD below) and has no frame of its own here.
   A room's code can take the board down ('board'); its notes then go back on the desk. */
const BOARD_AT = { desk: [160, 12, 57, 34], read: [157, 8, 57, 34], stand: [44, 76, 62, 26], duo: [236, 10, 57, 34] };
// the note grid inside a frame: cork is the frame less 3 on each side; notes are 9 wide on an 11 pitch,
// centred, with a pixel more room on top for the pins
function slotsIn([x, y, w, h]) {
  const cw = w - 6, ch = h - 6, cols = Math.floor((cw - 2) / 11), rows = Math.floor((ch - 3) / 11);
  const x0 = x + 3 + Math.floor((cw - (cols * 11 - 2)) / 2), y0 = y + 4 + Math.floor((ch - 1 - (rows * 11 - 2)) / 2);
  return grid(x0, cols, Array.from({ length: rows }, (_, i) => y0 + i * 11));
}
// Bart's study has a pinboard painted on the wall (index.html, x 155-194, y 12-49; cork x 157-192,
// y 14-47): his notes are pinned there, three across (159 + 2 * 11 + 9 = 190) and three down
// (15 + 2 * 11 + 9 = 46). If his room's code hides the wall things ('extras'), the notes go back to the desk.
const BOARD = grid(159, 3, [15, 26, 37]);
const LOOK = ['The message board. Notes go up. Nobody takes them down.', 'The message board. The oldest network in the building.', 'A cork board. Everything on it is urgent, once.'];
const boardFor = frame => ({ frame, slots: slotsIn(frame) });
const BOARDS = {
  bart: { slots: BOARD },
  kevin: { frame: [128, 8, 38, 28], slots: grid(131, 3, [11, 22]), look: 'The message board. The oldest network in the room.' },
  ian: boardFor([268, 8, 46, 40]),
  // Inbal's study is a rat palace on the left; her board hangs upper right, over the monitor, to balance it
  inbal: boardFor([200, 14, 57, 34])
};
function boardOf(room) {
  if (BOARDS[room]) return BOARDS[room];
  const p = q.PEOPLE[room], at = p && BOARD_AT[p.plan ? 'duo' : p.scene];
  return at ? (BOARDS[room] = boardFor(at)) : null;
}
function placeOf(room) {
  const sc = sceneOf(room); if (!PLACES[sc]) return null;
  const gone = window.questRooms && typeof window.questRooms.hidden === 'function' ? window.questRooms.hidden(room) || [] : [];
  const p = gone.includes(sc === 'read' ? 'chair' : 'desk') ? WALL : PLACES[sc];
  const bd = boardOf(room);
  return bd && !gone.includes('board') && !(room === 'bart' && gone.includes('extras')) ? { pad: p.pad, slots: bd.slots, board: bd } : p;
}
/** Where a room's notes are kept, as a word: 'board' (Bart's: 'pinboard'), or 'desk' when the room has taken its board down. */
const spotOf = room => { const p = placeOf(room); return p && p.board ? (room === 'bart' ? 'pinboard' : 'board') : 'desk'; };

/* ---------- the notes of the room you are in ---------- */
const desks = {};   // room -> { notes: [...], at: ms, loading }
let dropped = null; // { id, t0 } a note that was just stuck on, for its little drop
async function load(room, force) {
  const d = desks[room] || (desks[room] = { notes: [], at: 0, loading: false });
  if (d.loading || (!force && Date.now() - d.at < 15000)) return d;
  d.loading = true;
  try {
    const r = await fetch(API + '?room=' + encodeURIComponent(room), { credentials: 'same-origin' });
    if (r.ok) { const b = await r.json(); d.notes = b.notes || []; d.ghosts = b.ghosts || []; d.ghosts.forEach(gb => { GNAMES[gb.character] = gb.name; }); d.at = Date.now(); }
  } catch (e) {}
  d.loading = false;
  return d;
}
const notesIn = room => (desks[room] ? desks[room].notes : []);
// A shared study with a desk per person (quest.desks, from the rooms layer) gets one group per
// desk: that person's notes on their own front panel, and a pad on their desk top. Everywhere
// else there is one group for the room.
function groupsOf(room) {
  const p = placeOf(room); if (!p) return [];
  const ds = p !== WALL && typeof q.desks === 'function' ? q.desks(room) || [] : [];
  if (ds.length < 2) return [{ to: null, pad: p.pad, slots: p.slots, onBoard: !!p.board }];
  if (p.board) return [{ to: null, pad: null, slots: p.slots, onBoard: true }].concat(ds.map(d => ({ to: d.slug, pad: [d.x + 3, d.top - 3], slots: [], padOnly: true })));
  return ds.map(d => {
    // The bottom row is clear; the top row shares the panel with the desk's name plate, so notes
    // go to either side of it. The bottom row fills first.
    const [px, py, pw] = d.panel, cols = Math.max(1, Math.floor((pw - 6) / 11)), x0 = px + 3 + Math.floor((pw - 6 - (cols * 11 - 2)) / 2);
    const beside = grid(x0, cols, [py + 2]).filter(([x]) => !d.plate || x + 9 <= d.plate[0] - 1 || x >= d.plate[0] + d.plate[2] + 1);
    return { to: d.slug, pad: [d.x + 3, d.top - 3], slots: grid(x0, cols, [py + 12]).concat(beside) };
  });
}
// What is on show: per group the newest notes that fit, oldest first so a note keeps its place;
// when there are more than fit, the last place is a stack.
function layout(room) {
  const all = notesIn(room);
  return groupsOf(room).map(gr => {
    const mine = gr.padOnly ? [] : gr.to ? all.filter(n => n.to.character === gr.to) : all;
    const keep = mine.length <= gr.slots.length ? mine : mine.slice(mine.length - (gr.slots.length - 1));
    return { to: gr.to, pad: gr.pad, onBoard: !!gr.onBoard, items: keep.map((n, i) => ({ n, x: gr.slots[i][0], y: gr.slots[i][1] })), more: mine.length - keep.length, last: gr.slots[gr.slots.length - 1] };
  });
}
function shown(room) { const L = layout(room); return { notes: [].concat(...L.map(gr => gr.items.map(it => it.n))), more: L.reduce((a, gr) => a + gr.more, 0) }; }
const seenKey = () => 'sb-notes-seen-' + (q.me ? q.me.character : '');
function seenAt() { try { return localStorage.getItem(seenKey()) || ''; } catch (e) { return ''; } }
function markSeen() { try { localStorage.setItem(seenKey(), new Date().toISOString()); } catch (e) {} }
const fresh = n => !!(q.me && n.to.character === q.me.character && n.from.character !== q.me.character && n.created_at > seenAt());

/* ---------- drawing ---------- */
function drawNote(n, x, y, t, pinned) {
  const c = byGhost(n) ? PAPER.ghost : PAPER[n.color] || PAPER.yellow, h = hash(n.id);
  x += (h % 3) - 1; y += ((h >> 3) % 2);
  if (byGhost(n)) {
    // 9 x 9 like any note: seven rows of sheet, then the hem in three scallops; two short lines in violet
    if (dropped && dropped.id === n.id) { const k = (performance.now() - dropped.t0) / 260; if (k < 1 && !G.calm) y -= Math.round((1 - k) * (1 - k) * 14); else if (k >= 1) dropped = null; }
    if (!G.calm && Math.floor(t * 1.1 + (h % 7)) % 4 === 0) y -= 1;   // it hangs a little loose
    rect(x + 1, y + 1, 9, 7, 'rgba(20,20,20,0.3)');
    rect(x, y, 9, 7, c.f); rect(x, y, 9, 1, '#ffffff');
    [0, 3, 6].forEach(i => { rect(x + i, y + 7, 3, 1, c.f); rect(x + i + 1, y + 8, 1, 1, c.f); rect(x + i, y + 8, 1, 1, c.s); });
    rect(x + 1, y + 2, 5 + ((h >> 5) % 2), 1, c.i); rect(x + 1, y + 4, 3 + ((h >> 8) % 4), 1, c.i);
    if (pinned) pin(x + 4, y, '#b9b2d8');
    if (fresh(n)) { rect(x + 6, y - 1, 3, 3, INK); rect(x + 7, y, 1, 1, '#ff5a1f'); }
    return;
  }
  if (dropped && dropped.id === n.id) { const k = (performance.now() - dropped.t0) / 260; if (k < 1 && !G.calm) y -= Math.round((1 - k) * (1 - k) * 14); else if (k >= 1) dropped = null; }
  if (fresh(n) && !G.calm && Math.floor(t * 6) % 6 < 2) x += Math.floor(t * 12) % 2 ? 1 : -1;
  rect(x + 1, y + 1, 9, 9, 'rgba(20,20,20,0.35)');
  rect(x, y, 9, 9, c.f); rect(x, y, 9, 2, c.s);
  rect(x + 7, y + 7, 2, 2, c.s);
  for (let i = 0; i < 3; i++) rect(x + 1, y + 3 + i * 2, 3 + ((h >> (5 + i * 3)) % 5), 1, c.i);
  if (pinned) pin(x + 4, y, PINS[(h >> 9) % PINS.length]);
  if (fresh(n)) { rect(x + 6, y - 1, 3, 3, INK); rect(x + 7, y, 1, 1, '#ff5a1f'); }
}
// The pad and pen, x, y = the pad's top-left. Everything else on a desk is scenery; this is a
// control, so it gets what the game gives things you can use: a full ink outline (pad 11 x 5,
// pen 3 thick), the pen in the interface's orange, and a twinkle at the pen's cap for 0.45 s
// every 3.6 s (three stepped frames; a still spark when motion is reduced). Each pad twinkles
// at its own moment, so a shared study does not blink in unison.
function drawPad(x, y, t) {
  rect(x - 1, y - 1, 11, 5, INK);
  rect(x, y, 9, 3, '#ffe566'); rect(x, y, 9, 1, '#fff3a6'); rect(x, y + 2, 9, 1, '#d9b93a');
  const pen = i => [x + 2 + i, y - 5 + Math.round(i * 0.67)];
  for (let i = 0; i < 7; i++) { const [px, py] = pen(i); rect(px - 1, py - 1, 3, 3, INK); }
  for (let i = 0; i < 7; i++) { const [px, py] = pen(i); rect(px, py, 1, 1, i === 0 ? '#fff7e6' : i === 6 ? '#ffd93b' : '#ff5a1f'); }
  const sx = x + 1, sy = y - 7, k = G.calm ? 1 : Math.floor((((t + x * 0.37) % 3.6) + 3.6) % 3.6 / 0.15);
  if (k === 0 || k === 2) { rect(sx - 1, sy, 3, 1, '#ffd93b'); rect(sx, sy - 1, 1, 3, '#ffd93b'); rect(sx, sy, 1, 1, '#fff7e6'); }
  if (k === 1) { rect(sx - 2, sy, 5, 1, '#ffd93b'); rect(sx, sy - 2, 1, 5, '#ffd93b'); rect(sx - 1, sy - 1, 3, 3, '#fff7e6'); }
}
// The board: walnut frame, a lit top edge and a shadow edge, a little brass plate under it, cork
// speckled the same way every time in a given room (a hash of the frame), and a pin or two waiting
// in the cork when nothing is up yet.
const PINS = ['#e0412d', '#2b3fff', '#2fa84f', '#ffd93b', '#ff5aa8'];
function drawBoard([x, y, w, h], empty) {
  rect(x + 2, y + 2, w, h, 'rgba(20,10,4,0.32)');
  rect(x, y, w, h, '#2e160a'); rect(x + 1, y + 1, w - 2, h - 2, '#7a4424');
  rect(x + 1, y + 1, w - 2, 1, '#a8693c'); rect(x + 1, y + 1, 1, h - 2, '#94582f'); rect(x + 1, y + h - 2, w - 2, 1, '#53290f'); rect(x + w - 2, y + 1, 1, h - 2, '#5e3016');
  rect(x + 3, y + 3, w - 6, h - 6, '#b4854f'); rect(x + 3, y + 3, w - 6, 1, '#8c6238'); rect(x + 3, y + 3, 1, h - 6, '#976b40');
  let k = hash(x + ',' + y + ',' + w);
  for (let i = 0; i < (w * h) / 26; i++) { k = Math.imul(k ^ (k >>> 15), 2246822507) >>> 0; const px = x + 4 + (k % (w - 8)), py = y + 4 + ((k >>> 8) % (h - 8)); rect(px, py, 1, 1, (k >>> 20) % 3 ? '#a27443' : '#c99a64'); }
  const bx = x + Math.floor(w / 2) - 6; rect(bx, y + h - 1, 12, 3, '#3d1f0d'); rect(bx + 1, y + h - 1, 10, 2, '#d9a93a'); rect(bx + 1, y + h - 1, 10, 1, '#f2d27a'); rect(bx + 3, y + h, 6, 1, '#a07a24');
  if (empty) [[0.3, 0.4, 0], [0.62, 0.3, 1], [0.48, 0.66, 3]].forEach(([fx, fy, c]) => pin(x + Math.round(w * fx), y + Math.round(h * fy), PINS[c]));
}
function pin(x, y, c) { rect(x, y + 1, 3, 2, 'rgba(20,10,4,0.4)'); rect(x - 1, y - 1, 3, 3, c); rect(x - 1, y - 1, 1, 1, '#fff7e6'); }
let lastRoom = null, pollT = 0;
q.hooks.roomBack.push((room, t) => {
  const p = placeOf(room); if (!p || !p.board) return;
  if (p.board.frame) drawBoard(p.board.frame, !layout(room).some(gr => gr.onBoard && gr.items.length));
  layout(room).forEach(gr => { if (!gr.onBoard) return; gr.items.forEach(it => drawNote(it.n, it.x, it.y, t, true)); if (gr.more) stack(gr.last); });
});
function stack([x, y]) { for (let k = 2; k >= 0; k--) { rect(x + k, y + k - 1, 9, 9, k ? '#d9b93a' : '#ffe566'); } rect(x + 2, y + 3, 5, 1, '#8a7420'); rect(x + 4, y + 1, 1, 5, '#8a7420'); }
q.hooks.roomMid.push((room, t) => {
  const p = placeOf(room); if (!p) return;
  if (room !== lastRoom) { lastRoom = room; load(room, true); }
  else if (performance.now() - pollT > 20000) { pollT = performance.now(); load(room, true); }
  layout(room).forEach(gr => {
    if (!gr.onBoard) { gr.items.forEach(it => drawNote(it.n, it.x, it.y, t)); if (gr.more) stack(gr.last); }
    if (gr.pad) drawPad(gr.pad[0], gr.pad[1], t);
  });
});
// Leaving a room: forget which one, so walking back in asks again.
setInterval(() => { if (S.scene !== 'room') lastRoom = null; }, 500);

/* ---------- hotspots: each note, and the pad ---------- */
q.hooks.roomSpots.push(room => {
  if (!placeOf(room)) return [];
  const shared = q.occupants(room).length > 1, out = [], wx = x => Math.max(60, Math.min(290, x + 4));
  layout(room).forEach(gr => {
    const perDesk = !!gr.to && !gr.onBoard;
    gr.items.forEach(({ n, x, y }) => out.push({ name: shared && !perDesk ? `note for ${n.to.name}, from ${n.from.name}` : `note from ${n.from.name}`, r: [x - 1, y - 1, 11, 11], walk: { x: wx(x), y: 134 }, def: 'read',
      on: { look: `A ${n.color} sticky note from ${n.from.name}${perDesk ? ', on ' + nameOf(gr.to) + "'s desk" : ''}. Stuck there ${ago(n.created_at)}.`, read: () => openDesk(room, n.id) } }));
    if (gr.more) { const [x, y] = gr.last; out.push({ name: `${gr.more} more notes`, r: [x - 1, y - 2, 13, 13], walk: { x: wx(x), y: 134 }, def: 'read', on: { look: 'A whole stack of them. Somebody is popular.', read: () => openDesk(room, null) } }); }
    if (!gr.pad) return;
    const own = perDesk ? !!(q.me && q.me.character === gr.to) : mine(room);
    const who = own ? 'My' : perDesk ? nameOf(gr.to) + "'s" : shared ? 'Their' : nameOf(room) + "'s";
    out.push({ name: perDesk && !own ? `sticky notes and a pen, ${nameOf(gr.to)}'s` : 'sticky notes and a pen', r: [gr.pad[0] - 3, gr.pad[1] - 10, 15, 15], walk: { x: wx(gr.pad[0]), y: 134 }, def: 'write',
      on: { look: own ? 'My pad of sticky notes, and a pen. Anyone who visits can leave me one.' : `${who} pad of sticky notes, and a pen. For leaving a note on the ${spotOf(room)}.`, write: () => writeFlow(room, gr.to) } });
  });
  const bd = placeOf(room).board;
  if (bd && bd.frame) out.push({ name: 'message board', r: bd.frame, walk: { x: wx(bd.frame[0] + bd.frame[2] / 2), y: 134 }, def: 'read', on: { look: bd.look || (mine(room) ? 'My message board. Anyone who walks in can pin something up.' : LOOK[hash(room) % LOOK.length]), read: () => openDesk(room, null) } });
  return out;
});

/* ---------- live ghosts' boards (2026-12-04, src/lib/semibart/live-ghosts.ts) ----------
   Bart: "they will have a little presence in their original study in that there will be a message
   board, just like there is for all users, and they'll be able to write notes there." A live ghost
   that has signed in has a small board in the room of its old study, with a brass plate under it that
   carries its last name. Anyone pins notes on it from the board itself (there is no desk and no pad);
   the ghost pins on its own. 30 x 32 holds two by two (slotsIn); a second ghost of one study hangs
   under the first. Where, per kind of room: between the window (x 44-122) and the room's own board
   (from x 157), clear of both; Bart's has the Ola poster there, so his hangs between the framed record
   and the bookshelf (x 232-262). */
const GHOST_AT = { bart: [232, 12], kevin: [125, 40] };
const ghostsIn = room => (desks[room] && desks[room].ghosts) || [];
function ghostFrames(room) {
  const [x, y] = GHOST_AT[room] || [125, 12];
  return ghostsIn(room).slice(0, 2).map((gb, i) => ({ gb, frame: [x, y + i * 44, 30, 32] }));
}
function plate([x, y, w, h], name) {
  // the plate may be wider than the board, up to nine letters (35 px: x 123-157 under a board at 125)
  const last = (name.split(' ').pop() || '').normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 9);
  const py = y + h + 3, tw = last.length * 4 - 1, px = x + Math.floor((w - tw) / 2);
  rect(px - 2, py - 1, tw + 4, 7, '#3d1f0d'); rect(px - 1, py, tw + 2, 5, '#d9a93a');
  for (let k = 0; k < last.length; k++) { const d = G.LET[last[k]]; if (d) d.forEach((rw, j) => { for (let i = 0; i < 3; i++) if (rw[i] === '1') rect(px + k * 4 + i, py + j, 1, 1, '#3d1f0d'); }); }
}
q.hooks.roomBack.push((room, t) => {
  ghostFrames(room).forEach(({ gb, frame }) => {
    const slots = slotsIn(frame), keep = gb.notes.length <= slots.length ? gb.notes : gb.notes.slice(gb.notes.length - (slots.length - 1));
    drawBoard(frame, !gb.notes.length);
    keep.forEach((n, i) => drawNote(n, slots[i][0], slots[i][1], t, true));
    if (gb.notes.length > keep.length) stack(slots[slots.length - 1]);
    plate(frame, gb.name);
  });
});
// First in the list (unshift), so a ghost's board takes a click meant for it. Until Dec 5 the room's own
// things came first, and in Study 16 a plant the room's code had drawn at that spot took every click on John
// Markoff's board: nobody but a ghost's own pad route could read it or pin on it (Bart: "non-ghosts should be
// able to read all the posts on a ghost's message board", "put notes on a ghost's message board by clicking on it").
q.hooks.roomSpots.unshift(room => {
  const out = [];
  ghostFrames(room).forEach(({ gb, frame }) => {
    const own = !!(q.me && q.me.character === gb.character), [x, y, w, h] = frame;
    out.push({ name: own ? 'my board' : `${gb.name}'s board`, r: [x, y, w, h + 10], walk: { x: Math.max(60, x + w / 2), y: 134 }, def: 'read', on: {
      look: own ? 'My board. A ghost needs an address too.' : `A small board. The plate says ${(gb.name.split(' ').pop() || '').toUpperCase()}. ${gb.name} had this study once. Still takes mail.`,
      read: () => openGhostBoard(room, gb) } });
  });
  return out;
});
async function openGhostBoard(room, gb) {
  await load(room, true);
  gb = ghostsIn(room).find(x => x.character === gb.character) || gb;
  const own = !!(q.me && q.me.character === gb.character), title = own ? 'My board' : `The ghost of ${gb.name}`;
  const all = gb.notes.slice().reverse();
  const done = openVeil(`<div class="nb-board nb-cork" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="nb-top"><span>${esc(title)}</span><button type="button" data-close>Close</button></div>
    <div class="nb-notes">${all.length ? all.map(n => noteHtml(n, room, null)).join('') : '<p class="nb-empty">Nothing yet.<br>Ghosts get very little mail.</p>'}</div>
    <div class="nb-bottom"><button type="button" class="nb-btn" data-write>${own ? 'Post on my board' : 'Leave a note'}</button><span class="nb-hint">${all.length ? all.length + (all.length === 1 ? ' note' : ' notes') + '. Anyone who walks in can read them.' : ''}</span></div>
  </div>`);
  const el = veil;
  el.querySelector('[data-close]').addEventListener('click', () => closeVeil());
  el.querySelector('[data-write]').addEventListener('click', () => closeVeil('write'));
  el.querySelectorAll('.nb-off').forEach(b => b.addEventListener('click', async () => {
    const card = b.closest('.nb-note'), id = card.dataset.id; b.disabled = true;
    try {
      const r = await fetch(API + '?id=' + encodeURIComponent(id), { method: 'DELETE', credentials: 'same-origin' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'That did not come off.');
      gb.notes = gb.notes.filter(n => n.id !== id); card.remove(); q.SFX.pick && q.SFX.pick();
    } catch (x) { b.disabled = false; b.textContent = x.message; }
  }));
  if ((await done) === 'write') await writeFlow(room, gb.character, gb);
}

/* ---------- the desk, close up (DOM over the stage) ---------- */
const css = document.createElement('style');
css.textContent = `
.nb-veil { position: absolute; inset: 0; z-index: 7; display: grid; place-items: center; background: rgba(0, 0, 0, 0.6); }
.nb-board { width: 86cqw; height: 48cqw; display: flex; flex-direction: column; background: #c08a55; border: 0.5cqw solid #141414; box-shadow: inset 0 0 0 0.4cqw #9c6a3c, 1.2cqw 1.2cqw 0 #000; color: #fff7e6;
  background-image: repeating-linear-gradient(90deg, rgba(0,0,0,0) 0 11.6cqw, rgba(124, 78, 40, 0.5) 11.6cqw 12cqw); }
.nb-board.nb-cork { background: #d9b48a; background-image: none; box-shadow: inset 0 0 0 1cqw #5c2e18, 1.2cqw 1.2cqw 0 #000; padding: 1cqw; }
.nb-top { flex: none; display: flex; align-items: center; justify-content: space-between; padding: 1.2cqw 2cqw 0.4cqw; font-size: 3.2cqw; color: #2a1608; }
.nb-top button, .nb-bottom .nb-quiet { color: #2a1608; font-size: 2.4cqw; border: 0.25cqw solid #2a1608; padding: 0.2cqw 1.2cqw; }
.nb-top button:hover, .nb-bottom .nb-quiet:hover { background: #2a1608; color: #ffe566; }
.nb-notes { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-wrap: wrap; align-content: flex-start; justify-content: center; gap: 1.6cqw 1.4cqw; padding: 1.4cqw 2cqw 1cqw; }
.nb-empty { align-self: center; margin: auto; font-size: 3cqw; color: #2a1608; text-align: center; line-height: 1.15; }
.nb-note { position: relative; width: 18.6cqw; min-height: 17cqw; padding: 2cqw 1.2cqw 1cqw; display: flex; flex-direction: column; color: #2a2416; font-size: 2.35cqw; line-height: 1.02; box-shadow: 0.5cqw 0.5cqw 0 rgba(20, 20, 20, 0.4); overflow-wrap: anywhere; }
.nb-note::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 1.3cqw; background: rgba(0, 0, 0, 0.14); }
.nb-note p { margin: 0; flex: 1; white-space: pre-wrap; }
.nb-note .nb-by { margin-top: 0.8cqw; font-size: 1.9cqw; opacity: 0.72; display: flex; justify-content: space-between; align-items: flex-end; gap: 0.6cqw; }
.nb-note .nb-off { font-size: 1.8cqw; text-decoration: underline; color: inherit; flex: none; }
.nb-note .nb-off:hover { color: #b3261e; }
.nb-note.nb-new::after { content: 'new'; position: absolute; top: -0.9cqw; right: -0.8cqw; background: #ff5a1f; color: #141414; font-size: 1.8cqw; padding: 0 0.7cqw; border: 0.25cqw solid #141414; }
.nb-note.nb-focus { outline: 0.35cqw solid #141414; z-index: 1; }
.nb-yellow { background: #ffe566; } .nb-pink { background: #ffb3da; } .nb-blue { background: #b4e0ff; } .nb-green { background: #c3f5b0; }
/* a live ghost's note: a scrap of the sheet, its bottom edge the hem (square scallops, cut with a mask so the cork shows through) */
.nb-note.nb-ghost { background: none; box-shadow: none; color: #3d3860; isolation: isolate; padding-bottom: 2.6cqw; filter: drop-shadow(0.5cqw 0.5cqw 0 rgba(20, 20, 20, 0.4)); }
.nb-note.nb-ghost::before { display: none; }
.nb-note.nb-ghost .nb-sheet { position: absolute; inset: 0; z-index: -1; background: linear-gradient(#ffffff 0 0.5cqw, #edeaf8 0.5cqw);
  --t: 1.55cqw;
  -webkit-mask: linear-gradient(#000 0 0) top / 100% calc(100% - var(--t)) no-repeat, repeating-linear-gradient(90deg, #000 0 calc(var(--t) * 2), transparent calc(var(--t) * 2) calc(var(--t) * 3)) bottom left / 100% var(--t) no-repeat;
  mask: linear-gradient(#000 0 0) top / 100% calc(100% - var(--t)) no-repeat, repeating-linear-gradient(90deg, #000 0 calc(var(--t) * 2), transparent calc(var(--t) * 2) calc(var(--t) * 3)) bottom left / 100% var(--t) no-repeat; }
.nb-note.nb-ghost .nb-by { opacity: 0.8; }
.nb-bottom { flex: none; display: flex; align-items: center; gap: 1.6cqw; padding: 0.6cqw 2cqw 1.4cqw; }
.nb-btn { background: #ffe566; color: #141414; font-size: 2.6cqw; padding: 0.5cqw 2cqw; border: 0.3cqw solid #141414; box-shadow: 0.4cqw 0.4cqw 0 #141414; }
.nb-btn:hover { background: #fff; }
.nb-btn[disabled] { opacity: 0.5; cursor: default; }
.nb-hint { font-size: 2.1cqw; color: #2a1608; }
.nb-pad { width: 44cqw; background: #ffe566; color: #2a2416; padding: 2.6cqw 2.2cqw 1.6cqw; position: relative; box-shadow: 0.9cqw 0.9cqw 0 rgba(0, 0, 0, 0.55), 0 0 0 0.4cqw #141414; }
.nb-pad::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 1.8cqw; background: rgba(0, 0, 0, 0.14); }
.nb-pad h2 { margin: 0 0 0.6cqw; font-size: 3.1cqw; font-weight: 400; line-height: 1; }
.nb-pad .nb-for { display: flex; flex-wrap: wrap; gap: 0.8cqw; margin: 0 0 0.8cqw; }
.nb-pad .nb-for button { font-size: 2.3cqw; padding: 0.1cqw 1.1cqw; border: 0.25cqw solid #2a2416; color: #2a2416; }
.nb-pad .nb-for button[aria-pressed="true"] { background: #2a2416; color: #ffe566; }
.nb-pad textarea { display: block; width: 100%; height: 15cqw; resize: none; font: inherit; font-size: max(16px, 3cqw); line-height: 1.05; color: #2a2416; background: transparent; border: 0; outline: none; padding: 0;
  background-image: repeating-linear-gradient(180deg, transparent 0 calc(1.05em - 0.15cqw), rgba(42, 36, 22, 0.22) calc(1.05em - 0.15cqw) 1.05em); }
.nb-pad .nb-row { display: flex; align-items: center; gap: 1.4cqw; margin-top: 1cqw; }
.nb-pad .nb-count { margin-left: auto; font-size: 2.1cqw; opacity: 0.7; }
.nb-pad .nb-count.over { color: #b3261e; opacity: 1; }
.nb-pad .nb-quiet { font-size: 2.3cqw; text-decoration: underline; color: #2a2416; }
.nb-pad .nb-err { margin: 0.6cqw 0 0; min-height: 2.3cqw; font-size: 2.1cqw; color: #b3261e; }
`;
document.head.appendChild(css);
let veil = null, veilDone = null;
function openVeil(html) {
  closeVeil();
  veil = document.createElement('div'); veil.className = 'nb-veil'; veil.innerHTML = html;
  // The canvas listens on the stage and the window: nothing in here is for it.
  ['pointerdown', 'pointerup', 'click', 'contextmenu', 'keyup', 'wheel', 'mousemove'].forEach(ev => veil.addEventListener(ev, e => e.stopPropagation()));
  veil.addEventListener('click', e => { if (e.target === veil) closeVeil(); });
  stage.appendChild(veil);
  return new Promise(res => { veilDone = res; });
}
function closeVeil(result) {
  if (!veil) return;
  veil.remove(); veil = null;
  const d = veilDone; veilDone = null; if (d) d(result);
  const cv = document.getElementById('cv'); cv.focus && cv.focus();
}
q.hooks.keyBlock.push(e => { if (!veil) return false; if (e.key === 'Escape') closeVeil(); return true; });
window.addEventListener('keydown', e => { if (veil && e.key === 'Escape') closeVeil(); });

function noteHtml(n, room, focusId) {
  const shared = q.occupants(room).length > 1, tilt = ((hash(n.id) % 7) - 3) * 0.7;
  return `<div class="nb-note ${byGhost(n) ? 'nb-ghost' : 'nb-' + esc(PAPER[n.color] && n.color !== 'ghost' ? n.color : 'yellow')}${fresh(n) ? ' nb-new' : ''}${n.id === focusId ? ' nb-focus' : ''}" data-id="${esc(n.id)}" style="transform: rotate(${tilt}deg)">${byGhost(n) ? '<i class="nb-sheet"></i>' : ''}
    <p>${esc(n.body)}</p>
    <div class="nb-by"><span>${shared ? 'for ' + esc(n.to.name) + ' · ' : ''}${byGhost(n) ? 'the ghost of ' : ''}${esc(n.from.name)}, ${esc(ago(n.created_at))}</span>${n.canRemove ? '<button type="button" class="nb-off">peel off</button>' : ''}</div>
  </div>`;
}
/** The desk close up. Resolves 'write' when the visitor asked for the pad, else undefined. */
async function openDesk(room, focusId) {
  await load(room, true);
  const board = spotOf(room) !== 'desk';
  const word = room === 'bart' ? 'pinboard' : 'board';
  const title = board ? (q.occupants(room).length > 1 ? `The board in ${q.PEOPLE[room] ? q.placeOf(q.PEOPLE[room].n) : ''}` : mine(room) ? `My ${word}` : `${nameOf(room)}'s ${word}`) : mine(room) ? 'My desk' : q.occupants(room).length > 1 ? `The desk in ${q.PEOPLE[room] ? q.placeOf(q.PEOPLE[room].n) : ''}` : `${nameOf(room)}'s desk`;
  const all = notesIn(room).slice().reverse();
  const done = openVeil(`<div class="nb-board${board ? ' nb-cork' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="nb-top"><span>${esc(title)}</span><button type="button" data-close>Close</button></div>
    <div class="nb-notes">${all.length ? all.map(n => noteHtml(n, room, focusId)).join('') : `<p class="nb-empty">No notes yet.<br>The pad is ${board ? (sceneOf(room) === 'read' ? 'by the chair' : 'on the desk') : 'right there'}.</p>`}</div>
    <div class="nb-bottom"><button type="button" class="nb-btn" data-write>${mine(room) ? 'Note to self' : 'Leave a note'}</button><span class="nb-hint">${all.length ? all.length + (all.length === 1 ? ' note' : ' notes') + '. Anyone who walks in can read them.' : ''}</span></div>
  </div>`);
  const el = veil;
  el.querySelector('[data-close]').addEventListener('click', () => closeVeil());
  el.querySelector('[data-write]').addEventListener('click', () => closeVeil('write'));
  el.querySelectorAll('.nb-off').forEach(b => b.addEventListener('click', async () => {
    const card = b.closest('.nb-note'), id = card.dataset.id; b.disabled = true;
    try {
      const r = await fetch(API + '?id=' + encodeURIComponent(id), { method: 'DELETE', credentials: 'same-origin' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'That did not come off.');
      desks[room].notes = desks[room].notes.filter(n => n.id !== id); card.remove(); q.SFX.pick && q.SFX.pick();
      if (!el.querySelector('.nb-note')) el.querySelector('.nb-notes').innerHTML = `<p class="nb-empty">A clean ${board ? 'board' : 'desk'}.</p>`;
    } catch (x) { b.disabled = false; b.textContent = x.message; }
  }));
  const f = el.querySelector('.nb-focus'); if (f) f.scrollIntoView({ block: 'center' });
  if (mine(room)) markSeen();
  if ((await done) === 'write') await writeFlow(room);
}

const THANKS = ['A note! I will read it the second you leave.', "Ooh. Don't tell me what it says.", 'Stuck on straight and everything. Thank you.', 'I love mail I do not have to answer.', 'It goes with the desk. Thank you.', 'Finally, something on this desk I did not put there.'];
const BOARD_THANKS = THANKS.filter(l => !/desk/.test(l)).concat(['Straight onto the board. Thank you.', 'Pinned. It outranks everything else up there.']);
async function writeFlow(room, forWhom, gb) {
  if (!q.me) { await q.say('you', 'Sticky notes and a pen. I should sign in before I sign anything.'); return; }
  // gb: opened from a live ghost's own board, the one person it is for. From the room's desk or board, the
  // live ghosts of the study stand in the list beside the people who have it (Bart, Dec 4: "That should work
  // the same way it works for people who split offices: you can choose who the message is for").
  const gbs = ghostsIn(room), ghostOf = c => (gb && gb.character === c ? gb : gbs.find(g => g.character === c)) || null;
  const people = gb ? [gb.character] : q.occupants(room).concat(gbs.map(g => g.character).filter(c => !q.occupants(room).includes(c)));
  let to = people.length === 1 ? people[0] : forWhom && people.includes(forWhom) ? forWhom : null;
  const title = () => to ? (to === q.me.character ? (ghostOf(to) ? 'A note on my board' : 'A note to self') : `A note for ${ghostOf(to) ? 'the ghost of ' : ''}${nameOf(to)}`) : 'A note for…';
  const done = openVeil(`<form class="nb-pad" role="dialog" aria-modal="true" aria-label="Write a sticky note">
    <h2></h2>
    ${people.length > 1 ? `<div class="nb-for">${people.map(c => `<button type="button" data-to="${esc(c)}" aria-pressed="false">${esc(c === q.me.character ? 'me' : nameOf(c) + (ghostOf(c) ? ' (ghost)' : ''))}</button>`).join('')}</div>` : ''}
    <textarea maxlength="200" aria-label="Your note" placeholder="Write something. Everyone who visits can read it."></textarea>
    <p class="nb-err" role="alert"></p>
    <div class="nb-row"><button class="nb-btn" type="submit">Stick it on</button><button class="nb-quiet" type="button" data-close>Never mind</button><span class="nb-count">140</span></div>
  </form>`);
  const el = veil, ta = el.querySelector('textarea'), h2 = el.querySelector('h2'), count = el.querySelector('.nb-count'), err = el.querySelector('.nb-err'), go = el.querySelector('[type=submit]');
  const paint = () => { h2.textContent = title(); const left = 140 - ta.value.trim().length; count.textContent = left; count.classList.toggle('over', left < 0); el.querySelectorAll('[data-to]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.to === to))); };
  el.querySelectorAll('[data-to]').forEach(b => b.addEventListener('click', () => { to = b.dataset.to; err.textContent = ''; paint(); ta.focus(); }));
  ta.addEventListener('input', paint);
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go.click(); } });
  el.querySelector('[data-close]').addEventListener('click', () => closeVeil());
  el.querySelector('form').addEventListener('submit', async e => {
    e.preventDefault();
    const body = ta.value.trim().replace(/\s+/g, ' ');
    if (!to) { err.textContent = 'Pick who it is for.'; return; }
    if (!body) { err.textContent = 'It is blank. Mysterious, but no.'; return; }
    if (body.length > 140) { err.textContent = 'Too long for a sticky note: 140 characters.'; return; }
    go.disabled = true; err.textContent = '';
    try {
      const r = await fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to, body }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.note) throw new Error(d.error || 'That did not stick. Try again.');
      d.note.to.name = nameOf(to);
      if (ghostOf(to)) ghostOf(to).notes.push(d.note);
      else (desks[room] || (desks[room] = { notes: [], at: 0 })).notes.push(d.note);
      closeVeil(d.note);
    } catch (x) { go.disabled = false; err.textContent = x.message; }
  });
  paint(); setTimeout(() => ta.focus(), 30);
  const note = await done;
  if (!note) return;
  dropped = { id: note.id, t0: performance.now() }; q.SFX.pick && q.SFX.pick();
  await q.wait(0.35);
  if (ghostOf(to)) await q.say('you', to === q.me.character ? 'Pinned to my own board. Somebody had to.' : 'Pinned. It will be read eventually.');
  else if (to === q.me.character) await q.say('you', 'A note to self. Future me will be thrilled.');
  else { const lines = spotOf(room) !== 'desk' ? BOARD_THANKS : THANKS; await q.say(to, lines[hash(note.id) % lines.length]); }
}

/* ---------- your own desk: tell you when something new is on it ---------- */
const myRoom = () => q.me ? ['bart'].concat(Object.keys(q.PEOPLE)).find(r => q.occupants(r).includes(q.me.character)) : null;
async function checkMine() {
  const room = myRoom(); if (!room) return;
  await load(room, true);
  const n = notesIn(room).filter(fresh).length;
  if (n && window.questTicker) window.questTicker.local(n === 1 ? `There is a new note on your ${spotOf(room)}.` : `There are ${n} new notes on your ${spotOf(room)}.`);
}
let told = false;
window.addEventListener('semibart:user', () => { if (q.me && !told) { told = true; setTimeout(checkMine, 2500); } });
// A note announced on the ticker: if it is for the room you are standing in, pick it up now.
window.addEventListener('semibart:event', e => { const ev = e.detail; if (ev && ev.kind === 'note' && S.scene === 'room' && ev.room === S.room) load(S.room, true); });

// Bart's study has a pinboard on the wall, and the notes people leave him are pinned to it
// (BOARD above). Clicking the board itself opens the same close-up as clicking a note.
{ const pin = q.ROOM.find(h => h.name === 'pinboard'); if (pin) { pin.def = 'read'; pin.on.look = 'The pinboard. People leave notes. They stay up.'; pin.on.read = () => openDesk('bart', null); } }

/* ---------- notes on the outside of a door (2026-12-04, schema 028) ----------
   Bart: "a sticky note on the outside of my door". A note with place 'door' is stuck on the study's
   door as you see it from the walk, on the campus map: a square of paper on the wall beside the door.
   Clicking it walks you to the door and reads it close up, as a desk note reads. Nobody writes one
   from the game yet; they are put there in the data (social.ts doorNotes, GET /api/semibart/desk?doors=1). */
let doorList = [], doorAt = 0, doorLoading = false;
async function loadDoors(force) {
  if (!q.me || doorLoading || (!force && Date.now() - doorAt < 30000)) return;
  doorLoading = true;
  try { const r = await fetch(API + '?doors=1', { credentials: 'same-origin' }); if (r.ok) { doorList = (await r.json()).notes || []; doorAt = Date.now(); } } catch (e) {}
  doorLoading = false;
}
window.addEventListener('semibart:user', () => loadDoors(true));
// The door of a study on the map: a row's door hangs under its roof at walk.x (6 wide, 7 high), and
// since Dec 4 the note is stuck on the door itself (Bart: "on the door and make it a clearly contrasting
// cute note"); a wing's door is on the side that faces its walk, and the note goes beside it.
// Returns the note's top-left, or null.
function doorSpot(room) {
  const n = room === 'bart' ? '16' : q.PEOPLE[room] ? String(q.PEOPLE[room].n) : null;
  const h = n && q.MAP.find(m => m.study && String(m.n) === n); if (!h) return null;
  const [x, y, w, hh] = h.r;
  if (h.walk.y >= y + hh) return { h, row: true, at: [h.walk.x - 2, y + hh - 6] };
  return { h, at: [h.walk.x < x ? x : x + w - 4, h.walk.y - 1] };
}
function placedDoorNotes() {
  const seen = {};
  return doorList.map(n => { const d = doorSpot(n.room); if (!d) return null; const k = seen[n.room] = (seen[n.room] || 0) + 1; if (k > (d.row ? 1 : 2)) return null; return { n, h: d.h, row: d.row, x: d.at[0] + (k - 1) * 3, y: d.at[1] + (k - 1) * 2 }; }).filter(Boolean);
}
q.hooks.mapOver.push(() => {
  if (S.scene !== 'map') return;
  loadDoors(false);
  placedDoorNotes().forEach(({ n, x, y, row }) => {
    const c = byGhost(n) ? PAPER.ghost : PAPER[n.color] || PAPER.yellow;
    if (row) {
      // the lit door goes dark wood, so the note on it reads at a glance: a 4 x 4 note that leans (its
      // right half a pixel lower), a line of writing, the bottom corner folded, a shadow under it
      rect(x - 1, y - 1, 6, 7, '#3d2112'); rect(x, y, 4, 6, '#8a4f2a'); rect(x, y, 1, 6, '#a5653a');
      rect(x + 1, y + 2, 4, 4, 'rgba(20,10,4,0.55)');
      rect(x, y + 1, 2, 4, c.f); rect(x + 2, y + 2, 2, 4, c.f); rect(x, y + 1, 2, 1, c.s); rect(x + 2, y + 2, 2, 1, c.s);
      rect(x, y + 3, 2, 1, c.i); rect(x + 2, y + 4, 1, 1, c.i); rect(x + 3, y + 5, 1, 1, '#fff6c8');
      return;
    }
    // 3 x 3 on the wall beside a wing's door: the paper, its shaded top, a line of writing
    rect(x + 1, y + 1, 3, 3, 'rgba(20,20,20,0.45)');
    rect(x, y, 3, 3, c.f); rect(x, y, 3, 1, c.s); rect(x, y + 2, 2, 1, c.i);
  });
});
q.hooks.mapSpots.push(() => placedDoorNotes().map(({ n, h, x, y, row }) => ({ name: `note from ${n.from.name}`, r: row ? [x - 2, y - 2, 8, 10] : [x - 2, y - 2, 7, 7], walk: row ? h.walk : { x: h.walk.x + 8, y: h.walk.y }, def: 'read',
  on: { look: doorLook(n, h), read: () => h.on.open() } })));
// Since Dec 4 a door with a note on it is a two-click study, like Lana's (index.html, "a door with notes
// on it"): the map note and the door both walk you up to the door close up; a note there reads here.
const doorLook = (n, h) => `A ${n.color} sticky note on the door of ${h.where || 'the study'}, from ${n.from.name}. Stuck there ${ago(n.created_at)}.`;
const doorNotesOn = h => doorList.filter(n => { const d = doorSpot(n.room); return d && d.h === h; });
async function openDoorNote(n, h) {
  const title = `The door of ${h.where || 'the study'}`;
  const done = openVeil(`<div class="nb-board" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="nb-top"><span>${esc(title)}</span><button type="button" data-close>Close</button></div>
    <div class="nb-notes">${noteHtml(n, n.room, null)}</div>
    <div class="nb-bottom"><span class="nb-hint">On the outside of the door. Anyone walking by can read it.</span></div>
  </div>`);
  const el = veil;
  el.querySelector('[data-close]').addEventListener('click', () => closeVeil());
  const off = el.querySelector('.nb-off');
  if (off) off.addEventListener('click', async () => {
    off.disabled = true;
    try {
      const r = await fetch(API + '?id=' + encodeURIComponent(n.id), { method: 'DELETE', credentials: 'same-origin' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'That did not come off.');
      doorList = doorList.filter(x => x.id !== n.id); q.SFX.pick && q.SFX.pick(); closeVeil();
    } catch (x) { off.disabled = false; off.textContent = x.message; }
  });
  await done;
}

/* ---------- live ghosts in Who's where ---------- */
let ghostsListed = false;
window.addEventListener('semibart:user', async () => {
  if (!q.me || ghostsListed || !q.DIRECTORY) return; ghostsListed = true;
  try {
    const r = await fetch(API + '?ghosts=1', { credentials: 'same-origin' }); if (!r.ok) return;
    ((await r.json()).ghosts || []).forEach(gh => {
      GNAMES[gh.character] = gh.name;
      const h = q.MAP.find(m => m.study && String(m.n) === gh.study); if (!h) return;
      q.DIRECTORY.push({ name: `${gh.name} (ghost)`, last: gh.name.split(' ').pop(), where: h.where || h.name, h });
    });
    q.DIRECTORY.sort((a, b) => a.last.localeCompare(b.last) || a.name.localeCompare(b.name));
  } catch (e) {}
});

window.questNotes = { byGhost, desks, load, openDesk, writeFlow, shown, placeOf, doors: () => doorList, doorNotesOn, doorLook, openDoorNote, PAPER, openVeil, closeVeil, veil: () => veil };
})();
