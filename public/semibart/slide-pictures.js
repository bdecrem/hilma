/* ============================================================
   Three pictures for slide 1 of Bart's talk ("What I believe", Study 16), one per bullet,
   for the unlikeable side of AI. They sit in the slide's picture slot (2 : 3, the same frame as
   the one-seed film that follows at bullet 4) on the slide's black, and their style sharpens
   bullet by bullet, from the game's bitmaps towards the film's diagrams:
     1 'nohumans'    AI is alien intelligence: the sci-fi future with no one in it.
                     Chunky pixels (48 x 72): server monoliths to the horizon, a ringed world.
     2 'paperclips'  The risks: the paperclip maximizer. Finer pixels (96 x 144): a mountain
                     of clips that keeps growing, a red lamp.
     3 'rocket'      The industry is hard to like: the oligarchs. Lines on black, the film's
                     diagram style: one rocket, "1 seat", everyone else on the ground.
   And one still picture each for slides 2 to 4, at the paperclips' grain: a padlock on a chain (Data and
   Privacy), four tool windows (Which AI Systems to Use), an explorer on a cliff (The Quest).
   window.SlidePics.mount(name, box) draws into box and returns stop(); SlidePics.sequence(names, box, secs) plays
   several in turn and keeps the last (slide 1's first click since Dec 1: all three, ending on the rocket).
   ============================================================ */
(() => {
'use strict';
const BG = '#12100c';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, u) => a + (b - a) * u;
const eIn = u => u * u * u;
const eOut = u => 1 - Math.pow(1 - u, 3);
const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dither = (x, y, v) => v * 16 > BAYER[(y & 3) * 4 + (x & 3)];   // true where a v-share of cells is lit

// ---------- 1: no one home (48 x 72 cells) ----------
function noHumans(g, t) {
  const W = 48, H = 72, HY = 42;   // the horizon
  const P = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < W && y >= 0 && y < H) { g.fillStyle = c; g.fillRect(x, y, 1, 1); } };
  g.fillStyle = BG; g.fillRect(0, 0, W, H);
  // the sky stays black, then deepens to violet in the last rows above the horizon
  for (let y = HY - 14; y < HY; y++) for (let x = 0; x < W; x++) {
    const v = (y - (HY - 14)) / 14;
    if (dither(x, y, v)) P(x, y, v > .6 ? '#2a2350' : '#1c1838');
  }
  // a few stars, some breathing
  for (let i = 0; i < 16; i++) {
    const x = hash(i, 1) * W, y = hash(i, 2) * (HY - 18);
    if ((Math.floor(t * 1.2 + hash(i, 3) * 7) % 6) !== 0) P(x, y, hash(i, 4) < .35 ? '#e6dfcf' : '#5c5870');
  }
  // the ringed world
  const wx = 14, wy = 15, wr = 6, tilt = -.28;
  const ring = (front) => { for (let a = 0; a < 6.283; a += .015) {
    const ex = Math.cos(a) * 13, ey = Math.sin(a) * 2.6, x = wx + ex * Math.cos(tilt) - ey * Math.sin(tilt), y = wy + ex * Math.sin(tilt) + ey * Math.cos(tilt);
    if ((Math.sin(a) > 0) === front) P(x, y, front ? '#55ffff' : '#21666c');
  } };
  ring(false);
  for (let y = -wr; y <= wr; y++) for (let x = -wr; x <= wr; x++) {
    if (x * x + y * y > wr * wr + 2) continue;
    const lit = (x + y * .6) / wr;
    P(wx + x, wy + y, lit > .55 ? '#5a6fa8' : lit > -.1 ? (dither(wx + x, wy + y, .5) ? '#3a4a7c' : '#2c3962') : '#1d2546');
  }
  ring(true);
  // the ground, and a floor grid that keeps coming towards us
  g.fillStyle = '#09080f'; g.fillRect(0, HY, W, H - HY);
  for (let k = -5; k <= 5; k++) for (let y = HY + 4; y < H; y++) { const f = (y - HY) / (H - HY); P(24 + k * 9 * f * 1.7, y, '#15302f'); }   // the grid stops short of the horizon

  const off = (t * .3) % 1;
  for (let k = 0; k < 8; k++) {
    const z = 8 - k - off, y = HY + 30 / Math.max(z, .5); if (y >= H - .5 || y <= HY + 4) continue;
    for (let x = 0; x < W; x++) P(x, y, '#15302f');
  }
  for (let x = 0; x < W; x++) P(x, HY, '#3a2f6a');
  // at the end of the aisle, a spire with an eye
  g.fillStyle = '#05050a'; g.fillRect(23, HY - 26, 3, 26); g.fillStyle = '#2c2c5a'; g.fillRect(23, HY - 26, 3, 1);
  const eye = .5 + .5 * Math.sin(t * 1.4);
  P(24, HY - 22, eye > .4 ? '#ffffff' : '#55ffff');
  if (eye > .6) { P(22, HY - 22, '#21666c'); P(26, HY - 22, '#21666c'); P(24, HY - 24, '#21666c'); P(24, HY - 20, '#21666c'); }
  // the monoliths down both sides of the aisle, far to near, lit by their own blinking lights
  [[6, 13], [4, 13], [2.8, 13], [1.9, 13], [1.25, 13]].forEach(([z, o], i) => [-1, 1].forEach(s => {
    const cx = 24 + s * o * 1.6 / z, w = Math.max(1, Math.round(6 / z)), h = Math.round(40 / z), base = Math.round(HY + 30 / z), x0 = Math.round(cx - w / 2), top = base - h;
    g.fillStyle = '#05050a'; g.fillRect(x0, top, w, h);
    if (w > 1) { g.fillStyle = s < 0 ? '#26264e' : '#15152b'; g.fillRect(s < 0 ? x0 + w - 1 : x0, top, 1, h); }
    g.fillStyle = '#2c2c5a'; g.fillRect(x0, top, w, 1);
    const id = i * 2 + (s > 0 ? 1 : 0), step = Math.max(2, Math.round(3.4 / Math.sqrt(z)));
    for (let y = top + 2; y < base - 1; y += step) {
      const lx = x0 + (w > 2 ? 1 + Math.floor(hash(id, y) * (w - 2)) : 0);
      if (hash(id * 7 + y, Math.floor(t * 1.8 + hash(id, y) * 9)) > .4) P(lx, y, hash(y, id) > .85 ? '#ffff55' : z > 3 ? '#2f8f96' : '#55ffff');
    }
  }));
}

// ---------- 2: the paperclip maximizer (96 x 144 cells) ----------
const CLIPS = [   // pixel clips, a few ways round
  ['.###.', '#...#', '#.#.#', '#.#.#', '#.#.#', '#.#.#', '#.#.#', '#.#.#', '#...#', '.###.'],
  ['.########.', '#........#', '#.######.#', '#........#', '.########.'],
  ['...##', '..#.#', '.#.##', '#.##.', '#.#..', '##...'],
];
function stamp(P, sp, x, y, col, shade) {
  sp.forEach((row, ry) => [...row].forEach((ch, rx) => { if (ch === '#') P(x + rx + 1, y + ry + 1, shade); }));
  sp.forEach((row, ry) => [...row].forEach((ch, rx) => { if (ch === '#') P(x + rx, y + ry, col); }));
}
function paperclips(g, t) {
  const W = 96, H = 144;
  const P = (x, y, c) => { if (x >= 0 && x < W && y >= 0 && y < H) { g.fillStyle = c; g.fillRect(x, y, 1, 1); } };
  g.fillStyle = BG; g.fillRect(0, 0, W, H);
  const grow = 58 + 42 * eOut(clamp(t / 14));   // the mountain keeps growing
  const topY = x => H - grow * Math.max(0, 1 - Math.pow((x - 48) / 58, 2));
  for (let x = 0; x < W; x++) for (let y = Math.ceil(topY(x)) + 2; y < H; y++) P(x, y, '#121317');
  // the clips, back rows first, each with a shadow so it reads as one clip
  const SIL = ['#f2f0ea', '#c3c7ce', '#979ca6', '#6b707a'];
  for (let y = 30; y < H + 6; y += 6) for (let x = -6; x < W; x += 7) {
    const jx = x + Math.floor(hash(x, y) * 5) - 2 + (y % 12 ? 3 : 0), jy = y + Math.floor(hash(y, x) * 3);
    const sp = CLIPS[Math.floor(hash(jx, jy + 1) * CLIPS.length)];
    if (jy - 2 < topY(jx + 2)) continue;
    const depth = clamp((jy - topY(jx)) / 60), col = SIL[Math.min(3, Math.floor(hash(jy, jx + 2) * 1.6 + depth * 2.4))];
    stamp(P, sp, jx, jy - 4, col, '#050506');
  }
  // a glint that runs over the pile
  const gx = Math.floor((t * 24) % (W + 60)) - 30;
  for (let y = 0; y < H; y++) { const x = gx + Math.floor((H - y) * .35); if (y > topY(x) + 2 && y < topY(x) + 6) P(x, y, '#ffffff'); }
  // the chute, and clips falling from it onto the summit
  g.fillStyle = '#3d4048'; g.fillRect(40, 0, 16, 10); g.fillStyle = '#5d616b'; g.fillRect(41, 0, 14, 9); g.fillStyle = '#0a0a0e'; g.fillRect(44, 6, 8, 4);
  for (let i = 0; i < 5; i++) {
    const ph = (t * 1.1 + i / 5) % 1, y = Math.floor(9 + ph * ph * (topY(48) - 16)), x = 46 + Math.floor(hash(i, 3) * 3);
    stamp(P, CLIPS[i % CLIPS.length], x - 2, y, '#e4e6ea', '#050506');
  }
  // the red lamp, with its glow
  const on = Math.floor(t * 1.6) % 2 === 0, lx = 16, ly = 24;
  if (on) for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) { const d = Math.hypot(x, y); if (d > 4 && d < 9.5 && dither(lx + x, ly + y, .55 - d * .055)) P(lx + x, ly + y, '#6e1b1b'); }
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y <= 17) P(lx + x, ly + y, on ? '#ff4b4b' : '#4a1616');
  if (on) { P(lx - 2, ly - 2, '#ffd6d6'); P(lx - 1, ly - 2, '#ff9a9a'); P(lx - 2, ly - 1, '#ff9a9a'); }
  g.fillStyle = '#3d4048'; g.fillRect(lx - 5, ly + 5, 11, 3); g.fillStyle = '#5d616b'; g.fillRect(lx - 5, ly + 5, 11, 1);
}

// ---------- 3: one seat (lines on black, 600 x 900 world) ----------
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
function rocket(g, t, S) {
  const T = 10, u = (t % T) / T, tt = t % T;   // a ten-second round: draw, wait, lift off, gone, again
  g.setTransform(S, 0, 0, S, 0, 0);
  g.clearRect(0, 0, 600, 900);
  const line = (w, a) => { g.strokeStyle = `rgba(223,231,245,${a})`; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; };
  const drawOn = (p, fn) => { if (p <= 0) return; if (p >= 1) { fn(); return; } g.save(); g.setLineDash([p * 2400, 99999]); fn(); g.restore(); };
  const label = (s, x, y, a, align = 'left', size = 20) => { if (a <= 0) return; g.fillStyle = `rgba(223,231,245,${a})`; g.font = `500 ${size}px ${MONO}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const GY = 780, RX = 250;
  const lift = eIn(seg(tt, 4.2, 8.2)), ry = -lift * 1100, shake = tt > 3.6 && tt < 4.6 ? Math.sin(tt * 90) * 1.6 : 0;
  // the dial, as in the film's diagrams
  { const x = 535, y = 62; line(1.4, .55); g.beginPath(); g.arc(x, y, 22, 0, 6.283); g.stroke();
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; g.beginPath(); g.moveTo(x + Math.cos(a) * 27, y + Math.sin(a) * 27); g.lineTo(x + Math.cos(a) * 32, y + Math.sin(a) * 32); g.stroke(); }
    const a = t * .8; line(2, .9); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); g.stroke(); }
  // the ground
  line(2, .7); drawOn(seg(tt, 0, .6), () => { g.beginPath(); g.moveTo(20, GY); g.lineTo(580, GY); g.stroke(); });
  // everyone else: a long row of small figures along the ground
  for (let i = 0; i < 46; i++) {
    const x = 26 + i * 12 + (hash(i, 1) - .5) * 4; if (x > 200 && x < 380) continue;
    const a = .55 * seg(tt, .3 + i * .012, .6 + i * .012); if (a <= 0) continue;
    const h = 13 + hash(i, 2) * 5, look = tt > 4.4 ? -2.5 : 0;   // when it goes, they look up
    g.strokeStyle = `rgba(223,231,245,${a})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, GY - 2); g.lineTo(x, GY - h); g.stroke();
    g.fillStyle = `rgba(223,231,245,${a})`; g.beginPath(); g.arc(x, GY - h - 4 + look * .4, 3.2, 0, 6.283); g.fill();
  }
  // the tower
  const TX = 352, TT = 330;
  line(1.4, .6);
  drawOn(seg(tt, .3, 1.3), () => { g.beginPath(); g.moveTo(TX, GY); g.lineTo(TX, TT); g.moveTo(TX + 30, GY); g.lineTo(TX + 30, TT); g.stroke(); });
  if (tt > 1) { line(1, .4); for (let y = GY; y > TT + 30; y -= 30) { g.beginPath(); g.moveTo(TX, y); g.lineTo(TX + 30, y - 30); g.moveTo(TX + 30, y); g.lineTo(TX, y - 30); g.stroke(); } }
  if (lift < .05) { line(1.4, .6); [420, 600].forEach(y => { g.beginPath(); g.moveTo(TX, y); g.lineTo(RX + 28, y); g.stroke(); }); }   // the arms let go at lift-off
  // the trajectory it will take
  if (tt > 2.4) { g.save(); g.setLineDash([7, 9]); line(1.4, .5 * seg(tt, 2.4, 3)); drawOn(seg(tt, 2.4, 3.6), () => { g.beginPath(); g.moveTo(RX, 230); g.bezierCurveTo(RX, 60, 380, -40, 640, -80); g.stroke(); }); g.restore(); }
  // the rocket
  g.save(); g.translate(shake, ry);
  const top = 300, nose = 210, bot = 750, hw = 28;
  const body = new Path2D(); body.moveTo(RX - hw, bot); body.lineTo(RX - hw, top); body.quadraticCurveTo(RX - hw, nose + 20, RX, nose); body.quadraticCurveTo(RX + hw, nose + 20, RX + hw, top); body.lineTo(RX + hw, bot); body.closePath();
  g.fillStyle = 'rgba(18,16,12,.9)'; if (tt > 1.2) g.fill(body);
  line(2.2, .95); drawOn(seg(tt, .4, 1.6), () => g.stroke(body));
  if (tt > 1.2) {
    line(1.2, .5); [380, 520, 660].forEach(y => { g.beginPath(); g.moveTo(RX - hw, y); g.lineTo(RX + hw, y); g.stroke(); });
    line(1.8, .85); [[-1], [1]].forEach(([s]) => { g.beginPath(); g.moveTo(RX + s * hw, bot - 90); g.lineTo(RX + s * (hw + 34), bot + 6); g.lineTo(RX + s * hw, bot); g.stroke(); });
    // the one window
    line(1.6, .9); g.beginPath(); g.arc(RX, 268, 9, 0, 6.283); g.stroke();
  }
  // the flame
  if (tt > 3.6) {
    const f = clamp((tt - 3.6) * 2), fl = 60 + 40 * f + Math.sin(tt * 40) * 10;
    g.save(); g.shadowColor = 'rgba(230,180,80,.8)'; g.shadowBlur = 18;
    g.fillStyle = 'rgba(230,180,80,.9)'; g.beginPath(); g.moveTo(RX - 16, bot); g.quadraticCurveTo(RX, bot + fl * 1.3, RX + 16, bot); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,250,220,.95)'; g.beginPath(); g.moveTo(RX - 8, bot); g.quadraticCurveTo(RX, bot + fl * .7, RX + 8, bot); g.closePath(); g.fill();
    g.restore();
  }
  g.restore();
  // the smoke it leaves on the ground
  if (tt > 3.8) for (let i = 0; i < 9; i++) {
    const k = clamp((tt - 3.8 - i * .08) / 2.4), r = 14 + k * 70 * (.6 + hash(i, 5) * .6);
    if (k <= 0) continue;
    line(1.2, .45 * (1 - k * .7)); g.beginPath(); g.arc(RX + (i - 4) * 18 * (1 + k), GY - 10 - k * 20 * hash(i, 6), r, 0, 6.283); g.stroke();
  }
  // the pink ring and the measures, while it stands
  if (lift < .02) {
    const pk = seg(tt, 1.8, 2.4);
    if (pk > 0) { g.save(); g.strokeStyle = '#e8457f'; g.lineWidth = 3; g.lineCap = 'round'; drawOn(pk, () => { g.beginPath(); g.arc(RX, 268, 26, -2.6, -2.6 + 6.6); g.stroke(); }); g.restore(); }
    line(1.2, .55); drawOn(seg(tt, 1, 1.8), () => { g.beginPath(); g.moveTo(150, nose); g.lineTo(150, GY); g.moveTo(140, nose); g.lineTo(160, nose); g.moveTo(140, GY); g.lineTo(160, GY); g.stroke(); });
    label('122 m', 138, 500, .6 * seg(tt, 1.6, 2), 'right', 18);
  }
  label('escape velocity 11.2 km/s', 300, 120, .7 * seg(tt, 5, 5.6) * (1 - seg(tt, 9.2, 9.8)), 'center', 20);
}

// ---------- slides 2 to 4: still pictures at the paperclips' grain (96 x 144 cells) ----------
const px = g => (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < 96 && y >= 0 && y < 144) { g.fillStyle = c; g.fillRect(x, y, 1, 1); } };
const shade = (P, x, y, v, cols) => {   // pick one of cols by v (0 dark .. 1 light), dithering between neighbours
  const f = clamp(v) * (cols.length - 1), i = Math.floor(f);
  P(x, y, cols[Math.min(cols.length - 1, i + (dither(x, y, f - i) ? 1 : 0))]);
};

// Data and Privacy: a padlock on a chain, in a pool of light
function vault(g) {
  const P = px(g); g.fillStyle = BG; g.fillRect(0, 0, 96, 144);
  for (let y = 0; y < 144; y++) for (let x = 0; x < 96; x++) {   // the light falls from above in a cone
    const w = 10 + y * .32, d = Math.abs(x - 48) / w, v = (1 - d) * (.25 + y / 144 * .35);
    if (d < 1 && dither(x, y, v)) P(x, y, y > 120 ? '#2c2612' : '#201c10');
  }
  for (let y = 0; y < 34; y += 7) {   // the chain, links turning
    const vert = (y / 7) % 2 === 0;
    for (let a = 0; a < 6.283; a += .2) {
      const x = 48 + Math.cos(a) * (vert ? 2.5 : 4.5), yy = y + 3 + Math.sin(a) * (vert ? 4.5 : 2.5);
      P(x, yy, Math.cos(a) < 0 ? '#d7dbe2' : '#7d828c');
    }
  }
  const STEEL = ['#3a3d45', '#5d616b', '#8a8f99', '#c3c7ce', '#f2f0ea'];
  for (let y = 36; y < 72; y++) for (let x = 26; x < 71; x++) {   // the shackle: a thick U
    const dx = x - 48, cy = 56, dy = y - cy;
    const inRing = y < cy ? (dx * dx + dy * dy <= 19.5 * 19.5 && dx * dx + dy * dy >= 12 * 12) : (Math.abs(dx) >= 12 && Math.abs(dx) <= 19.5);
    if (!inRing) continue;
    const r = y < cy ? Math.sqrt(dx * dx + dy * dy) : Math.abs(dx), across = (r - 12) / 7.5;
    shade(P, x, y, .25 + Math.sin(across * Math.PI) * .7 - (dx > 0 ? .15 : 0), STEEL);
  }
  const GOLD = ['#3b2c0c', '#6e5216', '#a8801f', '#d9a632', '#f2c94c', '#fff39a'];
  const bx = 20, by = 68, bw = 56, bh = 58;
  for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) {   // the body, rounded, lit from the upper left
    const cx = (x - bx) / bw, cyy = (y - by) / bh;
    const corner = (cx < .06 || cx > .94) && (cyy < .06 || cyy > .94); if (corner) continue;
    let v = .78 - cx * .55 - cyy * .25 + Math.sin(cx * Math.PI) * .2;
    if (y === by || y === by + 1) v = .98; if (y >= by + bh - 3) v = .12; if (x === bx) v = .9; if (x >= bx + bw - 2) v = .1;
    shade(P, x, y, v, GOLD);
  }
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) { const d = Math.hypot(x - 4, y - 4); if (d <= 4.2) P(44 + x, 86 + y, d > 3.2 ? '#6e5216' : '#120d04'); }   // the keyhole
  for (let y = 94; y < 108; y++) { const w = 1 + Math.floor((y - 94) / 5); for (let x = 48 - w; x <= 48 + w; x++) P(x, y, '#120d04'); P(48 - w - 1, y, '#6e5216'); }
  [[25, 73], [70, 73], [25, 120], [70, 120]].forEach(([x, y]) => { P(x, y, '#fff39a'); P(x + 1, y + 1, '#6e5216'); });
  P(24, 71, '#ffffff'); P(25, 71, '#fff39a'); P(24, 72, '#fff39a');
  for (let x = 14; x < 82; x++) { const d = Math.abs(x - 48) / 34; if (dither(x, 130, .7 - d * .6)) P(x, 130, '#0a0907'); if (dither(x, 131, .5 - d * .5)) P(x, 131, '#0a0907'); }
}

// Which AI systems: four kinds of tool, four windows cascading forward
function windows(g) {
  const P = px(g); g.fillStyle = BG; g.fillRect(0, 0, 96, 144);
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const wins = [
    { x: 4, y: 10, c: '#ffff55', d: '#8a8a2e' },    // the scholar's tools: search, results
    { x: 14, y: 40, c: '#55ffff', d: '#2a7f86' },   // the personal agents: a grid of little tasks
    { x: 24, y: 70, c: '#e6b547', d: '#7a5f24' },   // the chat assistants
    { x: 34, y: 100, c: '#d58bff', d: '#6e4a87' },  // and Claude, in front
  ];
  const W = 58, H = 40;
  wins.forEach((w, i) => {
    for (let y = 0; y < H + 4; y++) for (let x = 0; x < W + 4; x++) if (x > 3 || y > 3) if (dither(w.x + x, w.y + y, .55)) P(w.x + x + 1, w.y + y + 1, '#050506');   // its shadow
    R(w.x, w.y, W, H, '#17151f'); R(w.x, w.y, W, 7, w.c); R(w.x, w.y + 6, W, 1, w.d);
    R(w.x, w.y, 1, H, '#2c2938'); R(w.x + W - 1, w.y, 1, H, '#0b0a10'); R(w.x, w.y + H - 1, W, 1, '#0b0a10');
    [2, 6, 10].forEach((dx, k) => R(w.x + dx, w.y + 2, 2, 2, k === 0 ? '#0b0a10' : w.d));
    const cx = w.x + 4, cy = w.y + 11;
    if (i === 0) {   // a search field and result lines
      R(cx, cy, W - 8, 6, '#2c2938'); R(cx + 1, cy + 1, W - 10, 4, '#0f0e15');
      for (let a = 0; a < 6.283; a += .4) P(cx + 4 + Math.cos(a) * 1.6, cy + 3 + Math.sin(a) * 1.6, w.c);
      for (let k = 0; k < 3; k++) { R(cx, cy + 10 + k * 6, 3, 3, w.d); R(cx + 5, cy + 10 + k * 6, 20 + (k * 13) % 24, 2, '#6c6880'); R(cx + 5, cy + 13 + k * 6, 14 + (k * 7) % 18, 1, '#3d3a4c'); }
    } else if (i === 1) {   // a grid of task tiles, some done
      for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) { const done = (r * 6 + c) % 4 !== 1; R(cx + c * 8, cy + r * 8, 6, 6, done ? w.d : '#2c2938'); if (done) { P(cx + c * 8 + 1, cy + r * 8 + 3, w.c); P(cx + c * 8 + 2, cy + r * 8 + 4, w.c); P(cx + c * 8 + 3, cy + r * 8 + 3, w.c); P(cx + c * 8 + 4, cy + r * 8 + 2, w.c); } }
    } else if (i === 2) {   // a conversation
      R(cx, cy, 30, 7, '#2c2938'); R(cx + 2, cy + 2, 22, 1, '#8a8699'); R(cx + 2, cy + 4, 14, 1, '#8a8699');
      R(cx + W - 38, cy + 10, 30, 7, w.d); R(cx + W - 36, cy + 12, 24, 1, '#f2e2b8'); R(cx + W - 36, cy + 14, 16, 1, '#f2e2b8');
      R(cx, cy + 20, 24, 5, '#2c2938'); R(cx + 2, cy + 22, 18, 1, '#8a8699');
    } else {   // a spark, and a cursor waiting
      const sx = cx + 25, sy = cy + 12;
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, L = k % 2 ? 6 : 10; for (let r = 1; r <= L; r++) P(sx + Math.cos(a) * r, sy + Math.sin(a) * r, r > L - 2 ? w.d : w.c); }
      P(sx, sy, '#ffffff'); R(cx, cy + 20, 2, 6, '#f2f0ea');
    }
  });
}

// The Quest: an explorer at the edge of the known, a new land across the water
function explorer(g) {
  const P = px(g); g.fillStyle = BG; g.fillRect(0, 0, 96, 144);
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const HZ = 84;   // the horizon
  for (let y = 30; y < HZ; y++) for (let x = 0; x < 96; x++) {   // dawn, deepening to the horizon
    const v = (y - 30) / (HZ - 30);
    if (dither(x, y, v * v * .95)) P(x, y, v > .82 ? '#7a5420' : v > .55 ? '#43301a' : '#24190e');
  }
  for (let i = 0; i < 22; i++) { const y = hash(i, 2) * 46; P(hash(i, 1) * 96, y, hash(i, 3) < .3 ? '#e6dfcf' : '#5c5870'); }
  // the sun, rising behind the new land
  const sx = 68, sy = HZ - 7;
  for (let y = -16; y <= 16; y++) for (let x = -16; x <= 16; x++) {
    const d = Math.hypot(x, y);
    if (d <= 9) P(sx + x, sy + y, d > 7.5 ? '#f2c94c' : '#fff39a');
    else if (d < 15 && dither(sx + x, sy + y, .42 - (d - 9) * .07)) P(sx + x, sy + y, '#a8801f');
  }
  // the new land: low hills along the horizon, their rims lit
  const land = x => HZ - Math.max(0, 5 * Math.sin((x - 50) / 42 * Math.PI) + 1.6 * Math.sin((x - 50) / 5));
  for (let x = 50; x < 92; x++) { const top = Math.round(land(x)); for (let y = top; y <= HZ; y++) P(x, y, y === top ? '#f2c94c' : '#1a140e'); }
  // the sea, and a narrow road of light on it
  for (let y = HZ + 1; y < 144; y++) for (let x = 0; x < 96; x++) {
    const k = y - HZ, road = Math.abs(x - sx) < 1 + k * .16 && (x + y * 2) % 3 === 0 && dither(x, y, .7 - k / 70);
    P(x, y, road ? (k < 12 ? '#fff39a' : '#f2c94c') : (y + Math.floor(x / 7)) % 6 === 0 && dither(x, y, .35) ? '#18263a' : '#0c1421');
  }
  // the cliff, foreground left
  const cliff = x => 104 + Math.max(0, (x - 34) * 1.1) + hash(Math.floor(x / 4), 9) * 3;
  for (let x = 0; x < 52; x++) for (let y = Math.round(cliff(x)); y < 144; y++) {
    const top = y - Math.round(cliff(x)) < 2;
    P(x, y, top ? '#a8801f' : dither(x, y, .3 + (52 - x) / 170) ? '#2a2218' : '#17120c');
  }
  // the explorer at the edge, telescope up to the new land, a flag planted beside
  const fx = 30, fy = Math.round(cliff(30));
  R(fx - 2, fy - 8, 2, 8, '#2c2218'); R(fx + 1, fy - 8, 2, 8, '#241b12');            // legs
  R(fx - 3, fy - 18, 7, 11, '#5a3d22'); R(fx - 3, fy - 18, 2, 11, '#7a5530');       // coat
  R(fx - 3, fy - 9, 7, 1, '#3a2814');                                                // belt
  R(fx - 1, fy - 23, 4, 5, '#e0b48a'); P(fx + 2, fy - 21, '#2c2218');               // face, an eye
  R(fx - 4, fy - 24, 9, 1, '#2c2218'); R(fx - 2, fy - 27, 5, 3, '#2c2218');         // hat
  R(fx + 3, fy - 22, 11, 2, '#c3c7ce'); R(fx + 3, fy - 22, 11, 1, '#f2f0ea'); R(fx + 13, fy - 23, 2, 4, '#8a8f99');   // the telescope
  R(fx + 2, fy - 17, 3, 2, '#e0b48a');                                               // the hand on it
  R(fx - 12, fy - 32, 1, 32, '#c3c7ce');                                             // the flag
  for (let y = 0; y < 9; y++) for (let x = 0; x < 12; x++) if (x < 12 - Math.abs(y - 4) * .8) P(fx - 11 + x, fy - 32 + y, (x + y) % 4 === 0 ? '#f2c94c' : '#e6b547');
}

const PICS = {
  nohumans: { cells: [48, 72], draw: noHumans },
  paperclips: { cells: [96, 144], draw: paperclips },
  rocket: { world: [600, 900], draw: rocket },
  vault: { cells: [96, 144], draw: vault, still: true },
  windows: { cells: [96, 144], draw: windows, still: true },
  explorer: { cells: [96, 144], draw: explorer, still: true },
};
window.SlidePics = {
  mount(name, box) {
    const pic = PICS[name], cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.className = 'film' + (pic.cells ? ' pix' : '');
    let S = 1;
    if (pic.cells) { cv.width = pic.cells[0]; cv.height = pic.cells[1]; }
    else { const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round((box.getBoundingClientRect().width || 360) * dpr); cv.width = w; cv.height = Math.round(w * 3 / 2); S = w / pic.world[0]; }
    box.replaceChildren(cv);
    let raf = 0, on = true; const t0 = performance.now();
    const loop = now => { if (!on) return; pic.draw(g, (now - t0) / 1000, S); raf = requestAnimationFrame(loop); };
    pic.draw(g, 0, S); if (!pic.still) raf = requestAnimationFrame(loop);   // the still pictures are drawn once
    return () => { on = false; cancelAnimationFrame(raf); };
  },
  // several pictures in turn, `secs` each, the last one stays; returns stop() for whichever is up
  sequence(names, box, secs) {
    let stop = this.mount(names[0], box), k = 0, timer = 0;
    const next = () => { if (++k >= names.length) return; stop(); stop = this.mount(names[k], box); timer = setTimeout(next, secs * 1000); };
    timer = setTimeout(next, secs * 1000);
    return () => { clearTimeout(timer); stop(); };
  },
  still(name, box, t) { const stop = this.mount(name, box); stop(); const cv = box.firstChild; PICS[name].draw(cv.getContext('2d'), t, PICS[name].cells ? 1 : cv.width / PICS[name].world[0]); },
};
})();
