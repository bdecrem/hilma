// usage: node apps/sorge/check/look.mjs <out-dir> <base url> <name> <passcode> <#/hash> [...]   (from the repo root, for playwright)
// Signs in as that name and screenshots each address at desktop and phone widths.
import { chromium } from 'playwright'
const [,, out, base, who, pass, ...hashes] = process.argv
const browser = await chromium.launch()
for (const [name, vp] of [['desk', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(base + '/hannelore/')
  await page.waitForSelector('.signin form')
  await page.fill('input[name=name]', who); await page.fill('input[name=passcode]', pass)
  await page.click('button[type=submit]')
  await page.waitForSelector('.top')
  for (const h of hashes) {
    await page.goto(base + '/hannelore/' + h); await page.waitForTimeout(1500)
    await page.screenshot({ path: `${out}/${who}-${name}-${h.replace(/[^a-z0-9]+/gi, '_')}.png` })
  }
  console.log(name, 'errors:', errors.length ? errors : 'none')
  await ctx.close()
}
await browser.close()
