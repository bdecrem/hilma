// OLA-521: the click-through log line names a dead control by its kind and its place (or a short hash),
// never by its label. A button's or field's label is page text and can carry a person's content, and one
// line per click-through goes into the front desk log. Since 157cab08 (OLA-515) the line quotes the label;
// this file is the change. Note: test/poke.test.mjs compares whole lines with quoted labels — it was
// written for OLA-515 and goes with this one.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pokeLine, pokeNoteLine } from '../poke.mjs'

const at = { handle: 'frances', slug: 'almanac' }
const line = (r, ms = 4300, extra = {}) => pokeLine({ ...at, r, ms, ...extra })

/** Does the line name a dead `kind` by place or by a short hash: 'button 3 of 11', 'button 3',
 *  'button #a1b2c3', 'button a1b2c3'? Kind alone with the label in quotes does not count. */
const named = (l, kind) => new RegExp(String.raw`\b${kind} (?:\d+ of \d+|\d+|#[0-9a-z]{4,}|[0-9a-f]{6,})\b`, 'i')

test('bug: a dead button is named by its kind and place, not by its label', () => {
  const r = { page: 'index.html', pressed: 11, typed: 2, dead: [{ what: 'button', name: 'No one added yet — type…', say: 'Pressing it changed nothing on the page.' }] }
  const l = line(r)
  assert.ok(!l.includes('No one added yet'), `the label is page text: ${l}`)
  assert.ok(!l.includes("'"), `no quoted label: ${l}`)
  assert.ok(named(l, 'button'), `says which button by place or hash: ${l}`)
})

test('bug: a field label and a button label with a person in them are both left out', () => {
  const r = { page: 'todo/index.html', pressed: 9, typed: 1, dead: [
    { what: 'field', name: 'Maria Alvarez', say: 'x' },
    { what: 'button', name: 'Mark Maria Alvarez as done', say: 'y' },
  ] }
  const l = line(r)
  assert.ok(!l.includes('Maria Alvarez'), `a person's name is never in the log: ${l}`)
  assert.ok(!l.includes("'"), `no quoted label: ${l}`)
  assert.ok(named(l, 'field') && named(l, 'button'), `both named by place or hash: ${l}`)
})

test('bug: clipping a long label to 24 characters still prints its first words', () => {
  const r = { page: 'shelter/index.html', pressed: 14, typed: 3, dead: [{ what: 'button', name: 'Maria Alvarez said the shelter is full — type…', say: 'z' }] }
  const l = line(r)
  for (const words of ['Maria Alvarez', 'the shelter is full']) assert.ok(!l.includes(words), `"${words}" is in the line: ${l}`)
  assert.ok(named(l, 'button'), `named by place or hash: ${l}`)
})

test('bug: two dead buttons with the same label are each named, and the line stays short', () => {
  const r = { page: 'cases/index.html', pressed: 7, typed: 0, dead: [
    { what: 'button', name: 'Save case notes', say: 'a' },
    { what: 'button', name: 'Save case notes', say: 'b' },
    { what: 'field', name: 'Case notes', say: 'c' },
  ] }
  const l = line(r)
  assert.ok(!l.includes('Save case notes') && !l.includes('Case notes'), `no label words: ${l}`)
  assert.equal((l.match(/button (?:\d+ of \d+|\d+|#[0-9a-z]{4,}|[0-9a-f]{6,})/gi) ?? []).length, 2, `both buttons named: ${l}`)
  assert.ok(named(l, 'field'), `the field is named too: ${l}`)
  assert.ok(l.length <= 300, `${l.length} characters`)
})

// ---- what must not change with it ----

test('stays: the page, its counts and its seconds are still said', () => {
  assert.equal(
    line({ page: 'survey/index.html', pressed: 6, typed: 2, dead: [] }, 2600),
    'click-through for frances in almanac: pressed survey/index.html (6 pressed, 2 typed, 2.6 s): nothing dead',
  )
})

test('stays: no page, a failure and a timeout say the same as they do now', () => {
  assert.equal(line({ page: null, pressed: 0, typed: 0, dead: [] }, 400), 'click-through for frances in almanac: no page changed in the turn; nothing pressed (0.4 s)')
  assert.equal(line({ failed: 'failed' }, 900), 'click-through for frances in almanac: the pressing failed after 0.9 s; nothing sent')
  assert.equal(line({ failed: 'timed out' }, 31_000, { second: true }), 'second click-through (after the fix) for frances in almanac: the pressing timed out after 31.0 s; nothing sent')
})

test('stays: still four dead things named, the rest counted, and at most 300 characters', () => {
  const dead = Array.from({ length: 12 }, (_, i) => ({ what: 'button', name: `b${i}`, say: 'x' }))
  const l = line({ page: 'index.html', pressed: 30, typed: 0, dead }, 16000)
  assert.ok(l.startsWith('click-through for frances in almanac: pressed index.html (30 pressed, 0 typed, 16.0 s): 12 dead: '), l)
  assert.ok(l.endsWith(', and 8 more'), l)
  assert.equal((l.match(/\b(?:button|field) /g) ?? []).length, 4, `four named: ${l}`)
  assert.ok(l.length <= 300, `${l.length} characters`)
})

test('stays: a script error keeps its place in the line and its message stays out of it', () => {
  const r = { page: 'index.html', pressed: 3, typed: 0, dead: [{ what: 'error', name: '', say: 'Script error when the page opened: ReferenceError: mariaAlvarez is not defined' }] }
  const l = line(r)
  assert.ok(l.includes('script error'), l)
  assert.ok(!/mariaAlvarez|ReferenceError/.test(l), l)
})

test('stays: the second pressing and the note after it keep their lines', () => {
  assert.match(pokeLine({ ...at, r: { page: 'index.html', pressed: 4, typed: 1, dead: [{ what: 'button', name: 'Done', say: 'x' }] }, ms: 2000, second: true }), /^second click-through \(after the fix\) for frances in almanac: pressed index\.html /)
  assert.equal(pokeNoteLine({ ...at, note: { event: 'asked', offered: true, dead: 2 } }), 'click-through for frances in almanac: still dead after the fix (2); told the person and asked whether to give it to the bigger model')
  assert.equal(pokeNoteLine({ ...at, note: { event: 'yes', offered: true, dead: 2 } }), 'click-through for frances in almanac: the person said yes: handed to the bigger model')
  assert.equal(pokeNoteLine({ ...at, note: { event: 'no', offered: true, dead: 1 } }), 'click-through for frances in almanac: the person said no: nothing more')
  assert.equal(pokeNoteLine({ ...at, note: null }), null)
})
