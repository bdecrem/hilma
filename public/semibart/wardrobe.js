/* CASBS Quest: the box of things (2026-12-05). Bart: "Ghosts can trick themselves out from their claude/chat
   icon. But make it super simple. Let them pick between a sticker, a tattoo, a mark (scar?), a hat. Make it
   button operated".

   A live ghost clicks the Claude on the door frame of its old study. Claude does not take requests from the
   dead, so there is no line to type on: there are four buttons along the bottom, one per kind of thing, each
   with a picture of the ghost wearing what that kind is set to. A press goes to the next of its three, then
   to none. The ghost in the room changes as you press; what you leave on is saved (POST /api/semibart/style,
   four digits, schema 034) and is what everyone sees wherever this ghost is drawn. Esc or Done closes it.
   The drawings are in index.html (`liveGhost`, `drawWear`), so the band in the seminar room and anything
   else that draws a revived ghost wears the same things. */
(function () {
'use strict';
const q = window.quest;
if (!q || !q.gfx || !q.gfx.liveGhost || window.questWardrobe) return;
const G = q.gfx, stage = document.getElementById('stage');
const KINDS = [['hat', 'Hat'], ['sticker', 'Sticker'], ['tattoo', 'Tattoo'], ['mark', 'Mark']];
const css = document.createElement('style');
css.textContent = `
.gw-panel { position: absolute; left: 0; right: 0; bottom: 0; z-index: 6; display: flex; align-items: center; gap: 1.4cqw; padding: 1cqw 2cqw; background: rgba(8, 7, 5, 0.9); border-top: 0.3cqw solid #d97757; color: #fff7e6; }
.gw-b { display: flex; flex-direction: column; align-items: center; gap: 0.3cqw; padding: 0.5cqw 0.9cqw 0.4cqw; border: 0.3cqw solid #4a4438; background: #1d1b1e; color: #cfc6b4; font: inherit; font-size: max(12px, 1.9cqw); letter-spacing: 0.06em; cursor: pointer; border-radius: 0; }
.gw-b canvas { width: 6cqw; height: 8cqw; image-rendering: pixelated; display: block; }
.gw-b:hover, .gw-b:focus-visible { border-color: var(--hot); color: var(--hot); outline: none; }
.gw-b.on { border-color: #d97757; color: #fff7e6; }
.gw-x { margin-left: auto; padding: 0 1cqw; color: #7d766a; font: inherit; font-size: max(13px, 2.1cqw); letter-spacing: 0.08em; }
.gw-x:hover, .gw-x:focus-visible { color: var(--hot); outline: none; }
.gw-say { position: absolute; left: 10.5cqw; top: 5.5cqw; max-width: 62cqw; z-index: 6; margin: 0; color: #ffb38a; font-size: 3.5cqw; line-height: 1.08; letter-spacing: 0.02em; pointer-events: none; }
html.tall .gw-panel { top: var(--wh); bottom: auto; flex-wrap: wrap; padding: 2.4cqw 3cqw; gap: 2.4cqw; }
html.tall .gw-b { font-size: 16px; } html.tall .gw-b canvas { width: 15cqw; height: 20cqw; }
html.tall .gw-x { font-size: 16px; min-height: 44px; }
`;
document.head.appendChild(css);

let panel = null, say = null, saveT = 0;
const style = () => (/^[0-3]{4}$/.test((q.me && q.me.style) || '') ? q.me.style : '0000');
function paint(cv, i) {
  // the ghost wearing only this kind, as it is set now: 16 x 20 with room above for a hat
  const c = cv.getContext('2d'), only = [...'0000']; only[i] = style()[i];
  c.clearRect(0, 0, cv.width, cv.height);
  G.liveGhost(c, 2, 12, 0, only.join(''));
}
function refresh() { if (!panel) return; panel.querySelectorAll('.gw-b').forEach((b, i) => { paint(b.querySelector('canvas'), i); b.classList.toggle('on', style()[i] !== '0'); }); }
function press(i) {
  const s = [...style()]; s[i] = String((Number(s[i]) + 1) % 4);
  q.me.style = s.join(''); q.SFX.pick && q.SFX.pick(); refresh();
  clearTimeout(saveT);
  saveT = setTimeout(() => { fetch('/api/semibart/style', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ style: style() }) }).catch(() => {}); }, 500);
}
function close() {
  if (!panel) return;
  panel.remove(); say.remove(); panel = say = null;
  window.removeEventListener('keydown', onKey, true);
  const cv = document.getElementById('cv'); cv && cv.focus && cv.focus();
}
function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (/^[1-4]$/.test(e.key)) { e.stopPropagation(); press(+e.key - 1); } }
function open() {
  if (!q.me || q.me.kind !== 'ghost') return;
  close();
  q.SFX.pick && q.SFX.pick();
  say = document.createElement('p'); say.className = 'gw-say outlined'; say.textContent = 'No requests from the dead. There is a box of things, though.';
  panel = document.createElement('div'); panel.className = 'gw-panel cl-panel-like'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'What this ghost wears');
  panel.innerHTML = KINDS.map(([k, word]) => `<button type="button" class="gw-b" data-k="${k}" aria-label="${word}: next"><canvas width="20" height="34"></canvas><span>${word}</span></button>`).join('') + '<button type="button" class="gw-x">Done</button>';
  stage.appendChild(say); stage.appendChild(panel);
  ['pointerdown', 'pointerup', 'click', 'contextmenu', 'keyup', 'wheel', 'mousemove'].forEach(ev => panel.addEventListener(ev, e => e.stopPropagation()));
  panel.querySelectorAll('.gw-b').forEach((b, i) => b.addEventListener('click', () => press(i)));
  panel.querySelector('.gw-x').addEventListener('click', close);
  window.addEventListener('keydown', onKey, true);
  refresh();
  panel.querySelector('.gw-b').focus({ preventScroll: true });
}
setInterval(() => { if (panel && (q.S.scene !== 'room' || !q.me || q.me.kind !== 'ghost')) close(); }, 500);
window.questWardrobe = { open, close, isOpen: () => !!panel };
})();
