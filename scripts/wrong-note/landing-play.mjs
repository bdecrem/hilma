// Looks at the landing page's keyboard being played, in a headless browser:
//   node scripts/wrong-note/landing-play.mjs <dir> [base]      (base defaults to http://localhost:3288)
// Presses the keyboard once and shoots the page at rest, on the wrong note, as the key swings home, home, and with the
// record playing; then stops it. Prints what the player reports and any console error. `--phone` does it at 390 × 844,
// `--webkit` in Safari's engine.
import { chromium, webkit } from 'playwright'
import { mkdirSync } from 'node:fs'

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const phone = process.argv.includes('--phone')
const dir = args[0] ?? 'shots'
const base = args[1] ?? 'http://localhost:3288'
mkdirSync(dir, { recursive: true })

const safari = process.argv.includes('--webkit')
const browser = safari ? await webkit.launch() : await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: phone ? 2 : 1 })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(`${base}/design/wrong-note/landing`, { waitUntil: 'networkidle' })
await page.waitForTimeout(2200) // the o in "wrong" has tipped
const tag = (safari ? 'webkit-' : '') + (phone ? 'phone-' : '')
const shot = (name) => page.screenshot({ path: `${dir}/${tag}${name}.png` })
await shot('0-rest')
// Pressed from inside the page, so the times below count from the press itself.
await page.evaluate(() => document.getElementById('wl-press').click())
const t = Date.now()
for (const [ms, name] of [[90, '1-wrong-note'], [300, '2-rattle'], [1100, '3-swinging-home'], [1500, '4-home'], [4000, '5-playing'], [9000, '6-playing']]) {
  await page.waitForTimeout(Math.max(0, ms - (Date.now() - t)))
  await shot(name)
  console.log(name, JSON.stringify(await page.evaluate(() => ({ phase: window.__wl?.phase, fired: window.__wl?.next, of: window.__wl?.notes, shown: window.__wl?.shown, text: document.querySelector('.wl-now')?.textContent }))))
}
await page.click('.wl-stop')
await page.waitForTimeout(900)
await shot('7-stopped')
console.log('stopped', JSON.stringify(await page.evaluate(() => ({ phase: window.__wl?.phase, text: document.querySelector('.wl-now')?.textContent }))))
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors')
await browser.close()
