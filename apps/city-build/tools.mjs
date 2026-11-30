#!/usr/bin/env node
// Tools the lead model may ask for during a night build (OLA-558). They run on the Studio, outside the
// builder's sandbox, called by the loop on the model's behalf: the model never holds a key.
//   node apps/city-build/tools.mjs search "<query>"            web search, 6 results
//   node apps/city-build/tools.mjs read <url>                  one page as plain text (8,000 characters)
//   node apps/city-build/tools.mjs image <out.png> "<prompt>" [width height]   a picture, made on this machine
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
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
// The flat background of a painted picture made transparent (cutout.py, beside this file). Returns what it said.
export function cutout(file) {
  const py = path.join(HOME, 'big-test/imgtool/venv/bin/python'), r = spawnSync(existsSync(py) ? py : 'python3', [path.join(import.meta.dirname, 'cutout.py'), path.resolve(file)], { encoding: 'utf8', timeout: 120000 })
  return String(r.stdout || r.stderr || '').trim().split('\n').pop().slice(0, 160)
}
// A drawing in code: Ola's own model writes SVG. One request can ask for a matching set (growth stages, walk
// frames): every <svg> in the answer is one drawing. Learned Nov 29: a set drawn in one request stays matched
// in size and angle; without "this is the real art" the drawings come out as sketches.
export async function draw(what, width = 256, height = 256, style = '') {
  const key = readFileSync(path.join(HOME, '.ola/model-key'), 'utf8').trim(), t0 = Date.now()
  const r = await fetch('http://127.0.0.1:8080/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(20 * 60000),
    body: JSON.stringify({ model: 'inkling', max_tokens: 30000, reasoning_effort: 'medium', messages: [{ role: 'user', content: `${style ? `THE ART STYLE OF THIS PROJECT\n\n${String(style).slice(0, 3000)}\n\n` : ''}Draw this as SVG, by hand, with care: it is the real art of a finished product, not a sketch.\n\n${String(what).slice(0, 3000)}\n\nIf the description asks for several drawings (stages, frames, versions), answer with that many separate SVGs in the order asked; they must show the same thing at the same size, from the same angle, in the same colors, so that they can replace each other on the screen.\nEach SVG: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">. Shapes, paths and gradients only: no text, no <image>, no scripts, no outside files. Transparent wherever nothing is drawn. Fill the view: the subject reaches close to the edges. Answer with the SVG code only.` }] }) })
  const text = (await r.json()).choices?.[0]?.message?.content || ''
  return { svgs: [...text.matchAll(/<svg[\s\S]*?<\/svg>/g)].map((m) => m[0]).filter((x) => !/<script|<image|<foreignObject|href\s*=\s*["']https?:/i.test(x)), seconds: Math.round((Date.now() - t0) / 1000) }
}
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

// Character talk for a game (Bart, Nov 28: "option 1"): a small relay on this machine. The game's server posts
// { system, messages: [{ role: 'user'|'assistant', content }] } to TALK_URL and gets { reply } from Ola's own
// model. The relay holds the model's key, so no game file ever does. Loopback only, short answers.
export function serveTalk(port = 4480) {
  const key = () => readFileSync(path.join(HOME, '.ola/model-key'), 'utf8').trim()
  const srv = createServer(async (req, res) => {
    const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
    if (req.method !== 'POST' || !req.url.startsWith('/talk')) return send(404, { error: 'POST /talk' })
    let raw = ''; for await (const c of req) { raw += c; if (raw.length > 60000) return send(413, { error: 'too long' }) }
    try {
      const j = JSON.parse(raw || '{}'), msgs = (Array.isArray(j.messages) ? j.messages : []).slice(-20).filter((m) => m && (m.role === 'user' || m.role === 'assistant')).map((m) => ({ role: m.role, content: String(m.content || '').slice(0, 2000) }))
      if (!msgs.length) return send(400, { error: 'messages: [{ role: "user", content: "..." }] is needed' })
      const r = await fetch('http://127.0.0.1:8080/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${key()}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(120000),
        body: JSON.stringify({ model: 'inkling', max_tokens: 1200, reasoning_effort: 'low', messages: [{ role: 'system', content: `${String(j.system || 'You are a character in a game.').slice(0, 3000)}\nAnswer in character, in at most three short sentences.` }, ...msgs] }) })
      const out = await r.json(); const reply = String(out.choices?.[0]?.message?.content || '').trim()
      return reply ? send(200, { reply }) : send(502, { error: 'the model gave no reply' })
    } catch (e) { return send(502, { error: String(e.message).slice(0, 200) }) }
  })
  srv.listen(port, '127.0.0.1'); return srv
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, a, b, c, d] = process.argv.slice(2)
  try {
    if (cmd === 'search') console.log(JSON.stringify(await search(a), null, 1))
    else if (cmd === 'read') console.log(await read(a))
    else if (cmd === 'image') console.log(JSON.stringify(image(a, b, c || 768, d || 768)))
    else if (cmd === 'talk') { serveTalk(Number(a) || 4480); console.log(`talk relay on http://127.0.0.1:${Number(a) || 4480}/talk`) }
    else { console.error('usage: tools.mjs search "<query>" | read <url> | image <out.png> "<prompt>" [width height]'); process.exit(2) }
  } catch (e) { console.error(`failed: ${e.message}`); process.exit(1) }
}
