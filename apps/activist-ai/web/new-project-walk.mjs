#!/usr/bin/env node
// "+" makes a project at once and its first request names it (Bart, Dec 7), tried on the live Ola as a
// made-up admin: "+" pressed, no name asked, the project opens as "New project", one request is sent,
// and the name in the column and at the top becomes the request's words. Then the person deletes the
// project from the page's own route and is suspended. Never a real person's account or project.
//
//   node web/new-project-walk.mjs [--shots <dir>] [--keep]        (OLA_WALK_SSH, default the Studio)
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const arg = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt)
const ORIGIN = 'https://app.ola.cx'
const SSH = process.env.OLA_WALK_SSH || 'ola@100.100.60.59'
// A fresh made-up person each run: a suspended one cannot be invited again.
const WHO = `kitnp${Date.now().toString(36).slice(-6).replace(/[0-9]/g, (d) => 'abcdefghij'[d])}`
const ASK = 'Please write a haiku about a made-up tenants meeting'
const NAME = 'Write a haiku about a made-up tenants'
const SHOTS = arg('--shots', path.join(homedir(), 'Desktop/Ola/new-project-walk', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')))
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
  // A project this walk left behind (it deletes its own): the lines that name the person as owner.
  for (const m of listed.matchAll(/^workspace (project-[a-z0-9]{6}) .* active, .*$/gm)) if (m[0].includes(`${WHO} owner`)) remote('workspace/ws.mjs', ['destroy', m[1], '--confirm', m[1]], { ok: true }), console.log(`cleanup: ${m[1]} destroyed`)
  if (new RegExp(`^person ${WHO} .* active`, 'm').test(listed)) admin('suspend', WHO), console.log(`cleanup: ${WHO} suspended`)
}
if (args.includes('--cleanup')) (cleanup(), process.exit(0))

const listed = admin('list')
if (!new RegExp(`^person ${WHO} `, 'm').test(listed)) admin('add-person', WHO, '--name', 'Kit New Project (made up)', '--admin')
const link = admin('invite', WHO, '--hours', '2').split(/\s+/).find((w) => w.startsWith('https://'))
if (!link) throw new Error('no setup link from the admin command')

const { chromium } = await import('playwright')
const browser = await chromium.launch()
let failed = null
let page = null
try {
  page = await (await browser.newContext({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: 2 })).newPage()
  await page.goto(link)
  await page.getByLabel('Choose a password').fill(`made up ${randomBytes(9).toString('base64url')} walk`)
  await page.getByRole('button', { name: 'Make my account' }).click()
  await page.waitForSelector('.rail-add', { timeout: 60_000 })
  await page.getByRole('button', { name: 'New project' }).click()
  await page.waitForTimeout(400)
  const asked = await page.locator('.rail-new input').count()
  await page.screenshot({ path: path.join(SHOTS, '1-pressed.png') })
  if (asked) throw new Error('a name was asked for')
  await page.waitForURL(/\?w=project-[a-z0-9]{6}/, { timeout: 180_000 })
  await page.waitForSelector('.project-title', { timeout: 120_000 })
  const slug = new URL(page.url()).searchParams.get('w')
  console.log(`"+" made ${slug} with no name asked; it opened as "${(await page.locator('.project-title').first().innerText()).trim()}"`)
  await page.screenshot({ path: path.join(SHOTS, '2-opened.png') })
  if (!(await page.locator('#ask-input:visible').count())) await page.locator('.askbar-open, .askbar input, .askbar textarea').first().click({ timeout: 5000 }).catch(() => {})
  await page.locator('#ask-input:visible').waitFor({ timeout: 120_000 })
  await page.locator('#ask-input').fill(ASK)
  await page.keyboard.press('Enter')
  await page.waitForFunction((n) => [...document.querySelectorAll('.project-title')].some((e) => e.textContent.trim() === n), NAME, { timeout: 420_000 })
  const inRail = await page.locator('.rail-row', { hasText: NAME }).count()
  console.log(`after the first request the top says "${NAME}"; rows in the column with that name: ${inRail}`)
  await page.screenshot({ path: path.join(SHOTS, '3-named.png') })
  await page.locator('.panel-toggle').click().catch(() => {})
  await page.waitForTimeout(800)
  await page.screenshot({ path: path.join(SHOTS, '4-panel-open.png') })
  if (!inRail) throw new Error('the column does not show the new name')
  if (!args.includes('--keep')) {
    const csrf = (await (await page.request.get(`${ORIGIN}/api/me`)).json()).csrf
    const gone = await page.request.post(`${ORIGIN}/api/projects/delete`, { headers: { origin: ORIGIN, 'x-ola-csrf': csrf }, data: { slug }, timeout: 180_000 })
    console.log(`the project deleted by its owner: ${gone.status()}`)
  }
  console.log(`PASS  shots in ${SHOTS}`)
} catch (e) {
  failed = e
  console.log(`FAIL  ${e.message}`)
  await page?.screenshot({ path: path.join(SHOTS, 'fail.png') }).catch(() => {})
} finally {
  await browser.close()
  if (!args.includes('--keep')) cleanup()
}
process.exit(failed ? 1 : 0)
