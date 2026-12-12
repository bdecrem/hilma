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
///   coarse grain, dust and scratches, the corners gone dark.
/// - `bulb`: the juke joint under one bare bulb: the light is tungsten amber instead of blue.
enum Skin: String, CaseIterable, Identifiable {
    case backRoom, juke, bulb

    static let key = "skin"
    /// Read once at launch (`-skin juke` on the command line works too); Settings sets it.
    static var current = Skin(rawValue: UserDefaults.standard.string(forKey: key) ?? "") ?? .backRoom {
        didSet { colors = current.colors }
    }
    static var colors = current.colors

    var id: String { rawValue }

    var title: String {
        switch self {
        case .backRoom: "Back Room"
        case .juke: "Juke Joint"
        case .bulb: "Bare Bulb"
        }
    }

    struct Colors {
        let ground, panel, line, text, muted, signal, cue, mastery, good, warn, bad, rail, lane, blackKey, ivory: Color
    }

    /// How worn the picture is: the grain's strength, dust and scratches, and how dark the
    /// corners go (0: none).
    struct Wear {
        let grain: Double
        let scuffs: Double
        let vignette: Double
    }

    var wear: Wear {
        switch self {
        case .backRoom: Wear(grain: 0.035, scuffs: 0, vignette: 0)
        case .juke, .bulb: Wear(grain: 0.17, scuffs: 1, vignette: 0.5)
        }
    }

    var colors: Colors {
        func c(_ hex: UInt32) -> Color { Color(hex: hex) }
        switch self {
        case .backRoom:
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
