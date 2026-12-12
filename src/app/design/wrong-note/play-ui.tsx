// Four mockups of the play screen in the first chapters, in Back Room's palette.
// Plain SVG, no client code: each is a still of one moment while he plays on the MIDI keyboard.

const BG = '#0b0d1a'
const PANEL = '#12152a'
const LINE = '#262a45'
const SMOKE = '#8c90a8'
const IVORY = '#ece6d6'
const BRASS = '#c9a45c'
const BLUE = '#3f6dff'
const GREEN = '#4fbf7a'
const RED = '#e0533f'
const COND = 'var(--f-br-cond)'
const FELL = 'var(--f-br-fell)'

const W = 640
const H = 360

function Frame({ title, right, children, label }: { title: string; right?: string; children: React.ReactNode; label: string }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="pl-svg">
      <rect width={W} height={H} rx="14" fill={BG} />
      <text x="40" y="44" fontFamily={FELL} fontStyle="italic" fontSize="22" fill={IVORY}>{title}</text>
      {right && <text x="600" y="44" textAnchor="end" fontFamily={COND} fontSize="15" letterSpacing="1.5" fill={SMOKE}>{right.toUpperCase()}</text>}
      {children}
    </svg>
  )
}

/* -------------------------------------------------------------- the chord chart */

// Minor blues in A, four bars to a row. Bars 4 and 8 are held: one long pill instead of four dots.
const MINOR_BLUES = ['Am', 'Am', 'Am', 'Am', 'Dm', 'Dm', 'Am', 'Am', 'E7', 'Dm', 'Am', 'E7']
const HOLDS = new Set([3, 7])

type ChartOpts = { x: number; y: number; barW: number; rowH: number; current: number; beat: number; nameSize: number; dimRowsBut?: number; late?: number }

function ChordRows(o: ChartOpts) {
  const out: React.ReactNode[] = []
  for (let r = 0; r < 3; r++) {
    const y = o.y + r * o.rowH
    const rowDim = o.dimRowsBut !== undefined && r !== o.dimRowsBut
    out.push(<line key={`l${r}`} x1={o.x} x2={o.x + 4 * o.barW} y1={y + o.rowH - 6} y2={y + o.rowH - 6} stroke={LINE} />)
    for (let b = 0; b < 4; b++) {
      const i = r * 4 + b
      const bx = o.x + b * o.barW
      const past = i < o.current
      const now = i === o.current
      const nameFill = now ? IVORY : past ? SMOKE : IVORY
      const op = rowDim ? 0.35 : past ? 0.7 : 1
      // Big chart: dots under the chord name. Compact rows: dots on the same line, after the name.
      const inline = o.nameSize < 24
      const dotY = inline ? y + (o.rowH - 6) / 2 : y + o.rowH - 24
      const dotX = inline ? bx + 58 : bx + 18
      const nameY = inline ? dotY + o.nameSize * 0.36 : y + 10 + o.nameSize
      out.push(
        <g key={i} opacity={op}>
          {now && <rect x={bx + 3} y={y + 2} width={o.barW - 6} height={o.rowH - 12} rx="8" fill="rgba(63,109,255,0.13)" stroke={BLUE} strokeWidth="1.5" />}
          <line x1={bx} x2={bx} y1={y + 6} y2={y + o.rowH - 10} stroke={LINE} strokeWidth="1.5" />
          <text x={bx + 16} y={nameY} fontFamily={COND} fontWeight="600" fontSize={o.nameSize} fill={nameFill}>{MINOR_BLUES[i]}</text>
          {o.late === i && <text x={bx + o.barW - 14} y={y + 26} textAnchor="end" fontFamily={COND} fontSize="13" letterSpacing="1" fill={RED}>LATE</text>}
          {HOLDS.has(i) ? (
            <rect x={dotX - 4} y={dotY - 4} width={3 * 20 + 8} height="8" rx="4" fill={past || now ? BRASS : 'none'} stroke={past || now ? 'none' : SMOKE} strokeWidth="1.3" />
          ) : (
            [0, 1, 2, 3].map((d) => {
              const lit = past || (now && d < o.beat)
              return <circle key={d} cx={dotX + d * 20} cy={dotY} r="4" fill={now && lit ? BLUE : lit ? BRASS : 'none'} stroke={lit ? 'none' : SMOKE} strokeWidth="1.3" />
            })
          )}
        </g>,
      )
    }
    out.push(<line key={`e${r}`} x1={o.x + 4 * o.barW} x2={o.x + 4 * o.barW} y1={y + 6} y2={y + o.rowH - 10} stroke={LINE} strokeWidth="1.5" opacity={rowDim ? 0.35 : 1} />)
  }
  return <>{out}</>
}

export function ChordChartMock() {
  return (
    <Frame title="Minor blues in A" right="84 bpm · shuffle" label="Chord chart: twelve bars in three rows, the current bar lit">
      <ChordRows x={40} y={74} barW={140} rowH={88} current={5} beat={3} nameSize={28} late={2} />
    </Frame>
  )
}

/* -------------------------------------------------------------- the piano roll */

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const BLACK = new Set([1, 3, 6, 8, 10])
const midi = (n: string) => {
  const m = n.match(/^([A-G])(b?)(\d)$/)!
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1] as 'C']
  return 12 * (Number(m[3]) + 1) + base - (m[2] ? 1 : 0)
}
// A blues scale: A C D E♭ E G.
const IN_SCALE = new Set([9, 0, 2, 3, 4, 7])

// [start beat, length in beats, pitch] over four bars of 4 beats.
const MELODY: [number, number, string][] = [
  [0, 1, 'A4'], [1, 1, 'C5'], [2, 0.5, 'D5'], [2.5, 0.5, 'Eb5'], [3, 1, 'E5'],
  [4, 2, 'G4'], [6, 1, 'A4'], [7, 1, 'C5'],
  [8, 1.5, 'E5'], [9.5, 0.5, 'D5'], [10, 2, 'C5'],
  [12, 1, 'A4'], [13, 0.5, 'C5'], [13.5, 0.5, 'A4'], [14, 2, 'G4'],
]

function Roll({ x, y, w, h, now, labels = true }: { x: number; y: number; w: number; h: number; now: number; labels?: boolean }) {
  const lo = midi('E4')
  const hi = midi('E5')
  const rowH = h / (hi - lo + 1)
  const beatW = w / 16
  const rows = []
  for (let n = hi; n >= lo; n--) {
    const ry = y + (hi - n) * rowH
    const pc = n % 12
    rows.push(
      <g key={n}>
        <rect x={x} y={ry} width={w} height={rowH} fill={BLACK.has(pc) ? '#0e1022' : PANEL} />
        {labels && IN_SCALE.has(pc) && <text x={x - 10} y={ry + rowH * 0.72} textAnchor="end" fontFamily={COND} fontSize="13" fill={SMOKE}>{NAMES[pc]}</text>}
      </g>,
    )
  }
  const grid = Array.from({ length: 17 }, (_, b) => (
    <line key={b} x1={x + b * beatW} x2={x + b * beatW} y1={y} y2={y + h} stroke={b % 4 === 0 ? '#3a3f63' : LINE} strokeWidth={b % 4 === 0 ? 1.5 : 1} />
  ))
  const notes = MELODY.map(([s, len, p], i) => {
    const n = midi(p)
    const nx = x + s * beatW + 1.5
    const ny = y + (hi - n) * rowH + 1.5
    const playing = s <= now && now < s + len
    const done = s + len <= now
    return (
      <rect key={i} x={nx} y={ny} width={len * beatW - 3} height={rowH - 3} rx="3"
        fill={playing ? BLUE : done ? '#5d6180' : IVORY} stroke={playing ? '#a9bcff' : 'none'} strokeWidth="1.2" />
    )
  })
  return (
    <>
      {rows}
      {grid}
      {notes}
    </>
  )
}

export function PianoRollMock() {
  const x = 76
  const w = 524
  const now = 6.5
  const cx = x + (now * w) / 16
  return (
    <Frame title="Right hand" right="A blues scale" label="Piano roll: the melody as bars, higher notes higher, time left to right">
      <Roll x={x} y={72} w={w} h={250} now={now} />
      <line x1={cx} x2={cx} y1={66} y2={328} stroke={BLUE} strokeWidth="2" />
    </Frame>
  )
}

/* -------------------------------------------------------------- both at once */

export function BothMock() {
  const x = 40
  const w = 560
  // Current row is the second (bars 5 to 8); the cursor is on bar 6, beat 2 and a half.
  const now = 5.5
  const cx = x + (now * w) / 16
  const chartY = 62
  const rowH = 52
  const rollY = 230
  return (
    <Frame title="Both hands" right="Lesson 4" label="Chord rows with the piano roll under them, one cursor through both">
      <ChordRows x={x} y={chartY} barW={140} rowH={rowH} current={5} beat={2} nameSize={20} dimRowsBut={1} />
      <Roll x={x} y={rollY} w={w} h={100} now={now} labels={false} />
      <line x1={cx} x2={cx} y1={chartY + rowH} y2={chartY + 2 * rowH - 8} stroke={BLUE} strokeWidth="2" />
      <line x1={cx} x2={cx} y1={chartY + 2 * rowH - 8} y2={rollY} stroke={BLUE} strokeWidth="1.5" strokeDasharray="3 5" opacity="0.6" />
      <line x1={cx} x2={cx} y1={rollY} y2={rollY + 100} stroke={BLUE} strokeWidth="2" />
    </Frame>
  )
}

/* -------------------------------------------------------------- ghost keys and feedback */

export function GhostKeysMock() {
  const x0 = 35
  const kw = 38
  const top = 150
  const whiteH = 180
  const blackH = 112
  const bw = kw * 0.58
  // C3 to C5: fifteen white keys.
  const whites = Array.from({ length: 15 }, (_, i) => {
    const oct = Math.floor(i / 7)
    const step = [0, 2, 4, 5, 7, 9, 11][i % 7]
    return { i, n: 48 + oct * 12 + step, x: x0 + i * kw }
  })
  const blacks = whites.filter((k) => [0, 2, 5, 7, 9].includes(k.n % 12) && k.i < 14).map((k) => ({ n: k.n + 1, x: k.x + kw - bw / 2 }))
  // He is playing Am (A3 C4 E4) and hit E♭4 instead of E4; Dm (D4 F4 A4) comes next.
  const right = new Set([57, 60])
  const wrong = new Set([63])
  const ghost = new Set([62, 65, 69])
  const keyFill = (n: number, isBlack: boolean) =>
    right.has(n) ? GREEN : wrong.has(n) ? RED : ghost.has(n) ? (isBlack ? '#1d2a6b' : '#d4dbf4') : isBlack ? '#080a14' : IVORY
  const seg = ['Off', 'When I hesitate', 'Always']
  return (
    <Frame title="The keys" right="Am now · Dm next" label="Keyboard: the next chord glows faintly, right keys green, wrong keys red">
      <defs>
        <filter id="pl-ghost" x="-50%" y="-20%" width="200%" height="140%"><feGaussianBlur stdDeviation="5" /></filter>
      </defs>
      <text x="40" y="94" fontFamily={COND} fontSize="14" letterSpacing="1.5" fill={SMOKE}>GHOST KEYS</text>
      {seg.map((s, i) => {
        const sx = 150 + [0, 52, 196][i]
        const on = i === 1
        return (
          <g key={s}>
            <rect x={sx} y={76} width={[44, 136, 72][i]} height={28} rx="14" fill={on ? 'rgba(201,164,92,0.16)' : 'none'} stroke={on ? BRASS : LINE} />
            <text x={sx + [44, 136, 72][i] / 2} y={95} textAnchor="middle" fontFamily={COND} fontSize="15" fill={on ? BRASS : SMOKE}>{s}</text>
          </g>
        )
      })}
      <rect x={x0 - 4} y={top - 6} width={15 * kw + 8} height="5" fill="#b8914a" />
      {whites.filter((k) => ghost.has(k.n)).map((k) => (
        <rect key={`g${k.n}`} x={k.x + 2} y={top} width={kw - 4} height={whiteH} rx="4" fill="none" stroke={BLUE} strokeWidth="6" filter="url(#pl-ghost)" />
      ))}
      {whites.map((k) => (
        <rect key={k.n} x={k.x + 1} y={top} width={kw - 2} height={whiteH} rx="4" fill={keyFill(k.n, false)} />
      ))}
      {blacks.map((k) => (
        <g key={k.n}>
          {ghost.has(k.n) && <rect x={k.x} y={top - 1} width={bw} height={blackH} rx="3" fill="none" stroke={BLUE} strokeWidth="6" filter="url(#pl-ghost)" />}
          <rect x={k.x} y={top - 1} width={bw} height={blackH} rx="3" fill={keyFill(k.n, true)} stroke="#1a1d33" />
        </g>
      ))}
      {/* Note names under the keys he pressed, so green and red read without colour too. */}
      {[...whites, ...blacks].filter((k) => right.has(k.n) || wrong.has(k.n)).map((k) => {
        const isBlack = BLACK.has(k.n % 12)
        const cx = isBlack ? k.x + bw / 2 : k.x + kw / 2
        const ty = isBlack ? top + blackH - 12 : top + whiteH - 14
        return <text key={`t${k.n}`} x={cx} y={ty} textAnchor="middle" fontFamily={COND} fontWeight="600" fontSize="14" fill={isBlack ? '#fff' : BG}>{NAMES[k.n % 12]}</text>
      })}
    </Frame>
  )
}
