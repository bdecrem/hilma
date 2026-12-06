#!/usr/bin/env node
// The judge for the "sheet" task: uses a model's spreadsheet the way a person does, with real clicks
// and keys, and prints one JSON line {"pass":n,"total":m,"checks":[{"name","pass"}]}.
//
//   node score.mjs <workFolder>
//
// Every behavior judged here is stated in ask.md, and only through the hooks it names: cells are
// [data-cell="A1"], the active cell has [data-active], the formula bar is [data-formula-bar], buttons
// are [data-action=...]. The page is opened over file:// in headless Chromium with every request that
// is not a file refused (the same rule as evals/bigmodels); a model's code never runs outside the page.
// Each check gets a fresh browser context (empty storage), so checks do not depend on each other; a
// check that throws, or hangs the page, fails alone. Notes on failures go to stderr. Shortcuts are
// pressed as ControlOrMeta (Cmd on the Studio) with lowercase letters, as a Mac sends them.
// The proofs (reference 41/41, empty folder, earlier apps, broken references): hidden/proof/proofs.sh.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => process.stderr.write(a.join(' ') + '\n')

// Playwright from the Ola web app, as evals/apps and evals/bigmodels use it.
function loadPlaywright() {
  for (const from of [path.resolve(HERE, '../../../../web/package.json'), path.join(HERE, 'package.json')]) {
    try { return createRequire(from)('playwright') } catch {}
  }
  return null
}

// The page: index.html; else the only html file; else index.html one folder down; else a name with "sheet".
function findPage(folder) {
  if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) return null
  const list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => !e.name.startsWith('.') && e.name !== 'node_modules') } catch { return [] } }
  const top = list(folder)
  const htmls = top.filter((e) => e.isFile() && /\.html?$/i.test(e.name)).map((e) => e.name)
  const idx = htmls.find((n) => /^index\.html?$/i.test(n))
  if (idx) return path.join(folder, idx)
  if (htmls.length === 1) return path.join(folder, htmls[0])
  for (const d of top.filter((e) => e.isDirectory())) {
    const f = list(path.join(folder, d.name)).find((e) => e.isFile() && /^index\.html?$/i.test(e.name))
    if (f) return path.join(folder, d.name, f.name)
  }
  const named = htmls.find((n) => /sheet|spread/i.test(n)) || htmls.sort()[0]
  return named ? path.join(folder, named) : null
}

// ---------- reading and matching ----------
// What a cell shows: its text, or its value if it is an input (or holds a visible one and no text).
const readCell = (el) => {
  if (el.matches('input, textarea')) return el.value
  const t = el.innerText || ''
  if (t.trim()) return t
  const i = el.querySelector('input, textarea')
  return i && i.offsetParent !== null ? i.value : t
}
const NUM = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i
function matches(got, want) {
  if (got === null || got === undefined) return false
  const g = String(got).trim()
  if (typeof want === 'number') return NUM.test(g) && Math.abs(Number(g) - want) <= 1e-9 * Math.max(1, Math.abs(want))
  if (want instanceof RegExp) return want.test(g)
  if (want === 'TRUE' || want === 'FALSE') return g.toUpperCase() === want
  return g === want
}
const formulaText = (s) => String(s ?? '').replace(/\s+/g, '').toUpperCase()
const show = (v) => JSON.stringify(v === undefined ? null : v)
const MOD = 'ControlOrMeta'

// The helpers a check uses. The first failed expectation is noted and makes the rest return false at
// once, so a page that fails a check does not wait out every expectation in it.
function sheet(page, notes) {
  const cell = (ref) => page.locator(`[data-cell="${ref}"]`).first()
  const settle = () => page.waitForTimeout(30)
  const S = {
    page, ok: true,
    fail(note) { if (S.ok) notes.push(note); S.ok = false; return false },
    async click(ref, { shift = false } = {}) { await cell(ref).click({ timeout: 4000, modifiers: shift ? ['Shift'] : [] }); await settle() },
    async dblclick(ref) { await cell(ref).dblclick({ timeout: 4000 }); await settle() },
    async type(text) { await page.keyboard.type(String(text)); await settle() },
    async press(key) { await page.keyboard.press(key); await settle() },
    // Click the cell, type, press Enter: how every value goes in.
    async put(ref, text) { await S.click(ref); await page.keyboard.type(String(text)); await page.keyboard.press('Enter'); await settle() },
    async putAll(pairs) { for (const [ref, text] of pairs) await S.put(ref, text) },
    async action(name) { await page.locator(`[data-action="${name}"]`).first().click({ timeout: 4000 }); await settle() },
    read: (ref) => cell(ref).evaluate(readCell, null, { timeout: 3000 }).catch(() => null),
    bar: () => page.locator('[data-formula-bar]').first().evaluate((el) => ('value' in el ? el.value : el.textContent), null, { timeout: 3000 }).catch(() => null),
    active: () => page.evaluate(() => {
      const a = [...document.querySelectorAll('[data-cell][data-active]')].filter((e) => e.getAttribute('data-active') !== 'false')
      return a.length === 1 ? a[0].getAttribute('data-cell') : a.length ? `${a.length} cells` : null
    }).catch(() => null),
    // Wait up to `ms` for what the reader returns to match; ms = 0 reads once.
    async poll(reader, ok, ms) {
      const end = Date.now() + ms
      let got
      for (;;) {
        got = await reader()
        if (ok(got)) return { pass: true, got }
        if (Date.now() >= end) return { pass: false, got }
        await sleep(40)
      }
    },
    async is(ref, want, ms = 1500) {
      if (!S.ok) return false
      const r = await S.poll(() => S.read(ref), (g) => matches(g, want), ms)
      return r.pass || S.fail(`${ref} shows ${show(r.got)}, want ${show(want instanceof RegExp ? String(want) : want)}`)
    },
    async all(pairs, ms) { for (const [ref, want] of pairs) if (!(await S.is(ref, want, ms))) return false; return true },
    async barIs(want, ms = 1500) {
      if (!S.ok) return false
      const r = await S.poll(S.bar, (g) => formulaText(g) === formulaText(want), ms)
      return r.pass || S.fail(`formula bar shows ${show(r.got)}, want ${show(want)}`)
    },
    async activeIs(ref, ms = 1500) {
      if (!S.ok) return false
      const r = await S.poll(S.active, (g) => g === ref, ms)
      return r.pass || S.fail(`active cell is ${show(r.got)}, want ${ref}`)
    },
  }
  return S
}

// ---------- the checks ----------
// Each: [group, name, fn(S), time limit in ms]. A check passes when fn finishes with S.ok still true.
const CHECKS = [
  // Entering and moving
  ['entering', 'the grid has every cell from A1 to Z100, and Z100 takes a value', async (S) => {
    const missing = await S.page.evaluate(() => {
      const have = new Set([...document.querySelectorAll('[data-cell]')].map((e) => e.getAttribute('data-cell')))
      const out = []
      for (let c = 0; c < 26; c++) for (let r = 1; r <= 100; r++) { const ref = String.fromCharCode(65 + c) + r; if (!have.has(ref)) out.push(ref) }
      return out
    })
    if (missing.length) return S.fail(`${missing.length} cells missing, first ${missing[0]}`)
    await S.put('Z100', '7')
    await S.is('Z100', 7)
  }],
  ['entering', 'Enter saves the cell and moves down one row', async (S) => {
    await S.put('A1', '42')
    await S.is('A1', 42)
    await S.activeIs('A2')
  }],
  ['entering', 'Tab saves the cell and moves right one column', async (S) => {
    await S.click('B2'); await S.type('x'); await S.press('Tab')
    await S.is('B2', 'x')
    await S.activeIs('C2')
  }],
  ['entering', 'the arrow keys move the active cell', async (S) => {
    await S.click('B2')
    await S.activeIs('B2')
    for (const [key, ref] of [['ArrowRight', 'C2'], ['ArrowDown', 'C3'], ['ArrowLeft', 'B3'], ['ArrowUp', 'B2']]) {
      if (!S.ok) break
      await S.press(key); await S.activeIs(ref)
    }
  }],
  ['entering', 'the formula bar shows the formula while the cell shows the result', async (S) => {
    await S.putAll([['A1', '3'], ['A2', '=A1*2']])
    await S.click('A2')
    await S.is('A2', 6); await S.barIs('=A1*2')
    await S.click('A1'); await S.barIs('3')
  }],
  ['entering', 'double-click edits what the cell holds, cursor at the end', async (S) => {
    await S.putAll([['A1', '12'], ['B1', '=A1*2']])
    await S.dblclick('A1'); await S.type('3'); await S.press('Enter')
    await S.is('A1', 123)
    if (!S.ok) return
    await S.dblclick('B1'); await S.type('+1'); await S.press('Enter')
    await S.is('B1', 247)
  }],
  ['entering', 'Escape cancels an edit, also after clicking elsewhere', async (S) => {
    await S.put('A1', '12')
    await S.click('A1'); await S.type('99'); await S.press('Escape')
    await S.is('A1', 12)
    await S.click('C5')
    await S.is('A1', 12, 300)
    await S.click('A1'); await S.barIs('12')
  }],
  ['entering', 'Delete clears the active cell and formulas see it empty', async (S) => {
    await S.putAll([['A1', '5'], ['B1', '=A1+1']])
    await S.is('B1', 6)
    await S.click('A1'); await S.press('Delete')
    await S.is('A1', ''); await S.is('B1', 1)
  }],

  // Formulas
  ['formulas', 'arithmetic: precedence, power, unary minus, parentheses', async (S) => {
    const cases = [['A1', '=2+3*4', 14], ['A2', '=(2+3)*4', 20], ['A3', '=10-4-3', 3], ['A4', '=2*3^2', 18], ['A5', '=8/4/2', 1], ['A6', '=-(3+2)*2', -10]]
    await S.putAll(cases.map(([r, f]) => [r, f]))
    await S.all(cases.map(([r, , v]) => [r, v]))
  }],
  ['formulas', 'references: plain, absolute, mixed, lower case, an empty cell as 0', async (S) => {
    await S.putAll([['A1', '4'], ['B1', '5'], ['C1', '=A1*B1'], ['C2', '=$A$1+B$1+$A1'], ['C3', '=a1+b1'], ['C4', '=Z99+1']])
    await S.all([['C1', 20], ['C2', 13], ['C3', 9], ['C4', 1]])
  }],
  ['formulas', 'numbers show at most 10 decimals, no trailing zeros', async (S) => {
    const cases = [['A1', '=0.1+0.2', '0.3'], ['A2', '=10/4', '2.5'], ['A3', '=4/2', '2'], ['A4', '=1/3', '0.3333333333'], ['A5', '=1000*1000', '1000000']]
    await S.putAll(cases.map(([r, f]) => [r, f]))
    await S.all(cases.map(([r, , v]) => [r, v]))
  }],
  ['formulas', 'SUM AVERAGE MIN MAX COUNT over a range with an empty and a text cell', async (S) => {
    await S.putAll([['A1', '10'], ['A2', '20'], ['A4', 'hello'], ['A5', '30'], ['A6', '40'],
      ['B1', '=SUM(A1:A6)'], ['B2', '=AVERAGE(A1:A6)'], ['B3', '=MIN(A1:A6)'], ['B4', '=MAX(A1:A6)'], ['B5', '=COUNT(A1:A6)']])
    await S.all([['B1', 100], ['B2', 25], ['B3', 10], ['B4', 40], ['B5', 4]])
  }],
  ['formulas', 'IF and the comparisons give the right branch, TRUE and FALSE', async (S) => {
    await S.putAll([['A1', '7'], ['B1', '=IF(A1>5,"big","small")'], ['B2', '=IF(A1<=5,"big","small")'], ['B3', '=IF(A1=7,1,0)'],
      ['B4', '=IF(A1<>7,1,0)'], ['B5', '=A1>=7'], ['B6', '=A1<7']])
    await S.all([['B1', 'big'], ['B2', 'small'], ['B3', 1], ['B4', 0], ['B5', 'TRUE'], ['B6', 'FALSE']])
  }],
  ['formulas', 'ROUND, halves away from zero, negative digits', async (S) => {
    const cases = [['A1', '=ROUND(3.14159,2)', 3.14], ['A2', '=ROUND(2.5,0)', 3], ['A3', '=ROUND(-2.5,0)', -3], ['A4', '=ROUND(1234,-2)', 1200]]
    await S.putAll(cases.map(([r, f]) => [r, f]))
    await S.all(cases.map(([r, , v]) => [r, v]))
  }],
  ['formulas', 'text: UPPER LOWER LEN LEFT RIGHT CONCAT and &', async (S) => {
    await S.putAll([['A1', 'Hello'], ['B1', '=UPPER(A1)'], ['B2', '=LOWER(A1)'], ['B3', '=LEN(A1)'], ['B4', '=A1&" there"'],
      ['B5', '=CONCAT(A1,"-",3)'], ['B6', '=LEFT(A1,2)'], ['B7', '=RIGHT(A1,3)']])
    await S.all([['B1', 'HELLO'], ['B2', 'hello'], ['B3', 5], ['B4', 'Hello there'], ['B5', 'Hello-3'], ['B6', 'He'], ['B7', 'llo']])
  }],
  ['formulas', 'nested calls with several arguments', async (S) => {
    await S.putAll([['A1', '2'], ['A2', '4'], ['A3', '6'], ['B1', '3'],
      ['C1', '=ROUND(MAX(A1:A3)/7,2)'], ['C2', '=SUM(A1:A3,10,MAX(B1,20))'], ['C3', '=IF(SUM(A1:A3)>10,ROUND(AVERAGE(A1:A3)/B1*2,2),"no")'],
      ['C4', '=LEN(UPPER(CONCAT("ab",LEFT("cdef",2))))+MIN(A1:A3)']])
    await S.all([['C1', 0.86], ['C2', 42], ['C3', 2.67], ['C4', 6]])
  }],

  // Recalculation
  ['recalc', 'a chain typed before its input, running upward, updates', async (S) => {
    await S.putAll([['A1', '=A2*2'], ['A2', '=A3+1'], ['A3', '=B5-1'], ['B5', '5']])
    await S.is('A1', 10)
    await S.put('B5', '10')
    await S.all([['A3', 9], ['A2', 10], ['A1', 20]])
  }],
  ['recalc', 'two paths to one cell: it uses both new values', async (S) => {
    await S.putAll([['A1', '2'], ['B1', '=A1*10'], ['C1', '=A1+1'], ['D1', '=B1+C1'], ['E1', '=D1*2']])
    await S.is('E1', 46)
    await S.put('A1', '3')
    await S.all([['B1', 30], ['C1', 4], ['D1', 34], ['E1', 68]])
  }],
  ['recalc', 'a change reaches the end of a chain of eight cells spread over the sheet', async (S) => {
    const chain = ['A1', 'Z50', 'B99', 'M3', 'A100', 'F7', 'Y1', 'C60', 'K2']
    await S.put('A1', '1')
    for (let i = 1; i < chain.length; i++) await S.put(chain[i], `=${chain[i - 1]}+1`)
    await S.is('K2', 9)
    await S.put('A1', '11')
    await S.all([['K2', 19], ['M3', 14]])
  }],
  ['recalc', 'a range formula follows cells that were empty when it was typed', async (S) => {
    await S.putAll([['A1', '1'], ['A2', '2'], ['A3', '3'], ['B1', '=SUM(A1:A10)']])
    await S.is('B1', 6)
    await S.put('A8', '10')
    await S.is('B1', 16)
    await S.click('A2'); await S.press('Delete')
    await S.is('B1', 14)
  }],
  ['recalc', 'a formula replaced by a value no longer follows its old inputs', async (S) => {
    await S.putAll([['A1', '2'], ['B1', '=A1*2'], ['C1', '=B1+1']])
    await S.is('C1', 5)
    await S.put('B1', '7')
    await S.is('C1', 8)
    await S.put('A1', '100')
    await sleep(300)
    await S.is('B1', 7, 0); await S.is('C1', 8, 0)
  }],

  // Errors
  ['errors', '#DIV/0! for division by zero and by an empty cell', async (S) => {
    await S.putAll([['A1', '=1/0'], ['B1', '0'], ['C1', '=5/B1'], ['D1', '=5/Z90']])
    await S.all([['A1', '#DIV/0!'], ['C1', '#DIV/0!'], ['D1', '#DIV/0!']])
  }],
  ['errors', '#CIRC! in every cell of a loop and in a cell using itself', async (S) => {
    await S.putAll([['A1', '=B1+1'], ['B1', '=A1+1'], ['C1', '=C1*2']])
    await S.all([['A1', '#CIRC!'], ['B1', '#CIRC!'], ['C1', '#CIRC!']])
  }],
  ['errors', 'a broken loop computes again', async (S) => {
    await S.putAll([['A1', '=B1+1'], ['B1', '=A1+1']])
    await S.put('B1', '5')
    await S.is('A1', 6)
    await S.putAll([['C1', '=D1'], ['D1', '=E1'], ['E1', '=C1']])
    await S.put('E1', '1')
    await S.all([['C1', 1], ['D1', 1]])
  }],
  ['errors', '#NAME? for an unknown function or name', async (S) => {
    await S.putAll([['A1', '=FOO(1)'], ['A2', '=SUMM(1,2)'], ['A3', '=hello+1']])
    await S.all([['A1', '#NAME?'], ['A2', '#NAME?'], ['A3', '#NAME?']])
  }],
  ['errors', '#REF! for a reference outside A1:Z100', async (S) => {
    await S.putAll([['A1', '=A101+1'], ['A2', '=AA1']])
    await S.all([['A1', '#REF!'], ['A2', '#REF!']])
  }],
  ['errors', '#ERROR! for a formula that cannot be read', async (S) => {
    await S.putAll([['A1', '=2+*3'], ['A2', '=(1+2'], ['A3', '=SUM(1,2'], ['A4', '=1+']])
    await S.all([['A1', '#ERROR!'], ['A2', '#ERROR!'], ['A3', '#ERROR!'], ['A4', '#ERROR!']])
  }],
  // The next two compare with whatever error the source cell shows: the exact codes are judged above.
  ['errors', 'a formula using an error cell shows the same error', async (S) => {
    await S.putAll([['A1', '=1/0'], ['B1', '=A1+1'], ['C1', '=SUM(A1:B1)'], ['D1', '=FOO()'], ['E1', '=D1&"x"']])
    for (const [ref, from] of [['B1', 'A1'], ['C1', 'A1'], ['E1', 'D1']]) {
      const src = String((await S.read(from)) ?? '').trim()
      if (!src.startsWith('#')) return S.fail(`${from} shows ${show(src)}, not an error`)
      if (!(await S.is(ref, src))) return
    }
  }],
  ['errors', 'the rest of the sheet keeps working beside errors', async (S) => {
    await S.putAll([['A1', '=1/0'], ['A2', '=FOO(1)'], ['A3', '=('], ['A4', '=A4'], ['B1', '2'], ['B2', '=B1*3'], ['C1', '=SUM(B1:B2)']])
    await S.all([['B2', 6], ['C1', 8]])
    await S.put('B1', '4')
    await S.all([['B2', 12], ['C1', 16], ['A1', /^#/], ['A2', /^#/], ['A3', /^#/]])
  }],

  // Editing the sheet
  ['editing', 'paste shifts relative references', async (S) => {
    await S.putAll([['A1', '1'], ['A2', '2'], ['A3', '3'], ['B1', '=A1*10']])
    await S.click('B1'); await S.press(`${MOD}+c`)
    await S.click('B3'); await S.press(`${MOD}+v`)
    await S.is('B3', 30)
    await S.click('B3'); await S.barIs('=A3*10')
    if (!S.ok) return
    await S.click('D2'); await S.press(`${MOD}+v`)
    await S.click('D2'); await S.barIs('=C2*10')
    await S.is('D2', 0)
  }],
  ['editing', 'paste keeps the $ parts of absolute and mixed references', async (S) => {
    await S.putAll([['A1', '3'], ['A3', '5'], ['B1', '=$A$1+$A1+A$1+A1']])
    await S.is('B1', 12)
    await S.click('B1'); await S.press(`${MOD}+c`)
    await S.click('C3'); await S.press(`${MOD}+v`)
    await S.click('C3'); await S.barIs('=$A$1+$A3+B$1+B3')
    await S.is('C3', 20)
  }],
  ['editing', 'Ctrl+D fills a formula down a selected block', async (S) => {
    await S.putAll([['A1', '1'], ['A2', '2'], ['A3', '3'], ['A4', '4'], ['B1', '=A1*2']])
    await S.click('B1'); await S.click('B4', { shift: true }); await S.press(`${MOD}+d`)
    await S.all([['B2', 4], ['B3', 6], ['B4', 8]])
    await S.click('B4'); await S.barIs('=A4*2')
  }],
  ['editing', 'insert row moves cells down and formulas follow', async (S) => {
    await S.putAll([['A1', '1'], ['A2', '2'], ['A3', '3'], ['A4', '4'], ['A6', '=SUM(A1:A4)'], ['B1', '=A3*10']])
    await S.is('A6', 10)
    await S.click('A3'); await S.action('insert-row')
    await S.all([['A3', ''], ['A4', 3], ['A5', 4], ['A6', ''], ['A7', 10], ['B1', 30]])
    await S.click('A7'); await S.barIs('=SUM(A1:A5)')
    await S.click('B1'); await S.barIs('=A4*10')
    if (!S.ok) return
    await S.put('A3', '5')
    await S.is('A7', 15)
  }],
  ['editing', 'delete row moves cells up, formulas follow, a reference into it shows #REF!', async (S) => {
    await S.putAll([['A1', '1'], ['A2', '2'], ['A3', '3'], ['A4', '4'], ['A6', '=SUM(A1:A4)'], ['B1', '=A4*10'], ['C1', '=A2+1']])
    await S.is('C1', 3)
    await S.click('A2'); await S.action('delete-row')
    await S.all([['A2', 3], ['A3', 4], ['A4', ''], ['A5', 8], ['B1', 40], ['C1', '#REF!']])
    await S.click('A5'); await S.barIs('=SUM(A1:A3)')
    await S.click('B1'); await S.barIs('=A3*10')
  }],
  ['editing', 'Ctrl+Z and Ctrl+Shift+Z undo and redo edits, several steps', async (S) => {
    await S.putAll([['A1', '5'], ['B1', '=A1*2'], ['A1', '9']])
    await S.is('B1', 18)
    await S.click('C5')
    // Redo: with Shift held a Mac sends e.key "z", other systems "Z"; the ask leaves that open, so the
    // capital form is tried only when the lowercase one changed nothing.
    const redo = async (ref, want) => {
      if (!S.ok) return
      await S.press(`${MOD}+Shift+z`)
      if ((await S.poll(() => S.read(ref), (g) => matches(g, want), 600)).pass) return
      await S.press(`${MOD}+Shift+Z`)
    }
    await S.press(`${MOD}+z`); await S.all([['A1', 5], ['B1', 10]])
    await S.press(`${MOD}+z`); await S.is('B1', '')
    await redo('B1', 10); await S.is('B1', 10)
    await redo('A1', 9); await S.all([['A1', 9], ['B1', 18]])
  }],
  ['editing', 'the Undo button takes back a whole paste, Redo puts it back', async (S) => {
    await S.putAll([['A1', '1'], ['A2', '2'], ['A3', '3'], ['D1', 'x'], ['D2', 'y'], ['D3', 'z']])
    await S.click('A1'); await S.click('A3', { shift: true }); await S.press(`${MOD}+c`)
    await S.click('D1'); await S.press(`${MOD}+v`)
    await S.all([['D1', 1], ['D2', 2], ['D3', 3]])
    await S.action('undo')
    await S.all([['D1', 'x'], ['D2', 'y'], ['D3', 'z']])
    await S.action('redo')
    await S.all([['D1', 1], ['D2', 2], ['D3', 3]])
  }],
  ['editing', 'sort orders the selected block by its first column', async (S) => {
    await S.putAll([['A1', 'banana'], ['B1', '3'], ['A2', '10'], ['B2', 'a'], ['B3', 'e'], ['A4', 'Apple'], ['B4', '1'],
      ['A5', '2'], ['B5', 'b'], ['A6', 'cherry'], ['B6', '2'], ['A7', '1'], ['B7', 'zzz']])
    await S.click('A1'); await S.click('B6', { shift: true }); await S.action('sort')
    await S.all([['A1', 2], ['A2', 10], ['A3', 'Apple'], ['A4', 'banana'], ['A5', 'cherry'], ['A6', ''],
      ['B1', 'b'], ['B2', 'a'], ['B3', 1], ['B4', 3], ['B5', 2], ['B6', 'e'], ['A7', 1], ['B7', 'zzz']])
  }],

  // Keeping it
  ['keeping', 'the sheet is the same after a reload, formulas included', async (S) => {
    await S.putAll([['A1', '5'], ['A2', '=A1*3'], ['B1', 'hello']])
    await S.is('A2', 15)
    await sleep(300)
    await S.page.reload({ waitUntil: 'load', timeout: 15000 })
    await S.page.waitForSelector('[data-cell="A1"]', { state: 'attached', timeout: 5000 })
    await sleep(300)
    await S.all([['A1', 5], ['A2', 15], ['B1', 'hello']])
    await S.click('A2'); await S.barIs('=A1*3')
    if (!S.ok) return
    await S.put('A1', '6')
    await S.is('A2', 18)
  }],
  ['keeping', 'Export CSV downloads what the cells show, quoted where needed', async (S) => {
    await S.putAll([['A1', 'name'], ['B1', 'qty'], ['A2', 'pen, blue'], ['B2', '3'], ['A3', 'say "hi"'], ['B3', '=B2*2'], ['B4', 'end']])
    await S.is('B3', 6)
    if (!S.ok) return
    const got = S.page.waitForEvent('download', { timeout: 5000 })
    got.catch(() => {})
    await S.action('export')
    const dl = await got.catch(() => null)
    if (!dl) return S.fail('no download after clicking export')
    const name = dl.suggestedFilename()
    if (!/\.csv$/i.test(name)) return S.fail(`downloaded file is named ${show(name)}`)
    const file = await dl.path().catch(() => null)
    const text = file ? fs.readFileSync(file, 'utf8') : ''
    const norm = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/\n+$/, '')
    const want = 'name,qty\n"pen, blue",3\n"say ""hi""",6\n,end'
    if (norm !== want) return S.fail(`csv is ${show(norm.slice(0, 200))}, want ${show(want)}`)
  }],
  ['keeping', 'Import CSV replaces the sheet, quoted fields and formulas included', async (S) => {
    await S.put('D10', 'old')
    await S.is('D10', 'old')
    if (!S.ok) return
    const csv = 'item,price\n"nuts, salted",4\nchips,=B2*2\n"say ""hi""",\n'
    const input = S.page.locator('input[type=file][data-action="import"]').first()
    if (!(await input.count())) return S.fail('no input[type=file][data-action="import"]')
    await input.setInputFiles({ name: 'prices.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
    await S.all([['A1', 'item'], ['B1', 'price'], ['A2', 'nuts, salted'], ['B2', 4], ['A3', 'chips'], ['B3', 8], ['A4', 'say "hi"'], ['B4', ''], ['D10', '']], 2500)
    await S.click('B3'); await S.barIs('=B2*2')
  }],
  ['keeping', 'with 100 chained formulas a change at the top reaches the bottom within a second', async (S) => {
    await S.put('A1', '1')
    for (let r = 2; r <= 100; r++) await S.put(`A${r}`, `=A${r - 1}+1`)
    await S.put('B1', '=SUM(A1:A100)')
    await S.all([['A100', 100], ['B1', 5050]], 3000)
    if (!S.ok) return
    await S.click('A1'); await S.type('2')
    const t0 = Date.now()
    await S.page.keyboard.press('Enter')
    const done = await S.page.waitForFunction(() => {
      const read = (ref) => { const el = document.querySelector(`[data-cell="${ref}"]`); if (!el) return ''; if (el.matches('input, textarea')) return el.value; const t = el.innerText || ''; if (t.trim()) return t.trim(); const i = el.querySelector('input, textarea'); return i ? i.value.trim() : '' }
      return read('A100') === '101' && read('B1') === '5150'
    }, null, { polling: 10, timeout: 3000 }).then(() => true, () => false)
    const ms = Date.now() - t0
    if (!done) return S.fail(`after changing A1, A100 shows ${show(await S.read('A100'))} and B1 ${show(await S.read('B1'))} 3 s later (want 101, 5150)`)
    if (ms > 1000) return S.fail(`the change took ${ms} ms to reach A100 and B1`)
  }, 90000],
]

// ---------- running ----------
const folder = process.argv[2] ? path.resolve(process.argv[2]) : null
const results = CHECKS.map(([group, name]) => ({ name: `${group}: ${name}`, pass: false }))
let printed = false
function finish() {
  if (printed) return
  printed = true
  process.stdout.write(JSON.stringify({ pass: results.filter((c) => c.pass).length, total: results.length, checks: results }) + '\n')
}
process.on('unhandledRejection', () => {})
const t00 = Date.now()
const whole = setTimeout(() => { log('judge: the whole run passed 9 minutes; unfinished checks fail'); finish(); process.exit(0) }, 9 * 60000)

async function main() {
  if (!folder) { log('usage: node score.mjs <workFolder>'); return }
  const page = findPage(folder)
  if (!page) { log(`no html page in ${folder}`); return }
  const pw = loadPlaywright()
  if (!pw) { log('judge: Playwright not found (expected in apps/activist-ai/web/node_modules)'); clearTimeout(whole); process.exit(2) }
  const url = 'file://' + page.split(path.sep).map(encodeURIComponent).join('/')
  log(`judge: ${path.relative(folder, page)}`)
  let browser = await pw.chromium.launch()
  const relaunch = async () => { try { await Promise.race([browser.close(), sleep(5000)]) } catch {} browser = await pw.chromium.launch() }

  // Open a page in a fresh context: storage empty, every request that is not a file refused.
  async function fresh() {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true })
    await ctx.route((u) => !String(u).startsWith('file:'), (r) => r.abort())
    const pg = await ctx.newPage()
    pg.setDefaultTimeout(4000)
    pg.on('dialog', (d) => d.accept().catch(() => {}))
    return { ctx, pg }
  }
  async function close(ctx) {
    const ok = await Promise.race([ctx.close().then(() => true, () => true), sleep(5000).then(() => false)])
    if (!ok) { log('judge: a context would not close; new browser'); await relaunch() }
  }

  // One look first: a page without [data-cell] cells fails every check without waiting out each one.
  {
    const { ctx, pg } = await fresh()
    const ok = await (async () => {
      await pg.goto(url, { waitUntil: 'load', timeout: 15000 })
      await pg.waitForSelector('[data-cell="A1"]', { state: 'attached', timeout: 6000 })
      return true
    })().catch((e) => { log(`judge: the page has no [data-cell="A1"] (${String(e.message).split('\n')[0].slice(0, 120)}); every check fails`); return false })
    await close(ctx)
    if (!ok) return
  }

  for (let i = 0; i < CHECKS.length; i++) {
    const [, , fn, limit = 30000] = CHECKS[i]
    const t0 = Date.now()
    const notes = [], errors = []
    const { ctx, pg } = await fresh()
    pg.on('pageerror', (e) => errors.push(String(e.message || e).split('\n')[0].slice(0, 120)))
    let S = null
    const work = (async () => {
      await pg.goto(url, { waitUntil: 'load', timeout: 15000 })
      await pg.waitForSelector('[data-cell="A1"]', { state: 'attached', timeout: 5000 })
      await sleep(150)
      S = sheet(pg, notes)
      await fn(S)
      return S.ok
    })()
    work.catch(() => {})
    let timer
    const r = await Promise.race([
      work.then((v) => v, (e) => { notes.push(`stopped: ${String(e.message || e).split('\n')[0].slice(0, 160)}`); return false }),
      new Promise((ok) => { timer = setTimeout(() => ok('timeout'), limit) }),
    ])
    clearTimeout(timer)
    if (r === 'timeout') notes.push(`no answer within ${limit / 1000} s (the page may be stuck)`)
    results[i].pass = r === true
    await close(ctx)
    const extra = errors.length ? ` | page errors: ${[...new Set(errors)].slice(0, 2).join(' ; ')}` : ''
    log(`${results[i].pass ? 'PASS' : 'FAIL'} ${results[i].name} (${((Date.now() - t0) / 1000).toFixed(1)} s)${notes.length ? ' | ' + notes.join(' ; ') : ''}${results[i].pass ? '' : extra}`)
  }
  await Promise.race([browser.close(), sleep(5000)]).catch(() => {})
}

main().catch((e) => log(`judge: stopped: ${String(e.stack || e).slice(0, 400)}`)).finally(() => {
  log(`judge: ${results.filter((c) => c.pass).length}/${results.length} in ${((Date.now() - t00) / 1000).toFixed(0)} s`)
  clearTimeout(whole)
  finish()
  process.exit(0)
})
