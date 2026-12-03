#!/usr/bin/env node
// The Projects screen's dots and "Turn off" (OLA-589), tried on the live Ola as a made-up person:
// two made-up projects, one opened (its computer turns on), the dot seen on Your projects, "…" and
// Turn off pressed, the dot gone and the computer off on the server. Then both projects are destroyed
// and the person suspended. Never a real person's account or project.
//
//   node web/projects-walk.mjs [--shots <dir>] [--keep]        (OLA_WALK_SSH, default the Studio)
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const arg = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt)
const ORIGIN = 'https://app.ola.cx'
const SSH = process.env.OLA_WALK_SSH || 'ola@100.100.60.59'
const WHO = 'kitprojects'
const TEAM = 'chk589-team'
const IDS = ['chk589-a', 'chk589-b']
const SHOTS = arg('--shots', path.join(homedir(), 'Desktop/Ola/projects-walk', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')))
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
  const listed = admin('list')
  for (const id of IDS) if (new RegExp(`^workspace ${id} `, 'm').test(listed)) remote('workspace/ws.mjs', ['destroy', id, '--confirm', id], { ok: true }), console.log(`cleanup: ${id} destroyed`)
  if (new RegExp(`^person ${WHO} .* active`, 'm').test(listed)) admin('suspend', WHO), console.log(`cleanup: ${WHO} suspended`)
}
if (args.includes('--cleanup')) (cleanup(), process.exit(0))

const listed = admin('list')
if (!new RegExp(`^person ${WHO} `, 'm').test(listed)) admin('add-person', WHO, '--name', 'Kit Projects (made up)')
for (const [i, id] of IDS.entries()) if (!new RegExp(`^workspace ${id} `, 'm').test(listed)) admin('create-workspace', id, '--name', `Made-up project ${'AB'[i]}`, '--team', TEAM, '--team-name', 'Projects check', '--owner', WHO)
const link = admin('invite', WHO, '--hours', '2').split(/\s+/).find((w) => w.startsWith('https://'))
if (!link) throw new Error('no setup link from the admin command')

const { chromium } = await import('playwright')
const browser = await chromium.launch()
let failed = null
try {
  const page = await (await browser.newContext({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: 2 })).newPage()
  await page.goto(link)
  await page.getByLabel('Choose a password').fill(`made up ${randomBytes(9).toString('base64url')} walk`)
  await page.getByRole('button', { name: 'Make my account' }).click()
  await page.waitForSelector('.gate-projects', { timeout: 60_000 })
  console.log(`signed in; projects listed: ${await page.locator('.gate-row').count()}, dots: ${await page.locator('.gate-row .on-dot').count()}`)
  await page.screenshot({ path: path.join(SHOTS, '1-both-off.png') })

  // Open project A: its computer turns on (it may wait for a place on a full machine).
  await page.goto(`${ORIGIN}/?w=${IDS[0]}`)
  await page.waitForSelector('.project-title', { timeout: 120_000 })
  const t0 = Date.now()
  while (!running().includes(`ola-${IDS[0]}`)) {
    if (Date.now() - t0 > 420_000) throw new Error(`${IDS[0]} did not turn on within 7 minutes`)
    await page.waitForTimeout(3000)
  }
  console.log(`${IDS[0]} is on (${Math.round((Date.now() - t0) / 1000)} s)`)
  await page.goto(`${ORIGIN}/#/projects`)
  await page.waitForSelector('.gate-row.on .on-dot', { timeout: 30_000 })
  console.log(`Your projects: dots ${await page.locator('.gate-row .on-dot').count()}; the line above: "${(await page.locator('.gate-on-count').innerText()).trim()}"`)
  await page.screenshot({ path: path.join(SHOTS, '2-a-on.png') })

  await page.getByRole('button', { name: 'More for Made-up project A' }).click()
  await page.screenshot({ path: path.join(SHOTS, '3-more-open.png') })
  await page.getByRole('button', { name: 'Turn off' }).click()
  await page.waitForSelector('.gate-row .on-dot', { state: 'detached', timeout: 60_000 })
  const still = running().includes(`ola-${IDS[0]}`)
  console.log(`after Turn off: dots ${await page.locator('.gate-row .on-dot').count()}; on the server ${IDS[0]} is ${still ? 'STILL RUNNING' : 'off'}`)
  await page.screenshot({ path: path.join(SHOTS, '4-off.png') })
  if (still) throw new Error('the computer is still running on the server')

  // A project that is not this person's: refused.
  const csrf = (await (await page.request.get(`${ORIGIN}/api/me`)).json()).csrf
  const other = await page.request.post(`${ORIGIN}/api/projects/off`, { headers: { origin: ORIGIN, 'x-ola-csrf': csrf }, data: { slug: 'city-night' } })
  console.log(`turning off someone else's project: ${other.status()} (must be 404)`)
  if (other.status() !== 404) throw new Error('another person’s project was not refused')
  console.log(`PASS  shots in ${SHOTS}`)
} catch (e) {
  failed = e
  console.log(`FAIL  ${e.message}`)
} finally {
  await browser.close()
  if (!args.includes('--keep')) cleanup()
}
process.exit(failed ? 1 : 0)
