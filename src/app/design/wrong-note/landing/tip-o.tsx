'use client'

import { useEffect, useRef } from 'react'

// The fallen o in "wrong" is the only thing on the page that makes a sound. Each tap plays the next note of a
// blues line in C; tap fast and you play the lick. Every E flat comes out a little flat, and the lit E flat on
// the keyboard jolts. Two seconds without a tap and the line starts over.
// Piano: two notes from Takt's piano (pno-61, pno-67), pitched to the rest by playback rate.

// MIDI numbers, C4 = 60. 63 is the E flat.
const LINE = [
  67, 70, 72, 70, 67, 63, 64, 60, // over C
  67, 70, 72, 70, 67, 63, 64, 60,
  72, 70, 65, 66, 67, 63, 64, 60, // over F, back to C
  67, 67, 70, 67, 65, 63, 60, 60,
  63, 64, 67, 70, 72, 70, 67, 63, // turnaround up and back
  64, 60, 63, 64, 67, 63, 64, 60,
]
const OFF_CENTS = -35 // how far the E flat is out
const RESET_MS = 2000
const SAMPLES = [
  { midi: 61, url: '/design/wrong-note/pno-61.m4a' },
  { midi: 67, url: '/design/wrong-note/pno-67.m4a' },
]

type Audio = { ctx: AudioContext; buffers: Promise<AudioBuffer>[] }

export function TipO() {
  const audio = useRef<Audio | null>(null)
  const step = useRef(0)
  const last = useRef(0)
  const o = useRef<HTMLSpanElement>(null)
  // The two samples (42 KB) are fetched once the page is up, so the first tap is not silent.
  const files = useRef<Promise<ArrayBuffer>[] | null>(null)
  useEffect(() => {
    const t = setTimeout(() => { files.current ??= SAMPLES.map((s) => fetch(s.url).then((r) => r.arrayBuffer())) }, 1500)
    return () => clearTimeout(t)
  }, [])

  function ensureAudio(): Audio {
    if (audio.current) return audio.current
    const ctx = new AudioContext()
    files.current ??= SAMPLES.map((s) => fetch(s.url).then((r) => r.arrayBuffer()))
    audio.current = { ctx, buffers: files.current.map((f) => f.then((b) => ctx.decodeAudioData(b))) }
    return audio.current
  }

  async function play(a: Audio, midi: number) {
    const i = midi <= 64 ? 0 : 1
    const buf = await a.buffers[i]
    const cents = (midi - SAMPLES[i].midi) * 100 + (midi === 63 ? OFF_CENTS : 0)
    const src = a.ctx.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = Math.pow(2, cents / 1200)
    const gain = a.ctx.createGain()
    gain.gain.value = 0.7
    src.connect(gain).connect(a.ctx.destination)
    src.start()
  }

  function tap() {
    const a = ensureAudio()
    if (a.ctx.state === 'suspended') a.ctx.resume()
    const now = performance.now()
    if (now - last.current > RESET_MS) step.current = 0
    last.current = now
    const midi = LINE[step.current % LINE.length]
    step.current++
    play(a, midi)

    // The o hops back toward the line and drops again.
    o.current?.animate(
      [
        { transform: 'translateY(0.2em) rotate(-8deg)' },
        { transform: 'translateY(0.04em) rotate(-3deg)', offset: 0.3 },
        { transform: 'translateY(0.2em) rotate(-8deg)' },
      ],
      { duration: 160, easing: 'ease-out' },
    )
    if (midi === 63) {
      document.querySelector('.gk-eb')?.animate(
        [
          { transform: 'none' },
          { transform: 'translate(0, 6px) rotate(-2deg)', offset: 0.25 },
          { transform: 'translate(0, -2px) rotate(1deg)', offset: 0.6 },
          { transform: 'none' },
        ],
        { duration: 220, easing: 'ease-out' },
      )
    }
  }

  return (
    <span ref={o} className="wl-tip" onPointerDown={tap}>o</span>
  )
}
