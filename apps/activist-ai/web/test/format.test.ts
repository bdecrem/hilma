// The publish button's words (Bart, Nov 30: 'a button in the app that says "Publish these one file" - that's awful').
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publishYes } from '../src/lib/format.ts'
import { publishYes as cardYes } from '../server/cards.mjs'

test('the publish yes: one file is "this file", never "these one file"; the page and the card say the same', () => {
  assert.equal(publishYes(1), 'Publish this file')
  assert.equal(publishYes(1, true), 'Publish this file again')
  assert.equal(publishYes(3), 'Publish these three files')
  assert.equal(publishYes(12, true), 'Publish these 12 files again')
  for (const n of [1, 2, 9, 10, 40]) for (const again of [false, true]) assert.equal(publishYes(n, again), cardYes(n, again))
})
