// node scripts/hello-world-2/pw-names.mjs <out dir> [base]
// The click on "Bart & Luke" (Names.tsx), in the check experiment, as a no-dog visit:
// one tap on the headline counts; a click on the names swaps them, plays the dog chase
// with "luke was here" on the sign (a strip of frames) and blows nothing up; a tap after
// that is not counted; a second click swaps back and plays it again. Then the whole page
// on a phone and on a desktop, for the small print at the bottom.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const out = process.argv[2];
const base = process.argv[3] ?? 'http://localhost:3777';
if (!out) throw new Error('usage: pw-names.mjs <out dir> [base]');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const phone = { width: 390, height: 844 };
const ctx = await browser.newContext({ viewport: phone, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto(`${base}/hello-world-2?trial=check&dog=0`, { waitUntil: 'load' });
const names = page.locator('[data-hw2-names]');
const tally = () => page.locator('[data-hw2-tally]').innerText();
const taps = async () => Number((await tally()).match(/no dog [\d,]+ visits?, ([\d,]+) taps?/)[1].replace(/,/g, ''));
const strip = { x: 0, y: Math.round(phone.height * 0.86) - 160, width: phone.width, height: 160 };
const frames = async (name) => {
  for (let i = 0; i < 12; i++) {
    await page.screenshot({ path: `${out}/${name}-${String(i).padStart(2, '0')}.png`, clip: strip });
    await page.waitForTimeout(330);
  }
};

assert.equal(await names.innerText(), 'Bart & Luke');
await page.waitForTimeout(5500); // the first crossing is over, the blast is armed
assert.equal(await page.locator('[data-hw2-runner]').count(), 0);
const t0 = await taps();
await page.mouse.click(phone.width / 2, phone.height * 0.3);
await page.waitForTimeout(3000);
const t1 = await taps();
assert.equal(t1, t0 + 1, 'a tap before the names counts');

await names.click();
assert.equal(await names.innerText(), 'Luke & Bart');
assert.equal(await page.locator('[data-hw2-runner]').getAttribute('data-hw2-runner'), 'dog');
await frames('luke-first');
await page.waitForTimeout(1500);
assert.equal(await taps(), t1, 'the click on the names is not a tap');

await page.mouse.click(phone.width / 2, phone.height * 0.3);
await page.waitForTimeout(3000);
assert.equal(await taps(), t1, 'a tap after the names is not counted');

await names.click();
assert.equal(await names.innerText(), 'Bart & Luke');
assert.equal(await page.locator('[data-hw2-runner]').count(), 1, 'one chase at a time');
await frames('bart-first');
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/page-phone.png` });
await ctx.close();

for (const [name, viewport] of [['page-desk', { width: 1440, height: 900 }], ['page-small', { width: 375, height: 667 }]]) {
  const c = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const p = await c.newPage();
  await p.goto(`${base}/hello-world-2?dog=0`, { waitUntil: 'load' });
  await p.waitForTimeout(6500);
  await p.screenshot({ path: `${out}/${name}.png` });
  await c.close();
}
await browser.close();
console.log(JSON.stringify({ ok: true, tapsBefore: t0, tapsAfter: t1 }));
