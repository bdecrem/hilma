// The landing page's piano: three notes from Takt's piano (pno-49, -61, -67, 21 KB each), pitched to the rest by
// playback rate. Shared by the two things you can tap, the fallen o and the knocked-out E flat (tunes.tsx).
// Every E flat comes out a little flat.

const SAMPLES = [
  { midi: 49, url: '/design/wrong-note/pno-49.m4a' },
  { midi: 61, url: '/design/wrong-note/pno-61.m4a' },
  { midi: 67, url: '/design/wrong-note/pno-67.m4a' },
]
const OFF_CENTS = -35 // how far the E flat is out

let files: Promise<ArrayBuffer>[] | null = null
let silence: HTMLAudioElement | null = null

/**
 * Most iPhones sit on silent, and Safari mutes Web Audio when they do. Telling it this is playback (Safari 16.4 and
 * later) makes the piano sound anyway, as a music player would. Older iPhones and iPads get the same switch from a
 * looping silent audio element started in the tap; it pauses while the page is hidden so nothing lingers in
 * Now Playing. Other browsers have no such switch and ignore both.
 */
function playThroughSilentSwitch() {
  const nav = navigator as Navigator & { audioSession?: { type: string } }
  if (nav.audioSession) {
    if (nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback'
    return
  }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  if (!ios) return
  if (!silence) {
    silence = new Audio('/design/wrong-note/silence.mp3')
    silence.loop = true
    silence.setAttribute('playsinline', '')
    document.addEventListener('visibilitychange', () => { if (document.hidden) silence?.pause() })
  }
  if (silence.paused) silence.play().catch(() => {})
}
let audio: { ctx: AudioContext; buffers: Promise<AudioBuffer>[] } | null = null

/** Fetch the samples ahead of the first tap, so it is not silent. */
export function preload() {
  files ??= SAMPLES.map((s) => fetch(s.url).then((r) => r.arrayBuffer()))
}

/** Call from inside a tap: the browser only lets sound start from one. */
export function play(midi: number) {
  playThroughSilentSwitch()
  if (!audio) {
    preload()
    const ctx = new AudioContext()
    audio = { ctx, buffers: files!.map((f) => f.then((b) => ctx.decodeAudioData(b))) }
  }
  const a = audio
  if (a.ctx.state === 'suspended') a.ctx.resume()
  let i = 0
  SAMPLES.forEach((s, k) => { if (Math.abs(s.midi - midi) < Math.abs(SAMPLES[i].midi - midi)) i = k })
  a.buffers[i].then((buf) => {
    const cents = (midi - SAMPLES[i].midi) * 100 + (midi % 12 === 3 ? OFF_CENTS : 0)
    const src = a.ctx.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = Math.pow(2, cents / 1200)
    const gain = a.ctx.createGain()
    gain.gain.value = 0.7
    src.connect(gain).connect(a.ctx.destination)
    src.start()
  })
}

/** A tune you play one tap at a time; two seconds without a tap and it starts over. */
export function tune(line: number[]) {
  let step = 0
  let last = 0
  return () => {
    const now = performance.now()
    if (now - last > 2000) step = 0
    last = now
    const midi = line[step % line.length]
    step++
    play(midi)
    return midi
  }
}

export const isEflat = (midi: number) => midi % 12 === 3
