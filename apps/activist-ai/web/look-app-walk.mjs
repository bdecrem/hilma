#!/usr/bin/env node
// The Mac and iPhone apps look at a project without turning its computer on (Bart, Dec 8), tried on
// the live Ola as a made-up admin with a made-up project: the apps' own store (OlaKit's
// LookLiveTests) sits on the project while it is off, sends a request, is turned off under it, and
// sends another. Then the project is deleted and the person suspended. Never a real account.
//
//   node web/look-app-walk.mjs        (OLA_WALK_SSH, default the Studio)
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const arg = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt)
const ORIGIN = 'https://app.ola.cx'
const SSH = process.env.OLA_WALK_SSH || 'ola@100.100.60.59'
// A fresh made-up person each run: a suspended one cannot be invited again.
const WHO = `kitsw${Date.now().toString(36).slice(-6).replace(/[0-9]/g, (d) => 'abcdefghij'[d])}`
const ASK = 'Please write a haiku about a made-up tenants meeting'
const NAME = 'Write a haiku about a made-up tenants'
const SHOTS = arg('--shots', path.join(homedir(), 'Desktop/Ola/look-app-walk', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')))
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
let code = 1
try {
  const page = await (await browser.newContext()).newPage()
  const pw = `made up ${randomBytes(9).toString('base64url')} walk`
  await page.goto(link)
  await page.getByLabel('Choose a password').fill(pw)
  await page.getByRole('button', { name: 'Make my account' }).click()
  await page.waitForSelector('.rail-add', { timeout: 60_000 })
  const post = (p, b) => page.evaluate(async ([p, b]) => { const c = (await (await fetch('/api/me')).json()).csrf; const r = await fetch(p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ola-csrf': c }, body: JSON.stringify(b) }); return r.json().catch(() => null) }, [p, b])
  const slug = (await post('/api/projects', { name: 'Look only' })).slug
  const token = (await (await fetch(`${ORIGIN}/api/device/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: WHO, password: pw, name: 'made-up Mac', kind: 'mac' }) })).json()).token
  const signal = path.join(tmpdir(), `ola-look-${WHO}`)
  rmSync(signal, { force: true })
  const kit = path.join(path.dirname(fileURLToPath(import.meta.url)), '../apple/OlaKit')
  const t = spawn('swift', ['test', '--filter', 'LookLiveTests'], { cwd: kit, env: { ...process.env, OLA_LIVE_BASE: ORIGIN, OLA_LIVE_TOKEN: token, OLA_LIVE_SLUG: slug, OLA_LIVE_SIGNAL: signal } })
  let out = ''
  for (const s of [t.stdout, t.stderr]) s.on('data', (d) => { out += d; for (const l of String(d).split('\n')) if (/LOOK-LIVE|error:|XCTAssert/.test(l)) console.log(l.trim().slice(0, 300)) })
  const done = new Promise((r) => t.on('close', r))
  let off = false
  const timer = setInterval(async () => {
    if (off || !existsSync(signal)) return
    off = true
    console.log('turning it off from the page:', JSON.stringify(await post('/api/projects/off', { slug })))
  }, 1000)
  code = await done
  clearInterval(timer)
  rmSync(signal, { force: true })
  console.log(code === 0 && /LOOK-LIVE 4/.test(out) ? 'PASS' : 'FAIL')
  if (!/LOOK-LIVE 4/.test(out)) code = 1
  await post('/api/projects/delete', { slug })
} finally {
  await browser.close()
  cleanup()
}
process.exit(code)
