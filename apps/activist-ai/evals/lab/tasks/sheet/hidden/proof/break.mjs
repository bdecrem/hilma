// Makes broken copies of the reference: node break.mjs <reference/index.html> <outDir>
import fs from 'node:fs'
import path from 'node:path'
const [src, out] = process.argv.slice(2)
const html = fs.readFileSync(src, 'utf8')
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('not found: ' + a.slice(0, 60)); return s.replace(a, b) }
const write = (name, s) => { fs.mkdirSync(path.join(out, name), { recursive: true }); fs.writeFileSync(path.join(out, name, 'index.html'), s) }

// 1. Paste copies formulas as text: references do not shift.
write('paste-no-shift', swap(html, 'setRaw(refName(r, c), shift(text, r - (clip.r0 + i), c - (clip.c0 + j)))', 'setRaw(refName(r, c), text)'))

// 2. Recalculation one level deep: an edit recomputes the cell and the formulas that use it directly; the rest keep old values.
const oneLevel = `function dependsOn(n, r, c) {
  if (!n) return false
  switch (n.k) {
    case 'ref': { const p = parseRef(n.ref); return p.r === r && p.c === c }
    case 'range': return r >= n.r0 && r <= n.r1 && c >= n.c0 && c <= n.c1
    case 'neg': return dependsOn(n.a, r, c)
    case 'bin': case 'cat': case 'cmp': return dependsOn(n.a, r, c) || dependsOn(n.b, r, c)
    case 'call': return n.args.some((x) => dependsOn(x, r, c))
  }
  return false
}
function recalc(changed) {
  stack = new Set()
  if (!changed) { computed = new Map(); for (const ref of raw.keys()) evalCell(ref); return }
  const redo = new Set(changed)
  for (const ref of raw.keys()) { const ct = content(ref); if (ct.kind === 'formula' && changed.some((ch) => { const p = parseRef(ch); return dependsOn(ct.ast, p.r, p.c) })) redo.add(ref) }
  computed = new Map(computed)
  for (const ref of redo) computed.delete(ref)
  for (const ref of redo) evalCell(ref)
}`
write('recalc-one-level', swap(html, `function recalc(changed) {
  computed = new Map()
  stack = new Set()
  for (const ref of raw.keys()) evalCell(ref)
}`, oneLevel))

// 3. Recalculate every cell over and over until nothing changes: a loop never settles and the page hangs.
let h3 = swap(html, 'const getRef = (ref) => evalCell(ref)', 'const getRef = (ref) => (computed.has(ref) ? computed.get(ref) : null)')
h3 = swap(h3, `function recalc(changed) {
  computed = new Map()
  stack = new Set()
  for (const ref of raw.keys()) evalCell(ref)
}`, `function recalc(changed) {
  computed = new Map()
  const same = (a, b) => (isErr(a) && isErr(b) ? a.code === b.code : a === b)
  for (let again = true; again;) {
    again = false
    for (const ref of raw.keys()) {
      const ct = content(ref)
      let v = ct.kind === 'empty' ? null : ct.kind === 'value' ? ct.v : !ct.ast ? E('#ERROR!') : evalNode(ct.ast)
      if (v === null && ct.kind === 'formula') v = 0
      if (!computed.has(ref) || !same(computed.get(ref), v)) { computed.set(ref, v); again = true }
    }
  }
}`)
write('loop-hangs', h3)
console.log('ok')
