// How heavy is the Wrong Note landing page to draw? Loads it in WebKit (Safari's engine) at the M1 iMac's size
// (2240 × 1260 at 2x) and times a full repaint four times. An empty dark page of that size takes about 165 ms here;
// the page with its SVG noise filters took about 630 ms (2026-12-13), with baked textures about 275 ms.
// node scripts/design/wrong-note-perf.mjs [base]
import { webkit } from 'playwright'
const base = process.argv[2] || 'https://wrongnote.xyz/'
const browser = await webkit.launch()
const page = await browser.newPage({ viewport: { width: 2240, height: 1260 }, deviceScaleFactor: 2 })
const t0 = Date.now()
await page.goto(base, { waitUntil: 'load' })
const load = Date.now() - t0
await page.waitForTimeout(2500)
await page.addStyleTag({ content: 'nextjs-portal { display: none }' })
const ms = []
for (let i = 0; i < 4; i++) { const t = Date.now(); await page.screenshot({ type: 'png' }); ms.push(Date.now() - t) }
const filters = await page.evaluate(() => document.querySelectorAll('filter').length)
console.log(`${base}  load ${load} ms · full repaint ${ms.join(' ')} ms · SVG filters on the page: ${filters}`)
await browser.close()
