// Loads the real extension in a browser, opens a feed, scrolls, and reports what it did.
//   node scripts/calm-filter/try-extension.mjs <out dir> [url]
// Default url is Bluesky's public feed (no sign-in needed). Writes shot.png and prints the
// counters the extension saved, the verdict of every post on screen and the box's text.
// Uses the key and scorer address in apps/calm-filter/extension/key.local.js.
import { chromium } from 'playwright'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const out = resolve(process.argv[2] || '.')
const url = process.argv[3] || 'https://bsky.app/'
const mode = process.argv[4] || 'dim'   // dim keeps flagged posts on screen for the picture
mkdirSync(out, { recursive: true })
const ext = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps/calm-filter/extension')

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'calm-')), {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
})
const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'))
await worker.evaluate((m) => chrome.storage.local.set({ inflammatory: m }), mode)

const page = await ctx.newPage()
await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(6000)
for (let i = 0; i < 6; i++) {
  await page.mouse.wheel(0, 1400)
  await page.waitForTimeout(1500)
}
await page.waitForTimeout(5000)

const seen = await page.evaluate(() => {
  const posts = [...document.querySelectorAll("[data-testid='tweet'], [data-testid^='feedItem-by-']")]
  return {
    box: document.getElementById('box_chart_id')?.innerText || '(no box)',
    onScreen: posts.length,
    marked: posts.filter((p) => p.dataset.calm).map((p) => p.dataset.calm + ' | ' + p.innerText.replace(/\s+/g, ' ').slice(0, 140)),
    bordered: posts.filter((p) => p.dataset.calmAffect && getComputedStyle(p).borderTopWidth !== '0px').length,
    tagged: posts.filter((p) => p.dataset.calmFlag && getComputedStyle(p, '::after').content.includes('inflammatory')).length,
  }
})
const saved = await worker.evaluate(() => chrome.storage.local.get(null))
await page.screenshot({ path: join(out, 'shot.png') })

for (const key of Object.keys(saved)) {
  if (key.startsWith('counters:')) {
    for (const c of saved[key]) console.log(key, '|', c.name, '| n', c.n, '| inflammatory', c.flagged, '|', JSON.stringify(c.counts))
  }
  if (key.startsWith('verdicts:')) console.log(key, Object.keys(saved[key]).length, 'saved')
}
console.log('posts on screen:', seen.onScreen)
console.log('box:', seen.box.replace(/\n+/g, ' / '))
console.log(seen.marked.length ? seen.marked.join('\n') : 'no post on screen is marked')
console.log('posts with a colored border:', seen.bordered, '| with the inflammatory tag:', seen.tagged)
await ctx.close()
// Bart, 2026-12-14: "i want to see its work in action. the color boxes do that." A build that
// scores posts and draws no border on them fails here.
if (!seen.bordered) {
  console.error('FAIL: no scored post on screen has a colored border')
  process.exit(1)
}
