// Refuses page text that talks about how the library was made instead of about the documents
// (Bart, 2026-12-08: "No fat" ... "Review the full website for not breaking this rule. Terrible pattern!!").
// Covers what a reader sees: the pages in public/, the app's strings and the Sources text. update.sh runs it first.
import { readFileSync } from 'node:fs'
const here = new URL('..', import.meta.url).pathname
const files = ['public/index.html', 'public/app.js', 'public/hannelore.html', 'public/how-it-works.md', 'db/leads.json', 'db/repositories.json']
const banned = [/by script/i, /robots/i, /by hand/i, /collected by/i, /handed over/i, /requested by/i, /how it got here/i,
  /the agent\b/i, /written in \d{4}/i, /every fact/i, /is sourced/i, /friend of bart/i, /automated/i, /last checked/i,
  /was first named/i, /\bsorge\b(?!:)/i]
let bad = 0
for (const f of files) {
  readFileSync(here + f, 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\/\*|\*)/.test(line) || /meta name="robots"|\*\/\s*$/.test(line)) return            // code comments are not page text
    const t = line.replace(/sorge:(quote|name)/g, '').replace(/sorge\.tunn3l\.sh/g, '')
    for (const b of banned) if (b.test(t)) { console.log(`${f}:${i + 1}: ${b} :: ${t.trim().slice(0, 140)}`); bad++ }
  })
}
if (bad) { console.log(`${bad} line(s) of process talk; cut them before deploying`); process.exit(1) }
console.log('no process talk')
