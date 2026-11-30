#!/usr/bin/env node
// Dark (OLA-570) at 390 and 1280: a conversation with an answer, a question card, the approval sheet,
// the side panel with Settings and with a thing Ola made, your account (Appearance) and your
// projects; the sign-in page to show the room does not change.
//   node scripts/dark-shots.mjs <dir> [light]     (from web/, after `npm run build`; made-up data)
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { webkit } from 'playwright'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const WEB = path.join(HERE, '..')
const out = path.resolve(process.argv[2] ?? 'shots')
const LOOK = process.argv[3] === 'light' ? 'light' : 'dark'
fs.mkdirSync(out, { recursive: true })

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
const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })
const ACCOUNT = { hasPassword: true, passwordSetAt: '2026-11-17T10:00:00Z', requirePasskey: false, passkeys: [], minLength: 12, fresh: false }
const done = (pg) => pg.waitForFunction(() => ['done', 'failed'].includes([...document.querySelectorAll('.drawer .turn')].pop()?.dataset.status ?? ''), null, { timeout: 60_000 })

const b = await webkit.launch()
try {
  for (const [name, opts] of [
    ['laptop', { viewport: { width: 1280, height: 860 } }],
    ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true }],
  ]) {
    const ctx = await b.newContext(opts)
    await ctx.addInitScript((look) => localStorage.setItem('ola.appearance', look), LOOK)
    const pg = await ctx.newPage()
    const snap = async (n, full = false) => (await pg.waitForTimeout(400), await pg.screenshot({ path: path.join(out, `${name}-${n}.png`), fullPage: full }))
    await pg.goto(url)
    await pg.waitForSelector('.drawer.open #ask-input')
    await pg.evaluate(() => document.fonts.ready)
    await snap('0-empty')
    await pg.fill('#ask-input', 'Count the rows in survey.csv with a short program and write the number to rows.md.')
    await pg.press('#ask-input', 'Enter')
    await done(pg)
    await pg.evaluate(() => document.activeElement?.blur())
    await snap('1-answer')
    await pg.fill('#ask-input', 'Make the page, but ask me which one first')
    await pg.press('#ask-input', 'Enter')
    await pg.waitForSelector('.question-card')
    await pg.locator('.question-card').scrollIntoViewIfNeeded()
    await snap('2-question')
    await pg.locator('.question-option').first().click()
    await pg.waitForFunction(() => !document.querySelector('.question-card'))
    await done(pg).catch(() => {})
    await pg.getByRole('button', { name: 'Stop' }).first().click({ timeout: 2000 }).catch(() => {})
    await pg.goto(`${url}#/`)
    await pg.reload()
    await pg.waitForSelector('.drawer.open #ask-input')
    if (name === 'laptop') {
      await pg.getByRole('link', { name: 'Settings', exact: true }).click()
      await pg.waitForSelector('.side-panel #settings-title')
      await snap('4-settings')
      await pg.keyboard.press('Escape')
      await pg.waitForSelector('.side-panel', { state: 'detached' })
      await pg.evaluate(() => (location.hash = '#/view?path=rows.md'))
      await pg.waitForSelector('.side-panel .thing-view')
      await snap('5-made-page')
      await pg.keyboard.press('Escape')
      await pg.getByRole('link', { name: /^Made by Ola/ }).click()
      await pg.waitForSelector('.side-panel .thing')
      await snap('6-made-by-ola')
    } else {
      await pg.goto(`${url}#/settings`)
      await pg.waitForSelector('#settings-title')
      await snap('4-settings')
      await pg.goto(`${url}#/view?path=rows.md`)
      await pg.waitForSelector('.thing-view')
      await snap('5-made-page')
      await pg.goto(`${url}#/`)
      await pg.getByRole('tab', { name: /Made by Ola/ }).click()
      await pg.waitForSelector('.thing')
      await snap('6-made-by-ola')
    }
    await pg.goto(`${url}#/`)
    await pg.waitForSelector('.drawer.open #ask-input')
    if (name === 'phone') await pg.getByRole('tab', { name: 'Conversation' }).click().catch(() => {})
    await pg.getByRole('button', { name: 'New conversation' }).click({ timeout: 3000 }).catch(() => {})
    await pg.locator('#lots-switch').setChecked(false, { force: true })
    await pg.fill('#ask-input', 'Count the rows in survey.csv with a short program and write the number to rows.md.')
    await pg.press('#ask-input', 'Enter')
    await pg.waitForSelector('dialog.approval[open]', { timeout: 30_000 })
    await snap('3-approval')
    await pg.locator('dialog.approval[open]').getByRole('button', { name: /^Yes, for the rest/ }).click()
    await done(pg).catch(() => {})
    await pg.locator('#lots-switch').setChecked(true, { force: true }).catch(() => {})
    await pg.route('**/api/account', (r) => r.fulfill(json(ACCOUNT)))
    await pg.goto(`${url}#/account`)
    await pg.reload()
    await pg.waitForSelector('.segmented')
    await snap('7-account', true)
    await pg.goto(`${url}#/projects`)
    await pg.reload()
    await pg.waitForSelector('.gate-projects')
    await snap('8-projects')
    await pg.route('**/api/me', (r) => r.fulfill(json({ error: 'signed_out' }, 401)))
    await pg.goto(`${url}#/`)
    await pg.reload()
    await pg.waitForSelector('.gate-form')
    await snap('9-signin')
    await ctx.close()
  }
  console.log(`shots in ${out}`)
} finally {
  await b.close()
  p.kill()
}
