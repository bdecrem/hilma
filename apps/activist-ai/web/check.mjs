#!/usr/bin/env node
// The web app's checks, against the real stack: dev.mjs (the front desk stand-in), the gateway,
// `opencode serve` and the built page in Chromium.
//
//   node check.mjs              builds the page, runs every check with the scripted model, then
//                               ONE real request through Together (needs TOGETHER_API_KEY or the
//                               repo's .env.local; about a cent)
//   node check.mjs --no-live    the scripted model only (no model calls)
//   node check.mjs --no-live --quick [--only basics,claude,hosted,jobs,compare,cards,commands]
//                               the quick form (OLA-595): Chromium only, and only the named groups
//                               (all of them without --only). This is what a change is tried with
//                               before it is pushed; the whole run, WebKit too, happens every night
//                               on Ola's server (ops/pagecheck.mjs) and after a big change.
//
// What it proves: the home renders its things; a request runs end to end in the drawer with its
// steps in plain words and an answer; an approval can be answered (yes and no); a failure and a
// lost connection are said out loud and the page recovers; upload, list, download and delete
// work; nothing is requested from another origin; no sideways scroll at 390 px; no text under
// 15 px; text contrast is AA; motion stops under reduced motion; keyboard focus is visible;
// the door to opencode refuses routes the page does not use. Exit code 0 only if all pass.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'

import { publishCard } from './server/cards.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const LIVE = !process.argv.includes('--no-live')
const QUICK = process.argv.includes('--quick')
const ONLY = process.argv.includes('--only') ? String(process.argv[process.argv.indexOf('--only') + 1] ?? '').split(',').filter(Boolean) : null
const GROUPS = ['basics', 'claude', 'hosted', 'jobs', 'compare', 'cards', 'commands']
for (const g of ONLY ?? []) if (!GROUPS.includes(g)) (console.error(`--only: no group "${g}" (the groups: ${GROUPS.join(', ')})`), process.exit(2))
const want = (g) => !ONLY || ONLY.includes(g)
const results = []
const foreign = new Set()

function ok(name, pass, detail = '') {
  results.push({ name, pass })
  console.log(`${pass ? '  ok  ' : '  FAIL'} ${name}${detail ? ` (${detail})` : ''}`)
}
async function check(name, fn) {
  const t0 = Date.now()
  const took = () => (Date.now() - t0 >= 5000 ? `${Math.round((Date.now() - t0) / 1000)} s` : '')
  try {
    const detail = await fn()
    ok(name, true, [typeof detail === 'string' ? detail : '', took()].filter(Boolean).join('; '))
  } catch (e) {
    ok(name, false, String(e?.message ?? e).split('\n')[0].slice(0, 300))
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg)
}

// ---------------------------------------------------------------- build and serve
console.log('building the page…')
const built = spawnSync(path.join(HERE, 'node_modules/.bin/vite'), ['build', '--logLevel', 'error'], { cwd: HERE, encoding: 'utf8' })
if (built.status !== 0) {
  console.error(built.stderr || built.stdout)
  process.exit(1)
}

async function startDev(extra, env = {}) {
  const p = spawn(process.execPath, [path.join(HERE, 'dev.mjs'), '--dist', '--port', '0', ...extra], {
    cwd: HERE,
    env: { ...process.env, ...env, OLA_DEV_CONTROLS: '1', OLA_DEV_PIECE_MS: '250', OLA_DEV_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'ola-check-')) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let out = ''
  p.stderr.on('data', (d) => (out += d))
  const url = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`dev server did not start:\n${out}`)), 60_000)
    p.stdout.on('data', (d) => {
      out += d
      const m = /ready (http:\/\/\S+)/.exec(out)
      if (m) {
        clearTimeout(t)
        resolve(m[1])
      }
    })
    p.on('exit', (c) => reject(new Error(`dev server exited ${c}:\n${out}`)))
  })
  return { url, origin: new URL(url).origin, work: /workspace folder: (\S+)/.exec(out)?.[1] ?? null, stop: () => new Promise((r) => (p.once('exit', r), p.kill('SIGTERM'))) }
}

const browser = await chromium.launch()
async function newPage(origin, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...opts })
  const page = await ctx.newPage()
  page.on('request', (r) => {
    const u = r.url()
    if (u.startsWith('data:') || u.startsWith('blob:')) return
    if (new URL(u).origin !== origin) foreign.add(u)
  })
  return { ctx, page }
}

// Steps as the person reads them: the sentence in each step row.
// A finished run folds into one line (OLA-604): its steps are opened first, as the person would.
const stepWords = async (page) => {
  const fold = page.locator('.drawer .turn:last-child .run-toggle[aria-expanded="false"]')
  if (await fold.count()) await fold.first().click()
  return page.locator('.drawer .turn:last-child .step .step-words').evaluateAll((els) => els.map((e) => e.firstChild ? e.innerText.split(' · ')[0].replace(/\s+waiting for your (yes|answer)$/, '').replace(/\s+\(did not work\)$/, '').trim() : ''))
}

async function send(page, text) {
  const drawerOpen = await page.locator('.drawer.open').count()
  if (drawerOpen) {
    await page.fill('#ask-input', text)
    await page.press('#ask-input', 'Enter')
  } else {
    await page.fill('#askbar-input', text)
    await page.press('#askbar-input', 'Enter')
  }
}
const lastTurn = (page) => page.locator('.drawer .turn').last()
// On a laptop the conversation is the page (OLA-312, Nov 30); a narrower window may still have the bar.
async function askOla(page) {
  if (!(await page.locator('.drawer.open').count())) await askOla(page)
}
// What Ola made: on a laptop in the "Made by Ola" panel beside the conversation, opened from the row.
async function showMade(page) {
  if (await page.locator('.side-panel .made, .side-panel .empty-project').count()) return
  const link = page.locator('.side-tabs a[href="#/made"]')
  if (await link.count()) await link.click()
}
// Opens the project on its conversation at any width: a laptop shows the things and an Ask Ola bar,
// a phone opens on the conversation itself (OLA-128), where the things sit behind a tab.
async function openConversation(page, url) {
  await page.goto(`${url}#/`)
  await page.locator('.drawer.open #ask-input, .thing').locator('visible=true').first().waitFor({ timeout: 30_000 })
  if (!(await page.locator('.drawer.open').count())) await page.getByRole('button', { name: 'Ask Ola' }).click({ timeout: 3000 }).catch(() => {})
  await page.waitForSelector('.drawer.open #ask-input')
}
// A project is one conversation (OLA-598): every page opens on it, with all that was said before. A
// check that wants a clean start (no question left waiting from the check before it, its own turns
// to count) makes a new root session through the door, as another client may, opens the page on it
// (the root used last is the conversation), waits until what is read on opening is in, and marks the
// turns already there as old: `.drawer .turn:not([data-old])` are the check's own.
async function settle(pg) {
  let last = ''
  for (let i = 0; i < 80; i++) {
    const now = await pg.evaluate(() => `${document.querySelector('.drawer-body')?.getAttribute('aria-busy') === 'true'}:${document.querySelectorAll('.drawer .turn:not([data-old])').length}`)
    if (now === last && now.startsWith('false')) return
    last = now
    await pg.waitForTimeout(150)
  }
}
async function fresh(pg) {
  const open = await pg.locator('.drawer.open').count()
  await pg.evaluate(async () => {
    // With the page's own "Lots of permissions", as the page makes one.
    const autonomy = document.querySelector('#lots-switch')?.checked === false ? 'ask' : 'go'
    const r = await fetch('/oc/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'check', metadata: { autonomy } }) })
    if (!r.ok) throw new Error(`a new session: ${r.status}`)
  })
  await pg.reload()
  await pg.locator('.drawer.open #ask-input, .thing, #askbar-input').locator('visible=true').first().waitFor({ timeout: 30_000 })
  if (open && !(await pg.locator('.drawer.open').count())) await pg.getByRole('button', { name: 'Ask Ola' }).first().click({ timeout: 3000 }).catch(() => {})
  await settle(pg)
  await pg.evaluate(() => document.querySelectorAll('.drawer .turn').forEach((el) => (el.dataset.old = '1')))
}
// The check's own last turn: one from before fresh() (marked old) has ended already (OLA-598).
// A finished run folds into one line (OLA-604); the check opens it, as a person would, to read its steps.
const waitDone = async (page, ms = 60_000) => {
  await page.waitForFunction(() => {
    const t = [...document.querySelectorAll('.drawer .turn:not([data-old])')].pop()
    return t && ['done', 'failed', 'stopped'].includes(t.dataset.status)
  }, null, { timeout: ms })
  const fold = page.locator('.drawer .turn:not([data-old])').last().locator('.run-toggle[aria-expanded="false"]')
  if (await fold.count()) await fold.first().click()
}

// ---------------------------------------------------------------- the scripted model
if (want('basics')) {
console.log('\nwith the scripted model (no model calls):')
const dev = await startDev(['--fake-model'])
const { ctx, page } = await newPage(dev.origin)

await check('the home renders the project, its conversation, and its Artifacts beside it', async () => {
  await page.goto(dev.url)
  await page.waitForSelector('.drawer.open #ask-input')
  await showMade(page)
  await page.waitForSelector('.thing')
  const h1 = await page.locator('h1').innerText()
  assert(h1 === 'Spring eviction report', `h1 is "${h1}"`)
  const kinds = await page.locator('.thing-slot').evaluateAll((els) => els.map((e) => e.dataset.kind))
  for (const k of ['dashboard', 'document', 'chart', 'table', 'site']) assert(kinds.includes(k), `no ${k}`)
  assert(await page.getByRole('link', { name: 'Data' }).first().isVisible(), 'no Data tab beside the conversation')
  assert(await page.getByRole('button', { name: 'Add files' }).first().isVisible(), 'no Add files')
  // The composer's "+" opens a menu: Add files, the skills, the commands.
  const plus = page.locator('.drawer .composer').getByRole('button', { name: 'Add', exact: true })
  await plus.click()
  const rows = await page.locator('.drawer .composer [role="menu"] [role="menuitem"]').allInnerTexts()
  assert(rows[0] === 'Add files' && rows.some((r) => r.includes('Design a page') && r.includes('/design')) && rows.some((r) => r.includes('/help')), `the + menu has ${rows.join(' | ')}`)
  await page.keyboard.press('Escape')
  assert(await page.locator('#ask-input').isVisible(), 'no place to ask on the page')
  return `${kinds.length} things`
})

await check('both typefaces load from our own origin', async () => {
  await page.evaluate(() => document.fonts.ready)
  const fams = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')))
  assert(fams.includes('Inter') && fams.includes('Literata'), `loaded: ${fams.join(', ')}`)
})

await check('a request runs end to end in the drawer, in plain words', async () => {
  await send(page, 'How many rows does survey.csv have? Count them with a short program and write the number to rows.md.')
  await page.waitForSelector('.drawer.open')
  await waitDone(page)
  const status = await lastTurn(page).getAttribute('data-status')
  assert(status === 'done', `turn ended ${status}`)
  const words = await stepWords(page)
  const want = ['Looked through the project folder', 'Read survey.csv', 'Ran a short program', 'Wrote rows.md']
  assert(JSON.stringify(words) === JSON.stringify(want), `steps: ${JSON.stringify(words)}`)
  const answer = await lastTurn(page).locator('.answer').last().innerText()
  assert(/there are \d+/.test(answer), `answer: ${answer}`)
  return words.join(' / ')
})


await check('a second browser opens the project on the conversation used last, not an empty one', async () => {
  const asked = await lastTurn(page).locator('.said-you, .request').first().innerText().catch(() => '')
  const c2 = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const p2 = await c2.newPage()
  await p2.goto(dev.url)
  await p2.waitForSelector('.drawer .turn', { timeout: 20_000 })
  const [n1, n2] = [await page.locator('.drawer .turn').count(), await p2.locator('.drawer .turn').count()]
  const same = (await lastTurn(p2).innerText()).replace(/\s+/g, ' ').slice(0, 60)
  await c2.close()
  assert(n1 === n2 && n2 > 0, `${n1} turn(s) in the first browser, ${n2} in the second`)
  return `${n2} turn(s) in both: ${same || asked}`
})
await check('"Show details" reveals the raw command', async () => {
  const step = lastTurn(page).locator('.step').nth(2)
  await step.getByRole('button', { name: 'Show details' }).click()
  const pre = await step.locator('pre').first().innerText()
  assert(pre.startsWith('python3 -c'), `details: ${pre.slice(0, 60)}`)
})

await check('what Ola made appears among the things', async () => {
  await showMade(page)
  await page.waitForSelector('.thing-slot h2:text("Rows in survey.csv")', { timeout: 10_000 })
})

await check('an approval can be answered, yes and then no', async () => {
  await askOla(page)
  await fresh(page)
  await page.locator('#lots-switch').setChecked(false)
  await send(page, 'Count the rows in survey.csv with a short program and write the number to rows.md.')
  const dialog = page.locator('dialog.approval[open]')
  await dialog.waitFor({ timeout: 30_000 })
  const t1 = await dialog.locator('h2').innerText()
  assert(t1 === 'Ola wants to run code on its computer', `first question: ${t1}`)
  assert((await dialog.locator('pre').innerText()).includes('python3'), 'the exact command is not shown')
  const focused = await page.evaluate(() => document.activeElement?.textContent)
  assert(focused?.includes('Yes, this once'), `focus went to ${focused}`)
  await dialog.getByRole('button', { name: 'Yes, this once' }).click()
  await page.waitForFunction(() => document.querySelector('dialog.approval[open] h2')?.textContent === 'Ola wants to write a file', null, { timeout: 30_000 })
  await page.locator('dialog.approval[open]').getByRole('button', { name: 'No, don’t' }).click()
  await waitDone(page)
  const err = await lastTurn(page).locator('.step[data-status="failed"] .step-error').innerText()
  assert(/You said no/.test(err), `the refused step says: ${err}`)
  const ran = await lastTurn(page).locator('.step', { hasText: 'Ran a short program' }).getAttribute('data-status')
  assert(ran === 'done', `the approved step is ${ran}`)
  // The switch belongs to the project's one conversation (OLA-598), which the checks after this share.
  await page.locator('#lots-switch').setChecked(true)
})

await check('a failed request is said out loud', async () => {
  await fresh(page)
  await send(page, 'please fail')
  await waitDone(page)
  const text = await lastTurn(page).locator('.problem').innerText()
  assert(text.length > 20, `problem box: ${text}`)
  return text.split('\n')[0].slice(0, 70)
})

await check('a question from Ola shows as a card with its choices; a tap answers it and the run goes on; after a reload it is still there, and own words answer it', async () => {
  await fresh(page)
  await send(page, 'Make a page, but ask me which one first')
  const card = page.locator('.drawer .question-card')
  await card.waitFor({ timeout: 30_000 })
  const q = await card.locator('.question-text').innerText()
  assert(q === 'Which made-up town should the page be about?', `question: ${q}`)
  const opts = await card.locator('.question-option-label').allInnerTexts()
  assert(opts.join() === 'Springfield,Shelbyville', `choices: ${opts.join()}`)
  const status = await page.locator('.drawer .turn:last-child .step[data-status="waiting"] .step-words').innerText()
  assert(/^Asked you/.test(status), `the waiting step reads: ${status}`)
  await card.getByRole('button', { name: /Shelbyville/ }).click()
  await waitDone(page)
  assert(!(await card.count()), 'the card stayed after the answer')
  const said = await lastTurn(page).locator('.said-ola').innerText()
  assert(/Shelbyville/.test(said), `the reply did not get the answer: ${said.slice(-200)}`)
  // Asked again, then the page is reloaded on that conversation: the question is fetched and shown.
  await fresh(page)
  await send(page, 'Ask me which one, please')
  await card.waitFor({ timeout: 30_000 })
  const id = await page.evaluate(async () => (await (await fetch('/oc/api/session?limit=1&order=desc')).json()).data[0].id)
  await page.goto(`${dev.url}#/?ask=${id}`)
  await page.reload()
  await card.waitFor({ timeout: 30_000 })
  await card.locator('.question-own input').fill('Capital City')
  await card.getByRole('button', { name: 'Answer' }).click()
  await waitDone(page)
  const said2 = await lastTurn(page).locator('.said-ola').innerText()
  assert(/Capital City/.test(said2), `own words did not reach Ola: ${said2.slice(-200)}`)
})

// OLA-311, Bart on his iPhone, Nov 20: Ola asked him a question on a card while its run waited;
// the composer under it said "Or write your answer here…", he wrote "Yes", and beside it was Stop
// (the run counted as working), not send. Safari's engine, 390 px wide, touch, the height a phone
// has left with the keyboard up. Every way of answering, card and words, each sent on the first
// tap and carried on by Ola. Before the fix the composer cases fail: no "Send your answer" button.
if (!QUICK) {
  const wk = await webkit.launch()
  const phone = await wk.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const pp = await phone.newPage()
  pp.on('request', (r) => {
    const u = r.url()
    if (!u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== dev.origin) foreign.add(u)
  })
  const card = pp.locator('.drawer .question-card')
  const answerButton = pp.locator('.drawer .composer-row button.send-button')
  const ask = async (text) => {
    await pp.locator('#ask-input').tap()
    await pp.locator('#ask-input').fill(text)
    await pp.locator('#ask-input').press('Enter')
  }
  const freshPhone = () => fresh(pp)
  /** Writes the answer in the composer and taps the button beside it, once: it must be "Send your answer", active. */
  const answerInComposer = async (words) => {
    await pp.locator('#ask-input').tap()
    await pp.locator('#ask-input').fill(words)
    const label = await answerButton.getAttribute('aria-label', { timeout: 3000 }).catch(() => null)
    assert(label === 'Send your answer', `beside the composer: ${label ?? (await pp.locator('.drawer .composer-row button').first().innerText().catch(() => '?'))}, not "Send your answer"`)
    assert(await answerButton.isEnabled(), 'Send your answer is inactive with the answer written')
    await answerButton.tap()
  }
  const reply = async () => {
    await waitDone(pp)
    const t = lastTurn(pp)
    const status = await t.getAttribute('data-status')
    return { status, said: (await t.locator('.said-ola').innerText()).replace(/\s+/g, ' ') }
  }
  await check('WebKit 390 px: Ola asks on a card and the run waits; the answer written in the composer goes on the first tap, three times in a row (OLA-311)', async () => {
    await openConversation(pp, dev.url)
    for (const words of ['Yes', 'Springfield, please', 'The one by the river']) {
      await freshPhone()
      await ask('Make a page, but ask me which one first')
      await card.waitFor({ timeout: 30_000 })
      assert(await pp.locator('#ask-input').getAttribute('placeholder') === 'Or write your answer here…', 'the composer does not invite the answer')
      await answerInComposer(words)
      await card.waitFor({ state: 'detached', timeout: 10_000 })
      const r = await reply()
      assert(r.status === 'done', `the run ended ${r.status}: ${r.said.slice(-160)}`)
      assert(r.said.includes(words), `Ola did not get "${words}": ${r.said.slice(-160)}`)
      assert(await pp.locator('#ask-input').inputValue() === '', 'the answer stayed in the composer')
    }
    return '3 of 3'
  })
  // The checker's case on c571d55d: a card with two questions left only Stop beside the box.
  await check('WebKit 390 px: a card with two questions, and a pick-several card: the box answers the whole card on the first tap, and the card says so (OLA-311)', async () => {
    for (const [req, words, note] of [
      ['Make a page for the block party, but ask me two things first', 'Saturday at noon, show the time first', /answer to both questions/],
      ['Ask me two things, please', 'Sunday, and the food', /answer to both questions/],
      ['Make a list, but ask me to pick several', 'Games and music', /own answer in the box below/],
    ]) {
      await freshPhone()
      await ask(req)
      await card.waitFor({ timeout: 30_000 })
      assert(note.test(await card.innerText()), `the card does not say the box answers it (${req}): ${(await card.innerText()).slice(-80)}`)
      await answerInComposer(words)
      await card.waitFor({ state: 'detached', timeout: 10_000 })
      const r = await reply()
      assert(r.status === 'done', `the run ended ${r.status}: ${r.said.slice(-200)}`)
      assert(r.said.includes(words), `Ola did not get "${words}": ${r.said.slice(-200)}`)
    }
    return '3 of 3'
  })
  await check('WebKit 390 px: the card itself, its own words and Answer, then a choice tapped (OLA-311)', async () => {
    await freshPhone()
    await ask('Ask me which one, please')
    await card.waitFor({ timeout: 30_000 })
    const own = card.locator('.question-own input')
    await own.tap()
    await own.pressSequentially('Yes', { delay: 20 })
    const ans = card.getByRole('button', { name: 'Answer' })
    assert(await ans.isEnabled(), 'Answer is inactive with words typed')
    await ans.tap()
    let r = await reply()
    assert(r.status === 'done' && /Yes/.test(r.said), `own words: ${r.status} ${r.said.slice(-120)}`)
    await freshPhone()
    await ask('Ask me which one, please')
    await card.waitFor({ timeout: 30_000 })
    await card.getByRole('button', { name: /Shelbyville/ }).tap()
    r = await reply()
    assert(r.status === 'done' && /Shelbyville/.test(r.said), `choice: ${r.status} ${r.said.slice(-120)}`)
  })
  await check('WebKit 390 px: reloaded while the card waits, the question is back and the composer answers it (OLA-311)', async () => {
    await freshPhone()
    await ask('Ask me which one, please')
    await card.waitFor({ timeout: 30_000 })
    await pp.reload()
    await card.waitFor({ timeout: 30_000 })
    await answerInComposer('Capital City')
    const r = await reply()
    assert(r.status === 'done' && /Capital City/.test(r.said), `after the reload: ${r.status} ${r.said.slice(-120)}`)
  })
  await check('WebKit 390 px: Ola asks in words; the answer typed while it works goes the moment its turn ends, three times in a row (OLA-311)', async () => {
    for (const words of ['Springfield', 'Shelbyville', 'Capital City']) {
      await freshPhone()
      await ask('Make a page, but ask me in words first')
      await pp.locator('.drawer .turn:last-child[data-status="working"], .drawer .turn:last-child[data-status="sending"]').waitFor({ timeout: 10_000 })
      await pp.locator('#ask-input').tap()
      await pp.locator('#ask-input').fill(words)
      await waitDone(pp)
      // At once: no wait for anything but the button the person sees.
      assert(await answerButton.isEnabled({ timeout: 1000 }), 'send is inactive right after the turn ended, with the answer written')
      await answerButton.tap()
      await pp.waitForFunction((n) => document.querySelectorAll('.drawer .turn:not([data-old])').length === n, 2, { timeout: 10_000 })
      const r = await reply()
      assert(r.status === 'done' && r.said.includes(`You answered in words: ${words}`), `${r.status}: ${r.said.slice(-160)}`)
    }
    return '3 of 3'
  })
  await check('WebKit 390 px: reloaded while a question in words waits, the conversation is still open and the answer reaches it (OLA-311)', async () => {
    await freshPhone()
    await ask('Make a page, but ask me in words first')
    await waitDone(pp)
    await pp.reload()
    await pp.locator('.drawer.open .turn').first().waitFor({ timeout: 30_000 }).catch(() => {})
    await settle(pp)
    const req = await pp.locator('.drawer .turn:last-child .request').innerText().catch(() => '')
    assert(req === 'Make a page, but ask me in words first', `after the reload the conversation ends on "${req}", not the question`)
    await pp.evaluate(() => document.querySelectorAll('.drawer .turn').forEach((el) => (el.dataset.old = '1')))
    await ask('Springfield')
    await pp.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 1, null, { timeout: 10_000 })
    const r = await reply()
    assert(r.status === 'done' && r.said.includes('You answered in words: Springfield'), `${r.status}: ${r.said.slice(-160)}`)
  })
  await wk.close()
}

await check('a lost network is said out loud, and the page recovers', async () => {
  await ctx.setOffline(true)
  await page.waitForSelector('.banner-lost', { timeout: 10_000 })
  const bar = await page.locator('.drawer .banner-lost').innerText()
  assert(/Lost the connection/.test(bar), bar)
  await ctx.setOffline(false)
  await page.waitForSelector('.banner-lost', { state: 'detached', timeout: 20_000 })
})

await check('a stream cut that is back at once (a deploy restarting the front desk, OLA-94) shows no banner, and the page opens it again', async () => {
  const cut = await page.evaluate(() => fetch('/__dev/cut-streams', { method: 'POST' }).then((r) => r.json()))
  assert(cut.cut >= 1, `no open stream to cut: ${JSON.stringify(cut)}`)
  const t0 = Date.now()
  let banner = false
  let opened = cut.opened
  while (Date.now() - t0 < 6_000) {
    banner ||= (await page.locator('.banner-lost').count()) > 0
    opened = (await page.evaluate(() => fetch('/__dev/cut-streams?peek=1', { method: 'POST' }).then((r) => r.json()))).opened
    await page.waitForTimeout(200)
  }
  assert(!banner, 'the lost banner showed for a cut that was back at once')
  assert(opened > cut.opened, `the stream was not opened again (${cut.opened} -> ${opened})`)
})

await check('a stopped workspace is said out loud, and the page recovers', async () => {
  await page.evaluate(() => fetch('/__dev/opencode?to=stop', { method: 'POST' }))
  await page.waitForSelector('.banner-lost', { timeout: 15_000 })
  await page.evaluate(() => fetch('/__dev/opencode?to=start', { method: 'POST' }))
  await page.waitForSelector('.banner-lost', { state: 'detached', timeout: 30_000 })
})

await check('a place opens in the panel beside the conversation; Escape closes it and focus returns to its link', async () => {
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page.waitForSelector('.side-panel #settings-title')
  assert(await page.locator('#ask-input').isVisible(), 'the panel covers the conversation')
  await page.keyboard.press('Escape')
  // The panel stays (OLA-604): Escape takes it back to Artifacts.
  await page.waitForSelector('.side-panel #settings-title', { state: 'detached' })
  await page.waitForSelector('.side-tabs a[href="#/made"][aria-current="page"]')
  const href = await page.evaluate(() => document.activeElement?.getAttribute('href'))
  assert(href === '#/settings', `focus on ${href}`)
  assert(await page.locator('.drawer.open #ask-input').isVisible(), 'the conversation went away')
})

const madeFile = path.join(os.tmpdir(), `ola-check-notes-${process.pid}.txt`)
fs.writeFileSync(madeFile, 'Made-up notes for the upload check.\nNo real person is named here.\n')
await check('files: list, upload, download, delete', async () => {
  await page.getByRole('link', { name: 'Data', exact: true }).first().click()
  await page.waitForSelector('table.files')
  const listed = await page.locator('table.files .file-name').allInnerTexts()
  assert(listed.some((t) => t.includes('survey.csv')), `listed: ${listed}`)
  assert(await page.getByText('It does not go to any AI company').isVisible(), 'no line on where uploads go')
  await page.setInputFiles('#file-picker', madeFile)
  const name = path.basename(madeFile)
  await page.waitForSelector(`table.files .file-name:has-text("${name}")`)
  const row = page.locator('table.files tr', { hasText: name })
  const size = await row.locator('.file-meta').innerText()
  assert(/bytes/.test(size), `size shown: ${size}`)
  const [download] = await Promise.all([page.waitForEvent('download'), row.getByRole('link', { name: /^Download/ }).click()])
  const got = fs.readFileSync(await download.path(), 'utf8')
  assert(got === fs.readFileSync(madeFile, 'utf8'), 'the download differs from the upload')
  await row.getByRole('button', { name: /^Delete/ }).click()
  const confirm = page.locator('dialog.confirm[open]')
  await confirm.waitFor()
  assert(/cannot be undone/.test(await confirm.innerText()), 'the confirmation does not say it is permanent')
  await confirm.getByRole('button', { name: /^Delete / }).click()
  await page.waitForSelector(`table.files .file-name:has-text("${name}")`, { state: 'detached' })
  const api = await page.evaluate(() => fetch('/api/files').then((r) => r.json()))
  assert(!api.files.some((f) => f.path === name), 'still in the workspace after delete')
  return 'upload, same bytes back, deleted'
})
fs.rmSync(madeFile, { force: true })

await check('a bad file name is refused with a reason', async () => {
  const r = await page.evaluate(() => fetch('/api/files?name=..%2Fescape.txt', { method: 'POST', body: 'x' }).then(async (r) => [r.status, (await r.json()).message]))
  assert(r[0] === 400 && /characters/.test(r[1]), JSON.stringify(r))
})

await check('the door to opencode refuses what the page does not use', async () => {
  const codes = await page.evaluate(async () => {
    const out = {}
    for (const [m, p] of [['GET', '/oc/api/config'], ['POST', '/oc/api/session/x/shell'], ['GET', '/oc/api/credential'], ['POST', '/oc/api/pty']]) out[`${m} ${p}`] = (await fetch(p, { method: m })).status
    return out
  })
  assert(Object.values(codes).every((c) => c === 403), JSON.stringify(codes))
  const csp = await page.evaluate(() => fetch('/').then((r) => r.headers.get('content-security-policy')))
  assert(/default-src 'self'/.test(csp ?? '') && /connect-src 'self'/.test(csp ?? ''), `csp: ${csp}`)
})

await check('keyboard: a skip link first, and focus is visible', async () => {
  await page.goto(dev.url)
  await page.waitForSelector('.drawer.open #ask-input, .thing')
  await page.keyboard.press('Tab')
  const first = await page.evaluate(() => document.activeElement?.className)
  assert(first === 'skip-link', `first stop: ${first}`)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const ring = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement)
    return `${s.outlineStyle} ${s.outlineWidth}`
  })
  // OLA-312: a 2 px accent ring with a 2 px offset (it was the lamp's 3 px glow).
  assert(/^solid ([2-9]|\d\d)(\.\d+)?px/.test(ring), `focus ring: ${ring}`)
})

// The page's text: sizes and contrast, in every view.
async function textAudit(p) {
  return p.evaluate(() => {
    const parse = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const bgOf = (el) => {
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor)
        if (c.length === 3 || (c.length === 4 && c[3] > 0.5)) return c.slice(0, 3)
      }
      return [37, 64, 122]
    }
    const small = []
    const low = []
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('.sr-only, [aria-hidden="true"], [inert], svg, option')) continue
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      if (!own) continue
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height || el.closest('dialog:not([open])')) continue
      const s = getComputedStyle(el)
      if (s.visibility === 'hidden' || s.display === 'none') continue
      const size = parseFloat(s.fontSize)
      const text = el.textContent.trim().slice(0, 40)
      if (size < 15) small.push(`${text} ${size}px`)
      if (el.closest('button:disabled, input::placeholder')) continue
      const fg = parse(s.color).slice(0, 3)
      const [a, b] = [lum(fg), lum(bgOf(el))]
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700)
      if (ratio < (large ? 3 : 4.5)) low.push(`"${text}" ${ratio.toFixed(2)}`)
    }
    return { small, low }
  })
}

// A finished run with steps, opened (OLA-598): the older part of the one conversation is read by
// scrolling up until one is there.
async function openARun(page) {
  for (let i = 0; i < 30 && !(await page.locator('.drawer .step, .drawer .run-toggle').count()); i++) {
    await page.locator('.drawer-body').evaluate((el) => (el.scrollTop = 0))
    await page.waitForTimeout(500)
  }
  if (!(await page.locator('.drawer .step').count())) await page.locator('.drawer .run-toggle').first().click()
}
await check('no text under 15 px and AA contrast: home', async () => {
  const { small, low } = await textAudit(page)
  assert(!small.length, `small: ${small.slice(0, 4).join('; ')}`)
  assert(!low.length, `low contrast: ${low.slice(0, 4).join('; ')}`)
})
await check('no text under 15 px and AA contrast: the drawer with a finished run', async () => {
  await askOla(page)
  await settle(page)
  // The one conversation, its finished runs above (OLA-598): one of them opened to its steps.
  await openARun(page)
  await page.waitForSelector('.drawer .step')
  const { small, low } = await textAudit(page)
  assert(!small.length, `small: ${small.slice(0, 4).join('; ')}`)
  assert(!low.length, `low contrast: ${low.slice(0, 4).join('; ')}`)
})
// Dark (OLA-570): the person's choice in Your account, applied before the first paint (theme.js).
await check('Dark: no text under 15 px and AA contrast in the conversation with a finished run', async () => {
  await page.evaluate(() => localStorage.setItem('ola.appearance', 'dark'))
  try {
    await page.reload()
    await page.waitForSelector('.drawer.open #ask-input, .thing')
    assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'the page is not dark')
    await askOla(page)
    await settle(page)
    await openARun(page)
    await page.waitForSelector('.drawer .step')
    const { small, low } = await textAudit(page)
    assert(!small.length, `small: ${small.slice(0, 4).join('; ')}`)
    assert(!low.length, `low contrast: ${low.slice(0, 4).join('; ')}`)
  } finally {
    await page.evaluate(() => localStorage.removeItem('ola.appearance'))
  }
})
await check('no text under 15 px and AA contrast: files', async () => {
  await page.goto(`${dev.url}#/files`)
  await page.waitForSelector('table.files')
  const { small, low } = await textAudit(page)
  assert(!small.length, `small: ${small.slice(0, 4).join('; ')}`)
  assert(!low.length, `low contrast: ${low.slice(0, 4).join('; ')}`)
})

await check('no sideways scroll at 390 px (home, drawer, files)', async () => {
  const { ctx: c2, page: p2 } = await newPage(dev.origin, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const over = []
  const measure = async (label) => {
    const [sw, cw] = await p2.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    if (sw > cw) over.push(`${label} ${sw}>${cw}`)
  }
  await p2.goto(dev.url)
  await p2.waitForSelector('.drawer.open')
  await measure('drawer')
  await p2.locator('.phone-tab', { hasText: 'Artifacts' }).click()
  await p2.waitForSelector('.thing')
  await measure('home')
  await p2.goto(`${dev.url}#/files`)
  await p2.waitForSelector('table.files')
  await measure('files')
  await c2.close()
  assert(!over.length, over.join(', '))
})

await check('reduced motion stops the lamp and the slides', async () => {
  const { ctx: c3, page: p3 } = await newPage(dev.origin, { reducedMotion: 'reduce' })
  await p3.goto(dev.url)
  await p3.waitForSelector('.drawer.open #ask-input, .thing')
  const s = await p3.evaluate(() => {
    const d = getComputedStyle(document.querySelector('.drawer'))
    const probe = document.createElement('span')
    probe.className = 'lamp-dot'
    document.body.append(probe)
    const a = getComputedStyle(probe).animationName
    probe.remove()
    return { transition: d.transitionDuration, animation: a }
  })
  await c3.close()
  assert(s.animation === 'none' && /^0s/.test(s.transition), JSON.stringify(s))
})

// ---------------------------------------------------------------- Publish (OLA-209)
// A page Ola made, published through the same module as the front desk (../frontdesk/sites.mjs) to
// the stand-in for Vercel (server/fake-vercel.mjs), whose origin plays sites.ola.cx.
{
  const put = (rel, body) => (fs.mkdirSync(path.dirname(path.join(dev.work, rel)), { recursive: true }), fs.writeFileSync(path.join(dev.work, rel), body))
  const flyer = (title) =>
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><link rel="stylesheet" href="style.css"></head>` +
    `<body><h1>${title}</h1><p>Thursday at 7, the community room.</p><img src="pics/dot.svg" alt="A dot" width="40" height="40">` +
    `<script>document.body.dataset.ran = '1'; try { localStorage.setItem('x', '1'); document.body.dataset.storage = 'open' } catch { document.body.dataset.storage = 'blocked' } try { document.cookie = 'tossed=1; domain=ola.cx'; document.body.dataset.cookie = document.cookie ? 'set' : 'none' } catch { document.body.dataset.cookie = 'blocked' }</script></body></html>`
  put('flyer/index.html', flyer('Tenants meeting flyer'))
  put('flyer/style.css', 'body { background: rgb(246, 241, 231); font: 18px/1.5 Georgia, serif; margin: 16px }')
  put('flyer/pics/dot.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="18" fill="#b93d17"/></svg>')
  put('flyer/notes-unused.txt', 'not used by the page')
  const sheet = page.locator('dialog.publish-sheet')
  const card = () => page.locator('.thing', { hasText: 'Tenants meeting flyer' }).first()
  let publicUrl = null
  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const vp = await visitor.newPage()
  const look = async () => {
    const r = await vp.goto(publicUrl)
    await vp.waitForLoadState('load')
    return { status: r.status(), ...(await vp.evaluate(() => ({ title: document.title, ran: document.body?.dataset.ran, storage: document.body?.dataset.storage, cookie: document.body?.dataset.cookie, bg: document.body ? getComputedStyle(document.body).backgroundColor : '', img: document.images[0]?.naturalWidth ?? 0, wide: document.documentElement.scrollWidth > innerWidth }))) }
  }

  await check('Publish: the owner sees exactly the files that go public and the address; a yes publishes', async () => {
    await page.goto(`${dev.url}#/made`)
    await card().waitFor({ timeout: 20_000 })
    await card().getByRole('button', { name: /^Publish/ }).click()
    await sheet.locator('.publish-files li').first().waitFor({ timeout: 20_000 })
    const names = await sheet.locator('.publish-name').allInnerTexts()
    assert(JSON.stringify(names) === JSON.stringify(['index.html', 'pics/dot.svg', 'style.css']), `files ${JSON.stringify(names)}`)
    const address = await sheet.locator('.publish-address').innerText()
    assert(/\/dev-project\/$/.test(address.trim()), address)
    assert(/Ola’s team takes down/.test(await sheet.locator('.publish-aup').innerText()), 'the acceptable-use line')
    await sheet.getByRole('button', { name: 'Publish these three files', exact: true }).click()
    await sheet.locator('.publish-done').waitFor({ timeout: 20_000 })
    publicUrl = await sheet.locator('.publish-done a').getAttribute('href')
    assert(publicUrl?.endsWith('/dev-project/'), publicUrl)
    return publicUrl
  })
  await check('Publish: signed out, at 390 px, the page loads with its own style and picture, its script runs with no storage and no cookies', async () => {
    const s = await look()
    assert(s.status === 200 && s.title === 'Tenants meeting flyer', JSON.stringify(s))
    assert(s.bg === 'rgb(246, 241, 231)' && s.img === 40 && s.ran === '1', `style, picture, script ${JSON.stringify(s)}`)
    assert(s.storage === 'blocked' && s.cookie !== 'set', `sandboxed ${JSON.stringify(s)}`)
    assert(!s.wide, 'sideways scroll')
  })
  await check('Publish again updates the page; Unpublish takes it down', async () => {
    put('flyer/index.html', flyer('Tenants meeting flyer, new time'))
    await page.keyboard.press('Escape')
    await page.reload()
    await card().waitFor({ timeout: 20_000 })
    await card().getByRole('button', { name: /^Published/ }).click()
    await sheet.getByRole('button', { name: 'Publish these three files again', exact: true }).click({ timeout: 20_000 })
    await sheet.locator('.publish-done', { hasText: 'Published again' }).waitFor({ timeout: 20_000 })
    assert((await look()).title === 'Tenants meeting flyer, new time', 'not updated')
    await sheet.getByRole('button', { name: 'Unpublish' }).click()
    await sheet.getByRole('button', { name: 'Yes, take it down now' }).click()
    await sheet.locator('.publish-done', { hasText: 'Taken down' }).waitFor({ timeout: 20_000 })
    assert((await look()).status === 404, 'still up')
    await page.keyboard.press('Escape')
  })
  await check('Publish: a page that holds a key is refused in plain words, and nothing leaves', async () => {
    put('leaky/index.html', '<!doctype html><title>Leaky page</title><script src="app.js"></script>')
    put('leaky/app.js', 'const key = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789"')
    await page.reload()
    const leaky = page.locator('.thing', { hasText: 'Leaky page' }).first()
    await leaky.waitFor({ timeout: 20_000 })
    await leaky.getByRole('button', { name: /^Publish/ }).click()
    const problem = sheet.locator('.problem, [role="alert"]').first()
    await problem.waitFor({ timeout: 20_000 })
    const text = await problem.innerText()
    assert(/Ola will not publish this: leaky\/app\.js/.test(text) && !/sk-ant/.test(text), text)
    assert((await sheet.getByRole('button', { name: /^Publish these/ }).count()) === 0, 'a Publish button')
    await page.keyboard.press('Escape')
  })
  await check('Publish: a member sees no Publish, and the routes refuse them', async () => {
    await page.request.post(`${dev.origin}/__dev/role?to=member`, { headers: { origin: dev.origin } })
    await page.reload()
    await card().waitFor({ timeout: 20_000 })
    const buttons = await card().getByRole('button', { name: /^Publish/ }).count()
    const r = await page.request.get(`${dev.origin}/api/site/preview?page=flyer%2Findex.html`)
    await page.request.post(`${dev.origin}/__dev/role?to=owner`, { headers: { origin: dev.origin } })
    assert(buttons === 0 && r.status() === 403, `buttons ${buttons}, preview ${r.status()}`)
  })
  await visitor.close()
  for (const d of ['flyer', 'leaky']) fs.rmSync(path.join(dev.work, d), { recursive: true, force: true })
  await page.goto(`${dev.url}#/`)
}

// ---------------------------------------------------------------- Data, Settings and the web approval
// The project database of the dev folder, made up: a 200,000-row table and a three-page PDF,
// through the real ola-db (../workspace/ola-db) as the agent would make them.
const OLA_DB = path.join(HERE, '../workspace/ola-db')
const seeded = (() => {
  if (!dev.work) return 'the dev server did not say its folder'
  const lines = ['id,country,year,title,score']
  for (let i = 0; i < 200_000; i++) lines.push(`${i},Country ${i % 46},${1950 + (i % 70)},"Made-up law ${i}, on rights",${((i * 7919) % 10000) / 100}`)
  fs.writeFileSync(path.join(dev.work, 'laws.csv'), lines.join('\n') + '\n')
  const pdf = spawnSync('python3', [path.join(HERE, '../workspace/testdata/mkpdf.py'), 'Page one is about drought in the Sahel.', 'Page two covers mangrove restoration in Tanzania.', 'Page three is about flood insurance.'])
  fs.writeFileSync(path.join(dev.work, 'report.pdf'), pdf.stdout)
  const env = { ...process.env, OLA_WORK: dev.work }
  for (const a of [['init'], ['load', 'laws.csv', '--table', 'laws', '--note', 'Made-up laws, one row each'], ['add', 'report.pdf', '--by', 'upload']]) {
    const r = spawnSync('python3', [OLA_DB, ...a], { env, encoding: 'utf8' })
    if (r.status !== 0) return `ola-db ${a[0]}: ${r.stderr}`
  }
  return null
})()
ok('the dev project database is made (200,000 rows and a three-page PDF)', !seeded, seeded ?? '')

for (const [engine, launcher] of [['Chromium', null], ...(QUICK ? [] : [['WebKit', webkit]])]) {
  const b = launcher ? await launcher.launch().catch((e) => (ok(`${engine} starts`, false, String(e.message).split('\n')[0]), null)) : browser
  if (!b) continue
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  const pg = await c.newPage()
  pg.on('request', (r) => {
    const u = r.url()
    if (!u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== dev.origin) foreign.add(u)
  })
  await check(`${engine}: Data lists the tables with their rows and where they came from`, async () => {
    await pg.goto(`${dev.url}#/data`)
    await pg.waitForSelector('table.data-tables')
    const row = await pg.locator('table.data-tables tbody tr', { hasText: 'laws' }).innerText()
    assert(/200,000/.test(row) && /laws\.csv/.test(row) && /Made-up laws/.test(row), `row: ${row}`)
    assert((await pg.locator('#data-title').innerText()) === 'Your project’s data', 'heading')
  })
  await check(`${engine}: a 200,000-row table opens, sorts, searches and pages fast`, async () => {
    const t0 = Date.now()
    await pg.getByRole('button', { name: 'Open laws' }).click()
    await pg.waitForSelector('.grid tbody tr')
    const first = Date.now() - t0
    assert((await pg.locator('.grid tbody tr').count()) === 50, 'one page of 50 rows')
    assert(/Rows 1 to 50 of 200,000/.test(await pg.locator('.table-count').innerText()), 'the count')
    const t1 = Date.now()
    await pg.locator('.grid th button', { hasText: 'score' }).click()
    await pg.locator('.grid th button', { hasText: 'score' }).click()
    const settled = (what, fn, arg) => pg.waitForFunction(fn, arg, { timeout: 15_000 }).catch(() => pg.locator('.table-browser').innerText().then((t) => { throw new Error(`${what}: ${t.slice(0, 300).replace(/\s+/g, ' ')}`) }))
    await settled('sorted', () => document.querySelector('.grid th[aria-sort="descending"]') && !document.querySelector('.table-count')?.textContent?.includes('loading'))
    const top = Number(await pg.locator('.grid tbody tr:first-child td:nth-child(5)').innerText())
    assert(top >= 99.9, `highest score first: ${top}`)
    await pg.fill('#table-q', 'Country 7')
    await pg.press('#table-q', 'Enter')
    await settled('searched', () => /with “Country 7”/.test(document.querySelector('.table-count')?.textContent ?? '') && !/loading/.test(document.querySelector('.table-count')?.textContent ?? ''))
    const n = await pg.locator('.table-count').innerText()
    await pg.getByRole('button', { name: 'Next 50' }).click()
    await settled('next page', () => /^Rows 51 to 100/.test(document.querySelector('.table-count')?.textContent ?? ''))
    const rest = Date.now() - t1
    assert(first < 3000 && rest < 8000, `slow: first page ${first} ms, sort + search + next ${rest} ms`)
    return `first page ${first} ms; sort, search, next ${rest} ms; ${n}`
  })
  await check(`${engine}: a document search cites the right page`, async () => {
    await pg.getByRole('button', { name: 'All tables and documents' }).click()
    await pg.fill('#docs-q', 'mangrove')
    await pg.press('#docs-q', 'Enter')
    await pg.waitForSelector('.hit')
    const hit = await pg.locator('.hit').first().innerText()
    assert(/page 2/.test(hit) && /report\.pdf/.test(hit), `hit: ${hit}`)
    assert((await pg.locator('.hit mark').first().innerText()).toLowerCase() === 'mangrove', 'the word is marked')
  })
  await check(`${engine}: Settings shows the web choice and turns Always on and off`, async () => {
    await pg.goto(`${dev.url}#/settings`)
    const sw = pg.getByRole('switch', { name: 'Search and download without asking' })
    await pg.getByText('Off. Ola asks before each web search or download.', { exact: false }).waitFor()
    assert((await sw.getAttribute('aria-checked')) === 'false', 'starts off')
    await sw.click()
    await pg.getByText('On. Ola may search the web and download documents', { exact: false }).waitFor()
    assert((await sw.getAttribute('aria-checked')) === 'true', 'the switch is on')
    await sw.click()
    await pg.getByText('Off. Ola asks before each web search or download.', { exact: false }).waitFor()
    assert(/Brave Search/.test(await pg.locator('.web-setting .facts').innerText()), 'names the provider')
  })
  await check(`${engine}: the first web search asks in plain words, with what leaves the machine; Not now refuses it`, async () => {
    await pg.goto(dev.url)
    await pg.waitForSelector('.drawer.open #ask-input, .thing')
    await send(pg, 'Please search the web for coastal adaptation plans')
    const dialog = pg.locator('dialog.approval[open]')
    await dialog.waitFor({ timeout: 30_000 })
    const title = await dialog.locator('h2').innerText()
    assert(/Ola wants to search the web for:/.test(title) && /coastal adaptation plans/.test(title), `title: ${title}`)
    assert(/The words of the search go to Brave Search\. Nothing from your files is sent\./.test(await dialog.locator('.web-leaves').innerText()), 'the line on what leaves')
    for (const b of ['Allow once', 'Always in this project', 'Not now']) assert(await dialog.getByRole('button', { name: b }).isVisible(), `no ${b}`)
    await dialog.getByRole('button', { name: 'Not now' }).click()
    await waitDone(pg)
    const words = await stepWords(pg)
    assert(words.some((w) => /Searched the web for/.test(w)), `steps: ${words.join(' / ')}`)
  })
  await check(`${engine}: no sideways scroll at 390 px (data, a wide table, settings)`, async () => {
    const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: engine === 'Chromium', hasTouch: true })
    const p2 = await c2.newPage()
    const over = []
    const measure = async (label) => {
      const [sw, cw] = await p2.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
      if (sw > cw) over.push(`${label} ${sw}>${cw}`)
    }
    await p2.goto(`${dev.url}#/data`)
    await p2.waitForSelector('table.data-tables')
    await measure('data')
    await p2.getByRole('button', { name: 'Open laws' }).click()
    await p2.waitForSelector('.grid tbody tr')
    await measure('table')
    await p2.goto(`${dev.url}#/settings`)
    await p2.getByRole('switch', { name: 'Search and download without asking' }).waitFor()
    await measure('settings')
    await c2.close()
    assert(!over.length, over.join(', '))
  })
  // The project page on a phone (OLA-128, the bottom bar since OLA-604): which project, the
  // conversation as the page, Artifacts apart from what Ola downloaded (under Data), the gear's
  // sheet, the "Lots of permissions" switch. Then the laptop.
  await check(`${engine}: the project page on a phone: its name and the way to the others, the conversation with its composer in view, the bottom bar, sources under Data, the gear's sheet, the switch`, async () => {
    const SH = process.env.OLA_WEB_SHOTS || null
    const snap = async (page, name) => SH && (await page.waitForTimeout(250), await page.screenshot({ path: path.join(SH, `${engine.toLowerCase()}-${name}.png`) }))
    await pg.evaluate(() => fetch('/__dev/source', { method: 'POST' }))
    const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: engine === 'Chromium', hasTouch: true, deviceScaleFactor: 2 })
    const p2 = await c2.newPage()
    await p2.goto(dev.url)
    await p2.waitForSelector('.drawer.open #ask-input')
    await fresh(p2) // the search refused with "Not now" before this has no end in opencode's history
    await p2.evaluate(() => document.fonts.ready)
    // Which project, and how to leave it.
    assert((await p2.locator('h1').innerText()) === 'Spring eviction report', 'the name')
    assert((await p2.getByRole('button', { name: 'Your projects' }).count()) === 1, 'no way to the other projects')
    assert(!(await p2.locator('.machine-lights, .light').count()), 'the unexplained dots are back')
    const tabs = (await p2.locator('.phone-tab').allInnerTexts()).map((t) => t.trim())
    assert(tabs.join('|') === 'Chat|Artifacts|Data|Activity', `bottom bar: ${tabs.join(' | ')}`)
    assert((await p2.locator('.phone-tab', { hasText: 'Chat' }).getAttribute('aria-current')) === 'page', 'the phone did not open on the conversation')
    // The composer is on screen, under the header and above the bottom bar, never over either.
    const box = async (sel) => p2.locator(sel).first().boundingBox()
    const [headBox, drawerBox, inputBox, barBox] = [await box('.project-head'), await box('.drawer'), await box('#ask-input'), await box('.phone-tabs')]
    assert(drawerBox.y >= headBox.y + headBox.height - 1, `the conversation starts at ${drawerBox.y}, over the header (to ${headBox.y + headBox.height})`)
    assert(inputBox.y + inputBox.height <= barBox.y + 1, `the composer ends at ${inputBox.y + inputBox.height}, under the bottom bar at ${barBox.y}`)
    await snap(p2, 'phone-1-conversation')
    // A request, typed and sent; the steps and the answer in the page.
    await p2.fill('#ask-input', 'Count the rows in survey.csv with a short program and write the number to rows.md.')
    await p2.press('#ask-input', 'Enter')
    await waitDone(p2)
    await snap(p2, 'phone-2-answered')
    // The switch: one control, and it visibly changes.
    const sw = p2.getByRole('switch', { name: 'Lots of permissions' })
    const was = await sw.isChecked()
    const hint0 = await p2.locator('.lots-perms .autonomy-hint').innerText()
    await p2.locator('label.lots-toggle').click()
    assert((await sw.isChecked()) === !was, 'the switch did not flip')
    assert((await p2.locator('.lots-perms .switch').innerText()) === (was ? 'Off' : 'On'), 'the On/Off did not change')
    assert((await p2.locator('.lots-perms .autonomy-hint').innerText()) !== hint0, 'the line under the switch did not change')
    await snap(p2, 'phone-3-switch')
    // The choice stays with the project (OLA-142): the page opened again starts from it.
    await p2.reload()
    await p2.waitForSelector('.drawer.open #ask-input')
    assert((await sw.isChecked()) === !was, 'the choice was forgotten when the page was opened again')
    await p2.locator('label.lots-toggle').click()
    assert((await sw.isChecked()) === was, 'the switch did not flip back')
    // Artifacts: what Ola made; the downloaded page is not among them.
    await p2.locator('.phone-tab', { hasText: 'Artifacts' }).click()
    await p2.waitForSelector('.thing-group')
    const made = await p2.locator('.made').innerText()
    assert(!/coastal/i.test(made), 'a downloaded page is shown as made')
    await snap(p2, 'phone-4-made')
    // The bottom bar never hides the last thing: at the end of the page it is above the bar.
    await p2.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await p2.waitForTimeout(200)
    const lastBottom = await p2.evaluate(() => [...document.querySelectorAll('.made > *')].pop().getBoundingClientRect().bottom)
    const dockTop = (await box('.phone-tabs')).y
    assert(lastBottom <= dockTop + 1, `the last card ends at ${lastBottom}, under the bar at ${dockTop}`)
    // Sources, under Data: the address it came from, never "a web page Ola made".
    await p2.locator('.phone-tab', { hasText: 'Data' }).click()
    const src = p2.locator('.source-row').first()
    // Its address comes with the project's documents, read after the row itself appears.
    await src.locator('a.source-address').waitFor({ timeout: 10_000 })
    const srcText = await src.innerText()
    assert(/Coastal adaptation plans, a made-up overview/.test(srcText) && /example\.org\/coastal-plans/.test(srcText) && /Downloaded/.test(srcText) && !/Ola made/.test(srcText), `the source: ${srcText}`)
    assert((await src.locator('a.source-address').getAttribute('href')) === 'https://www.example.org/coastal-plans', 'the address does not link to the original')
    await snap(p2, 'phone-5-sources')
    // The gear's sheet: Settings and the rest, in words; and the way to the other projects.
    await p2.getByRole('button', { name: 'Settings and more' }).click()
    const menu = p2.locator('dialog.menu-sheet[open]')
    await menu.waitFor()
    const items = await menu.locator('.menu-name').allInnerTexts()
    for (const w of ['Add files', 'Settings', 'Your projects', 'Sign out']) assert(items.includes(w), `the sheet has no ${w}: ${items.join(', ')}`)
    assert(!items.includes('On this machine'), 'the sheet has "On this machine" (OLA-568)')
    await snap(p2, 'phone-6-menu')
    await menu.getByRole('link', { name: /^Settings/ }).click()
    await p2.waitForSelector('#settings-title')
    assert(!(await p2.locator('dialog.menu-sheet[open]').count()), 'the sheet stayed open')
    await p2.locator('.phone-tab', { hasText: 'Data' }).click()
    await p2.waitForSelector('table.data-tables')
    const [sw2, cw2] = await p2.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    assert(sw2 <= cw2, `sideways scroll ${sw2}>${cw2}`)
    await c2.close()
    // The laptop: the name, a row of links, made and sources side by side with the conversation.
    const c3 = await b.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 })
    const p3 = await c3.newPage()
    await p3.goto(dev.url)
    await p3.waitForSelector('.drawer.open #ask-input')
    assert(await p3.locator('.side-tabs').getByRole('link', { name: 'Data', exact: true }).isVisible(), 'no Data tab on a laptop')
    await showMade(p3)
    await p3.waitForSelector('.side-panel .thing')
    assert(!(await p3.locator('.phone-tabs').count()), 'the phone bar on a laptop')
    // Sources are under Data; the list arrives after the files: wait for it.
    await p3.locator('.side-tabs').getByRole('link', { name: 'Data', exact: true }).click()
    await p3.locator('.sources', { hasText: 'example.org/coastal-plans' }).waitFor({ timeout: 10_000 }).catch(() => assert(false, 'no Sources on a laptop'))
    await p3.locator('.sources').scrollIntoViewIfNeeded()
    await p3.evaluate(() => window.scrollTo(0, 0))
    await showMade(p3)
    await snap(p3, 'laptop-1-home')
    await askOla(p3)
    await p3.waitForSelector('.drawer.open')
    await snap(p3, 'laptop-2-conversation')
    await c3.close()
  })
  await check(`${engine}: no text under 15 px and AA contrast: a table in Data`, async () => {
    await pg.goto(`${dev.url}#/data`)
    await pg.waitForSelector('table.data-tables')
    await pg.getByRole('button', { name: 'Open laws' }).click()
    await pg.waitForSelector('.grid tbody tr')
    const { small, low } = await textAudit(pg)
    assert(!small.length, `small: ${small.slice(0, 4).join('; ')}`)
    assert(!low.length, `low contrast: ${low.slice(0, 4).join('; ')}`)
  })

  // Open for every kind (2026-11-17): what the page does with it. The front desk's own routes and
  // wrappers are proved in frontdesk/check-docs.mjs; here, the page against dev.mjs's stand-ins.
  const DOCS_SHOTS = process.env.OLA_WEB_SHOTS || null
  await check(`${engine}: the home groups what Ola made by kind: pages, charts and images, tables, documents`, async () => {
    await pg.goto(`${dev.url}#/made`)
    await pg.waitForSelector('.thing-group')
    const groups = await pg.locator('.thing-group .group-title').allInnerTexts()
    const names = groups.map((g) => g.trim().replace(/\s+\d+$/, ''))
    assert(JSON.stringify(names) === JSON.stringify(['Pages', 'Charts and images', 'Tables', 'Documents']), names.join(' | '))
    return names.join(', ')
  })
  await check(`${engine}: a drawing run shows its two pictures inline (the hostile SVG runs and loads nothing), Open for its table and note, and its citation opens report.pdf at page 2`, async () => {
    await pg.goto(dev.url)
    await pg.waitForSelector('.drawer.open #ask-input, .thing')
    await fresh(pg)
    const before = [...foreign].length
    await send(pg, 'draw the delta')
    await waitDone(pg)
    const turn = lastTurn(pg)
    await turn.locator('.made-picture img').first().waitFor({ timeout: 20_000 })
    await pg.waitForFunction(() => [...document.querySelectorAll('.drawer .turn:last-child .made-picture img')].every((i) => i.complete), null, { timeout: 15_000 })
    const pics = await turn.locator('.made-picture img').evaluateAll((xs) => xs.map((i) => [i.getAttribute('src'), i.naturalWidth]))
    const opens = await turn.locator('.made-pages a').allInnerTexts()
    const cite = await turn.locator('a.cite').getAttribute('href')
    const svgInPage = await pg.evaluate(() => document.querySelectorAll('.drawer svg image, .drawer svg script').length)
    if (DOCS_SHOTS && engine === 'Chromium') await pg.locator('.drawer').screenshot({ path: path.join(DOCS_SHOTS, 'dx-reply-pictures.png') })
    await pg.waitForTimeout(1500)
    const out = [...foreign].slice(before).filter((u) => /127\.0\.0\.1:9\//.test(u))
    assert(pics.length === 2 && pics.every(([src, w]) => src.startsWith('/api/thumb?') && w > 0), `pictures ${JSON.stringify(pics)}`)
    assert(opens.some((o) => /^Open totals\.csv/.test(o)) && opens.some((o) => /^Open notes\.md/.test(o)), `opens ${opens.join(' | ')}`)
    assert(cite === '/api/open?w=dev&path=report.pdf&page=2#page-2', `citation ${cite}`)
    assert(!svgInPage && !out.length, `the hostile SVG: ${svgInPage} nodes in the page, ${out.join(' ')}`)
    return `${pics.length} pictures, ${opens.length} Open items, citation ${cite}`
  })
  await check(`${engine}: Open on a CSV opens the table view: rows, sort, search`, async () => {
    await pg.goto(`${dev.url}#/table?path=laws.csv`)
    await pg.waitForSelector('table.grid tbody tr', { timeout: 30_000 })
    const n = await pg.locator('table.grid tbody tr').count()
    await pg.locator('th button', { hasText: 'score' }).click()
    await pg.locator('th button', { hasText: 'score' }).click()
    await pg.waitForFunction(() => document.querySelector('table.grid tbody tr td:last-child')?.textContent === '99.99', null, { timeout: 30_000 })
    const head = await pg.locator('#table-title').innerText()
    if (DOCS_SHOTS && engine === 'Chromium') await pg.screenshot({ path: path.join(DOCS_SHOTS, 'dx-table-view.png') })
    assert(n === 50 && head === 'laws.csv', `${n} rows, heading ${head}`)
    return '50 rows, sorted by score, descending'
  })
  await check(`${engine}: a large file goes in pieces, with its progress shown, and is then in Files`, async () => {
    await pg.goto(`${dev.url}#/files`)
    await pg.waitForSelector('#file-picker', { state: 'attached' })
    const name = `big-${engine.toLowerCase()}.bin`
    await pg.setInputFiles('#file-picker', { name, mimeType: 'application/octet-stream', buffer: Buffer.alloc(9 * 1024 * 1024, 7) })
    await pg.waitForSelector('.upload-progress progress', { timeout: 15_000 })
    const said = await pg.locator('.upload-progress .meta').innerText()
    if (DOCS_SHOTS && engine === 'Chromium') await pg.locator('.files-inner').screenshot({ path: path.join(DOCS_SHOTS, 'dx-upload-progress.png') })
    await pg.waitForSelector(`text=${name}`, { timeout: 60_000 })
    await pg.waitForSelector('.upload-progress', { state: 'detached', timeout: 60_000 })
    assert(/of 9 MB|of 9\.0 MB|of 9 MiB/.test(said) || /%/.test(said), said)
    return said.split('.')[0]
  })
  await check(`${engine}: Settings shows the project’s room`, async () => {
    await pg.goto(`${dev.url}#/settings`)
    await pg.waitForSelector('.disk-use .disk-bar', { timeout: 20_000 })
    const say = await pg.locator('.disk-use .setting-say').innerText()
    const { small, low } = await textAudit(pg)
    assert(/used of .* free/.test(say), say)
    assert(!small.length && !low.length, `small ${small.slice(0, 2)} low ${low.slice(0, 2)}`)
    return say
  })
  await c.close()
  if (launcher) await b.close()
}

await ctx.close()
await dev.stop()

// ---------------------------------------------------------------- one conversation (OLA-598)
// Bart, Dec 2: "it should just be one conversation that i can scroll through all the way to the
// beginning". A project of its own whose opencode holds three sessions (from before: "New
// conversation", or another client), the newest longer than one page (60 messages).
{
  const one = await startDev(['--fake-model'])
  const { ctx: oc, page: op } = await newPage(one.origin)
  await op.goto(one.url)
  await op.waitForSelector('.drawer.open #ask-input')
  const api = (p, method = 'GET', body) => op.evaluate(async ([p, method, body]) => {
    const r = await fetch(p, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
    if (!r.ok) throw new Error(`${method} ${p}: ${r.status}`)
    return r.json().catch(() => null)
  }, [p, method, body])
  const roots = async () => ((await api('/oc/api/session?limit=100')).data ?? []).filter((s) => !s.parentID)
  const idles = async (sid) => ((await api(`/oc/api/session/${sid}/message?limit=200&type=idle`)).data ?? []).length
  /** One request straight to a session (as another client would), waited for until it ends. */
  const askIn = async (sid, text) => {
    const n = await idles(sid)
    await api(`/oc/api/session/${sid}/prompt`, 'POST', { text })
    for (let i = 0; i < 200 && (await idles(sid)) <= n; i++) await op.waitForTimeout(100)
  }
  const said = []
  for (const [name, count] of [['first', 3], ['second', 3], ['third', 24]]) {
    const s = await api('/oc/api/session', 'POST', { title: `the ${name}` })
    for (let i = 1; i <= count; i++) {
      const text = `${name} ${i}: say hi on one line`
      await askIn((s.data ?? s).id, text)
      said.push(text)
    }
  }
  const requests = () => op.locator('.drawer .turn .request').allInnerTexts()
  const body = '.drawer-body'
  const geometry = () => op.locator(body).evaluate((el) => ({ top: el.scrollTop, height: el.scrollHeight, view: el.clientHeight }))

  await check('one conversation: the project opens at its newest words, and only the newest part is read', async () => {
    await op.reload()
    await op.waitForSelector('.drawer .turn')
    await settle(op)
    const r = await requests()
    const g = await geometry()
    assert(r.at(-1) === said.at(-1), `the last turn is "${r.at(-1)}"`)
    assert(g.top + g.view >= g.height - 4, `not at the newest words: ${JSON.stringify(g)}`)
    assert(r.length < said.length && !r.includes(said[0]), `${r.length} of ${said.length} turns read up front`)
    return `${r.length} of ${said.length} turns shown, at the bottom`
  })
  await check('one conversation: scrolling up brings in the older turns and the turn being read keeps its place on screen', async () => {
    const before = await requests()
    // What the person reads at the top of the view, and where it is.
    const mark = () => op.evaluate((sel) => {
      const sc = document.querySelector(sel)
      const top = sc.getBoundingClientRect().top
      const el = [...sc.querySelectorAll('.turn')].find((e) => e.getBoundingClientRect().bottom > top + 1)
      return { id: el.dataset.id, at: Math.round(el.getBoundingClientRect().top - top) }
    }, body)
    await op.locator(body).evaluate((el) => el.scrollBy(0, -el.scrollTop + 40))
    const was = await mark()
    await op.locator(body).evaluate((el) => (el.scrollTop = 0, el.dispatchEvent(new Event('scroll'))))
    const seen = await mark()
    await op.waitForFunction((n) => document.querySelectorAll('.drawer .turn').length > n, before.length, { timeout: 15_000 })
    await op.waitForTimeout(100)
    const now = await op.evaluate(([sel, id]) => {
      const sc = document.querySelector(sel)
      const el = [...sc.querySelectorAll('.turn')].find((e) => e.dataset.id === id)
      return Math.round(el.getBoundingClientRect().top - sc.getBoundingClientRect().top)
    }, [body, seen.id])
    assert(Math.abs(now - seen.at) <= 2, `the turn at the top moved from ${seen.at} to ${now} px`)
    return `${(await requests()).length - before.length} older turns in; the one at the top stayed at ${now} px (${was.id === seen.id ? 'same' : 'next'} turn)`
  })
  await check('one conversation: up to the very first request, three sessions in one scroll in time order, no seam, no titles', async () => {
    for (let i = 0; i < 30 && (await op.locator('.older-line').count()); i++) {
      await op.locator(body).evaluate((el) => (el.scrollTop = 0, el.dispatchEvent(new Event('scroll'))))
      await op.waitForTimeout(250)
    }
    await settle(op)
    const r = await requests()
    assert(JSON.stringify(r) === JSON.stringify(said), `turns: ${r.length} of ${said.length}; first "${r[0]}", last "${r.at(-1)}"`)
    const between = await op.locator('.drawer ol.turns > :not(li.turn)').count()
    assert(!between && !(await op.locator('.older-line').count()), 'something between the turns, or a loading line at the beginning')
    return `${r.length} turns, the first "${r[0]}"`
  })
  await check('one conversation: no "New conversation", no earlier conversations, and /new is no command', async () => {
    assert(!(await op.getByRole('button', { name: /new conversation/i }).count()), 'a New conversation button')
    assert(!(await op.getByText(/earlier conversation/i).count()) && !(await op.locator('.earlier').count()), 'a list of earlier conversations')
    await op.fill('#ask-input', '/help')
    await op.press('#ask-input', 'Enter')
    const help = await op.locator('.command-help dt').allInnerTexts()
    assert(help.length && !help.includes('/new'), `/help lists ${help.join(' ')}`)
    const n = (await roots()).length
    await op.fill('#ask-input', '/new')
    assert(await op.locator('.command-menu .command-none', { hasText: 'No such command' }).isVisible(), 'no "No such command" while typing /new')
    await op.fill('#ask-input', '/new conversation')
    await op.press('#ask-input', 'Enter')
    const note = await op.locator('.command-note').innerText({ timeout: 3000 })
    assert(note === 'No such command. Type / to see the commands.' && (await op.inputValue('#ask-input')) === '/new conversation', `/new says: ${note}`)
    assert((await roots()).length === n, 'a session was made')
    await op.fill('#ask-input', '')
    return help.join(' ')
  })
  await check('one conversation: a request typed in the page goes to the session used last, and no session is made', async () => {
    const before = await roots()
    const last = [...before].sort((a, b) => b.time.updated - a.time.updated)[0]
    const n = await idles(last.id)
    await op.evaluate(() => document.querySelectorAll('.drawer .turn').forEach((el) => (el.dataset.old = '1')))
    await send(op, 'say hi on one line, from the page')
    await waitDone(op)
    const after = await roots()
    assert(after.length === before.length, `${before.length} sessions before, ${after.length} after`)
    assert((await idles(last.id)) === n + 1, 'the request did not go to the session used last')
    const users = ((await api(`/oc/api/session/${last.id}/message?limit=5&type=user`)).data ?? []).map((m) => m.text)
    assert(users.includes('say hi on one line, from the page'), `that session's newest requests: ${users.join(' | ')}`)
    assert((await requests()).at(-1) === 'say hi on one line, from the page', 'the request is not the last turn')
    return `${after.length} sessions, the request in "${last.title}"`
  })
  await oc.close()
  await one.stop()
}
} // basics

// ---------------------------------------------------------------- Fallback to Claude (the stand-in)
// The page's side, in Chromium and WebKit (Bart's browser is Safari), against dev.mjs's stand-in
// for the front desk's Claude routes (server/claude-standin.mjs; the real path, Claude Code in a
// sealed VM through the gateway, is frontdesk/check.mjs's). Screenshots with OLA_WEB_SHOTS=<dir>.
const SHOTS = process.env.OLA_WEB_SHOTS || null
async function claudeChecks(engine, label) {
  const b = await engine.launch()
  const d = await startDev(['--fake-model'])
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } })
  const pg = await c.newPage()
  pg.on('request', (r) => {
    const u = r.url()
    if (!u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== d.origin) foreign.add(u)
  })
  const shot = async (name, page = pg) => SHOTS && (await page.screenshot({ path: path.join(SHOTS, `${label}-${name}.png`), fullPage: false }))
  const lastWho = () => pg.locator('.drawer .turn').last().locator('.said-ola .who').innerText()
  const errors = []
  pg.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))
  pg.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
  try {
    await check(`${label}: with Claude off there is no Claude control anywhere, and no "On this machine" (OLA-568)`, async () => {
      await pg.goto(d.url)
      await pg.waitForSelector('.drawer.open #ask-input, .thing')
      await askOla(pg)
      assert((await pg.locator('fieldset.engine').count()) === 0, 'the Ola / Claude choice is shown')
      assert((await pg.getByRole('button', { name: 'Ask Claude instead' }).count()) === 0, 'Ask Claude instead is shown')
      await pg.keyboard.press('Escape')
      assert(!(await pg.getByText('On this machine', { exact: true }).count()) && !(await pg.locator('dialog.promise').count()), '"On this machine" is back')
    })
    await check(`${label}: Settings shows the toggle off; turning it on needs the confirming click, with the exact words`, async () => {
      await pg.getByRole('link', { name: 'Settings' }).click()
      await pg.waitForSelector('#settings-title')
      const sw = pg.getByRole('switch', { name: 'Fallback to Claude' })
      assert((await sw.getAttribute('aria-checked')) === 'false', 'not off by default')
      await shot('settings-off')
      await sw.click()
      const dlg = pg.locator('dialog.confirm[open]')
      await dlg.waitFor()
      const words = await dlg.locator('.sheet-lede').innerText()
      const want = 'When this is on, you can hand a request to Claude Code, run with Anthropic’s Claude. Your request, and the parts of your files Claude reads to answer it, leave this machine and go to Anthropic. It is off unless you turn it on. Every use is marked, and you can turn it off at any time.'
      assert(words === want, `the consent text is: ${words}`)
      await shot('settings-confirm')
      await dlg.getByRole('button', { name: 'Not now' }).click()
      assert((await sw.getAttribute('aria-checked')) === 'false', '"Not now" turned it on')
      await sw.click()
      await pg.locator('dialog.confirm[open]').getByRole('button', { name: 'Turn it on' }).click()
      await pg.waitForFunction(() => document.querySelector('[aria-labelledby=claude-setting]')?.getAttribute('aria-checked') === 'true')
      const stops = await pg.locator('.setting-stops .stop-label').allInnerTexts()
      assert(JSON.stringify(stops) === JSON.stringify(['Suggest it and let me decide', 'Hand it over without asking', 'Never suggest']), `stops: ${stops}`)
      assert((await pg.locator('.setting-stops input:checked').getAttribute('value')) === 'suggest', 'the default is not "Suggest it and let me decide"')
      const month = await pg.locator('.facts dd').first().innerText()
      assert(/^\$0\.00 of \$25\.00$/.test(month), `this month: ${month}`)
      await shot('settings-on')
      return month
    })
    await check(`${label}: a request handed to Claude runs in the drawer, marked "Claude, outside this machine", and wrote its file`, async () => {
      await pg.goto(`${d.url}#/`)
      await askOla(pg)
      await pg.locator('fieldset.engine label', { hasText: 'Claude' }).click()
      await pg.fill('#ask-input', 'write hello-claude.txt saying hi')
      await pg.press('#ask-input', 'Enter')
      await waitDone(pg)
      const who = await lastWho()
      assert(who.replace(/\s+/g, ' ').trim() === 'Claude, outside this machine', `marked: ${who}`)
      const words = await stepWords(pg)
      assert(JSON.stringify(words) === JSON.stringify(['Claude wrote hello-claude.txt']), `steps: ${JSON.stringify(words)}`)
      const answer = await lastTurn(pg).locator('.answer').last().innerText()
      assert(/in your Files as hello-claude.txt/.test(answer), `answer: ${answer}`)
      const files = await pg.evaluate(() => fetch('/api/files').then((r) => r.json()))
      assert(files.files.some((f) => f.path === 'hello-claude.txt'), 'the file is not in the folder')
      await shot('drawer-claude')
    })
    await check(`${label}: under "Ask before each step" Claude's write waits for a yes in the same sheet as Ola's, and a no is honored`, async () => {
      await fresh(pg)
      await pg.locator('#lots-switch').setChecked(false)
      await pg.locator('fieldset.engine label', { hasText: 'Claude' }).click()
      await pg.fill('#ask-input', 'write asked.txt saying yes')
      await pg.press('#ask-input', 'Enter')
      const dlg = pg.locator('dialog.approval[open]')
      await dlg.waitFor({ timeout: 15_000 }).catch(async (e) => (await shot('approval-timeout'), Promise.reject(new Error(`no approval sheet; page errors: ${errors.join(' | ') || 'none'}`))))
      const title = await dlg.locator('h2').innerText()
      assert(title === 'Claude wants to write a file', `title: ${title}`)
      const answers = await dlg.locator('.sheet-actions button').allInnerTexts()
      assert(JSON.stringify(answers) === JSON.stringify(['Yes, this once', 'Yes, for the rest of this conversation', 'No, don’t']), `answers: ${answers}`)
      await shot('approval-claude')
      await dlg.getByRole('button', { name: 'No, don’t' }).click()
      await waitDone(pg)
      const err = await lastTurn(pg).locator('.step[data-status="failed"] .step-error').innerText()
      assert(/You said no, so Claude did not do this/.test(err), `the refused step says: ${err}`)
      const files = await pg.evaluate(() => fetch('/api/files').then((r) => r.json()))
      assert(!files.files.some((f) => f.path === 'asked.txt'), 'the refused file was written')
      await pg.locator('#lots-switch').setChecked(true)
    })
    await check(`${label}: "Ask Claude instead" on Ola's finished reply runs the same request with Claude`, async () => {
      await fresh(pg)
      await pg.locator('fieldset.engine label', { hasText: 'Ola' }).click()
      await pg.fill('#ask-input', 'Say hello')
      await pg.press('#ask-input', 'Enter')
      await waitDone(pg)
      assert((await lastWho()).trim() === 'Ola', 'the first reply is not Ola’s')
      const sent = pg.waitForRequest((r) => r.url().endsWith('/api/claude/run') && r.method() === 'POST')
      await lastTurn(pg).getByRole('button', { name: 'Ask Claude instead' }).click()
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 2)
      await waitDone(pg)
      const req = await lastTurn(pg).locator('.request').innerText()
      assert(req === 'Say hello' && /outside this machine/.test(await lastWho()), `second turn: ${req} / ${await lastWho()}`)
      // The switch (OLA-157): the page says Ola had the last turn, so the front desk counts it.
      const body = (await sent).postDataJSON()
      assert(body.switchedFrom === 'ola' && /^[A-Za-z0-9_-]+$/.test(body.fromMessage ?? '') && !/^(local|claude)-/.test(body.fromMessage), `the run said: ${JSON.stringify({ switchedFrom: body.switchedFrom, fromMessage: body.fromMessage })}`)
    })
    await check(`${label}: Stop ends a Claude run, and the turn says so`, async () => {
      await pg.locator('fieldset.engine label', { hasText: 'Claude' }).click()
      await pg.fill('#ask-input', 'slow')
      await pg.press('#ask-input', 'Enter')
      await pg.waitForSelector('.drawer .turn:last-child .step')
      await lastTurn(pg).getByRole('button', { name: 'Stop' }).click()
      await waitDone(pg, 20_000)
      const line = await lastTurn(pg).locator('.stopped-line').innerText()
      assert(/Files Claude already wrote/.test(line), `after Stop: ${line}`)
    })
    await check(`${label}: with Claude on, the files view says what may leave`, async () => {
      await pg.keyboard.press('Escape')
      await pg.goto(`${d.url}#/files`)
      // The facts fill in after the page opens: wait for the line, do not read the first paint.
      await pg.locator('.facts', { hasText: 'Claude read' }).first().waitFor({ timeout: 10_000 }).catch(() => {})
      const facts = (await pg.locator('.facts').allInnerTexts()).join(' ')
      assert(/Claude read/.test(facts), `files facts: ${facts.slice(0, 120)}`)
    })
    await check(`${label}: no sideways scroll at 390 px on Settings, and no text under 15 px`, async () => {
      const m = await b.newContext({ viewport: { width: 390, height: 844 } })
      const mp = await m.newPage()
      await mp.goto(`${d.url}#/settings`)
      await mp.waitForSelector('.setting-stops')
      const wide = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      const small = await mp.evaluate(() => [...document.querySelectorAll('.settings *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 15).map((e) => e.className))
      await shot('settings-390', mp)
      await m.close()
      assert(wide <= 0 && small.length === 0, `sideways ${wide} px; small text in ${small.join(', ')}`)
    })
    await check(`${label}: turning it off removes every Claude control again`, async () => {
      await pg.goto(`${d.url}#/settings`)
      await pg.getByRole('switch', { name: 'Fallback to Claude' }).click()
      await pg.waitForFunction(() => document.querySelector('[aria-labelledby=claude-setting]')?.getAttribute('aria-checked') === 'false')
      await pg.goto(`${d.url}#/`)
      await askOla(pg)
      await pg.waitForTimeout(300)
      assert((await pg.locator('fieldset.engine').count()) === 0 && (await pg.getByRole('button', { name: 'Ask Claude instead' }).count()) === 0, 'a Claude control is still there')
    })
  } finally {
    await c.close()
    await b.close()
    await d.stop()
  }
}
if (want('claude')) {
  const { webkit } = await import('playwright')
  console.log('\nFallback to Claude, the page (stand-in front desk):')
  await Promise.all([claudeChecks(chromium, 'chromium'), ...(QUICK ? [] : [claudeChecks(webkit, 'webkit')])]) // side by side: each has its own stand-in server (OLA-595)
}

// ---------------------------------------------------------------- the hosted open model and the stretch card
// The page against dev.mjs's stand-in (server/hosted-standin.mjs) with the REAL opencode and gateway
// behind it and two scripted models: Ola's own ("please fail" fails there) and the hosted one (it does
// not). In Chromium and WebKit. The sealed-VM path is frontdesk/check.mjs's.
const HOSTED_CONSENT = 'When this is on, you can hand a request to an open model that runs at Made-up Cloud, an outside company, instead of on this machine. Your request, and the parts of your files Ola reads to answer it, leave this machine and go to Made-up Cloud. It is off unless you turn it on. Every use is marked, and you can turn it off at any time.'
// A long build in many parts (the before-run check: at least 800 characters, 8 listed parts, a verb to make).
const LONG_BUILD = `Build a full website for our tenants' union, with these parts:\n${['A home page that says who we are and when we meet', 'A page for each of the six buildings, with the building rep and a short history', 'A form to report a repair problem, saved as a CSV in the project', 'A calendar page of the next twelve meetings, made from meetings.csv', 'A page of our demands, in English and Spanish, side by side', 'A members-only page with the phone tree, hidden from the menu', 'A printable flyer for the next general meeting, one page, large type', 'A page explaining how rent stabilization works, in plain words, with sources'].map((p, i) => `${i + 1}. ${p}`).join('\n')}\nKeep every page readable on a phone, use our colors (deep green and cream), and write all the text yourself in a warm, plain voice that a new tenant would understand. Put a short note at the bottom of each page saying when it was last updated.`
async function fallbackChecks(engine, label) {
  const b = await engine.launch()
  const d = await startDev(['--fake-model'])
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } })
  const pg = await c.newPage()
  pg.on('request', (r) => {
    const u = r.url()
    if (!u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== d.origin) foreign.add(u)
  })
  // After the card's 180 ms entrance, so a screenshot shows it as it rests.
  const shot = async (name, page = pg) => SHOTS && (await page.waitForTimeout(400), await page.screenshot({ path: path.join(SHOTS, `${label}-${name}.png`), fullPage: false }))
  const who = async () => ((await lastTurn(pg).locator('.said-ola .who').count()) ? await lastTurn(pg).locator('.said-ola .who').innerText() : 'Ola').replace(/\s+/g, ' ').trim()
  const dev = (p, method = 'GET') => pg.evaluate(([p, method]) => fetch(p, { method }).then((r) => r.json()), [p, method])
  const settings = (p, body) => pg.evaluate(([p, body]) => fetch(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.status), [p, body])
  const card = () => pg.locator('.stretch-card')
  const ask = async (text) => {
    await pg.fill('#ask-input', text)
    await pg.press('#ask-input', 'Enter')
  }
  const engines = () => pg.locator('fieldset.engine label').allInnerTexts()
  const openDrawer = async () => {
    await pg.goto(`${d.url}#/`)
    await pg.waitForSelector('.drawer.open #ask-input, .thing')
    await askOla(pg)
    await pg.waitForTimeout(300)
  }
  try {
    await check(`${label}: two switches, both off by default and independent; the drawer lists only what is on`, async () => {
      await pg.goto(`${d.url}#/settings`)
      await pg.waitForSelector('#settings-title')
      const hs = pg.getByRole('switch', { name: 'Fallback to a hosted open model' })
      const cs = pg.getByRole('switch', { name: 'Fallback to Claude' })
      assert((await hs.getAttribute('aria-checked')) === 'false' && (await cs.getAttribute('aria-checked')) === 'false', 'a switch is on by default')
      await hs.click()
      const dlg = pg.locator('dialog.confirm[open]')
      await dlg.waitFor()
      const words = await dlg.locator('.sheet-lede').innerText()
      assert(words === HOSTED_CONSENT, `the hosted consent text is: ${words}`)
      await shot('hosted-confirm')
      await dlg.getByRole('button', { name: 'Turn it on' }).click()
      await pg.waitForFunction(() => document.querySelector('[aria-labelledby=hosted-setting]')?.getAttribute('aria-checked') === 'true')
      assert((await cs.getAttribute('aria-checked')) === 'false', 'turning the hosted model on turned Claude on')
      const month = await pg.locator('.setting-block').first().locator('.facts dd').first().innerText()
      assert(/^\$0\.00 of \$20\.00$/.test(month), `hosted this month: ${month}`)
      const stops = await pg.locator('.setting-stops .stop-label').allInnerTexts()
      assert(JSON.stringify(stops) === JSON.stringify(['Suggest it and let me decide', 'Hand it over without asking', 'Never suggest']), `stretch: ${stops}`)
      await shot('settings-hosted-on')
      await openDrawer()
      const one = await engines()
      await pg.keyboard.press('Escape')
      await pg.goto(`${d.url}#/settings`)
      await cs.click()
      await pg.locator('dialog.confirm[open]').getByRole('button', { name: 'Turn it on' }).click()
      await pg.waitForFunction(() => document.querySelector('[aria-labelledby=claude-setting]')?.getAttribute('aria-checked') === 'true')
      await openDrawer()
      const both = await engines()
      await pg.goto(`${d.url}#/settings`)
      await hs.click()
      await pg.waitForFunction(() => document.querySelector('[aria-labelledby=hosted-setting]')?.getAttribute('aria-checked') === 'false')
      await openDrawer()
      const claudeOnly = await engines()
      await pg.goto(`${d.url}#/settings`)
      await cs.click()
      await pg.waitForFunction(() => document.querySelector('[aria-labelledby=claude-setting]')?.getAttribute('aria-checked') === 'false')
      await openDrawer()
      const none = await pg.locator('fieldset.engine').count()
      const want = [['Ola', 'Hosted open model'], ['Ola', 'Hosted open model', 'Claude'], ['Ola', 'Claude']]
      assert(JSON.stringify([one, both, claudeOnly]) === JSON.stringify(want) && none === 0, `drawer choices: ${JSON.stringify([one, both, claudeOnly])}, off: ${none}`)
      return 'hosted only, both, Claude only, none'
    })
    await check(`${label}: a stuck run with both switches off shows the owner the card: the hosted model first, "or Claude", three answers`, async () => {
      await ask('please fail')
      await card().waitFor({ timeout: 30_000 })
      const title = await card().locator('.stretch-title').innerText()
      const answers = await card().locator('.stretch-actions button').allInnerTexts()
      const leaves = await card().locator('.stretch-leaves').innerText()
      assert(title === 'This may be a stretch for Ola’s own model. Hand it to the hosted open model at Made-up Cloud?', `title: ${title}`)
      assert(JSON.stringify(answers) === JSON.stringify(['Just this once', 'Always in this project', 'Not now']), `answers: ${answers}`)
      assert(/go to Made-up Cloud\.$/.test(leaves), `what leaves: ${leaves}`)
      assert((await lastTurn(pg).getAttribute('data-status')) === 'failed', 'Ola’s turn is not kept as it ended')
      await shot('card-owner')
      await card().getByRole('button', { name: 'or Claude' }).click()
      const t2 = await card().locator('.stretch-title').innerText()
      assert(t2 === 'This may be a stretch for Ola’s own model. Hand it to Claude?' && /go to Anthropic\.$/.test(await card().locator('.stretch-leaves').innerText()), `after "or Claude": ${t2}`)
      await card().getByRole('button', { name: 'or the hosted open model' }).click()
    })
    await check(`${label}: "Just this once" runs exactly one request through the hosted model, marked, and leaves the switch off; a second is refused`, async () => {
      await card().getByRole('button', { name: 'Just this once' }).click()
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 2)
      await waitDone(pg)
      const w = await who()
      const answer = await lastTurn(pg).locator('.answer').last().innerText()
      assert(w === 'Hosted open model, outside this machine', `marked: ${w}`)
      assert(/The hosted open model here/.test(answer), `answer: ${answer}`)
      await shot('drawer-hosted-once')
      let h
      for (let i = 0; i < 20 && (h = await dev('/__dev/hosted')).running; i++) await pg.waitForTimeout(500)
      assert(h.enabled === false && h.runs === 1 && JSON.stringify(h.grants) === '{}', `after: ${JSON.stringify(h)}`)
      const again = await settings('/api/hosted/run', { request: 'say hello', conversation: 'ses_x' })
      assert(again === 403, `a second request without a yes: ${again}`)
      return 'one run, switch off, grants empty, the next refused 403'
    })
    await check(`${label}: "Not now" goes on with Ola and does not ask again for the same reason in this conversation`, async () => {
      await ask('please fail')
      await card().waitFor({ timeout: 30_000 })
      await card().getByRole('button', { name: 'Not now' }).click()
      assert((await card().count()) === 0, 'the card stayed')
      await ask('please fail')
      await waitDone(pg)
      await pg.waitForTimeout(1500)
      assert((await card().count()) === 0 && (await lastTurn(pg).getAttribute('data-status')) === 'failed', 'it asked again')
    })
    await check(`${label}: before a run, a long build in many parts is offered to the hosted model; "Not now" sends it to Ola`, async () => {
      await fresh(pg)
      const turns = await pg.locator('.drawer .turn:not([data-old])').count()
      await ask(LONG_BUILD)
      await card().waitFor({ timeout: 15_000 })
      const why = await card().locator('.stretch-why').innerText()
      assert(turns === 0 && (await pg.locator('.drawer .turn:not([data-old])').count()) === 0 && /long build in many parts\. Ola has not started on it\./.test(why), `before the run: ${why}`)
      assert((await card().locator('.stretch-request').innerText()).includes('tenants'), 'the card does not show the request')
      await shot('card-before-run')
      await card().getByRole('button', { name: 'Not now' }).click()
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 1)
      await waitDone(pg)
      assert((await who()) === 'Ola', 'not sent to Ola')
    })
    // The simple confidence check (OLA-144), since OLA-168 (Bart, Nov 20): design is no longer a
    // stretch, because design work runs on Ola's design model, so a design request gets NO card before
    // the run and goes straight to Ola; a request that is a stretch for another reason still gets its
    // card with its reason (the long build just above, and here once more right after the design one).
    await check(`${label}: before a run, a design request gets no card and goes to Ola; a long build still gets its card, and an ordinary request gets none`, async () => {
      await fresh(pg)
      await ask('Design a landing page for the tenants’ union')
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 1)
      assert((await card().count()) === 0, 'a design request got the card')
      await waitDone(pg)
      assert((await who()) === 'Ola', 'not sent to Ola')
      await shot('design-no-card')
      await fresh(pg)
      await ask(LONG_BUILD)
      await card().waitFor({ timeout: 15_000 })
      const why = await card().locator('.stretch-why').innerText()
      assert((await pg.locator('.drawer .turn:not([data-old])').count()) === 0 && /long build in many parts\. Ola has not started on it\./.test(why), `before the run: ${why}`)
      await card().getByRole('button', { name: 'Not now' }).click()
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 1)
      await waitDone(pg)
      await fresh(pg)
      await ask('Count the rows in survey.csv')
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 1)
      assert((await card().count()) === 0, 'an ordinary request got the card')
      await waitDone(pg)
    })
    await check(`${label}: "Always in this project" asks with the consent text, turns the switch on, and later stretches go over without asking`, async () => {
      await fresh(pg)
      await ask('please fail')
      await card().waitFor({ timeout: 30_000 })
      await card().getByRole('button', { name: 'Always in this project' }).click()
      const dlg = pg.locator('.stretch-card dialog.confirm[open]')
      await dlg.waitFor()
      assert((await dlg.locator('.sheet-lede').innerText()) === HOSTED_CONSENT, 'not the consent text')
      await shot('card-always-confirm')
      await dlg.getByRole('button', { name: 'Turn it on' }).click()
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 2)
      await waitDone(pg)
      const f = await dev('/api/fallback')
      assert(f.hosted.enabled === true && f.stretch === 'handover' && f.stretchTo === 'hosted' && f.claude.enabled === false, JSON.stringify({ h: f.hosted.enabled, s: f.stretch, to: f.stretchTo }))
      assert((await who()) === 'Hosted open model, outside this machine', 'the handed-over reply is not marked')
      await fresh(pg)
      await ask('please fail')
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 2, null, { timeout: 30_000 })
      await waitDone(pg)
      // OLA-486: the hand-off is Ola's turn, its line the sentence of why (the request is not shown twice).
      const handoff = (await lastTurn(pg).locator('.said-you').innerText()).replace(/\s+/g, ' ')
      assert(/^Ola /.test(handoff), `the hand-off is not Ola's turn: ${handoff}`)
      assert((await card().count()) === 0 && /ran into an error on this request\. This project hands such requests to the hosted open model/.test(handoff), `handed over: ${handoff}`)
      const ended = await lastTurn(pg).getAttribute('data-status')
      assert(ended === 'done' && (await who()) === 'Hosted open model, outside this machine', `the handed-over run ended ${ended}: ${(await lastTurn(pg).innerText()).slice(-160)}`)
      await shot('drawer-hosted-handover')
    })
    await check(`${label}: with the switch on, "Ask the hosted model instead" under Ola's finished reply`, async () => {
      await fresh(pg)
      await ask('Say hello')
      await waitDone(pg)
      assert((await who()) === 'Ola', 'not Ola’s')
      await lastTurn(pg).getByRole('button', { name: 'Ask the hosted model instead' }).click()
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 2)
      await waitDone(pg)
      assert((await who()) === 'Hosted open model, outside this machine' && (await lastTurn(pg).locator('.request').innerText()) === 'Say hello', 'the same request was not handed over')
    })
    await check(`${label}: a member, with both switches off, gets the card that says who can turn it on, and nothing that sends`, async () => {
      assert((await settings('/api/hosted/settings', { enabled: false })) === 200 && (await settings('/api/fallback/settings', { stretch: 'suggest' })) === 200, 'could not reset')
      await dev('/__dev/role?to=member', 'POST')
      await openDrawer()
      await fresh(pg)
      await ask('please fail')
      await card().waitFor({ timeout: 30_000 })
      const title = await card().locator('.stretch-title').innerText()
      const buttons = await card().locator('button').allInnerTexts()
      const leaves = await card().locator('.stretch-leaves').innerText()
      await shot('card-member')
      assert(title === 'This may be a stretch for Ola’s own model.' && JSON.stringify(buttons) === JSON.stringify(['OK']) && /owner can turn on/.test(leaves), `member card: ${title} / ${buttons} / ${leaves}`)
      const once = await settings('/api/hosted/run', { request: 'x', conversation: 'ses_x', once: true })
      assert(once === 403, `a member's "just this once" by API: ${once}`)
      await card().getByRole('button', { name: 'OK' }).click()
      await dev('/__dev/role?to=owner', 'POST')
    })
    await check(`${label}: the card at 390 px: no sideways scroll, no text under 15 px`, async () => {
      const m = await b.newContext({ viewport: { width: 390, height: 844 } })
      const mp = await m.newPage()
      await mp.goto(`${d.url}#/`)
      // A phone opens the project on its conversation.
      await mp.waitForSelector('.drawer.open #ask-input')
      await mp.waitForTimeout(300)
      await mp.fill('#ask-input', 'please fail')
      await mp.press('#ask-input', 'Enter')
      await mp.locator('.stretch-card').waitFor({ timeout: 30_000 })
      await mp.locator('.stretch-card').scrollIntoViewIfNeeded()
      const wide = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      const small = await mp.evaluate(() => [...document.querySelectorAll('.stretch-card *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 15).map((e) => e.className))
      await shot('card-390', mp)
      await mp.goto(`${d.url}#/settings`)
      await mp.waitForSelector('.setting-stops')
      await shot('settings-390-both', mp)
      await m.close()
      assert(wide <= 0 && small.length === 0, `sideways ${wide} px; small text in ${small.join(', ')}`)
    })
  } finally {
    await c.close()
    await b.close()
    await d.stop()
  }
}
if (want('hosted')) {
  const { webkit } = await import('playwright')
  console.log('\nThe hosted open model and the stretch card, the page (stand-in front desk, real opencode):')
  await Promise.all([fallbackChecks(chromium, 'chromium'), ...(QUICK ? [] : [fallbackChecks(webkit, 'webkit')])]) // side by side: each has its own stand-in server (OLA-595)
}

// ---------------------------------------------------------------- batch jobs (README, "Batch jobs")
// The page against the front desk's own jobs code (dev.mjs runs frontdesk/jobs.mjs), ola-batch on
// the dev folder, the real gateway's batch lane and the scripted model with its planted quotes.
async function jobsChecks(engine, label) {
  const b = await engine.launch()
  const d = await startDev(['--fake-model'])
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 } })
  const pg = await c.newPage()
  pg.on('request', (r) => {
    const u = r.url()
    if (!u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== d.origin) foreign.add(u)
  })
  const shot = async (name, page = pg) => SHOTS && (await page.waitForTimeout(300), await page.screenshot({ path: path.join(SHOTS, `${label}-${name}.png`), fullPage: true }))
  const dev = (p, method = 'POST') => pg.evaluate(([p, method]) => fetch(p, { method }).then((r) => r.json()), [p, method])
  const post = (p, body) => pg.evaluate(([p, body]) => fetch(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, json: await r.json() })), [p, body])
  const state = () => pg.locator('.job-head .job-state').innerText()
  let job = null
  try {
    await pg.goto(`${d.url}#/`)
    await pg.waitForSelector('.drawer.open #ask-input, .thing')
    job = (await dev('/__dev/batch?corpus=30')).job
    await check(`${label}: a proposed job is listed under Activity, waiting for a look, and nothing has run`, async () => {
      assert(job, 'no job was proposed')
      // Jobs are at the top of Activity (OLA-604).
      await pg.getByRole('link', { name: 'Activity', exact: true }).first().click()
      await pg.waitForSelector('.job-card')
      const t = await pg.locator('.job-card').first().innerText()
      assert(/Who makes the adaptation decision/.test(t) && /Waiting for your look/.test(t) && /30 documents/.test(t), t)
      assert((await dev('/__dev/batch')).calls === 0, 'the model was called before anyone said yes')
      await shot('jobs-list-proposed')
      return t.replace(/\s+/g, ' ').slice(0, 120)
    })
    await check(`${label}: the proposal shows the form, the documents, the time and the share of the week, before anything runs`, async () => {
      await pg.locator('.job-card a').first().click()
      await pg.waitForSelector('.job-proposal')
      const t = (await pg.locator('.job-proposal').innerText()).replace(/\s+/g, ' ')
      for (const want of ['Who makes the adaptation decision?', 'households, local government, national government, firms, other, or not stated', 'In what year does the planning horizon end?', 'Documents 30', 'Of a week of this project’s use', 'Run a trial on 10 documents', 'never shown as checked']) assert(t.includes(want), `missing "${want}" in: ${t.slice(0, 600)}`)
      assert(!(await pg.locator('.job-models').count()), 'a model choice with no outside model on')
      await shot('proposal')
      assert(!/\btokens?\b/i.test(t), `the proposal speaks in tokens: ${t.slice(0, 400)}`)
      return /Time on this machine (.*?) Of a week/.exec(t)?.[1] ?? ''
    })
    await check(`${label}: with the hosted model on, the proposal offers it with its cost; a member cannot pick it, and the front desk refuses a member who tries`, async () => {
      assert((await post('/api/hosted/settings', { enabled: true, consent: true })).status === 200, 'hosted on')
      await pg.reload()
      await pg.waitForSelector('.job-models')
      const t = (await pg.locator('.job-models').innerText()).replace(/\s+/g, ' ')
      assert(/hosted open model at Made-up Cloud/.test(t) && /leaves this machine for Made-up Cloud/.test(t) && /About \$\d+\.\d\d for this job/.test(t), t)
      await pg.locator('.job-model', { hasText: 'hosted' }).locator('input').check()
      assert(await pg.getByRole('button', { name: /Run a trial/ }).isDisabled(), 'a trial on an outside model without the consent box')
      await shot('proposal-hosted')
      await dev('/__dev/role?to=member')
      await pg.reload()
      await pg.waitForSelector('.job-models')
      assert(await pg.locator('.job-model', { hasText: 'hosted' }).locator('input').isDisabled(), 'a member can pick the outside model')
      const r = await post('/api/jobs/trial', { job, model: 'hosted', consent: true })
      assert(r.status === 403 && r.json.error === 'owner_only', `a member's outside trial: ${r.status} ${r.json.error}`)
      await dev('/__dev/role?to=owner')
      assert((await post('/api/hosted/settings', { enabled: false })).status === 200, 'hosted off')
      return `a member's try: ${r.status}`
    })
    await check(`${label}: the trial codes 10 documents and shows each value with its quote, its page and the check; planted quotes are marked`, async () => {
      await pg.reload()
      await pg.getByRole('button', { name: /Run a trial on 10/ }).click()
      await pg.waitForFunction(() => /Trial done/.test(document.querySelector('.job-head .job-state')?.textContent ?? ''), null, { timeout: 60_000 })
      await pg.waitForSelector('.job-grid tbody tr')
      const rows = await pg.locator('.job-grid tbody tr').count()
      assert(rows === 10, `${rows} rows`)
      const planted = new Set((await dev('/__dev/batch')).planted.filter((x) => x.retry).map((x) => x.title))
      const docs = await pg.locator('.job-grid tbody tr').evaluateAll((trs) => trs.map((tr) => ({ doc: tr.querySelector('th')?.firstChild?.textContent?.trim(), first: tr.querySelector('td .job-check')?.textContent ?? '', quote: tr.querySelector('td .job-quote')?.textContent ?? '' })))
      for (const r of docs) {
        if (planted.has(r.doc)) assert(/Quote not found: not checked/.test(r.first), `${r.doc}: ${r.first}`)
        else assert(/Quote found/.test(r.first) && r.quote.length > 10, `${r.doc}: ${r.first}`)
      }
      assert((await pg.locator('.job-start').innerText()).includes('Start the whole job'), 'no way to start the whole job')
      await shot('trial-table')
      return `10 rows; ${[...planted].filter((t) => docs.some((r) => r.doc === t)).length} planted quote(s) in the trial, marked`
    })
    await check(`${label}: only the owner may start the whole job; it needs the budget confirmed; pause, resume, done; the table is in Data, marked machine-coded`, async () => {
      await dev('/__dev/role?to=member')
      await pg.reload()
      await pg.waitForSelector('.job-start')
      assert(/Only the project’s owner can start the whole job/.test(await pg.locator('.job-start').innerText()), 'a member sees a start button')
      const r = await post('/api/jobs/start', { job, budget: 1_000_000, confirm: true })
      assert(r.status === 403, `a member's start: ${r.status}`)
      await dev('/__dev/role?to=owner')
      await dev('/__dev/batch?delay=250')
      await pg.reload()
      await pg.waitForSelector('.job-start .job-budget input')
      const words = (await pg.locator('.job-start').innerText()).replace(/\s+/g, ' ')
      assert(!/\btokens?\b/i.test(words) && /of a week of this project’s use/.test(words), `the budget is not in a person's units: ${words.slice(0, 400)}`)
      const go = pg.getByRole('button', { name: 'Start the whole job' })
      assert(await go.isDisabled(), 'started without the budget confirmed')
      await pg.locator('.job-start .job-consent input').check()
      await go.click()
      await pg.waitForFunction(() => /Running/.test(document.querySelector('.job-head .job-state')?.textContent ?? ''), null, { timeout: 20_000 })
      await pg.waitForFunction(() => /left/.test(document.querySelector('.job-counts')?.textContent ?? ''), null, { timeout: 20_000 }).catch(() => {})
      await shot('job-running')
      await pg.goto(`${d.url}#/jobs`)
      await pg.waitForSelector('.job-card[data-state=running]')
      await shot('jobs-list-running')
      await pg.locator('.job-card a').first().click()
      await pg.getByRole('button', { name: 'Pause' }).click()
      await pg.waitForFunction(() => /Paused/.test(document.querySelector('.job-head .job-state')?.textContent ?? ''), null, { timeout: 10_000 })
      await pg.waitForTimeout(4000)
      const a = await pg.locator('.job-counts').innerText()
      await pg.waitForTimeout(3500)
      const b2 = await pg.locator('.job-counts').innerText()
      assert(a === b2, `still counting while paused: ${a} / ${b2}`)
      await pg.getByRole('button', { name: 'Resume' }).click()
      await pg.waitForFunction(() => /Done/.test(document.querySelector('.job-head .job-state')?.textContent ?? ''), null, { timeout: 60_000 })
      const done = await pg.locator('.job-counts').innerText()
      assert(/30 of 30/.test(done), done)
      assert((await dev('/__dev/batch')).maxInflight === 1, 'more than one batch request at a time')
      await shot('job-done')
      await pg.goto(`${d.url}#/data`)
      await pg.waitForSelector('.data-tables')
      const row = (await pg.locator('.data-tables tr', { hasText: 'decisions' }).innerText()).replace(/\s+/g, ' ')
      assert(/Machine-coded/.test(row) && /30/.test(row) && /A job Ola ran/.test(row), row)
      await shot('data-machine-coded')
      return `paused at "${a}", done: ${done}; Data: ${row.slice(0, 90)}`
    })
    await check(`${label}: no sideways scroll at 390 px on Jobs and a job's rows`, async () => {
      const m = await b.newContext({ viewport: { width: 390, height: 844 } })
      const mp = await m.newPage()
      const widths = []
      for (const h of ['#/jobs', `#/jobs/${job}`]) {
        await mp.goto(`${d.url}${h}`)
        await mp.waitForSelector(h === '#/jobs' ? '.job-card' : '.job-grid')
        widths.push(await mp.evaluate(() => document.documentElement.scrollWidth))
      }
      if (SHOTS) await mp.screenshot({ path: path.join(SHOTS, `${label}-job-390.png`), fullPage: true })
      await m.close()
      assert(widths.every((w) => w <= 390), `page widths ${widths.join(', ')}`)
      return `widths ${widths.join(', ')}`
    })
  } finally {
    await c.close()
    await b.close()
    await d.stop()
  }
}
if (want('jobs')) {
  const { webkit } = await import('playwright')
  console.log('\nBatch jobs, the page (the front desk’s jobs code, ola-batch, the gateway’s batch lane, the scripted model):')
  await Promise.all([jobsChecks(chromium, 'jobs-chromium'), ...(QUICK ? [] : [jobsChecks(webkit, 'jobs-webkit')])]) // side by side: each has its own stand-in server (OLA-595)
}

// ---------------------------------------------------------------- Compare with Claude
// README, "Compare with Claude". The page against server/compare-standin.mjs (the front desk's routes
// and replies, a canned copy and result; the sealed VMs are frontdesk/check.mjs's), in Chromium and
// WebKit: the action under a finished reply, the made-up copy shown before it goes, the side-by-side
// and the line it leaves, a held copy with what may be the person's, the real task just this once
// with its consent text, the Settings switches, a member with nothing that sends, the Quality page,
// 390 px, and none of our own words (twin, eval, judge) on any of it.
async function compareChecks(engine, label) {
  const b = await engine.launch()
  const d = await startDev(['--fake-model'])
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } })
  const pg = await c.newPage()
  pg.on('request', (r) => {
    const u = r.url()
    if (!u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== d.origin) foreign.add(u)
  })
  const shot = async (name, el = null) => SHOTS && (await pg.waitForTimeout(350), el ? await el.screenshot({ path: path.join(SHOTS, `${label}-${name}.png`) }) : await pg.screenshot({ path: path.join(SHOTS, `${label}-${name}.png`), fullPage: false }))
  const dev = (p, method = 'POST') => pg.evaluate(([p, method]) => fetch(p, { method }).then((r) => r.json()), [p, method])
  const post = (p, body) => pg.evaluate(([p, body]) => fetch(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.status), [p, body])
  const sheet = () => pg.locator('dialog.compare-sheet[open]')
  const ours = /\b(twin|twins|eval|evals|judge|judged)\b/i
  const openDrawer = async () => {
    await openConversation(pg, d.url)
    await pg.waitForTimeout(300)
  }
  const askAndWait = async (text) => {
    await pg.fill('#ask-input', text)
    await pg.press('#ask-input', 'Enter')
    await waitDone(pg)
  }
  try {
    await openDrawer()
    await askAndWait('How many rows does survey.csv have?')
    await check(`${label}: under a finished reply the owner sees "Compare with Claude"; it offers a made-up copy first, and nothing of theirs leaves`, async () => {
      const btn = lastTurn(pg).getByRole('button', { name: 'Compare with Claude' })
      await btn.waitFor({ timeout: 10_000 })
      await btn.click()
      await sheet().waitFor()
      const t = (await sheet().innerText()).replace(/\s+/g, ' ')
      assert(/Ola makes a made-up copy of this task/.test(t) && /Nothing of yours leaves this machine\./.test(t) && /Make a made-up copy/.test(t) && /Just this once: the real task/.test(t), t)
      assert(!/Send the real task/.test(t), 'the real task offered with the switch off')
      return 'offered'
    })
    await check(`${label}: the made-up copy is shown before it goes (request, files, what a right result must have); Send it to Claude; both results side by side`, async () => {
      await sheet().getByRole('button', { name: 'Make a made-up copy' }).click()
      await sheet().getByRole('button', { name: 'Send it to Claude' }).waitFor({ timeout: 15_000 })
      const t = (await sheet().innerText()).replace(/\s+/g, ' ')
      assert(/Here is the made-up copy\. Nothing of yours is in it\./.test(t) && /Remove the repeated rows from data\.csv/.test(t) && /data\.csv/.test(t) && /What a right result must have/i.test(t) && /A file named clean\.csv/.test(t), t)
      await shot('compare-copy', sheet())
      await sheet().getByRole('button', { name: 'Send it to Claude' }).click()
      await sheet().locator('.compare-sides').waitFor({ timeout: 20_000 })
      const r = (await sheet().innerText()).replace(/\s+/g, ' ')
      assert(/Claude did better: Claude removed the repeated rows into clean\.csv/.test(r) && /This was a made-up copy of your task\. Nothing of yours left this machine\./.test(r), r)
      assert((await sheet().locator('.compare-side').count()) === 2 && /0 of 4 right/.test(r) && /4 of 4 right/.test(r), r)
      assert(!ours.test(r), `our own words on the page: ${r.match(ours)}`)
      await shot('compare-side-by-side', sheet())
      return 'side by side'
    })
    await check(`${label}: closed, the reply keeps one line, "How did Ola do?", which opens the side-by-side again`, async () => {
      await sheet().getByRole('button', { name: 'Close' }).last().click()
      const line = lastTurn(pg).locator('.compare-line')
      await line.locator('.compare-q').waitFor({ timeout: 8000 })
      const t = (await line.innerText()).replace(/\s+/g, ' ')
      assert(/^How did Ola do\? Claude did better: Claude removed the repeated rows into clean\.csv and said how many; Ola only counted the rows\.$/.test(t.trim()), t)
      await shot('compare-line', pg.locator('.drawer'))
      await line.getByRole('button').click()
      await sheet().locator('.compare-sides').waitFor()
      await sheet().getByRole('button', { name: 'Close' }).last().click()
      return t
    })
    await check(`${label}: a copy that may still hold something of the person's is held: they read what, and "Don’t send" keeps it here`, async () => {
      await fresh(pg)
      await askAndWait('How many rows does survey.csv have, again?')
      await dev('/__dev/compare?held=1')
      await lastTurn(pg).getByRole('button', { name: 'Compare with Claude' }).click()
      await sheet().getByRole('button', { name: 'Make a made-up copy' }).click()
      await sheet().getByRole('button', { name: 'Send it anyway' }).waitFor({ timeout: 15_000 })
      const t = (await sheet().innerText()).replace(/\s+/g, ' ')
      assert(/This made-up copy may still hold something of yours\. Read it before it goes\./.test(t) && /a word from your files: thaw/.test(t), t)
      await shot('compare-held', sheet())
      await sheet().getByRole('button', { name: 'Don’t send' }).click()
      await sheet().getByText('Not sent. It stays on this machine.').waitFor()
      await sheet().getByRole('button', { name: 'Close' }).click()
      return 'held, not sent'
    })
    await check(`${label}: the real task "Just this once" shows the consent text word for word first, then runs, and says it was the real task`, async () => {
      await fresh(pg)
      await askAndWait('Count survey.csv once more.')
      await lastTurn(pg).getByRole('button', { name: 'Compare with Claude' }).click()
      await sheet().getByRole('button', { name: 'Just this once: the real task' }).click()
      const t = (await sheet().locator('.compare-once').innerText()).replace(/\s+/g, ' ')
      assert(t.includes('Let Claude redo finished work in this project so we can compare. Your request and the files Ola read for it go to Anthropic. So do Ola’s answer and the files it wrote. Off unless you turn it on. Every time is shown here.') && /The switch in Settings stays off/.test(t), t)
      await shot('compare-once', sheet())
      await sheet().getByRole('button', { name: 'Send it this once' }).click()
      await sheet().locator('.compare-sides').waitFor({ timeout: 20_000 })
      assert(/This was your real task, sent to Claude with your yes\. Your files were not changed\./.test(await sheet().innerText()), 'real-task note')
      await sheet().getByRole('button', { name: 'Close' }).last().click()
      return 'sent once'
    })
    // OLA-131: on a phone, "Send it this once" was refused and the reason sat at the top of the
    // sheet, out of sight: the tap seemed to do nothing. A refusal is said under the buttons, in view.
    await check(`${label}: on a phone, a refused "Send it this once" says why in plain words, in view, beside the buttons; the next try goes`, async () => {
      const phone = await b.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true })
      const mp = await phone.newPage()
      try {
        await openConversation(mp, d.url)
        await mp.fill('#ask-input', 'Count survey.csv a third time.')
        await mp.press('#ask-input', 'Enter')
        await waitDone(mp)
        await lastTurn(mp).getByRole('button', { name: 'Compare with Claude' }).tap()
        const sh = mp.locator('dialog.compare-sheet[open]')
        await sh.getByRole('button', { name: 'Just this once: the real task' }).tap()
        await mp.evaluate(() => fetch('/__dev/compare?refuse=1', { method: 'POST' }))
        await sh.getByRole('button', { name: 'Send it this once' }).tap()
        const problem = sh.locator('.problem')
        await problem.waitFor({ timeout: 10_000 })
        const said = await problem.locator('p').first().innerText()
        const inView = await problem.evaluate((el) => {
          const r = el.getBoundingClientRect()
          return r.top >= 0 && r.bottom <= innerHeight
        })
        const after = await sh.evaluate((el) => {
          const p = el.querySelector('.problem')
          const btn = [...el.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Send it this once')
          return !!(p && btn && btn.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING)
        })
        assert(said === 'Ola could not read this conversation just now, so nothing was sent. Try again in a moment.', `said: ${said}`)
        assert(inView && after, `in view: ${inView}, under the buttons: ${after}`)
        if (SHOTS) await mp.screenshot({ path: path.join(SHOTS, `${label}-compare-refused-phone.png`) })
        await sh.getByRole('button', { name: 'Send it this once' }).tap()
        await sh.locator('.compare-sides').waitFor({ timeout: 20_000 })
        return 'refused: said in view; again: sent'
      } finally {
        await phone.close()
      }
    })
    await check(`${label}: Settings: "Compare the real task" is off, turns on only after its consent text, off again; "A few each day, on their own" with a daily number and a budget`, async () => {
      await pg.goto(`${d.url}#/settings`)
      const sw = pg.getByRole('switch', { name: 'Compare the real task' })
      await sw.waitFor()
      assert((await sw.getAttribute('aria-checked')) === 'false', 'on by default')
      await sw.click()
      const consent = pg.locator('.compare-setting .compare-once')
      await consent.waitFor()
      assert((await consent.innerText()).replace(/\s+/g, ' ').includes('Let Claude redo finished work in this project so we can compare. Your request and the files Ola read for it go to Anthropic. So do Ola’s answer and the files it wrote.'), await consent.innerText())
      assert((await post('/api/compare/settings', { real: true })) === 400, 'turned on without consent')
      await consent.getByRole('button', { name: 'Turn it on' }).click()
      await pg.waitForFunction(() => document.querySelector('[role=switch][aria-labelledby=compare-real]')?.getAttribute('aria-checked') === 'true')
      assert(/Real tasks sent to Claude/i.test(await pg.locator('.compare-setting').innerText()), 'the real task sent once is not shown in Settings')
      await pg.locator('.compare-setting label', { hasText: 'A few each day, on their own' }).click()
      await pg.locator('#compare-per-day').waitFor()
      await shot('compare-settings', pg.locator('.compare-setting'))
      await sw.click()
      await pg.waitForFunction(() => document.querySelector('[role=switch][aria-labelledby=compare-real]')?.getAttribute('aria-checked') === 'false')
      const t = await pg.locator('.compare-setting').innerText()
      assert(!ours.test(t), `our own words in Settings: ${t.match(ours)}`)
      return 'on with consent, off again'
    })
    await check(`${label}: the Quality page (admins): win, tie and loss by kind and model, why Ola lost, the cost, the list; no sideways scroll at 390 px`, async () => {
      await pg.goto(`${d.url}#/quality`)
      await pg.locator('.quality-table').first().waitFor()
      const t = (await pg.locator('.quality').innerText()).replace(/\s+/g, ' ')
      assert(/Compared/.test(t) && /By kind of work/.test(t) && /clean/.test(t) && /By model/.test(t) && /Why Ola lost/.test(t) && /stopped_early/.test(t) && /Remove the repeated rows from data\.csv/.test(t) && /made-up copy/.test(t), t.slice(0, 600))
      assert(!/\b(twin|eval|judge)\b/i.test(t), `our own words: ${t.match(/\b(twin|eval|judge)\b/i)}`)
      await shot('quality')
      await pg.setViewportSize({ width: 390, height: 844 })
      await pg.waitForTimeout(300)
      const wide = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      await shot('quality-390')
      await pg.setViewportSize({ width: 1440, height: 900 })
      assert(wide <= 0, `${wide} px sideways`)
      return 'quality'
    })
    await check(`${label}: at 390 px the side-by-side stacks, with no sideways scroll`, async () => {
      await pg.setViewportSize({ width: 390, height: 844 })
      await openDrawer()
      await askAndWait('How many rows, at phone width?')
      await lastTurn(pg).getByRole('button', { name: 'Compare with Claude' }).click()
      await sheet().getByRole('button', { name: 'Make a made-up copy' }).click()
      await sheet().getByRole('button', { name: 'Send it to Claude' }).click({ timeout: 15_000 })
      await sheet().locator('.compare-sides').waitFor({ timeout: 20_000 })
      const cols = await sheet().locator('.compare-sides').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
      const wide = await sheet().evaluate((el) => el.scrollWidth - el.clientWidth)
      await shot('compare-390', sheet())
      await sheet().getByRole('button', { name: 'Close' }).last().click()
      await pg.setViewportSize({ width: 1440, height: 900 })
      assert(cols === 1 && wide <= 0, `${cols} columns, ${wide} px sideways`)
      return 'one column'
    })
    await check(`${label}: a member sees no "Compare with Claude", no line, no setting and no Quality page, and the routes refuse them`, async () => {
      await dev('/__dev/role?to=member')
      await pg.goto('about:blank') // a fresh load: the page reads who it is again
      await openDrawer()
      await fresh(pg)
      await askAndWait('How many rows, as a member?')
      await pg.waitForTimeout(800)
      assert(!(await pg.locator('.drawer').getByRole('button', { name: 'Compare with Claude' }).count()) && !(await pg.locator('.compare-line').count()), 'a member sees the compare action')
      assert(!(await pg.getByRole('link', { name: 'Quality' }).count()), 'a member sees Quality')
      await pg.goto(`${d.url}#/settings`)
      await pg.waitForSelector('#settings-title')
      await pg.waitForTimeout(500)
      assert(!(await pg.locator('.compare-setting').count()), 'a member sees the compare setting')
      const st = await post('/api/compare/start', { conversation: 'ses_x', message: 'msg_x', mode: 'twin' })
      const q = await pg.evaluate(() => fetch('/api/quality').then((r) => r.status))
      await dev('/__dev/role?to=owner')
      assert(st === 403 && q === 404, `start ${st}, quality ${q}`)
      return 'nothing that sends'
    })
  } finally {
    await c.close()
    await b.close()
    await d.stop()
  }
}
if (want('compare')) {
  const { webkit } = await import('playwright')
  console.log('\nCompare with Claude, the page (the front desk’s routes, stood in):')
  await Promise.all([compareChecks(chromium, 'compare-chromium'), ...(QUICK ? [] : [compareChecks(webkit, 'compare-webkit')])]) // side by side: each has its own stand-in server (OLA-595)
}

// ---------------------------------------------------------------- slash commands and reactions
// README, "Slash commands and reactions (all surfaces)". The page against the stand-ins (Claude's
// and the hosted model's, with the real opencode and gateway and the scripted models), in Chromium
// and WebKit. A watcher in the page records any text with a raw marker the moment it appears.
const unit = spawnSync(process.execPath, ['--test', 'test/commands.test.ts', 'test/conversation.test.ts', 'test/publishask.test.mjs', 'test/composer.test.ts'], { cwd: HERE, encoding: 'utf8' })
ok('the command and reaction parsers, the conversation reducer, the switch rule, the publish question and the composer\'s button per state (test/commands.test.ts, test/conversation.test.ts, test/publishask.test.mjs, test/composer.test.ts)', unit.status === 0, (/(?:#|ℹ) pass (\d+)/.exec(unit.stdout)?.[1] ?? '?') + ' tests' + (unit.status === 0 ? '' : `: ${unit.stdout.split('\n').filter((l) => /not ok|Error/.test(l)).slice(0, 3).join(' | ')}`))

// ---------------------------------------------------------------- the cards, described once (OLA-325)
// server/cards.mjs describes every question card and publish yes once; the Mac and iPhone apps run
// the same file (OlaKit CardsTests renders the same fixtures). Here: the description's lines per
// fixture (test/cards.test.mjs), then the web app's own card components draw every fixture on one
// page (test/cards/), in Chromium and WebKit, and each card must show every line, in order, with no
// command and no marker. The Mac's own publish (Ola working on the Mac) is not a web card.
if (want('cards')) {
  const cardUnit = spawnSync(process.execPath, ['--test', 'test/cards.test.mjs'], { cwd: HERE, encoding: 'utf8' })
  ok('the cards’ description: every fixture’s lines, typed words answer every question card (test/cards.test.mjs)', cardUnit.status === 0, (/(?:#|ℹ) pass (\d+)/.exec(cardUnit.stdout)?.[1] ?? '?') + ' tests' + (cardUnit.status === 0 ? '' : `: ${cardUnit.stdout.split('\n').filter((l) => /not ok|Error/.test(l)).slice(0, 3).join(' | ')}`))
  const appsCopy = spawnSync(process.execPath, [path.join(HERE, '../apple/tools/cards-js.mjs'), '--check'], { encoding: 'utf8' })
  ok('the Mac and iPhone apps carry this very module (apple/tools/cards-js.mjs --check: OlaKit CardsJS.swift is what cards.mjs makes)', appsCopy.status === 0, (appsCopy.stdout || appsCopy.stderr).trim())
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ola-cards-'))
  const b = spawnSync(path.join(HERE, 'node_modules/.bin/vite'), ['build', 'test/cards', '--config', 'vite.config.ts', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { cwd: HERE, encoding: 'utf8' })
  const { cards } = JSON.parse(fs.readFileSync(path.join(HERE, 'test/cards.fixtures.json'), 'utf8'))
  for (const [engine, label] of [[chromium, 'Chromium'], ...(QUICK ? [] : [[webkit, 'WebKit']])]) {
    await check(`${label}: every card fixture drawn by the web app shows the description’s lines in order, no command, no marker (OLA-325)`, async () => {
      assert(b.status === 0, `the cards page did not build: ${(b.stderr || b.stdout).slice(0, 200)}`)
      const br = await engine.launch()
      try {
        const pg = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage()
        await pg.route('http://cards.test/**', (r) => {
          const pathname = new URL(r.request().url()).pathname
          if (pathname === '/cards.fixtures.json') return r.fulfill({ status: 200, body: fs.readFileSync(path.join(HERE, 'test/cards.fixtures.json')), contentType: 'application/json' })
          const p = path.join(out, pathname.replace(/^\/$/, '/index.html'))
          if (!p.startsWith(out) || !fs.existsSync(p)) return r.fulfill({ status: 404, body: '' })
          r.fulfill({ status: 200, body: fs.readFileSync(p), contentType: p.endsWith('.js') ? 'text/javascript' : p.endsWith('.css') ? 'text/css' : 'text/html' })
        })
        await pg.goto('http://cards.test/')
        await pg.locator('section.fixture').first().waitFor({ timeout: 15_000 })
        let drawn = 0
        for (const c of cards) {
          if (c.permission && publishCard(c.permission.action, c.permission.resources, c.ctx ?? {})?.runtime === 'local') continue
          const sec = pg.locator(`section.fixture[data-card="${c.name.replace(/"/g, '\\"')}"]`)
          if (/^publish/.test(c.name)) await sec.locator('.publish-files li').first().waitFor({ timeout: 10_000 })
          const text = (await sec.innerText()).replace(/\s+/g, ' ').trim()
          if (!c.lines.length) {
            assert(text === '', `${c.name}: a card was drawn: ${text.slice(0, 80)}`)
            continue
          }
          let at = 0
          for (const l of c.lines) {
            const i = text.indexOf(l.replace(/\s+/g, ' '), at)
            assert(i >= 0, `${c.name}: "${l}" is not on the card after "${text.slice(Math.max(0, at - 40), at)}"`)
            at = i + l.length
          }
          assert(!/ola-publish|--files|\[\[ola/.test(text), `${c.name}: a command or a marker on the card: ${text.slice(0, 120)}`)
          drawn++
        }
        return `${drawn} cards`
      } finally {
        await br.close()
      }
    })
  }
  fs.rmSync(out, { recursive: true, force: true })
}
async function commandChecks(engine, label) {
  const b = await engine.launch()
  const d = await startDev(['--fake-model'])
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } })
  // Every text node the page ever shows is looked at as it appears: a raw marker anywhere is a failure.
  await c.addInitScript(() => {
    window.__rawMarkers = []
    const look = (n) => {
      const t = n.nodeType === 3 ? n.textContent : n.innerText ?? n.textContent
      if (t && t.includes('[[ola:')) window.__rawMarkers.push(t.slice(0, 120))
    }
    new MutationObserver((ms) => ms.forEach((m) => (m.type === 'characterData' ? look(m.target) : m.addedNodes.forEach(look)))).observe(document, { subtree: true, childList: true, characterData: true })
  })
  const pg = await c.newPage()
  pg.on('request', (r) => {
    const u = r.url()
    if (!u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== d.origin) foreign.add(u)
  })
  const shot = async (name, page = pg) => SHOTS && (await page.waitForTimeout(450), await page.screenshot({ path: path.join(SHOTS, `${label}-${name}.png`), fullPage: false }))
  const dev = (p, method = 'GET') => pg.evaluate(([p, method]) => fetch(p, { method }).then((r) => r.json()), [p, method])
  const turns = () => pg.locator('.drawer .turn:not([data-old])').count()
  const rawBefore = []
  const chip = () => lastTurn(pg).locator('.said-you .reaction')
  const reactionOf = () => chip().getAttribute('data-reaction', { timeout: 2000 }).catch(() => null)
  const type = async (text) => {
    await pg.fill('#ask-input', text)
  }
  const enter = () => pg.press('#ask-input', 'Enter')
  const ask = async (text) => (await type(text), await enter())
  const openDrawer = async () => {
    await pg.goto(`${d.url}#/`)
    await pg.waitForSelector('.drawer.open #ask-input, .thing')
    await askOla(pg)
    await pg.waitForTimeout(300)
  }
  const freshHere = () => fresh(pg)
  try {
    await check(`${label}: the app icon: the page names the favicon, the touch icon and the manifest on its own origin, and each loads with its type`, async () => {
      await pg.goto(d.url)
      await pg.waitForSelector('.drawer.open #ask-input, .thing')
      const got = await pg.evaluate(async () => {
        const links = [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')].map((l) => l.href)
        const manifest = links.find((h) => h.endsWith('.webmanifest'))
        const icons = manifest ? (await (await fetch(manifest)).json()).icons.map((i) => new URL(i.src, manifest).href) : []
        const all = [...links, ...icons, new URL('/favicon.ico', location.href).href]
        return Promise.all(all.map(async (h) => {
          const r = await fetch(h)
          return { path: new URL(h).pathname, same: new URL(h).origin === location.origin, status: r.status, type: (r.headers.get('content-type') ?? '').split(';')[0] }
        }))
      })
      const want = { '/favicon.svg': 'image/svg+xml', '/favicon-32.png': 'image/png', '/favicon-16.png': 'image/png', '/apple-touch-icon.png': 'image/png', '/manifest.webmanifest': 'application/manifest+json', '/icon-192.png': 'image/png', '/icon-512.png': 'image/png', '/favicon.ico': 'image/x-icon' }
      const bad = got.filter((g) => !g.same || g.status !== 200 || want[g.path] !== g.type)
      const missing = Object.keys(want).filter((p) => !got.some((g) => g.path === p))
      assert(!bad.length && !missing.length, `bad ${JSON.stringify(bad)}; missing ${missing}`)
      return `${got.length} files`
    })
    await check(`${label}: "/" shows the commands with a line each; arrows and Return choose; a word that matches none says so`, async () => {
      await openDrawer()
      await type('/')
      const names = await pg.locator('.command-menu .command-name').allInnerTexts()
      const lines = await pg.locator('.command-menu .command-summary').allInnerTexts()
      assert(JSON.stringify(names) === JSON.stringify(['/claude', '/ola', '/hosted', '/stop', '/files', '/help', '/search', '/design', '/app', '/sound', '/chart', '/excel', '/report', '/quotes', '/publish', '/ai']) && lines.every((l) => l.length >= 4), `menu: ${names} / ${lines}`)
      await pg.press('#ask-input', 'ArrowDown')
      const active = await pg.locator('.command-menu li[aria-selected="true"] .command-name').innerText()
      assert(active === '/ola', `after ArrowDown: ${active}`)
      await shot('command-menu')
      await enter()
      const draft = await pg.inputValue('#ask-input')
      assert(draft === '/ola ', `Return on /ola wrote: "${draft}"`)
      await type('/he')
      assert(JSON.stringify(await pg.locator('.command-menu .command-name').allInnerTexts()) === '["/help"]', 'typing /he does not narrow to /help')
      await type('/zz')
      assert(await pg.locator('.command-menu .command-none', { hasText: 'No such command' }).isVisible(), 'no "No such command" while typing /zz')
      await pg.locator('#ask-input').press('Escape')
      assert((await pg.locator('.command-menu').count()) === 0 && (await pg.locator('.drawer.open').count()) === 1, 'Escape did not put the menu away, or closed the drawer')
    })
    await check(`${label}: an unknown command is not sent: "No such command", the text left in place`, async () => {
      const before = await turns()
      await ask('/frobnicate the survey')
      await pg.waitForTimeout(400)
      const note = await pg.locator('.command-note').innerText()
      assert(/No such command/.test(note) && (await pg.inputValue('#ask-input')) === '/frobnicate the survey' && (await turns()) === before, `note: ${note}`)
    })
    await check(`${label}: /help lists the commands in the conversation, and nothing is sent`, async () => {
      await type('/help')
      await enter() // Return on an exact command in the menu runs it
      await pg.locator('.command-help').waitFor()
      const rows = await pg.locator('.command-help dt').allInnerTexts()
      assert(rows.length === 16 && (await turns()) === 0 && (await pg.inputValue('#ask-input')) === '', `help rows ${rows.length}, turns ${await turns()}`)
      await shot('command-help')
    })
    await check(`${label}: /claude as the owner with the switch off: one request through the one-time path, the command not in the request, marked Claude; the switch stays off`, async () => {
      const before = (await dev('/__dev/role?to=owner', 'POST')).claudeOnce
      await ask('/claude write slash-claude.txt saying hi')
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 1)
      await waitDone(pg)
      const req = await lastTurn(pg).locator('.request').innerText()
      const mark = await lastTurn(pg).locator('.said-you .engine-mark').innerText()
      const who = ((await lastTurn(pg).locator('.said-ola .who').count()) ? await lastTurn(pg).locator('.said-ola .who').innerText() : 'Ola').replace(/\s+/g, ' ').trim()
      const after = (await dev('/__dev/role?to=owner', 'POST')).claudeOnce
      const info = await dev('/api/claude')
      const files = await dev('/api/files')
      assert(req === 'write slash-claude.txt saying hi' && mark === 'Claude' && who === 'Claude, outside this machine', `request "${req}", mark ${mark}, who ${who}`)
      assert(after === before + 1 && info.enabled === false && files.files.some((f) => f.path === 'slash-claude.txt'), `one-time runs ${before} -> ${after}, switch ${info.enabled}`)
      assert((await reactionOf()) === 'done', `reaction ${await reactionOf()}`)
      await shot('claude-once')
      return 'one claude_once run; switch off; ✅'
    })
    await check(`${label}: /claude with no text runs the previous request again with Claude`, async () => {
      const before = (await dev('/__dev/role?to=owner', 'POST')).claudeOnce
      await type('/claude')
      await enter()
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 2)
      await waitDone(pg)
      const req = await lastTurn(pg).locator('.request').innerText()
      assert(req === 'write slash-claude.txt saying hi' && (await dev('/__dev/role?to=owner', 'POST')).claudeOnce === before + 1, `rerun: ${req}`)
    })
    await check(`${label}: /claude as a member with the switch off: nothing is sent; one sentence says the owner can turn it on`, async () => {
      await dev('/__dev/role?to=member', 'POST')
      await openDrawer()
      const before = await turns()
      await ask('/claude write member.txt saying no')
      await pg.waitForTimeout(500)
      const note = await pg.locator('.command-note').innerText()
      const runs = (await dev('/__dev/role?to=owner', 'POST')).claudeOnce
      await shot('claude-member')
      assert(/owner can turn it on/.test(note) && (await turns()) === before && (await pg.inputValue('#ask-input')) === '/claude write member.txt saying no', `member: ${note}`)
      assert(!(await dev('/api/files')).files.some((f) => f.path === 'member.txt'), `the member's request ran (${runs} one-time runs)`)
      await openDrawer() // the owner again
    })
    await check(`${label}: /hosted as the owner with the switch off: one request with the hosted model, marked, the switch stays off`, async () => {
      await freshHere()
      await ask('/hosted Count the rows in survey.csv')
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 1)
      await waitDone(pg)
      const mark = await lastTurn(pg).locator('.said-you .engine-mark').innerText()
      const req = await lastTurn(pg).locator('.request').innerText()
      let h
      for (let i = 0; i < 20 && (h = await dev('/__dev/hosted')).running; i++) await pg.waitForTimeout(500)
      assert(mark === 'Hosted open model' && req === 'Count the rows in survey.csv' && h.enabled === false && JSON.stringify(h.grants) === '{}', `hosted: ${mark} / ${req} / ${JSON.stringify(h)}`)
    })
    await check(`${label}: /ola sends this one request to Ola's own model, without the command`, async () => {
      await ask('/ola say hi on one line')
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 2)
      await waitDone(pg)
      const who = ((await lastTurn(pg).locator('.said-ola .who').count()) ? await lastTurn(pg).locator('.said-ola .who').innerText() : 'Ola').trim()
      const req = await lastTurn(pg).locator('.request').innerText()
      assert(who === 'Ola' && req === 'say hi on one line', `${who} / ${req}`)
    })
    await check(`${label}: a marker on the same line as text is not a reaction: the text shows without it, and ✅`, async () => {
      const answer = await lastTurn(pg).locator('.answer').last().innerText()
      assert(answer.trim() === 'Hello!' && (await reactionOf()) === 'done', `answer "${answer}", reaction ${await reactionOf()}`)
    })
    await check(`${label}: 👀 the moment a run starts, ✅ when it ends well without a marker`, async () => {
      await ask('slow 2x1500')
      await pg.waitForFunction(() => document.querySelector('.drawer .turn:last-child')?.dataset.status === 'working')
      await chip().waitFor({ timeout: 3000 })
      const during = await reactionOf()
      await shot('reaction-eyes')
      await waitDone(pg)
      assert(during === 'eyes' && (await reactionOf()) === 'done', `during ${during}, after ${await reactionOf()}`)
      await shot('reaction-done')
    })
    await check(`${label}: /stop stops the run, and the 👀 goes`, async () => {
      await ask('slow 6x1500')
      await pg.waitForFunction(() => document.querySelector('.drawer .turn:last-child')?.dataset.status === 'working')
      await chip().waitFor({ timeout: 3000 })
      await ask('/stop')
      await waitDone(pg, 20_000)
      assert((await lastTurn(pg).getAttribute('data-status')) === 'stopped' && (await chip().count()) === 0, `after /stop: ${await lastTurn(pg).getAttribute('data-status')}, chip ${await chip().count()}`)
    })
    await check(`${label}: a compliment gets 🙏 and no reply at all (Ola's model), and the reaction survives a reload`, async () => {
      await freshHere()
      await ask('Great job, thank you!')
      await waitDone(pg)
      const t = lastTurn(pg)
      assert((await reactionOf()) === 'thanks' && (await t.locator('.said-ola').count()) === 0, `reaction ${await reactionOf()}, reply blocks ${await t.locator('.said-ola').count()}`)
      await shot('reaction-thanks')
      rawBefore.push(...(await pg.evaluate(() => window.__rawMarkers)))
      await pg.reload()
      await pg.waitForSelector('.drawer.open #ask-input, .thing')
      await askOla(pg)
      // A reload comes back to the project's one conversation (OLA-311, OLA-598), this turn last.
      await settle(pg)
      assert(/Great job/.test(await lastTurn(pg).locator('.request').innerText()), 'after a reload another conversation is open')
      await pg.evaluate(() => document.querySelectorAll('.drawer .turn').forEach((el) => (el.dataset.old = '1')))
      await pg.waitForTimeout(300)
      assert((await reactionOf()) === 'thanks' && (await lastTurn(pg).locator('.said-ola').count()) === 0, `after a reload: ${await reactionOf()}`)
    })
    await check(`${label}: a compliment to Claude gets 🙏 and no reply too`, async () => {
      await ask('/claude Great job, thank you!')
      await pg.waitForFunction(() => document.querySelectorAll('.drawer .turn:not([data-old])').length === 1)
      await waitDone(pg)
      assert((await reactionOf()) === 'thanks' && (await lastTurn(pg).locator('.said-ola').count()) === 0, `Claude: ${await reactionOf()}`)
    })
    await check(`${label}: /files opens the files view`, async () => {
      await ask('/files')
      await pg.waitForFunction(() => location.hash.startsWith('#/files'))
      await pg.locator('#files-title').waitFor()
    })
    await check(`${label}: no raw marker was ever on the page`, async () => {
      const seen = [...rawBefore, ...(await pg.evaluate(() => window.__rawMarkers))]
      assert(seen.length === 0, `seen: ${JSON.stringify(seen.slice(0, 3))}`)
    })
    await check(`${label}: at 390 px the menu and the reactions fit: no sideways scroll, no text under 15 px`, async () => {
      const m = await b.newContext({ viewport: { width: 390, height: 844 } })
      const mp = await m.newPage()
      await mp.goto(`${d.url}#/`)
      // A phone opens the project on its conversation.
      await mp.waitForSelector('.drawer.open #ask-input')
      await mp.waitForTimeout(300)
      await mp.fill('#ask-input', 'Thank you, this is great')
      await mp.press('#ask-input', 'Enter')
      await mp.waitForFunction(() => document.querySelector('.drawer .turn:last-child')?.dataset.status === 'done', null, { timeout: 30_000 })
      await mp.fill('#ask-input', '/')
      const wide = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      const small = await mp.evaluate(() => [...document.querySelectorAll('.command-menu *, .reaction')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 15).map((e) => e.className))
      const chipIn = await mp.evaluate(() => {
        const r = document.querySelector('.reaction')?.getBoundingClientRect()
        const d = document.querySelector('.drawer')?.getBoundingClientRect()
        return !!r && !!d && r.right <= d.right && r.left >= d.left
      })
      await shot('phone-390', mp)
      await m.close()
      assert(wide <= 0 && small.length === 0 && chipIn, `sideways ${wide} px; small text in ${small.join(', ')}; chip inside ${chipIn}`)
    })
  } finally {
    await c.close()
    await b.close()
    await d.stop()
  }
}
if (want('commands')) {
  const { webkit } = await import('playwright')
  console.log('\nSlash commands and reactions (stand-in front desk, real opencode):')
  await Promise.all([commandChecks(chromium, 'chromium'), ...(QUICK ? [] : [commandChecks(webkit, 'webkit')])]) // side by side: each has its own stand-in server (OLA-595)
}

// ---------------------------------------------------------------- one real request
if (LIVE) {
  console.log('\nwith a real model (GLM-5.3-Flash on Together, through the gateway):')
  let live
  try {
    live = await startDev([])
  } catch (e) {
    ok('the live stack starts', false, String(e.message).split('\n')[0])
  }
  if (live) {
    const { ctx: lc, page: lp } = await newPage(live.origin)
    await check('a real request runs end to end in the drawer, in plain words', async () => {
      await lp.goto(live.url)
      await lp.waitForSelector('.drawer.open #ask-input, .thing')
      await send(lp, 'How many respondents are in survey.csv? Count them by running a short program, and say the number in one sentence.')
      // Under "Lots of permissions" nothing should ask; if it does, the check says yes once.
      const deadline = Date.now() + 240_000
      while (Date.now() < deadline) {
        const st = await lastTurn(lp).getAttribute('data-status').catch(() => null)
        if (st && ['done', 'failed', 'stopped'].includes(st)) break
        if (await lp.locator('dialog.approval[open]').count()) await lp.getByRole('button', { name: 'Yes, this once' }).click()
        await lp.waitForTimeout(500)
      }
      const st = await lastTurn(lp).getAttribute('data-status')
      const words = await stepWords(lp)
      const answer = (await lastTurn(lp).locator('.answer').allInnerTexts()).pop() ?? ''
      assert(st === 'done', `ended ${st}: ${await lastTurn(lp).innerText()}`)
      assert(words.length >= 1, 'no steps shown')
      assert(!words.join(' ').includes('/var/') && !words.join(' ').includes('/tmp'), `machine paths in the words: ${words}`)
      assert(answer.trim().length > 0, 'no answer')
      return `${words.length} steps: ${words.join(' / ')}; answer: ${answer.slice(0, 80)}`
    })
    await check('a real model: "Great job, thank you!" gets 🙏 and no reply (README, reactions)', async () => {
      await fresh(lp)
      await send(lp, 'Great job, thank you!')
      await waitDone(lp, 120_000)
      const r = await lastTurn(lp).locator('.said-you .reaction').getAttribute('data-reaction').catch(() => null)
      const reply = await lastTurn(lp).locator('.said-ola').count() ? await lastTurn(lp).locator('.said-ola').innerText() : ''
      if (SHOTS) await lp.screenshot({ path: path.join(SHOTS, 'live-thanks.png') })
      assert(r === 'thanks' && !reply && !(await lp.locator('.drawer').innerText()).includes('[[ola:'), `reaction ${r}; reply: ${reply.slice(0, 160)}`)
      return 'a 🙏 and nothing else'
    })
    await lc.close()
    await live.stop()
  }
}

await browser.close()
ok('no request left the origin', foreign.size === 0, [...foreign].slice(0, 3).join(' '))
const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length} of ${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
