#!/usr/bin/env node
// The project page's layout (OLA-312, Nov 30: the conversation is the page, the project's places
// open in a panel beside it) at 1280, 900 and 390: a conversation with an answer, then Settings,
// a thing Ola made and Made by Ola beside it; on a phone the Menu and the pushed pages.
//   node scripts/layout-shots.mjs <dir>     (from web/, after `npm run build`; made-up data only)
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { webkit } from 'playwright'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const WEB = path.join(HERE, '..')
const out = path.resolve(process.argv[2] ?? 'shots')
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

const b = await webkit.launch()
try {
  for (const [name, opts] of [
    ['1280', { viewport: { width: 1280, height: 860 } }],
    ['900', { viewport: { width: 900, height: 860 } }],
    ['390', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true }],
  ]) {
    const ctx = await b.newContext(opts)
    const pg = await ctx.newPage()
    const snap = async (n) => (await pg.waitForTimeout(400), await pg.screenshot({ path: path.join(out, `${name}-${n}.png`) }))
    await pg.goto(url)
    await pg.waitForSelector('.drawer.open #ask-input')
    await pg.evaluate(() => document.fonts.ready)
    await pg.fill('#ask-input', 'Count the rows in survey.csv with a short program and write the number to rows.md.')
    await pg.press('#ask-input', 'Enter')
    await pg.waitForFunction(() => ['done', 'failed'].includes([...document.querySelectorAll('.drawer .turn')].pop()?.dataset.status ?? ''), null, { timeout: 60_000 })
    await pg.evaluate(() => document.activeElement?.blur())
    await snap('1-conversation')
    if (name === '390') {
      await pg.getByRole('button', { name: 'Menu' }).click()
      await snap('2-menu')
      await pg.locator('dialog.menu-sheet').getByRole('link', { name: /^Settings/ }).click()
      await pg.waitForSelector('#settings-title')
      await snap('3-settings')
      await pg.goBack()
      await pg.getByRole('tab', { name: 'Conversation' }).click()
      await pg.waitForSelector('.drawer.open .made-pages a')
      await pg.locator('.made-pages a').last().click()
      await pg.waitForSelector('.thing-view')
      await snap('4-made-page')
    } else {
      await pg.getByRole('link', { name: 'Settings', exact: true }).click()
      await pg.waitForSelector('.side-panel #settings-title')
      await snap('2-settings')
      await pg.getByRole('button', { name: 'Close the panel' }).click()
      await pg.waitForSelector('.side-panel', { state: 'detached' })
      await pg.locator('.made-pages a').last().click()
      await pg.waitForSelector('.side-panel .thing-view')
      await snap('3-made-page')
      await pg.getByRole('button', { name: 'Wider' }).click()
      await snap('3b-made-page-wider')
      await pg.keyboard.press('Escape')
      await pg.getByRole('link', { name: /^Made by Ola/ }).click()
      await pg.waitForSelector('.side-panel .thing')
      await snap('4-made-by-ola')
    }
    await ctx.close()
  }
  console.log(`shots in ${out}`)
} finally {
  await b.close()
  p.kill()
}
