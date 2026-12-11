#!/usr/bin/env node
// How long Kit's local voice takes, stage by stage, on a talk session marked "test": a spoken
// question (macOS `say`, nothing played aloud) goes to the Studio at the pace of a microphone, the
// way the phone sends it (96 ms posts, the first piece of the reply spoken at its first clause),
// and every step to the first sound of the reply is timed from the moment the question ends.
// Then a second line is spoken over the reply, to time how fast a cut-in is seen.
//   node scripts/venture/voice-latency.mjs [base]      (the key: VENTURE_KEY, or apps/venture/private/KEY)
//   QUESTION="..." to ask something else; OLD=1 for the phone as it was before Dec 11, 2026
//   (256 ms posts, whole sentences).
// Prints times only (and the words of the test question and reply). The voice token is never printed.
// The same numbers for a paid meeting come from ElevenLabs itself (GET /v1/convai/conversations/<id>,
// conversation_turn_metrics per turn).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const base = process.argv[2] || 'https://ola.cx'
const keyFile = new URL('../../apps/venture/private/KEY', import.meta.url)
const key = process.env.VENTURE_KEY || (existsSync(keyFile) ? readFileSync(keyFile, 'utf8').trim() : '')
if (!key) throw new Error('VENTURE_KEY is not set and apps/venture/private/KEY is missing')
const OLD = process.env.OLD === '1'
const QUESTION = process.env.QUESTION || 'In two sentences, what is the most important thing on the board this week?'
const CHUNK = (OLD ? 4096 : 1536) * 2 // bytes of 16 kHz int16 in one post: 256 ms before, 96 ms now

const dir = mkdtempSync(path.join(os.tmpdir(), 'kit-latency-'))
function spoken(text, name) {
  const aiff = path.join(dir, `${name}.aiff`)
  const pcm = path.join(dir, `${name}.pcm`)
  execFileSync('say', ['-o', aiff, text])
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', aiff, '-ac', '1', '-ar', '16000', '-f', 's16le', pcm])
  // `say` leaves quiet at both ends: cut it, so "the question ends" is the last loud sample.
  const b = readFileSync(pcm)
  const loud = (i) => Math.abs(b.readInt16LE(i * 2)) > 600
  let a = 0
  let z = b.length / 2 - 1
  while (a < z && !loud(a)) a++
  while (z > a && !loud(z)) z--
  return b.subarray(a * 2, (z + 1) * 2)
}
const silence = (ms) => Buffer.alloc(Math.round(ms * 16) * 2)
const question = spoken(QUESTION, 'question')
const cutIn = spoken('Wait, stop for a second.', 'cutin')

const j = (r) => r.json()
const s = await fetch(`${base}/api/venture/talk/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, local: true }) }).then(j)
if (!s.local) throw new Error(`talk session: ${s.error ?? 'no local voice'}`)
const voice = (p, q = '') => `${s.local.url.replace(/\/$/, '')}/${p}?t=${encodeURIComponent(s.local.token)}${q}`
const post = (p, body, q) => fetch(voice(p, q), { method: 'POST', headers: { 'content-type': 'text/plain' }, body })

const now = () => performance.now()
const call = (await post('call').then(j)).call
const t = {} // moments, in ms on one clock
const events = []
let stream = Buffer.concat([silence(1200), question, silence(60_000)])
let sent = 0 // bytes of `stream` sent
let started = 0
let stop = false
let playingUntil = 0
const trips = []

// The phone's loop: one post after another, each carrying what the microphone gathered meanwhile.
async function micLoop() {
  started = now()
  while (!stop) {
    const due = Math.floor(((now() - started) / 1000) * 16000) * 2
    if (due - sent < CHUNK) {
      await new Promise((r) => setTimeout(r, 10))
      continue
    }
    const body = stream.subarray(sent, due)
    sent = due
    const t0 = now()
    const r = await post(`call/${call}/audio`, body, !OLD && now() < playingUntil ? '&k=1' : '').then(j)
    trips.push(now() - t0)
    for (const e of r.events ?? []) {
      events.push({ ...e, at: now() })
      if (e.type === 'speech_stopped' && !t.stopped) t.stopped = now()
      if (e.type === 'transcript' && !t.transcript) (t.transcript = now()), reply(e.text)
      if (e.type === 'speech_started' && t.cutSpoken && !t.cutSeen) t.cutSeen = now()
    }
  }
}

// The first piece to speak: before Dec 11 the first whole sentence; now the first clause of four
// words or more (KitSentences in OlaKit, the same rule).
function firstPiece(pending) {
  const sentence = pending.match(/[.!?]["')\]]?\s+/)
  if (OLD) return sentence ? sentence.index + sentence[0].length : -1
  for (const m of pending.matchAll(/[,;:]\s+|\s[—–]\s+|[.!?]["')\]]?\s+/g)) {
    const end = m.index + m[0].length
    if (/[.!?]/.test(m[0]) || pending.slice(0, end).trim().split(/\s+/).length >= 4) return end
  }
  return -1
}

let done
const finished = new Promise((r) => (done = r))
async function reply(text) {
  console.log(`heard: "${text}"`)
  const res = await fetch(`${base}/api/venture/talk/reply`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, session: s.session, text }) })
  let pending = ''
  let all = ''
  const dec = new TextDecoder()
  let first = true
  const say = async (piece) => {
    t.firstPiece = now()
    t.firstPieceText = piece
    const pcm = Buffer.from(await post(`call/${call}/speak`, piece).then((r) => r.arrayBuffer()))
    t.firstAudio = now()
    t.firstAudioSeconds = pcm.length / 48000
    playingUntil = now() + 20_000 // Kit goes on talking: the rest of the reply follows
    // He cuts in one second into the reply.
    setTimeout(() => {
      const at = Math.floor(((now() - started) / 1000) * 16000) * 2 + 2 * CHUNK
      stream = Buffer.concat([stream.subarray(0, at), cutIn, silence(60_000)])
      t.cutSpoken = started + (at / 2 / 16000) * 1000
    }, 1000)
  }
  for await (const c of res.body) {
    const piece = dec.decode(c, { stream: true })
    if (!t.firstWords && piece.trim()) t.firstWords = now()
    pending += piece
    all += piece
    const end = first ? firstPiece(pending) : -1
    if (end > 0) {
      first = false
      void say(pending.slice(0, end).trim())
    }
  }
  t.replyDone = now()
  if (first) await say(all.trim()) // one sentence with nothing after it: spoken when the reply ends
  console.log(`reply: "${all.trim().slice(0, 240)}"`)
  const wait = Date.now()
  while (!t.cutSeen && Date.now() - wait < 8000) await new Promise((r) => setTimeout(r, 50))
  done()
}

const loop = micLoop()
await Promise.race([finished, new Promise((r) => setTimeout(r, 70_000))])
stop = true
await loop
await post(`call/${call}/end`)
await fetch(`${base}/api/venture/interview/turn`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, session: s.session, role: 'event', text: 'test', call: 'talk' }) })

const end = started + 1200 + (question.length / 2 / 16000) * 1000 // the last loud sample leaves the "microphone"
const at = (x) => (x ? `${((x - end) / 1000).toFixed(2)} s` : 'never')
const step = (a, b) => (a && b ? `${((b - a) / 1000).toFixed(2)} s` : '?')
trips.sort((a, b) => a - b)
console.log(`\n${OLD ? 'The phone as it was' : 'The phone as it is now'}. From the end of the question (${(question.length / 32000).toFixed(1)} s long):`)
console.log(`  his words arrive as text         ${at(t.transcript)}`)
console.log(`  first words of the reply         ${at(t.firstWords)}   (+${step(t.transcript, t.firstWords)}: Claude, on the mini)`)
console.log(`  first piece to speak is complete ${at(t.firstPiece)}   (+${step(t.firstWords, t.firstPiece)}: "${(t.firstPieceText ?? '').slice(0, 60)}")`)
console.log(`  FIRST SOUND ready to play        ${at(t.firstAudio)}   (+${step(t.firstPiece, t.firstAudio)}, ${t.firstAudioSeconds?.toFixed(1) ?? '?'} s of speech)`)
console.log(`  outside Claude's writing         ${t.firstAudio ? ((t.firstAudio - end - (t.firstWords - t.transcript)) / 1000).toFixed(2) + ' s' : '?'}`)
console.log(`Cut-in: seen ${t.cutSeen ? `${((t.cutSeen - t.cutSpoken) / 1000).toFixed(2)} s` : 'never'} after he starts talking over the reply`)
console.log(`Microphone posts: ${trips.length}, round trip median ${trips[Math.floor(trips.length / 2)].toFixed(0)} ms, slowest ${trips[trips.length - 1].toFixed(0)} ms`)
