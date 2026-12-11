// CASBS fellows' age in their fellowship year (2026-12-07). A fellow asked, through Bart: "the exact age of
// every feasible CASBS fellow during their fellowship year ... to assess changes in average age by cohort".
// Bart: "do it", on the plan of free library catalogs, no paid search.
//
// Source: the Library of Congress name authorities (id.loc.gov suggest2), which carry a birth date for most
// people who have published a book, often the full day. Wikidata's birth year from ghost-vital.json is the
// second source, and a cross-check where both exist.
// Match rule per fellow: search "Last, First" left-anchored; keep personal names whose given names fit the
// roster's and who were 22 to 80 in the fellowship year. One birth year among them: taken. Several: narrowed
// by the full given name, else left out as ambiguous; a match that would make them under 27 or over 80 is dropped as another person. Nothing is
// guessed.
// Age is on Sept 1 of the first fellowship year: exact with a full birth date, else fellowship year minus
// birth year (which is right for anyone born before September).
// Writes ~/Desktop/casbs-ages/fellows.csv and cohorts.csv. LoC answers are cached in ~/.cache/casbs-ages.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROSTER = 'src/lib/semibart/ghost-roster.json'
const VITAL = 'scripts/semibart/fellow-ages-wikidata.json' // { id: birth year }, taken from ghost-vital-known/decisions.json ("Wikidata Q…, born 1945")
const OUT = path.join(os.homedir(), 'Desktop', 'casbs-ages')
const CACHE = path.join(os.homedir(), '.cache', 'casbs-ages')
const UA = 'casbs-ages/1.0 (a small research script; two requests at a time)'
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(CACHE, { recursive: true })

const roster = JSON.parse(fs.readFileSync(ROSTER, 'utf8'))
const vital = JSON.parse(fs.readFileSync(VITAL, 'utf8'))
const rows = Object.values(roster).flat().map(r => ({ id: r[0], name: r[1], years: r[2], year: +String(r[2]).slice(0, 4), inst: r[3], field: r[4] }))

const sleep = ms => new Promise(r => setTimeout(r, ms))
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i
const PHD_AGE = 29 // median age at the doctorate for US social scientists, roughly; marked as an estimate
const PARTICLE = /\b(van|von|de|der|den|du|da|di|del|la|le|ten|ter)\s*$/i

function split(name) {
  const parts = name.replace(/\(.*?\)/g, '').replace(/,/g, ' ').trim().split(/\s+/).filter(p => !SUFFIX.test(p))
  const last = parts.pop()
  return { last, given: parts }
}

async function loc(q) {
  const file = path.join(CACHE, Buffer.from(q).toString('base64url').slice(0, 180) + '.json')
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
  const url = `https://id.loc.gov/authorities/names/suggest2?q=${encodeURIComponent(q)}&searchtype=leftanchored&count=25`
  for (let a = 0; a < 6; a++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA } })
      if (res.status === 429 || res.status >= 500) { await sleep(3000 * (a + 1)); continue }
      if (!res.ok) throw new Error(`loc ${res.status}`)
      const j = await res.json()
      const hits = (j.hits || []).filter(h => (h.more?.rdftypes || []).includes('PersonalName')).map(h => ({
        label: h.aLabel, uri: h.uri, birth: (h.more?.birthdates || [])[0] || null, sources: (h.more?.sources || []).slice(0, 3),
      }))
      fs.writeFileSync(file, JSON.stringify(hits))
      return hits
    } catch (e) { await sleep(3000 * (a + 1)) }
  }
  return null
}

// A birth from a label like "Romney, A. Kimball (Alfred Kimball), 1925-2019" when birthdates is empty.
function birthOf(h) {
  if (h.birth) {
    const m = String(h.birth).match(/^(\d{4})(?:-(\d{2})-(\d{2}))?/)
    if (m) return { y: +m[1], date: m[2] ? `${m[1]}-${m[2]}-${m[3]}` : null }
  }
  const m = h.label.match(/,\s*(?:b\.\s*)?(\d{4})-/)
  return m ? { y: +m[1], date: null } : null
}

function givenFits(label, given) {
  const after = norm(label.split(',').slice(1).join(' ').replace(/\d{4}.*$/, ''))
  const words = after.split(' ')
  // every roster given name (or its initial) must appear in order in the heading's given names
  let i = 0
  for (const g of given.map(norm).filter(Boolean)) {
    const initial = g.length === 1
    while (i < words.length && !(initial ? words[i][0] === g : (words[i] === g || words[i].startsWith(g)))) i++
    if (i >= words.length) return false
    i++
  }
  return true
}


// The full authority record (MARC): birth date (046 $f), the notes that cite where facts came from (670:
// "data sheet (b. 1942)", "Thesis (Ph. D.)--Harvard, 1965"), the affiliation (373) and field (372, 374).
async function record(uri) {
  const id = uri.split('/').pop()
  const file = path.join(CACHE, `rec-${id}.json`)
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
  for (let a = 0; a < 6; a++) {
    try {
      const res = await fetch(`https://id.loc.gov/authorities/names/${id}.marcxml.xml`, { headers: { 'user-agent': UA } })
      if (res.status === 429 || res.status >= 500) { await sleep(3000 * (a + 1)); continue }
      if (!res.ok) return null
      const x = await res.text()
      const fields = {}
      for (const m of x.matchAll(/<marcxml:datafield tag="(\d{3})"[^>]*>([\s\S]*?)<\/marcxml:datafield>/g)) {
        const subs = [...m[2].matchAll(/<marcxml:subfield code="(.)">([\s\S]*?)<\/marcxml:subfield>/g)].map(s => [s[1], s[2].replace(/&amp;/g, '&')])
        ;(fields[m[1]] ||= []).push(subs)
      }
      const txt = t => (fields[t] || []).map(f => f.map(s => s[1]).join(' '))
      const born046 = (fields['046'] || []).flatMap(f => f.filter(s => s[0] === 'f').map(s => s[1]))[0] || null
      const out = { born046, notes: txt('670'), aff: txt('373'), field: [...txt('372'), ...txt('374')] }
      fs.writeFileSync(file, JSON.stringify(out))
      await sleep(250)
      return out
    } catch { await sleep(3000 * (a + 1)) }
  }
  return null
}

// Birth from a record: 046, else a "b. 1942" / "born 1942" / "b. 12-02-42" note. PhD year from a thesis note.
function fromRecord(rec) {
  if (!rec) return {}
  let b = null
  if (rec.born046) { const m = rec.born046.match(/^(\d{4})(?:-(\d{2})-(\d{2}))?/); if (m) b = { y: +m[1], date: m[2] ? `${m[1]}-${m[2]}-${m[3]}` : null } }
  const all = rec.notes.join(' ; ')
  if (!b) {
    const m = all.match(/\b(?:b\.|born)\s*(?:[A-Za-z]+\.?\s+\d{1,2},?\s+)?(1[89]\d\d|20[01]\d)\b/i)
    if (m) b = { y: +m[1], date: null }
  }
  let phd = null
  for (const n of rec.notes) {
    const m = n.match(/(?:Thesis|Diss(?:ertation)?)\b[^;]*?\b(?:Ph\.?\s?D|D\.?\s?Phil|doctoral)[^;]*?\b(19\d\d|20[012]\d)\b/i)
    if (m) { phd = +m[1]; break }
  }
  return { b, phd }
}

const words = s => new Set(norm(s).split(' ').filter(w => w.length > 3 && !['university', 'college', 'institute', 'school', 'state', 'department'].includes(w)))
function score(rec, r) {
  if (!rec) return 0
  const hay = norm([...rec.notes, ...rec.aff, ...rec.field].join(' '))
  let sc = 0
  for (const w of words(r.inst || '')) if (hay.includes(w)) sc += 2
  for (const w of words(r.field || '')) if (hay.includes(w)) sc += 1
  return sc
}

async function deeper(r, named) {
  // One person per uri, at most eight looked at.
  const uris = [...new Set(named.map(h => h.uri))].slice(0, 8)
  const recs = []
  for (const u of uris) recs.push({ uri: u, label: named.find(h => h.uri === u).label, rec: await record(u) })
  for (const c of recs) { Object.assign(c, fromRecord(c.rec)); c.sc = score(c.rec, r) }
  const plausible = c => { const y = c.b ? c.b.y : c.phd ? c.phd - PHD_AGE : null; return y != null && r.year - y >= 27 && r.year - y <= 80 }
  let pick = null
  if (recs.length === 1) pick = recs[0]
  else {
    const ranked = recs.filter(plausible).sort((a, b) => b.sc - a.sc)
    if (ranked.length === 1 && ranked[0].sc > 0) pick = ranked[0]
    else if (ranked.length > 1 && ranked[0].sc > 0 && ranked[0].sc > ranked[1].sc) pick = ranked[0]
  }
  if (!pick) return null
  if (pick.b && plausible({ b: pick.b })) return { status: 'found', y: pick.b.y, date: pick.b.date, label: pick.label, uri: pick.uri, how: recs.length > 1 ? 'library, matched on institution/field' : 'library record notes' }
  if (pick.phd && plausible({ phd: pick.phd })) return { status: 'estimated', y: pick.phd - PHD_AGE, phd: pick.phd, label: pick.label, uri: pick.uri, how: 'estimated from PhD year' }
  return null
}

async function one(r) {
  const { last, given } = split(r.name)
  if (!given.length) return { status: 'no given name' }
  const hits = await loc(`${last}, ${given[0].replace(/\.$/, '')}`)
  if (!hits) return { status: 'lookup failed' }
  // Every heading of this name counts, with or without a birth date or a plausible age: a heading
  // without a date may be the fellow, so another person's date is never taken for theirs.
  let named = hits.filter(h => norm(h.label.split(',')[0]) === norm(last) && givenFits(h.label, given) && !PARTICLE.test(h.label.split(',')[1] || ''))
    .map(h => ({ ...h, b: birthOf(h) }))
  if (!named.length) return { status: 'not found' }
  const people = new Set(named.map(h => h.uri))
  if (people.size > 1) {
    const full = norm(given.join(' '))
    const narrowed = named.filter(h => norm((h.label.split(',')[1] || '').replace(/\(.*?\)/g, '').replace(/\d{4}.*$/, '')) === full)
    if (new Set(narrowed.map(h => h.uri)).size !== 1) return (await deeper(r, named)) || { status: 'ambiguous', candidates: named.map(h => h.label).join(' | ') }
    named = narrowed
  }
  const best = named[0]
  if (!best.b) return (await deeper(r, [best])) || { status: 'no birth date in library', label: best.label, uri: best.uri }
  const age = r.year - best.b.y
  if (age < 27 || age > 80) return { status: 'implausible age, likely another person', candidates: best.label }
  return { status: 'found', y: best.b.y, date: best.b.date, label: best.label, uri: best.uri }
}

function ageOn(y, date, fy) {
  if (!date) return fy - y
  const [, m, d] = date.split('-').map(Number)
  return fy - y - ((m > 9 || (m === 9 && d > 1)) ? 1 : 0)
}

const results = new Array(rows.length)
let next = 0, done = 0
async function worker() {
  while (next < rows.length) {
    const i = next++
    const before = fs.readdirSync(CACHE).length
    results[i] = await one(rows[i])
    const cached = fs.readdirSync(CACHE).length === before
    if (++done % 200 === 0) console.log(`${done}/${rows.length}`)
    if (!cached) await sleep(250)
  }
}
await Promise.all([worker(), worker()])

const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`
// Web search results for whoever the catalogs could not settle (fellow-ages-web.json, written by search
// agents once: { id: { born?, date?, phd?, source, evidence } }).
const WEB = 'scripts/semibart/fellow-ages-web.json'
const web = fs.existsSync(WEB) ? JSON.parse(fs.readFileSync(WEB, 'utf8')) : {}
const out = [['id', 'name', 'fellowship', 'institution', 'field', 'birth_year', 'birth_date', 'age_at_fellowship', 'precision', 'source', 'library_heading', 'wikidata_birth_year', 'agree', 'note']]
// Checked by hand 2026-12-08: the library heading is an older namesake, Wikidata has the fellow.
const PREFER_WIKIDATA = new Set(["harris-ron-2017", "lawrence-deborah-2016", "mueller-walter-1989", "swain-carol-1997", "goldberg-adele-2003", "levin-henry-1976", "zhou-xueguang-2008", "bertram-hans-1998"])
const ages = []
rows.forEach((r, i) => {
  const L = results[i], wd = vital[r.id] ?? null, w = web[r.id]
  const ok = y => y && r.year - y >= 27 && r.year - y <= 80
  let by = null, date = null, src = '', precision = '', note = '', est = false
  if (PREFER_WIKIDATA.has(r.id) && ok(wd)) { by = wd; src = 'Wikidata (library heading is a namesake)' }
  else if (L.status === 'found') { by = L.y; date = L.date; src = 'Library of Congress' + (L.how ? ` (${L.how})` : '') }
  else if (ok(wd)) { by = wd; src = 'Wikidata' }
  else if (w && ok(w.born)) { by = w.born; date = w.date || null; src = 'web: ' + w.source }
  else if (L.status === 'estimated') { by = L.y; est = true; src = `Library of Congress (PhD ${L.phd}, minus ${PHD_AGE})` }
  else if (w && w.phd && ok(w.phd - PHD_AGE)) { by = w.phd - PHD_AGE; est = true; src = `web (PhD ${w.phd}, minus ${PHD_AGE}): ${w.source}` }
  if (L.candidates && L.status !== 'found') note = 'library: ' + L.status + ': ' + L.candidates
  else if (!['found', 'estimated'].includes(L.status)) note = 'library: ' + L.status
  if (w?.evidence) note = (note ? note + ' | ' : '') + 'web: ' + w.evidence
  const age = by ? ageOn(by, date, r.year) : null
  if (by) precision = est ? 'estimate from PhD year (±5)' : date ? 'exact date' : 'birth year (±1)'
  const agree = PREFER_WIKIDATA.has(r.id) ? 'corrected' : L.status === 'found' && wd ? (L.y === wd ? 'yes' : 'NO') : ''
  if (age != null) ages.push({ year: r.year, age, est })
  out.push([r.id, r.name, r.years, r.inst, r.field, by, date, age, precision, src, L.label || '', wd, agree, note])
})
fs.writeFileSync(path.join(OUT, 'fellows.csv'), out.map(row => row.map(q).join(',')).join('\n') + '\n')

// Cohorts: five-year bins by first fellowship year; the mean from real birth years, and with estimates.
const bins = {}
rows.forEach(r => { const b = Math.floor(r.year / 5) * 5; (bins[b] ||= { n: 0, real: [], all: [] }).n++ })
ages.forEach(a => { const x = bins[Math.floor(a.year / 5) * 5]; x.all.push(a.age); if (!a.est) x.real.push(a.age) })
const mean = a => a.length ? (a.reduce((s, x) => s + x, 0) / a.length).toFixed(1) : ''
const median = a => { a = a.slice().sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : '' }
const cr = [['cohort', 'fellows', 'with_birth_year', 'mean_age_birth_years', 'median_age_birth_years', 'with_any_age', 'coverage', 'mean_age_incl_estimates', 'median_age_incl_estimates']]
for (const b of Object.keys(bins).map(Number).sort()) {
  const x = bins[b]
  cr.push([`${b}-${String(b + 4).slice(2)}`, x.n, x.real.length, mean(x.real), median(x.real), x.all.length, Math.round(100 * x.all.length / x.n) + '%', mean(x.all), median(x.all)])
}
fs.writeFileSync(path.join(OUT, 'cohorts.csv'), cr.map(row => row.map(q).join(',')).join('\n') + '\n')

const st = {}; results.forEach(r => st[r.status] = (st[r.status] || 0) + 1)
console.log('library:', st, '| with an age:', ages.length, '| estimates:', ages.filter(a => a.est).length, '| exact dates:', out.filter(r => r[8] === 'exact date').length,
  '| library vs wikidata disagree:', out.filter(r => r[12] === 'NO').length)
console.log(cr.map(r => r.join('\t')).join('\n'))
