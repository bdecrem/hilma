#!/usr/bin/env node
// One conversation seen from two clients (OLA-594), tried on the live Ola as a made-up person.
// Bart, Dec 2: "conversation state is pretty messy from client to client".
//
// Client A asks Ola for a small page and watches it happen. Client B is a second browser with the
// same sign-in and nothing else saved. What is compared, as the words on the screen:
//   1. what B shows when it opens the project: the conversation used last there (before OLA-594
//      an empty one, with the work under "earlier conversations");
//   2. the finished conversation as A saw it live, as B loads it, and as A shows it after a reload;
//   3. a second request sent from A while B has the conversation open: B during and after.
// Also OLA-593: of the person's two projects, the one just used is first on Your projects.
// Both projects are destroyed and the person suspended at the end. Never a real person's account.
//
//   node web/two-clients-walk.mjs [--shots <dir>] [--keep]        (OLA_WALK_SSH, default the Studio)
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const arg = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt)
const ORIGIN = 'https://app.ola.cx'
const SSH = process.env.OLA_WALK_SSH || 'ola@100.100.60.59'
const TAG = randomBytes(3).toString('hex')
const WHO = `two${TAG}`
const TEAM = `chk594-${TAG}-team`
const IDS = [`chk594-${TAG}-a`, `chk594-${TAG}-b`]
const SHOTS = arg('--shots', path.join(homedir(), 'Desktop/Ola/two-clients-walk', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')))
mkdirSync(SHOTS, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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

function cleanup() {
  const listed = admin('list')
  for (const id of IDS) if (new RegExp(`^workspace ${id} `, 'm').test(listed)) remote('workspace/ws.mjs', ['destroy', id, '--confirm', id], { ok: true }), console.log(`cleanup: ${id} destroyed`)
  if (new RegExp(`^person ${WHO} .* active`, 'm').test(listed)) admin('suspend', WHO), console.log(`cleanup: ${WHO} suspended`)
}

admin('add-person', WHO, '--name', 'Kit Two (made up)')
for (const [i, id] of IDS.entries()) admin('create-workspace', id, '--name', `Made-up project ${'AB'[i]}`, '--team', TEAM, '--team-name', 'Two clients check', '--owner', WHO)
const link = admin('invite', WHO, '--hours', '2').split(/\s+/).find((w) => w.startsWith('https://'))
if (!link) throw new Error('no setup link from the admin command')

// The conversation as words: one entry per turn, its status and what it shows, times taken out.
const words = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.turn')].map((t) => ({
      status: t.getAttribute('data-status'),
      text: (t instanceof HTMLElement ? t.innerText : '')
        .replace(/\b\d{1,2}:\d{2}(:\d{2})?\s?(am|pm)?\b/gi, '<time>')
        .replace(/\b\d+(\.\d+)?\s?(s|sec|seconds?|min|minutes?)\b/gi, '<n time>')
        .replace(/\s+/g, ' ')
        .trim(),
    })),
  )
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const report = []
const say = (line) => (report.push(line), console.log(line))
function compare(nameA, a, nameB, b) {
  if (same(a, b)) return say(`  same: ${nameA} and ${nameB} (${a.length} turn${a.length === 1 ? '' : 's'})`), true
  say(`  DIFFERENT: ${nameA} and ${nameB}`)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (same(a[i], b[i])) continue
    say(`    turn ${i + 1}, ${nameA}: [${a[i]?.status ?? 'missing'}] ${a[i]?.text ?? ''}`)
    say(`    turn ${i + 1}, ${nameB}: [${b[i]?.status ?? 'missing'}] ${b[i]?.text ?? ''}`)
  }
  return false
}

async function openComposer(page) {
  await page.waitForSelector('.project-title', { timeout: 120_000 })
  if (!(await page.locator('#ask-input:visible').count())) await page.locator('.askbar-open, .askbar input, .askbar textarea').first().click({ timeout: 5000 }).catch(() => {})
  await page.locator('#ask-input:visible').waitFor({ timeout: 60_000 })
}
async function ask(page, request, limitS = 600) {
  const before = await page.locator('.turn').count()
  await page.locator('#ask-input').fill(request)
  await page.locator('.composer button[type="submit"]').click()
  const t0 = Date.now()
  while ((await page.locator('.turn').count()) <= before) {
    if (Date.now() - t0 > 30_000) throw new Error('the request did not appear in the conversation')
    await sleep(300)
  }
  return async function finished(onTick = async () => {}) {
    while (Date.now() - t0 < limitS * 1000) {
      const dlg = page.locator('dialog.approval[open]')
      if (await dlg.count()) {
        const names = await dlg.getByRole('button').allInnerTexts()
        const pick = names.find((b) => /once/i.test(b)) ?? names.find((b) => /^(yes|allow|ok)/i.test(b)) ?? names[0]
        await dlg.getByRole('button', { name: pick, exact: true }).first().click().catch(() => {})
        await sleep(1500)
        continue
      }
      const card = page.locator('.stretch-card').last()
      if ((await card.count()) && (await card.isVisible().catch(() => false))) {
        await card.getByRole('button', { name: /^(OK|Not now)$/ }).first().click().catch(() => {})
        await sleep(3000)
        continue
      }
      const st = await page.locator('.turn').last().getAttribute('data-status')
      if (st && st !== 'working' && st !== 'sending') return `${st} in ${Math.round((Date.now() - t0) / 1000)} s`
      await onTick()
      await sleep(700)
    }
    throw new Error(`Ola did not finish in ${limitS} s`)
  }
}

const { chromium } = await import('playwright')
const browser = await chromium.launch()
let failed = null
const differences = []
try {
  const ctxA = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 })
  const a = await ctxA.newPage()
  await a.goto(link)
  await a.getByLabel('Choose a password').fill(`made up ${randomBytes(9).toString('base64url')} walk`)
  await a.getByRole('button', { name: 'Make my account' }).click()
  await a.waitForSelector('.gate-projects', { timeout: 60_000 })
  const names = async (page) => (await page.locator('.gate-project-name').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim())
  say(`Your projects before any request: ${(await names(a)).join(' | ')}`)

  await a.goto(`${ORIGIN}/?w=${IDS[0]}`)
  await openComposer(a)
  const done1 = await ask(a, 'Make a page called tea.html with the heading "Two clients" and three short bullet points about tea. Then tell me in one sentence what you made.')
  say(`A, request 1: ${await done1()}`)
  await sleep(2500)
  const aLive = await words(a)
  await a.screenshot({ path: path.join(SHOTS, '1-a-live.png'), fullPage: true })

  // Client B: the same sign-in, nothing else saved.
  const ctxB = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 })
  await ctxB.addCookies(await ctxA.cookies())
  const b = await ctxB.newPage()
  await b.goto(`${ORIGIN}/?w=${IDS[0]}`)
  await openComposer(b)
  await b.waitForSelector('.turn', { timeout: 15_000 }).catch(() => {})
  await sleep(2500)
  const bFirst = await words(b)
  await b.screenshot({ path: path.join(SHOTS, '2-b-opens-the-project.png'), fullPage: true })
  say(`1. B opens the project: ${bFirst.length ? `the conversation, ${bFirst.length} turn(s)` : 'an EMPTY conversation'}; earlier conversations offered: ${await b.locator('.earlier li').count()}`)
  if (!bFirst.length) {
    differences.push('B opens an empty conversation while A is in one')
    await b.locator('.earlier summary').click()
    await b.locator('.earlier li button').first().click()
    await b.waitForSelector('.turn', { timeout: 30_000 })
    await sleep(3000)
  }
  const bLoaded = await words(b)
  await b.screenshot({ path: path.join(SHOTS, '3-b-loaded.png'), fullPage: true })
  say('2. The finished conversation:')
  if (!compare('A (watched it live)', aLive, 'B (loaded it)', bLoaded)) differences.push('watched live and loaded differ')
  await a.reload()
  await openComposer(a)
  await a.waitForSelector('.turn', { timeout: 30_000 }).catch(() => {})
  await sleep(3000)
  const aReloaded = await words(a)
  await a.screenshot({ path: path.join(SHOTS, '4-a-reloaded.png'), fullPage: true })
  if (!compare('A (watched it live)', aLive, 'A (after a reload)', aReloaded)) differences.push('live and reloaded differ')

  // A second request from A while B has the conversation open.
  say('3. A second request from A, B watching:')
  const done2 = await ask(a, 'Add a fourth bullet point about green tea to tea.html, and tell me in one sentence what changed.')
  let bSawWorking = false
  let bTurnsDuring = 0
  say(`A, request 2: ${await done2(async () => {
    bTurnsDuring = Math.max(bTurnsDuring, await b.locator('.turn').count())
    if ((await b.locator('.turn').last().getAttribute('data-status').catch(() => null)) === 'working' && bTurnsDuring > bLoaded.length) bSawWorking = true
  })}`)
  say(`  B during the work: ${bTurnsDuring} turn(s) on screen (A has ${await a.locator('.turn').count()}), saw it working: ${bSawWorking ? 'yes' : 'NO'}`)
  if (!bSawWorking) differences.push('B did not show the second request while Ola worked on it')
  await sleep(4000)
  const a2 = await words(a)
  const b2 = await words(b)
  await a.screenshot({ path: path.join(SHOTS, '5-a-after-second.png'), fullPage: true })
  await b.screenshot({ path: path.join(SHOTS, '6-b-after-second.png'), fullPage: true })
  if (!compare('A (sent it)', a2, 'B (was watching)', b2)) differences.push('the sender and the watcher differ after the second request')
  await b.reload()
  await openComposer(b)
  await sleep(5000)
  const b3 = await words(b)
  await b.screenshot({ path: path.join(SHOTS, '7-b-reloaded.png'), fullPage: true })
  if (!compare('A (sent it)', a2, 'B (after a reload)', b3)) differences.push('the sender and a reloaded watcher differ')

  await a.goto(`${ORIGIN}/#/projects`)
  await a.waitForSelector('.gate-projects', { timeout: 30_000 })
  const order = await names(a)
  say(`Your projects after the requests in project A: ${order.join(' | ')}`)
  if (!/project A/.test(order[0] ?? '')) differences.push('the project just used is not first on Your projects')

  writeFileSync(path.join(SHOTS, 'report.txt'), report.join('\n') + '\n')
  if (differences.length) throw new Error(`${differences.length} difference(s): ${differences.join('; ')}`)
  console.log(`PASS  shots in ${SHOTS}`)
} catch (e) {
  failed = e
  writeFileSync(path.join(SHOTS, 'report.txt'), report.join('\n') + `\nFAIL ${e.message}\n`)
  console.log(`FAIL  ${e.message}\n  shots in ${SHOTS}`)
} finally {
  await browser.close()
  if (!args.includes('--keep')) cleanup()
}
process.exit(failed ? 1 : 0)
