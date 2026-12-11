// Offline: what a voice turn carries of the notes that changed since the call's copy was taken
// (src/lib/venture/notes.ts, notesSince).   npx tsx scripts/venture/notes-since-test.ts
import assert from 'node:assert/strict'
import { notesSince, type Doc } from '../../src/lib/venture/notes'

const doc = (slug: string, body: string): Doc => ({ slug, title: slug, body })
const long = Array.from({ length: 40 }, (_, i) => `line ${i} of the terminal chat, long enough to mark a place.`).join('\n')

assert.equal(notesSince([doc('now', 'a\nb\n')], [doc('now', 'a\nb\n')]), '', 'nothing changed, nothing carried')
assert.match(notesSince([doc('log', 'a\nb\n')], [doc('log', 'a\nb\nc\n')]), /log: added at its end =====\nc\n/)
// A file that keeps only its newest characters: the head rolled off, three lines were added.
const rolled = `${long.slice(500)}\nBART: ship it\nKIT: shipped\n`
const out = notesSince([doc('terminal-chat', long)], [doc('terminal-chat', rolled)])
assert.match(out, /terminal-chat: added at its end =====\n\nBART: ship it\nKIT: shipped\n/)
assert.ok(out.length < 200, 'only the new lines travel')
// An edit in the middle: from the first changed line on.
assert.match(notesSince([doc('now', 'one\ntwo\nthree\n')], [doc('now', 'one\nTWO\nthree\n')]), /now: its text from the first changed line to its end =====\nTWO\nthree\n/)
assert.match(notesSince([], [doc('fran', 'new')]), /fran: a new file =====\nnew/)
assert.equal(notesSince([doc('gone', 'x')], []), '', 'a file no longer loaded is not carried')
console.log('notes-since: 6 of 6')
