// Bart's slides keep his layout (Nov 30: "YOU MUST RESPECT MY SLIDES"): whatever plays in a slide's picture slot,
// the words column, the picture slot's column and the close button sit exactly where they sit on every other slide.
// Fails loudly when slide 1 (the one with the film) differs from slide 2 by more than a pixel.
//   node scripts/semibart/deck-layout-check.mjs [url]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://localhost:3277/semibart';
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 810 } })).newPage();
await p.goto(url); await p.waitForTimeout(800);
await p.evaluate(() => { window.SEMIBART_GATE = null; window.quest.start(); });
await p.evaluate(() => { const q = window.quest; Object.assign(q.S, { scene: 'room', room: 'bart', x: 120, y: 134, met: true }); q.S.bart.mode = 'idle'; });
await p.waitForTimeout(300);
await p.evaluate(() => { const q = window.quest; q.run(() => q.doAction('use', q.hot().find(x => x.name === 'monitor'))); });
await p.waitForSelector('#deck.on'); await p.waitForTimeout(700);
const boxes = () => p.evaluate(() => {
  const r = s => { const e = document.querySelector(s).getBoundingClientRect(); return [e.left, e.top, e.width].map(Math.round); };
  const art = document.getElementById('sArt').getBoundingClientRect();
  return { words: r('.s-txt'), slotX: [Math.round(art.left), Math.round(art.width)], close: r('#dBack'), foot: r('.foot') };
});
for (let k = 0; k < 2; k++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(120); }   // slide 1 opens on its title; two clicks: the paragraph and the dark pictures, then the film
await p.waitForTimeout(800);
const one = await boxes();
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400);   // the Kobeissi quote (slide 2 since Dec 2), up at once
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(700);   // Data and Privacy, its first bullet and picture
const two = await boxes();
await b.close();
const bad = Object.keys(one).filter(k => one[k].some((v, i) => Math.abs(v - two[k][i]) > 1));
if (bad.length) { console.error('FAIL: slide 1 moves', bad.join(', '), '\nslide 1', JSON.stringify(one), '\nslide 2', JSON.stringify(two)); process.exit(1); }
console.log('ok: slide 1 keeps the layout of slide 2 (words, picture slot, close button, footer)');
