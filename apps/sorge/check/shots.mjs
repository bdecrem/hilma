import { chromium } from 'playwright'
// usage: node check/shots.mjs <out-dir> <base url> <passcode> [question]   (playwright comes from hilma's root node_modules)
// Signs in as Bart and screenshots sign-in, the main screen, one conversation, the Library, Sources and (when the library
// has documents) the reader, at desktop and phone widths. With a question, it first asks it in a new conversation
// and waits for the answer; without, it opens the newest conversation.
const [,, out, base, pass, question] = process.argv
const browser = await chromium.launch()
let asked = !question
for (const [name, vp] of [['desk', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(base + '/hannelore/')
  await page.waitForSelector('.signin form')
  await page.screenshot({ path: `${out}/${name}-1-signin.png` })
  await page.fill('input[name=name]', 'Bart')
  await page.fill('input[name=passcode]', pass)
  await page.click('button[type=submit]')
  await page.waitForSelector('.composer')
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${out}/${name}-2-main.png` })
  if (!asked) {
    await page.fill('.composer textarea', question)
    await page.click('.composer button')
    await page.waitForSelector('.turn .q')
    await page.waitForSelector('.working', { state: 'visible' })
    await page.waitForSelector('.working', { state: 'hidden', timeout: 10 * 60e3 })
    asked = true
    console.log('answer:', (await page.locator('.turn .a').last().innerText()).slice(0, 3000))
  } else {
    if (name === 'phone') { await page.goto(base + '/hannelore/#/list'); await page.waitForSelector('#side-list a') ; await page.screenshot({ path: `${out}/${name}-2b-list.png` }) }
    await page.click('#side-list a')
    await page.waitForSelector('.turn .a .md')
  }
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${out}/${name}-3-chat.png` })
  await page.goto(base + '/hannelore/#/library')
  await page.waitForSelector('.docs-head')
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${out}/${name}-4-library.png`, fullPage: false })
  await page.evaluate(() => { const p = document.querySelector('.page'); p.scrollTop = p.scrollHeight })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/${name}-4b-library-end.png` })
  await page.goto(base + '/hannelore/#/sources')
  await page.waitForSelector('.src')
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${out}/${name}-4c-sources.png` })
  if (await page.locator('table.docs tr.row').count()) {
    await page.click('table.docs tr.row a')
    await page.waitForSelector('.reader .pg')
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${out}/${name}-5-reader.png` })
  }
  console.log(name, 'errors:', errors.length ? errors : 'none')
  await ctx.close()
}
await browser.close()
