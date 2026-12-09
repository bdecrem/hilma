// What is still missing, per source, printed from the record: repositories.json, and on the
// mini the documents each person brought and the Not online list. Run this before telling
// Bart or Jim what has not been fetched; never compose that list from memory (2026-12-09:
// Bart was asked for the Baker folder list and CIA files he had handed over the day before).
//   node apps/sorge/check/missing.mjs
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const repos = JSON.parse(readFileSync(new URL('../db/repositories.json', import.meta.url)));
const list = Array.isArray(repos) ? repos : repos.repositories || Object.values(repos);
const sql = (q) => execFileSync('ssh', ['admin@171.66.240.175', `sqlite3 -separator '|' ~/sorge/library.db "${q}"`], { encoding: 'utf8' }).trim().split('\n').filter(Boolean).map((l) => l.split('|'));
const held = sql('select repository_id, collected, count(*), sum(pages) from documents group by 1,2');
const offline = sql('select repository_id, count(*) from offline_materials group by 1');
for (const r of list) {
  console.log(`\n${r.name} (${r.access})`);
  for (const [, who, n, p] of held.filter((h) => h[0] === r.id)) console.log(`  held, brought by ${who}: ${n} documents, ${p} pages`);
  for (const [, n] of offline.filter((o) => o[0] === r.id)) console.log(`  on the Not online list: ${n} entries`);
  console.log(`  missing: ${r.missing}`);
}
