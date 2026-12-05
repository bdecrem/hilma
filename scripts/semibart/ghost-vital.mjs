// CASBS Quest: who can be sent an invite link as a ghost (2026-12-04). The rules and Bart's words are in
// apps/semibart/GHOST-INVITES.md; this script applies them to the Center's 3,140 past fellows and writes
//   src/lib/semibart/ghost-vital.json                    the ids that may get a link (the server's gate reads it)
//   scripts/semibart/ghost-vital-known/decisions.json    everyone, with the rule that decided and on what
// It reads ghost-roster.json (the Center's list, with its own "Deceased"), asks Wikidata by exact name
// (answers kept in ~/.cache/ghost-vital, delete that folder to ask again), then
//   ghost-vital-known/hole-1977-1999.json   rule 5: what the model knew about the 1977 to 1999 fellows with no record
//   ghost-vital-known/overrides.json        a person fixed by hand: { "<id>": { "link": false, "basis": "..." } }, first of all
// Anyone the rules do not settle gets no link. Usage: node scripts/semibart/ghost-vital.mjs   (from the repo root)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const KNOWN = 'scripts/semibart/ghost-vital-known';
const cacheDir = path.join(os.homedir(), '.cache/ghost-vital');
fs.mkdirSync(cacheDir, { recursive: true });
const roster = JSON.parse(fs.readFileSync('src/lib/semibart/ghost-roster.json', 'utf8'));
const all = Object.entries(roster).flatMap(([study, rows]) => rows.map(r => ({ id: r[0], name: r[1], year: r[2], y: +r[2].slice(0, 4), inst: r[3], field: r[4], dead: !!r[5], study })));
const hole = JSON.parse(fs.readFileSync(`${KNOWN}/hole-1977-1999.json`, 'utf8'));
const overrides = JSON.parse(fs.readFileSync(`${KNOWN}/overrides.json`, 'utf8'));

const strip = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const fold = s => strip(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
function variants(name) {
  const n = name.replace(/\s+/g, ' ').replace(/,? (Jr\.?|Sr\.?|II|III|IV)$/i, '').trim();
  const t = n.split(' ');
  const v = new Set([name.trim(), n]);
  if (t.length > 2) {
    const noInit = [t[0], ...t.slice(1, -1).filter(w => !/^[A-Z]\.?$/.test(w)), t[t.length - 1]].join(' ');
    v.add(noInit);
    if (!/^[A-Z]\.?$/.test(t[0])) v.add(`${t[0]} ${t[t.length - 1]}`);
    // "A. Kimball Romney" is also "Kimball Romney"
    if (/^[A-Z]\.?$/.test(t[0])) v.add(t.slice(1).join(' '));
  }
  for (const x of [...v]) v.add(strip(x));
  return [...v].filter(x => x.split(' ').length >= 2);
}

const FIELD = [
  [/psycholog|behavioral science/i, /psych|cognitive|neurosci|behavio/i],
  [/sociolog|social work|criminolog/i, /sociolog|social scien|social work|criminolog|demograph/i],
  [/politic|public affairs|policy|global studies/i, /politic|international relations|public policy|government|diplomat/i],
  [/history|classics|american studies/i, /histor|classic|archaeolog/i],
  [/anthropolog|archaeolog|cultural studies|societies/i, /anthropolog|ethnolog|ethnograph|archaeolog/i],
  [/econom|business|management/i, /econom|business|management|finance/i],
  [/philosoph|religion/i, /philosoph|theolog|ethic|logic|religio/i],
  [/education/i, /educat|pedagog|psych/i],
  [/law/i, /law|jurist|legal|judge|jurisprud/i],
  [/linguist|language/i, /linguist|philolog|language/i],
  [/psychiatr|medicine|public health/i, /psychiatr|physician|psychoanaly|medic|epidemiolog|health|neurolog|pediatr/i],
  [/literature|complit|rhetoric|english/i, /liter|critic|writer|poet|novelist|english|rhetoric|essayist/i],
  [/math|statistic/i, /mathemat|statistic|probabil/i],
  [/biolog|ecology|earth|physical|environment/i, /biolog|zoolog|etholog|genetic|ecolog|primatolog|physic|chemist|geolog|evolution|ornitholog|neurosci/i],
  [/communication|journalis|media|science writ/i, /communicat|journalis|media|writer|editor/i],
  [/geograph|urban|architecture/i, /geograph|urban|planner|architect/i],
  [/music|art/i, /music|composer|art |artist|art histor/i],
  [/computer|information|complexity|science and technology/i, /computer|informat|scien|engineer/i],
];
const fieldRx = f => { const hit = FIELD.filter(([a]) => a.test(f)).map(([, b]) => b.source); return hit.length ? new RegExp(hit.join('|'), 'i') : null; };
const instKey = s => fold(s).replace(/\b(the|of|at|and|university|college|institute|school)\b/g, ' ').replace(/\s+/g, ' ').trim();

async function sparql(names) {
  const vals = names.flatMap(n => { const q = JSON.stringify(n); return [`${q}@en`, `${q}@mul`]; }).join(' ');
  const query = `SELECT ?item ?name ?desc (MIN(YEAR(?b)) AS ?birth) (COUNT(DISTINCT ?b) AS ?bn) (MIN(YEAR(?d)) AS ?death) (COUNT(DISTINCT ?d) AS ?dn)
    (GROUP_CONCAT(DISTINCT ?occL; separator="|") AS ?occ) (GROUP_CONCAT(DISTINCT ?empL; separator="|") AS ?emp) WHERE {
    VALUES ?name { ${vals} }
    { ?item rdfs:label ?name } UNION { ?item skos:altLabel ?name }
    ?item wdt:P31 wd:Q5 .
    OPTIONAL { ?item wdt:P569 ?b }
    OPTIONAL { ?item wdt:P570 ?d }
    OPTIONAL { ?item schema:description ?desc FILTER(LANG(?desc)="en") }
    OPTIONAL { ?item wdt:P106|wdt:P101 ?o . ?o rdfs:label ?occL FILTER(LANG(?occL)="en") }
    OPTIONAL { ?item wdt:P108|wdt:P69 ?e . ?e rdfs:label ?empL FILTER(LANG(?empL)="en") }
  } GROUP BY ?item ?name ?desc`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/sparql-results+json', 'user-agent': 'roster-vital-check/1.0 (one-off script)' }, body: 'query=' + encodeURIComponent(query) });
    if (r.ok) return (await r.json()).results.bindings;
    if (r.status === 429 || r.status >= 500) { await new Promise(s => setTimeout(s, 8000 * (attempt + 1))); continue; }
    throw new Error(`wikidata ${r.status}: ${(await r.text()).slice(0, 200)}`);
  }
  throw new Error('wikidata kept failing');
}

const todo = all.filter(g => !g.dead);
const nameSet = [...new Set(todo.flatMap(g => variants(g.name)))];
const byName = new Map();
const B = 60;
for (let i = 0; i < nameSet.length; i += B) {
  const file = path.join(cacheDir, `b${i}.json`);
  let rows;
  if (fs.existsSync(file)) rows = JSON.parse(fs.readFileSync(file, 'utf8'));
  else { rows = await sparql(nameSet.slice(i, i + B)); fs.writeFileSync(file, JSON.stringify(rows)); await new Promise(s => setTimeout(s, 1200)); process.stderr.write(`\r${Math.min(i + B, nameSet.length)} / ${nameSet.length} names`); }
  for (const b of rows) {
    const c = { q: b.item.value.split('/').pop(), desc: b.desc ? b.desc.value : '', birth: b.birth ? +b.birth.value : null, hasBirth: +b.bn.value > 0, death: b.death ? +b.death.value : null, hasDeath: +b.dn.value > 0, occ: b.occ ? b.occ.value : '', emp: b.emp ? b.emp.value : '' };
    const k = b.name.value; if (!byName.has(k)) byName.set(k, []); if (!byName.get(k).some(x => x.q === c.q)) byName.get(k).push(c);
  }
}
process.stderr.write('\n');

function judge(g) {
  const rx = fieldRx(g.field), ik = instKey(g.inst);
  const seen = new Map();
  for (const v of variants(g.name)) for (const c of byName.get(v) || []) if (!seen.has(c.q)) seen.set(c.q, { ...c, exact: fold(v) === fold(g.name) });
  const ok = [];
  for (const c of seen.values()) {
    const eraOk = c.birth ? (c.birth >= g.y - 82 && c.birth <= g.y - 22) : (c.death ? c.death >= g.y : false);
    if (!eraOk) continue;
    if (c.death && c.death < g.y) continue;
    const text = `${c.desc} | ${c.occ}`;
    const fieldOk = rx ? rx.test(text) : false;
    const instOk = ik.length >= 4 && c.emp.split('|').some(e => { const k = instKey(e); return k && (k === ik || (k.length >= 6 && (k.includes(ik) || ik.includes(k)))); });
    if (fieldOk) ok.push({ ...c, fieldOk, instOk });
  }
  if (!ok.length) return { v: null, why: seen.size ? 'no confident match' : 'not found' };
  const verdict = c => c.hasDeath ? 'dead' : (c.hasBirth && c.birth >= 1930 ? 'alive' : 'unknown');
  const vs = new Set(ok.map(verdict));
  if (vs.size > 1) return { v: null, why: 'two possible matches that disagree' };
  const c = ok[0], v = verdict(c);
  return { v: v === 'unknown' ? null : v, why: v === 'unknown' ? 'matched, but no death date and born before 1930 or no birth date' : '', q: c.q, birth: c.birth, death: c.death, desc: c.desc };
}


const out = all.map(g => {
  const o = overrides[g.id];
  if (o) return { ...g, rule: 'by hand', link: !!o.link, basis: o.basis || 'fixed by hand' };
  if (g.dead) return { ...g, rule: 1, link: false, basis: "the Center's list" };
  const j = judge(g);
  if (j.v === 'dead') return { ...g, rule: 1, link: false, basis: `Wikidata ${j.q}, died ${j.death || 'date not given'}` };
  if (j.v === 'alive') return { ...g, rule: 2, link: true, basis: `Wikidata ${j.q}, born ${j.birth}` };
  if (g.y <= 1976) return { ...g, rule: 3, link: false, basis: `fellowship ${g.year}, no record` };
  if (g.y >= 2000) return { ...g, rule: 4, link: true, basis: `fellowship ${g.year}, no record` };
  if (hole.deceased[g.id]) return { ...g, rule: 5, link: false, basis: `model knowledge: ${hole.deceased[g.id]}` };
  if (hole.living.includes(g.id)) return { ...g, rule: 5, link: true, basis: 'model knowledge: a scholar it knows, no death known to it' };
  return { ...g, rule: 6, link: false, basis: '1977 to 1999, not settled' };
});

const n = f => out.filter(f).length;
const counts = {
  total: out.length, link: n(o => o.link), no_link: n(o => !o.link),
  rule1_recorded_dead: n(o => o.rule === 1), rule2_alive_wikidata: n(o => o.rule === 2), rule3_1976_or_earlier: n(o => o.rule === 3), rule4_2000_or_later: n(o => o.rule === 4),
  rule5_model_living: n(o => o.rule === 5 && o.link), rule5_model_deceased: n(o => o.rule === 5 && !o.link), rule6_not_settled: n(o => o.rule === 6), by_hand: n(o => o.rule === 'by hand'),
};
console.log(JSON.stringify(counts, null, 1));
const made = new Date().toISOString().slice(0, 10);
fs.writeFileSync('src/lib/semibart/ghost-vital.json', JSON.stringify({ made, about: 'ids of past fellows who may be sent an invite link; made by scripts/semibart/ghost-vital.mjs, rules in apps/semibart/GHOST-INVITES.md', counts, link: out.filter(o => o.link).map(o => o.id).sort() }) + '\n');
fs.writeFileSync(`${KNOWN}/decisions.json`, '[\n' + out.map(o => JSON.stringify([o.id, o.name, o.year, o.link ? 1 : 0, o.rule, o.basis])).join(',\n') + '\n]\n');
