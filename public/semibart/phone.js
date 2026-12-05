/* CASBS Quest on a phone held upright (2026-12-03). Rides on the game through window.quest.

   Bart, Dec 3: upright "looks good but TINY". So on a narrow upright screen the stage is the whole
   screen and the picture is a window at its top:
   - close up (the default): the picture is drawn at twice the size, 2 x the 16:9 height, and you see
     half of it. It slides sideways with your character; drag to look around.
   - pinch in for the whole room, small; pinch out for close up again. Two sizes, nothing in between.
   - press and hold a thing to look at it (the right click of a computer); its name shows while a
     finger is on it (a phone has no hover).
   - the dock and every line you type on sit right under the picture, so the keyboard never covers
     them; while the keyboard is up the stage is only as tall as what is left above it, and the
     picture shrinks to fit.
   - every panel (title card, menu, Who's where, notes, the ghosts' card, a book) gets a tall layout
     with type a thumb can read. All of that is the one style block below, under html.tall.

   The game asks questView where a spoken line goes (drawLine in index.html, placeFloats in gong.js).
   Sideways and on a computer nothing here changes anything.
   Look at it: scripts/semibart/iphone-shots.mjs. */
(() => {
'use strict';
const q = window.quest;
if (!q || window.questView) return;
const S = q.S, G = q.gfx, cv = G.cv, win = document.getElementById('win'), root = document.documentElement;
const mq = window.matchMedia('(orientation: portrait) and (max-width: 640px)');
const BAR = 44, STORE = 'semibart:view';

const css = document.createElement('style');
css.textContent = `
html.tall { overflow: hidden; overscroll-behavior: none; -webkit-text-size-adjust: 100%; }
html.tall body { display: block; padding: 0; touch-action: pan-x pan-y; }
html.tall #stage { position: fixed; left: 0; top: 0; width: 100vw; height: var(--vh, 100dvh); aspect-ratio: auto; transform: translateY(var(--vtop, 0px)); -webkit-touch-callout: none; }
html.tall #win { inset: 0 0 auto 0; height: var(--wh); }
html.tall #cv { right: auto; bottom: auto; }
html.tall #line { width: 70%; font-size: 4.4cqw; }
html.tall #label { font-size: 4.4cqw; transform: translate(-50%, -330%); }
html.tall #choices { top: var(--wh); bottom: auto; padding: 3cqw 4cqw 4cqw; z-index: 4; }
html.tall .choice { font-size: 5cqw; padding: 1.8cqw 0; }
html.tall #rail { display: none; }
/* the dock, and every line you type on, right under the picture */
html.tall #tk { --h: ${BAR}px; top: var(--wh); bottom: auto; transform: none; transition: none; }
html.tall #tk:not(.on) { visibility: hidden; }
html.tall #tk .tk-run, html.tall #tk .tk-gong { font-size: 4.2cqw; }
html.tall #tk .tk-new { font-size: 11px; min-width: 14px; }
html.tall .cl-panel, html.tall .fw-panel { --h: ${BAR}px; top: var(--wh); bottom: auto; }
html.tall .cl-gt { font-size: 5.4cqw; }
html.tall .fw-gt { font-size: 4cqw; }
html.tall .fw-stir { font-size: 14px; padding: 0 3cqw; margin: 1.4cqw 0; }
html.tall .cl-x, html.tall .fw-x, html.tall .gc-top button { font-size: 0; width: ${BAR}px; padding: 0; }
html.tall .cl-x::before, html.tall .fw-x::before, html.tall .gc-top button::before { content: 'x'; font-size: 24px; line-height: 1; }
html.tall #deco { top: var(--wh); bottom: auto; padding: 2cqw 3cqw; }
/* what Claude and a ghost say: across the top of the picture */
html.tall .cl-say, html.tall .gh-say { left: 4cqw; top: 3cqw; max-width: 92cqw; font-size: 4.4cqw; }
html.tall .gg-say { width: 60%; font-size: 4.2cqw; }
/* (a panel's height is never a percentage here: inside a centring grid that sizes the row from the panel's whole
   content and puts the panel far below the screen. --vh is the stage's height.) */
/* the title card and signing in */
html.tall .card { width: 92cqw; padding: 5cqw 5cqw 6cqw; border-width: 0.8cqw; }
html.tall .card .eyebrow { font-size: 3.4cqw; margin-bottom: 1.4cqw; }
html.tall .card h1 { font-size: 15cqw; }
html.tall .card .tag { font-size: 5cqw; margin-top: 2cqw; }
html.tall .card hr { margin: 4cqw 0 3.6cqw; border-top-width: 0.5cqw; }
html.tall .card dl { grid-template-columns: 1fr; gap: 0; font-size: 4.2cqw; line-height: 1.15; text-align: center; }
html.tall .card dt { text-align: center; margin-top: 2cqw; }
html.tall .card dd { white-space: normal; }
html.tall .card dt:first-child { margin-top: 0; }
html.tall #startBtn { margin-top: 4.4cqw; font-size: 6.4cqw; padding: 2cqw 12cqw; box-shadow: 0.9cqw 0.9cqw 0 #8a7a1e; }
html.tall .sb-form { grid-template-columns: 1fr 1fr; gap: 2cqw; margin-bottom: 1.6cqw; }
html.tall .sb-form button { grid-column: 1 / -1; }
html.tall .sb-form input, html.tall .sb-pane input { font-size: max(16px, 4.4cqw); padding: 2cqw 2.4cqw; border-width: 0.5cqw; }
html.tall .sb-btn { font-size: 4.8cqw; padding: 2cqw 5cqw; box-shadow: 0.8cqw 0.8cqw 0 #8a7a1e; }
html.tall .sb-quiet { font-size: 4cqw; }
html.tall .sb-hint { font-size: 3.6cqw; margin-top: 1.4cqw; line-height: 1.15; }
html.tall .sb-err { font-size: 3.8cqw; min-height: 4.4cqw; margin-top: 1cqw; }
html.tall .sb-who { font-size: 4.4cqw; margin-bottom: 1cqw; line-height: 1.2; }
/* your menu opens downward from the dock */
html.tall #sbMenu { left: 2cqw; top: calc(var(--wh) + ${BAR}px + 1.5cqw); bottom: auto; min-width: 62cqw; border-width: 0.6cqw; }
html.tall #sbMenu .sb-me { font-size: 3.8cqw; padding: 2.2cqw 3.4cqw 2cqw; }
html.tall #sbMenu button { font-size: 4.8cqw; padding: 2.6cqw 3.4cqw; }
html.tall .sb-pane { width: 92cqw !important; max-height: calc(var(--vh) * 0.94); padding: 5cqw 5cqw 5.4cqw; border-width: 0.8cqw; }
html.tall .sb-pane h2 { font-size: 7cqw; margin-bottom: 3cqw; }
html.tall .sb-help p { font-size: 4cqw; margin-bottom: 2.6cqw; }
html.tall .sb-help p b { font-size: 4.6cqw; }
html.tall .sb-pane label { font-size: 4cqw; margin: 2.4cqw 0 1cqw; }
html.tall .sb-row { gap: 4cqw; margin-top: 4cqw; }
html.tall .sb-table { font-size: 3.4cqw; }
html.tall .sb-table td { padding: 1cqw 1cqw; }
/* Who's where: the whole screen */
html.tall #who { left: 0; width: auto; border-left: 0; }
html.tall .whoTop { font-size: 6cqw; padding: 3.4cqw 4cqw 2.4cqw; }
html.tall #whoClose { font-size: 4.4cqw; padding: 1cqw 0 1cqw 4cqw; }
html.tall #whoQ { font-size: max(16px, 4.4cqw); margin: 0 4cqw 2cqw; padding: 2cqw 2.4cqw; border-width: 0.5cqw; }
html.tall #whoList { padding: 0 2cqw 3cqw; }
html.tall #whoList button { font-size: 4.8cqw; padding: 2.2cqw 2cqw; gap: 3cqw; }
/* the message board and the pad */
html.tall .nb-board { width: 96cqw; height: min(150cqw, calc(var(--vh) * 0.94)); border-width: 0.8cqw; }
html.tall .nb-top { font-size: 5.4cqw; padding: 3cqw 4cqw 1cqw; }
html.tall .nb-top button, html.tall .nb-bottom .nb-quiet { font-size: 4.2cqw; padding: 1cqw 3cqw; border-width: 0.5cqw; }
html.tall .nb-notes { gap: 3.4cqw 3cqw; padding: 3cqw 3cqw 2cqw; }
html.tall .nb-empty { font-size: 5cqw; padding: 0 6cqw; }
html.tall .nb-note { width: 40cqw; min-height: 38cqw; padding: 4.6cqw 2.8cqw 2cqw; font-size: 4.4cqw; line-height: 1.05; box-shadow: 1cqw 1cqw 0 rgba(20, 20, 20, 0.4); }
html.tall .nb-note::before { height: 2.8cqw; }
html.tall .nb-note .nb-by { font-size: 3.4cqw; margin-top: 1.8cqw; }
html.tall .nb-note .nb-off { font-size: 3.4cqw; }
html.tall .nb-note.bd-big { width: 84cqw; min-height: 0; font-size: 5.2cqw; line-height: 1.12; }
html.tall .nb-note.bd-big .nb-by { font-size: 3.8cqw; }
html.tall .nb-note.nb-new::after { font-size: 3.2cqw; top: -1.6cqw; right: -1cqw; }
html.tall .nb-bottom { gap: 3cqw; padding: 2cqw 4cqw 3.4cqw; flex-wrap: wrap; }
html.tall .nb-btn { font-size: 4.8cqw; padding: 1.4cqw 4cqw; border-width: 0.5cqw; box-shadow: 0.8cqw 0.8cqw 0 #141414; }
html.tall .nb-hint { font-size: 3.6cqw; }
html.tall .nb-pad { width: 90cqw; padding: 6.4cqw 5cqw 4cqw; box-shadow: 1.6cqw 1.6cqw 0 rgba(0, 0, 0, 0.55), 0 0 0 0.7cqw #141414; }
html.tall .nb-pad::before { height: 3.6cqw; }
html.tall .nb-pad h2 { font-size: 5.6cqw; margin-bottom: 2cqw; }
html.tall .nb-pad .nb-for { gap: 2cqw; margin-bottom: 2cqw; }
html.tall .nb-pad .nb-for button { font-size: 4.2cqw; padding: 0.8cqw 2.6cqw; border-width: 0.5cqw; }
html.tall .nb-pad textarea { height: 32cqw; font-size: 5cqw; }
html.tall .nb-pad .nb-row { gap: 4cqw; margin-top: 2.4cqw; }
html.tall .nb-pad .nb-count { font-size: 3.6cqw; }
html.tall .nb-pad .nb-quiet { font-size: 4.2cqw; }
html.tall .nb-pad .nb-err { font-size: 3.6cqw; min-height: 4cqw; margin-top: 1.4cqw; }
/* Ghosts in the Study: a name a row, its year and field under it, the whole row is the tick */
html.tall .gc-card { width: 96cqw; height: min(165cqw, calc(var(--vh) * 0.96)); border-width: 0.9cqw; }
html.tall .gc-top { padding: 0 0 0 4cqw; gap: 3cqw; align-items: center; min-height: ${BAR}px; }
html.tall .gc-top h2 { font-size: 5.4cqw; }
html.tall .gc-top span { font-size: 3.8cqw; }
html.tall .gc-top button { border: 0; height: ${BAR}px; }
html.tall .gc-list { padding: 1cqw 3.4cqw; }
html.tall .gc-list li { grid-template-columns: 7.4cqw auto 1fr; gap: 0 2.4cqw; font-size: 4.8cqw; padding: 1.7cqw 1cqw; border-bottom-width: 0.3cqw; }
html.tall .gc-tick { grid-row: 1 / span 2; width: 6cqw; height: 6cqw; border-width: 0.5cqw; }
html.tall .gc-tick[aria-pressed="true"]::after { inset: 0.8cqw; }
html.tall .gc-list li > span:not([class]) { grid-row: 1; grid-column: 2 / -1; }
html.tall .gc-year { grid-row: 2; grid-column: 2; font-size: 3.6cqw; }
html.tall .gc-field { grid-row: 2; grid-column: 3; font-size: 3.6cqw; text-align: left; }
html.tall .gc-who { font-size: 3.4cqw; margin-left: 1.6cqw; }
html.tall .gc-foot { font-size: 4cqw; padding: 2cqw 4cqw 2.6cqw; min-height: 5cqw; }
/* a book: one tall page, the notes from the margin under the text */
html.tall .bk-page, html.tall .bk-page.gb { width: 94cqw; height: min(156cqw, calc(var(--vh) * 0.94)); padding: 6cqw 6cqw 8cqw; gap: 3cqw; box-shadow: 1.4cqw 1.4cqw 0 #000; }
html.tall .bk-form { font-size: 3.6cqw; }
html.tall .bk-title { font-size: 9.4cqw; }
html.tall .bk-sub { font-size: 4.8cqw; }
html.tall .bk-by { font-size: 4.2cqw; }
html.tall .bk-link { font-size: 3.6cqw; }
html.tall .bk-text, html.tall .bk-page.gb .bk-text { font-size: 4.3cqw; line-height: 1.14; }
html.tall .bk-blank { font-size: 4.4cqw; }
html.tall .bk-n { font-size: 3.4cqw; right: 4cqw; bottom: 2.6cqw; }
html.tall .bk-head { font-size: 3.4cqw; }
html.tall .bk-body { flex-direction: column; gap: 3cqw; overflow-y: auto; }
html.tall .bk-main { flex: none; gap: 2.4cqw; }
html.tall .bk-main canvas { max-height: 60cqw; flex: none; }
html.tall .bk-margin { flex: none; padding: 2.4cqw 0 0; border-left: 0; border-top: 0.4cqw solid #d8ccb0; gap: 2.4cqw; }
html.tall .bk-note { font-size: 3.7cqw; line-height: 1.08; }
html.tall .bk-cap { font-size: 3.8cqw; }
html.tall .bk-lines { font-size: 4.3cqw; gap: 2.6cqw; margin-top: 2cqw; }
/* the phone on Bart's desk */
html.tall #screenBar { font-size: 4cqw; padding: 2.4cqw 4cqw; gap: 3cqw; }
html.tall #screenBack { font-size: 4.4cqw; padding: 1cqw 3.4cqw; border-width: 0.5cqw; }
html.tall #phones { gap: 2cqw; padding: 2cqw 2cqw 8cqw; }
html.tall .phone { height: auto; width: 30cqw; padding: 1cqw; border-radius: 4.4cqw; }
html.tall .phone img { border-radius: 3.4cqw; }
`;
document.head.appendChild(css);

const clampPan = p => Math.max(0, Math.min(Math.max(0, V.sw - V.W), p));
const V = window.questView = {
  tall: false, zoom: true, pan: 0, free: false, W: 0, H: 0, wh: 0, sw: 0, sh: 0,
  sx: x => x / G.W * V.sw - V.pan,   // game x (0..320) to points from the stage's left edge
  sy: y => y / G.FH * V.sh,          // game y in the whole frame (0..180) to points from its top
  // where a spoken line goes: xp, yp are the speaker in percent of the picture; the line is 70% of the screen wide
  line(xp, yp) {
    const lw = V.W * 0.7, x = xp / 100 * V.sw - V.pan;
    return { left: Math.max(V.W * 0.02, Math.min(V.W * 0.98 - lw, x - lw / 2)) + 'px', top: Math.max(V.sh * 0.19, yp / 100 * V.sh) + 'px' };
  },
  setZoom
};
try { V.zoom = localStorage.getItem(STORE) !== 'whole'; } catch (e) {}

function place() { cv.style.width = V.sw + 'px'; cv.style.height = V.sh + 'px'; cv.style.left = -Math.round(V.pan) + 'px'; cv.style.top = '0px'; }
function layout() {
  const tall = mq.matches;
  if (tall !== V.tall) {
    V.tall = tall; root.classList.toggle('tall', tall); lastKey = '';
    if (!tall) { ['width', 'height', 'left', 'top'].forEach(k => { cv.style[k] = ''; }); ['--vh', '--vtop', '--wh'].forEach(k => root.style.removeProperty(k)); }
  }
  if (!tall) return;
  // the stage is what can be seen: the screen above Safari's bar, or above the keyboard while it is up
  const vv = window.visualViewport, W = root.clientWidth, H = vv ? vv.height : window.innerHeight, full = W * 9 / 16;
  V.W = W; V.H = H;
  V.wh = V.zoom ? Math.max(full, Math.min(2 * full, H - BAR)) : full;
  V.sh = V.wh; V.sw = V.wh * 16 / 9; V.pan = clampPan(V.pan);
  root.style.setProperty('--vh', H + 'px'); root.style.setProperty('--vtop', (vv ? vv.offsetTop : 0) + 'px'); root.style.setProperty('--wh', V.wh + 'px');
  place();
}
function setZoom(on) {
  V.zoom = !!on; V.free = false; lastKey = '';
  try { localStorage.setItem(STORE, V.zoom ? 'close' : 'whole'); } catch (e) {}
  layout();
}
if (mq.addEventListener) mq.addEventListener('change', layout); else mq.addListener(layout);
window.addEventListener('resize', layout);
if (window.visualViewport) { window.visualViewport.addEventListener('resize', layout); window.visualViewport.addEventListener('scroll', layout); }

/* ---------- the view follows you ---------- */
// One of the game's own effects is zooming the picture (the monitor, the phone on the desk): what it
// zooms into goes to the middle of the screen, as a fraction of the picture's width; null when none is.
function zoomFocus() {
  const tf = cv.style.transform;
  if (!tf || tf === 'none' || /scale\(1\)\s*$/.test(tf)) return null;
  const o = cv.style.transformOrigin || '';
  if (/^0(px)?\s/.test(o)) return 0.5;   // zoomMonitor puts the monitor on the picture's own middle
  const m = /^([\d.]+)%/.exec(o);
  return m ? m[1] / 100 : 0.5;
}
let lastKey = '', lastT = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (!V.tall) return;
  if (!V.zoom) { if (V.pan) { V.pan = 0; place(); } return; }
  const key = S.scene + ':' + (S.scene === 'room' ? S.room : '');
  if (key !== lastKey) V.free = false;
  let goal = null;
  const zf = zoomFocus();
  if (zf !== null) goal = zf * V.sw - V.W / 2;
  else {
    if (S.path.length) V.free = false;
    if (!V.free) goal = S.x / G.W * V.sw - V.W / 2;
    // whoever is talking is in the picture, a little in from the edge
    const l = S.line, mine = q.me && q.me.character;
    if (l && l.who !== 'you' && l.who !== mine) {
      const x = q.speakerPos(l.who)[0] / G.W * V.sw, m = V.W * 0.16, base = goal === null ? V.pan : clampPan(goal);
      if (x < base + m) goal = x - m; else if (x > base + V.W - m) goal = x - V.W + m;
    }
  }
  if (goal !== null) {
    goal = clampPan(goal);
    const next = key !== lastKey || G.calm ? goal : V.pan + (goal - V.pan) * Math.min(1, dt * 6);
    if (Math.abs(next - V.pan) > 0.05) { V.pan = next; place(); }
  }
  lastKey = key;
}

/* ---------- fingers: drag to look, pinch for the two sizes, hold to look at a thing ---------- */
const pts = new Map();
let drag = null, pinch = null, holdT = 0, held = false, swallow = false;
const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
const fake = (type, at) => cv.dispatchEvent(new MouseEvent(type, { clientX: at.clientX, clientY: at.clientY, bubbles: true, cancelable: true, view: window }));
cv.addEventListener('pointerdown', e => {
  if (!V.tall) return;
  swallow = false; held = false; clearTimeout(holdT);
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 2) { pinch = { d: dist(), done: false }; drag = null; S.drag = null; fake('mouseleave', e); return; }
  if (pts.size > 2) return;
  drag = { x: e.clientX, y: e.clientY, last: e.clientX, moved: false };
  if (e.pointerType !== 'touch') return;
  const at = { clientX: e.clientX, clientY: e.clientY };
  fake('mousemove', at);   // its name, while a finger is on it
  holdT = setTimeout(() => { if (!drag || drag.moved || pinch) return; held = true; fake('mouseleave', at); fake('contextmenu', at); }, 480);
});
cv.addEventListener('pointermove', e => {
  const p = pts.get(e.pointerId); if (!V.tall || !p) return;
  p.x = e.clientX; p.y = e.clientY;
  if (pinch) {
    if (!pinch.done && pts.size === 2) { const r = dist() / pinch.d; if (r > 1.2 || r < 0.83) { pinch.done = true; setZoom(r > 1); } }
    return;
  }
  if (!drag) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) { drag.moved = true; clearTimeout(holdT); fake('mouseleave', e); }
  if (drag.moved && V.zoom) { const dx = e.clientX - drag.last; if (dx) { V.pan = clampPan(V.pan - dx); V.free = true; place(); } }
  drag.last = e.clientX;
});
function up(e) {
  if (!pts.delete(e.pointerId)) return;
  clearTimeout(holdT);
  if (pinch || held || (drag && drag.moved)) swallow = true;   // the click that follows is not a click on the game
  if (pts.size) return;
  pinch = null; drag = null;
  if (e.pointerType === 'touch') { const at = { clientX: e.clientX, clientY: e.clientY }; setTimeout(() => { if (!pts.size) fake('mouseleave', at); }, 400); }
}
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
win.addEventListener('click', e => { if (V.tall && swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);

layout();
requestAnimationFrame(tick);
})();
