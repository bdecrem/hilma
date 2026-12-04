// One pass through the Ola web app's new look (OLA-604) against dev.mjs --fake-model:
// asks for a chart, then shoots the conversation, each side tab, dark mode and the phone.
//   node scripts/design/ola-web-walk.mjs <dir> [base]
import { chromium } from 'playwright'
const [dir, base = 'http://127.0.0.1:4620/'] = process.argv.slice(2)
const b = await chromium.launch()
const errs = []
const desk = await b.newPage({ viewport: { width: 1440, height: 900 } })
desk.on('pageerror', (e) => errs.push(e.message))
await desk.goto(base + '#/'); await desk.waitForTimeout(2000)
await desk.fill('#ask-input', 'Make a chart of the survey')
await desk.click('.composer .send-button')
await desk.waitForTimeout(9000)
await desk.screenshot({ path: `${dir}/w-desk-chat.png` })
for (const [h, n] of [['#/data', 'data'], ['#/activity', 'activity'], ['#/settings', 'settings']]) {
  await desk.goto(base + h); await desk.waitForTimeout(1500); await desk.screenshot({ path: `${dir}/w-desk-${n}.png` })
}
await desk.emulateMedia({ colorScheme: 'dark' })
await desk.goto(base + '#/'); await desk.waitForTimeout(2000); await desk.screenshot({ path: `${dir}/w-desk-dark.png` })
const ph = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
ph.on('pageerror', (e) => errs.push(e.message))
await ph.goto(base + '#/'); await ph.waitForTimeout(2500); await ph.screenshot({ path: `${dir}/w-phone-chat.png` })
for (const [label, n] of [['Artifacts', 'art'], ['Data', 'data'], ['Activity', 'act'], ['Chat', 'chat2']]) {
  await ph.click(`.phone-tab:has-text("${label}")`); await ph.waitForTimeout(1200); await ph.screenshot({ path: `${dir}/w-phone-${n}.png` })
}
console.log('errors', errs)
await b.close()
