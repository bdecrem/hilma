import SwiftUI

/// The on-screen keyboard, `low`...`high` as MIDI notes (C4 = 60). Both ends must be white keys.
/// A piano's keys under the brass rail: old ivory and black.
///
/// **Ghost keys** (the play screen's training wheels): the keys that come next glow faintly in
/// blue light before they are due, and stronger when they are. Settings has the three ways:
/// always, only when you hesitate (nothing shows until the keys due have waited most of a
/// second unplayed), or off for songs you know.
/// **What you played:** a right key goes green, a wrong one red (`wrong`), with its name on it,
/// so the two read without colour. Where nothing is judged (`judged` false: an improv) a held
/// key is brass.
/// Playable by touch or click, a finger per key (slide to glide across keys). In tap mode
/// (Settings, on by default on the iPhone) a finger anywhere on it plays the notes due instead.
struct KeyboardStrip: View {
    let low: Int
    let high: Int
    var now: Set<Int> = []
    var next: Set<Int> = []
    var pressed: Set<Int> = []
    /// Keys just played wrong: red, over everything else.
    var wrong: Set<Int> = []
    /// Keys → the finger that plays them, drawn as a numbered badge.
    var fingers: [Int: Int] = [:]
    /// Keys half lit, 0...1: the key a Reading lesson's note wanted, just after it was missed
    /// (`Player.readingHint`), fading out on the beat after.
    var soft: [Int: Double] = [:]
    /// The computer keycaps, when Settings shows them; off on the Show me stage.
    var keyCaps = true
    /// The keys held are being judged (a lesson's step, a song); false for an improv or a jam.
    var judged = true
    @AppStorage(GhostKeys.key) private var ghostMode = GhostKeys.always.rawValue
    @State private var ghost = GhostClock()
    @Environment(\.lessonControls) private var controls
    @AppStorage("tapMode") private var tapMode = KeyboardStrip.tapModeDefault
    /// Settings → Input on the Mac: each key carries the computer key that plays it.
    @AppStorage("showComputerKeys") private var showComputerKeys = false
    /// Each finger's key, while it is down.
    @State private var touched = Touched()
    @Environment(\.offscreen) private var offscreen

    /// A phone has no keyboard; an iPad or a Mac usually sits by one.
    static var tapModeDefault: Bool { UIDevice.current.userInterfaceIdiom == .phone }

    final class Touched {
        var keys: [Int: Int] = [:]
    }

    var body: some View {
        GeometryReader { geo in
            let layout = Layout(low: low, high: high, size: geo.size)
            let ghosts = ghostsShown

            ZStack(alignment: .topLeading) {
                ForEach(Array(layout.whites.enumerated()), id: \.element) { i, note in
                    Key(note: note, black: false, role: role(note, ghosts: ghosts), finger: ghosts ? fingers[note] : nil, keyCap: keyCap(note), soft: soft[note] ?? 0)
                        .frame(width: layout.white, height: layout.height)
                        .offset(x: CGFloat(i) * layout.white)
                }
                ForEach(layout.blacks, id: \.self) { note in
                    Key(note: note, black: true, role: role(note, ghosts: ghosts), finger: ghosts ? fingers[note] : nil, keyCap: keyCap(note), soft: soft[note] ?? 0)
                        .frame(width: layout.blackWidth, height: layout.blackHeight)
                        .offset(x: layout.blackX(note))
                }
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
            // The rail over the keys: the landing page's brass line, unpolished.
            .overlay(alignment: .top) {
                Rectangle().fill(Palette.rail).overlay(Tarnish()).frame(height: 4).offset(y: -5).allowsHitTesting(false)
            }
            .overlay {
                if !offscreen { TouchSurface { phase, id, point in touch(phase, id, layout.note(at: point)) } }
            }
        }
    }

    private func touch(_ phase: TouchSurface.Phase, _ id: Int, _ note: Int?) {
        if tapMode {
            if phase == .down { controls.tapDown(id) }
            if phase == .up { controls.tapUp(id) }
            return
        }
        let old = touched.keys[id]
        let new = phase == .up ? nil : note
        guard new != old else { return }
        touched.keys[id] = new
        // A key two fingers hold sounds until the last one leaves it.
        if let old, !touched.keys.values.contains(old) { controls.release(old) }
        if let new, touched.keys.values.filter({ $0 == new }).count == 1 { controls.press(new) }
    }

    /// The computer key for a note's name (`KeyCatcher`'s A–J row and W E T Y U); the octave
    /// follows the song, so every octave shows the same letter.
    private func keyCap(_ note: Int) -> String? {
        guard showComputerKeys, keyCaps else { return nil }
        return ["A", "W", "S", "E", "D", "F", "T", "G", "Y", "H", "U", "J"][((note % 12) + 12) % 12]
    }

    private func role(_ note: Int, ghosts: Bool) -> Key.Role {
        if wrong.contains(note) { return .wrong }
        if pressed.contains(note) { return judged ? .pressed : .held }
        guard ghosts else { return .rest }
        return now.contains(note) ? .now : next.contains(note) ? .next : .rest
    }

    /// Whether the ghosts show this frame.
    private var ghostsShown: Bool {
        switch GhostKeys(rawValue: ghostMode) ?? .always {
        case .always: true
        case .off: false
        case .hesitate: ghost.waiting(now: now, pressed: pressed)
        }
    }

    static func isBlack(_ note: Int) -> Bool {
        [1, 3, 6, 8, 10].contains(note % 12)
    }

    /// Key geometry, shared by drawing and hit-testing.
    struct Layout {
        let whites: [Int]
        let blacks: [Int]
        let white: CGFloat
        let height: CGFloat
        // Black keys: 58% of a white key wide, 62% tall, centered on the seam after the white below them.
        var blackWidth: CGFloat { white * 0.58 }
        var blackHeight: CGFloat { height * 0.62 }

        init(low: Int, high: Int, size: CGSize) {
            whites = (low...high).filter { !KeyboardStrip.isBlack($0) }
            blacks = (low...high).filter { KeyboardStrip.isBlack($0) }
            white = size.width / CGFloat(whites.count)
            height = size.height
        }

        func blackX(_ note: Int) -> CGFloat {
            CGFloat((whites.firstIndex(of: note - 1) ?? 0) + 1) * white - blackWidth / 2
        }

        func note(at p: CGPoint) -> Int? {
            guard p.y >= 0, p.y <= height, p.x >= 0 else { return nil }
            if p.y <= blackHeight, let b = blacks.first(where: { p.x >= blackX($0) && p.x <= blackX($0) + blackWidth }) {
                return b
            }
            let i = Int(p.x / white)
            return i < whites.count ? whites[i] : nil
        }
    }
}

/// Settings → Ghost keys.
enum GhostKeys: String, CaseIterable, Identifiable {
    case off, hesitate, always

    static let key = "ghostKeys"
    var id: String { rawValue }
    var title: String {
        switch self {
        case .off: "Off"
        case .hesitate: "When I hesitate"
        case .always: "Always"
        }
    }
}

/// "When I hesitate": the keys due have waited this long with none of them played.
final class GhostClock {
    static let patience = 0.8
    private var keys: Set<Int> = []
    private var since = CACurrentMediaTime()

    func waiting(now: Set<Int>, pressed: Set<Int>) -> Bool {
        let t = CACurrentMediaTime()
        if now != keys { keys = now; since = t }
        if !pressed.isDisjoint(with: now) { since = t }
        return !now.isEmpty && t - since > Self.patience
    }
}

struct Key: View {
    /// `next` and `now` are the ghosts; `pressed` is a right key, `wrong` a wrong one, `held`
    /// a key held where nothing is judged.
    enum Role { case now, next, rest, pressed, wrong, held }

    let note: Int
    let black: Bool
    let role: Role
    var finger: Int? = nil
    /// The computer key that plays it (Settings → Input → Show computer keys, Mac).
    var keyCap: String? = nil
    /// Half lit, 0...1 (a missed note's key): a wash of blue light, a third of a ghost's.
    var soft: Double = 0

    var body: some View {
        let shape = UnevenRoundedRectangle(bottomLeadingRadius: 4, bottomTrailingRadius: 4)
        let base = black ? Palette.ebony : Palette.whiteKey
        let tint: Color? = switch role {
        case .pressed: Palette.good
        case .wrong: Palette.bad
        case .held: Palette.signal
        default: nil
        }
        // A white key takes the color whole. A black key keeps its ebony and its edge and wears
        // the color as a light on it (`Palette.onEbony`), so it never reads as a narrow white key.
        let fill = black ? base : tint ?? base
        // On a key you played, the name is `blackKey` (ink in Dark, the paper in Light); on
        // ivory, ink; on a black key, ivory or paper.
        let ink: Color = switch role {
        case .pressed, .wrong, .held: Palette.blackKey
        default: black ? Palette.blackKeyInk : Palette.whiteKeyInk
        }

        let worn = role == .rest
        ZStack(alignment: .bottom) {
            shape.fill(fill)
            if black, let tint {
                shape.fill(tint.opacity(Palette.onEbony)).padding(.horizontal, 2).padding(.bottom, 2)
            }
            KeyWear(note: note, black: black).clipShape(shape)
            // The ghost: blue light on the key, faint for the one that comes next, stronger
            // when it is due.
            if role == .next || role == .now {
                shape.fill(Palette.cue.opacity(role == .now ? (black ? 0.85 : 0.62) : (black ? 0.42 : 0.26)))
                shape.strokeBorder(Palette.cue.opacity(role == .now ? 1 : 0.7), lineWidth: role == .now ? 2 : 1.5)
            } else if soft > 0, role == .rest {
                shape.fill(Palette.cue.opacity((black ? 0.5 : 0.3) * soft))
            }
            if role == .rest || role == .pressed || role == .wrong || role == .held {
                shape.strokeBorder(black ? Palette.line : Palette.keyEdge, lineWidth: 1)
            }
            VStack(spacing: 6) {
                if let finger {
                    FingerBadge(finger: finger, onFill: role == .now)
                }
                if let keyCap {
                    KeyCap(letter: keyCap, black: black, role: role)
                }
                // With the keycaps on, an unnamed white key keeps the name's room, so every cap
                // sits on one row.
                if worn, !black, note % 12 == 0 {
                    Tape(text: Self.name(note))
                } else if role != .rest || (!black && (note % 12 == 0 || keyCap != nil)) {
                    Text(black ? PlayChart.name(note) : Self.name(note))
                        .dataLabel(black ? 9 : 11, weight: .medium)
                        .foregroundStyle(ink.opacity(role == .rest ? 0.55 : 1))
                        .opacity(role != .rest || note % 12 == 0 ? 1 : 0)
                }
            }
            .padding(.bottom, 8)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(Self.name(note))\(role == .wrong ? ", wrong key" : role == .pressed ? ", right key" : role == .now ? ", play now" : role == .next ? ", next" : soft > 0 ? ", the note you missed" : "")\(finger.map { ", finger \($0)" } ?? "")")
    }

    static func name(_ note: Int) -> String {
        "\(PlayChart.name(note))\(note / 12 - 1)"
    }
}

/// A computer key's letter as a small keycap: a rounded square, thin rim, heavier bottom lip,
/// drawn quiet (it is a hint, the note name and the cue colors stay the loud things). Ink on the
/// lit and held keys, paper on the black keys (black in both themes), the theme's muted ink on
/// the white ones.
struct KeyCap: View {
    let letter: String
    let black: Bool
    let role: Key.Role

    var body: some View {
        let ink: Color = role == .rest || role == .next || role == .now ? (black ? Palette.blackKeyInk : Palette.whiteKeyInk) : Palette.blackKey
        let strength = role == .rest ? 0.55 : 0.85
        let cap = RoundedRectangle(cornerRadius: 4, style: .continuous)
        Text(letter)
            .font(.system(size: 10, weight: .semibold, design: .monospaced))
            .foregroundStyle(ink.opacity(strength))
            .frame(width: 18, height: 17)
            .background(cap.fill(ink.opacity(0.07)))
            .overlay(cap.strokeBorder(ink.opacity(strength * 0.55), lineWidth: 1))
            // The lip: a keycap's bottom edge sits a little heavier than its rim.
            .overlay(alignment: .bottom) {
                Capsule().fill(ink.opacity(strength * 0.55)).frame(width: 12, height: 1.5).offset(y: 0.5)
            }
            .accessibilityHidden(true)
    }
}

private struct OffscreenKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    /// Drawn by ImageRenderer (the debug snapshots), which can't draw a UIKit view: the touch
    /// surface stays out.
    var offscreen: Bool {
        get { self[OffscreenKey.self] }
        set { self[OffscreenKey.self] = newValue }
    }
}

/// The keys of an old upright, the same every launch. No two
/// ivories are quite alike, grime collects at the back by the fallboard, the front of a black key
/// is rubbed lighter, one key has lost a corner to the wood, the F above middle C has gone dull.
private struct KeyWear: View {
    let note: Int
    let black: Bool

    /// 0...1, fixed per key and salt.
    private func h(_ salt: Int) -> Double {
        var x = UInt64(truncatingIfNeeded: note &* 7919 &+ salt &* 104_729)
        x = (x ^ (x >> 13)) &* 0x5BD1E995
        x ^= x >> 15
        return Double(x % 1000) / 1000
    }

    var body: some View {
        let grime = Color(hex: 0x5A4426)
        ZStack {
            if black {
                LinearGradient(colors: [.clear, Color.white.opacity(0.07)], startPoint: UnitPoint(x: 0.5, y: 0.7), endPoint: .bottom)
            } else {
                // Each ivory yellowed its own amount, and a little more on the keys played most.
                grime.opacity(0.03 + 0.07 * h(1) + (note == 65 ? 0.08 : 0))
                LinearGradient(colors: [grime.opacity(0.16 + 0.08 * h(2)), .clear], startPoint: .top, endPoint: UnitPoint(x: 0.5, y: 0.14))
                if note == 64 {
                    // A chipped corner: the wood under the key top.
                    GeometryReader { g in
                        Path { p in
                            let x = g.size.width, y = g.size.height
                            p.move(to: CGPoint(x: x, y: y - 13))
                            p.addLine(to: CGPoint(x: x - 3, y: y - 9))
                            p.addLine(to: CGPoint(x: x - 7, y: y - 1))
                            p.addLine(to: CGPoint(x: x - 9, y: y))
                            p.addLine(to: CGPoint(x: x, y: y))
                            p.closeSubpath()
                        }
                        .fill(Color(hex: 0xA98352).opacity(0.85))
                    }
                }
            }
        }
        .allowsHitTesting(false)
    }
}

/// A strip of masking tape with a key's name in marker, the way a teacher labels the Cs.
private struct Tape: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.custom("PermanentMarker-Regular", fixedSize: 14))
            .foregroundStyle(Color(hex: 0x221E19).opacity(0.9))
            .padding(.horizontal, 5)
            .frame(minWidth: 30, minHeight: 21)
            .background(Color(hex: 0xD9C9A0).opacity(0.82))
            .rotationEffect(.degrees(-2.5))
            .accessibilityHidden(true)
    }
}

/// The rail's brass, tarnished in patches: darker here and there along its length.
struct Tarnish: View {
    var body: some View {
        LinearGradient(stops: [
            .init(color: .black.opacity(0.0), location: 0),
            .init(color: .black.opacity(0.28), location: 0.09),
            .init(color: .black.opacity(0.05), location: 0.2),
            .init(color: .black.opacity(0.0), location: 0.38),
            .init(color: .black.opacity(0.34), location: 0.47),
            .init(color: .black.opacity(0.08), location: 0.55),
            .init(color: .black.opacity(0.0), location: 0.72),
            .init(color: .black.opacity(0.22), location: 0.86),
            .init(color: .black.opacity(0.0), location: 1),
        ], startPoint: .leading, endPoint: .trailing)
    }
}
