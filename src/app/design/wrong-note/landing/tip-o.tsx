'use client'

import { useEffect, useRef } from 'react'
import { isEflat, preload, tune } from './piano'

// The two things on the page you can play, one note a tap (piano.ts): the fallen o in "wrong" and the knocked-out
// E flat on the keyboard, each with its own tune. Tap fast and you play the lick. Each one moves when the other
// lands on an E flat.

// MIDI numbers, C4 = 60; 63 is the E flat.
// The o: a blues line in C, up high.
const O_LINE = [
  67, 70, 72, 70, 67, 63, 64, 60, // over C
  67, 70, 72, 70, 67, 63, 64, 60,
  72, 70, 65, 66, 67, 63, 64, 60, // over F, back to C
  67, 67, 70, 67, 65, 63, 60, 60,
  63, 64, 67, 70, 72, 70, 67, 63, // turnaround up and back
  64, 60, 63, 64, 67, 63, 64, 60,
]
// The E flat: a boogie-woogie walking bass in C, down low, its flat third bent in.
const EB_LINE = [
  48, 52, 55, 57, 58, 57, 55, 51, // C
  48, 52, 55, 57, 58, 57, 55, 51,
  53, 57, 60, 62, 63, 62, 60, 57, // F
  48, 52, 55, 57, 58, 57, 55, 51, // C
  55, 59, 62, 64, 65, 64, 62, 59, // G
  53, 57, 60, 62, 63, 62, 60, 57, // F
  48, 51, 52, 55, 43, 47, 50, 55, // C, then the turnaround on G
]

function hop(el: Element | null) {
  el?.animate(
    [
      { transform: 'translateY(0.2em) rotate(-8deg)' },
      { transform: 'translateY(0.04em) rotate(-3deg)', offset: 0.3 },
      { transform: 'translateY(0.2em) rotate(-8deg)' },
    ],
    { duration: 160, easing: 'ease-out' },
  )
}

function jolt(el: Element | null) {
  el?.animate(
    [
      { transform: 'none' },
      { transform: 'translate(0, 6px) rotate(-2deg)', offset: 0.25 },
      { transform: 'translate(0, -2px) rotate(1deg)', offset: 0.6 },
      { transform: 'none' },
    ],
    { duration: 220, easing: 'ease-out' },
  )
}

function wiggle(el: Element | null) {
  el?.animate(
    [
      { transform: 'none' },
      { transform: 'rotate(-3.5deg)', offset: 0.2 },
      { transform: 'rotate(2.5deg)', offset: 0.45 },
      { transform: 'rotate(-1.2deg)', offset: 0.7 },
      { transform: 'none' },
    ],
    { duration: 300, easing: 'ease-out' },
  )
}

export function TipO() {
  const o = useRef<HTMLSpanElement>(null)
  const playO = useRef(tune(O_LINE))

  useEffect(() => {
    const t = setTimeout(preload, 1500)
    // The E flat is drawn in the keyboard's SVG (gritty.tsx); its tune is wired here.
    const key = document.querySelector('.gk-eb')
    const playEb = tune(EB_LINE)
    const onKey = () => {
      const midi = playEb()
      wiggle(key)
      if (isEflat(midi)) hop(o.current)
    }
    key?.addEventListener('pointerdown', onKey)
    return () => { clearTimeout(t); key?.removeEventListener('pointerdown', onKey) }
  }, [])

  function tapO() {
    const midi = playO.current()
    hop(o.current)
    if (isEflat(midi)) jolt(document.querySelector('.gk-eb'))
  }

  return (
    <span ref={o} className="wl-tip" onPointerDown={tapO}>o</span>
  )
}
