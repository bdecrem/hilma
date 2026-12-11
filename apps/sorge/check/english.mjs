import { chromium } from 'playwright'
// usage: SORGE_PASS=… node check/english.mjs <out-dir> <base url> <doc id> <page> <english search term>
// (playwright from hilma's root node_modules). Signs in as Bart at desktop and phone width, opens the page of a document
// not in English, taps English and times the translation, reloads and times it again (from the saved copy), switches
// back to Original, then searches the Library in English for a term that should only be in a summary.
const [,, out, base, id, pg, term] = process.argv
const pass = process.env.SORGE_PASS
const browser = await chromium.launch()
for (const [name, vp] of [['desk', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${base}/hannelore/`)
  await page.fill('input[name=name]', 'Bart')
  await page.fill('input[name=passcode]', pass)
  await page.click('button[type=submit]')
  await page.waitForSelector('.top')
  await page.goto(`${base}/hannelore/#/d/${id}/${pg}`)
  const sec = page.locator(`#p${pg}`)
  await sec.waitFor()
  await page.waitForTimeout(400)
  console.log(name, 'summary shown:', await page.locator('.reader .summary').count() > 0)
  await page.screenshot({ path: `${out}/${name}-1-original.png` })
  const btn = sec.locator('.lang')
  let t0 = Date.now()
  await btn.click()
  await page.waitForFunction(p => document.querySelector(`#p${p} .lang`)?.textContent === 'Original', pg, { timeout: 5 * 60e3 })
  console.log(name, `English in ${((Date.now() - t0) / 1000).toFixed(1)} s:`, (await sec.locator('.tx').innerText()).slice(0, 300).replace(/\s+/g, ' '))
  await sec.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${out}/${name}-2-english.png` })
  t0 = Date.now()
  await page.reload()
  await page.waitForFunction(p => document.querySelector(`#p${p} .lang`)?.textContent === 'Original', pg, { timeout: 30e3 })
  console.log(name, `after reload, English back in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  await sec.locator('.lang').click()
  console.log(name, 'switch back:', await sec.locator('.lang').innerText())
  await page.goto(`${base}/hannelore/#/library`)
  await page.waitForSelector('.docs-head input')
  await page.fill('.docs-head input', term)
  await page.waitForTimeout(1500)
  const rows = await page.locator('table.docs tr.row').evaluateAll(rs => rs.map(r => r.dataset.id))
  console.log(name, `Library search "${term}":`, rows.length, 'rows', rows.slice(0, 8).join(' '))
  await page.screenshot({ path: `${out}/${name}-3-search.png` })
  if (errors.length) console.log(name, 'page errors:', errors)
  await ctx.close()
}
await browser.close()
