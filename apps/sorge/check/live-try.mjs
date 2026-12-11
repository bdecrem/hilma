import { chromium } from 'playwright'
// usage: PASS=… node apps/sorge/check/live-try.mjs <out-dir> <base url> "<question>"   (from the repo root)
// Signs in as Bart, asks one question in a new conversation, waits for the answer, then watches the conversation's
// collection line until it ends (or 15 minutes), and screenshots the conversation, the list and the chapter's Library.
const [,, out, base, question] = process.argv
const pass = process.env.PASS
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
await page.goto(base + '/hannelore/')
await page.waitForSelector('.signin form')
await page.fill('input[name=name]', 'Bart')
await page.fill('input[name=passcode]', pass)
await page.click('button[type=submit]')
await page.waitForSelector('.composer')
await page.fill('.composer textarea', question)
await page.click('.composer button')
await page.waitForSelector('.turn .q')
await page.waitForSelector('.working', { state: 'visible' })
await page.waitForSelector('.working', { state: 'hidden', timeout: 15 * 60e3 })
console.log('answer:', (await page.locator('.turn .a').last().innerText()).slice(0, 2000))
await page.screenshot({ path: `${out}/live-1-asked.png` })
const chat = page.url()
const t0 = Date.now()
let line = ''
while (Date.now() - t0 < 20 * 60e3) {
  const jobs = page.locator('.step.job')
  line = (await jobs.count()) ? (await jobs.last().innerText()).replace(/\s+/g, ' ') : '(no collection line)'
  if (/came in|added|could not|Not collected|failed/i.test(line) && !/: \d+ of about/.test(line)) break
  await page.waitForTimeout(15000)
}
console.log('line:', line)
await page.screenshot({ path: `${out}/live-2-collected.png` })
await page.goto(base + '/hannelore/#/list'); await page.waitForTimeout(1500)
console.log('list:', (await page.locator('#side-list').innerText()).split('\n').slice(0, 4).join(' | '))
await page.screenshot({ path: `${out}/live-3-list.png` })
await page.goto(base + '/hannelore/#/library/check-chapter'); await page.waitForTimeout(2500)
await page.screenshot({ path: `${out}/live-4-library.png`, fullPage: true })
const vp = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await ctx.storageState() })
const ph = await vp.newPage(); await ph.goto(chat); await ph.waitForTimeout(2500)
await ph.screenshot({ path: `${out}/live-5-phone-chat.png` })
await ph.goto(base + '/hannelore/#/library/check-chapter'); await ph.waitForTimeout(2500)
await ph.screenshot({ path: `${out}/live-6-phone-library.png` })
console.log('chat:', chat)
await browser.close()
