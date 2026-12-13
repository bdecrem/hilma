// The art for the three directions: icons and the drawings in each landing page.
// Plain SVG, no client code. Every id is prefixed with the direction and a key,
// so several copies can sit on one page.

/** A hand-drawn loop around a point, the way a teacher circles a bar in blue pencil. */
export function pencilLoop(cx: number, cy: number, rx: number, ry: number, seed = 1): string {
  const pts: string[] = []
  const start = -0.5
  const end = Math.PI * 2 + 0.45
  const steps = 46
  for (let i = 0; i <= steps; i++) {
    const t = start + ((end - start) * i) / steps
    const wobble = 1 + 0.045 * Math.sin(t * 3 + seed) + 0.025 * Math.sin(t * 7 + seed * 2)
    // The pen drifts outward a little on the second pass, so the ends do not meet.
    const drift = 1 + 0.06 * Math.max(0, (t - Math.PI * 2 + 0.6) / 1.05)
    const x = cx + Math.cos(t) * rx * wobble * drift
    const y = cy + Math.sin(t) * ry * wobble * drift - (t > 5.5 ? (t - 5.5) * 2.2 : 0)
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`)
  }
  return pts.join(' ')
}

/* ---------------------------------------------------------------- Back Room */

type KeyRowProps = { width: number; height: number; keyW: number; gap: number; startX: number; firstNote: number; feltY: number; count: number; bentAfter: number; angle: number; drop: number; blackH: number; id: string }

// White keys of a keyboard seen from above, black keys on top, and one black key knocked out of line:
// the one after white key `bentAfter`, which is always a D, so the bent key is E flat, the blue note in C.
export function KeyRow(p: KeyRowProps) {
  const names = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
  // Which gaps carry a black key: after C, D, F, G, A.
  const hasBlackAfter = (i: number) => ['C', 'D', 'F', 'G', 'A'].includes(names[(i + p.firstNote) % 7])
  const blackW = p.keyW * 0.56
  const top = p.feltY + p.height * 0.006
  const keys = Array.from({ length: p.count }, (_, i) => ({ i, x: p.startX + i * (p.keyW + p.gap) }))
  const len = p.height - top + 20
  const blackX = (i: number) => keys[i].x + p.keyW + p.gap / 2 - blackW / 2
  const bx = blackX(p.bentAfter)
  const pivotX = bx + blackW / 2
  const blackRect = (x: number, extra = {}) => <rect x={x} y={top - 1} width={blackW} height={p.blackH} rx={blackW * 0.08} {...extra} />
  return (
    <>
      <defs>
        <linearGradient id={`${p.id}-ivory`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a9a497" />
          <stop offset="0.22" stopColor="#ddd7c8" />
          <stop offset="1" stopColor="#efe9db" />
        </linearGradient>
        <linearGradient id={`${p.id}-ebony`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a0c18" />
          <stop offset="1" stopColor="#1a1f3d" />
        </linearGradient>
        <filter id={`${p.id}-glow`} x="-80%" y="-20%" width="260%" height="140%">
          <feGaussianBlur stdDeviation={blackW * 0.22} />
        </filter>
      </defs>
      {keys.map((k) => <g key={k.i}><rect x={k.x} y={top} width={p.keyW} height={len} rx={p.keyW * 0.07} fill={`url(#${p.id}-ivory)`} /></g>)}
      {keys.filter((k) => hasBlackAfter(k.i) && k.i < p.count - 1 && k.i !== p.bentAfter).map((k) => (
        <g key={`b${k.i}`}>{blackRect(blackX(k.i), { fill: '#080a14', stroke: '#1a1d33', strokeWidth: p.keyW * 0.02 })}</g>
      ))}
      {/* Where the key sat: the dark of the key bed showing through. */}
      {blackRect(bx, { fill: '#05060c', opacity: 0.55 })}
      <g transform={`translate(0 ${p.drop}) rotate(${p.angle} ${pivotX} ${top})`}>
        {blackRect(bx, { fill: 'none', stroke: '#3f6dff', strokeWidth: blackW * 0.3, filter: `url(#${p.id}-glow)`, opacity: 0.95 })}
        {blackRect(bx, { fill: `url(#${p.id}-ebony)`, stroke: '#7d9dff', strokeWidth: p.keyW * 0.03 })}
      </g>
      <rect x="0" y={p.feltY - p.height * 0.004} width={p.width} height={p.height * 0.011} fill="#b8914a" />
    </>
  )
}

// Icon: B C D E F G from the left, so the E flat between D and E sits at the middle (x 50).
// D ends at -18.5 + 3 * 21.5 + 2 * 1.6 = 49.2, so the gap after it is centred at 50.
export function BackRoomIcon({ size, id }: { size: number; id: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Back Room icon">
      <rect width="100" height="100" fill="#0c0f20" />
      <KeyRow id={`bri-${id}`} width={100} height={100} keyW={21.5} gap={1.6} startX={-18.5} firstNote={6} feltY={30} count={6} bentAfter={2} angle={13} drop={5} blackH={46} />
    </svg>
  )
}

// Hero: G A B C D E F G A from the left; D ends at -53.5 + 5 * 47 + 4 * 3 = 193.5, so E flat sits at 195.
export function BackRoomKeys() {
  return (
    <svg className="br-keys" viewBox="0 0 390 330" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <KeyRow id="brh" width={390} height={330} keyW={47} gap={3} startX={-53.5} firstNote={4} feltY={40} count={9} bentAfter={4} angle={11} drop={16} blackH={160} />
    </svg>
  )
}

/* ---------------------------------------------------------------- Indigo */

const COTTON = '#ebe9e2'

function DyeFilter({ id, scale, freq }: { id: string; scale: number; freq: number }) {
  return (
    <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency={freq} numOctaves="3" seed="7" result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale={scale} xChannelSelector="R" yChannelSelector="G" result="d" />
      <feGaussianBlur in="d" stdDeviation={scale * 0.1} />
    </filter>
  )
}

export function IndigoIcon({ size, id }: { size: number; id: string }) {
  const f = `ini-${id}`
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Indigo icon">
      <defs><DyeFilter id={f} scale={4} freq={0.08} /></defs>
      <rect width="100" height="100" fill="#1d2a5c" />
      <g fill={COTTON} filter={`url(#${f})`}>
        <rect x="11" y="-8" width="9" height="116" />
        <rect x="31" y="-8" width="9" height="116" />
        <rect x="58" y="-8" width="7" height="77" />
        <ellipse cx="52.5" cy="71" rx="12.5" ry="9" transform="rotate(-24 52.5 71)" />
        <rect x="80" y="-8" width="9" height="116" />
      </g>
    </svg>
  )
}

export function IndigoCloth() {
  const f = 'inh-dye'
  return (
    <svg className="in-cloth" viewBox="0 0 390 470" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <defs>
        <DyeFilter id={f} scale={9} freq={0.035} />
      </defs>
      <g fill={COTTON} filter={`url(#${f})`}>
        <rect x="22" y="-20" width="30" height="430" />
        <rect x="98" y="-20" width="30" height="392" />
        <rect x="326" y="-20" width="30" height="412" />
        <rect x="236" y="-20" width="24" height="330" />
        <ellipse cx="216" cy="318" rx="42" ry="30" transform="rotate(-24 216 318)" />
      </g>
    </svg>
  )
}

/* ---------------------------------------------------------------- Chart */

const INK = '#17181c'
const PENCIL = '#2350d8'

export function ChartIcon({ size, id }: { size: number; id: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Chart icon" data-k={id}>
      <rect width="100" height="100" fill="#f4f4f0" />
      {[44, 52, 60, 68, 76].map((y) => <line key={y} x1="0" x2="100" y1={y} y2={y} stroke={INK} strokeWidth="1.1" />)}
      <text x="15" y="30" fontFamily="var(--f-ch-hand)" fontSize="19" fill={INK}>C7</text>
      <ellipse cx="34" cy="72" rx="5.4" ry="4" transform="rotate(-22 34 72)" fill={INK} />
      <line x1="38.9" y1="71" x2="38.9" y2="46" stroke={INK} strokeWidth="1.3" />
      {/* The circled note is E flat (the space under the top line), the blue note in C. */}
      <path d="M50 34 L50 52 C56 48.5 57 43.5 50 45.5" fill="none" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      <ellipse cx="65" cy="48" rx="5.4" ry="4" transform="rotate(-22 65 48)" fill={INK} />
      <line x1="60.1" y1="49" x2="60.1" y2="74" stroke={INK} strokeWidth="1.3" />
      <path d={pencilLoop(59, 51, 18, 21, 2)} fill="none" stroke={PENCIL} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** The twelve bars, written the way a bandleader writes them on a chart. */
export const CHART_BARS = ['C7', 'F7', 'C7', 'C7', 'F7', 'F7', 'C7', 'C7', 'G7', 'F7', 'C7', 'G7']

export function ChartLoop() {
  // Around bar 9: row 3 sits at y 204..268 of the chart, its first bar at x 22..108.5, so the centre is (65, 236).
  return (
    <svg className="ch-loop" viewBox="0 0 390 300" aria-hidden="true">
      <path d={pencilLoop(64, 236, 48, 38, 5)} fill="none" stroke={PENCIL} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
