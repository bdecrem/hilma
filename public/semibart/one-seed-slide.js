/* ============================================================
   one seed, for Bart's talk (slide 1 of "How to use AI", Study 16).
   The piece is /one-seed.html (recipe: docs/opus55/one-seed.md): its drawings,
   its shots and its timing are copied here. What is changed, for the slide:
   - the slot as it is: 24 x 36 cqw (2 : 3), under the close button. Every shot is a plain vertical
     crop of the 900 x 1600 original, 1350 tall (CROP below);
   - black all the way (Bart, Nov 30): no shot has a background of its own. The diagrams' lines and
     the pictures' things (the clock, the rain, the sprout, the flower, the moon) sit on the slide's
     black; the ground is one chalk line; the slot's edges fade, so nothing reads as a box;
   - the farmland shot is left out: without its map there is nothing left in it.
   No sound on a slide. window.OneSeed.mount(box) fills box and returns stop().
   ============================================================ */
(() => {
'use strict';
const VW = 900, VH = 1600;
const SCN = 2.6, NS = 12, T = SCN * NS;     // 31.2 s loop
const C = {
  cream: '#efe2c2', mint: '#d2e1d0', ink: '#26282b', guide: '#4a78b8',
  green: '#6c9b50', green2: '#4c7b3a', greenL: '#a5c886', yellow: '#f2c23a', yellow2: '#dd961d',
  soil: '#b8976d', soil2: '#8d6c4b', soil3: '#6e5238', seed: '#f8f4ea', brown: '#7a5a3a',
  chalk: 'rgba(236,228,206,.6)', navy0: '#16204a', navy1: '#0b1029', line: '#dfe7f5', pink: '#e8457f', amber: '#e6b450', cyan: '#8fd0e8',
};
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

// ---------- utils ----------
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, u) => a + (b - a) * u;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const eInOut = u => u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
const eOut = u => 1 - Math.pow(1 - u, 3);
const eIn = u => u * u * u;
function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const GOLD = 137.508 * Math.PI / 180;

let cv, g, CW = 900, CH = 1200;          // the canvas we draw into, in device pixels
let S = 1, PW = 900, PH = 1600;          // textures: S device px per world unit, PW x PH the world 900 x 1600
const tex = {};
function mk(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
function noiseImg(x, w, h, amt, fn) {
  const im = x.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - .5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; if (fn) fn(d, i); }
  x.putImageData(im, 0, 0);
}

// ============================================================
//  TEXTURES
// ============================================================
function stripes(a, b, extra) {
  const c = mk(PW, PH), x = c.getContext('2d'); x.scale(S, S);
  x.fillStyle = a; x.fillRect(0, 0, VW, VH);
  x.save(); x.translate(VW / 2, VH / 2); x.rotate(-.52);
  x.fillStyle = b;
  for (let i = -20; i < 20; i++) x.fillRect(-1400, i * 150, 2800, 72);
  x.restore();
  if (extra) extra(x);
  x.setTransform(1, 0, 0, 1, 0, 0);
  noiseImg(x, PW, PH, 16, (d, i) => { if (Math.random() < .004) { d[i] -= 30; d[i + 1] -= 30; d[i + 2] -= 34; } });
  return c;
}

function buildTextures() {
  tex.day = stripes(C.cream, C.mint);
  tex.warm = stripes('#f3e3bd', '#f5d990');
  tex.dusk = stripes('#3f4b7c', '#4c5a8e');
  // top-down farmland for the drift shot (taller than the screen, it scrolls)
  {
    const H = 2600, c = mk(PW, H * S), x = c.getContext('2d'); x.scale(S, S);
    const r = rng(12);
    x.fillStyle = '#e9ddb9'; x.fillRect(0, 0, VW, H);
    // fields on a jittered grid
    const fc = ['#d7dfae', '#c9d89c', '#e7d49c', '#dcc98f', '#b9cf92', '#e4dcb5', '#cfdca8'];
    const cols = 5, rows = 18, cw = VW / cols + 20, rh = H / rows;
    const P = (i, j) => [i * cw - 40 + (hash(i, j) - .5) * 60, j * rh + (hash(j, i + 7) - .5) * 60];
    for (let i = 0; i < cols + 1; i++) for (let j = 0; j < rows; j++) {
      const a = P(i, j), b = P(i + 1, j), cc = P(i + 1, j + 1), d = P(i, j + 1);
      x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.lineTo(...cc); x.lineTo(...d); x.closePath();
      x.fillStyle = fc[Math.floor(r() * fc.length)]; x.fill();
      x.save(); x.clip();
      const ang = r() * Math.PI, sp = 5 + r() * 5;
      x.strokeStyle = 'rgba(90,80,40,.18)'; x.lineWidth = 1;
      x.translate(a[0] + 60, a[1] + 60); x.rotate(ang);
      for (let k = -200; k < 200; k += sp) { x.beginPath(); x.moveTo(-200, k); x.lineTo(200, k); x.stroke(); }
      x.restore();
      x.strokeStyle = 'rgba(70,60,30,.35)'; x.lineWidth = 1.2; x.stroke();
    }
    // a river
    x.lineCap = 'round'; x.lineJoin = 'round';
    const river = [];
    for (let y = -20; y < H + 20; y += 20) river.push([560 + Math.sin(y / 260) * 140 + Math.sin(y / 90) * 30, y]);
    [[14, C.ink], [10, '#4a7fb8'], [3, '#8fb6dc']].forEach(([w, col]) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); river.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.stroke(); });
    // a lane
    x.strokeStyle = '#f6efd9'; x.lineWidth = 7; x.beginPath();
    for (let y = -20; y < H + 20; y += 20) x.lineTo(180 + Math.sin(y / 400 + 1) * 90, y); x.stroke();
    // tree clumps
    const clump = (cx, cy, n, spread) => {
      for (let k = 0; k < n; k++) {
        const a = r() * 6.283, d = Math.sqrt(r()) * spread, tx = cx + Math.cos(a) * d, ty = cy + Math.sin(a) * d * .8, rr = 7 + r() * 7;
        x.fillStyle = 'rgba(40,50,20,.35)'; x.beginPath(); x.arc(tx + 3, ty + 4, rr, 0, 6.283); x.fill();
        x.fillStyle = r() < .5 ? '#5f8f40' : '#4f7f35'; x.beginPath(); x.arc(tx, ty, rr, 0, 6.283); x.fill();
        x.strokeStyle = 'rgba(30,40,20,.7)'; x.lineWidth = 1.2; x.stroke();
        x.fillStyle = 'rgba(190,220,140,.55)'; x.beginPath(); x.arc(tx - rr * .3, ty - rr * .3, rr * .35, 0, 6.283); x.fill();
      }
    };
    for (let k = 0; k < 34; k++) clump(r() * VW, r() * H, 8 + Math.floor(r() * 26), 30 + r() * 60);
    for (let y = 0; y < H; y += 40) clump(560 + Math.sin(y / 260) * 140 + Math.sin(y / 90) * 30 + (r() < .5 ? -34 : 34), y, 3, 12);
    // farmhouses
    for (let k = 0; k < 8; k++) {
      const hx = r() * VW, hy = r() * H;
      x.fillStyle = '#d7735a'; x.fillRect(hx, hy, 26, 16); x.strokeStyle = C.ink; x.lineWidth = 1.2; x.strokeRect(hx, hy, 26, 16);
      x.beginPath(); x.moveTo(hx, hy + 8); x.lineTo(hx + 26, hy + 8); x.stroke();
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
    noiseImg(x, c.width, c.height, 14);
    tex.map = c; tex.mapH = H;
  }
  // grain for the illustrated shots
  {
    const c = mk(256, 256), x = c.getContext('2d');
    noiseImg(x, 256, 256, 0, (d, i) => { const w = Math.random() < .5; d[i] = d[i + 1] = d[i + 2] = w ? 255 : 20; d[i + 3] = Math.random() * 26; });
    tex.grain = g.createPattern(c, 'repeat');
  }
}

// ============================================================
//  DRAWING HELPERS
// ============================================================
function hatch(path, ang, gap, col, w = 1, box = [0, 0, VW, VH]) {
  g.save(); g.clip(path);
  g.strokeStyle = col; g.lineWidth = w;
  const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, R = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + 10;
  g.translate(cx, cy); g.rotate(ang);
  g.beginPath(); for (let k = -R; k < R; k += gap) { g.moveTo(-R, k); g.lineTo(R, k); } g.stroke();
  g.restore();
}
function drawOn(p, fn) {           // progressive stroke for blueprint lines
  if (p <= 0) return;
  if (p >= 1) { fn(); return; }
  g.save(); g.setLineDash([p * 3000, 99999]); fn(); g.restore();
}
function bpLine(w = 1.1, a = .85) { g.strokeStyle = `rgba(223,231,245,${a})`; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; }
function label(text, x, y, a = .55, align = 'left', size = 14) {
  g.fillStyle = `rgba(223,231,245,${a})`; g.font = `500 ${size}px ${MONO}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(text, x, y);
}
function inset(x, y, r, p, content, leader) {
  if (p <= 0) return;
  g.save(); g.globalAlpha *= clamp(p * 2);
  bpLine(1, .7);
  drawOn(p, () => { g.beginPath(); g.arc(x, y, r, -Math.PI / 2, Math.PI * 1.5); g.stroke(); });
  g.strokeStyle = 'rgba(223,231,245,.25)'; g.beginPath(); g.arc(x, y, r + 7, 0, 6.283); g.stroke();
  for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; g.beginPath(); g.moveTo(x + Math.cos(a) * (r + 7), y + Math.sin(a) * (r + 7)); g.lineTo(x + Math.cos(a) * (r + (i % 6 ? 10 : 14)), y + Math.sin(a) * (r + (i % 6 ? 10 : 14))); g.stroke(); }
  g.fillStyle = 'rgba(18,16,12,.75)'; g.beginPath(); g.arc(x, y, r - 1, 0, 6.283); g.fill();
  if (leader) {
    const [lx, ly] = leader, a = Math.atan2(ly - y, lx - x);
    bpLine(.9, .45); drawOn(seg(p, .3, 1), () => { g.beginPath(); g.moveTo(x + Math.cos(a) * (r + 14), y + Math.sin(a) * (r + 14)); g.lineTo(lx, ly); g.stroke(); });
    g.fillStyle = C.line; g.beginPath(); g.arc(lx, ly, 2.5, 0, 6.283); g.fill();
  }
  g.save(); g.beginPath(); g.arc(x, y, r - 2, 0, 6.283); g.clip(); g.translate(x, y); content(seg(p, .3, 1)); g.restore();
  g.restore();
}
let dialT = null;
function dial(t) { dialT = t; }
function drawDial(t) {       // the instrument's signature, top right, every diagram shot
  const x = 800, y = 110;
  bpLine(1, .55); g.beginPath(); g.arc(x, y, 22, 0, 6.283); g.stroke();
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; g.beginPath(); g.moveTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26); g.lineTo(x + Math.cos(a) * 31, y + Math.sin(a) * 31); g.stroke(); }
  const a = t * .8; bpLine(1.4, .9); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); g.stroke();
  g.fillStyle = C.line; g.beginPath(); g.arc(x + Math.cos(a) * 30, y + Math.sin(a) * 30, 2.5, 0, 6.283); g.fill();
}
function ruler(x, y0, y1, p, marks = 5) {
  bpLine(.9, .5);
  drawOn(p, () => { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); });
  const n = Math.floor((y1 - y0) / 16 * p);
  for (let i = 0; i <= n; i++) { const y = y0 + i * 16; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (i % marks ? 6 : 12), y); g.stroke(); }
}
function dimension(x0, y0, x1, y1, p, text) {
  bpLine(.9, .55);
  drawOn(p, () => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); });
  const a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a) * 8, ny = Math.cos(a) * 8;
  if (p > .1) { g.beginPath(); g.moveTo(x0 - nx, y0 - ny); g.lineTo(x0 + nx, y0 + ny); g.moveTo(x1 - nx, y1 - ny); g.lineTo(x1 + nx, y1 + ny); g.stroke(); }
  if (text && p > .8) label(text, (x0 + x1) / 2 - nx * 2.4, (y0 + y1) / 2 - ny * 2.4, .6 * seg(p, .8, 1), 'center', 13);
}
function pinkRing(x, y, rx, ry, p, rot = 0) {
  if (p <= 0) return;
  g.save(); g.strokeStyle = C.pink; g.lineWidth = 2.2;
  drawOn(p, () => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, -2.6, -2.6 + 6.6); g.stroke(); });
  g.restore();
}
function guides(x, y, r, a = .35) {  // faint measuring overlay on the illustrated shots
  g.strokeStyle = `rgba(74,120,184,${a})`; g.lineWidth = 1.2;
  g.beginPath(); g.arc(x, y, r, 0, 6.283); g.stroke();
  g.beginPath(); g.arc(x, y, r + 26, 0, 6.283); g.stroke();
  g.setLineDash([6, 6]); g.beginPath(); g.moveTo(x, y - r - 160); g.lineTo(x, y - r); g.stroke(); g.setLineDash([]);
}
function sideRuler(x, y0, y1, bracket) {
  g.strokeStyle = 'rgba(74,120,184,.7)'; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke();
  for (let y = y0, i = 0; y <= y1; y += 14, i++) { g.beginPath(); g.moveTo(x, y); g.lineTo(x - (i % 5 ? 7 : 14), y); g.stroke(); }
  if (bracket) { g.strokeStyle = 'rgba(221,150,29,.85)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 26, bracket[0]); g.lineTo(x - 30, bracket[0]); g.lineTo(x - 30, bracket[1]); g.lineTo(x - 26, bracket[1]); g.stroke(); }
}
function dashedArrow(x0, y0, x1, y1, a = .7, col = '74,120,184') {
  g.strokeStyle = `rgba(${col},${a})`; g.lineWidth = 1.6; g.setLineDash([6, 6]);
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]);
  const an = Math.atan2(y1 - y0, x1 - x0);
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - Math.cos(an - .4) * 10, y1 - Math.sin(an - .4) * 10); g.moveTo(x1, y1); g.lineTo(x1 - Math.cos(an + .4) * 10, y1 - Math.sin(an + .4) * 10); g.stroke();
}

// illustrated free seed (side view): achene, beak, a fan of filaments
function seedI(x, y, s, rot, alpha = 1) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s); g.globalAlpha *= alpha;
  g.lineCap = 'round';
  g.strokeStyle = C.ink; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 44); g.stroke();
  g.fillStyle = C.brown; g.beginPath(); g.ellipse(0, 54, 3.6, 11, 0, 0, 6.283); g.fill(); g.stroke();
  for (let i = 0; i < 17; i++) {
    const a = -Math.PI + .25 + i / 16 * (Math.PI - .5), L = 34;
    const ex = Math.cos(a) * L, ey = Math.sin(a) * L * .85;
    g.strokeStyle = C.ink; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(ex * .5, ey * .5 - 4, ex, ey); g.stroke();
    g.strokeStyle = C.seed; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(ex * .5, ey * .5 - 4, ex, ey); g.stroke();
  }
  g.restore();
}

// fibonacci sphere (seed head)
const SPHERE = []; { const n = 120; for (let i = 0; i < n; i++) { const y = 1 - (i + .5) / n * 2, r = Math.sqrt(1 - y * y), th = i * GOLD; SPHERE.push([Math.cos(th) * r, y, Math.sin(th) * r]); } }
function seedHead(cx, cy, R, rotY, sway, missing, style, open = 1) {
  if (style === 'ink') { const hg = g.createRadialGradient(cx, cy, R * .2, cx, cy, R * 1.25 * open); hg.addColorStop(0, 'rgba(255,253,244,.55)'); hg.addColorStop(1, 'rgba(255,253,244,0)'); g.fillStyle = hg; g.beginPath(); g.arc(cx, cy, R * 1.25 * open + 1, 0, 6.283); g.fill(); }
  const pts = SPHERE.map((p, i) => {
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const x = p[0] * c + p[2] * s, z = -p[0] * s + p[2] * c, y = p[1];
    return { i, x, y, z };
  }).sort((a, b) => a.z - b.z);
  for (const p of pts) {
    if (missing && missing.has(p.i)) continue;
    const depth = (p.z + 1) / 2;
    const ex = cx + (p.x * R + sway * (1 - p.y) * 10) * open, ey = cy + p.y * R * open;
    if (style === 'ink') {
      g.globalAlpha = .45 + .55 * depth;
      g.strokeStyle = 'rgba(38,40,43,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx + p.x * 16, cy + p.y * 16); g.lineTo(ex, ey); g.stroke();
      const n = 10, L = 17 * open;
      for (let k = 0; k < n; k++) {
        const a = k / n * 6.283 + p.i;
        g.strokeStyle = 'rgba(38,40,43,.38)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex + Math.cos(a) * L, ey + Math.sin(a) * L); g.stroke();
      }
      for (let k = 0; k < n; k++) {
        const a = k / n * 6.283 + p.i;
        g.strokeStyle = '#fffdf6'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex + Math.cos(a) * L, ey + Math.sin(a) * L); g.stroke();
      }
    } else {
      g.globalAlpha = .18 + .7 * depth;
      bpLine(.8, .6); g.beginPath(); g.moveTo(cx, cy); g.lineTo(ex, ey); g.stroke();
      g.fillStyle = C.line; g.beginPath(); g.arc(ex, ey, 1.4 + depth * 1.6, 0, 6.283); g.fill();
    }
  }
  g.globalAlpha = 1;
  if (style === 'ink') {
    g.fillStyle = '#b89a5a'; g.beginPath(); g.arc(cx, cy, 15, 0, 6.283); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.6; g.stroke();
    g.fillStyle = 'rgba(80,60,30,.5)'; for (let k = 0; k < 14; k++) { g.beginPath(); g.arc(cx + Math.cos(k * 2.4) * 8 * Math.sqrt(k / 14), cy + Math.sin(k * 2.4) * 8 * Math.sqrt(k / 14), 1.3, 0, 6.283); g.fill(); }
  }
  return pts;
}

function stem(x0, y0, x1, y1, w = 11, bend = 30) {
  const p = new Path2D(); const mx = (x0 + x1) / 2 + bend;
  p.moveTo(x0 - w / 2, y0); p.quadraticCurveTo(mx - w / 2, (y0 + y1) / 2, x1 - w / 2, y1); p.lineTo(x1 + w / 2, y1); p.quadraticCurveTo(mx + w / 2, (y0 + y1) / 2, x0 + w / 2, y0); p.closePath();
  g.fillStyle = C.greenL; g.fill(p); hatch(p, .3, 5, 'rgba(60,90,40,.35)');
  g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(p);
}

function toothedLeaf(len, wid, teeth = 6) {   // dandelion leaf pointing +x
  const p = new Path2D(); p.moveTo(0, 0);
  for (let i = 1; i <= teeth; i++) { const u = i / teeth, x = u * len, w = wid * Math.sin(Math.PI * Math.pow(u, .8)) ; p.lineTo(x - len / teeth * .55, -w * .55); p.lineTo(x, -w); }
  p.lineTo(len + 8, 0);
  for (let i = teeth; i >= 1; i--) { const u = i / teeth, x = u * len, w = wid * Math.sin(Math.PI * Math.pow(u, .8)); p.lineTo(x, w); p.lineTo(x - len / teeth * .55, w * .55); }
  p.closePath(); return p;
}

// ============================================================
//  THE TWELVE SHOTS  (u = 0..1 within the shot, t = global)
// ============================================================
const SEED_K = 7;   // the seed that leaves
const SCENES = [
  // 1 — illustration: the clock gives up one seed
  (u, t) => {
    const hx = 440, hy = 640, sway = Math.sin(t * 1.3) * .6 + (u > .35 && u < .6 ? Math.sin((u - .35) * 25) * 1.2 : 0);
    guides(hx, hy, 205); sideRuler(820, 330, 1000, [520, 760]);
    // floating seeds already out
    [[140, 360, .9, 1], [690, 250, .7, 2], [760, 1120, .8, 3]].forEach(([x, y, s, k]) => seedI(x + Math.sin(t + k) * 14 + u * 30, y - u * 40, s, Math.sin(t * .9 + k) * .2));
    // grass
    for (let i = 0; i < 26; i++) {
      const x = i * 36 + hash(i, 1) * 20 - 10, h = 120 + hash(i, 2) * 160, b = (hash(i, 3) - .5) * 60 + Math.sin(t * 1.5 + i) * 6;
      const p = new Path2D(); p.moveTo(x - 7, VH); p.quadraticCurveTo(x - 2, VH - h * .6, x + b, VH - h); p.quadraticCurveTo(x + 4, VH - h * .6, x + 8, VH); p.closePath();
      g.fillStyle = i % 3 ? C.green : C.green2; g.fill(p); g.strokeStyle = C.ink; g.lineWidth = 1.6; g.stroke(p);
    }
    stem(470, VH, hx, hy + 14, 12, -40);
    const missing = new Set(u > .42 ? [SEED_K] : []);
    seedHead(hx, hy, 172, t * .15, sway, missing, 'ink');
    // the one that goes
    if (u > .42) {
      const v = eIn(seg(u, .42, 1));
      const x = lerp(hx + 110, 980, v) + Math.sin(u * 14) * 10, y = lerp(hy - 80, 80, v) - Math.sin(v * 3) * 60;
      seedI(x, y, 1.15, -.3 + Math.sin(u * 9) * .25);
      g.strokeStyle = 'rgba(74,120,184,.6)'; g.lineWidth = 1.4; g.setLineDash([5, 7]);
      g.beginPath(); g.moveTo(hx + 110, hy - 80); g.quadraticCurveTo(lerp(hx + 110, x, .5), lerp(hy - 80, y, .5) - 40, x, y + 40); g.stroke(); g.setLineDash([]);
    }
    dashedArrow(90, 900, 250, 820, .55); dashedArrow(110, 960, 270, 880, .45);
  },
  // 2 — diagram: the seed and the ring of air above it
  (u, t) => {
    /* no background: the slide's black shows through */ dial(t);
    const P = { x: 450, y: 820 };
    // beak + achene
    bpLine(1.3, .9);
    drawOn(seg(u, 0, .15), () => { g.beginPath(); g.moveTo(P.x, P.y); g.lineTo(P.x, 1120); g.stroke(); });
    if (u > .1) {
      g.beginPath(); g.ellipse(P.x, 1170, 11, 50, 0, 0, 6.283); g.stroke();
      for (let i = 0; i < 6; i++) { const y = 1140 + i * 10; g.beginPath(); g.moveTo(P.x - 11, y); g.lineTo(P.x - 18, y - 6); g.moveTo(P.x + 11, y); g.lineTo(P.x + 18, y - 6); g.stroke(); }
    }
    // the pappus: ~100 filaments fanning up
    const fp = seg(u, .08, .5);
    for (let i = 0; i < 100; i++) {
      const a = -Math.PI + .12 + i / 99 * (Math.PI - .24), L = 250 + hash(i, 4) * 20;
      const ex = P.x + Math.cos(a) * L, ey = P.y + Math.sin(a) * L * .78;
      const pi = seg(fp, i / 140, i / 140 + .3);
      if (pi <= 0) continue;
      bpLine(.7, .55 + .3 * hash(i, 5));
      g.beginPath(); g.moveTo(P.x, P.y); g.quadraticCurveTo(lerp(P.x, ex, .5), lerp(P.y, ey, .5) - 16, lerp(P.x, ex, pi), lerp(P.y, ey, pi)); g.stroke();
      if (pi >= 1) { g.fillStyle = C.line; g.beginPath(); g.arc(ex, ey, 1.4, 0, 6.283); g.fill(); }
    }
    // the separated vortex ring
    const rp = seg(u, .45, .7), ry = 470;
    if (rp > 0) {
      g.save(); g.shadowColor = 'rgba(143,208,232,.6)'; g.shadowBlur = 14;
      bpLine(1.4, .9); g.strokeStyle = 'rgba(143,208,232,.9)';
      drawOn(rp, () => { g.beginPath(); g.ellipse(P.x, ry, 160, 38, 0, 0, 6.283); g.stroke(); });
      g.restore();
      for (let k = 0; k < 10; k++) {
        const a = k / 10 * 6.283 + t * 1.6, x = P.x + Math.cos(a) * 160, y = ry + Math.sin(a) * 38;
        g.save(); g.translate(x, y); g.globalAlpha = rp;
        bpLine(1, .7); g.beginPath(); g.ellipse(0, 0, 9, 14, 0, -1, 4.2); g.stroke();
        g.restore();
      }
    }
    // streamlines rising through the fan and curling in
    if (u > .3) {
      g.save(); g.setLineDash([4, 8]); g.lineDashOffset = -t * 40; bpLine(1, .45 * seg(u, .3, .5));
      for (let k = -3; k <= 3; k++) {
        if (!k) continue;
        const x0 = P.x + k * 60;
        g.beginPath(); g.moveTo(x0, 1300); g.bezierCurveTo(x0 + k * 10, 900, P.x + k * 40, 560, P.x + Math.sign(k) * 150, ry + 20); g.stroke();
      }
      g.restore();
    }
    pinkRing(P.x, ry, 190, 64, seg(u, .7, .85));
    dimension(P.x - 250, 900, P.x + 250, 900, seg(u, .5, .7), '14 mm');
    ruler(780, 440, 1180, seg(u, .3, .6));
    if (u > .6) { label('v ↓ 0.39 m/s', 770, 1210, .6 * seg(u, .6, .75), 'right'); label('separated vortex ring', P.x, ry - 70, .6 * seg(u, .75, .9), 'center'); }
    inset(140, 330, 64, seg(u, .15, .45), p => { bpLine(.8, .7); for (let i = 0; i < 26; i++) { const a = i * GOLD, r = 5 * Math.sqrt(i) * p; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, 3, 0, 6.283); g.stroke(); } }, [P.x - 200, P.y - 120]);
    inset(140, 1260, 58, seg(u, .35, .65), p => { bpLine(1, .7); g.beginPath(); g.ellipse(0, 0, 10, 40 * p, 0, 0, 6.283); g.stroke(); for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(-10, i * 9); g.lineTo(-18, i * 9 - 6); g.moveTo(10, i * 9); g.lineTo(18, i * 9 - 6); g.stroke(); } }, [P.x - 16, 1170]);
  },
  // 3 — illustration: over the farmland, from above
  (u, t) => {
    const off = lerp(0, tex.mapH - VH - 200, eInOut(u) * .45 + u * .1);
    g.drawImage(tex.map, 0, off * S, PW, PH, 0, 0, VW, VH);
    const x = 300 + u * 260 + Math.sin(u * 8) * 30, y = 900 - u * 280 + Math.cos(u * 6) * 24;
    // trajectory
    g.strokeStyle = 'rgba(74,120,184,.8)'; g.lineWidth = 2; g.setLineDash([7, 7]);
    g.beginPath(); for (let k = 0; k <= 40; k++) { const v = u * k / 40; g.lineTo(300 + v * 260 + Math.sin(v * 8) * 30, 900 - v * 280 + Math.cos(v * 6) * 24 + (u - v) * 520); } g.stroke(); g.setLineDash([]);
    // shadow on the fields
    g.fillStyle = 'rgba(40,40,20,.22)'; g.beginPath(); g.arc(x + 70, y + 110, 26, 0, 6.283); g.fill();
    // the seed from above: a star of filaments
    g.save(); g.translate(x, y); g.rotate(t * .8);
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 28; k++) {
      const a = k / 28 * 6.283, L = 44;
      g.strokeStyle = pass ? C.seed : C.ink; g.lineWidth = pass ? 1.4 : 3; g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.stroke();
    }
    g.fillStyle = C.brown; g.beginPath(); g.arc(0, 0, 5, 0, 6.283); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.5; g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(221,150,29,.9)'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 62, 0, 6.283); g.stroke();
  },
  // 4 — diagram: the wind field
  (u, t) => {
    /* no background: the slide's black shows through */ dial(t);
    g.save(); g.setLineDash([10, 12]); g.lineDashOffset = -t * 60;
    for (let k = 0; k < 16; k++) {
      const y0 = 260 + k * 62; bpLine(1, .25 + .15 * (k % 2));
      drawOn(seg(u, k * .02, .35 + k * .02), () => { g.beginPath(); for (let x = 0; x <= VW; x += 20) g.lineTo(x, y0 + Math.sin(x / 120 + k + t * .6) * 14 + (Math.abs(x - 400) < 110 ? -Math.cos((x - 400) / 110 * Math.PI / 2) * 40 : 0)); g.stroke(); });
    }
    g.restore();
    // the thermal: a rising helix
    const hp = seg(u, .15, .5);
    bpLine(1.1, .7); g.strokeStyle = 'rgba(230,180,80,.75)';
    for (let k = 0; k < 9; k++) { const y = 1150 - k * 90; if (k / 9 > hp) break; g.beginPath(); g.ellipse(400, y, 60 + k * 6, 14, 0, 0, 6.283); g.stroke(); }
    label('thermal', 400, 1220, .55 * hp, 'center');
    // the seed's path + time markers
    const path = v => { const th = seg(v, .3, .6), up = Math.sin(th * Math.PI / 2); return [90 + v * 640 + Math.sin(th * Math.PI * 4) * 50 * Math.sin(th * Math.PI), 420 + v * 520 - up * 420 + Math.pow(seg(v, .6, 1), 1.6) * 520]; };
    const pp = seg(u, .3, .85);
    g.setLineDash([3, 6]); bpLine(1.6, .9);
    g.beginPath(); for (let k = 0; k <= 80 * pp; k++) g.lineTo(...path(k / 80)); g.stroke(); g.setLineDash([]);
    for (let k = 1; k <= 10; k++) { if (k / 10 > pp) break; const [x, y] = path(k / 10); g.fillStyle = C.line; g.beginPath(); g.arc(x, y, 3, 0, 6.283); g.fill(); label(`t+${k * 6}m`, x + 10, y - 12, .4, 'left', 11); }
    if (pp > 0) { const [x, y] = path(pp); g.save(); g.shadowColor = C.cyan; g.shadowBlur = 16; g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 5, 0, 6.283); g.fill(); g.restore(); }
    const [lx, ly] = path(1); pinkRing(lx, ly, 26, 26, seg(u, .85, 1));
    if (u > .9) label('landfall · 3.1 km', lx - 34, ly + 44, .7, 'right');
    // altitude plot on the left
    ruler(50, 300, 1100, seg(u, 0, .3));
    bpLine(1.2, .7); drawOn(seg(u, .3, .85), () => { g.beginPath(); for (let k = 0; k <= 60; k++) { const v = k / 60, [, y] = path(v); g.lineTo(76 + v * 150, 1180 - (1080 - y) * .35); } g.stroke(); });
    label('altitude', 76, 1205, .45 * seg(u, .3, .5));
    // wind rose + histogram
    inset(160, 1390, 62, seg(u, .2, .5), p => { bpLine(1, .7); for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, L = (14 + hash(k, 2) * 40) * p; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.stroke(); } g.fillStyle = C.pink; g.beginPath(); g.arc(Math.cos(.3) * 48 * p, Math.sin(.3) * 48 * p, 3, 0, 6.283); g.fill(); });
    for (let k = 0; k < 14; k++) { const h = (10 + hash(k, 9) * 60) * seg(u, .4 + k * .02, .6 + k * .02); bpLine(1, .55); g.strokeRect(300 + k * 26, 1440 - h, 16, h); }
    bpLine(.8, .4); g.beginPath(); g.moveTo(290, 1446); g.lineTo(680, 1446); g.stroke();
  },
  // 5 — illustration: rain, and a crack in the ground
  (u, t) => {
    const gy = 860;
    // soft cloud masses (on black, the light ones are faint wisps, not a grey block)
    for (let i = 0; i < 16; i++) { const x = hash(i, 11) * VW, y = 60 + hash(i, 12) * 380, r = 140 + hash(i, 13) * 200; const cg = g.createRadialGradient(x, y, 0, x, y, r); const dark = i % 3 !== 0; cg.addColorStop(0, dark ? 'rgba(52,56,70,.45)' : 'rgba(170,176,190,.12)'); cg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = cg; g.fillRect(x - r, y - r, r * 2, r * 2); }
    // soil cross-section
    const soil = new Path2D(); soil.moveTo(0, gy); for (let x = 0; x <= VW; x += 30) soil.lineTo(x, gy + Math.sin(x / 70) * 6); soil.lineTo(VW, VH); soil.lineTo(0, VH); soil.closePath();
    // worm
    g.strokeStyle = '#d98a86'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath();
    for (let k = 0; k <= 20; k++) g.lineTo(640 + k * 7, 1300 + Math.sin(k * .6 + t * 2) * 8); g.stroke();
    g.strokeStyle = C.ink; g.lineWidth = 1; for (let k = 2; k < 20; k += 3) { const x = 640 + k * 7; g.beginPath(); g.moveTo(x, 1295 + Math.sin(k * .6 + t * 2) * 8); g.lineTo(x, 1305 + Math.sin(k * .6 + t * 2) * 8); g.stroke(); }
    // the crack
    const crack = new Path2D(); crack.moveTo(430, gy - 2); crack.lineTo(452, gy + 70); crack.lineTo(446, gy + 120); crack.lineTo(460, gy + 70); crack.lineTo(482, gy - 2); crack.closePath();
    // the ground: one chalk line, the crack a notch in it
    g.strokeStyle = C.chalk; g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, gy);
    for (let x = 30; x <= 420; x += 30) g.lineTo(x, gy + Math.sin(x / 70) * 6);
    g.lineTo(430, gy - 2); g.lineTo(452, gy + 70); g.lineTo(446, gy + 120); g.lineTo(460, gy + 70); g.lineTo(482, gy - 2);
    for (let x = 510; x <= VW; x += 30) g.lineTo(x, gy + Math.sin(x / 70) * 6);
    g.stroke();
    // grass on top
    for (let i = 0; i < 60; i++) { const x = i * 15 + hash(i, 5) * 10, h = 14 + hash(i, 6) * 26; g.strokeStyle = i % 4 ? '#3e5c33' : '#5f8a45'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, gy + 2); g.lineTo(x + (hash(i, 7) - .5) * 12, gy - h); g.stroke(); }
    // puddles
    [[160, gy + 8, 60], [720, gy + 10, 48]].forEach(([x, y, w]) => { g.fillStyle = 'rgba(160,175,190,.85)'; g.beginPath(); g.ellipse(x, y, w, 7, 0, 0, 6.283); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.5; g.stroke(); });
    // rain
    g.strokeStyle = 'rgba(220,228,240,.55)'; g.lineWidth = 1.4;
    for (let i = 0; i < 140; i++) { const x = (hash(i, 1) * 1100 + t * 260) % 1100 - 100, y = (hash(i, 2) * 1000 + t * 1300) % 1000 - 100; if (y > gy) continue; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 7, y + 26); g.stroke(); }
    // the seed comes down, drops its parachute, slips into the crack
    const d = eInOut(seg(u, 0, .45)), sx = lerp(560, 456, d), sy = lerp(-40, gy - 118, d);
    if (u < .55) seedI(sx, sy, 2, lerp(.4, 0, d) + Math.sin(u * 20) * .1 * (1 - d));
    else {
      const k = seg(u, .55, .85);
      // pappus drifts off
      seedI(456 + k * 160, gy - 60 - k * 120, 2, .5 + k, 1 - k);
      g.fillStyle = C.brown; g.strokeStyle = C.ink; g.lineWidth = 1.5;
      g.beginPath(); g.ellipse(456, lerp(gy + 5, gy + 86, eInOut(k)), 5, 15, .1, 0, 6.283); g.fill(); g.stroke();
      // water follows it down
      for (let i = 0; i < 5; i++) { const y = gy - 20 + ((u * 3 + i * .2) % 1) * 110; g.fillStyle = 'rgba(120,170,220,.9)'; g.beginPath(); g.arc(453 + (i % 2) * 5, y, 3.2, 0, 6.283); g.fill(); }
    }
  },
  // 6 — diagram: germination
  (u, t) => {
    /* no background: the slide's black shows through */ dial(t);
    const cx = 450, cy = 700;
    // soil line
    bpLine(1, .45); g.beginPath(); for (let x = 0; x <= VW; x += 10) g.lineTo(x, 420 + Math.sin(x / 50) * 4); g.stroke();
    label('soil surface', 40, 395, .4);
    // seed coat
    const coat = new Path2D(); coat.ellipse(cx, cy, 90, 250, 0, 0, 6.283);
    g.save(); g.clip(coat);
    bpLine(.6, .12);
    for (let y = cy - 260; y < cy + 260; y += 18) for (let x = cx - 100; x < cx + 100; x += 21) { const ox = (Math.round((y - cy) / 18) % 2) * 10.5; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; g.lineTo(x + ox + Math.cos(a) * 9, y + Math.sin(a) * 9); } g.closePath(); g.stroke(); }
    g.restore();
    bpLine(1.5, .9); drawOn(seg(u, 0, .25), () => g.stroke(coat));
    bpLine(1, .5); g.beginPath(); g.ellipse(cx, cy, 80, 238, 0, 0, 6.283); g.stroke();
    // embryo: two cotyledons + radicle
    bpLine(1.2, .75);
    drawOn(seg(u, .1, .35), () => { g.beginPath(); g.ellipse(cx - 22, cy - 60, 20, 120, .05, 0, 6.283); g.stroke(); g.beginPath(); g.ellipse(cx + 22, cy - 60, 20, 120, -.05, 0, 6.283); g.stroke(); g.beginPath(); g.moveTo(cx, cy + 60); g.lineTo(cx, cy + 200); g.stroke(); });
    // water molecules drifting in
    for (let i = 0; i < 34; i++) {
      const a = hash(i, 1) * 6.283, d0 = 420 + hash(i, 2) * 200, v = seg(u, hash(i, 3) * .3, .55 + hash(i, 3) * .3);
      const d = lerp(d0, 110, eInOut(v));
      const x = cx + Math.cos(a) * d * .8, y = cy + Math.sin(a) * d;
      if (v >= 1) continue;
      g.save(); g.translate(x, y); g.rotate(a + t);
      bpLine(1, .7); g.beginPath(); g.arc(0, 0, 6, 0, 6.283); g.stroke();
      g.beginPath(); g.arc(Math.cos(.9) * 10, Math.sin(.9) * 10, 3.5, 0, 6.283); g.stroke(); g.beginPath(); g.arc(Math.cos(-.9 + Math.PI) * 10, Math.sin(-.9 + Math.PI) * 10, 3.5, 0, 6.283); g.stroke();
      g.restore();
    }
    // the coat splits, the root goes down, the shoot hooks up
    const sp = seg(u, .45, .55);
    if (sp > 0) { g.strokeStyle = C.pink; g.lineWidth = 2.4; g.beginPath(); g.moveTo(cx - 14, cy + 238); g.lineTo(cx + 14, cy + 262); g.moveTo(cx + 14, cy + 238); g.lineTo(cx - 14, cy + 262); g.globalAlpha = 1 - seg(u, .6, .7); g.stroke(); g.globalAlpha = 1; }
    const rp = seg(u, .5, 1);
    if (rp > 0) {
      g.save(); g.shadowColor = C.cyan; g.shadowBlur = 10; bpLine(2, 1);
      g.beginPath(); for (let k = 0; k <= 60 * rp; k++) { const v = k / 60; g.lineTo(cx + Math.sin(v * 5) * 18, cy + 250 + v * 480); } g.stroke(); g.restore();
      bpLine(.8, .55);
      for (let k = 6; k <= 60 * rp; k += 3) { const v = k / 60, x = cx + Math.sin(v * 5) * 18, y = cy + 250 + v * 480, L = 16 * Math.min(1, (rp - v) * 5); g.beginPath(); g.moveTo(x, y); g.lineTo(x - L, y + 5); g.moveTo(x, y); g.lineTo(x + L, y + 5); g.stroke(); }
      label('radicle', cx + 40, cy + 250 + 480 * rp, .6);
    }
    const hp = seg(u, .7, 1);
    if (hp > 0) { bpLine(2, .95); g.beginPath(); g.moveTo(cx, cy - 250); g.bezierCurveTo(cx, cy - 250 - 160 * hp, cx + 60 * hp, cy - 250 - 200 * hp, cx + 70 * hp, cy - 250 - 140 * hp); g.stroke(); label('hypocotyl hook', cx + 90, cy - 380, .6 * hp); }
    label('H₂O', 120, 560, .5 * seg(u, .1, .3));
    inset(140, 1300, 60, seg(u, .2, .5), p => { bpLine(1, .7); g.strokeRect(-7, -38, 14, 64); g.beginPath(); g.arc(0, 36, 12, 0, 6.283); g.stroke(); g.fillStyle = C.pink; g.fillRect(-4, 34 - 50 * p, 8, 50 * p); g.beginPath(); g.arc(0, 36, 8, 0, 6.283); g.fill(); }, [cx - 80, cy + 120]);
    label('12 °C', 140, 1390, .55 * seg(u, .4, .5), 'center');
    inset(760, 1300, 60, seg(u, .3, .6), p => { bpLine(1, .7); g.beginPath(); g.arc(0, 8, 40, Math.PI, 0); g.stroke(); const a = Math.PI + p * 2.4; bpLine(1.6, .95); g.beginPath(); g.moveTo(0, 8); g.lineTo(Math.cos(a) * 36, 8 + Math.sin(a) * 36); g.stroke(); }, [cx + 90, cy + 60]);
    label('moisture 31%', 760, 1390, .55 * seg(u, .5, .6), 'center');
  },
  // 7 — illustration: the sprout and its first leaves
  (u, t) => {
    const gy = 1120, cx = 450;
    // sun rays from the corner
    g.strokeStyle = 'rgba(221,150,29,.7)'; g.lineWidth = 2.5;
    for (let k = 0; k < 7; k++) { const a = 2.1 + k * .16; g.beginPath(); g.moveTo(900 + Math.cos(a) * 120, -40 + Math.sin(a) * 120); g.lineTo(900 + Math.cos(a) * (260 + Math.sin(t * 2 + k) * 20), -40 + Math.sin(a) * (260 + Math.sin(t * 2 + k) * 20)); g.stroke(); }
    // soil section
    g.strokeStyle = C.chalk; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, gy); g.lineTo(VW, gy); g.stroke();   // the ground
    // taproot drawing down
    const rp = seg(u, 0, .8);
    g.strokeStyle = '#e8dcc0'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); for (let k = 0; k <= 40 * rp; k++) { const v = k / 40; g.lineTo(cx + Math.sin(v * 6) * 12, gy + v * 400); } g.stroke();
    g.strokeStyle = C.ink; g.lineWidth = 1.5; g.stroke();
    // stem up
    const sh = eOut(seg(u, 0, .3)) * 90;
    g.strokeStyle = C.green2; g.lineWidth = 8; g.beginPath(); g.moveTo(cx, gy); g.lineTo(cx, gy - sh); g.stroke();
    g.strokeStyle = C.ink; g.lineWidth = 1.4; g.beginPath(); g.moveTo(cx - 4, gy); g.lineTo(cx - 4, gy - sh); g.moveTo(cx + 4, gy); g.lineTo(cx + 4, gy - sh); g.stroke();
    // cotyledons
    const co = eOut(seg(u, .25, .45));
    [-1, 1].forEach(s => { g.save(); g.translate(cx, gy - sh); g.rotate(s * lerp(.1, 1.1, co)); g.scale(co, co); const p = new Path2D(); p.ellipse(0, -30, 13, 30, 0, 0, 6.283); g.fillStyle = C.greenL; g.fill(p); g.strokeStyle = C.ink; g.lineWidth = 1.6 / Math.max(co, .1); g.stroke(p); g.restore(); });
    // the rosette unfurls, leaf by leaf
    const leaves = [[-1, .15, 1], [1, .25, .95], [-1, .5, .85], [1, .62, .8], [-1, .9, .7], [1, 1.05, .65]];
    leaves.forEach(([s, lift, sc], i) => {
      const lu = eOut(seg(u, .4 + i * .08, .62 + i * .08));
      if (lu <= 0) return;
      g.save(); g.translate(cx, gy - 6); g.scale(s, 1); g.rotate(-lift * lu - (1 - lu) * 1.3);
      const L = 330 * sc * lu, p = toothedLeaf(L, 46 * sc * lu, 6);
      g.fillStyle = i % 2 ? C.green : C.green2; g.fill(p);
      hatch(p, .5, 6, 'rgba(30,50,20,.3)', 1, [0, -60, L, 60]);
      g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(p);
      g.strokeStyle = 'rgba(240,235,200,.75)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(L, 0); g.stroke();
      g.restore();
    });
    // measuring overlay
    guides(cx, gy - 40, 150, .3);
    sideRuler(820, 700, gy, [gy - 180, gy]);
    dashedArrow(160, 1060, 160, 900, .55); dashedArrow(740, 1060, 740, 920, .55);
  },
  // 8 — diagram: leaves at the golden angle
  (u, t) => {
    /* no background: the slide's black shows through */ dial(t);
    const cx = 450, cy = 780;
    bpLine(.8, .25); [120, 240, 360].forEach(r => { g.beginPath(); g.arc(cx, cy, r, 0, 6.283); g.stroke(); });
    for (let k = 0; k < 72; k++) { const a = k / 72 * 6.283; bpLine(.8, .35); g.beginPath(); g.moveTo(cx + Math.cos(a) * 372, cy + Math.sin(a) * 372); g.lineTo(cx + Math.cos(a) * (k % 6 ? 380 : 390), cy + Math.sin(a) * (k % 6 ? 380 : 390)); g.stroke(); }
    const N = 13, tips = [];
    for (let i = 0; i < N; i++) {
      const lu = seg(u, .05 + i * .055, .2 + i * .055);
      const a = -Math.PI / 2 + i * GOLD, L = 120 + (N - i) * 17;
      tips.push([cx + Math.cos(a) * L, cy + Math.sin(a) * L, lu]);
      if (lu <= 0) continue;
      g.save(); g.translate(cx, cy); g.rotate(a);
      const p = new Path2D(); const w = 22 + (N - i) * 1.2;
      p.moveTo(0, 0); p.bezierCurveTo(L * .3, -w * 1.4, L * .8, -w * .6, L, 0); p.bezierCurveTo(L * .8, w * .6, L * .3, w * 1.4, 0, 0);
      bpLine(1.1, .35 + .6 * (i / N)); drawOn(lu, () => g.stroke(p));
      bpLine(.7, .5); drawOn(lu, () => { g.beginPath(); g.moveTo(0, 0); g.lineTo(L, 0); g.stroke(); });
      g.restore();
      if (lu > .8) label(String(i + 1), cx + Math.cos(a) * (L + 26), cy + Math.sin(a) * (L + 26), .7, 'center', 13);
    }
    // the spiral through the tips
    const vis = tips.filter(p => p[2] >= 1);
    if (vis.length > 1) { g.save(); g.setLineDash([3, 6]); bpLine(1, .5); g.beginPath(); vis.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); g.restore(); }
    // the angle, in pink
    const ap = seg(u, .2, .4);
    if (ap > 0) {
      g.strokeStyle = C.pink; g.lineWidth = 2.2;
      g.beginPath(); g.arc(cx, cy, 70, -Math.PI / 2, -Math.PI / 2 + GOLD * ap); g.stroke();
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy - 90); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(-Math.PI / 2 + GOLD * ap) * 90, cy + Math.sin(-Math.PI / 2 + GOLD * ap) * 90); g.stroke();
      if (ap >= 1) { g.fillStyle = C.pink; g.font = `600 17px ${MONO}`; g.textAlign = 'left'; g.fillText('137.5°', cx + 60, cy - 60); }
    }
    g.fillStyle = C.line; g.beginPath(); g.arc(cx, cy, 4, 0, 6.283); g.fill();
    label('phyllotaxis · 1 leaf per 137.5°', cx, 1250, .55 * seg(u, .6, .8), 'center');
    ruler(60, 420, 1140, seg(u, 0, .4), 5);
    dimension(cx - 360, 1330, cx + 360, 1330, seg(u, .5, .8), '28 cm');
  },
  // 9 — illustration: the flower, and a bee
  (u, t) => {
    const cx = 450, cy = 660, open = eOut(seg(u, 0, .4));
    stem(460, VH, cx, cy + 30, 16, 40);
    // a leaf on the way down
    g.save(); g.translate(470, 1350); g.rotate(-.7); const lp = toothedLeaf(260, 40, 6); g.fillStyle = C.green2; g.fill(lp); g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(lp); g.restore();
    guides(cx, cy, 230, .3);
    // bracts
    for (let k = 0; k < 10; k++) { const a = Math.PI / 2 + (k - 4.5) * .22; g.save(); g.translate(cx, cy + 20); g.rotate(a - Math.PI / 2); const p = new Path2D(); p.ellipse(0, 50, 9, 46, 0, 0, 6.283); g.fillStyle = C.green; g.fill(p); g.strokeStyle = C.ink; g.lineWidth = 1.5; g.stroke(p); g.restore(); }
    // ray florets: three rings of straps
    [[200, 36, 0, C.yellow2], [165, 34, .09, C.yellow], [115, 30, .04, '#f7d45a']].forEach(([L, n, off, col], ring) => {
      for (let k = 0; k < n; k++) {
        const a = k / n * 6.283 + off + ring * .3, len = L * lerp(.25, 1, open);
        g.save(); g.translate(cx, cy); g.rotate(a); g.scale(1, lerp(.5, 1, open));
        const p = new Path2D(); p.moveTo(0, -6); p.lineTo(len * .92, -9); p.lineTo(len, -5); p.lineTo(len + 2, 0); p.lineTo(len, 5); p.lineTo(len * .92, 9); p.lineTo(0, 6); p.closePath();
        g.fillStyle = col; g.fill(p); g.strokeStyle = C.ink; g.lineWidth = 1.2; g.stroke(p);
        g.strokeStyle = 'rgba(160,90,10,.4)'; g.lineWidth = 1; g.beginPath(); g.moveTo(len * .2, 0); g.lineTo(len * .85, 0); g.stroke();
        g.restore();
      }
    });
    g.fillStyle = '#e8a322'; g.beginPath(); g.arc(cx, cy, 40, 0, 6.283); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = 'rgba(150,80,10,.5)'; for (let k = 0; k < 60; k++) { const a = k * GOLD, r = 4.8 * Math.sqrt(k); g.beginPath(); g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.6, 0, 6.283); g.fill(); }
    // the bee
    const bu = seg(u, .3, .8), be = eInOut(bu);
    const bx = lerp(1000, cx + 40, be) + Math.sin(bu * 12) * 40 * (1 - be), by = lerp(260, cy - 70, be) + Math.cos(bu * 9) * 50 * (1 - be) + (u > .8 ? Math.sin(t * 7) * 2 : 0);
    if (u > .3) {
      g.strokeStyle = 'rgba(74,120,184,.7)'; g.lineWidth = 1.6; g.setLineDash([6, 7]);
      g.beginPath(); for (let k = 0; k <= 30; k++) { const v = bu * k / 30, e = eInOut(v); g.lineTo(lerp(1000, cx + 40, e) + Math.sin(v * 12) * 40 * (1 - e), lerp(260, cy - 70, e) + Math.cos(v * 9) * 50 * (1 - e)); } g.stroke(); g.setLineDash([]);
      g.save(); g.translate(bx, by); g.rotate(-.3); g.scale(1.7, 1.7);
      const flap = Math.sin(t * 60) > 0;
      g.fillStyle = 'rgba(230,240,250,.8)'; g.strokeStyle = C.ink; g.lineWidth = 1.2;
      g.beginPath(); g.ellipse(-4, -18, 12, flap ? 20 : 12, flap ? -.5 : -.2, 0, 6.283); g.fill(); g.stroke();
      g.beginPath(); g.ellipse(8, -16, 10, flap ? 17 : 10, flap ? .5 : .2, 0, 6.283); g.fill(); g.stroke();
      const body = new Path2D(); body.ellipse(0, 0, 24, 15, 0, 0, 6.283);
      g.fillStyle = C.yellow; g.fill(body);
      g.save(); g.clip(body); g.fillStyle = C.ink; [-10, 2, 14].forEach(x => g.fillRect(x, -16, 6, 32)); g.restore();
      g.stroke(body);
      g.fillStyle = C.ink; g.beginPath(); g.arc(-24, 0, 9, 0, 6.283); g.fill();
      g.strokeStyle = C.ink; g.beginPath(); g.moveTo(-28, -6); g.quadraticCurveTo(-34, -16, -40, -14); g.moveTo(-26, -7); g.quadraticCurveTo(-30, -20, -35, -20); g.stroke();
      g.restore();
      if (u > .8) for (let k = 0; k < 8; k++) { g.fillStyle = C.yellow2; g.beginPath(); g.arc(bx + (hash(k, 1) - .5) * 70, by + 20 + hash(k, 2) * 30 + (u - .8) * 80, 2.5, 0, 6.283); g.fill(); }
    }
  },
  // 10 — diagram: the flower head as a spiral of florets
  (u, t) => {
    /* no background: the slide's black shows through */ dial(t);
    const cx = 450, cy = 760, N = 233, c = 17;
    bpLine(.8, .3); g.beginPath(); g.arc(cx, cy, c * Math.sqrt(N) + 20, 0, 6.283); g.stroke();
    for (let k = 0; k < 40; k++) { const a = k / 40 * 6.283; g.save(); g.translate(cx, cy); g.rotate(a); bpLine(.9, .5 * seg(u, .5, .8)); g.beginPath(); g.moveTo(c * Math.sqrt(N) + 24, -6); g.lineTo(c * Math.sqrt(N) + 90, -4); g.lineTo(c * Math.sqrt(N) + 94, 0); g.lineTo(c * Math.sqrt(N) + 90, 4); g.lineTo(c * Math.sqrt(N) + 24, 6); g.stroke(); g.restore(); }
    const n = Math.floor(N * eInOut(seg(u, 0, .55)));
    const pos = i => { const a = i * GOLD, r = c * Math.sqrt(i + .5); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
    for (let i = 0; i < n; i++) { const [x, y] = pos(i); bpLine(.9, .8); g.beginPath(); g.arc(x, y, 4.2, 0, 6.283); g.stroke(); }
    // parastichies: the 21s in pink, the 34s in cyan
    const fam = (step, col, p) => {
      if (p <= 0) return;
      g.strokeStyle = col; g.lineWidth = 1.4; g.globalAlpha = .8;
      for (let s = 0; s < step; s += Math.max(1, Math.floor(step / 7))) {
        g.beginPath(); for (let i = s; i < N * p; i += step) { const [x, y] = pos(i); g.lineTo(x, y); } g.stroke();
      }
      g.globalAlpha = 1;
    };
    fam(21, C.pink, seg(u, .5, .75)); fam(34, C.cyan, seg(u, .62, .85));
    if (u > .8) { label('21', cx - 300, cy - 330, .8, 'center', 16); g.fillStyle = C.pink; g.fillRect(cx - 330, cy - 330, 14, 3); label('34', cx + 300, cy - 330, .8, 'center', 16); g.fillStyle = C.cyan; g.fillRect(cx + 316, cy - 330, 14, 3); }
    // the bee's visit, traced
    const bp = seg(u, .2, .9);
    if (bp > 0) {
      g.save(); g.setLineDash([2, 6]); bpLine(1.4, .75);
      g.beginPath(); for (let k = 0; k <= 60 * bp; k++) { const v = k / 60; g.lineTo(cx + 380 * (1 - v) + Math.sin(v * 13) * 90 * (1 - v * .6), cy - 520 * (1 - v) + Math.cos(v * 11) * 80 * (1 - v * .6)); } g.stroke(); g.restore();
    }
    label(`n = ${n}`, cx, cy + c * Math.sqrt(N) + 140, .6, 'center');
    inset(140, 1330, 62, seg(u, .3, .6), p => { bpLine(1, .75); g.beginPath(); g.moveTo(-4, 40); g.lineTo(-4, 0); g.lineTo(-10, -44 * p); g.lineTo(10, -44 * p); g.lineTo(4, 0); g.lineTo(4, 40); g.stroke(); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -20); g.stroke(); }, [cx - 60, cy + 40]);
    label('ray floret', 140, 1420, .5 * seg(u, .5, .6), 'center');
  },
  // 11 — illustration: dusk; the flower closes and comes back as a clock
  (u, t) => {
    // moon + stars
    const mu = eOut(seg(u, .25, .7));
    if (mu > 0) {
      g.fillStyle = '#f1ead2'; g.beginPath(); g.arc(210, lerp(420, 230, mu), 54, 0, 6.283); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#12100c'; g.beginPath(); g.arc(232, lerp(420, 230, mu) - 12, 48, 0, 6.283); g.fill();   // carved with the slide's black
      for (let k = 0; k < 24; k++) { const x = hash(k, 1) * VW, y = hash(k, 2) * 700, a = mu * (.4 + .6 * Math.abs(Math.sin(t * 2 + k))); g.fillStyle = `rgba(245,240,220,${a})`; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 1.4, y); g.lineTo(x, y + 5); g.lineTo(x - 1.4, y); g.fill(); }
    }
    const cx = 450, cy = 660;
    stem(460, VH, cx, cy + 30, 16, 40);
    const close = eInOut(seg(u, 0, .35)), reopen = eOut(seg(u, .55, 1));
    if (reopen <= 0) {
      // the closing flower: straps fold into a bud
      for (let k = 0; k < 30; k++) {
        const a = -Math.PI / 2 + (k / 29 - .5) * lerp(4.8, .9, close), len = lerp(200, 90, close);
        g.save(); g.translate(cx, cy + 20); g.rotate(a);
        const p = new Path2D(); p.moveTo(0, -6); p.lineTo(len, -8); p.lineTo(len + 3, 0); p.lineTo(len, 8); p.lineTo(0, 6); p.closePath();
        g.fillStyle = k % 2 ? C.yellow : C.yellow2; g.fill(p); g.strokeStyle = C.ink; g.lineWidth = 1.2; g.stroke(p); g.restore();
      }
      if (close > .3) { const b = new Path2D(); b.ellipse(cx, cy - 10, 36, lerp(20, 80, close), 0, 0, 6.283); g.fillStyle = C.green; g.globalAlpha = seg(close, .3, 1); g.fill(b); hatch(b, .2, 6, 'rgba(30,50,20,.35)'); g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(b); g.globalAlpha = 1; }
    } else {
      const b = new Path2D(); b.ellipse(cx, cy + 20, 30, 50, 0, 0, 6.283); g.fillStyle = C.green; g.fill(b); g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(b);
      seedHead(cx, cy - 20, 150, t * .15, 0, null, 'ink', reopen);
    }
    guides(cx, cy, 230, .25);
  },
  // 12 — diagram: the clock as a sphere; one seed
  (u, t) => {
    /* no background: the slide's black shows through */ dial(t);
    const cx = 450, cy = 720, R = 250, rot = t * .5;
    bpLine(.8, .25); g.beginPath(); g.arc(cx, cy, R + 40, 0, 6.283); g.stroke();
    g.beginPath(); g.ellipse(cx, cy, R, R * .28, 0, 0, 6.283); g.stroke();
    const pts = seedHead(cx, cy, R * eOut(seg(u, 0, .3)), rot, 0, null, 'bp');
    // one seed, marked
    const k = SPHERE[SEED_K], c = Math.cos(rot), s = Math.sin(rot);
    const x = cx + (k[0] * c + k[2] * s) * R, y = cy + k[1] * R;
    pinkRing(x, y, 20, 20, seg(u, .3, .45));
    const lift = eIn(seg(u, .82, 1));
    if (u > .45) {
      inset(150, 300, 70, seg(u, .45, .7), p => { g.save(); g.scale(.9, .9); bpLine(.9, .8); for (let i = 0; i < 17; i++) { const a = -Math.PI + .25 + i / 16 * (Math.PI - .5); g.beginPath(); g.moveTo(0, 10); g.lineTo(Math.cos(a) * 44 * p, 10 + Math.sin(a) * 38 * p); g.stroke(); } g.beginPath(); g.moveTo(0, 10); g.lineTo(0, 50); g.stroke(); g.restore(); }, [x - 16, y - 12]);
    }
    if (lift > 0) { g.save(); g.shadowColor = C.cyan; g.shadowBlur = 20; g.fillStyle = '#fff'; g.beginPath(); g.arc(lerp(x, 980, lift), lerp(y, 60, lift), 5, 0, 6.283); g.fill(); g.restore(); }
    const tp = seg(u, .5, .7);
    if (tp > 0) {
      g.fillStyle = `rgba(223,231,245,${.9 * tp})`; g.font = `500 30px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('one seed', cx, 1190);
      label('taraxacum officinale · 1 of ~180', cx, 1236, .45 * tp, 'center', 13);
    }
    dimension(cx - R, 1080, cx + R, 1080, seg(u, .2, .45), '30 mm');
  },
];

// ============================================================
//  THE CROP: each shot shows the full 900 width and a 1350-tall band of the 1600
//  height, starting at CROP[k], chosen so the shot's subject, insets and labels stay in.
// ============================================================
const CROP = [
  250,   // 1  the clock, the grass along the bottom
  150,   // 2  the seed and its vortex ring, both insets
  150,   // 3  the farmland
  150,   // 4  the wind field
  150,   // 5  rain, the crack, the worm
  150,   // 6  germination
  250,   // 7  the sprout and its root
  150,   // 8  leaves at the golden angle
  200,   // 9  the flower and the bee
  150,   // 10 the florets
  120,   // 11 dusk: the moon rising
  120,   // 12 one seed
];

const PLAY = [0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11];   // the shots in order, without the farmland (2)
const TP = PLAY.length * SCN;
function render(tRaw) {
  const t = ((tRaw % TP) + TP) % TP;
  const j = Math.min(PLAY.length - 1, Math.floor(t / SCN)), k = PLAY[j], u = (t - j * SCN) / SCN;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, CW, CH);
  const F = CW / VW, h = VW * CH / CW, y0 = clamp(CROP[k] - (h - 1200) / 2, 0, VH - h), z = 1 + .035 * eInOut(u);   // and the slow push in
  g.setTransform(F * z, 0, 0, F * z, CW / 2 * (1 - z), CH * .45 * (1 - z) - y0 * F * z);
  g.lineCap = 'butt'; g.lineJoin = 'miter';
  dialT = null;
  SCENES[k](u, t);
  if (dialT !== null) {   // the dial, in the slot's own top-right corner whatever the crop
    const f = CW / 900; g.setTransform(f, 0, 0, f, 0, -14 * f);
    g.globalAlpha = 1; drawDial(dialT);
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;

}

let built = '';
function size(box) {   // the slot in device pixels (at most 2x); it is 3 : 4
  const dpr = Math.min(window.devicePixelRatio || 1, 2), r = box.getBoundingClientRect();
  const w = Math.max(300, Math.min(1400, Math.round((r.width || 450) * dpr)));
  return [w, Math.round(w * 4 / 3)];
}
function prepare([cw, ch]) {
  if (!g) { cv = document.createElement('canvas'); g = cv.getContext('2d'); }
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  CW = cw; CH = ch;
  if (built === String(cw)) return;   // the textures depend on the width only
  S = CW / 900; PW = Math.round(VW * S); PH = Math.round(VH * S);
  buildTextures(); built = String(cw);
}
window.OneSeed = {
  // build the textures ahead of time (they take a moment), so the cut to the film is instant
  prepare(box) { prepare(size(box)); },
  // draw into box from the first shot; returns stop()
  mount(box) {
    prepare(size(box));
    cv.className = 'film'; box.replaceChildren(cv);
    let raf = 0, on = true, rz = 0; const t0 = performance.now();
    const loop = now => { if (!on) return; render((now - t0) / 1000); raf = requestAnimationFrame(loop); };
    const onResize = () => { clearTimeout(rz); rz = setTimeout(() => on && prepare(size(box)), 150); };
    window.addEventListener('resize', onResize);
    render(0); raf = requestAnimationFrame(loop);
    return () => { on = false; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
  },
  still(box, t) { prepare(size(box)); cv.className = 'film'; box.replaceChildren(cv); render(t); },
  T,
};
})();
