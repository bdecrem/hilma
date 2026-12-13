// A piano player's hand for Wrong Note, drawn the way an illustrator inks: one tapered brush line
// that is heavier on the shadow side, nails, the folds over the knuckles, and nothing else.
//
// Same contract as the app's HandView (apps/wrongnote/WrongNote/Lesson/Hands.swift): a right hand
// seen from above, fingers up, thumb on the left, in a 240 × 200 box. `down` (and `lit`) fills a
// finger brass, `next` turns its line blue, `tuck` folds the thumb in under the palm (drawn as a
// dashed ghost), `right: false` mirrors it into a left hand. The thumb pivots about (86, 164):
// -42° at rest, +58° tucked, as in the app.
//
// Pure functions, no DOM: the designs page renders it on the server and the export script writes
// the SVG files with it (scripts/wrongnote/hand-export.ts).

export type HandStyleName = 'ink' | 'woodcut'
export type HandPose = { down?: number | null; next?: number | null; lit?: number[]; tuck?: boolean; right?: boolean }
export type HandOptions = HandPose & {
  style?: HandStyleName
  /** Leave out the folds and the knuckles below about 90 px tall, where they would only blur. */
  small?: boolean
  /** Draw on this colour (a rect behind the hand); none by default. */
  background?: string
  /** Seed for the line's wobble, so two hands on one screen are not identical copies. */
  seed?: number
}

// Back Room, the app's colours (apps/wrongnote/DESIGN.md).
export const BACK_ROOM = {
  ground: '#0A0B11',
  panel: '#13141D',
  line: '#2A2B38',
  text: '#E4DDCB',
  muted: '#8A8C9E',
  signal: '#C9A45C',
  cue: '#4A74FF',
  ivory: '#D8D1BE',
}

type P = [number, number]
type Tone = 'on' | 'cue' | 'rest'

// ---------- small geometry ----------

const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]]
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]]
const mul = (a: P, k: number): P => [a[0] * k, a[1] * k]
const len = (a: P) => Math.hypot(a[0], a[1])
const norm = (a: P): P => { const l = len(a) || 1; return [a[0] / l, a[1] / l] }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerpP = (a: P, b: P, t: number): P => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const smooth = (e0: number, e1: number, x: number) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t) }
const rad = (d: number) => (d * Math.PI) / 180
const rot = (p: P, about: P, deg: number): P => {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg))
  const x = p[0] - about[0], y = p[1] - about[1]
  return [about[0] + x * c - y * s, about[1] + x * s + y * c]
}
const f1 = (n: number) => (Math.round(n * 10) / 10).toString()

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A smooth wobble in [-1, 1] along a stroke: three slow sines with random phases. */
function wobble(r: () => number) {
  const ph = [r(), r(), r()].map((x) => x * Math.PI * 2)
  const fr = [1.3 + r(), 2.9 + r() * 2, 6 + r() * 3]
  return (t: number) => (Math.sin(t * fr[0] * Math.PI + ph[0]) * 0.55 + Math.sin(t * fr[1] * Math.PI + ph[1]) * 0.3 + Math.sin(t * fr[2] * Math.PI + ph[2]) * 0.15)
}

/** Catmull-Rom through the points, sampled densely. */
function spline(pts: P[], per = 10): P[] {
  if (pts.length < 3) {
    const out: P[] = []
    for (let i = 0; i <= per; i++) out.push(lerpP(pts[0], pts[pts.length - 1], i / per))
    return out
  }
  const out: P[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ])
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

/** Resample a polyline to evenly spaced points. */
function resample(pts: P[], step = 1.2): P[] {
  const out: P[] = [pts[0]]
  let carry = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]
    const d = len(sub(b, a))
    let s = step - carry
    while (s <= d) { out.push(lerpP(a, b, s / d)); s += step }
    carry = d - (s - step)
  }
  const last = pts[pts.length - 1]
  if (len(sub(last, out[out.length - 1])) > step * 0.3) out.push(last)
  return out
}

/** A closed outline as a smooth path: quadratic curves through the midpoints. */
function closedPath(pts: P[]): string {
  const n = pts.length
  const mid = (i: number) => lerpP(pts[i % n], pts[(i + 1) % n], 0.5)
  let d = `M${f1(mid(0)[0])} ${f1(mid(0)[1])}`
  for (let i = 1; i <= n; i++) {
    const c = pts[i % n], m = mid(i)
    d += `Q${f1(c[0])} ${f1(c[1])} ${f1(m[0])} ${f1(m[1])}`
  }
  return d + 'Z'
}

/** An open centre line as a smooth path, for strokes drawn with a pen (the dashed ghost). */
function openPath(pts: P[]): string {
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`
  for (let i = 1; i < pts.length - 1; i++) {
    const m = lerpP(pts[i], pts[i + 1], 0.5)
    d += `Q${f1(pts[i][0])} ${f1(pts[i][1])} ${f1(m[0])} ${f1(m[1])}`
  }
  const l = pts[pts.length - 1]
  return d + `L${f1(l[0])} ${f1(l[1])}`
}

/**
 * A brush stroke along `center`: a filled shape whose width at arc fraction s is width(s), with a
 * slow wobble in width and position so it reads as drawn by hand.
 */
/** Light comes from the upper left, so a contour facing down and to the right is drawn heavier. */
const LIGHT_AWAY: P = norm([0.75, 0.55])
function brush(center: P[], width: (s: number) => number, r: () => number, jitter = 1, outward: -1 | 0 | 1 = 0): string {
  const pts = resample(center, 2.4)
  if (pts.length < 2) return ''
  const ww = wobble(r), wp = wobble(r)
  const total = pts.reduce((acc, p, i) => (i ? acc + len(sub(p, pts[i - 1])) : 0), 0)
  let run = 0
  const left: P[] = [], right: P[] = []
  for (let i = 0; i < pts.length; i++) {
    if (i) run += len(sub(pts[i], pts[i - 1]))
    const s = total ? run / total : 0
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    const t = norm(sub(b, a))
    const n: P = [-t[1], t[0]]
    const facing = outward ? outward * (n[0] * LIGHT_AWAY[0] + n[1] * LIGHT_AWAY[1]) : 0
    const shade = outward ? 0.72 + 0.62 * smooth(-0.6, 0.8, facing) : 1
    const w = Math.max(0.05, width(s) * shade * (1 + 0.16 * jitter * ww(s)))
    const c = add(pts[i], mul(n, 0.35 * jitter * wp(s)))
    left.push(add(c, mul(n, w / 2)))
    right.push(sub(c, mul(n, w / 2)))
  }
  return closedPath([...left, ...right.reverse()])
}

/** Width profile of a line: thin at both ends, `a` at the start, `b` at the end. */
const taper = (a: number, b: number, inn = 0.1, out = 0.1) => (s: number) =>
  lerp(a, b, smooth(0.3, 0.7, s)) * Math.min(1, inn > 0 ? Math.pow(clamp(s / inn), 0.6) : 1, out > 0 ? Math.pow(clamp((1 - s) / out), 0.6) : 1)

// ---------- the hand ----------

/** Fingers 2 to 5: knuckle, lean (degrees, + to the right), length knuckle to tip, width, bend. */
const FINGERS: Record<number, { k: P; lean: number; L: number; W: number; bend: number }> = {
  2: { k: [97, 115], lean: -7, L: 89, W: 32, bend: 0.03 },
  3: { k: [134, 106], lean: -1, L: 101, W: 34, bend: 0.012 },
  4: { k: [170, 111], lean: 5.5, L: 93, W: 30.5, bend: -0.022 },
  5: { k: [203, 125], lean: 13.5, L: 71, W: 25, bend: -0.05 },
}
const THUMB_PIVOT: P = [86, 164]
export const THUMB_REST = -42
export const THUMB_TUCK = 58
/** Where the lit fill of a finger starts, and the web between fingers, as fractions of its length. */
const T_FILL = 0.27
const T_WEB = 0.27

/** Width of a finger at fraction t (knuckle 0, tip 1): the joints swell a little. */
const FINGER_W: P[] = [[0, 1.0], [0.25, 0.95], [0.42, 0.86], [0.53, 0.895], [0.66, 0.8], [0.78, 0.815], [0.9, 0.8], [1, 0.76]]
function widthAt(t: number) {
  for (let i = 1; i < FINGER_W.length; i++) {
    if (t <= FINGER_W[i][0]) {
      const [t0, w0] = FINGER_W[i - 1], [t1, w1] = FINGER_W[i]
      return lerp(w0, w1, smooth(t0, t1, t))
    }
  }
  return FINGER_W[FINGER_W.length - 1][1]
}

type Frame = { at: (t: number) => P; dir: (t: number) => P; half: (t: number) => number; L: number; W: number }

function fingerFrame(f: number): Frame {
  const g = FINGERS[f]
  const up: P = [Math.sin(rad(g.lean)), -Math.cos(rad(g.lean))]
  const side: P = [-up[1], up[0]] // to the right of the finger
  const at = (t: number): P => add(add(g.k, mul(up, g.L * t)), mul(side, g.bend * g.L * t * t))
  const dir = (t: number): P => norm(sub(at(t + 0.01), at(t - 0.01)))
  return { at, dir, half: (t) => (g.W * widthAt(t)) / 2, L: g.L, W: g.W }
}

/** The thumb in its own frame: base below the pivot, pointing straight up, then rotated. */
const THUMB = { from: 34, to: -86, bend: -0.06 } // local y from the pivot, + is down
const THUMB_W: P[] = [[0, 50], [0.22, 44], [0.42, 36], [0.6, 32], [0.75, 30.5], [0.88, 31], [1, 29]]
function thumbFrame(angle: number): Frame {
  const L = THUMB.from - THUMB.to
  const local = (t: number): P => [THUMB.bend * L * t * t * 1.0 * (t > 0.5 ? 1 : t * 2), THUMB.from - L * t]
  const at = (t: number): P => rot(add(THUMB_PIVOT, local(t)), THUMB_PIVOT, angle)
  const dir = (t: number): P => norm(sub(at(t + 0.01), at(t - 0.01)))
  const half = (t: number) => {
    for (let i = 1; i < THUMB_W.length; i++) {
      if (t <= THUMB_W[i][0]) return lerp(THUMB_W[i - 1][1], THUMB_W[i][1], smooth(THUMB_W[i - 1][0], THUMB_W[i][0], t)) / 2
    }
    return THUMB_W[THUMB_W.length - 1][1] / 2
  }
  return { at, dir, half, L, W: 36 }
}

/** A point on a finger's edge: side -1 is the left edge, +1 the right. */
function edge(fr: Frame, t: number, side: -1 | 1): P {
  const d = fr.dir(t)
  const n: P = [-d[1], d[0]]
  return add(fr.at(t), mul(n, side * fr.half(t)))
}

/** The rounded tip, left edge to right edge, as an arch slightly squarer than a half circle. */
function tipArc(fr: Frame, tCap: number, steps = 14): P[] {
  const c = fr.at(tCap), d = fr.dir(tCap)
  const n: P = [-d[1], d[0]]
  const r = fr.half(tCap)
  const reach = fr.L * (1 - tCap)
  const out: P[] = []
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI - (i / steps) * Math.PI // left (π) to right (0)
    const ca = Math.cos(a), sa = Math.sin(a)
    const sq = Math.sign(sa) * Math.pow(Math.abs(sa), 0.8) // a little squarer than a circle
    out.push(add(add(c, mul(n, ca * r)), mul(d, sq * reach)))
  }
  return out
}

function capT(fr: Frame) { return 1 - (fr.half(1) * 0.95) / fr.L }

/** The outline of a finger from fraction t0 on its left edge, round the tip, down to t0 on its right. */
function fingerOutline(fr: Frame, t0: number, t1 = t0): P[] {
  const tc = capT(fr)
  const leftSide: P[] = [], rightSide: P[] = []
  const n = 22
  for (let i = 0; i <= n; i++) leftSide.push(edge(fr, lerp(t0, tc, i / n), -1))
  for (let i = n; i >= 0; i--) rightSide.push(edge(fr, lerp(t1, tc, i / n), 1))
  return [...leftSide, ...tipArc(fr, tc).slice(1, -1), ...rightSide]
}

/** A fold across a finger at fraction t: a short arc bowed toward the tip. */
function fold(fr: Frame, t: number, span: number, bow: number, shift = 0): P[] {
  const c = fr.at(t), d = fr.dir(t)
  const n: P = [-d[1], d[0]]
  const h = fr.half(t) * span
  const pts: P[] = []
  for (let i = 0; i <= 8; i++) {
    const u = i / 8 * 2 - 1
    pts.push(add(add(c, mul(n, u * h + shift * fr.half(t))), mul(d, (1 - u * u) * bow)))
  }
  return pts
}

/** The nail: a rounded oblong near the tip, open at its far end where it meets the tip's line. */
function nail(fr: Frame, wide = 0.62, offset = 0): P[] {
  const tc = capT(fr)
  const tBase = 1 - 0.2 * (fr.W / fr.L) * 3.1
  const tTop = tc + (1 - tc) * 0.35
  const pts: P[] = []
  const w = (t: number) => fr.half(t) * wide
  const at = (t: number, u: number): P => {
    const d = fr.dir(t), n: P = [-d[1], d[0]]
    return add(fr.at(t), mul(n, u * w(t) + offset * fr.half(t)))
  }
  // left side down, the cuticle round, right side up
  for (let i = 0; i <= 6; i++) pts.push(at(lerp(tTop, tBase + 0.03, i / 6), -1))
  for (let i = 1; i < 8; i++) {
    const a = Math.PI + (i / 8) * Math.PI
    const c = fr.at(tBase + 0.03), d = fr.dir(tBase), n: P = [-d[1], d[0]]
    const r = w(tBase)
    pts.push(add(add(c, mul(n, Math.cos(a) * r + offset * fr.half(tBase))), mul(d, Math.sin(a) * r * 0.7)))
  }
  for (let i = 0; i <= 6; i++) pts.push(at(lerp(tBase + 0.03, tTop, i / 6), 1))
  return pts
}

function joinCurve(a: P, aDir: P, b: P, bDir: P, k = 0.45): P[] {
  const d = len(sub(b, a)) * k
  const c1 = add(a, mul(aDir, d)), c2 = sub(b, mul(bDir, d))
  const out: P[] = []
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, u = 1 - t
    out.push([
      u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0],
      u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1],
    ])
  }
  return out
}

// Barlow Condensed SemiBold numerals (the app's label face), units per em 1000, y up.
const DIGITS: Record<number, { w: number; d: string }> = {
  1: { w: 274, d: 'M122 700H218Q223 700 226.5 696.5Q230 693 230 688V12Q230 7 226.5 3.5Q223 0 218 0H126Q121 0 117.5 3.5Q114 7 114 12V576Q114 578 112.5 580.0Q111 582 109 581L27 565H24Q13 565 13 576L10 643Q10 653 18 657L107 697Q114 700 122 700Z' },
  2: { w: 425, d: 'M173 100H392Q397 100 400.5 96.5Q404 93 404 88V12Q404 7 400.5 3.5Q397 0 392 0H43Q38 0 34.5 3.5Q31 7 31 12V92Q31 101 36 107L75 160Q114 212 151.5 266.0Q189 320 215 363Q273 459 273 522Q273 562 255.5 585.0Q238 608 209 608Q180 608 163.0 585.5Q146 563 147 526V487Q147 482 143.5 478.5Q140 475 135 475H41Q36 475 32.5 478.5Q29 482 29 487V530Q33 610 83.5 659.0Q134 708 214 708Q293 708 341.5 656.5Q390 605 390 521Q390 471 373.0 422.0Q356 373 319 317Q294 277 259.5 229.0Q225 181 214 166Q184 126 170 106Q168 104 169.0 102.0Q170 100 173 100Z' },
  3: { w: 426, d: 'M387 218Q387 169 380 134Q368 66 325.5 29.0Q283 -8 210 -8Q134 -8 86.0 32.5Q38 73 32 143Q30 165 28 207Q28 219 40 219H132Q144 219 144 207Q146 173 148 156Q153 125 169.0 108.5Q185 92 210 92Q234 92 250.0 107.5Q266 123 271 152Q276 182 276 230Q276 281 269 315Q263 341 248.0 355.0Q233 369 210 369Q195 369 183 360Q177 356 174 356Q172 356 166 360L119 408Q115 412 115 417Q115 421 118 425L243 595Q245 597 243.5 599.0Q242 601 239 601H49Q44 601 40.5 604.5Q37 608 37 613V688Q37 693 40.5 696.5Q44 700 49 700H373Q378 700 381.5 696.5Q385 693 385 688V609Q385 602 380 594L266 438Q262 432 268 431Q309 426 338.5 392.0Q368 358 378 307Q387 267 387 218Z' },
  4: { w: 459, d: 'M443 275V194Q443 189 439.5 185.5Q436 182 431 182H401Q396 182 396 177V12Q396 7 392.5 3.5Q389 0 384 0H292Q287 0 283.5 3.5Q280 7 280 12V177Q280 182 275 182H29Q24 182 20.5 185.5Q17 189 17 194V259Q17 268 19 274L158 690Q161 700 171 700H271Q277 700 280.0 696.5Q283 693 281 686L153 293Q152 287 157 287H275Q280 287 280 292V412Q280 417 283.5 420.5Q287 424 292 424H384Q389 424 392.5 420.5Q396 417 396 412V292Q396 287 401 287H431Q436 287 439.5 283.5Q443 280 443 275Z' },
  5: { w: 428, d: 'M400 216Q400 175 396 146Q391 72 344.0 32.0Q297 -8 219 -8Q145 -8 99.0 30.0Q53 68 43 144L40 172Q40 184 52 184H144Q156 184 157 172Q157 166 159 154Q171 92 219 92Q244 92 259.5 108.0Q275 124 280 153Q284 178 284 217Q284 254 278 281Q273 307 257.5 321.5Q242 336 219 336Q171 336 157 290Q154 279 144 279H51Q46 279 42.5 282.5Q39 286 39 291V688Q39 693 42.5 696.5Q46 700 51 700H377Q382 700 385.5 696.5Q389 693 389 688V612Q389 607 385.5 603.5Q382 600 377 600H160Q155 600 155 595V400Q155 397 157.0 396.5Q159 396 161 398Q178 416 202.5 426.5Q227 437 254 437Q314 437 350.5 398.5Q387 360 394 290Q400 259 400 216Z' },
}

function digit(n: number, at: P, size: number, fill: string) {
  const g = DIGITS[n]
  const s = size / 1000
  return `<path d="${g.d}" fill="${fill}" transform="translate(${f1(at[0] - (g.w * s) / 2)} ${f1(at[1] + 350 * s)}) scale(${s} ${-s})"/>`
}

// ---------- drawing ----------

export function handSvg(o: HandOptions = {}): string {
  const style = o.style ?? 'ink'
  const C = BACK_ROOM
  const r = rng(o.seed ?? 7)
  const right = o.right !== false
  const tone = (f: number): Tone => (o.down === f || o.lit?.includes(f) ? 'on' : o.next === f ? 'cue' : 'rest')
  const tuck = !!o.tuck
  const angle = tuck ? THUMB_TUCK : THUMB_REST

  const ink = style === 'ink'
  // Ink: an ivory line on a dark hand. Woodcut: a bone hand, the lines cut out of it.
  const handFill = ink ? C.ground : C.ivory
  const lineCol = ink ? C.text : C.ground
  const W = o.small ? 1.9 : 1 // lines a little heavier when it is drawn small

  const fr: Record<number, Frame> = { 2: fingerFrame(2), 3: fingerFrame(3), 4: fingerFrame(4), 5: fingerFrame(5) }
  const th = thumbFrame(angle)
  const thRest = thumbFrame(THUMB_REST)

  const fills: string[] = []
  const lines: string[] = []
  const marks: string[] = []
  const nums: string[] = []

  const fillFor = (t: Tone) => (t === 'on' ? C.signal : handFill)
  // The contour keeps its colour on a pressed finger so the finger still stands off the hand; the
  // nail and folds inside a brass finger go dark.
  const lineFor = (t: Tone) => (t === 'cue' ? C.cue : lineCol)
  const markFor = (t: Tone) => (t === 'on' ? C.ground : t === 'cue' ? C.cue : lineCol)
  const cut = ink ? '' : C.ground // woodcut: gouge marks on the shadow side
  /** A line cut just inside the shadow edge, broken in two, the way a woodcut rounds a form. */
  const carve = (F: Frame, t0: number, t1: number, side: -1 | 1, col: string) => {
    const out: string[] = []
    const split = lerp(t0, t1, 0.42 + r() * 0.1)
    for (const [a, b] of [[t0, split - 0.03], [split + 0.03, t1]] as const) {
      const pts: P[] = []
      for (let i = 0; i <= 10; i++) {
        const t = lerp(a, b, i / 10)
        const e = edge(F, t, side), c = F.at(t)
        pts.push(lerpP(e, c, 0.24))
      }
      out.push(`<path d="${brush(pts, taper(1.5 * W, 1.5 * W, 0.3, 0.3), r, 0.6)}" fill="${col}"/>`)
    }
    return out
  }
  /** Short tapered gouges from a finger's edge inward, the way a woodcut shades a round form. */
  const gouges = (F: Frame, t0: number, t1: number, side: -1 | 1, n: number, reach: number, col: string) => {
    const out: string[] = []
    for (let i = 0; i < n; i++) {
      const t = lerp(t0, t1, (i + 0.5) / n) + (r() - 0.5) * 0.012
      const a = edge(F, t, side)
      const d = F.dir(t), nn: P = [-d[1], d[0]]
      const inward = mul(nn, -side)
      const k = reach * (0.75 + r() * 0.4) * F.half(t)
      const b = add(add(a, mul(inward, k)), mul(d, -k * 0.35))
      out.push(`<path d="${brush([add(a, mul(inward, -0.6)), lerpP(a, b, 0.5), b], taper(1.9 * W, 0.2, 0.02, 0.95), r, 0.4)}" fill="${col}"/>`)
    }
    return out
  }

  // --- the palm: from the index's left edge, round the thumb (or not), down off the box, back up
  // the little finger's side, and across the webs.
  const webs: P[] = []
  for (const [a, b] of [[2, 3], [3, 4], [4, 5]] as const) {
    webs.push(add(lerpP(edge(fr[a], T_WEB, 1), edge(fr[b], T_WEB, -1), 0.5), [0, 2.5]))
  }
  const idxL0 = edge(fr[2], 0.02, -1)
  const ulnar: P[] = spline([edge(fr[5], 0.12, 1), [217.5, 142], [216, 166], [210.5, 188], [206, 210]], 8)

  // The web between thumb and index, when the thumb is out.
  const thumbIn = (t: number) => edge(th, t, 1) // the side facing the index (right side in its frame)
  const thumbOut = (t: number) => edge(th, t, -1)
  let radial: P[] // index base down to the bottom of the box, on the thumb side
  let webThumb: P[] = []
  if (!tuck) {
    const tIn = 0.44
    webThumb = joinCurve(edge(fr[2], 0.12, -1), mul(fr[2].dir(0.12), -1), thumbIn(tIn), th.dir(tIn), 0.55)
    // The crease across the base of the thumb, then down its outer edge to the wrist.
    radial = [...webThumb, ...spline([thumbIn(tIn), lerpP(thumbIn(0.3), thumbOut(0.3), 0.45), thumbOut(0.2)], 6).slice(1)]
    for (let i = 0; i <= 10; i++) radial.push(thumbOut(lerp(0.2, 0, i / 10)))
    radial.push([thumbOut(0)[0] + 1, 214])
  } else {
    radial = spline([edge(fr[2], 0.12, -1), idxL0, [75.5, 140], [76.5, 168], [82, 192], [86, 214]], 8)
  }
  const palm: P[] = [
    ...radial,
    [206, 214],
    ...ulnar.slice().reverse(),
    edge(fr[5], T_WEB, -1), webs[2], edge(fr[4], T_WEB, 1),
    edge(fr[4], T_WEB, -1), webs[1], edge(fr[3], T_WEB, 1),
    edge(fr[3], T_WEB, -1), webs[0], edge(fr[2], T_WEB, 1),
    edge(fr[2], T_WEB, -1),
  ]

  // --- under the palm: the thumb and the base of each finger, so no seam shows at the webs
  const t1 = tone(1)
  if (!tuck) fills.push(`<path d="${closedPath(fingerOutline(th, 0, 0))}" fill="${handFill}"/>`)
  for (const f of [2, 3, 4, 5]) fills.push(`<path d="${closedPath(fingerOutline(fr[f], 0.12))}" fill="${handFill}"/>`)
  fills.push(`<path d="${closedPath(palm)}" fill="${handFill}"/>`)

  // --- colour on a pressed or next finger, from just above the web to the tip
  const colourOn = (F: Frame, t0: number, t: Tone, bowUp = true) => {
    if (t === 'rest') return
    const shape = fingerOutline(F, t0)
    const a = shape[shape.length - 1], b = shape[0]
    const d = F.dir(t0)
    const bottom = joinCurve(a, bowUp ? d : mul(d, -1), b, bowUp ? mul(d, -1) : d, 0.18).slice(1, -1)
    const path = closedPath([...shape, ...bottom])
    fills.push(t === 'on' ? `<path d="${path}" fill="${C.signal}"/>` : `<path d="${path}" fill="${C.cue}" fill-opacity="0.16"/>`)
  }
  if (!tuck) colourOn(th, 0.42, t1)
  for (const f of [2, 3, 4, 5]) colourOn(fr[f], T_FILL, tone(f))

  // --- the lines
  const weight = (light: number, heavy: number) => taper(light * W, heavy * W, 0.12, 0.12)

  for (const f of [2, 3, 4, 5]) {
    const t = tone(f), col = lineFor(t), F = fr[f]
    const tL = f === 2 ? 0.3 : T_WEB, tR = f === 5 ? 0.2 : T_WEB
    const out = fingerOutline(F, tL, tR)
    if (f !== 2) out.unshift(webs[f - 3])
    if (f !== 5) out.push(webs[f - 2])
    lines.push(`<path d="${brush(out, weight(2.2, 2.2), r, 1, -1)}" fill="${col}"/>`)
    if (cut && !o.small) marks.push(...carve(F, 0.33, 0.84, 1, markFor(t)))
    const mcol = markFor(t)
    // nail, folds over the middle and last joints
    const nl = nail(F, f === 5 ? 0.6 : 0.62)
    marks.push(`<path d="${brush(nl, taper(1.15 * W, 1.5 * W, 0.15, 0.15), r)}" fill="${mcol}"/>`)
    if (!o.small) {
      marks.push(`<path d="${brush(fold(F, 0.535, 0.46, 1.8, 0.05), taper(1.2, 1.4, 0.3, 0.3), r)}" fill="${mcol}"/>`)
      marks.push(`<path d="${brush(fold(F, 0.505, 0.36, 1.4, -0.08), taper(1.0, 1.2, 0.35, 0.35), r)}" fill="${mcol}"/>`)
      marks.push(`<path d="${brush(fold(F, 0.565, 0.24, 1.0, 0.18), taper(0.9, 1.0, 0.4, 0.4), r)}" fill="${mcol}"/>`)
      marks.push(`<path d="${brush(fold(F, 0.775, 0.34, 1.2, 0.04), taper(1.0, 1.2, 0.35, 0.35), r)}" fill="${mcol}"/>`)
    }
  }

  // the radial side: index base, the web, round the thumb, down to the wrist
  if (!tuck) {
    const col = lineFor(t1), mcol = markFor(t1)
    const webLine = [edge(fr[2], 0.3, -1), edge(fr[2], 0.2, -1), ...webThumb.slice(1)]
    lines.push(`<path d="${brush(webLine, taper(2.4 * W, 1.6 * W, 0.15, 0.2), r, 1, 1)}" fill="${lineCol}"/>`)
    // outer edge up from the wrist, round the tip, inner edge down into the web
    const thumbLine = fingerOutline(th, 0.0, 0.4)
    const cutAt = Math.round((22 * 0.42) / capT(th)) // the outer edge below the web belongs to the wrist
    lines.push(`<path d="${brush(thumbLine.slice(0, cutAt + 1), taper(2.2 * W, 2.2 * W, 0.04, 0.0), r, 1, -1)}" fill="${lineCol}"/>`)
    lines.push(`<path d="${brush(thumbLine.slice(cutAt), taper(2.2 * W, 2.2 * W, 0.0, 0.2), r, 1, -1)}" fill="${col}"/>`)
    marks.push(`<path d="${brush(nail(th, 0.5, -0.12), taper(1.15 * W, 1.5 * W, 0.15, 0.15), r)}" fill="${mcol}"/>`)
    if (!o.small) {
      marks.push(`<path d="${brush(fold(th, 0.72, 0.42, 1.6, -0.12), taper(1.2, 1.4, 0.3, 0.3), r)}" fill="${mcol}"/>`)
      marks.push(`<path d="${brush(fold(th, 0.69, 0.26, 1.0, 0.1), taper(0.9, 1.0, 0.4, 0.4), r)}" fill="${mcol}"/>`)
      if (cut) marks.push(...carve(th, 0.5, 0.86, -1, mcol))
    }
  } else {
    lines.push(`<path d="${brush(radial.slice(0, -2), taper(2.2 * W, 2.2 * W, 0.12, 0.25), r, 1, 1)}" fill="${lineCol}"/>`)
  }
  // the little finger's side down to the wrist
  lines.push(`<path d="${brush([edge(fr[5], 0.22, 1), ...ulnar.slice(0, -4)], taper(2.4 * W, 2.4 * W, 0.08, 0.4), r, 1, -1)}" fill="${lineCol}"/>`)
  if (cut && !o.small) {
    const side = spline([[211, 136], [210, 160], [205, 182], [199, 204]], 8)
    marks.push(`<path d="${brush(side.slice(0, 13), taper(1.5 * W, 1.5 * W, 0.3, 0.3), r, 0.6)}" fill="${cut}"/>`)
    marks.push(`<path d="${brush(side.slice(16), taper(1.5 * W, 1.5 * W, 0.3, 0.3), r, 0.6)}" fill="${cut}"/>`)
  }

  // knuckles and two tendons on the back of the hand
  if (!o.small) {
    for (const f of [2, 3, 4, 5]) {
      const F = fr[f]
      const k = fold(F, -0.015, f === 5 ? 0.34 : 0.44, 2.6, f === 2 ? -0.1 : 0.05)
      marks.push(`<path d="${brush(k, taper(1.0, 1.4, 0.4, 0.4), r)}" fill="${lineCol}"/>`)
    }
    for (const [f, end] of [[3, [128, 182]], [4, [150, 186]]] as const) {
      const a = fr[f].at(-0.12)
      const tendon = spline([a, lerpP(a, end as P, 0.5), end as P], 8)
      marks.push(`<path d="${brush(tendon, taper(0.9, 0.7, 0.4, 0.5), r)}" fill="${lineCol}" fill-opacity="0.55"/>`)
    }
  }

  // the tucked thumb, drawn as a dashed ghost over the palm
  if (tuck) {
    const ghost = fingerOutline(th, 0.42, 0.42)
    const col = t1 === 'rest' ? lineCol : t1 === 'on' ? C.signal : C.cue
    marks.push(`<path d="${openPath(ghost)}" fill="none" stroke="${col}" stroke-width="${f1(1.8 * W)}" stroke-dasharray="5 4" stroke-linecap="round" opacity="0.8"/>`)
  }

  // --- numbers, upright even on a left hand
  const numAt = (f: number): P => (f === 1 ? (tuck ? th.at(0.62) : thRest.at(0.52)) : fr[f].at(0.39))
  const mirror = (p: P): P => (right ? p : [240 - p[0], p[1]])
  for (const f of [1, 2, 3, 4, 5]) {
    const t = tone(f)
    const ghost = f === 1 && tuck
    const col = t === 'on' ? (ghost ? C.signal : C.ground) : t === 'cue' ? C.cue : ink ? C.muted : C.ground
    const size = o.small ? 25 : 15
    nums.push(digit(f, mirror(numAt(f)), size, col))
  }

  const body = [...fills, ...lines, ...marks].join('')
  const flip = right ? '' : ' transform="translate(240 0) scale(-1 1)"'
  const bg = o.background ? `<rect width="240" height="200" fill="${o.background}"/>` : ''
  const clip = `<clipPath id="hb${o.seed ?? 7}"><rect width="240" height="200"/></clipPath>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 200" width="240" height="200">${clip}${bg}<g clip-path="url(#hb${o.seed ?? 7})"><g${flip}>${body}</g>${nums.join('')}</g></svg>`
}
