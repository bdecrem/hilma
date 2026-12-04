// Screenshots of the Ola web app (dev.mjs) at laptop and phone size, light and dark.
//   node scripts/design/ola-web-shots.mjs <dir> [base] [hash]
import { chromium } from 'playwright'
const [dir, base = 'http://127.0.0.1:4620/', hash = '#/'] = process.argv.slice(2)
const b = await chromium.launch()
for (const theme of ['light', 'dark']) for (const [w, h, n] of [[1440, 900, 'desk'], [390, 844, 'phone']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: n === 'phone' ? 2 : 1, colorScheme: theme })
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(base + hash); await p.waitForTimeout(2500)
  await p.screenshot({ path: `${dir}/web-${theme}-${n}.png` })
  if (errs.length) console.log(theme, n, errs)
  await ctx.close()
}
await b.close()
