// Contrast of every text colour on the ground it sits on, per look. node contrast.mjs
// Passes when ink >= 7, soft and accent >= 4.5, faint >= 3 (large or secondary print), button text >= 4.5.
import fs from 'node:fs'
const looks = JSON.parse(fs.readFileSync(new URL('./looks.json', import.meta.url)))
const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2] }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05) }
let bad = 0
for (const [id, l] of Object.entries(looks)) {
  const v = l.vars
  const rows = [['ink on pane', v['--ink'], v['--pane'], 7], ['ink on rail', v['--ink'], v['--bg'], 7], ['soft on pane', v['--soft'], v['--pane'], 4.5], ['soft on rail', v['--soft'], v['--bg'], 4.5],
    ['soft on raise', v['--soft'], v['--raise'], 4.5], ['faint on pane', v['--faint'], v['--pane'], 3], ['accent on pane', v['--accent'], v['--pane'], 4.5], ['accent on raise', v['--accent'], v['--raise'], 4.5],
    ['button text', v['--on-accent'], v['--accent'], 4.5], ['error on pane', v['--error'], v['--pane'], 4.5], ['paper ink', v['--paper-ink'], v['--paper'], 7], ['paper soft', v['--paper-soft'], v['--paper'], 4.5],
    ['paper link', v['--paper-accent'], v['--paper'], 4.5]]
  for (const [what, a, b, min] of rows) { const r = ratio(a, b); if (r < min) { bad++; console.log(`FAIL ${id}: ${what} ${r.toFixed(2)} < ${min}`) } }
  console.log(id, rows.map(([w, a, b]) => `${w} ${ratio(a, b).toFixed(1)}`).join(' · '))
}
console.log(bad ? `${bad} failed` : 'all pass'); process.exit(bad ? 1 : 0)
