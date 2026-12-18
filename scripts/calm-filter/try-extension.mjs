// Loads the real extension in a headless browser on a feed, and reports and photographs what it did.
//   node scripts/calm-filter/try-extension.mjs <out dir> [url] [--stub] [--dark]
// Default url is Bluesky's public feed (no sign-in needed; X needs one, so it cannot be driven
// headless). Without --stub it uses the servers in key.local.js (the real ones after setup.mjs)
// and prints what it saw. With --stub it runs stub.mjs (fixed answers: one muted post, one
// contradicted claim, one unconfirmed, one that is checking for 5 s), points the extension at it
// for the run only, and takes the screenshots: 1-folded.png, 2-opened.png, 3-claims.png,
// 4-panel.png, 5-popup.png. --dark runs the site and the popup in their dark theme.
import { chromium } from 'playwright'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startStub } from './stub.mjs'

const args = process.argv.slice(2)
const flags = new Set(args.filter((a) => a.startsWith('--')))
const [outArg, urlArg] = args.filter((a) => !a.startsWith('--'))
const out = resolve(outArg || '.')
const url = urlArg || 'https://bsky.app/'
const useStub = flags.has('--stub')
const scheme = flags.has('--dark') ? 'dark' : 'light'
mkdirSync(out, { recursive: true })
const ext = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps/calm-filter/extension')
const keyFile = join(ext, 'key.local.js')
const keyBefore = readFileSync(keyFile, 'utf8')

let stub = null
let failed = false
const fail = (why) => { failed = true; console.error('FAIL:', why) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

if (useStub) {
  stub = await startStub(3299)
  const key = keyBefore.split('\n').filter((l) => l.startsWith('var CALM_KEY'))
  writeFileSync(keyFile, [...key, `var CALM_BACKEND = "${stub.url}";`, `var CALM_CHECK = "${stub.url}";`].join('\n') + '\n')
}

let ctx
try {
  ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'calm-')), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 900 },
    colorScheme: scheme,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  })
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'))
  const extId = new URL(worker.url()).host

  const page = await ctx.newPage()
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(6000)
  // Bluesky greets a visitor with a sign-up window over the feed; it has a way past it
  await page.getByText('Explore the app').click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(800)

  // a picture of the feed column around one element
  const shoot = async (selector, file, above = 60, below = 60) => {
    const el = page.locator(selector).first()
    await el.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(500)
    const box = await el.boundingBox()
    const col = await el.evaluate((e) => {
      let c = e
      while (c.parentElement && c.parentElement.getBoundingClientRect().width < 700) c = c.parentElement
      const r = c.getBoundingClientRect()
      return { x: r.x, width: r.width }
    })
    const y = Math.max(0, box.y - above)
    const bottom = Math.min(900, box.y + box.height + below)
    await page.screenshot({ path: join(out, file), clip: { x: col.x, y, width: col.width, height: Math.max(40, bottom - y) } })
    console.log('wrote', join(out, file))
  }

  if (useStub) {
    // the four fixed posts are the first four the extension reads: wait for the claims to settle
    await page.waitForSelector('.calm-row .calm-muted', { timeout: 20000 }).catch(() => fail('no folded post'))
    await page.mouse.wheel(0, 900)   // the fourth post is a screen down
    await page.waitForSelector('.calm-checking', { timeout: 15000 }).catch(() => fail('no "Checking this claim…" line'))
    if (!failed) await shoot('.calm-checking', '3a-checking.png', 200, 80)
    await page.waitForFunction(() => document.querySelectorAll('.calm-flag').length >= 3, null, { timeout: 20000 })
      .catch(() => fail('fewer than three claim lines'))
    const labels = await page.$$eval('.calm-flag', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ')))
    console.log('claim lines:', labels)
    if (labels.some((l) => /fake|false/i.test(l))) fail('a label says fake or false')

    await shoot('.calm-row', '1-folded.png', 140, 160)
    await page.click('.calm-row [data-calm-act=show]')
    await page.waitForTimeout(300)
    await shoot('.calm-opened-bar', '2-opened.png', 20, 200)
    await shoot('.calm-choices', '2b-choices.png', 120, 330)
    await shoot('.calm-flag', '3-claims.png', 220, 120)
    await page.click('.calm-flag.calm-no')
    await page.waitForTimeout(300)
    await page.click('.calm-check [data-calm-act=tell]')
    await page.keyboard.type('The district posted a correction at noon.')
    await shoot('.calm-check', '4-panel.png', 220, 40)
    await page.click('.calm-check [data-calm-act=tell-send]')
    await page.waitForTimeout(500)
    if (stub.feedback.length !== 1) fail('the feedback did not reach the check server')
    else console.log('feedback sent:', JSON.stringify(stub.feedback[0]))
    if (!page.url().startsWith(url)) fail('a click opened the post: ' + page.url())

    // the topic and trust lists, as the reader would have them, then the popup
    await worker.evaluate(() => chrome.storage.local.set({ topics: ['City council', 'Crypto'], trusted: ['danaokafor', 'harborwire'] }))
    const pop = await ctx.newPage()
    await pop.setViewportSize({ width: 320, height: 600 })
    await pop.goto(`chrome-extension://${extId}/settings.html`)
    await pop.waitForTimeout(800)
    const h = await pop.evaluate(() => document.body.scrollHeight)
    await pop.screenshot({ path: join(out, '5-popup.png'), clip: { x: 0, y: 0, width: 320, height: h } })
    console.log('wrote', join(out, '5-popup.png'), '|', (await pop.innerText('.head')).replace(/\n+/g, ' / '))
  } else {
    for (let i = 0; i < 6; i++) {
      await page.mouse.wheel(0, 1400)
      await page.waitForTimeout(1500)
    }
    await page.waitForTimeout(8000)
    await page.screenshot({ path: join(out, 'shot.png') })
    console.log('wrote', join(out, 'shot.png'))
  }

  const seen = await page.evaluate(() => ({
    muted: document.querySelectorAll('[data-calm-mute]').length,
    rows: document.querySelectorAll('.calm-row').length,
    claims: [...document.querySelectorAll('.calm-claim')].map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 100)),
  }))
  const saved = await worker.evaluate(() => chrome.storage.local.get(null))
  for (const key of Object.keys(saved)) {
    if (/^(verdicts3|checks):/.test(key)) console.log(key, Object.keys(saved[key]).length, 'saved')
    if (/^(today|status):/.test(key)) console.log(key, JSON.stringify(saved[key]).slice(0, 200))
  }
  console.log('muted posts:', seen.muted, '| folded lines:', seen.rows)
  console.log('claim lines:', seen.claims.length ? seen.claims.join(' | ') : 'none')
} finally {
  if (ctx) await ctx.close()
  if (stub) stub.server.close()
  writeFileSync(keyFile, keyBefore)   // the extension points where it pointed before the run
}
process.exit(failed ? 1 : 0)
