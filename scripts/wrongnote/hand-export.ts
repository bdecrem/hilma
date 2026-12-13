// Writes the Wrong Note hand as SVG files, every state the app shows, for both styles and both hands.
//   node --experimental-strip-types scripts/wrongnote/hand-export.ts
// Out: public/design/wrong-note/hand/ (served at ola.cx/design/wrong-note/hand/) and
// apps/wrongnote/branding/hand/ (the copy that goes into the app).
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { handSvg, type HandOptions } from '../../src/lib/wrongnote/hand.ts'

const outs = ['public/design/wrong-note/hand', 'apps/wrongnote/branding/hand']
const files: [string, HandOptions][] = []
for (const style of ['ink', 'woodcut'] as const) {
  for (const right of [true, false]) {
    const h = right ? 'right' : 'left'
    files.push([`${style}-${h}-rest.svg`, { style, right }])
    files.push([`${style}-${h}-rest-small.svg`, { style, right, small: true }])
    for (const f of [1, 2, 3, 4, 5]) {
      files.push([`${style}-${h}-${f}-down.svg`, { style, right, down: f }])
      files.push([`${style}-${h}-${f}-next.svg`, { style, right, next: f }])
    }
    files.push([`${style}-${h}-thumb-tucked.svg`, { style, right, tuck: true, down: 1 }])
  }
}
for (const dir of outs) {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  files.forEach(([name, o]) => writeFileSync(join(dir, name), handSvg({ ...o, seed: 7 }) + '\n'))
}
// A plain list for the web copy, so each file can be opened or saved from the designs page.
const rows = files.map(([n]) => `<li><a href="${n}"><img src="${n}" width="120" height="100" alt=""></a><a href="${n}">${n}</a></li>`).join('\n')
writeFileSync(join(outs[0], 'index.html'), `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width">
<title>Wrong Note hand, SVG files</title>
<style>body{background:#0A0B11;color:#E4DDCB;font:15px/1.4 system-ui,sans-serif;margin:32px}a{color:#C9A45C}ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:20px}li{display:flex;flex-direction:column;gap:6px}img{background:#13141D;border-radius:8px}</style>
<h1>Wrong Note hand</h1><p>${files.length} SVG files, 240 by 200. Click one to open it; right-click to save it.</p>
<ul>${rows}</ul>
`)
console.log(`${files.length} files in ${outs.join(' and ')}`)
