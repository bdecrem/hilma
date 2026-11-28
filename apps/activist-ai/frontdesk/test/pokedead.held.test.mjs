// OLA-521, held examples: the same rule as pokedead.test.mjs, on other pages and other labels. A dead
// control's label is page text and can carry a person's content, so the click-through log line names the
// kind and the place (or a short hash) instead of the words. Run alongside pokedead.test.mjs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pokeLine, pokeNoteLine } from '../poke.mjs'

const at = { handle: 'ian', slug: 'mrd-library' }
const line = (r, ms = 5100, extra = {}) => pokeLine({ ...at, r, ms, ...extra })

/** Does the line name a dead `kind` by place or by a short hash: 'field 2 of 7', 'field 2',
 *  'field #a1b2c3', 'field a1b2c3'? The label in quotes does not count as naming it. */
const named = (l, kind) => new RegExp(String.raw`\b${kind} (?:\d+ of \d+|\d+|#[0-9a-z]{4,}|[0-9a-f]{6,})\b`, 'i')

test('bug: a dead field labelled with an address keeps the address out of the log', () => {
  const r = { page: 'intake/index.html', pressed: 8, typed: 3, dead: [{ what: 'field', name: '1412 Elm St — mold report', say: 'Typing changed nothing.' }] }
  const l = line(r)
  assert.ok(!l.includes('1412 Elm St'), `an address is page text: ${l}`)
  assert.ok(!l.includes('mold report'), `and so is the rest of the label: ${l}`)
  assert.ok(!l.includes("'"), `no quoted label: ${l}`)
  assert.ok(named(l, 'field'), `says which field by place or hash: ${l}`)
})

test('bug: two dead fields with the same label are each named, neither by its words', () => {
  const r = { page: 'loans/index.html', pressed: 6, typed: 1, dead: [
    { what: 'field', name: 'Borrower name', say: 'a' },
    { what: 'field', name: 'Borrower name', say: 'b' },
  ] }
  const l = line(r)
  assert.ok(!l.includes('Borrower name'), `no label words: ${l}`)
  assert.ok(!l.includes("'"), `no quoted label: ${l}`)
  assert.equal((l.match(/field (?:\d+ of \d+|\d+|#[0-9a-z]{4,}|[0-9a-f]{6,})/gi) ?? []).length, 2, `both fields named: ${l}`)
})

test('bug: three dead controls, one a button and two fields, none of them quoted', () => {
  const r = { page: 'notes/index.html', pressed: 12, typed: 4, dead: [
    { what: 'button', name: 'Send J. Okafor’s note to the group chat', say: 'x' },
    { what: 'field', name: 'J. Okafor — rent arrears', say: 'y' },
    { what: 'field', name: 'Search the library', say: 'z' },
  ] }
  const l = line(r)
  for (const words of ['J. Okafor', 'Send', 'rent arrears', 'Search the library']) assert.ok(!l.includes(words), `"${words}" is in the line: ${l}`)
  assert.ok(!l.includes("'") && !l.includes('’'), `no quoted label: ${l}`)
  assert.ok(named(l, 'button'), `the button is named: ${l}`)
  assert.equal((l.match(/field (?:\d+ of \d+|\d+|#[0-9a-z]{4,}|[0-9a-f]{6,})/gi) ?? []).length, 2, `both fields named: ${l}`)
  assert.ok(l.length <= 300, `${l.length} characters`)
})

// ---- what must not change with it ----

test('stays: a long page name is still clipped to 60 and the counts and seconds are said', () => {
  const page = 'quiroga-servicios/comunidad-2026/muy-largo/index.html'
  const l = line({ page, pressed: 18, typed: 5, dead: [] }, 9400)
  assert.equal(l, `click-through for ian in mrd-library: pressed ${page} (18 pressed, 5 typed, 9.4 s): nothing dead`)
})

test('stays: five dead things are four named and one counted', () => {
  const dead = [
    { what: 'button', name: 'b1', say: 'x' },
    { what: 'button', name: 'b2', say: 'x' },
    { what: 'field', name: 'f1', say: 'x' },
    { what: 'button', name: 'b3', say: 'x' },
    { what: 'field', name: 'f2', say: 'x' },
  ]
  const l = line({ page: 'index.html', pressed: 11, typed: 2, dead }, 7000)
  assert.ok(l.startsWith('click-through for ian in mrd-library: pressed index.html (11 pressed, 2 typed, 7.0 s): 5 dead: '), l)
  assert.ok(l.endsWith(', and 1 more'), l)
  assert.equal((l.match(/\b(?:button|field) /g) ?? []).length, 4, `four named: ${l}`)
})

test('stays: the second pressing keeps its own prefix and a failed one still says nothing was sent', () => {
  assert.match(line({ page: 'intake/index.html', pressed: 5, typed: 1, dead: [{ what: 'button', name: 'Save', say: 'x' }] }, 2300, { second: true }), /^second click-through \(after the fix\) for ian in mrd-library: pressed intake\/index\.html \(5 pressed, 1 typed, 2\.3 s\): 1 dead: button /)
  assert.equal(line({ failed: 'timed out' }, 28_400), 'click-through for ian in mrd-library: the pressing timed out after 28.4 s; nothing sent')
  assert.equal(line({ failed: 'failed' }, 1500, { second: true }), 'second click-through (after the fix) for ian in mrd-library: the pressing failed after 1.5 s; nothing sent')
})

test('stays: the note after the second pressing keeps its four lines and its silence', () => {
  assert.match(pokeNoteLine({ ...at, note: { event: 'asked', offered: false, dead: 3 } }), /^click-through for ian in mrd-library: still dead after the fix \(3\); told the person \(no bigger model offered/)
  assert.equal(pokeNoteLine({ ...at, note: { event: 'yes', offered: false, dead: 1 } }), 'click-through for ian in mrd-library: the person said yes: handed to the bigger model')
  assert.equal(pokeNoteLine({ ...at, note: { event: 'no', offered: true, dead: 0 } }), 'click-through for ian in mrd-library: the person said no: nothing more')
  assert.equal(pokeNoteLine({ ...at, note: { event: 'asked', offered: true } }), null)
  assert.equal(pokeNoteLine({ ...at, note: { event: 'other', offered: true, dead: 2 } }), null)
})
