#!/usr/bin/env node
// The shell (Dec 4), tried once on the live Ola as a made-up person with one made-up project:
// the invitation page, a password, the project opens by itself (no page listing the projects), the
// "On" pill by its name, Turn off from the project's own page (its computer is off on the server and
// stays off while the page says so), Turn on, sign out, and a real sign-in with the name and the
// password on the new sign-in page. Then the project is destroyed and the person suspended. Never a
// real person's account or project.
//
//   node web/shell-walk.mjs [--shots <dir>]        (OLA_WALK_SSH, default the Studio)
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const arg = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt)
const ORIGIN = 'https://app.ola.cx'
const SSH = process.env.OLA_WALK_SSH || 'ola@100.100.60.59'
const TAG = randomBytes(3).toString('hex')
const WHO = `shell${TAG}`
const ID = `chkshell-${TAG}`
const SHOTS = arg('--shots', path.join(homedir(), 'Desktop/Ola/shell-walk', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')))
mkdirSync(SHOTS, { recursive: true })

const REMOTE = `
const fs = require('fs'), cp = require('child_process')
const env = { ...process.env, OLA_HOME: process.env.HOME + '/.ola' }
for (const l of fs.readFileSync(process.env.HOME + '/.ola/frontdesk.env', 'utf8').split('\\n')) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/)
  if (m) env[m[1]] = m[2].replace(/^"|"$/g, '')
}
const [tool, ...rest] = process.argv.slice(2)
const r = cp.spawnSync(process.execPath, [tool, ...rest], { env, encoding: 'utf8' })
process.stdout.write(r.stdout); process.stderr.write(r.stderr); process.exit(r.status ?? 1)
`
function remote(tool, a, { ok = false } = {}) {
  const q = a.map((s) => `'${String(s).replace(/'/g, `'\\''`)}'`).join(' ')
  const r = spawnSync('ssh', ['-o', 'ConnectTimeout=15', SSH, `cd ~/ola-staging/current/apps/activist-ai && PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin node - ${tool} ${q}`], { input: REMOTE, encoding: 'utf8', timeout: 600_000 })
  if (r.status !== 0 && !ok) throw new Error(`${tool} ${a[0]}: ${(r.stderr || '').trim().split('\n').pop()}`)
  return (r.stdout || '').trim()
}
const admin = (...a) => remote('frontdesk/admin.mjs', a)
const running = () => spawnSync('ssh', ['-o', 'ConnectTimeout=15', SSH, "/usr/local/bin/container ls | awk 'NR>1{print $1}'"], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean)
const isOn = () => running().includes(`ola-${ID}`)
function cleanup() {
  remote('workspace/ws.mjs', ['destroy', ID, '--confirm', ID], { ok: true })
  admin('suspend', WHO)
  console.log(`cleanup: ${ID} destroyed, ${WHO} suspended`)
}

admin('add-person', WHO, '--name', 'Kit Shell (made up)')
admin('create-workspace', ID, '--name', 'Made-up shell project', '--team', `${ID}-team`, '--team-name', 'Shell check', '--owner', WHO)
const link = admin('invite', WHO, '--hours', '2').split(/\s+/).find((w) => w.startsWith('https://'))
if (!link) throw new Error('no setup link from the admin command')
const PW = `made up ${randomBytes(9).toString('base64url')} walk`

const { chromium } = await import('playwright')
const browser = await chromium.launch()
let failed = null
const said = []
const ok = (cond, what) => (said.push(`${cond ? 'ok  ' : 'FAIL'} ${what}`), console.log(said.at(-1)), cond || (failed ??= what))
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(link)
  await page.getByLabel('Choose a password').waitFor()
  await page.screenshot({ path: path.join(SHOTS, '1-invitation.png') })
  await page.getByLabel('Choose a password').fill(PW)
  await page.getByRole('button', { name: 'Make my account' }).click()
  // One project and none named: it opens by itself, and its computer turns on.
  await page.waitForSelector('.app .rail.pinned', { timeout: 60_000 })
  ok(new URL(page.url()).searchParams.get('w') === ID, 'after the invitation the project opens by itself')
  await page.waitForSelector('.power-pill:visible', { timeout: 420_000 })
  ok(isOn(), '"On" shows by its name once its computer is on')
  await page.screenshot({ path: path.join(SHOTS, '2-project-on.png') })
  await page.click('.power-pill:visible')
  await page.waitForSelector('.power-pop')
  await page.screenshot({ path: path.join(SHOTS, '3-on-pop.png') })
  await page.click('.power-pop button')
  // Off, the project stays open and readable (Dec 4: "jump into any project ... view the chat, but
  // when they try to chat, THEN it turns on").
  await page.waitForSelector('.power-pill.off:visible', { timeout: 60_000 })
  const t0 = Date.now()
  while (isOn() && Date.now() - t0 < 60_000) await page.waitForTimeout(2000)
  ok(!isOn(), `Turn off from the project page: its computer is off on the server (${Math.round((Date.now() - t0) / 1000)} s)`)
  ok(!!(await page.locator('.app').count()), 'the project is still open, with "Off" by its name')
  await page.waitForTimeout(20_000)
  ok(!isOn(), 'it is still off 20 s later with the project open')
  await page.reload()
  await page.waitForSelector('.power-pill.off:visible', { timeout: 60_000 })
  await page.waitForTimeout(15_000)
  ok(!isOn(), 'opened again from nothing: the project shows, and its computer stays off')
  await page.screenshot({ path: path.join(SHOTS, '4-open-off.png') })
  // The first request turns it on.
  const SAY = 'Answer with the one word: hello'
  await page.locator('.composer textarea, textarea').first().fill(SAY)
  await page.keyboard.press('Enter')
  await page.waitForSelector('.power-pill:not(.off):visible', { timeout: 420_000 })
  ok(isOn(), 'a request sent: its computer turned on, and the pill says On')
  const answered = await page.waitForFunction(() => [...document.querySelectorAll('.drawer .turn .answer')].some((e) => e.innerText.trim().length > 0), null, { timeout: 420_000 }).then(() => true, () => false)
  ok(answered, 'and Ola answered it')
  await page.screenshot({ path: path.join(SHOTS, '5-answered.png') })
  // Off again: the conversation is there to read.
  await page.click('.power-pill:visible')
  await page.click('.power-pop button')
  await page.waitForSelector('.power-pill.off:visible', { timeout: 90_000 })
  const t1 = Date.now()
  while (isOn() && Date.now() - t1 < 60_000) await page.waitForTimeout(2000)
  await page.reload()
  await page.waitForSelector('.power-pill.off:visible', { timeout: 60_000 })
  const shown = await page.waitForFunction((say) => document.querySelector('.drawer')?.innerText.includes(say), SAY, { timeout: 30_000 }).then(() => true, () => false)
  await page.waitForTimeout(10_000)
  ok(shown && !isOn(), 'off and opened again: the conversation is there to read, and the computer is still off')
  await page.screenshot({ path: path.join(SHOTS, '6-read-off.png') })
  await page.click('.power-pill:visible')
  await page.click('.power-pop button')
  await page.waitForSelector('.power-pill:not(.off):visible', { timeout: 420_000 })
  ok(isOn(), '"Turn on now" in the pill turns it on')
  // Sign out, and in again on the new sign-in page.
  await page.locator('.rail-foot button:has-text("Sign out")').click()
  await page.waitForSelector('.door #gate-handle', { timeout: 30_000 })
  await page.screenshot({ path: path.join(SHOTS, '7-sign-in.png') })
  await page.fill('#gate-handle', WHO)
  await page.getByLabel('Password').fill(PW)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForSelector('.app .rail.pinned', { timeout: 60_000 })
  ok(new URL(page.url()).searchParams.get('w') === ID, 'a name and a password on the new sign-in page: in, and the project opens')
  await page.screenshot({ path: path.join(SHOTS, '8-signed-in.png') })
  ok(!errs.length, `no error on the page${errs.length ? `: ${errs.join(' | ')}` : ''}`)
} catch (e) {
  failed = e.message
  console.log(`FAIL ${e.message.split('\n')[0]}`)
} finally {
  await browser.close()
  cleanup()
}
console.log(failed ? `shell walk: FAILED (${failed.split('\n')[0]}); shots in ${SHOTS}` : `shell walk: ${said.length} of ${said.length}; shots in ${SHOTS}`)
process.exit(failed ? 1 : 0)
