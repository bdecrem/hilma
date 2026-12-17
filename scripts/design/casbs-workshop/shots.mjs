// Looks at the page: the whole page at 1440 and 390, and the icons close up.
//   node scripts/design/casbs-workshop/shots.mjs <dir> [base]     base defaults to the Strays dev server
import { chromium } from 'playwright'
import fs from 'node:fs'
const dir = process.argv[2], base = process.argv[3] || 'http://localhost:3777'
if (!dir) { console.error('Usage: node shots.mjs <dir> [base]'); process.exit(1) }
fs.mkdirSync(dir, { recursive: true })
const url = `${base}/design/casbs-agents/workshop/index.html`
const b = await chromium.launch()
for (const w of [1440, 390]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: w > 600 ? 1 : 2 })
  await p.goto(url, { waitUntil: 'networkidle' })
  await p.evaluate(async () => {
    for (const i of document.images) { i.loading = 'eager'; if (!i.complete) await new Promise(r => { i.onload = i.onerror = r }) }
  })
  const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
  const broken = await p.evaluate(() => [...document.images].filter(i => !i.naturalWidth).map(i => i.src))
  const count = await p.evaluate(() => document.images.length)
  console.log(w, wide ? 'SLIDES SIDEWAYS' : 'fits', broken.length ? `BROKEN ${broken}` : `${count} pictures`)
  await p.screenshot({ path: `${dir}/page-${w}.png`, fullPage: true })
  const sections = await p.$$('section')
  await sections[1].screenshot({ path: `${dir}/icons-${w}.png` })
  await sections[2].screenshot({ path: `${dir}/parts-${w}.png` })
  await sections[3].screenshot({ path: `${dir}/names-${w}.png` })
  await p.close()
}
const close = await b.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 3 })
await close.goto(url, { waitUntil: 'networkidle' })
await (await close.$$('section'))[1].screenshot({ path: `${dir}/icons-close.png` })
await (await close.$$('section'))[2].screenshot({ path: `${dir}/parts-close.png` })
await b.close()
