import SwiftUI
import UIKit

/// Wrong Note's one look is Handbill (Bart, 2026-12-13: "get rid of all themes except Handbill,
/// but offer light and dark modes for that"): the landing page's look (ola.cx/design/wrong-note/
/// landing?alt=7) in the app. Caprasimo on the big titles, printed short of ink (`inkWorn()`),
/// the keys of an old upright (no two ivories alike, grime at the back, one chipped key, masking
/// tape on the Cs with the name in marker), the rail tarnished in patches. Small to medium,
/// never loud. It comes in two modes, Settings → Display → Mode, and the switch redraws at once:
///
/// - `dark`: the poster at night, in the Back Room: a dark blue room, brass, old ivory, one blue
///   light. What the look has always been.
/// - `light`: the same poster on its paper in daylight. Bone stock, the song covers' warm black
///   ink for words, and the night's two spot colours printed as inks: the brass as a deep brass
///   that reads as type on paper, the blue light as a printer's blue. A filled spot (a button,
///   a key you played, a finger down) has its words dropped out to the paper, the way a printer
///   reverses type out of a solid. The piano keeps its brass rail; its ivories are a little
///   whiter than the sheet and edged, its black keys ink.
///
/// The roles never change between modes (`signal` is what you press or have done, `cue` is where
/// the music is, `good` / `bad` are keys you played); a mode gives each role its colour and sets
/// how the picture is worn.
enum Skin: String, CaseIterable, Identifiable {
    case dark, light

    /// Stored under "mode" (`-mode light` on the command line works too). The old "skin" key,
    /// which named one of five looks, is no longer read: every stored look opens as Handbill.
    static let key = "mode"
    /// What a new install opens in, and what an unknown stored name falls back to.
    static let fallback = Skin.dark
    /// Read at launch; Settings sets it and the window redraws (`WrongNoteApp`).
    static var current = Skin(rawValue: UserDefaults.standard.string(forKey: key) ?? "") ?? fallback {
        didSet { colors = current.colors }
    }
    static var colors = current.colors

    var id: String { rawValue }

    var title: String {
        switch self {
        case .dark: "Dark"
        case .light: "Light"
        }
    }

    /// For the system's own controls (segmented pickers, switches, text fields, sheets).
    var colorScheme: ColorScheme { self == .dark ? .dark : .light }

    struct Colors {
        let ground, panel, line, text, muted, signal, cue, mastery, good, warn, bad, rail, lane, blackKey, ivory: Color
        /// The keyboard at rest, where a mode's keys are not the ivory ones (nil: ivory keys,
        /// a black key's name in ivory, a white key's in `blackKey`, edges of ground).
        var whiteKey: Color? = nil
        var whiteKeyInk: Color? = nil
        var blackKeyInk: Color? = nil
        var keyEdge: Color? = nil
        /// The black keys themselves, where they are not `blackKey` (nil: `blackKey`).
        var ebony: Color? = nil
        /// Words on a `cue` fill (nil: `text`).
        var onCue: Color? = nil
        /// The lit bar on the chart (nil: `cue` at 13%, a blue light on the dark).
        var cueWash: Color? = nil
    }

    /// How worn the picture is: the grain's strength, and how far and in what the corners darken.
    struct Wear {
        let grain: Double
        let vignette: Double
        let vignetteColor: Color
    }

    var wear: Wear {
        switch self {
        // No dust or scratches: the grit is in the type and the keys, not laid over the picture.
        case .dark: Wear(grain: 0.045, vignette: 0.22, vignetteColor: .black)
        // A sheet that has been handled: the edges a little browner, never grey. The grain's
        // dark specks show on paper where its light ones showed on the dark, so a touch less.
        case .light: Wear(grain: 0.04, vignette: 0.15, vignetteColor: Color(hex: 0x5A4426))
        }
    }

    var colors: Colors {
        func c(_ hex: UInt32) -> Color { Color(hex: hex) }
        switch self {
        case .dark:
            return Colors(ground: c(0x0A0B11), panel: c(0x13141D), line: c(0x2A2B38), text: c(0xE4DDCB), muted: c(0x8A8C9E),
                          signal: c(0xC9A45C), cue: c(0x4A74FF), mastery: c(0xE9CD8A), good: c(0x4FBF7A), warn: c(0xD9A441),
                          bad: c(0xE0533F), rail: c(0x9C7C40), lane: c(0x0E0F17), blackKey: c(0x07080E), ivory: c(0xD8D1BE))
        case .light:
            // Every word colour is at least 4.5:1 on the paper (`text` 13.7, `muted` 5.0, `signal`
            // 4.7, `cue` 4.9, `bad` 4.6), and the paper dropped out of a spot as much again.
            return Colors(ground: c(0xE8E0CA), panel: c(0xF1EBDA), line: c(0xC4B89D), text: c(0x1A1612), muted: c(0x655C4C),
                          signal: c(0x7E5B1A), cue: c(0x2E52D0), mastery: c(0x7C5A0C), good: c(0x2A6E42), warn: c(0x95520F),
                          bad: c(0xB3361F), rail: c(0x9C7C40), lane: c(0xDFD6BF), blackKey: c(0xF3EDDF), ivory: c(0x1A1612),
                          whiteKey: c(0xF4EFE2), whiteKeyInk: c(0x1A1612), blackKeyInk: c(0xE8E0CA), keyEdge: c(0xA2967C),
                          ebony: c(0x1C1915), onCue: c(0xF3EDDF), cueWash: c(0xC9D3EE))
        }
    }
}

/// The colours of the mode in use. Dark: the landing page's five after a few years of smoke: the
/// ground is the page's after-hours blue with the blue worn out of it, the ivory has yellowed,
/// the brass is the tarnished brass of the rail over the keys. Light: the same, printed.
///
/// Three roles, and only three:
/// - `signal`: what you can press, what is chosen, what is done (brass).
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
    /// The rail over the keys and the rules under headers: brass that has not been polished. The
    /// same brass in both modes: it is the piano's, not the printer's.
    static var rail: Color { Skin.colors.rail }
    /// The roll's lanes: a black key's lane is a shade under the panel.
    static var lane: Color { Skin.colors.lane }

    /// Words and marks on a filled spot (`signal`, `good`, `bad`, `mastery`, a full `cue`): the
    /// black of the keys in Dark, the paper dropped out of the spot in Light.
    static var blackKey: Color { Skin.colors.blackKey }
    /// The black keys of the keyboard: ebony in both modes.
    static var ebony: Color { Skin.colors.ebony ?? blackKey }
    /// How strongly a color (a key to press, a key played right or wrong) sits on a black key:
    /// short of solid, so the ebony shows through and the key is darker and greyer than a white
    /// key in the same color.
    static var onEbony: Double { Skin.current == .dark ? 0.68 : 0.85 }
    /// White keys are old ivory, not the panel: this is a piano. In Light, also the roll's notes
    /// still ahead, printed in the ink.
    static var ivory: Color { Skin.colors.ivory }
    /// Words on a `cue` fill: ivory in Dark, the paper in Light.
    static var onCue: Color { Skin.colors.onCue ?? text }
    /// The bar the music is in, on the chart: blue light on the dark; on paper a pale blue, flat
    /// (a thin blue over the warm sheet only turns it grey).
    static var cueWash: Color { Skin.colors.cueWash ?? cue.opacity(0.13) }

    /// The keyboard at rest: a white key, the name on it, the name on a black key, a key's edge.
    static var whiteKey: Color { Skin.colors.whiteKey ?? ivory }
    static var whiteKeyInk: Color { Skin.colors.whiteKeyInk ?? blackKey }
    static var blackKeyInk: Color { Skin.colors.blackKeyInk ?? ivory }
    static var keyEdge: Color { Skin.colors.keyEdge ?? ground.opacity(0.55) }
}

/// Corner radii: square, 2, in every place.
enum Radius {
    static let card: CGFloat = 2
    static let control: CGFloat = 2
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
