#!/usr/bin/env node
// The art experiment (Bart, Nov 29, OLA-558): before a night build, make the same things two ways and compare.
//   drawn in code: Inkmini writes SVG.       painted: Inkmini writes the prompt, the image model on this machine paints.
// Map, structures (in three growth stages, at different sizes) and characters. Inkmini's own eye picks one of
// each pair from a screenshot; everything lands on one page for Bart to pick too.
//   node apps/city-build/art-test.mjs [--out ~/city-build/art-test]
// This script holds no art direction: the style guide, the drawings and the prompts are the model's.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import path from 'node:path'
import * as tools from './tools.mjs'

const args = process.argv.slice(2), OUT = path.resolve((args[args.indexOf('--out') + 1] && args.includes('--out')) ? args[args.indexOf('--out') + 1].replace(/^~/, homedir()) : path.join(homedir(), 'city-build/art-test'))
mkdirSync(OUT, { recursive: true })
const log = (s) => { const l = `${new Date().toLocaleTimeString('en-US', { hour12: false })} ${s}`; console.log(l); writeFileSync(path.join(OUT, 'log.txt'), l + '\n', { flag: 'a' }) }
const key = readFileSync(path.join(homedir(), '.ola/model-key'), 'utf8').trim()
async function ask(content, max = 12000) {
  const t0 = Date.now()
  const r = await fetch('http://127.0.0.1:8080/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(20 * 60000),
    body: JSON.stringify({ model: 'inkling', max_tokens: max, reasoning_effort: 'medium', messages: [{ role: 'user', content }] }) })
  const j = await r.json(); return { text: j.choices?.[0]?.message?.content || '', seconds: Math.round((Date.now() - t0) / 1000), tokens: j.usage?.completion_tokens || 0 }
}
const svgs = (text) => [...text.matchAll(/<svg[\s\S]*?<\/svg>/g)].map((m) => m[0])
const lines = (text, n) => text.split('\n').map((l) => l.replace(/^\s*(?:\d+[.)]|[-*])\s*/, '').replace(/^(?:prompt|stage)\s*\d*\s*:\s*/i, '').trim()).filter((l) => l.length > 25).slice(0, n)

// What is made. Sizes in pixels; a cell of the map is 128.
const STAGES = ['an empty plot of land, staked out', 'under construction', 'finished and lived in, lit']
const THINGS = [
  { id: 'map', kind: 'map', w: 768, h: 512, what: 'a patch of the town map seen from above at a slight angle: grass, a river that bends, a road with one corner and one crossing, a few trees. No buildings.', stages: 1 },
  { id: 'house', kind: 'structure', w: 256, h: 256, what: 'a small house that fills one cell of the map', stages: 3 },
  { id: 'church', kind: 'structure', w: 256, h: 384, what: 'a church with a tower, two cells tall', stages: 3 },
  { id: 'park', kind: 'structure', w: 384, h: 256, what: 'a park that covers six cells of the map (three wide, two deep): paths, trees, a pond, benches', stages: 3 },
  { id: 'baker', kind: 'character', w: 512, h: 512, what: 'a portrait of Bram the baker, a townsperson the player talks with', stages: 1 },
  { id: 'gardener', kind: 'character', w: 512, h: 512, what: 'a portrait of Wren the gardener, a townsperson the player talks with', stages: 1 },
]

const results = existsSync(path.join(OUT, 'results.json')) ? JSON.parse(readFileSync(path.join(OUT, 'results.json'), 'utf8')) : {}
const save = () => writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1))

// 1. The style, by the model, once: both ways draw from it.
if (!results.style) {
  const r = await ask(`You are the art director of a cozy city-builder game played in a web browser. Its map is a grid of square cells; buildings sit on the cells and grow in stages (empty plot, under construction, finished). Townspeople talk with the player.
Write the game's art style guide in at most 180 words: the look in one sentence, the point of view for map and buildings, a palette of 8 colors as hex codes with what each is for, line and shadow rules, and what to avoid. It must suit BOTH pictures drawn in code (SVG shapes) and pictures painted by an image model. Plain text only.`, 4000)
  results.style = r.text.trim(); log(`style guide: ${r.seconds} s, ${results.style.length} characters`); save()
}

for (const t of THINGS) {
  const R = results[t.id] ||= { ...t }
  const stageList = t.stages === 3 ? STAGES.map((s, i) => `${i + 1}. ${s}`).join('\n') : ''
  // 2. Drawn in code.
  if (!R.code) {
    const r = await ask(`THE GAME'S ART STYLE GUIDE\n\n${results.style}\n\nDraw this as SVG, by hand, in that style: ${t.what}.\n${t.stages === 3 ? `Draw it THREE times, as three separate SVGs, one per growth stage, in this order. The three must clearly be the same place at the same size and angle:\n${stageList}\n` : ''}Each SVG: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t.w} ${t.h}" width="${t.w}" height="${t.h}">, shapes only (no text, no images, no scripts), transparent outside the drawing${t.kind === 'map' ? ' is not needed: fill the whole view' : ''}. Take care: this is the game's real art, not a sketch. Answer with the SVG${t.stages === 3 ? 's' : ''} only.`, 30000)
    R.code = svgs(r.text).slice(0, t.stages); R.codeSeconds = r.seconds; R.codeTokens = r.tokens
    R.code.forEach((s, i) => writeFileSync(path.join(OUT, `${t.id}-code-${i + 1}.svg`), s))
    log(`${t.id}, drawn in code: ${R.code.length} of ${t.stages} drawings, ${r.seconds} s, ${r.tokens} tokens`); save()
  }
  // 3. Painted: the model writes the prompts, the image model paints them (one seed per thing, so stages can match).
  if (!R.prompts) {
    const r = await ask(`THE GAME'S ART STYLE GUIDE\n\n${results.style}\n\nAn image model will paint this for the game: ${t.what}.\nWrite the prompt for it${t.stages === 3 ? `, THREE prompts, one per growth stage, in this order, worded so the three pictures show the same place from the same angle:\n${stageList}` : ''}. Each prompt is one line of at most 70 words: subject, point of view, style, colors, background (plain, one flat color${t.kind === 'map' ? '; for the map, fill the whole picture' : ''}), no words in the picture. Answer with ${t.stages === 3 ? 'three numbered lines' : 'the one line'} only.`, 4000)
    R.prompts = lines(r.text, t.stages); R.promptSeconds = r.seconds; save()
  }
  if (!R.painted) {
    R.painted = []; R.paintSeconds = 0; const seed = 1000 + THINGS.indexOf(t) * 7
    for (let i = 0; i < R.prompts.length; i++) { try { const im = tools.image(path.join(OUT, `${t.id}-paint-${i + 1}.png`), R.prompts[i], t.w, t.h, seed); R.painted.push(`${t.id}-paint-${i + 1}.png`); R.paintSeconds += im.seconds } catch (e) { log(`${t.id}, painting ${i + 1} failed: ${e.message}`) } }
    log(`${t.id}, painted: ${R.painted.length} of ${t.stages} pictures, ${R.paintSeconds} s`); save()
  }
}

// 4. One page: every pair side by side. A is drawn in code, B is painted.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
const row = (t, R, where) => `<section id="${t.id}"><h2>${esc(t.id)} <small>${esc(t.what)}</small></h2>
<div class="pair"><div><h3>A · drawn in code <small>${R.codeSeconds} s</small></h3><div class="set">${(R.code || []).map((_, i) => `<img src="${where}${t.id}-code-${i + 1}.svg" width="${t.w / (t.kind === 'map' ? 1.4 : t.stages === 3 ? 1.5 : 1.6)}">`).join('')}</div></div>
<div><h3>B · painted by the image model <small>${R.paintSeconds} s</small></h3><div class="set">${(R.painted || []).map((f) => `<img src="${where}${f}" width="${t.w / (t.kind === 'map' ? 1.4 : t.stages === 3 ? 1.5 : 1.6)}">`).join('')}</div></div></div>
${t.stages === 3 ? '<p class="st">left to right: empty plot · under construction · finished</p>' : ''}PICK</section>`
const CSS = `body{margin:0;background:#f3efe6;color:#1d1b18;font:16px/1.5 -apple-system,Helvetica,Arial,sans-serif}main{max-width:1500px;margin:0 auto;padding:32px 24px 80px}h1{font:600 30px/1.2 Georgia,serif;margin:0 0 6px}h2{font:600 22px Georgia,serif;margin:40px 0 4px;border-top:2px solid #1d1b18;padding-top:14px;text-transform:capitalize}h2 small,h3 small{font:400 14px -apple-system,Helvetica,sans-serif;color:#6b665c;text-transform:none}h3{font-size:15px;margin:10px 0 6px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:28px}.set{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end}.set img{background:#fff;border:1px solid #d8d2c4;max-width:100%;height:auto}.st{color:#6b665c;font-size:14px;margin:6px 0}.pick{background:#fff;border-left:4px solid #1f6f5c;padding:8px 12px;margin:10px 0 0}pre{white-space:pre-wrap;background:#fff;padding:12px;border:1px solid #d8d2c4;font:13px/1.45 ui-monospace,Menlo,monospace}@media(max-width:900px){.pair{grid-template-columns:1fr}}`

// 5. Inkmini's own eye: a screenshot of each pair, one question.
const pw = createRequire(path.join(homedir(), 'night-town-tools/'))('playwright'), browser = await pw.chromium.launch({ headless: true })
for (const t of THINGS) {
  const R = results[t.id]; if (R.pick || !(R.code || []).length || !(R.painted || []).length) continue
  const html = path.join(OUT, `pair-${t.id}.html`); writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>${CSS}</style><main>${row(t, R, '').replace('PICK', '')}</main>`)
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } }); await page.goto(`file://${html}`); await page.waitForTimeout(500)
  const shot = path.join(OUT, `pair-${t.id}.png`); await page.screenshot({ path: shot, fullPage: true }); await page.close()
  const r = await ask([{ type: 'text', text: `This is art for a cozy city-builder game: ${t.what}. Set A (left) was drawn in code; set B (right) was painted by an image model.${t.stages === 3 ? ' Each set shows three growth stages, left to right: empty plot, under construction, finished.' : ''}
Answer in this form, nothing else:
PICK: A or B (the one a player would rather see in the game)
WHY: one sentence
${t.stages === 3 ? 'STAGES MATCH: for A, then for B: do the three pictures look like the same place growing? yes / partly / no\n' : ''}FAULTS A: what is wrong or ugly in A, one line
FAULTS B: what is wrong or ugly in B, one line` }, { type: 'image_url', image_url: { url: `data:image/png;base64,${readFileSync(shot).toString('base64')}` } }], 3000)
  R.pick = r.text.trim(); log(`${t.id}, Inkmini's eye (${r.seconds} s): ${R.pick.replace(/\s+/g, ' ').slice(0, 200)}`); save()
}
await browser.close()

writeFileSync(path.join(OUT, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Art experiment: drawn in code against painted</title><style>${CSS}</style><main>
<h1>Art experiment: drawn in code against painted</h1><p>Nov 29, 2026. Everything here was made on the Mac Studio. A is SVG written by Inkmini. B is a prompt written by Inkmini and painted by the image model (FLUX.1 schnell). Under each pair is what Inkmini's own eye said when shown the pair.</p>
${THINGS.map((t) => row(t, results[t.id], '').replace('PICK', `<div class="pick"><strong>Inkmini's eye:</strong><br>${esc(results[t.id].pick || '(no answer)').replace(/\n/g, '<br>')}</div>`)).join('\n')}
<h2>The style guide Inkmini wrote first</h2><pre>${esc(results.style)}</pre>
<h2>The prompts it wrote for the image model</h2><pre>${esc(THINGS.map((t) => `${t.id}\n${(results[t.id].prompts || []).map((p, i) => `  ${i + 1}. ${p}`).join('\n')}`).join('\n\n'))}</pre>
</main></html>`)
log(`done: ${path.join(OUT, 'index.html')}`)
