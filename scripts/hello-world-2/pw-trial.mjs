// node scripts/hello-world-2/pw-trial.mjs <out dir> [base]
// Drives the dog trial on /hello-world-2 in the check experiment (never the live one):
// the dog version on a phone and on a desktop (a strip of frames of the scene each),
// two taps, the tally line, then the plain version. Clear the check rows first with
// `npx tsx scripts/hello-world-2/trial-clear.ts` to start from zero.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2];
const base = process.argv[3] ?? 'http://localhost:3777';
if (!out) throw new Error('usage: pw-trial.mjs <out dir> [base]');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const tallyOf = (page) => page.locator('[data-hw2-tally]').innerText();

async function scene(name, viewport, query, times) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const t0 = Date.now();
  await page.goto(`${base}/hello-world-2?${query}`, { waitUntil: 'load' });
  const arm = await page.locator('[data-hw2-runner]').getAttribute('data-hw2-runner', { timeout: 5000 });
  const strip = { x: 0, y: Math.round(viewport.height * 0.86) - 160, width: viewport.width, height: 160 };
  for (const t of times) {
    const wait = t0 + t - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await page.screenshot({ path: `${out}/${name}-${String(t).padStart(5, '0')}.png`, clip: strip });
  }
  await page.waitForTimeout(1500);
  const before = await tallyOf(page);
  await page.mouse.click(viewport.width / 2, viewport.height * 0.3);
  await page.waitForTimeout(400);
  await page.mouse.click(viewport.width / 2, viewport.height * 0.35);
  await page.waitForTimeout(300);
  const optimistic = await tallyOf(page);
  await page.waitForTimeout(2500); // the flush and its answer
  const after = await tallyOf(page);
  await page.screenshot({ path: `${out}/${name}-page.png` });
  console.log(JSON.stringify({ name, arm, before, optimistic, after }));
  await ctx.close();
}

const phone = { width: 390, height: 844 };
const desk = { width: 1440, height: 900 };
const times = [2400, 2900, 3300, 3600, 3900, 4200, 4600, 5000, 5400, 5800];
await scene('phone-dog', phone, 'trial=check&dog=1', times);
await scene('desk-dog', desk, 'trial=check&dog=1', times);
await scene('phone-plain', phone, 'trial=check&dog=0', [3000]);
await browser.close();
