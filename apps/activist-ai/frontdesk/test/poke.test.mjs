// OLA-515: every click-through leaves one plain line in the front desk log: who, where, the page (or
// that none changed), how many controls, how long, what was dead, or that it failed or timed out.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pokeLine, pokeNoteLine } from '../poke.mjs'

const at = { handle: 'asks', slug: 'asks-team' }

test('a page pressed with nothing dead', () => {
  assert.equal(pokeLine({ ...at, r: { page: 'index.html', pressed: 7, typed: 2, dead: [] }, ms: 3400 }), 'click-through for asks in asks-team: pressed index.html (7 pressed, 2 typed, 3.4 s): nothing dead')
})

test('a page with dead things: kind and place only, never what the page says', () => {
  const r = { page: 'todo/index.html', pressed: 5, typed: 1, dead: [
    { what: 'button', name: 'Done', say: "Pressing 'Done' changed nothing on the page." },
    { what: 'field', name: 'People', say: "The field 'People' did not take what was typed." },
    { what: 'error', name: '', say: 'Script error when the page opened: ReferenceError: secretThing is not defined' },
  ] }
  const line = pokeLine({ ...at, r, ms: 8000 })
  assert.equal(line, "click-through for asks in asks-team: pressed todo/index.html (5 pressed, 1 typed, 8.0 s): 3 dead: button 1 of 3, field 2 of 3, script error 3 of 3 (on load)")
  assert.ok(!line.includes('secretThing'))
})

test('no page changed, a failure and a timeout each say so', () => {
  assert.equal(pokeLine({ ...at, r: { page: null, pressed: 0, typed: 0, dead: [] }, ms: 300 }), 'click-through for asks in asks-team: no page changed in the turn; nothing pressed (0.3 s)')
  assert.equal(pokeLine({ ...at, r: { failed: 'failed' }, ms: 1200 }), 'click-through for asks in asks-team: the pressing failed after 1.2 s; nothing sent')
  assert.equal(pokeLine({ ...at, r: { failed: 'timed out' }, ms: 25000 }), 'click-through for asks in asks-team: the pressing timed out after 25.0 s; nothing sent')
})

test('many dead things: four named, the rest counted, and the line fits the log (300)', () => {
  const dead = Array.from({ length: 12 }, (_, i) => ({ what: 'button', name: `A very long button label number ${i}`, say: 'x' }))
  const line = pokeLine({ ...at, r: { page: 'a'.repeat(100) + '.html', pressed: 30, typed: 0, dead }, ms: 16000 })
  assert.ok(line.endsWith(', and 8 more') && line.length <= 300, `${line.length}: ${line}`)
})

// OLA-522: the second pressing, the question and the answer each leave one line.
test('the second pressing, the question and its answer', () => {
  assert.equal(pokeLine({ ...at, r: { page: 'index.html', pressed: 4, typed: 1, dead: [{ what: 'button', name: 'Done', say: 'x' }] }, ms: 2000, second: true }), "second click-through (after the fix) for asks in asks-team: pressed index.html (4 pressed, 1 typed, 2.0 s): 1 dead: button 1 of 1")
  assert.equal(pokeNoteLine({ ...at, note: { event: 'asked', offered: true, dead: 2 } }), 'click-through for asks in asks-team: still dead after the fix (2); told the person and asked whether to give it to the bigger model')
  assert.match(pokeNoteLine({ ...at, note: { event: 'asked', offered: false, dead: 1 } }), /told the person \(no bigger model offered/)
  assert.equal(pokeNoteLine({ ...at, note: { event: 'yes', offered: true, dead: 2 } }), 'click-through for asks in asks-team: the person said yes: handed to the bigger model')
  assert.equal(pokeNoteLine({ ...at, note: { event: 'no', offered: true, dead: 2 } }), 'click-through for asks in asks-team: the person said no: nothing more')
  assert.equal(pokeNoteLine({ ...at, note: { event: 'anything I like' } }), null)
  assert.equal(pokeNoteLine({ ...at, note: null }), null)
})
