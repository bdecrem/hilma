import SwiftUI

/// The Wrong Note hand (2026-12-13): one smooth cream line drawn to a real hand's proportions,
/// "gracious piano fingers in simple smooth curves" (Bart). A port of `handSvg` in
/// `src/lib/wrongnote/hand.ts`, the source of the SVGs in `branding/hand/`: the same points, the
/// same curve, the same 240 × 200 box. The colours are the skin's, so it sits in every room.
struct PianoHand: View {
    let tone: (Int) -> HandTone
    let tuck: Bool
    let right: Bool
    /// The heavier line of the small files, for a hand drawn 64 to 130 pt wide.
    var heavy = false

    var body: some View {
        Canvas { ctx, _ in
            Self.draw(ctx, tone: tone, tuck: tuck, right: right, heavy: heavy) { f in
                f == 1 ? Self.thumb(tuck ? Self.thumbTuck : Self.thumbRest) : Self.fingers[f]!
            }
        }
        .frame(width: 240, height: 200)
        .clipped()
    }

    /// The hand in its 240 × 200 box, into a context already moved and scaled to it. `finger`
    /// gives each finger as drawn: the rest pose, or one leaning to its keys (`HandPose`).
    static func draw(_ ctx: GraphicsContext, tone: (Int) -> HandTone, tuck: Bool, right: Bool, heavy: Bool,
                     numbers: CGFloat? = nil, finger: (Int) -> Finger) {
        let w: CGFloat = heavy ? 3.4 : 2
        let mir: (CGPoint) -> CGPoint = { right ? $0 : CGPoint(x: 240 - $0.x, y: $0.y) }
        let M: ([CGPoint]) -> [CGPoint] = { $0.map(mir) }
        let on = Set((1...5).filter { tone($0) == .on })
        let next = (1...5).first { tone($0) == .cue }

        let outline = M(Self.outline(tucked: tuck, finger: finger))
        var hand = Self.curve(outline)
        hand.closeSubpath()
        ctx.fill(hand, with: .color(Palette.ground))

        // Fills under the line, kept inside the hand.
        ctx.drawLayer { layer in
            layer.clip(to: hand)
            for f in 1...5 where !(f == 1 && tuck) {
                let shape = Self.curve(M(Self.fingerShape(finger(f), from: f == 1 ? 0.4 : 0)), closed: true)
                if on.contains(f) {
                    layer.fill(shape, with: .color(Palette.signal))
                } else if next == f {
                    layer.fill(shape, with: .color(Palette.cue.opacity(0.16)))
                }
            }
        }

        ctx.stroke(Self.curve(outline), with: .color(Palette.text),
                   style: StrokeStyle(lineWidth: w, lineCap: .round, lineJoin: .round))

        // A blue line round the next finger, where it leaves the hand too.
        if let next, !(next == 1 && tuck) {
            let shape = Self.fingerShape(finger(next), from: next == 1 ? 0.4 : 0.06).dropLast()
            ctx.stroke(Self.curve(M(Array(shape))), with: .color(Palette.cue),
                       style: StrokeStyle(lineWidth: w * 1.15, lineCap: .round, lineJoin: .round))
        }

        // The tucked thumb: dashed, under the palm.
        if tuck {
            let color = on.contains(1) ? Palette.signal : next == 1 ? Palette.cue : Palette.muted
            let ghost = Self.fingerShape(Self.thumb(Self.thumbTuck), from: 0.3).dropLast()
            ctx.stroke(Self.curve(M(Array(ghost))), with: .color(color),
                       style: StrokeStyle(lineWidth: w * 0.9, lineCap: .round, dash: heavy ? [5, 4] : [4, 3.5]))
        }

        // Numbers, upright, on each finger.
        for f in 1...5 {
            let at = mir(Self.sides(finger(f)).axis(f == 1 ? (tuck ? 0.66 : 0.58) : 0.42))
            let color = on.contains(f) ? (f == 1 && tuck ? Palette.signal : Palette.ground) : next == f ? Palette.cue : Palette.muted
            ctx.draw(Text("\(f)").font(.custom("BarlowCondensed-Bold", fixedSize: numbers ?? (heavy ? 21 : 16))).foregroundColor(color),
                     at: at, anchor: .center)
        }
    }

    // MARK: - The drawing (hand.ts, point for point)

    /// Where a finger leaves the hand, where its tip is, its half width at the base and at the
    /// tip, and how it bows.
    struct Finger {
        let base: CGPoint
        let tip: CGPoint
        let w: CGFloat
        let t: CGFloat
        let bow: CGFloat
    }

    static let fingers: [Int: Finger] = [
        2: Finger(base: CGPoint(x: 108, y: 113), tip: CGPoint(x: 98, y: 33), w: 10.4, t: 7.6, bow: 1.6),
        3: Finger(base: CGPoint(x: 132, y: 107), tip: CGPoint(x: 133, y: 14), w: 10.8, t: 7.9, bow: 0.6),
        4: Finger(base: CGPoint(x: 156, y: 111), tip: CGPoint(x: 165, y: 27), w: 10.2, t: 7.5, bow: -1),
        5: Finger(base: CGPoint(x: 178, y: 121), tip: CGPoint(x: 195, y: 61), w: 8.6, t: 6.5, bow: -1.8),
    ]
    static let thumbRest: CGFloat = -31
    static let thumbTuck: CGFloat = 40
    static let thumbPivot = CGPoint(x: 97, y: 170)
    static let thumbLength: CGFloat = 74

    /// A finger at rest, the thumb out.
    static func restFinger(_ f: Int) -> Finger { f == 1 ? thumb(thumbRest) : fingers[f]! }

    static func thumb(_ angle: CGFloat, length: CGFloat = thumbLength) -> Finger {
        let a = angle * .pi / 180
        let tip = thumbPivot + CGPoint(x: sin(a), y: -cos(a)) * length
        return Finger(base: thumbPivot, tip: tip, w: 13.5, t: 8.6, bow: angle < 0 ? -3 : 3)
    }

    struct Sides {
        let left: [CGPoint]
        let tip: [CGPoint]
        let right: [CGPoint]
        let axis: (CGFloat) -> CGPoint
        let d: CGPoint
    }

    /// A finger's outline from the hand, up its left side, round the tip, down its right side.
    /// `from` is how far up the finger the sides start.
    static func sides(_ f: Finger, from: CGFloat = 0) -> Sides {
        let d = (f.tip - f.base).normalized
        let n = CGPoint(x: -d.y, y: d.x)
        let len = hypot(f.tip.x - f.base.x, f.tip.y - f.base.y)
        let axis: (CGFloat) -> CGPoint = { s in f.base + d * (s * len) + n * (f.bow * sin(.pi * s)) }
        // Tapers gently, with the faintest swell at the middle knuckle.
        let half: (CGFloat) -> CGFloat = { s in f.t + (f.w - f.t) * (1 - s) + 0.55 * exp(-pow((s - 0.5) / 0.12, 2)) }
        let sh = 1 - (f.t * 1.15) / len
        let ss = [from, from + (sh - from) * 0.25, from + (sh - from) * 0.5, from + (sh - from) * 0.78, sh]
        let left = ss.map { axis($0) - n * half($0) }
        let right = Array(ss.map { axis($0) + n * half($0) }.reversed())
        let r = half(sh), c = axis(sh)
        let tip = [-60.0, -30, 0, 30, 60].map { deg -> CGPoint in
            let a = CGFloat(deg) * .pi / 180
            return c + n * (r * sin(a)) + d * (r * 1.15 * cos(a))
        }
        return Sides(left: left, tip: tip, right: right, axis: axis, d: d)
    }

    /// The whole outline, from the wrist on the thumb side round to the wrist on the other.
    static func outline(tucked: Bool, finger: (Int) -> Finger = restFinger) -> [CGPoint] {
        var pts = [CGPoint(x: 106, y: 212)]
        if !tucked {
            let t = sides(finger(1))
            // The thumb grows out of the fleshy base of the palm, low on the thumb side.
            pts.append(CGPoint(x: 90, y: 192))
            pts += t.left.dropFirst(2) + t.tip + t.right.prefix(3)
            pts.append(CGPoint(x: 98, y: 136)) // the web between thumb and index
        } else {
            pts += [CGPoint(x: 96, y: 186), CGPoint(x: 94, y: 152)]
        }
        let order = [2, 3, 4, 5]
        for (i, f) in order.enumerated() {
            let s = sides(finger(f))
            pts += s.left + s.tip + s.right
            if i < order.count - 1 {
                let a = s.right.last!, b = sides(finger(order[i + 1])).left[0]
                // The web between two fingers: a small round U.
                let m = CGPoint(x: (a.x + b.x) / 2, y: max(a.y, b.y) + 3.5)
                pts += [CGPoint(x: m.x - 1.8, y: m.y - 1.2), m, CGPoint(x: m.x + 1.8, y: m.y - 1.2)]
            }
        }
        pts += [CGPoint(x: 188, y: 146), CGPoint(x: 186, y: 178), CGPoint(x: 178, y: 212)]
        return pts
    }

    /// One finger as a closed shape, for its fill and its blue outline.
    static func fingerShape(_ f: Finger, from: CGFloat) -> [CGPoint] {
        let s = sides(f, from: from)
        let a = s.left[0], b = s.right.last!
        let mid = (a + b) * 0.5 + s.d * -3 // the base bows down a little
        return s.left + s.tip + s.right + [mid]
    }

    /// A smooth curve through the points: centripetal Catmull-Rom, as cubic Béziers.
    static func curve(_ pts: [CGPoint], closed: Bool = false) -> Path {
        let n = pts.count
        let at: (Int) -> CGPoint = { i in closed ? pts[((i % n) + n) % n] : pts[max(0, min(n - 1, i))] }
        let dist: (CGPoint, CGPoint) -> CGFloat = { a, b in max(1e-3, sqrt(hypot(a.x - b.x, a.y - b.y))) }
        var path = Path()
        path.move(to: pts[0])
        let last = closed ? n : n - 1
        for i in 0..<last {
            var p0 = at(i - 1)
            let p1 = at(i), p2 = at(i + 1)
            var p3 = at(i + 2)
            if !closed && i == 0 { p0 = p1 * 2 - p2 }
            if !closed && i == last - 1 { p3 = p2 * 2 - p1 }
            let d1 = dist(p0, p1), d2 = dist(p1, p2), d3 = dist(p2, p3)
            let c1 = (p2 * (d1 * d1) - p0 * (d2 * d2) + p1 * (2 * d1 * d1 + 3 * d1 * d2 + d2 * d2)) * (1 / (3 * d1 * (d1 + d2)))
            let c2 = (p1 * (d3 * d3) - p3 * (d2 * d2) + p2 * (2 * d3 * d3 + 3 * d3 * d2 + d2 * d2)) * (1 / (3 * d3 * (d3 + d2)))
            path.addCurve(to: p2, control1: c1, control2: c2)
        }
        if closed { path.closeSubpath() }
        return path
    }
}

private extension CGPoint {
    static func + (a: CGPoint, b: CGPoint) -> CGPoint { CGPoint(x: a.x + b.x, y: a.y + b.y) }
    static func - (a: CGPoint, b: CGPoint) -> CGPoint { CGPoint(x: a.x - b.x, y: a.y - b.y) }
    static func * (a: CGPoint, k: CGFloat) -> CGPoint { CGPoint(x: a.x * k, y: a.y * k) }
    var normalized: CGPoint {
        let l = hypot(x, y)
        return l == 0 ? self : CGPoint(x: x / l, y: y / l)
    }
}
