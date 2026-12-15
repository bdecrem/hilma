// Taps the fallen o ten times, then the E flat eight times, on the Wrong Note landing page and prints the notes it played (as semitones from the sample,
// from each source's playback rate) and whether the E flat key moved. Run: node scripts/design/wrong-note-tap.mjs [base] [shot.png]
import { chromium } from 'playwright'
const base = process.argv[2] || 'http://localhost:3288/design/wrong-note/landing'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.addInitScript(() => {
  window.__notes = []
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...a) { window.__notes.push(+(Math.log2(this.playbackRate.value) * 12).toFixed(2)); return start.apply(this, a) }
  const anim = Element.prototype.animate
  window.__anims = []
  Element.prototype.animate = function (...a) { window.__anims.push(this.getAttribute('class')); return anim.apply(this, a) }
})
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(base)
await page.waitForTimeout(1800)
const o = page.locator('.wl-tip')
await o.click() // first tap starts loading the piano
await page.waitForTimeout(600)
for (let i = 0; i < 9; i++) { await o.click(); await page.waitForTimeout(90) }
const key = page.locator('.gk-eb')
await page.waitForTimeout(2200) // let the o's tune reset
for (let i = 0; i < 8; i++) { await key.click({ force: true }); await page.waitForTimeout(90) }
if (process.argv[3]) await page.screenshot({ path: process.argv[3] })
console.log('notes', JSON.stringify(await page.evaluate(() => window.__notes)))
console.log('animated', JSON.stringify(await page.evaluate(() => window.__anims)))
console.log('errors', JSON.stringify(errors))
await browser.close()
