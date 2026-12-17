import SwiftUI

/// The hands over the keys, for any shape the lessons teach (Bart, 2026-12-13: "the hand with
/// animations panels + showing the finger positions above the 12 bars - much much better than
/// what we did before, so update the app throughout to reflect this"). One picture, two ways:
///
/// - **Find it** (a card with figure `find`, `waits`): the walk's first shape, and it waits. The
///   keys to press are lit; held right they turn green, a key outside the shape red. With the
///   whole shape down the square is ticked and the next shape's keys get a blue mark; when the
///   hands lift, they slide to the next. After the last one the part is done. Chords go bar by
///   bar through the form, single notes key by key.
/// - **Over the bars** (a play or ramp step with figure `hands`, a song's chord part): the hands
///   on the shape being played, the next bar's keys marked on its last beat.
///
/// The hand is `PianoHand`, posed by `HandPose`: each finger's tip leans onto its key, the hand
/// rises when the thumb or the pinky is on a black key, and slides between shapes.
struct HandsFigure: View {
    let walk: HandWalk
    let held: Set<Int>
    var compact = false
    /// Over the bars: where the music is, in beats from the walk's start. Nil: the picture waits.
    var now: Double? = nil
    /// The last shape played and let go (Find it).
    var done: () -> Void = {}
    @State private var index = 0
    @State private var hit = false
    @State private var finished = false

    private static let slide = Animation.timingCurve(0.3, 0.7, 0.2, 1, duration: 0.34)

    var body: some View {
        let layout = HandsLayout(walk)
        let stops = walk.stops
        let at = min(index, stops.count - 1)
        // Each hand's place: the stop it is on, and whether it has played there yet.
        let places: [Bool: (stop: Int, down: Bool)] = Dictionary(uniqueKeysWithValues: layout.hands.compactMap { right in
            let p = now.map { layout.place(right: right, at: $0) } ?? layout.place(right: right, stop: at)
            return p.map { (right, $0) }
        })
        let lit = Set(places.flatMap { right, p in stops[p.stop].keys.filter { $0.right == right }.map(\.note) })
        let classes = Set(lit.map { $0 % 12 })
        let soon: Set<Int> = {
            if let now {
                // On the bar's last beat, the next bar's keys.
                let bar = (now / 4).rounded(.down)
                guard now - bar * 4 >= 3 else { return [] }
                let t = bar * 4 + 4
                guard walk.loops || t < walk.length else { return [] }
                let next = layout.hands.compactMap { r in layout.place(right: r, at: t).map { (right: r, stop: $0.stop) } }
                return Set(next.flatMap { r, s in stops[s].keys.filter { $0.right == r }.map(\.note) }).subtracting(lit)
            }
            guard hit, at + 1 < stops.count else { return [] }
            return Set(stops[at + 1].keys.map(\.note)).subtracting(lit)
        }()
        return VStack(alignment: .leading, spacing: compact ? 4 : 8) {
            if now == nil { header(at: at) }
            GeometryReader { g in
                let s = g.size.width / layout.box.width
                ZStack(alignment: .topLeading) {
                    keyboard(layout, now: lit,
                             right: lit.filter { n in held.contains { $0 % 12 == n % 12 } },
                             wrong: held.filter { !classes.contains($0 % 12) },
                             soon: soon, scale: s)
                    ForEach(layout.hands, id: \.self) { right in
                        if let p = places[right], let pose = layout.poses[right]?[p.stop] {
                            PosedHand(pose: pose, right: right,
                                      down: p.down ? Set(stops[p.stop].keys.filter { $0.right == right }.map(\.finger)) : [],
                                      origin: layout.box.origin, scale: s)
                                .animation(Self.slide, value: p.stop)
                        }
                    }
                }
                .frame(width: g.size.width, height: g.size.height, alignment: .topLeading)
            }
            .aspectRatio(layout.box.width / layout.box.height, contentMode: .fit)
            .frame(maxWidth: compact ? .infinity : 720, maxHeight: now == nil ? (compact ? 260 : 400) : nil)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(now == nil ? "The hands over the keyboard, on \(stops[at].name)" : "The hands on the chord being played")
        }
        .onChange(of: held) { _, held in
            guard now == nil, !finished else { return }
            let ok = HandWalk.played(stops[at], held: held)
            // On: none of the shape's keys still down, or every key down is the next shape's
            // (played legato, or a chord that shares a note with the next). A wrong key pressed
            // beside a held shape is neither (it moved the walk on, and on the last shape ended
            // the part: Bart, 2026-12-16).
            let shape = Set(stops[at].keys.map { $0.note % 12 })
            let next = at + 1 < stops.count ? Set(stops[at + 1].keys.map { $0.note % 12 }) : []
            let lifted = !held.contains { shape.contains($0 % 12) } || (!next.isEmpty && held.allSatisfy { next.contains($0 % 12) })
            if ok, !hit {
                hit = true
            } else if hit, lifted {
                // The hands lifted: on to the next shape, or past the last one, which ends the part.
                hit = false
                if at + 1 < stops.count {
                    index = at + 1
                    // Already down on it (legato): it counts.
                    if HandWalk.played(stops[at + 1], held: held) { hit = true }
                } else {
                    finished = true
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { done() }
                }
            }
        }
    }

    /// The shape's name large, the next one beside it, and a square a shape, four bars to a group.
    private func header(at: Int) -> some View {
        let stops = walk.stops
        let next = at + 1 < stops.count ? stops[at + 1] : nil
        let groups = Dictionary(grouping: stops.indices, by: { stops[$0].bar / 4 }).sorted { $0.key < $1.key }.map(\.value)
        return HStack(alignment: .firstTextBaseline, spacing: compact ? 10 : 14) {
            Text(stops[at].name)
                .font(.custom("IM_FELL_English_Italic", fixedSize: compact ? 36 : 52))
                .foregroundStyle(Palette.text)
            if let next {
                Text("then \(next.name)")
                    .font(.chordName(compact ? 15 : 18))
                    .foregroundStyle(hit ? Palette.cue : Palette.muted)
            }
            Spacer(minLength: 8)
            HStack(spacing: compact ? 6 : 10) {
                ForEach(groups, id: \.self) { group in
                    HStack(spacing: 4) {
                        ForEach(group, id: \.self) { i in
                            Rectangle()
                                .fill(i < at || (i == at && hit) ? Palette.signal : i == at ? Palette.cue : Palette.line)
                                .frame(width: 10, height: 10)
                        }
                    }
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(at + 1) of \(stops.count)")
        }
    }

    /// The keys under a brass rail: the shape's keys lit (green once held), a held key outside it
    /// red, the next shape's keys marked.
    private func keyboard(_ layout: HandsLayout, now: Set<Int>, right: Set<Int>, wrong: Set<Int>, soon: Set<Int>, scale s: CGFloat) -> some View {
        Canvas { ctx, _ in
            ctx.scaleBy(x: s, y: s)
            ctx.translateBy(x: -layout.box.minX, y: -layout.box.minY)
            let W = HandPose.whiteW
            let whites = (layout.low...layout.high).filter { !HandPose.isBlack($0) }
            let tint: (Int) -> Color? = { wrong.contains($0) ? Palette.bad : right.contains($0) ? Palette.good : now.contains($0) ? Palette.signal : nil }
            let top: CGFloat = -60
            let left = CGFloat(HandPose.whiteIndex(layout.low)) * W
            ctx.fill(Path(CGRect(x: left, y: top - 6, width: CGFloat(whites.count) * W, height: 4)), with: .color(Palette.rail))
            for note in whites {
                let key = CGRect(x: CGFloat(HandPose.whiteIndex(note)) * W, y: top, width: W, height: 190)
                ctx.fill(Path(key), with: .color(tint(note) ?? Palette.whiteKey))
                ctx.stroke(Path(key), with: .color(Palette.keyEdge), lineWidth: 1.4)
                if soon.contains(note) {
                    ctx.fill(Path(CGRect(x: key.minX + 5, y: 114, width: W - 10, height: 9)), with: .color(Palette.cue))
                }
            }
            for note in layout.low...layout.high where HandPose.isBlack(note) {
                // A black key sits over the line between the white keys either side of it.
                let key = CGRect(x: HandPose.center(note) - 8.85, y: top, width: 17.7, height: 130)
                ctx.fill(Path(key), with: .color(Palette.ebony))
                if let t = tint(note) {
                    // A lit black key stays a black key (Bart, 2026-12-14: the same green as a
                    // white key made it "hard to tell what key to press"): the color sits on the
                    // ebony as a light would, darker and greyer, inside the key's own edge.
                    ctx.fill(Path(CGRect(x: key.minX + 1.6, y: key.minY, width: key.width - 3.2, height: key.height - 1.6)),
                             with: .color(t.opacity(Palette.onEbony)))
                }
                if soon.contains(note) {
                    ctx.fill(Path(CGRect(x: key.minX + 3, y: 56, width: 11.7, height: 8)), with: .color(Palette.cue))
                }
            }
        }
    }
}

/// What the hands play, in order: the shapes of a step's pattern (or a song's chord part), a
/// stop each, with the fingers and the hand of every key.
struct HandWalk: Equatable {
    struct Key: Hashable {
        let note: Int
        let finger: Int
        let right: Bool
    }

    struct Stop: Equatable {
        /// The bar's chord ("C7"), or the key's name for a single note ("E♭").
        let name: String
        /// The bar of the form, and where it is played, in beats from the walk's start.
        let bar: Int
        let at: Double
        let keys: [Key]
    }

    /// One note of the pattern or the part, for `init`.
    struct Note {
        let tick: Int
        let bar: Int
        let key: Int
        let finger: Int?
        let right: Bool
    }

    let id: String
    let stops: [Stop]
    /// Beats in one pass; `loops`: the stops come round again after it (a lesson's chorus).
    let length: Double
    let loops: Bool

    /// Notes played together are one stop. `merge`: a stop the same as the one before is dropped
    /// (the hands stay where they are). Nil when a key has no finger, or a hand's keys in a stop do
    /// not fit one hand (an octave at most, the fingers in order: the right hand's thumb lowest,
    /// the left hand's pinky).
    init?(id: String, notes: [Note], ticksPerBeat: Int, length: Double, loops: Bool, merge: Bool, name: (Int) -> String) {
        var stops: [Stop] = []
        let groups = Dictionary(grouping: notes, by: \.tick)
        for tick in groups.keys.sorted() {
            let group = groups[tick]!
            var keys: [Key] = []
            for n in group {
                guard let f = n.finger, (1...5).contains(f) else { return nil }
                keys.append(Key(note: n.key, finger: f, right: n.right))
            }
            keys = Array(Set(keys)).sorted { $0.note < $1.note }
            guard Self.fits(keys) else { return nil }
            if merge, let last = stops.last, Set(last.keys) == Set(keys) { continue }
            let bar = group[0].bar
            stops.append(Stop(name: keys.count == 1 ? PlayChart.name(keys[0].note) : name(bar), bar: bar,
                              at: Double(tick) / Double(ticksPerBeat), keys: keys))
        }
        guard !stops.isEmpty else { return nil }
        self.id = id
        self.stops = stops
        self.length = length
        self.loops = loops
    }

    static func fits(_ keys: [Key]) -> Bool {
        for right in [false, true] {
            let mine = keys.filter { $0.right == right }.sorted { $0.note < $1.note }
            guard let lo = mine.first, let hi = mine.last else { continue }
            if hi.note - lo.note > 12 || Set(mine.map(\.finger)).count != mine.count { return false }
            for (a, b) in zip(mine, mine.dropFirst()) where right ? b.finger < a.finger : b.finger > a.finger { return false }
        }
        return true
    }

    /// Played right: every key of the shape held, in any octave, no key outside it, and the
    /// shape's lowest key the lowest held (the root under a chord).
    static func played(_ stop: Stop, held: Set<Int>) -> Bool {
        guard let lowest = held.min(), let root = stop.keys.map(\.note).min() else { return false }
        return Set(held.map { $0 % 12 }) == Set(stop.keys.map { $0.note % 12 }) && lowest % 12 == root % 12
    }

    /// The walks built so far, by id: a lesson's chart asks for one every frame.
    static var built: [String: HandWalk?] = [:]
}

/// Where everything sits in the picture: the keyboard's ends, the picture's box (in the units of
/// `HandPose`: a white key 29.5 wide, counted from MIDI 0), and each hand's pose on each stop.
struct HandsLayout {
    let hands: [Bool]
    let poses: [Bool: [Int: HandPose]]
    let low: Int
    let high: Int
    let box: CGRect
    private let stops: [HandWalk.Stop]
    private let length: Double
    private let loops: Bool

    init(_ walk: HandWalk) {
        stops = walk.stops
        length = walk.length
        loops = walk.loops
        hands = [false, true].filter { r in walk.stops.contains { $0.keys.contains { $0.right == r } } }
        var poses: [Bool: [Int: HandPose]] = [:]
        var minX = CGFloat.infinity, maxX = -CGFloat.infinity
        for right in hands {
            var mine: [Int: HandPose] = [:]
            for (i, stop) in walk.stops.enumerated() {
                guard stop.keys.contains(where: { $0.right == right }) else { continue }
                let p = HandPose(Self.position(walk.stops, at: i, right: right), right: right)
                mine[i] = p
                minX = min(minX, p.x)
                maxX = max(maxX, p.x + 240)
            }
            poses[right] = mine
        }
        self.poses = poses
        // The keyboard under every hand's box, fifteen white keys at least.
        let W = HandPose.whiteW
        var a = Int(((minX + 14) / W).rounded(.down)), b = Int(((maxX - 14) / W).rounded(.up)) - 1
        while b - a + 1 < 15 { if (b - a) % 2 == 0 { b += 1 } else { a -= 1 } }
        low = HandPose.white(a)
        high = HandPose.white(b)
        box = CGRect(x: CGFloat(a) * W - 12, y: -76, width: CGFloat(b - a + 1) * W + 24, height: 296)
    }

    /// The keys a hand is over at a stop: its own, and those of the stops either side for as long
    /// as no finger has to change key, so a run of single notes under one hand position keeps the
    /// hand still and only the fingers go down.
    static func position(_ stops: [HandWalk.Stop], at i: Int, right: Bool) -> [HandWalk.Key] {
        var keys = stops[i].keys.filter { $0.right == right }
        var finger = Dictionary(keys.map { ($0.finger, $0.note) }, uniquingKeysWith: { a, _ in a })
        for direction in [-1, 1] {
            var j = i + direction
            walk: while stops.indices.contains(j) {
                let mine = stops[j].keys.filter { $0.right == right }
                for k in mine where finger[k.finger].map({ $0 != k.note }) ?? false { break walk }
                for k in mine where finger[k.finger] == nil {
                    finger[k.finger] = k.note
                    keys.append(k)
                }
                j += direction
            }
        }
        return keys
    }

    /// A hand's place on a stop of the walk: its own keys there, or else the next stop that has
    /// that hand (it waits over them), or the one before.
    func place(right: Bool, stop i: Int) -> (stop: Int, down: Bool)? {
        guard let mine = poses[right], !mine.isEmpty else { return nil }
        if mine[i] != nil { return (i, true) }
        if let n = mine.keys.filter({ $0 > i }).min() { return (n, false) }
        return mine.keys.filter { $0 < i }.max().map { ($0, true) }
    }

    /// A hand's place at a moment (beats from the walk's start): the last stop it played in this
    /// bar, or the next one coming in this bar, or the last one it played before.
    func place(right: Bool, at time: Double) -> (stop: Int, down: Bool)? {
        guard let mine = poses[right]?.keys.sorted(), !mine.isEmpty else { return nil }
        let t = loops && length > 0 ? time.truncatingRemainder(dividingBy: length) : time
        let bar = (t / 4).rounded(.down) * 4
        if let i = mine.last(where: { stops[$0].at <= t + 0.01 && stops[$0].at >= bar }) { return (i, true) }
        if let i = mine.first(where: { stops[$0].at > t && stops[$0].at < bar + 4 }) { return (i, false) }
        if let i = mine.last(where: { stops[$0].at <= t }) { return (i, true) }
        return loops ? (mine.last!, true) : (mine.first!, false)
    }
}

/// A hand placed and posed on its keys: where its 240 × 200 box sits, the thumb's angle and
/// length, and how far each finger's tip leans sideways onto its key. A vector, so a change of
/// shape slides and the fingers lean on the way.
struct HandPose: VectorArithmetic {
    var v: SIMD8<Double>

    var x: CGFloat { CGFloat(v[0]) }
    var y: CGFloat { CGFloat(v[1]) }

    static let whiteW: CGFloat = 29.5
    /// The fingertips at rest, in the right hand's box (`PianoHand`): the thumb at its rest angle.
    static let tips: [Int: CGPoint] = {
        var t = [Int: CGPoint]()
        t[1] = PianoHand.thumb(PianoHand.thumbRest).tip
        for f in 2...5 { t[f] = PianoHand.fingers[f]!.tip }
        return t
    }()

    static func isBlack(_ n: Int) -> Bool { [1, 3, 6, 8, 10].contains(((n % 12) + 12) % 12) }
    /// White keys below this key, counted from MIDI 0.
    static func whiteIndex(_ n: Int) -> Int {
        let o = n >= 0 ? n / 12 : (n - 11) / 12
        return o * 7 + [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6][((n % 12) + 12) % 12]
    }
    /// The white key with this index.
    static func white(_ i: Int) -> Int {
        let o = i >= 0 ? i / 7 : (i - 6) / 7
        return o * 12 + [0, 2, 4, 5, 7, 9, 11][((i % 7) + 7) % 7]
    }
    /// Where a fingertip goes on a key: a black key's middle; a white key's middle, or, up among
    /// the black keys, the middle of the white between them.
    static func center(_ n: Int, upper: Bool = false) -> CGFloat {
        if isBlack(n) { return CGFloat(whiteIndex(n + 1)) * whiteW }
        let left = CGFloat(whiteIndex(n)) * whiteW
        guard upper else { return left + whiteW / 2 }
        let pc = ((n % 12) + 12) % 12
        let a = left + ([2, 4, 7, 9, 11].contains(pc) ? 8.85 : 0)
        let b = left + whiteW - ([0, 2, 5, 7, 9].contains(pc) ? 8.85 : 0)
        return (a + b) / 2
    }

    init(_ v: SIMD8<Double>) { self.v = v }

    /// The pose that puts each finger's tip on its key. The hand rises until every tip is on its
    /// key (a black key ends at 70, a white one at 130); it sits where the tips are closest to
    /// their keys on the whole, and each used finger leans the rest of the way; the fingers in
    /// between lean as much as their neighbours.
    init(_ keys: [HandWalk.Key], right: Bool) {
        let tips = Self.tips
        var y: CGFloat = 0
        for k in keys { y = min(y, (Self.isBlack(k.note) ? 60 : 122) - tips[k.finger]!.y) }
        let nx: (Int) -> CGFloat = { f in right ? tips[f]!.x : 240 - tips[f]!.x }
        let targets = keys.map { k in (f: k.finger, x: Self.center(k.note, upper: y + tips[k.finger]!.y < 74)) }
        let x = targets.map { $0.x - nx($0.f) }.reduce(0, +) / CGFloat(max(1, targets.count))
        var lean: [Int: CGFloat] = [:]
        for t in targets {
            let r = t.x - (x + nx(t.f))
            lean[t.f] = right ? r : -r
        }
        let used = lean.keys.sorted()
        for f in 1...5 where lean[f] == nil {
            switch (used.last { $0 < f }, used.first { $0 > f }) {
            case let (b?, a?): lean[f] = lean[b]! + (lean[a]! - lean[b]!) * CGFloat(f - b) / CGFloat(a - b)
            case let (b?, nil): lean[f] = lean[b]!
            case let (nil, a?): lean[f] = lean[a]!
            default: lean[f] = 0
            }
        }
        let thumb = CGPoint(x: tips[1]!.x + lean[1]!, y: tips[1]!.y)
        let d = CGPoint(x: thumb.x - PianoHand.thumbPivot.x, y: PianoHand.thumbPivot.y - thumb.y)
        let angle = max(-62, min(4, atan2(d.x, d.y) * 180 / .pi))
        v = SIMD8(Double(x), Double(y), Double(angle), Double(hypot(d.x, d.y)),
                  Double(lean[2]!), Double(lean[3]!), Double(lean[4]!), Double(lean[5]!))
    }

    /// The finger as drawn in this pose (the right hand's box; `PianoHand` mirrors the left).
    func finger(_ f: Int) -> PianoHand.Finger {
        if f == 1 { return PianoHand.thumb(CGFloat(v[2]), length: CGFloat(v[3])) }
        let rest = PianoHand.fingers[f]!
        return PianoHand.Finger(base: rest.base, tip: CGPoint(x: rest.tip.x + CGFloat(v[2 + f]), y: rest.tip.y),
                                w: rest.w, t: rest.t, bow: rest.bow)
    }

    static var zero: HandPose { HandPose(.zero) }
    static func + (a: HandPose, b: HandPose) -> HandPose { HandPose(a.v + b.v) }
    static func - (a: HandPose, b: HandPose) -> HandPose { HandPose(a.v - b.v) }
    mutating func scale(by rhs: Double) { v *= rhs }
    var magnitudeSquared: Double { (v * v).sum() }
}

/// One hand of the picture, drawn over the whole picture at its pose; the pose animates.
private struct PosedHand: View, Animatable {
    var pose: HandPose
    let right: Bool
    let down: Set<Int>
    let origin: CGPoint
    let scale: CGFloat

    var animatableData: HandPose {
        get { pose }
        set { pose = newValue }
    }

    var body: some View {
        Canvas { ctx, _ in
            var c = ctx
            c.scaleBy(x: scale, y: scale)
            c.translateBy(x: pose.x - origin.x, y: pose.y - origin.y)
            // The box, cut at the wrist as the drawing is.
            c.clip(to: Path(CGRect(x: -30, y: -10, width: 300, height: 210)))
            let pose = pose
            PianoHand.draw(c, tone: { down.contains($0) ? .on : .rest }, tuck: false, right: right, heavy: false) { pose.finger($0) }
        }
        .allowsHitTesting(false)
    }
}
