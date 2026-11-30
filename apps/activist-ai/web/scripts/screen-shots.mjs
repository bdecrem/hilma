#!/usr/bin/env node
// The rest of the app's screens for a design look (OLA-312), beside project-shots.mjs: the sign-in
// and setup pages (the door), What Ola has of yours, Data, Jobs, Activity, Settings, your account and
// your projects, at 390 (WebKit, touch) and 1280; the project page at 768; and the answered
// conversation in both reading faces (Bricolage, and Literata for Ola's own words) into <dir>/reading-face.
//   node scripts/screen-shots.mjs <dir>     (from web/, after `npm run build`; made-up data only)
// The dev server has no sign-in and no account page: those two answers are stood in by the browser
// (a 401 for /api/me, a made-up account), so the pages draw as they do for a real person.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { webkit } from 'playwright'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const WEB = path.join(HERE, '..')
const out = path.resolve(process.argv[2] ?? 'shots')
const faces = path.join(out, 'reading-face')
fs.mkdirSync(faces, { recursive: true })

const p = spawn(process.execPath, [path.join(WEB, 'dev.mjs'), '--dist', '--fake-model', '--port', '0'], { cwd: WEB, env: { ...process.env, OLA_DEV_CONTROLS: '1', OLA_DEV_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'ola-shots-')) }, stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''
p.stderr.on('data', (d) => (log += d))
const url = await new Promise((ok, no) => {
  const t = setTimeout(() => no(new Error(log)), 60_000)
  p.stdout.on('data', (d) => {
    log += d
    const m = /ready (http:\/\/\S+)/.exec(log)
    if (m) clearTimeout(t), ok(m[1])
  })
})
await fetch(new URL('/__dev/source', url), { method: 'POST' })

const ACCOUNT = { hasPassword: true, passwordSetAt: '2026-11-17T10:00:00Z', requirePasskey: false, passkeys: [{ id: 1, added: '2026-11-18T09:00:00Z', lastUsed: '2026-11-29T18:00:00Z' }], minLength: 12, fresh: false }
const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })
const SIZES = { phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true }, laptop: { viewport: { width: 1280, height: 860 } }, tablet: { viewport: { width: 768, height: 1024 } } }

const b = await webkit.launch()
try {
  for (const size of ['phone', 'laptop']) {
    const ctx = await b.newContext(SIZES[size])
    const pg = await ctx.newPage()
    const snap = async (name, full = false) => (await pg.evaluate(() => document.fonts.ready), await pg.waitForTimeout(400), await pg.screenshot({ path: path.join(out, `${size}-${name}.png`), fullPage: full }))
    // The door: signed out, then a setup link.
    await pg.route('**/api/me', (r) => r.fulfill(json({ error: 'signed_out' }, 401)))
    await pg.goto(url)
    await pg.waitForSelector('.gate-form')
    await snap('10-signin')
    await pg.route('**/api/auth/reset/info', (r) => r.fulfill(json({ name: 'Robin Example', handle: 'robin', hasPassword: false, min: 12 })))
    await pg.goto(`${url}#/reset/${'x'.repeat(24)}`)
    await pg.reload()
    await pg.waitForSelector('.gate-form')
    await snap('11-setup')
    await pg.unroute('**/api/me')
    // Your account, your projects.
    await pg.route('**/api/account', (r) => r.fulfill(json(ACCOUNT)))
    await pg.goto(`${url}#/account`)
    await pg.reload()
    await pg.waitForSelector('.account-card')
    await snap('12-account')
    await pg.goto(`${url}#/projects`)
    await pg.reload()
    await pg.waitForSelector('.gate-projects')
    await snap('13-projects')
    // The project's other places.
    await pg.goto(url)
    await pg.waitForSelector('.project-title')
    for (const [name, hash, sel] of [
      ['14-files', '#/files', '.files-title'],
      ['15-data', '#/data', '.files-title'],
      ['16-jobs', '#/jobs', '.files-title'],
      ['17-activity', '#/activity', '.files-title'],
      ['18-settings', '#/settings', '.settings'],
    ]) {
      await pg.goto(`${url}${hash}`)
      await pg.reload()
      await pg.waitForSelector(sel)
      await pg.waitForTimeout(600)
      await pg.evaluate(() => window.scrollTo(0, 0))
      await snap(name)
    }
    await snap('18b-settings-full', true)
    // The promise sheet.
    await pg.goto(`${url}#/`)
    await pg.reload()
    await pg.waitForSelector('.project-title')
    if (size === 'laptop') {
      await pg.getByRole('button', { name: 'On this machine' }).click()
      await pg.waitForSelector('dialog.promise[open]')
      await snap('19-on-this-machine')
      await pg.keyboard.press('Escape')
    }
    // The answered conversation, in both reading faces.
    if (size === 'laptop') {
      await pg.getByRole('button', { name: 'Ask Ola' }).click()
      await pg.waitForSelector('.drawer.open')
    } else await pg.waitForSelector('.drawer.open #ask-input')
    await pg.fill('#ask-input', 'Count the rows in survey.csv with a short program and write the number to rows.md.')
    await pg.press('#ask-input', 'Enter')
    await pg.waitForFunction(() => ['done', 'failed'].includes([...document.querySelectorAll('.drawer .turn')].pop()?.dataset.status ?? ''), null, { timeout: 60_000 })
    await pg.evaluate(() => document.activeElement?.blur())
    await pg.screenshot({ path: path.join(faces, `${size}-1-bricolage.png`) })
    await pg.evaluate(() => document.documentElement.style.setProperty('--font-read', "'Literata', ui-serif, Georgia, serif"))
    await pg.waitForTimeout(300)
    await pg.screenshot({ path: path.join(faces, `${size}-2-literata.png`) })
    await ctx.close()
  }
  // Between the two: a tablet's project page and its conversation.
  const ctx = await b.newContext(SIZES.tablet)
  const pg = await ctx.newPage()
  await pg.goto(url)
  await pg.waitForSelector('.thing')
  await pg.evaluate(() => document.fonts.ready)
  await pg.screenshot({ path: path.join(out, 'tablet-1-home.png') })
  await pg.getByRole('button', { name: 'Ask Ola' }).click()
  await pg.waitForSelector('.drawer.open')
  await pg.waitForTimeout(400)
  await pg.screenshot({ path: path.join(out, 'tablet-2-conversation.png') })
  const [sw, cw] = await pg.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
  if (sw > cw) console.log(`tablet: sideways scroll ${sw}>${cw}`)
  await ctx.close()
  console.log(`shots in ${out}`)
} finally {
  await b.close()
  p.kill()
}
