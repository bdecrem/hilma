#!/usr/bin/env node
// OLA-603: a project opened while the four places are in use is offered the hosted model, or waits.
//
//   node remote-offer-walk.mjs [shots-dir]
//
// Starts the dev server (built page, scripted model) playing a full machine that has an extra place
// free (OLA_DEV_FULL=1 OLA_DEV_FULL_OFFER=1), opens the page at 390 px and at 1280 px, and checks what
// the person sees: the full sentence, the offer in one sentence with the model's and the company's
// names, and two buttons. "Wait" puts the offer away and the page keeps waiting. "Open on Together AI"
// opens the project at once, with a note that it runs on that model until it next closes.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SHOTS = process.argv[2] ?? null
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })
let passed = 0
let failed = 0
const t = (name, ok, why = '') => (ok ? passed++ : failed++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !why ? '' : `: ${why}`}`))

const built = spawnSync(path.join(HERE, 'node_modules/.bin/vite'), ['build', '--logLevel', 'error'], { cwd: HERE, encoding: 'utf8' })
if (built.status !== 0) (console.error(built.stderr || built.stdout), process.exit(1))

async function server() {
  const dev = spawn(process.execPath, [path.join(HERE, 'dev.mjs'), '--dist', '--fake-model', '--port', '0'], {
    cwd: HERE,
    env: { ...process.env, OLA_DEV_CONTROLS: '1', OLA_DEV_FULL: '1', OLA_DEV_FULL_OFFER: '1', OLA_DEV_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'ola-offer-')) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let out = ''
  dev.stderr.on('data', (d) => (out += d))
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`dev server did not start:\n${out}`)), 90_000)
    dev.stdout.on('data', (d) => {
      out += d
      const m = /ready (http:\/\/\S+)/.exec(out)
      if (m) (clearTimeout(timer), resolve(m[1]))
    })
    dev.on('exit', (c) => reject(new Error(`dev server exited ${c}:\n${out}`)))
  })
  return { url, stop: () => dev.kill() }
}
const until = async (fn, ms, what) => {
  const end = Date.now() + ms
  for (;;) {
    if (await fn()) return
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`)
    await new Promise((r) => setTimeout(r, 250))
  }
}

const browser = await chromium.launch()
try {
  for (const [name, width, height] of [['phone', 390, 844], ['laptop', 1280, 800]]) {
    const dev = await server()
    try {
      const page = await browser.newPage({ viewport: { width, height } })
      const body = () => page.locator('body').innerText()
      await page.goto(dev.url)
      let text = ''
      try {
        await until(async () => /Or open it now on Inkling 2 Small at Together AI/.test((text = await body())), 20_000, 'the offer')
        t(`${name}: the full sentence and the offer, with the model and the company named`, /running as many projects as it can/.test(text) && /Your files stay on Ola’s computer/.test(text), text.slice(0, 500))
      } catch (e) {
        t(`${name}: the full sentence and the offer`, false, `${e.message}; page: ${text.slice(0, 400)}`)
      }
      await page.waitForTimeout(1500)
      text = await body()
      t(`${name}: no "could not be read" beside the offer`, !/could not be read/.test(text), text.slice(0, 500))
      const yes = page.getByRole('button', { name: 'Open on Together AI' })
      const wait = page.getByRole('button', { name: 'Wait', exact: true })
      t(`${name}: one offer on the page, with its two buttons`, (await yes.count()) === 1 && (await wait.count()) === 1, `${await yes.count()} yes, ${await wait.count()} wait`)
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-offer.png`), fullPage: true })
      // Wait: the offer is put away, the page still says full and keeps waiting.
      await wait.click()
      text = await body()
      t(`${name}: Wait puts the offer away and the page keeps waiting`, /Waiting for a place/.test(text) && /running as many projects as it can/.test(text) && (await yes.count()) === 0, text.slice(0, 400))
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-waiting.png`), fullPage: true })
      await page.close()

      // A second visit: the yes opens the project at once, marked as running on the hosted model.
      const again = await browser.newPage({ viewport: { width, height } })
      await again.goto(dev.url)
      const yes2 = again.getByRole('button', { name: 'Open on Together AI' })
      await yes2.waitFor({ timeout: 20_000 })
      const t0 = Date.now()
      await yes2.click()
      try {
        await until(async () => /This project is running on Inkling 2 Small at Together AI/.test((text = await again.locator('body').innerText())), 15_000, 'the project to open with its note')
        t(`${name}: the yes opens the project in ${((Date.now() - t0) / 1000).toFixed(1)} s, with the note that it runs on that model`, !/running as many projects as it can/.test(text) && Date.now() - t0 < 6000, text.slice(0, 400))
      } catch (e) {
        t(`${name}: the yes opens the project with its note`, false, `${e.message}; page: ${text.slice(0, 400)}`)
      }
      await again.waitForTimeout(1500)
      text = await again.locator('body').innerText()
      t(`${name}: no "could not be read" after it opened`, !/could not be read/.test(text), text.slice(0, 500))
      if (SHOTS) await again.screenshot({ path: path.join(SHOTS, `${name}-opened-remote.png`), fullPage: true })
      await again.close()
    } finally {
      dev.stop()
    }
  }
} finally {
  await browser.close()
}
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
