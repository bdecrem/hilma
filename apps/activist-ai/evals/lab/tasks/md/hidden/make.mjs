#!/usr/bin/env node
// How the md task's examples were made (Dec 6): the 652 examples of CommonMark 0.31.2, from
// https://spec.commonmark.org/0.31.2/spec.json, split by number. Odd-numbered examples go to files/tests.json
// (the models see them and run them with files/test.mjs); even-numbered go to hidden/tests.json, which only
// score.mjs reads.
//   curl -sSfLo spec.json https://spec.commonmark.org/0.31.2/spec.json && node hidden/make.mjs spec.json
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const here = path.dirname(new URL(import.meta.url).pathname)
const spec = JSON.parse(readFileSync(process.argv[2], 'utf8'))
if (spec.length !== 652) throw new Error(`expected 652 examples, got ${spec.length}`)
const pick = (odd) => spec.filter((e) => (e.example % 2 === 1) === odd).map(({ example, section, markdown, html }) => ({ example, section, markdown, html }))
const write = (f, list) => writeFileSync(f, '[\n' + list.map((e) => JSON.stringify(e)).join(',\n') + '\n]\n')
write(path.join(here, '../files/tests.json'), pick(true))
write(path.join(here, 'tests.json'), pick(false))
console.log(`files/tests.json ${pick(true).length} examples, hidden/tests.json ${pick(false).length}`)
