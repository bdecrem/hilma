// Slide 1 of Bart's talk ("What I believe"), click by click: the title alone; the first click (the paragraph,
// then the empty future, the paperclips and the rocket in turn, the rocket staying); the second (the one-seed
// film); and back. Serve public/ first: (cd public && python3 -m http.server 3471)
// Usage: node scripts/semibart/believe-shots.mjs <out-dir> [url]
import { chromium } from 'playwright';
const out = process.argv[2], url = process.argv[3] || 'http://localhost:3471/semibart/index.html';
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 810 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(url); await p.waitForTimeout(800);
await p.evaluate(() => { window.SEMIBART_GATE = null; window.quest.start(); });
await p.evaluate(() => { const q = window.quest; Object.assign(q.S, { scene: 'room', room: 'bart', x: 120, y: 134, met: true }); q.S.bart.mode = 'idle'; });
await p.waitForTimeout(300);
await p.evaluate(() => { const q = window.quest; q.run(() => q.doAction('use', q.hot().find(x => x.name === 'monitor'))); });
await p.waitForSelector('#deck.on'); await p.waitForTimeout(900);
const state = () => p.evaluate(() => ({ slide: document.getElementById('sNum').textContent, title: document.getElementById('sTitle').textContent,
  shown: [...document.querySelectorAll('#sList li')].filter(li => !li.classList.contains('wait')).length,
  para: document.querySelectorAll('#sList li.para').length, pic: (document.querySelector('#sArt canvas') || {}).width || 0 }));
const log = [];
const shot = async name => { await p.screenshot({ path: `${out}/believe-${name}.png` }); log.push({ name, ...(await state()) }); };
await shot('0-title');
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(1500); await shot('1a-nohumans');
await p.waitForTimeout(4000); await shot('1b-paperclips');
await p.waitForTimeout(4000); await shot('1c-rocket');
await p.waitForTimeout(5000); await shot('1d-rocket-stays');
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(2500); await shot('2-film');
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(800); await shot('3-next-slide');
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(800); await shot('3b-after-quote');
await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(800); await shot('3c-back-to-quote');
await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(1500); await shot('4-back-to-1');
console.log(JSON.stringify({ log, errs }, null, 1));
await b.close();
if (errs.length) process.exit(1);
