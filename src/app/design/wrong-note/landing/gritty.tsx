// The Back Room keyboard after forty years in a bar, for ?alt=6.
// Same geometry as the clean one (WideKeys in page.tsx): 1440 × 420, keys 70 wide with a 4 gap, starting on G at x -166,
// the felt at y 44, black keys 236 long, E flat (after white key 11, a D) knocked out of line and lit blue.
// The keys can be played: play.tsx finds each by data-k (w0..w21 the white keys from G2, b<i> the black key after white key i)
// and what lies on a key by data-on. Key 10, the one taped C, is middle C, so the bent key is the E flat above it.
// Wear lives in the objects: every ivory its own yellow, grime in the gaps, a chipped key top showing the wood,
// a key that sticks low, a cigarette burn, and a beginner's masking tape on C, F and G.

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

export function GrittyKeys() {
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
    <svg className="wl-keys" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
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
        <linearGradient id="gk-sunk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b0d1a" stopOpacity="0.62" />
          <stop offset="1" stopColor="#0b0d1a" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="gk-lit" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a4fd0" stopOpacity="0.68" />
          <stop offset="0.6" stopColor="#3f6dff" stopOpacity="0.56" />
          <stop offset="1" stopColor="#6f93ff" stopOpacity="0.62" />
        </linearGradient>
        <linearGradient id="gk-tape" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e6dcb6" />
          <stop offset="1" stopColor="#dccfa2" />
        </linearGradient>
        <radialGradient id="gk-burn">
          <stop offset="0" stopColor="#2a1608" stopOpacity="0.95" />
          <stop offset="0.45" stopColor="#6b3f17" stopOpacity="0.75" />
          <stop offset="1" stopColor="#a87a3e" stopOpacity="0" />
        </radialGradient>
        <filter id="gk-glow" x="-80%" y="-20%" width="260%" height="140%">
          <feGaussianBlur stdDeviation={blackW * 0.22} />
        </filter>
        {/* Grime: low-frequency blotches, only where a hand or a glass has been. */}
        <filter id="gk-grime" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.018 0.05" numOctaves="3" seed="11" />
          <feColorMatrix type="matrix" values="0 0 0 0 0.32  0 0 0 0 0.24  0 0 0 0 0.12  0 0 0 -2.2 1.1" />
        </filter>
        <clipPath id="gk-whites">
          {Array.from({ length: COUNT }, (_, i) => <rect key={i} x={keyX(i)} y={top} width={KEY_W} height={len} rx={KEY_W * 0.07} />)}
        </clipPath>
      </defs>

      {/* White keys, each its own yellow; the sticky one sits low, so the felt's shadow runs further down it. */}
      {Array.from({ length: COUNT }, (_, i) => (
        <g key={i} data-k={`w${i}`}>
          <rect x={keyX(i)} y={top + (i === STICKY ? 3 : 0)} width={KEY_W} height={len} rx={KEY_W * 0.07} fill={`url(#gk-iv-${i})`} />
          {/* Dirt worked into the edges, where fingers push it. */}
          <rect x={keyX(i) + 0.75} y={top} width={KEY_W - 1.5} height={len} rx={KEY_W * 0.07} fill="none" stroke="#5a4320" strokeOpacity={0.1 + r() * 0.08} strokeWidth="1.2" />
          {/* Played (play.tsx): the key sinks, so the rail's shadow runs further down it, and it takes the blue light. */}
          <rect className="wl-k-shade" x={keyX(i)} y={top} width={KEY_W} height={len * 0.42} fill="url(#gk-sunk)" opacity="0" />
          <rect className="wl-k-light" x={keyX(i)} y={top} width={KEY_W} height={len} rx={KEY_W * 0.07} fill="url(#gk-lit)" opacity="0" />
        </g>
      ))}

      {/* Grime over the ivories, clipped to them. */}
      <rect x="0" y={top} width={W} height={H - top} filter="url(#gk-grime)" clipPath="url(#gk-whites)" opacity="0.07" />

      {/* The chipped key: a small piece of the ivory veneer gone from a front corner, the wood under it. */}
      <g data-on={`w${CHIPPED}`}>
        <polygon points={`${keyX(CHIPPED) + 70},${396} ${keyX(CHIPPED) + 61},${399} ${keyX(CHIPPED) + 57},${408} ${keyX(CHIPPED) + 60},${420} ${keyX(CHIPPED) + 70},${420}`} fill="#b48a55" />
        <polyline points={`${keyX(CHIPPED) + 70},${396} ${keyX(CHIPPED) + 61},${399} ${keyX(CHIPPED) + 57},${408} ${keyX(CHIPPED) + 60},${420}`} fill="none" stroke="#6e4d26" strokeWidth="1" strokeOpacity="0.5" />
      </g>

      {/* A cigarette left on the key slip, long ago. */}
      <g data-on={`w${BURNT}`}>
        <ellipse cx={keyX(BURNT) + 50} cy="396" rx="17" ry="6" opacity="0.6" transform={`rotate(-8 ${keyX(BURNT) + 50} 396)`} fill="url(#gk-burn)" />
      </g>

      {/* Black keys, the matte worn through at the front where they get played. */}
      {Array.from({ length: COUNT }, (_, i) => i).filter((i) => hasBlackAfter(i) && i < COUNT - 1 && i !== BENT).map((i) => {
        const x = blackX(i)
        return (
          <g key={`b${i}`} data-k={`b${i}`}>
            <rect className="wl-k-glow" x={x} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="none" stroke="#3f6dff" strokeWidth={blackW * 0.3} filter="url(#gk-glow)" opacity="0" />
            <rect x={x} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="#080a14" stroke="#1a1d33" strokeWidth={KEY_W * 0.02} />
            <rect x={x + 3} y={top + BLACK_H - 34} width={blackW - 6} height={26} rx="3" fill="#2a2d44" opacity={0.1 + r() * 0.08} />
            <rect className="wl-k-light" x={x} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="url(#gk-ebony)" stroke="#7d9dff" strokeWidth={KEY_W * 0.03} opacity="0" />
          </g>
        )
      })}

      {/* Where E flat sat, and E flat itself, knocked out and lit. */}
      <rect x={bx} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="#05060c" opacity="0.55" />
      {/* Two groups: the outer one is where the key lies (out of line, or home while the record plays), the inner one is the key being played. */}
      <g data-bent="" style={{ transformBox: 'view-box', transformOrigin: `${pivotX}px ${top}px`, transform: 'translate(0px, 24px) rotate(11deg)' }}>
        <g data-k={`b${BENT}`}>
          <rect className="wl-k-glow" x={bx} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="none" stroke="#3f6dff" strokeWidth={blackW * 0.3} filter="url(#gk-glow)" style={{ opacity: 0.95 }} />
          <rect x={bx} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="#080a14" stroke="#1a1d33" strokeWidth={KEY_W * 0.02} />
          <rect className="wl-k-light" x={bx} y={top - 1} width={blackW} height={BLACK_H} rx={blackW * 0.08} fill="url(#gk-ebony)" stroke="#7d9dff" strokeWidth={KEY_W * 0.03} style={{ opacity: 1 }} />
        </g>
      </g>

      {/* Tape, put on by a beginner. */}
      {Object.entries(TAPED).map(([k, t]) => (
        <g key={k} data-on={`w${k}`}>
          <Tape id="gk" cx={keyX(Number(k)) + KEY_W / 2} cy={t.y} rot={t.rot} label={t.label} peel={t.peel} />
        </g>
      ))}

      {/* The felt rail, brass gone dull and uneven. */}
      <rect x="0" y={FELT_Y - H * 0.004} width={W} height={H * 0.011} fill="#a8853f" />
    </svg>
  )
}

/** The letterpress filter for the headline: edges that bit into the paper, ink that ran thin in places. */
export function InkFilter() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <filter id="wl-ink" x="-2%" y="-5%" width="104%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="3" result="edge" />
        <feDisplacementMap in="SourceGraphic" in2="edge" scale="0.9" xChannelSelector="R" yChannelSelector="G" result="bitten" />
        <feTurbulence type="fractalNoise" baseFrequency="0.03 0.06" numOctaves="2" seed="8" result="blot" />
        <feColorMatrix in="blot" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -0.35 0 0 0 1.12" result="thin" />
        <feComposite in="bitten" in2="thin" operator="in" />
      </filter>
    </svg>
  )
}
