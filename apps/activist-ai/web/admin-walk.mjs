#!/usr/bin/env node
// The admin's page "Ola right now" (OLA-591), tried on the live Ola as made-up people: a made-up admin
// with one made-up project opens it (its computer turns on), opens Admin from Your projects, sees the
// project in Computers, presses Turn off, and the computer is off on the server. A second made-up
// person who is not an admin is refused the document. Then the project is destroyed and both people
// suspended. Never a real person's account or project; no real project is touched.
//
//   node web/admin-walk.mjs [--shots <dir>] [--keep]        (OLA_WALK_SSH, default the Studio)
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
const ADMIN = `adm${TAG}`
const PLAIN = `pln${TAG}`
const ID = `chk591-${TAG}`
const SHOTS = arg('--shots', path.join(homedir(), 'Desktop/Ola/admin-walk', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')))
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


function cleanup() {
  remote('workspace/ws.mjs', ['destroy', ID, '--confirm', ID], { ok: true }), console.log(`cleanup: ${ID} destroyed`)
  for (const who of [ADMIN, PLAIN]) (remote('frontdesk/admin.mjs', ['suspend', who], { ok: true }), console.log(`cleanup: ${who} suspended`))
}

admin('add-person', ADMIN, '--name', 'Kit Admin (made up)', '--admin')
admin('add-person', PLAIN, '--name', 'Kit Plain (made up)')
admin('create-workspace', ID, '--name', 'Made-up admin check', '--team', `${ID}-team`, '--team-name', 'Admin check', '--owner', ADMIN)
const linkOf = (who) => admin('invite', who, '--hours', '2').split(/\s+/).find((w) => w.startsWith('https://'))

const { chromium } = await import('playwright')
const browser = await chromium.launch()
let failed = null
const signIn = async (who) => {
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 1300 }, deviceScaleFactor: 2 })).newPage()
  await page.goto(linkOf(who))
  await page.getByLabel('Choose a password').fill(`made up ${randomBytes(9).toString('base64url')} walk`)
  await page.getByRole('button', { name: 'Make my account' }).click()
  await page.waitForSelector('.gate-title, .project-title', { timeout: 60_000 })
  return page
}
try {
  const page = await signIn(ADMIN)
  await page.goto(`${ORIGIN}/?w=${ID}`)
  await page.waitForSelector('.project-title', { timeout: 120_000 })
  const t0 = Date.now()
  while (!running().includes(`ola-${ID}`)) {
    if (Date.now() - t0 > 420_000) throw new Error(`${ID} did not turn on within 7 minutes`)
    await page.waitForTimeout(3000)
  }
  console.log(`${ID} is on (${Math.round((Date.now() - t0) / 1000)} s)`)

  await page.goto(`${ORIGIN}/#/projects`)
  await page.getByRole('link', { name: 'Admin', exact: true }).click()
  await page.waitForSelector('.now-summary', { timeout: 30_000 })
  const row = page.locator('.now-row', { hasText: 'Made-up admin check' })
  await row.waitFor({ timeout: 30_000 })
  console.log(`summary: ${(await page.locator('.now-summary').innerText()).replace(/\s+/g, ' ')}`)
  console.log(`its row: ${(await row.innerText()).replace(/\s+/g, ' ')}`)
  for (const h of ['Computers', 'People here', 'Models', 'Machine', 'What happened']) if (!(await page.getByRole('heading', { name: h }).count())) throw new Error(`no section "${h}"`)
  console.log(`sections: 5 of 5; computers listed ${await page.locator('.now-row').count()}; people ${await page.locator('.now-section:has(h2:text-is("People here")) li').count()}; models: ${(await page.locator('.now-section:has(h2:text-is("Models")) li').first().innerText()).replace(/\s+/g, ' ')}; machine: ${(await page.locator('.now-section:has(h2:text-is("Machine")) li').first().innerText()).replace(/\s+/g, ' ')}`)
  await page.screenshot({ path: path.join(SHOTS, '1-right-now.png'), fullPage: true })

  await row.getByRole('button', { name: 'Turn off' }).click()
  await row.waitFor({ state: 'detached', timeout: 60_000 })
  const still = running().includes(`ola-${ID}`)
  console.log(`after Turn off: the row is gone; on the server ${ID} is ${still ? 'STILL RUNNING' : 'off'}`)
  await page.screenshot({ path: path.join(SHOTS, '2-turned-off.png'), fullPage: true })
  if (still) throw new Error('the computer is still running on the server')

  // A person who is not an admin: no Admin link, and the document and the action are refused.
  const plain = await signIn(PLAIN)
  await plain.goto(`${ORIGIN}/#/projects`)
  await plain.waitForTimeout(1500)
  const links = await plain.getByRole('link', { name: 'Admin', exact: true }).count()
  const csrf = (await (await plain.request.get(`${ORIGIN}/api/me`)).json()).csrf
  const doc = await plain.request.get(`${ORIGIN}/api/admin/now`)
  const off = await plain.request.post(`${ORIGIN}/api/admin/off`, { headers: { origin: ORIGIN, 'x-ola-csrf': csrf }, data: { slug: ID } })
  console.log(`not an admin: Admin links ${links}, the document ${doc.status()}, turn off ${off.status()} (must be 0, 404, 404)`)
  if (links || doc.status() !== 404 || off.status() !== 404) throw new Error('a person who is not an admin was not refused')
  console.log(`PASS  shots in ${SHOTS}`)
} catch (e) {
  failed = e
  console.log(`FAIL  ${e.message}`)
} finally {
  await browser.close()
  if (!args.includes('--keep')) cleanup()
}
process.exit(failed ? 1 : 0)
