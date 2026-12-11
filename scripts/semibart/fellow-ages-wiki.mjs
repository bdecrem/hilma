// Free second pass for fellow-ages.mjs: English Wikipedia's own search for fellows still without an age.
// For each: search "Full Name" plus the field, take a page whose title is the name, read its opening
// paragraph, and accept "(born 1942)" or "(1942–2010)" only when the paragraph names the field or the
// institution (or the word scholar/professor/scientist). Writes into scripts/semibart/fellow-ages-web.json
// (source "Wikipedia"), never over an entry already there. Usage: node scripts/semibart/fellow-ages-wiki.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CSV = path.join(os.homedir(), 'Desktop', 'casbs-ages', 'fellows.csv')
const WEB = 'scripts/semibart/fellow-ages-web.json'
const CACHE = path.join(os.homedir(), '.cache', 'casbs-ages')
const UA = 'casbs-ages/1.0 (a small research script; one request at a time)'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()

function parseCsv(t) {
  const rows = []; let row = [], f = '', q = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++ } else if (c === '"') q = false; else f += c }
    else if (c === '"') q = true
    else if (c === ',') { row.push(f); f = '' }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = '' }
    else f += c
  }
  const [h, ...rest] = rows
  return rest.map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])))
}

async function get(url) {
  const file = path.join(CACHE, 'wp-' + Buffer.from(url).toString('base64url').slice(-150) + '.json')
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
  for (let a = 0; a < 5; a++) {
    const res = await fetch(url, { headers: { 'user-agent': UA } }).catch(() => null)
    if (res && res.ok) { const j = await res.json(); fs.writeFileSync(file, JSON.stringify(j)); await sleep(200); return j }
    await sleep(2000 * (a + 1))
  }
  return null
}

const rows = parseCsv(fs.readFileSync(CSV, 'utf8')).filter(r => !r.age_at_fellowship)
const web = fs.existsSync(WEB) ? JSON.parse(fs.readFileSync(WEB, 'utf8')) : {}
let found = 0
for (const r of rows) {
  if (web[r.id]) continue
  const name = r.name.replace(/\(.*?\)/g, '').trim()
  const s = await get(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=5&srsearch=${encodeURIComponent(`"${name}" ${r.field}`)}`)
  const titles = (s?.query?.search || []).map(x => x.title).filter(t => norm(t.replace(/\(.*?\)/g, '')) === norm(name))
  for (const title of titles) {
    const p = await get(`https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&format=json&redirects=1&titles=${encodeURIComponent(title)}`)
    const page = Object.values(p?.query?.pages || {})[0]
    const intro = (page?.extract || '').slice(0, 1200)
    const m = intro.match(/\((?:[^()]*?;\s*)?(?:born\s+(?:[A-Z][a-z]+\s+\d{1,2},\s+)?(?:\d{1,2}\s+[A-Z][a-z]+\s+)?(\d{4})|(?:[A-Z][a-z]+\s+\d{1,2},\s+|\d{1,2}\s+[A-Z][a-z]+\s+)?(\d{4})\s*[–-])/)
    if (!m) continue
    const y = +(m[1] || m[2])
    const hay = norm(intro)
    const fits = [...norm(r.field).split(' '), ...norm(r.institution).split(' ')].filter(w => w.length > 4 && !['university', 'college', 'institute', 'school', 'state'].includes(w)).some(w => hay.includes(w))
      || /\b(scholar|professor|scientist|psychologist|economist|sociologist|anthropologist|historian|philosopher|linguist|political|statistician|psychiatrist|legal)\b/.test(hay)
    const age = +r.fellowship.slice(0, 4) - y
    if (!fits || age < 27 || age > 80) continue
    web[r.id] = { born: y, source: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`, evidence: intro.slice(0, 110).replace(/\s+/g, ' ') }
    found++
    break
  }
}
fs.writeFileSync(WEB, JSON.stringify(web, null, 1))
console.log(`wikipedia: ${found} new of ${rows.length} without an age`)
