import SwiftUI
import UIKit

/// Wrong Note is one room at night: there is no light theme. `Theme` stays so stored settings
/// and the code that reads them keep working; both cases are the room.
enum Theme: String {
    case dark, paper

    var colorScheme: ColorScheme { .dark }
}

/// The Back Room's colours, as they are in the app: the landing page's five, after a few years
/// of smoke. The ground is the page's after-hours blue with the blue worn out of it, the ivory
/// has yellowed, the brass is the tarnished brass of the rail over the keys.
///
/// Three roles, and only three:
/// - `signal`, brass: what you can press, what is chosen, what is done.
/// - `cue`, blue light: where the music is right now (the bar, the cursor, the note sounding,
///   the key that comes next). Blue is the blue note's colour; it is never a button.
/// - `good` / `bad`: a key you played, right or wrong. Nothing else is green or red.
enum Palette {
    static let ground = Color(hex: 0x0A0B11)
    static let panel = Color(hex: 0x13141D)
    static let line = Color(hex: 0x2A2B38)
    static let text = Color(hex: 0xE4DDCB)
    static let muted = Color(hex: 0x8A8C9E)
    static let signal = Color(hex: 0xC9A45C)
    static let cue = Color(hex: 0x4A74FF)
    /// A level mastered: the brass polished. Only ever marks something done.
    static let mastery = Color(hex: 0xE9CD8A)
    static let good = Color(hex: 0x4FBF7A)
    static let warn = Color(hex: 0xD9A441)
    static let bad = Color(hex: 0xE0533F)
    /// The rail over the keys and the rules under headers: brass that has not been polished.
    static let rail = Color(hex: 0x9C7C40)
    /// The roll's lanes: a black key's lane is a shade under the panel.
    static let lane = Color(hex: 0x0E0F17)

    static let blackKey = Color(hex: 0x07080E)
    /// White keys are old ivory, not the panel: this is a piano.
    static let ivory = Color(hex: 0xD8D1BE)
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
