// Bart's talk in Study 16: open the deck straight from the room and screenshot every slide.
//   node scripts/semibart/deck-shots.mjs <dir> [url] [width] [height]
import { chromium } from 'playwright';
const out = process.argv[2], url = process.argv[3] || 'http://localhost:3277/semibart';
const vw = +(process.argv[4] || 1440), vh = +(process.argv[5] || 900);
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: vw, height: vh } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(url); await p.waitForTimeout(800);
await p.evaluate(() => { window.SEMIBART_GATE = null; window.quest.start(); });   // past the sign-in, as a visitor
await p.evaluate(() => { const S = window.quest.S; setInterval(() => { if (S.line && S.line.t > 0.2) S.line.t = S.line.dur; }, 30); });
const idle = () => p.waitForFunction(() => !window.quest.S.busy && !window.quest.S.line, null, { timeout: 60000 });
await idle();
// into Bart's study the way the door does it, then the monitor
await p.evaluate(() => { const q = window.quest; Object.assign(q.S, { scene: 'room', room: 'bart', x: 120, y: 134, met: true }); q.S.bart.mode = 'idle'; });
await p.waitForTimeout(300);
await p.evaluate(() => { const q = window.quest; q.run(() => q.doAction('use', q.hot().find(x => x.name === 'monitor'))); });
await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/deck-0-zoom.png` });
await p.waitForSelector('#deck.on'); await p.waitForTimeout(700);
const n = await p.evaluate(() => fetch('/semibart/talk.md').then(r => r.text()).then(t => t.split('\n').filter(l => /^#( |$)/.test(l.trim())).length));
// each slide with all its bullets up: step forward until the next press would change slides, then shoot
const num = () => p.evaluate(() => document.getElementById('sNum').textContent + (document.getElementById('dEnd').hidden ? '' : 'end'));
const waiting = () => p.evaluate(() => document.querySelectorAll('#sList li.wait').length);
for (let i = 1; i <= n; i++) {
  while (await waiting()) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(120); }
  await p.waitForTimeout(700); await p.screenshot({ path: `${out}/deck-${i}.png` });
  // on to the next slide; a slide can take more clicks than it has lines (slide 1: words, then the film)
  const at = await num(); let k = 0;
  do { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400); } while (await num() === at && ++k < 6);
  if (await num() === at || (await num()).endsWith('end')) break;
}
await p.screenshot({ path: `${out}/deck-end.png` });
await p.keyboard.press('Escape'); await idle(); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/deck-after.png` });
console.log('errors', errs); await b.close();
