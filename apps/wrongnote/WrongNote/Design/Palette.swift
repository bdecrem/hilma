import SwiftUI
import UIKit

/// Wrong Note is one room at night: there is no light theme. `Theme` stays so stored settings
/// and the code that reads them keep working; both cases are the room.
enum Theme: String {
    case dark, paper

    var colorScheme: ColorScheme { .dark }
}

/// A skin: the same screens in another room (Bart, 2026-12-12: "an alternative theme/skin ...
/// darker and grittier than the current default"). The roles never change between skins
/// (`signal` is what you press or have done, `cue` is where the music is, `good` / `bad` are keys
/// you played); a skin gives each role its colour and sets how worn the picture is.
///
/// - `backRoom`: the brand. A dark blue room, brass, old ivory, one blue light.
/// - `juke`: a juke joint after closing. Soot black with no blue in it, whitewash for what you
///   press, rust where the Back Room has brass, the same blue light, and the picture itself worn:
///   coarse grain, dust and scratches, the corners gone dark. The look a new install opens in
///   (Bart, 2026-12-12, after a day with the Takt look as the default: yes to Juke Joint).
/// - `bulb`: the juke joint under one bare bulb: the light is tungsten amber instead of blue.
/// - `takt`: Takt's dark look, its Blues vibe (Bart, 2026-12-12: "make one that has font and other
///   aesthetic choices like dark mode on the TAKT app"). Takt's own tokens (sepia black, amber
///   `signal`, denim `cue`), its type (SF Pro compressed heavy, American Typewriter labels, New
///   York body), its 6 and 8 pt corners, five hairlines for a staff, a keyboard of dark keys, and
///   no grain.
/// - `handbill`: the landing page's look (2026-12-13, ola.cx/design/wrong-note/landing?alt=7): the
///   Back Room's colours with its headline face, Caprasimo, on the big titles, and grit that is
///   not specks: the titles printed short of ink (worn edges, `inkWorn()`), the keys of an old
///   upright (no two ivories alike, grime at the back, one chipped key, masking tape on the Cs
///   with the name in marker), the rail tarnished in patches. Small to medium, never loud.
enum Skin: String, CaseIterable, Identifiable {
    case takt, backRoom, juke, bulb, handbill

    static let key = "skin"
    /// What a new install opens in, and what an unknown stored name falls back to.
    static let fallback = Skin.juke
    /// Read once at launch (`-skin juke` on the command line works too); Settings sets it.
    static var current = Skin(rawValue: UserDefaults.standard.string(forKey: key) ?? "") ?? fallback {
        didSet { colors = current.colors }
    }
    static var colors = current.colors

    var id: String { rawValue }

    var title: String {
        switch self {
        case .takt: "Takt"
        case .backRoom: "Back Room"
        case .juke: "Juke Joint"
        case .bulb: "Bare Bulb"
        case .handbill: "Handbill"
        }
    }

    /// The faces a skin sets its words in (`Typography.swift`).
    enum Typeface { case barlow, takt }

    var typeface: Typeface { self == .takt ? .takt : .barlow }

    /// Caprasimo on the big titles (`Font.display`, `Font.voice`).
    var poster: Bool { self == .handbill }

    /// The brass rail in a screen's header and over the keys. Takt draws five hairlines, a staff,
    /// in the header and nothing over the keys.
    var rails: Bool { self != .takt }

    struct Colors {
        let ground, panel, line, text, muted, signal, cue, mastery, good, warn, bad, rail, lane, blackKey, ivory: Color
        /// The keyboard at rest, where a skin's keys are not the ivory ones (nil: ivory keys,
        /// a black key's name in ivory, a white key's in black-key ink, edges of ground).
        var whiteKey: Color? = nil
        var whiteKeyInk: Color? = nil
        var blackKeyInk: Color? = nil
        var keyEdge: Color? = nil
    }

    /// How worn the picture is: the grain's strength, dust and scratches, and how dark the
    /// corners go (0: none).
    struct Wear {
        let grain: Double
        let scuffs: Double
        let vignette: Double
        /// Titles printed short of ink (`inkWorn()`), 0...1.
        var ink: Double = 0
        /// The keys of an old upright (`Key`).
        var wornKeys = false
    }

    var wear: Wear {
        switch self {
        case .takt: Wear(grain: 0, scuffs: 0, vignette: 0)
        case .backRoom: Wear(grain: 0.035, scuffs: 0, vignette: 0)
        case .juke, .bulb: Wear(grain: 0.17, scuffs: 1, vignette: 0.5)
        // No dust or scratches: the grit is in the type and the keys, not laid over the picture.
        case .handbill: Wear(grain: 0.045, scuffs: 0, vignette: 0.22, ink: 1, wornKeys: true)
        }
    }

    var colors: Colors {
        func c(_ hex: UInt32) -> Color { Color(hex: hex) }
        switch self {
        case .takt:
            // Takt's `Palette`, the dark theme's Blues pairs where a token has one, the dark
            // value where it has not (mastery, the needles, the black keys). Takt's white keys
            // are `panel`; `ivory` here is the roll's note still ahead, in Takt's ink.
            return Colors(ground: c(0x100E0B), panel: c(0x1C1813), line: c(0x322B21), text: c(0xF3E9D6), muted: c(0xA69B86),
                          signal: c(0xF2811F), cue: c(0x8DA9D6), mastery: c(0xD9A35E), good: c(0x4ADE80), warn: c(0xFACC15),
                          bad: c(0xF87171), rail: c(0x322B21), lane: c(0x100E0B), blackKey: c(0x0D0D0D), ivory: c(0xF3E9D6),
                          whiteKey: c(0x1C1813), whiteKeyInk: c(0xF3E9D6), blackKeyInk: c(0xF2F0EB), keyEdge: c(0x322B21))
        case .backRoom, .handbill:
            return Colors(ground: c(0x0A0B11), panel: c(0x13141D), line: c(0x2A2B38), text: c(0xE4DDCB), muted: c(0x8A8C9E),
                          signal: c(0xC9A45C), cue: c(0x4A74FF), mastery: c(0xE9CD8A), good: c(0x4FBF7A), warn: c(0xD9A441),
                          bad: c(0xE0533F), rail: c(0x9C7C40), lane: c(0x0E0F17), blackKey: c(0x07080E), ivory: c(0xD8D1BE))
        case .juke:
            return Colors(ground: c(0x060504), panel: c(0x100D0A), line: c(0x2B251E), text: c(0xD6CAB0), muted: c(0x83796A),
                          signal: c(0xE2D8BF), cue: c(0x3F74FF), mastery: c(0xFFF4D8), good: c(0x7FB35A), warn: c(0xC98F2E),
                          bad: c(0xD4402F), rail: c(0x7A4426), lane: c(0x0A0806), blackKey: c(0x040303), ivory: c(0xC2B79C))
        case .bulb:
            return Colors(ground: c(0x060504), panel: c(0x100D0A), line: c(0x2B251E), text: c(0xD6CAB0), muted: c(0x83796A),
                          signal: c(0xE2D8BF), cue: c(0xFF8C1A), mastery: c(0xFFF4D8), good: c(0x7FB35A), warn: c(0xC98F2E),
                          bad: c(0xD4402F), rail: c(0x7A4426), lane: c(0x0A0806), blackKey: c(0x040303), ivory: c(0xB8AE96))
        }
    }
}

/// The colours of the skin in use. The Back Room's are the landing page's five after a few
/// years of smoke: the ground is the page's after-hours blue with the blue worn out of it, the
/// ivory has yellowed, the brass is the tarnished brass of the rail over the keys.
///
/// Three roles, and only three:
/// - `signal`: what you can press, what is chosen, what is done (brass in the Back Room).
/// - `cue`: where the music is right now (the bar, the cursor, the note sounding, the key that
///   comes next). It is never a button.
/// - `good` / `bad`: a key you played, right or wrong. Nothing else is green or red.
enum Palette {
    static var ground: Color { Skin.colors.ground }
    static var panel: Color { Skin.colors.panel }
    static var line: Color { Skin.colors.line }
    static var text: Color { Skin.colors.text }
    static var muted: Color { Skin.colors.muted }
    static var signal: Color { Skin.colors.signal }
    static var cue: Color { Skin.colors.cue }
    /// A level mastered: the brass polished. Only ever marks something done.
    static var mastery: Color { Skin.colors.mastery }
    static var good: Color { Skin.colors.good }
    static var warn: Color { Skin.colors.warn }
    static var bad: Color { Skin.colors.bad }
    /// The rail over the keys and the rules under headers: brass that has not been polished.
    static var rail: Color { Skin.colors.rail }
    /// The roll's lanes: a black key's lane is a shade under the panel.
    static var lane: Color { Skin.colors.lane }

    static var blackKey: Color { Skin.colors.blackKey }
    /// White keys are old ivory, not the panel: this is a piano.
    static var ivory: Color { Skin.colors.ivory }

    /// The keyboard at rest: a white key, the name on it, the name on a black key, a key's edge.
    static var whiteKey: Color { Skin.colors.whiteKey ?? ivory }
    static var whiteKeyInk: Color { Skin.colors.whiteKeyInk ?? blackKey }
    static var blackKeyInk: Color { Skin.colors.blackKeyInk ?? ivory }
    static var keyEdge: Color { Skin.colors.keyEdge ?? ground.opacity(0.55) }
}

/// Corner radii: Takt's two (a card 8, a control 6); the Back Room's looks square them all to 2.
enum Radius {
    static var card: CGFloat { Skin.current == .takt ? 8 : 2 }
    static var control: CGFloat { Skin.current == .takt ? 6 : 2 }
}

extension Color {
    init(hex: UInt32) {
        self.init(uiColor: UIColor(hex: hex))
    }

    /// Takt's token initializer, kept for the few call sites that give their own pair: the dark
    /// value is the one this app uses.
    init(dark: UInt32, paper: UInt32, blues: (dark: UInt32, paper: UInt32)? = nil) {
        self.init(uiColor: UIColor(hex: blues?.dark ?? dark))
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: 1
        )
    }
}
