// Photographs public/og-page.html (written by about/build.py's second argument) into public/og.png, 1200 x 630.
// Usage, from the repo root (playwright lives there): node apps/sorge/about/og.mjs
import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1200, height: 630 } })
await p.goto('file://' + path.join(pub, 'og-page.html'))
await p.evaluate(() => document.fonts.ready)
await p.screenshot({ path: path.join(pub, 'og.png') })
await b.close()
