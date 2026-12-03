#!/usr/bin/env node
// A project is one conversation (OLA-598), tried on the live Ola as a made-up person: a project that
// holds two conversations made the old way (two sessions, one request each) opens as one scroll with
// both requests in order; a request typed on the page lands in the session used last and no session
// is made; a second browser shows the same three turns. No "New conversation", no earlier list.
// Then the project is destroyed and the person suspended. Never a real person's account or project.
//
//   node web/one-conversation-walk.mjs [--shots <dir>] [--keep]        (OLA_WALK_SSH, default the Studio)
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
const WHO = `one${TAG}`
const TEAM = `chk598-${TAG}-team`
const IDS = [`chk598-${TAG}-a`]
const SHOTS = arg('--shots', path.join(homedir(), 'Desktop/Ola/one-conversation-walk', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')))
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


admin('add-person', WHO, '--name', 'Kit One Talk (made up)')
admin('create-workspace', IDS[0], '--name', 'Made-up one talk', '--team', TEAM, '--team-name', 'One talk check', '--owner', WHO)
const link = admin('invite', WHO, '--hours', '2').split(/\s+/).find((w) => w.startsWith('https://'))
const { chromium } = await import('playwright')
const browser = await chromium.launch()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = null
try {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  await page.goto(link)
  await page.getByLabel('Choose a password').fill(`made up ${randomBytes(9).toString('base64url')} walk`)
  await page.getByRole('button', { name: 'Make my account' }).click()
  await page.waitForSelector('.gate-projects, .project-title', { timeout: 60_000 })
  const open = async (p) => {
    await p.goto(`${ORIGIN}/?w=${IDS[0]}`)
    await p.waitForSelector('.project-title', { timeout: 420_000 })
    if (!(await p.locator('#ask-input:visible').count())) await p.locator('.askbar-open, .askbar input, .askbar textarea').first().click({ timeout: 5000 }).catch(() => {})
    await p.locator('#ask-input:visible').waitFor({ timeout: 420_000 })
  }
  await open(page)
  const csrf = (await (await page.request.get(`${ORIGIN}/api/me`)).json()).csrf
  const h = { origin: ORIGIN, 'x-ola-csrf': csrf, 'x-ola-workspace': IDS[0] }
  const get = async (p) => (await page.request.get(`${ORIGIN}/oc${p}`, { headers: h })).json()
  const post = async (p, data) => { const r = await page.request.post(`${ORIGIN}/oc${p}`, { headers: h, data }); if (!r.ok()) throw new Error(`${p}: ${r.status()} ${(await r.text()).slice(0, 120)}`); return r.json().catch(() => ({})) }
  const idle = async (sid, limit = 600) => { for (let i = 0; i < limit / 3; i++) { await sleep(3000); if (!Object.keys((await get('/api/session/active')).data ?? {}).includes(sid)) return } throw new Error('a request did not end') }
  // Two conversations made the old way: a session each, one request each.
  const made = []
  for (const word of ['ALPHA', 'BRAVO']) {
    const s = await post('/api/session', { title: `old ${word}`, metadata: { autonomy: 'go' } })
    const sid = s.data?.id ?? s.id
    await post(`/api/session/${sid}/prompt`, { text: `Reply with the single word ${word} and nothing else.` })
    await idle(sid)
    made.push(sid)
    console.log(`an old conversation with the request ${word}: ${sid.slice(0, 14)}`)
  }
  const words = async (p) => (await p.locator('.turn').allInnerTexts()).map((t) => (/ALPHA|BRAVO|CHARLIE/.exec(t.replace(/\s+/g, ' ')) ?? ['?'])[0])
  await open(page)
  await page.waitForFunction(() => document.querySelectorAll('.turn').length >= 2, null, { timeout: 60_000 })
  const one = await words(page)
  const text = await page.locator('body').innerText()
  console.log(`the project opened: ${one.length} turns in one scroll: ${one.join(', ')}; "New conversation" on the page: ${/New conversation/i.test(text) ? 'YES' : 'no'}; earlier conversations offered: ${/earlier conversation/i.test(text) ? 'YES' : 'no'}`)
  await page.screenshot({ path: path.join(SHOTS, '1-one-scroll.png') })
  if (one.join() !== 'ALPHA,BRAVO') throw new Error('the two old conversations are not one scroll in order')
  if (/New conversation|earlier conversation/i.test(text)) throw new Error('a control for separate conversations is still on the page')
  // A request typed on the page: it continues the conversation used last; no session is made.
  const before = await page.locator('.turn').count()
  await page.locator('#ask-input:visible').fill('Reply with the single word CHARLIE and nothing else.')
  await page.keyboard.press('Enter')
  await page.waitForFunction((n) => document.querySelectorAll('.turn').length > n, before, { timeout: 120_000 })
  await page.waitForFunction(() => { const t = [...document.querySelectorAll('.turn')].at(-1); return t && !['working', 'sending'].includes(t.getAttribute('data-status')) }, null, { timeout: 900_000 })
  const sessions = (await get('/api/session?limit=20&order=desc')).data.filter((s) => !s.parentID)
  const inLast = (await get(`/api/session/${made[1]}/message?limit=200`)).data.filter((m) => m.type === 'user').length
  console.log(`after a request on the page: ${(await words(page)).join(', ')}; sessions in the project: ${sessions.length} (2 before); requests in the one used last: ${inLast} (must be 2)`)
  await page.screenshot({ path: path.join(SHOTS, '2-after-request.png') })
  if (sessions.length !== 2 || inLast !== 2) throw new Error('the request did not continue the conversation used last')
  // A second browser, nothing saved but the sign-in.
  const b = await (await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2, storageState: { cookies: await ctx.cookies(), origins: [] } })).newPage()
  await open(b)
  await b.waitForFunction(() => document.querySelectorAll('.turn').length >= 3, null, { timeout: 60_000 })
  const two = await words(b)
  console.log(`a second browser: ${two.join(', ')}`)
  await b.screenshot({ path: path.join(SHOTS, '3-second-browser.png') })
  if (two.join() !== 'ALPHA,BRAVO,CHARLIE') throw new Error('the second browser does not show the same one conversation')
  console.log(`PASS  shots in ${SHOTS}`)
} catch (e) {
  failed = e
  console.log(`FAIL  ${e.message}`)
  for (const [i, p] of (browser.contexts().flatMap((c) => c.pages())).entries()) await p.screenshot({ path: path.join(SHOTS, `fail-${i}.png`) }).catch(() => {})
} finally {
  await browser.close()
  if (!args.includes('--keep')) cleanup()
}
process.exit(failed ? 1 : 0)
