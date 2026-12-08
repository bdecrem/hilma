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
const VITAL = 'src/lib/semibart/ghost-vital.json'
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
    if (new Set(narrowed.map(h => h.uri)).size !== 1) return { status: 'ambiguous', candidates: named.map(h => h.label).join(' | ') }
    named = narrowed
  }
  const best = named[0]
  if (!best.b) return { status: 'no birth date in library' }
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
const out = [['id', 'name', 'fellowship', 'institution', 'field', 'birth_year', 'birth_date', 'age_at_fellowship', 'precision', 'source', 'library_heading', 'wikidata_birth_year', 'agree', 'note']]
const ages = []
rows.forEach((r, i) => {
  const L = results[i], wd = vital[r.id]?.born ?? null
  let by = null, date = null, src = '', precision = '', note = ''
  if (L.status === 'found') { by = L.y; date = L.date; src = 'Library of Congress' }
  else if (wd && r.year - wd >= 27 && r.year - wd <= 80) { by = wd; src = 'Wikidata' }
  if (L.candidates) note = 'library: ' + L.status + ': ' + L.candidates
  else if (L.status === 'ambiguous') note = 'library: several people of this name: ' + L.candidates
  else if (L.status !== 'found') note = 'library: ' + L.status
  const age = by ? ageOn(by, date, r.year) : null
  if (by) precision = date ? 'exact date' : 'birth year (±1)'
  const agree = L.status === 'found' && wd ? (L.y === wd ? 'yes' : 'NO') : ''
  if (age != null) ages.push({ year: r.year, age, dead: false })
  out.push([r.id, r.name, r.years, r.inst, r.field, by, date, age, precision, src, L.label || '', wd, agree, note])
})
fs.writeFileSync(path.join(OUT, 'fellows.csv'), out.map(row => row.map(q).join(',')).join('\n') + '\n')

// Cohorts: five-year bins by first fellowship year.
const bins = {}
rows.forEach(r => { const b = Math.floor(r.year / 5) * 5; (bins[b] ||= { n: 0, ages: [] }).n++ })
ages.forEach(a => bins[Math.floor(a.year / 5) * 5].ages.push(a.age))
const cr = [['cohort', 'fellows', 'with_age', 'coverage', 'mean_age', 'median_age', 'youngest', 'oldest']]
for (const b of Object.keys(bins).map(Number).sort()) {
  const a = bins[b].ages.slice().sort((x, y) => x - y)
  const mean = a.length ? (a.reduce((s, x) => s + x, 0) / a.length).toFixed(1) : ''
  const med = a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : ''
  cr.push([`${b}-${String(b + 4).slice(2)}`, bins[b].n, a.length, Math.round(100 * a.length / bins[b].n) + '%', mean, med, a[0] ?? '', a[a.length - 1] ?? ''])
}
fs.writeFileSync(path.join(OUT, 'cohorts.csv'), cr.map(row => row.map(q).join(',')).join('\n') + '\n')

const st = {}; results.forEach(r => st[r.status] = (st[r.status] || 0) + 1)
console.log('library:', st, '| with an age:', ages.length, '| exact dates:', out.filter(r => r[8] === 'exact date').length,
  '| library vs wikidata disagree:', out.filter(r => r[12] === 'NO').length)
console.log(cr.map(r => r.join('\t')).join('\n'))
