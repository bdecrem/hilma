// CASBS Quest: the list of everyone who had each study, for the "Ghosts in the Study" card (2026-12-03).
// CASBS publishes every fellow, year and study as JSON (`data`: [photo, name, role, year, institution,
// INST, discipline, study, profile, lastname]; "Deceased" in the institution column means just that).
// This downloads it and writes src/lib/semibart/ghost-roster.json, which the server imports:
//   { "<study>": [[id, name, year, institution, field, dead (0|1)], ...] } ordered by year.
// The id is lastname-firstname-startyear (stable across runs). No photos, no profile links.
// Usage: node scripts/semibart/ghosts-build.mjs [local copy of fellowshipdata.txt]
import fs from 'node:fs';

const URL = 'https://casbs.stanford.edu/sites/default/files/2026-03/fellowshipdata.txt';
const OUT = 'src/lib/semibart/ghost-roster.json';

const src = process.argv[2];
const text = src ? fs.readFileSync(src, 'utf8') : await fetch(URL).then(r => { if (!r.ok) throw new Error(`${URL}: ${r.status}`); return r.text(); });
const rows = JSON.parse(text).data;
if (!Array.isArray(rows) || rows.length < 3000) throw new Error(`expected about 3,300 rows, got ${rows && rows.length}`);

const slug = s => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const titled = s => s === s.toUpperCase() ? s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(Of|And|The|For|In|At|De)\b/g, w => w.toLowerCase()) : s;
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();

const out = {}, seen = new Set();
for (const r of rows) {
  const [, name0, , year0, inst0, INST, field0, study0, , last0] = r;
  const name = clean(name0), study = clean(study0), year = clean(year0);
  if (!name || !/^\d+$/.test(study)) continue;
  const dead = clean(inst0) === 'Deceased';
  const inst = titled(clean(dead ? INST : inst0));
  const last = clean(last0) || name.split(' ').pop();
  const first = clean(name.replace(last, '')).split(' ')[0] || '';
  let id = [slug(last), slug(first), (year.match(/\d{4}/) || [''])[0]].filter(Boolean).join('-');
  for (let k = 2; seen.has(id); k++) id = id.replace(/-\d+$/, '') + '-' + k;
  seen.add(id);
  (out[study] = out[study] || []).push([id, name, year, inst, clean(field0), dead ? 1 : 0]);
}
for (const k of Object.keys(out)) out[k].sort((a, b) => a[2].localeCompare(b[2]) || a[1].localeCompare(b[1]));
const sorted = Object.fromEntries(Object.keys(out).sort((a, b) => +a - +b).map(k => [k, out[k]]));
fs.writeFileSync(OUT, JSON.stringify(sorted).replace(/\],\[/g, '],\n['));
const n = Object.values(sorted).reduce((s, l) => s + l.length, 0);
console.log(`${OUT}: ${n} fellows in ${Object.keys(sorted).length} studies`);
