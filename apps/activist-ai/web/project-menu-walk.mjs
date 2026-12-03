#!/usr/bin/env node
// Rename and Delete in the "…" on Your projects (OLA-597), tried on the live Ola as a made-up person:
// two made-up projects; one is opened (its computer turns on), renamed from the menu, then deleted from
// the menu; the row is gone, its computer and its files are gone on the server, the admin's list says
// deleted, and the other project is untouched. Then what is left is destroyed and the person suspended.
// Never a real person's account or project.
//
//   node web/project-menu-walk.mjs [--shots <dir>] [--keep]        (OLA_WALK_SSH, default the Studio)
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
const WHO = `menu${TAG}`
const TEAM = `chk597-${TAG}-team`
const IDS = [`chk597-${TAG}-a`, `chk597-${TAG}-b`]
const SHOTS = arg('--shots', path.join(homedir(), 'Desktop/Ola/project-menu-walk', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')))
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

const state = (id) => spawnSync('ssh', ['-o', 'ConnectTimeout=15', SSH, `ls -d ~/.ola/ws/${id} 2>/dev/null | wc -l`], { encoding: 'utf8' }).stdout.trim()
admin('add-person', WHO, '--name', 'Kit Menu (made up)')
for (const [i, id] of IDS.entries()) admin('create-workspace', id, '--name', `Made-up project ${'AB'[i]}`, '--team', TEAM, '--team-name', 'Menu check', '--owner', WHO)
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
  const names = async () => (await page.locator('.gate-project-name').allInnerTexts()).map((t) => t.trim())
  console.log(`signed in; projects: ${(await names()).join(' | ')}`)

  // Rename A from the menu.
  await page.getByRole('button', { name: 'More for Made-up project A' }).click()
  await page.screenshot({ path: path.join(SHOTS, '1-menu.png') })
  await page.getByLabel("The project's name").first().fill('Tea plans')
  await page.getByRole('button', { name: 'Rename' }).click()
  await page.waitForFunction(() => [...document.querySelectorAll('.gate-project-name')].some((n) => n.textContent.trim() === 'Tea plans'), null, { timeout: 30_000 })
  console.log(`after Rename: ${(await names()).join(' | ')}; the admin's list: ${admin('list').split('\n').find((l) => l.startsWith(`workspace ${IDS[0]} `))?.slice(0, 60)}`)
  await page.screenshot({ path: path.join(SHOTS, '2-renamed.png') })

  // Delete it from the menu: asked once, then gone.
  await page.getByRole('button', { name: 'More for Tea plans' }).click()
  await page.getByRole('button', { name: 'Delete project…' }).click()
  await page.screenshot({ path: path.join(SHOTS, '3-sure.png') })
  console.log(`the question: "${(await page.locator('.gate-more-panel .gate-more-words').last().innerText()).trim()}"`)
  await page.getByRole('button', { name: 'Delete it for good' }).click()
  await page.waitForFunction(() => ![...document.querySelectorAll('.gate-project-name')].some((n) => n.textContent.trim() === 'Tea plans'), null, { timeout: 180_000 })
  const line = admin('list').split('\n').find((l) => l.startsWith(`workspace ${IDS[0]} `)) ?? ''
  console.log(`after Delete: ${(await names()).join(' | ')}; on the server: its computer ${running().includes(`ola-${IDS[0]}`) ? 'STILL RUNNING' : 'gone'}, its folder ${state(IDS[0]) === '0' ? 'gone' : 'STILL THERE'}, the admin's list: ${line.slice(0, 70)}`)
  await page.screenshot({ path: path.join(SHOTS, '4-deleted.png') })
  if (running().includes(`ola-${IDS[0]}`) || state(IDS[0]) !== '0' || !/ deleted,/.test(line)) throw new Error('the project is not gone on the server')
  if (!(await names()).includes('Made-up project B')) throw new Error('the other project went too')
  // Its address no longer opens, and it cannot be renamed any more.
  const csrf = (await (await page.request.get(`${ORIGIN}/api/me`)).json()).csrf
  const again = await page.request.post(`${ORIGIN}/api/projects/rename`, { headers: { origin: ORIGIN, 'x-ola-csrf': csrf }, data: { slug: IDS[0], name: 'Back' } })
  const other = await page.request.post(`${ORIGIN}/api/projects/delete`, { headers: { origin: ORIGIN, 'x-ola-csrf': csrf }, data: { slug: 'city-night' } })
  console.log(`renaming the deleted project: ${again.status()} (must be 404); deleting someone else's project: ${other.status()} (must be 404)`)
  if (again.status() !== 404 || other.status() !== 404) throw new Error('a deleted or foreign project was not refused')
  console.log(`PASS  shots in ${SHOTS}`)
} catch (e) {
  failed = e
  console.log(`FAIL  ${e.message}`)
  await browser.contexts()[0]?.pages()[0]?.screenshot({ path: path.join(SHOTS, 'fail.png') }).catch(() => {})
} finally {
  await browser.close()
  if (!args.includes('--keep')) cleanup()
}
process.exit(failed ? 1 : 0)
