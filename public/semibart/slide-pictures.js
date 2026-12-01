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
   window.SlidePics.mount(name, box) draws into box and returns stop().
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

const PICS = {
  nohumans: { cells: [48, 72], draw: noHumans },
  paperclips: { cells: [96, 144], draw: paperclips },
  rocket: { world: [600, 900], draw: rocket },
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
    pic.draw(g, 0, S); raf = requestAnimationFrame(loop);
    return () => { on = false; cancelAnimationFrame(raf); };
  },
  still(name, box, t) { const stop = this.mount(name, box); stop(); const cv = box.firstChild; PICS[name].draw(cv.getContext('2d'), t, PICS[name].cells ? 1 : cv.width / PICS[name].world[0]); },
};
})();
