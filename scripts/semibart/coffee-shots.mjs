// The free coffee page (public/semibart/coffee.html), every step at a phone's width, then one walk
// through it by its buttons. Serve public/ first: (cd public && python3 -m http.server 3471)
// Usage: node scripts/semibart/coffee-shots.mjs <out-dir> [base]
import { chromium, devices } from 'playwright';
const out = process.argv[2], base = process.argv[3] || 'http://localhost:3471';
const b = await chromium.launch();
const p = await b.newPage({ ...devices['iPhone 13'] });
const errs = [], reqs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
p.on('request', r => { if (!r.url().startsWith(base) && !/fonts\.(googleapis|gstatic)\.com/.test(r.url())) reqs.push(r.url()); });
await p.goto(base + '/semibart/coffee.html'); await p.waitForTimeout(1500);
const n = await p.evaluate(() => window.coffee.STEPS.length);
// the walk: every second button to its last line, then the big one
const walk = [];
for (let i = 0; i < n - 1; i++) {
  const s = await p.evaluate(i => { const s = window.coffee.STEPS[i]; return { h: s.h, says: s.says ? s.says.length : 0 }; }, i);
  for (let k = 0; k < s.says + 1 && s.says; k++) if (await p.locator('#alt').isVisible()) await p.click('#alt');
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${out}/coffee-${i}.png` });
  walk.push({ step: s.h, note: await p.textContent('#note'), owe: await p.textContent('#total') });
  await p.click('#go'); await p.waitForTimeout(300);
}
await p.waitForTimeout(700);
await p.screenshot({ path: `${out}/coffee-${n - 1}.png`, fullPage: true });
const receipt = await p.evaluate(() => [...document.querySelectorAll('.rc div')].map(d => d.textContent));
const overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
await p.click('#alt'); await p.waitForTimeout(300);
const again = await p.evaluate(() => ({ h: document.getElementById('h').textContent, owe: document.getElementById('owe').hidden }));
console.log(JSON.stringify({ walk, receipt, overflow, again, errs, reqs }, null, 1));
await b.close();
if (errs.length || reqs.length || overflow) process.exit(1);
