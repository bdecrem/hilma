#!/usr/bin/env node
// Tools the lead model may ask for during a night build (OLA-558). They run on the Studio, outside the
// builder's sandbox, called by the loop on the model's behalf: the model never holds a key.
//   node apps/city-build/tools.mjs search "<query>"            web search, 6 results
//   node apps/city-build/tools.mjs read <url>                  one page as plain text (8,000 characters)
//   node apps/city-build/tools.mjs image <out.png> "<prompt>" [width height]   a picture, made on this machine
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'

const HOME = os.homedir()
// The search key is the one Ola's own gateway uses; it is read here and sent only to the search service.
function searchKey() {
  const f = process.env.OLA_GATEWAY_ENV || path.join(HOME, '.ola/gateway.env')
  const m = existsSync(f) && readFileSync(f, 'utf8').match(/^SEARCH_API_KEY=(.+)$/m)
  if (!m) throw new Error('no search key on this machine')
  return m[1].trim().replace(/^["']|["']$/g, '')
}
const plain = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim()

export async function search(query, count = 6) {
  const u = new URL('https://api.search.brave.com/res/v1/web/search'); u.searchParams.set('q', String(query).slice(0, 300)); u.searchParams.set('count', String(count))
  const r = await fetch(u, { headers: { 'X-Subscription-Token': searchKey(), Accept: 'application/json' }, signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(`search answered ${r.status}`)
  const j = await r.json()
  return (j.web?.results || []).slice(0, count).map((x) => ({ title: plain(x.title), url: x.url, about: plain(x.description).slice(0, 300) }))
}

export async function read(url, cap = 8000) {
  const u = new URL(url); if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('only web pages')
  const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh) reader', Accept: 'text/html,text/plain' }, redirect: 'follow', signal: AbortSignal.timeout(25000) })
  if (!r.ok) throw new Error(`the page answered ${r.status}`)
  const type = r.headers.get('content-type') || ''; if (!/text|html|json|xml/.test(type)) throw new Error(`not a text page (${type})`)
  let t = (await r.text()).slice(0, 1500000)
  t = t.replace(/<(script|style|noscript|svg|nav|footer|header|form)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n')
  t = t.split('\n').map(plain).filter((l) => l.length > 40).join('\n')
  return t.slice(0, cap)
}

// A picture from FLUX.1 schnell (Black Forest Labs, open weights, 4-bit) through mflux, on this machine.
// Not FLUX.2 klein: its text encoder is a Qwen model, and a Chinese-lab model needs Bart's yes (Nov 28).
const MFLUX = process.env.OLA_MFLUX || path.join(HOME, 'big-test/imgtool/venv/bin/mflux-generate')
// Bart, Nov 28: "We are use Apple for image". Pictures come from Apple's Image Playground through the small
// Swift command in ~/big-test/imgtool (ImageCreator). No quiet fallback: if Apple refuses, the caller is told.
// Apple's command answered "notSupported" on macOS 27.2.1 (three ways, Nov 28), so Bart chose the open model
// below ("1"). OLA_IMAGE=apple tries Apple's again.
const APPLE = process.env.OLA_IMGTOOL || path.join(HOME, 'big-test/imgtool/imgtool')
export function image(out, prompt, width = 768, height = 768, seed = 0) {
  if (process.env.OLA_IMAGE === 'apple') {
    if (!existsSync(APPLE)) throw new Error("Apple's image command is not installed on this machine")
    mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); const t0 = Date.now()
    const r = spawnSync(APPLE, [path.resolve(out), String(prompt).slice(0, 1200), 'illustration'], { encoding: 'utf8', timeout: 300000 })
    if (r.status !== 0 || !existsSync(out)) throw new Error(`no picture from Apple's Image Playground: ${String(r.stderr || r.error || '').trim().split('\n').pop().slice(0, 200)}`)
    return { file: path.resolve(out), seconds: Math.round((Date.now() - t0) / 1000) }
  }
  if (!existsSync(MFLUX)) throw new Error('the image tool is not installed on this machine')
  mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
  const snap = (n) => Math.max(256, Math.min(1024, Math.round(Number(n) / 16) * 16))
  const t0 = Date.now()
  const r = spawnSync(MFLUX, ['--model', 'madroid/flux.1-schnell-mflux-4bit', '--base-model', 'schnell', '--steps', '4', '--width', String(snap(width)), '--height', String(snap(height)), '--seed', String(seed || Math.floor(Math.random() * 1e6)), '--prompt', String(prompt).slice(0, 1200), '--output', path.resolve(out)], { encoding: 'utf8', timeout: 600000 })
  if (r.status !== 0 || !existsSync(out)) throw new Error(`no picture: ${String(r.stderr || r.error || '').trim().split('\n').slice(-2).join(' ').slice(0, 300)}`)
  return { file: path.resolve(out), seconds: Math.round((Date.now() - t0) / 1000) }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, a, b, c, d] = process.argv.slice(2)
  try {
    if (cmd === 'search') console.log(JSON.stringify(await search(a), null, 1))
    else if (cmd === 'read') console.log(await read(a))
    else if (cmd === 'image') console.log(JSON.stringify(image(a, b, c || 768, d || 768)))
    else { console.error('usage: tools.mjs search "<query>" | read <url> | image <out.png> "<prompt>" [width height]'); process.exit(2) }
  } catch (e) { console.error(`failed: ${e.message}`); process.exit(1) }
}
