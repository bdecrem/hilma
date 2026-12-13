'use client'

// The landing page's keyboard, played (Bart, 2026-12-13: "if the user clicks on the keyboard, it plays a 'missed' Eflat
// note, the animation on the page matches, and then it plays the new song and you see the keys in motion").
//
// One press anywhere on the keys, in three beats:
//   0 ms     the wrong note. E flat and the E beside it caught together, out of tune. The bent key is knocked further
//            out and rattles back; the E sinks; blue light spills on the two keys under it.
//   900 ms   the key drops home into its slot (a wooden tock at 1200) and its light goes out: it is one of the keys now.
//   1300 ms  the needle goes down: Hersal Thomas, "Suitcase Blues", OKeh 8227, February 1925. Every note of it presses
//            its key, lit blue the way the E flat was. The notes come from the recording (scripts/wrong-note/transcribe.py),
//            timed by the audio clock, so the player's tempo (110 to 130 BPM) needs no grid.
// A press while it plays, or the end of the record, stops it and knocks the E flat out of line again.
//
// The keys are GrittyKeys' (gritty.tsx): 22 white keys from G2, found by data-k. A screen narrower than the drawing
// shows only its middle, so each note is moved by octaves onto a key that is on screen.

import { useEffect, useRef, useState } from 'react'

const SONG = '/design/wrong-note/suitcase-blues.mp3'
const NOTES = '/design/wrong-note/suitcase-blues.json'

// White key i from G2 (MIDI 43); the black key after it is one higher.
const WHITE_STEPS = [0, 2, 4, 5, 7, 9, 10] // G A B C D E F
const COUNT = 22
const whiteMidi = (i: number) => 43 + 12 * Math.floor(i / 7) + WHITE_STEPS[i % 7]
const hasBlackAfter = (i: number) => [0, 1, 3, 4, 6].includes(i % 7) // after G, A, C, D, F
const BENT = 'b11' // the E flat above middle C
const CAUGHT = 'w12' // the E beside it

const REST = 'translate(0px, 24px) rotate(11deg)'
const HOME = 'translate(0px, 0px) rotate(0deg)'
const SWING_AT = 0.9
const TOCK_AT = 1.2
const SONG_AT = 1.3
/** A key takes this long to reach the bottom, so it starts this much before its note is heard. */
const LEAD = 0.035

type Note = [t: number, held: number, midi: number, velocity: number]
type Phase = 'idle' | 'intro' | 'playing'

type Key = { id: string; midi: number; black: boolean; parts: Element[]; light: Element | null; shade: Element | null; glow: Element | null; el: Element }

export function PlayBar() {
  const [phase, setPhase] = useState<Phase>('idle')
  const stop = useRef<() => void>(() => {})

  useEffect(() => {
    const svg = document.querySelector<SVGSVGElement>('svg.wl-keys')
    const press = document.getElementById('wl-press')
    if (!svg || !press) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // The keys.
    const keys = new Map<number, Key>()
    const byId = new Map<string, Key>()
    const add = (id: string, midi: number, black: boolean) => {
      const el = svg.querySelector(`[data-k="${id}"]`)
      if (!el) return
      const key: Key = {
        id, midi, black, el,
        parts: [el, ...svg.querySelectorAll(`[data-on="${id}"]`)],
        light: el.querySelector('.wl-k-light'), shade: el.querySelector('.wl-k-shade'), glow: el.querySelector('.wl-k-glow'),
      }
      keys.set(midi, key)
      byId.set(id, key)
    }
    for (let i = 0; i < COUNT; i++) {
      add(`w${i}`, whiteMidi(i), false)
      if (hasBlackAfter(i) && i < COUNT - 1) add(`b${i}`, whiteMidi(i) + 1, true)
    }
    const bent = svg.querySelector<SVGGElement>('[data-bent]')
    const bentKey = byId.get(BENT)

    // Which keys are on screen: the drawing is cropped from the sides on a narrow screen.
    let lo = 43
    let hi = 79
    let shown = new Set<number>()
    const measure = () => {
      shown = new Set()
      for (const k of keys.values()) {
        const r = (k.el.firstElementChild ?? k.el).getBoundingClientRect()
        const x = r.left + r.width / 2
        if (x > 6 && x < window.innerWidth - 6) shown.add(k.midi)
      }
      if (shown.size) { lo = Math.min(...shown); hi = Math.max(...shown) }
    }
    const keyFor = (midi: number) => {
      let m = midi
      while (m < lo) m += 12
      while (m > hi) m -= 12
      return m >= lo && shown.has(m) ? keys.get(m) : undefined
    }

    // A key played: it sinks fast, holds while the note is held (its light fading as a piano note does, so a chord held
    // does not read as a wash), and comes up slower.
    const running = new Map<Element, Animation>()
    const run = (el: Element | null, frames: Keyframe[], duration: number) => {
      if (!el) return
      running.get(el)?.cancel()
      const a = el.animate(frames, { duration, easing: 'linear' })
      running.set(el, a)
      a.onfinish = () => { if (running.get(el) === a) running.delete(el) }
    }
    const DOWN = 45
    const UP = 150
    const play = (key: Key, velocity: number, held: number, depth?: number) => {
      const hold = Math.min(900, Math.max(70, held * 1000 - DOWN))
      const total = DOWN + hold + UP
      const a = DOWN / total
      const b = (DOWN + hold) / total
      const peak = 0.5 + 0.5 * Math.min(1, velocity * 1.25)
      const d = still ? 0 : depth ?? (key.black ? 3 : 5)
      const sink: Keyframe[] = [
        { transform: 'translateY(0px)', easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' },
        { transform: `translateY(${d}px)`, offset: a },
        { transform: `translateY(${d}px)`, offset: b, easing: 'ease-out' },
        { transform: 'translateY(0px)' },
      ]
      const lit = (top: number): Keyframe[] => [
        { opacity: 0, easing: 'ease-out' },
        { opacity: top, offset: a, easing: 'cubic-bezier(0.1, 0.6, 0.3, 1)' },
        { opacity: top * 0.45, offset: b, easing: 'ease-out' },
        { opacity: 0 },
      ]
      if (d) for (const p of key.parts) run(p, sink, total)
      run(key.light, lit(peak), total)
      run(key.shade, lit(0.75), total)
      run(key.glow, lit(peak * 0.95), total)
    }

    // The E flat's own moves. Each sets where the key ends up, then animates to it.
    const moves: Animation[] = []
    const set = (el: Element | null | undefined, prop: 'transform' | 'opacity', value: string) => { if (el) (el as SVGElement).style.setProperty(prop, value) }
    const move = (el: Element | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions) => { if (el) moves.push(el.animate(frames, { fill: 'backwards', ...opts })) }
    const lightBent = (on: boolean, duration: number, delay = 0) => {
      const g = bentKey?.glow
      const l = bentKey?.light
      move(g, [{ opacity: on ? 0 : 0.95 }, { opacity: on ? 0.95 : 0 }], { duration, delay, easing: 'ease-out' })
      move(l, [{ opacity: on ? 0 : 1 }, { opacity: on ? 1 : 0 }], { duration, delay, easing: 'ease-out' })
      set(g, 'opacity', on ? '0.95' : '0')
      set(l, 'opacity', on ? '1' : '0')
    }
    const strike = () => {
      if (still) return
      // Knocked further out, then a loose key's rattle back to where it lay.
      move(bent, [
        { transform: REST, easing: 'cubic-bezier(0.1, 0.8, 0.2, 1)' },
        { transform: 'translate(0px, 31px) rotate(14.6deg)', offset: 0.1, easing: 'ease-in-out' },
        { transform: 'translate(0px, 21.6px) rotate(9.3deg)', offset: 0.34, easing: 'ease-in-out' },
        { transform: 'translate(0px, 25.2px) rotate(12deg)', offset: 0.58, easing: 'ease-in-out' },
        { transform: 'translate(0px, 23.5px) rotate(10.6deg)', offset: 0.8, easing: 'ease-in-out' },
        { transform: REST },
      ], { duration: 720 })
      // Its light flares.
      const w = Number(bentKey?.glow?.getAttribute('stroke-width')) || 12
      move(bentKey?.glow, [{ strokeWidth: w, easing: 'ease-out' }, { strokeWidth: w * 2.3, offset: 0.12, easing: 'ease-out' }, { strokeWidth: w }], { duration: 760 })
    }
    const goHome = (delay: number) => {
      // It falls into its slot and bounces once on the felt.
      move(bent, still ? [{ transform: REST }, { transform: HOME }] : [
        { transform: REST, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
        { transform: HOME, offset: 0.78, easing: 'ease-out' },
        { transform: 'translate(0px, 2.2px) rotate(0.9deg)', offset: 0.89, easing: 'ease-in' },
        { transform: HOME },
      ], { duration: still ? 1 : 380, delay })
      set(bent, 'transform', HOME)
      lightBent(false, 320, delay + 240)
    }
    const knockOut = () => {
      // The way the o in "wrong" tips in the headline: it goes, a hair too far, and settles.
      move(bent, still ? [{ transform: HOME }, { transform: REST }] : [
        { transform: HOME, easing: 'cubic-bezier(0.55, 0, 0.8, 0.35)' },
        { transform: 'translate(0px, 27.5px) rotate(12.7deg)', offset: 0.8, easing: 'ease-out' },
        { transform: REST },
      ], { duration: still ? 1 : 480 })
      set(bent, 'transform', REST)
      lightBent(true, 300, still ? 0 : 280)
    }

    // Sound.
    let ctx: AudioContext | null = null
    let song: AudioBuffer | null = null
    let notes: Note[] = []
    let loading: Promise<void> | null = null
    const load = () => loading ??= (async () => {
      const [audio, data] = await Promise.all([fetch(SONG).then((r) => r.arrayBuffer()), fetch(NOTES).then((r) => r.json())])
      // Decoded off line, so nothing asks for sound before the visitor does.
      song = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(audio)
      notes = data.notes
    })().catch(() => { loading = null })

    const noise = (c: AudioContext, seconds: number) => {
      const b = c.createBuffer(1, Math.ceil(c.sampleRate * seconds), c.sampleRate)
      const d = b.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
      const s = c.createBufferSource()
      s.buffer = b
      return s
    }
    /** A bar piano's note: three strings a few cents apart, so it beats, heard through the same narrow band as the record. */
    const string = (c: AudioContext, out: AudioNode, at: number, hz: number, level: number) => {
      const tone = c.createBiquadFilter()
      tone.type = 'lowpass'
      tone.frequency.setValueAtTime(5200, at)
      tone.frequency.setTargetAtTime(1100, at, 0.18)
      const amp = c.createGain()
      amp.gain.setValueAtTime(0, at)
      amp.gain.linearRampToValueAtTime(level, at + 0.005)
      amp.gain.setTargetAtTime(0, at + 0.005, 0.36)
      tone.connect(amp).connect(out)
      for (const cents of [-17, 2, 14]) {
        for (const [type, g] of [['triangle', 0.5], ['sawtooth', 0.14]] as const) {
          const o = c.createOscillator()
          o.type = type
          o.frequency.value = hz * 2 ** (cents / 1200)
          const og = c.createGain()
          og.gain.value = g
          o.connect(og).connect(tone)
          o.start(at)
          o.stop(at + 1.9)
        }
      }
    }
    const knock = (c: AudioContext, out: AudioNode, at: number, band: number, low: number, level: number, long: number) => {
      const n = noise(c, long)
      const f = c.createBiquadFilter()
      f.type = 'bandpass'
      f.frequency.value = band
      f.Q.value = 1.4
      const g = c.createGain()
      g.gain.setValueAtTime(level, at)
      g.gain.exponentialRampToValueAtTime(0.001, at + long)
      n.connect(f).connect(g).connect(out)
      n.start(at)
      const o = c.createOscillator()
      o.frequency.setValueAtTime(low * 1.5, at)
      o.frequency.exponentialRampToValueAtTime(low, at + long * 2)
      const og = c.createGain()
      og.gain.setValueAtTime(level * 1.3, at)
      og.gain.exponentialRampToValueAtTime(0.001, at + long * 2.4)
      o.connect(og).connect(out)
      o.start(at)
      o.stop(at + long * 2.6)
    }

    let phaseNow: Phase = 'idle'
    let source: AudioBufferSourceNode | null = null
    let songGain: GainNode | null = null
    let t0 = 0
    let next = 0
    let frame = 0
    let timers: number[] = []
    const go = (p: Phase) => { phaseNow = p; setPhase(p) }

    const tick = () => {
      frame = requestAnimationFrame(tick)
      if (!ctx || phaseNow !== 'playing') return
      const heard = ctx.currentTime - t0 - (ctx.outputLatency || ctx.baseLatency || 0)
      while (next < notes.length && notes[next][0] <= heard + LEAD) {
        const [t, held, midi, velocity] = notes[next++]
        // After a hidden tab or a stall, the notes missed are not played in a burst.
        if (heard - t > 0.25) continue
        const key = keyFor(midi)
        if (key) play(key, velocity, held)
      }
    }

    const finish = () => {
      if (phaseNow === 'idle') return
      for (const t of timers) clearTimeout(t)
      timers = []
      cancelAnimationFrame(frame)
      if (ctx && songGain && source) {
        const s = source
        songGain.gain.cancelScheduledValues(ctx.currentTime)
        songGain.gain.setTargetAtTime(0, ctx.currentTime, 0.07)
        s.onended = null
        setTimeout(() => { try { s.stop() } catch {} }, 400)
      }
      source = null
      knockOut()
      go('idle')
    }
    stop.current = finish

    const start = () => {
      if (phaseNow !== 'idle') { if (phaseNow === 'playing') finish(); return }
      // iPhone: sound from a page obeys the silent switch unless the page says it is playing music.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
      if (session) session.type = 'playback'
      const c = ctx ??= new AudioContext()
      void c.resume()
      void load()
      measure()
      for (const m of moves.splice(0)) m.cancel()
      go('intro')

      // The wrong note, through a 78's band.
      const at = c.currentTime + 0.03
      const hp = c.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 190
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 3800
      const out = c.createGain()
      out.gain.value = 0.5
      hp.connect(lp).connect(out).connect(c.destination)
      string(c, hp, at, 311.13, 0.5) // E flat
      string(c, hp, at + 0.012, 329.63, 0.34) // and the E it was meant to be
      knock(c, hp, at, 900, 85, 0.5, 0.035)
      timers.push(window.setTimeout(() => {
        strike()
        const caught = byId.get(CAUGHT)
        if (caught) play(caught, 0.55, 0.2)
        const under = byId.get('w11')
        if (under?.light) run(under.light, [{ opacity: 0 }, { opacity: 0.45, offset: 0.08 }, { opacity: 0 }], 620)
      }, 30))

      // Home.
      goHome(SWING_AT * 1000)
      knock(c, c.destination, c.currentTime + TOCK_AT, 2100, 170, 0.11, 0.022)

      // The record, once it is here.
      const begin = () => {
        if (phaseNow !== 'intro' || !song) return
        const s = c.createBufferSource()
        s.buffer = song
        const g = c.createGain()
        g.gain.setValueAtTime(0, c.currentTime)
        g.gain.linearRampToValueAtTime(0.9, c.currentTime + 0.3)
        s.connect(g).connect(c.destination)
        t0 = c.currentTime + 0.02
        s.start(t0)
        s.onended = finish
        source = s
        songGain = g
        next = 0
        go('playing')
        frame = requestAnimationFrame(tick)
      }
      timers.push(window.setTimeout(() => { void load()?.then(begin) }, SONG_AT * 1000))
    }

    press.addEventListener('click', start)
    window.addEventListener('resize', measure)
    // Fetched when the page has nothing else to do, so the record is here by the time a key is pressed.
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
    const idle = saving ? 0 : window.setTimeout(() => { void load() }, 2500)
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __wl: unknown }).__wl = { get phase() { return phaseNow }, get next() { return next }, get notes() { return notes.length }, get shown() { return shown.size } }

    return () => {
      press.removeEventListener('click', start)
      window.removeEventListener('resize', measure)
      clearTimeout(idle)
      for (const t of timers) clearTimeout(t)
      cancelAnimationFrame(frame)
      try { source?.stop() } catch {}
      void ctx?.close()
    }
  }, [])

  return (
    <p className="wl-now" aria-live="polite">
      {phase === 'playing' ? (
        <>
          <span>Hersal Thomas, &ldquo;Suitcase Blues&rdquo;, 1925</span>
          <button type="button" className="wl-stop" onClick={() => stop.current()}>Stop</button>
        </>
      ) : (
        <span className={phase === 'intro' ? 'wl-now-out' : undefined}>Press the keys below</span>
      )}
    </p>
  )
}
