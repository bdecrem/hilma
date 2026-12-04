// The shell around a project (Dec 4), walked once against `OLA_DEV_PROJECTS=1 node dev.mjs --fake-model`:
// the "On" pill by the project's name turns the project off and the page says so and turns it on
// again; "…" on a row of the column; the column slid in on a phone; an old #/projects link.
//   node scripts/design/ola-shell-walk.mjs <dir> [base]
import { chromium } from 'playwright'
const [dir, base = 'http://127.0.0.1:4620/'] = process.argv.slice(2)
const b = await chromium.launch()
const errs = []
const said = []
const ok = (cond, what) => (said.push(`${cond ? 'ok  ' : 'FAIL'} ${what}`), cond || (process.exitCode = 1))
const onNow = async (p) => (await (await p.request.get(base + 'api/projects/on')).json()).on.map((x) => x.slug)

const desk = await b.newPage({ viewport: { width: 1440, height: 900 } })
desk.on('pageerror', (e) => errs.push(e.message))
await desk.goto(base); await desk.waitForSelector('.power-pill')
ok(new URL(desk.url()).searchParams.get('w') === 'dev', 'no project in the address: one opens')
ok(!(await desk.locator('.gate-projects').count()), 'no page listing the projects')
await desk.click('.power-pill:visible'); await desk.waitForSelector('.power-pop')
await desk.screenshot({ path: `${dir}/s-desk-on-pop.png` })
await desk.click('.power-pop button'); await desk.waitForSelector('.power-pill.off')
await desk.waitForTimeout(1500)
ok(!(await onNow(desk)).includes('dev'), 'turned off from its own page: its computer is off')
await desk.waitForTimeout(6000)
ok(!(await onNow(desk)).includes('dev'), 'and it stays off with the project still open')
await desk.screenshot({ path: `${dir}/s-desk-off.png` })
await desk.reload(); await desk.waitForSelector('.power-pill.off'); await desk.waitForTimeout(1500)
ok(!(await onNow(desk)).includes('dev'), 'opened again: it shows and stays off')
await desk.click('.power-pill:visible'); await desk.waitForSelector('.power-pop'); await desk.screenshot({ path: `${dir}/s-desk-off-pop.png` })
await desk.click('.power-pop button'); await desk.waitForSelector('.power-pill:not(.off)', { timeout: 15000 })
ok((await onNow(desk)).includes('dev'), 'Turn on: the project is back, its computer on')
// Another project that is on (the dev server keeps what an earlier walk turned off).
const other = desk.locator('.rail-row:has(.rail-dot.on):not(:has([aria-current]))').first()
if (await other.count()) {
  const before = (await onNow(desk)).length
  await other.locator('.rail-line').hover(); await other.locator('.rail-more').click()
  await desk.waitForSelector('.rail-panel'); await desk.screenshot({ path: `${dir}/s-desk-row-more.png` })
  const offButton = desk.locator('.rail-panel button:has-text("Turn off")')
  if (await offButton.count()) {
    await offButton.click(); await desk.waitForTimeout(800)
    ok((await onNow(desk)).length === before - 1, 'Turn off on another row turns that project off')
  } else ok(/only its owner/.test(await desk.locator('.rail-panel').innerText()), 'a project you can only read says its owner turns it off')
}
await desk.click('.rail-add'); await desk.waitForSelector('.rail-new'); await desk.screenshot({ path: `${dir}/s-desk-new.png` })
await desk.goto(base + '#/account'); await desk.waitForSelector('.shell'); await desk.screenshot({ path: `${dir}/s-desk-account.png` })
await desk.goto(base + '#/admin'); await desk.waitForTimeout(1500); await desk.screenshot({ path: `${dir}/s-desk-admin.png` })

const ph = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
ph.on('pageerror', (e) => errs.push(e.message))
await ph.goto(base + '#/projects'); await ph.waitForSelector('.rail.open')
ok(true, 'an old #/projects link opens a project with the column slid in')
await ph.screenshot({ path: `${dir}/s-phone-rail.png` })
await ph.keyboard.press('Escape'); await ph.waitForTimeout(300)
ok(!(await ph.locator('.rail.open').count()), 'Escape closes the column')
await ph.click('.power-pill:visible'); await ph.waitForSelector('.power-pop'); await ph.screenshot({ path: `${dir}/s-phone-on-pop.png` })
await ph.click('.power-pop button'); await ph.waitForSelector('.power-pill.off:visible'); await ph.screenshot({ path: `${dir}/s-phone-off.png` })
await ph.goto(base + '?w=dev#/account'); await ph.waitForSelector('.shell'); await ph.screenshot({ path: `${dir}/s-phone-account.png` })

const mid = await b.newPage({ viewport: { width: 1000, height: 760 } })
await mid.addInitScript(() => localStorage.setItem('ola.appearance', 'blue'))
await mid.goto(base); await mid.waitForSelector('.power-pill'); await mid.click('.crumb-projects'); await mid.waitForSelector('.rail.open')
await mid.screenshot({ path: `${dir}/s-mid-blue-rail.png` })
console.log(said.join('\n')); console.log('errors', errs)
await b.close()
