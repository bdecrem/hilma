// The Back Room keyboard after forty years in a bar, for ?alt=6.
// Same geometry as the clean one (WideKeys in page.tsx): 1440 × 420, keys 70 wide with a 4 gap, starting on G at x -166,
// the felt at y 44, black keys 236 long, E flat (after white key 11, a D) knocked out of line and lit blue.
// Wear lives in the objects: every ivory its own yellow, grime in the gaps, a chipped key top showing the wood,
// a key that sticks low, a cigarette burn, and a beginner's masking tape on C, F and G.
// The two soft layers (the grime and the blue light) are pictures baked by scripts/design/wrong-note-bake.mjs:
// as SVG noise and blur filters the browser recomputed them on every repaint, most of the cost of drawing the page.

import grime from './textures/grime.webp'
import glow from './textures/glow.webp'

const W = 1440
const H = 420
const KEY_W = 70
const GAP = 4
const START_X = -166
const FELT_Y = 44
const BLACK_H = 236
const COUNT = 22
const BENT = 11
const NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const FIRST = 4 // G

function rng(seed: number) {
  let a = seed
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const hsl = (h: number, s: number, l: number) => `hsl(${h.toFixed(1)} ${s.toFixed(1)}% ${l.toFixed(1)}%)`

// Key i on screen. The phone crop shows x 477..963, so the tape (keys 10, 13, 14) and the chip (key 12) stay in view there.
const keyX = (i: number) => START_X + i * (KEY_W + GAP)
const noteOf = (i: number) => NAMES[(i + FIRST) % 7]
const TAPED: Record<number, { label: string; rot: number; y: number; peel?: boolean }> = {
  10: { label: 'C', rot: -2, y: 350 },
  13: { label: 'F', rot: 1.5, y: 344, peel: true },
  14: { label: 'G', rot: -1, y: 356 },
}
const CHIPPED = 12
const STICKY = 16
const BURNT = 19

/** A strip of masking tape, torn at both ends. */
function Tape({ cx, cy, rot, label, peel, id }: { cx: number; cy: number; rot: number; label: string; peel?: boolean; id: string }) {
  const r = rng(cx * 7 + 3)
  const w = 44
  const h = 22
  const torn = (x: number, dir: number) => {
    const pts: string[] = []
    for (let k = 0; k <= 6; k++) pts.push(`${(x + dir * (r() * 3.2)).toFixed(1)},${(-h / 2 + (h * k) / 6).toFixed(1)}`)
    return dir > 0 ? pts : pts.reverse()
  }
  const left = torn(-w / 2, -1)
  const right = torn(w / 2, 1)
  const body = [...right, ...left].join(' ')
  return (
    <g transform={`translate(${cx} ${cy}) rotate(${rot})`}>
      <polygon points={body} transform="translate(1.5 2.5)" fill="#000" opacity="0.1" />
      <polygon points={body} fill={`url(#${id}-tape)`} opacity="0.82" />
      {peel && (
        <>
          {/* The top right corner lifts: the tape's back shows, lighter, and the key under it is clean. */}
          <polygon points={`${w / 2 - 8},${-h / 2} ${w / 2},${-h / 2} ${w / 2},${-h / 2 + 7}`} fill="#efe6c8" />
          <polygon points={`${w / 2 - 8},${-h / 2} ${w / 2 + 1},${-h / 2 + 7} ${w / 2 - 2},${-h / 2 + 9}`} fill="#000" opacity="0.12" />
        </>
      )}
      <text x="-1" y="6.5" textAnchor="middle" fontFamily="var(--f-ch-marker)" fontSize="17" fill="#2a2830" opacity="0.8">{label}</text>
    </g>
  )
}

// eflat: 'hole' is the landing page's (since Dec 14): 
// 'lit' is the earlier one (an outlined key in a blue halo over a see-through slot), kept for /design/wrong-note/eflat. 'hole' is a real empty socket with the light inside it, and a plain black key with a side and a shadow.
export function GrittyKeys({ eflat = 'hole', view, className = 'wl-keys' }: { eflat?: 'lit' | 'hole'; view?: string; className?: string } = {}) {
  const r = rng(1729)
  const top = FELT_Y + H * 0.006
  const len = H - top + 20
  const blackW = KEY_W * 0.56
  const hasBlackAfter = (i: number) => ['C', 'D', 'F', 'G', 'A'].includes(noteOf(i))
  const blackX = (i: number) => keyX(i) + KEY_W + GAP / 2 - blackW / 2
  const bx = blackX(BENT)
  const pivotX = bx + blackW / 2

  // Every ivory its own age: hue 38..47, saturation 22..44, lightness 78..88.
  const ivories = Array.from({ length: COUNT }, (_, i) => {
    const h = 40 + r() * 5
    const s = 18 + r() * 8
    const l = 84 + r() * 4 - (i === STICKY ? 2.5 : 0)
    return { far: hsl(h, s * 0.7, l - 24), mid: hsl(h, s, l - 5), near: hsl(h - 1, s * 0.9, l + 2) }
  })

  return (
    <svg className={className} viewBox={view ?? `0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        {ivories.map((c, i) => (
          <linearGradient key={i} id={`gk-iv-${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={c.far} />
            <stop offset={i === STICKY ? 0.34 : 0.2} stopColor={c.mid} />
            <stop offset="1" stopColor={c.near} />
          </linearGradient>
        ))}
        <linearGradient id="gk-ebony" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a0c18" />
          <stop offset="1" stopColor="#1a1f3d" />
        </linearGradient>
        <linearGradient id="gk-tape" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e6dcb6" />
          <stop offset="1" stopColor="#dccfa2" />
        </linearGradient>
        {/* The socket, lit from inside: blue at the bottom of the hole, dark at its mouth. */}
        <linearGradient id="gk-sock" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#020309" />
          <stop offset="0.55" stopColor="#050a22" />
          <stop offset="0.88" stopColor="#1d3290" />
          <stop offset="1" stopColor="#4566e6" />
        </linearGradient>
        <linearGradient id="gk-spill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.45" stopColor="#3f62e8" stopOpacity="0" />
          <stop offset="1" stopColor="#3f62e8" stopOpacity="0.3" />
        </linearGradient>
        <linearGradient id="gk-wood" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#14151c" />
          <stop offset="0.5" stopColor="#0c0d13" />
          <stop offset="1" stopColor="#08090d" />
        </linearGradient>
        <radialGradient id="gk-burn">
          <stop offset="0" stopColor="#2a1608" stopOpacity="0.95" />
          <stop offset="0.45" stopColor="#6b3f17" stopOpacity="0.75" />
          <stop offset="1" stopColor="#a87a3e" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* White keys, each its own yellow; the sticky one sits low, so the felt's shadow runs further down it. */}
      {Array.from({ length: COUNT }, (_, i) => (
        <g key={i}>
          <rect x={keyX(i)} y={top + (i === STICKY ? 3 : 0)} width={KEY_W} height={len} rx={KEY_W * 0.07} fill={`url(#gk-iv-${i})`} />
          {/* Dirt worked into the edges, where fingers push it. */}
          <rect x={keyX(i) + 0.75} y={top} width={KEY_W - 1.5} height={len} rx={KEY_W * 0.07} fill="none" stroke="#5a4320" strokeOpacity={0.1 + r() * 0.08} strokeWidth="1.2" />
        </g>
      ))}

      {/* Grime over the ivories: low blotches, only where a hand or a glass has been. Then the gaps between the keys
          again, in the page's color, which keeps the grime on the ivories without a clip path (a clip of 22 shapes
          cost as much to draw as the picture). */}
      <image href={grime.src} x="0" y="0" width={W} height={H} preserveAspectRatio="none" opacity="0.07" />
      {Array.from({ length: COUNT - 1 }, (_, i) => <rect key={`gap${i}`} x={keyX(i) + KEY_W} y={top} width={GAP} height={H - top} fill="#0b0d1a" />)}

      {/* The chipped key: a small piece of the ivory veneer gone from a front corner, the wood under it. */}
      <g>
        <polygon points={`${keyX(CHIPPED) + 70},${396} ${keyX(CHIPPED) + 61},${399} ${keyX(CHIPPED) + 57},${408} ${keyX(CHIPPED) + 60},${420} ${keyX(CHIPPED) + 70},${420}`} fill="#b48a55" />
        <polyline points={`${keyX(CHIPPED) + 70},${396} ${keyX(CHIPPED) + 61},${399} ${keyX(CHIPPED) + 57},${408} ${keyX(CHIPPED) + 60},${420}`} fill="none" stroke="#6e4d26" strokeWidth="1" strokeOpacity="0.5" />
      </g>

      {/* A cigarette left on the key slip, long ago. */}
      <ellipse cx={keyX(BURNT) + 50} cy="396" rx="17" ry="6" opacity="0.6" transform={`rotate(-8 ${keyX(BURNT) + 50} 396)`} fill="url(#gk-burn)" />

      {/* Black keys, the matte worn through at the front where they get played. */}
      {Array.from({ length: COUNT }, (_, i) => i).filter((i) => hasBlackAfter(i) && i < COUNT - 1 && i !== BENT).map((i) => {
        const x = blackX(i)
        return (
          <g key={`b${i}`}>
            <rect x={x} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="#080a14" stroke="#1a1d33" strokeWidth={KEY_W * 0.02} />
            <rect x={x + 3} y={top + BLACK_H - 34} width={blackW - 6} height={26} rx="3" fill="#2a2d44" opacity={0.1 + r() * 0.08} />
          </g>
        )
      })}

      {eflat === 'lit' ? (
        <>
        {/* Where E flat sat, and E flat itself, knocked out and lit. */}
        <rect x={bx} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="#05060c" opacity="0.55" />
        <g transform={`translate(0 24) rotate(11 ${pivotX} ${top})`}>
          <g className="gk-eb">
          {/* The blue light: the same box as GLOW in the bake script. */}
          <image href={glow.src} x={Math.round(bx - 34)} y={Math.round(top - 50)} width="108" height="336" preserveAspectRatio="none" opacity="0.95" />
          <rect x={bx} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="url(#gk-ebony)" stroke="#7d9dff" strokeWidth={KEY_W * 0.03} />
          </g>
        </g>
        </>
      ) : (
        <>
          {/* Where E flat sat: an empty socket. The red felt it rested on at the back, the guide pin at the front,
              and the light down in the hole, spilling onto the ivories on either side. */}
          <rect x={bx - 3} y={top} width={3} height={BLACK_H - 2} fill="url(#gk-spill)" />
          <rect x={bx + blackW} y={top} width={3} height={BLACK_H - 2} fill="url(#gk-spill)" />
          <rect x={bx} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="url(#gk-sock)" />
          <rect x={bx + 2} y={top - 1} width={blackW - 4} height={12} fill="#4a1a24" />
          <rect x={bx + 2} y={top + 10} width={blackW - 4} height={4} fill="#000" opacity="0.6" />
          <rect x={pivotX - 2} y={top + BLACK_H - 28} width={4} height={10} rx={2} fill="#5d6478" opacity="0.6" />
          <rect x={bx} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="none" stroke="#000" strokeOpacity="0.7" strokeWidth={3} />

          <g transform={`translate(0 24) rotate(11 ${pivotX} ${top})`}>
            <g className="gk-eb">
              {/* Its shadow on the keys under it, soft at the edge (three steps, no blur filter). */}
              {[14, 10, 6].map((d, k) => (
                <rect key={k} x={bx + 8 - d / 2} y={top + 6 - d / 2} width={blackW + d} height={BLACK_H + d} rx={blackW * 0.2} fill="#000" opacity={0.12 + k * 0.08} />
              ))}
              {/* The side of the key, toward the hole, catching the blue. */}
              <path d={`M ${bx + blackW} ${top + 2} l 7 3 v ${BLACK_H - 4} l -7 -2 z`} fill="#1e2c6e" />
              {/* The front end, the wood showing where the finish wore off. */}
              <path d={`M ${bx} ${top + BLACK_H - 2} h ${blackW} l 7 1 v 6 h -${blackW} z`} fill="#2a1f16" />
              {/* The top: plain black, worn smooth at the front where it gets played. */}
              <rect x={bx} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.06} fill="url(#gk-wood)" />
              <rect x={bx + 3} y={top + BLACK_H - 34} width={blackW - 6} height={26} rx="3" fill="#2a2d44" opacity="0.16" />
              <line x1={bx + 1.5} y1={top + 4} x2={bx + 1.5} y2={top + BLACK_H - 6} stroke="#3a3f55" strokeWidth="1.2" opacity="0.7" />
              <line x1={bx + blackW - 1} y1={top + 4} x2={bx + blackW - 1} y2={top + BLACK_H - 6} stroke="#7d9dff" strokeWidth="1" opacity="0.5" />
            </g>
          </g>
        </>
      )}

      {/* Tape, put on by a beginner. */}
      {Object.entries(TAPED).map(([k, t]) => (
        <Tape key={k} id="gk" cx={keyX(Number(k)) + KEY_W / 2} cy={t.y} rot={t.rot} label={t.label} peel={t.peel} />
      ))}

      {/* The felt rail, brass gone dull and uneven. */}
      <rect x="0" y={FELT_Y - H * 0.004} width={W} height={H * 0.011} fill="#a8853f" />
    </svg>
  )
}
