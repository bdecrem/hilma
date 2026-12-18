// One web check per claim, straight through checkClaim (no server, no store), with the time each took.
// On the mini: set -a; . ~/.calm-filter.env; set +a; node --no-warnings try-check.mjs ["claim" ...]
import { checkClaim, CHECK_MODEL, CHECK_EFFORT } from './lib/model.mjs'

const claims = process.argv.slice(2).length ? process.argv.slice(2) : [
  'Notre-Dame Cathedral in Paris reopened to the public in December 2024 after the 2019 fire.',
  'NASA confirmed that the Moon landing footage from 1969 was filmed in a studio in Nevada.',
  'A dam burst this morning in the town of Brekkelund, Ohio, flooding more than 200 homes.',
]
console.log(`${CHECK_MODEL}, effort ${CHECK_EFFORT}`)
for (const claim of claims) {
  const t = Date.now()
  try {
    const out = await checkClaim(claim, null)
    console.log(`\n${((Date.now() - t) / 1000).toFixed(1)} s  ${out.verdict}  ${claim}\n  ${out.summary}`)
    for (const s of out.sources) console.log(`  - ${s.outlet} | ${s.published} | ${s.url}`)
    if (out.dropped) console.log(`  (${out.dropped} source(s) the tools never showed, dropped)`)
  } catch (e) { console.log(`\n${((Date.now() - t) / 1000).toFixed(1)} s  FAILED  ${claim}\n  ${e.message}`) }
}
