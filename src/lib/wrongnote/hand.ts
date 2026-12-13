// A piano player's hand for Wrong Note: one smooth line, drawn to a real hand's proportions, nothing else.
// Bart, on the brush and woodcut hands: "they should be gracious piano fingers in simple smooth curves".
//
// Same contract as the app's HandView (apps/wrongnote/WrongNote/Lesson/Hands.swift): a right hand
// seen from above, fingers up, thumb on the left, in a 240 × 200 box. `down` (and `lit`) fills a
// finger brass, `next` outlines it blue, `tuck` folds the thumb in under the palm (drawn dashed),
// `right: false` mirrors it into a left hand with the numbers upright. Every curve goes through a
// few points per finger and is joined smoothly (Catmull-Rom turned into cubic Béziers).

export type HandPose = { down?: number | null; next?: number | null; lit?: number[]; tuck?: boolean; right?: boolean }
export type HandOptions = HandPose & {
  /** A heavier line for 64 to 120 px wide. */
  small?: boolean
  /** Draw on this colour (a rect behind the hand); none by default. */
  background?: string
  /** Makes the clip-path id unique when several hands share a page. */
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
const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1]]
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]]
const mul = (a: P, k: number): P => [a[0] * k, a[1] * k]
const norm = (a: P): P => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l] }
const f1 = (n: number) => (Math.round(n * 10) / 10).toString()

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

// Smooth curve through the points: centripetal Catmull-Rom (no loops or overshoot where the points
// are close together, as round a fingertip), written as cubic Béziers.
function curve(pts: P[], closed = false): string {
  const n = pts.length
  const at = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))])
  const dist = (a: P, b: P) => Math.max(1e-3, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])))
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`
  const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    let p0 = at(i - 1)
    const p1 = at(i), p2 = at(i + 1)
    let p3 = at(i + 2)
    if (!closed && i === 0) p0 = sub(mul(p1, 2), p2)
    if (!closed && i === last - 1) p3 = sub(mul(p2, 2), p1)
    const d1 = dist(p0, p1), d2 = dist(p1, p2), d3 = dist(p2, p3)
    const c1: P = [0, 1].map((k) => (d1 * d1 * p2[k] - d2 * d2 * p0[k] + (2 * d1 * d1 + 3 * d1 * d2 + d2 * d2) * p1[k]) / (3 * d1 * (d1 + d2))) as P
    const c2: P = [0, 1].map((k) => (d3 * d3 * p1[k] - d2 * d2 * p3[k] + (2 * d3 * d3 + 3 * d3 * d2 + d2 * d2) * p2[k]) / (3 * d3 * (d3 + d2))) as P
    d += `C${f1(c1[0])} ${f1(c1[1])} ${f1(c2[0])} ${f1(c2[1])} ${f1(p2[0])} ${f1(p2[1])}`
  }
  return d + (closed ? 'Z' : '')
}

// ---------- the drawing ----------

// A finger: where it leaves the hand (base), where its tip is, its half width at the base (w) and
// at the tip (t), and how it bows. Proportions from a real hand seen from above: the middle finger
// about as long as the palm, index and ring a little shorter, the little finger about two thirds,
// fingers close together at the base, the tips on a soft arc.
type Finger = { base: P; tip: P; w: number; t: number; bow: number }
const FINGERS: Record<number, Finger> = {
  2: { base: [108, 113], tip: [98, 33], w: 10.4, t: 7.6, bow: 1.6 },
  3: { base: [132, 107], tip: [133, 14], w: 10.8, t: 7.9, bow: 0.6 },
  4: { base: [156, 111], tip: [165, 27], w: 10.2, t: 7.5, bow: -1 },
  5: { base: [178, 121], tip: [195, 61], w: 8.6, t: 6.5, bow: -1.8 },
}
export const THUMB_REST = -31
export const THUMB_TUCK = 40
const THUMB_PIVOT: P = [97, 170]
const THUMB_LEN = 74
function thumb(angle: number): Finger {
  const a = (angle * Math.PI) / 180
  const dir: P = [Math.sin(a), -Math.cos(a)]
  return { base: THUMB_PIVOT, tip: add(THUMB_PIVOT, mul(dir, THUMB_LEN)), w: 13.5, t: 8.6, bow: angle < 0 ? -3 : 3 }
}

// The finger's outline from the hand, up its left side, round the tip, down its right side.
// `from` is how far up the finger the sides start (0 = at the base).
function fingerSides(f: Finger, from = 0): { left: P[]; tip: P[]; right: P[]; axis: (s: number) => P; n: P; d: P } {
  const d = norm(sub(f.tip, f.base))
  const n: P = [-d[1], d[0]] // to the right of the finger
  const L = Math.hypot(f.tip[0] - f.base[0], f.tip[1] - f.base[1])
  const axis = (s: number): P => add(add(f.base, mul(d, s * L)), mul(n, f.bow * Math.sin(Math.PI * s)))
  // Half width: tapers gently, with the faintest swell at the middle knuckle.
  const half = (s: number) => f.t + (f.w - f.t) * (1 - s) + 0.55 * Math.exp(-(((s - 0.5) / 0.12) ** 2))
  const sh = 1 - (f.t * 1.15) / L // where the round tip starts
  const ss = [from, from + (sh - from) * 0.25, from + (sh - from) * 0.5, from + (sh - from) * 0.78, sh]
  const left = ss.map((s) => sub(axis(s), mul(n, half(s))))
  const right = ss.map((s) => add(axis(s), mul(n, half(s)))).reverse()
  const r = half(sh)
  const c = axis(sh)
  const tip: P[] = [-60, -30, 0, 30, 60].map((deg) => {
    const a = (deg * Math.PI) / 180
    return add(c, add(mul(n, r * Math.sin(a)), mul(d, r * 1.15 * Math.cos(a))))
  })
  return { left, tip, right, axis, n, d }
}

// The whole outline, from the wrist on the thumb side round to the wrist on the little-finger side.
function handOutline(tucked: boolean): P[] {
  const pts: P[] = [[106, 212]]
  if (!tucked) {
    const t = fingerSides(thumb(THUMB_REST))
    // The thumb grows out of the fleshy base of the palm, low on the thumb side.
    pts.push([90, 192], ...t.left.slice(2), ...t.tip, ...t.right.slice(0, 3))
    pts.push([98, 136]) // the web between thumb and index
  } else {
    pts.push([96, 186], [94, 152])
  }
  const order = [2, 3, 4, 5]
  order.forEach((f, i) => {
    const s = fingerSides(FINGERS[f])
    pts.push(...s.left, ...s.tip, ...s.right)
    if (i < order.length - 1) {
      const a = s.right[s.right.length - 1]
      const b = fingerSides(FINGERS[order[i + 1]]).left[0]
      // the web between two fingers: a small round U
      const m: P = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + 3.5]
      pts.push([m[0] - 1.8, m[1] - 1.2], m, [m[0] + 1.8, m[1] - 1.2])
    }
  })
  pts.push([188, 146], [186, 178], [178, 212])
  return pts
}

// One finger as a closed shape, for its fill and its blue outline.
function fingerShape(f: Finger, from: number): P[] {
  const s = fingerSides(f, from)
  const a = s.left[0], b = s.right[s.right.length - 1]
  const mid = add(mul(add(a, b), 0.5), mul(s.d, -3)) // the base bows down a little
  return [...s.left, ...s.tip, ...s.right, mid]
}

export function handSvg(o: HandOptions = {}): string {
  const C = BACK_ROOM
  const right = o.right !== false
  const small = !!o.small
  const W = small ? 3.4 : 2
  const tucked = !!o.tuck
  const on = new Set<number>([...(o.lit ?? []), ...(o.down ? [o.down] : [])])
  const next = o.next ?? null
  const mir = (p: P): P => (right ? p : [240 - p[0], p[1]])
  const M = (ps: P[]) => ps.map(mir)
  const id = `hc${o.seed ?? 0}`
  const finger = (f: number) => (f === 1 ? thumb(tucked ? THUMB_TUCK : THUMB_REST) : FINGERS[f])
  const from = (f: number) => (f === 1 ? 0.4 : 0)

  const out: string[] = []
  if (o.background) out.push(`<rect width="240" height="200" fill="${o.background}"/>`)
  const outline = handOutline(tucked)
  const handD = `${curve(M(outline))}Z`
  out.push(`<path d="${handD}" fill="${C.ground}"/>`)

  // Fills under the line, kept inside the hand.
  const fills: string[] = []
  for (const f of [1, 2, 3, 4, 5]) {
    if (f === 1 && tucked) continue
    if (on.has(f)) fills.push(`<path d="${curve(M(fingerShape(finger(f), from(f))), true)}" fill="${C.signal}"/>`)
    else if (next === f) fills.push(`<path d="${curve(M(fingerShape(finger(f), from(f))), true)}" fill="${C.cue}" fill-opacity=".16"/>`)
  }
  if (fills.length) out.push(`<clipPath id="${id}h"><path d="${handD}"/></clipPath><g clip-path="url(#${id}h)">${fills.join('')}</g>`)

  out.push(`<path d="${curve(M(outline))}" fill="none" stroke="${C.text}" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round"/>`)

  // A blue line round the next finger, where it leaves the hand too.
  if (next && !(next === 1 && tucked)) {
    const sh = fingerShape(finger(next), next === 1 ? 0.4 : 0.06).slice(0, -1)
    out.push(`<path d="${curve(M(sh))}" fill="none" stroke="${C.cue}" stroke-width="${W * 1.15}" stroke-linecap="round" stroke-linejoin="round"/>`)
  }

  // The tucked thumb: dashed, under the palm.
  if (tucked) {
    const col = on.has(1) ? C.signal : next === 1 ? C.cue : C.muted
    const ghost = fingerShape(thumb(THUMB_TUCK), 0.3).slice(0, -1)
    out.push(`<path d="${curve(M(ghost))}" fill="none" stroke="${col}" stroke-width="${W * 0.9}" stroke-dasharray="${small ? '5 4' : '4 3.5'}" stroke-linecap="round"/>`)
  }

  // Numbers, upright, on each finger.
  const size = small ? 19 : 14
  for (const f of [1, 2, 3, 4, 5]) {
    const fr = fingerSides(finger(f))
    const at = mir(fr.axis(f === 1 ? (tucked ? 0.66 : 0.58) : 0.42))
    const col = on.has(f) ? (f === 1 && tucked ? C.signal : C.ground) : next === f ? C.cue : C.muted
    out.push(digit(f, at, size, col))
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 200" width="240" height="200"><defs><clipPath id="${id}"><rect width="240" height="200"/></clipPath></defs><g clip-path="url(#${id})">${out.join('')}</g></svg>`
}
