// Screenshots of /design/wrong-note: the whole page at desktop and phone width,
// each direction's landing page at 390 × 844, and its icon at 1024.
// Usage: node scripts/design/wrong-note-shots.mjs <dir> [base]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const dir = process.argv[2]
const base = process.argv[3] || 'http://localhost:3290'
if (!dir) throw new Error('usage: wrong-note-shots.mjs <dir> [base]')
mkdirSync(dir, { recursive: true })

const browser = await chromium.launch()
const url = `${base}/design/wrong-note`

const desk = await browser.newPage({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 })
await desk.goto(url, { waitUntil: 'networkidle' })
await desk.evaluate(() => document.fonts.ready)
await desk.screenshot({ path: `${dir}/page-desktop.png`, fullPage: true })

for (const slug of ['back-room', 'indigo', 'chart']) {
  await desk.locator(`#${slug}`).screenshot({ path: `${dir}/section-${slug}.png` })
}

// Each landing page at its real size, 3x like a phone.
const hi = await browser.newPage({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 3 })
await hi.goto(url, { waitUntil: 'networkidle' })
await hi.evaluate(() => document.fonts.ready)
await hi.addStyleTag({ content: '.wn-phone { transform: none !important; border: none !important; border-radius: 0 !important; box-shadow: none !important; } .wn-phone-slot { width: 390px !important; height: 844px !important; }' })
for (const slug of ['back-room', 'indigo', 'chart']) {
  await hi.locator(`#${slug} .hero`).screenshot({ path: `${dir}/landing-${slug}.png` })
  await hi.locator(`#${slug} .wn-icon-big svg`).evaluate((el) => { el.setAttribute('width', '341'); el.setAttribute('height', '341') })
  await hi.addStyleTag({ content: `#${slug} .wn-icon-big { width: 341px !important; height: 341px !important; }` })
  await hi.locator(`#${slug} .wn-icon-big`).screenshot({ path: `${dir}/icon-${slug}.png` })
}

const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
await phone.goto(url, { waitUntil: 'networkidle' })
await phone.evaluate(() => document.fonts.ready)
await phone.screenshot({ path: `${dir}/page-phone.png`, fullPage: true })
const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
console.log('phone horizontal overflow px:', overflow)

await browser.close()
console.log('wrote', dir)
