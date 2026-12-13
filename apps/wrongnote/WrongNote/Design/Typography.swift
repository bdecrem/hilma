import SwiftUI

// The faces follow the skin (`Skin.typeface`).
//
// The Back Room's looks: two faces, both in the bundle (`Fonts/`, OFL), Barlow Condensed and IM
// Fell English. Barlow Condensed is the room's signage: names, numbers, labels, and what you read.
// IM Fell English italic is the room's voice: the name of what you are playing and what the
// teacher says about it. Fell is cut rough on purpose (it is a seventeenth-century face, set
// from worn punches), which is where the type gets its grit: no texture is laid over it.
//
// Takt's look: Takt's own type, dark theme, Blues vibe, all of it system fonts. The display
// face is SF Pro compressed heavy, in capitals for a title; labels are American Typewriter, a
// point over the asked size with 9% tracking; body text is New York, the system serif.
//
// Sizes go through @ScaledMetric with point bases, because the Mac idiom shrinks text styles.

extension Font {
    /// Display. Screen names, numbers, chord names. Barlow Condensed Bold a touch under the asked
    /// size (it sets wider than Takt's compressed SF, which these sizes were chosen for); in
    /// Takt's look, Takt's own: SF Pro compressed heavy.
    static func display(_ size: CGFloat) -> Font {
        switch Skin.current.typeface {
        case .barlow: .custom("BarlowCondensed-Bold", fixedSize: size * 0.94)
        case .takt: .system(size: size, weight: .heavy).width(.compressed)
        }
    }

    /// The voice: IM Fell English italic. A lesson's or a song's name, a verdict, the tagline.
    /// (Takt's look sets these names as titles: the `voice(_:)` view modifier.)
    static func voice(_ size: CGFloat) -> Font {
        // Handbill: the landing page's headline face on a name set big; small names keep Fell.
        if Skin.current.poster, size >= 26 { return .custom("Caprasimo-Regular", fixedSize: size * 0.82) }
        return .custom("IM_FELL_English_Italic", fixedSize: size)
    }

    /// A chord's name on the chart: Barlow Condensed SemiBold, or Takt's display face.
    static func chordName(_ size: CGFloat) -> Font {
        switch Skin.current.typeface {
        case .barlow: .custom("BarlowCondensed-SemiBold", fixedSize: size)
        case .takt: display(size)
        }
    }

    /// A label drawn into a canvas, where the `dataLabel` modifier cannot go: the label face at
    /// exactly this size.
    static func chartLabel(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
        switch Skin.current.typeface {
        case .barlow: .custom(weight == .medium || weight == .regular ? "BarlowCondensed-Medium" : DataLabel.face(weight), fixedSize: size)
        case .takt: .custom(DataLabel.typewriter(weight), fixedSize: size)
        }
    }

    /// A finger number on a note: Barlow Condensed Bold, or SF Rounded bold as on Takt's highway.
    static func fingerNumber(_ size: CGFloat) -> Font {
        switch Skin.current.typeface {
        case .barlow: .custom("BarlowCondensed-Bold", fixedSize: size)
        case .takt: .system(size: size, weight: .bold, design: .rounded)
        }
    }
}

/// The name of what you are playing. The Back Room says it in its voice (IM Fell English
/// italic); Takt's look sets it the way Takt sets a title, the display face in capitals.
struct VoiceTitle: ViewModifier {
    let size: CGFloat

    func body(content: Content) -> some View {
        if Skin.current.typeface == .takt {
            // No title outranks the word mark (52): capped at 44, Takt's biggest title.
            content.font(.display(min(size, 44))).textCase(.uppercase)
        } else if Skin.current.poster, size >= 26 {
            content.font(.voice(size)).textCase(nil).inkWorn(size: size * 0.82)
        } else {
            content.font(.voice(size))
        }
    }
}

/// Labels, uppercase and tracked. The Back Room: Barlow Condensed SemiBold, tracked wide, the way
/// the name is set on the landing page. Takt's look: Takt's Blues labels, American Typewriter.
/// They follow Dynamic Type up to 1.35x (they label boxes that do not grow).
struct DataLabel: ViewModifier {
    static let maxScale: CGFloat = 1.35
    @ScaledMetric private var scaled: CGFloat
    private let base: CGFloat
    private let weight: Font.Weight

    init(size: CGFloat, weight: Font.Weight) {
        _scaled = ScaledMetric(wrappedValue: size, relativeTo: size < 12 ? .caption2 : size < 13 ? .caption : .footnote)
        base = size
        self.weight = weight
    }

    func body(content: Content) -> some View {
        let size = min(scaled, base * Self.maxScale)
        switch Skin.current.typeface {
        case .barlow:
            // Condensed capitals read a size small: two points up from Takt's mono sizes.
            return content
                .font(.custom(Self.face(weight), fixedSize: size + 2))
                .textCase(.uppercase)
                .tracking((size + 2) * 0.13)
                .monospacedDigit()
        case .takt:
            // Takt: the typewriter runs narrower than a mono, so a point larger and less tracking.
            return content
                .font(.custom(Self.typewriter(weight), fixedSize: size + 1))
                .textCase(.uppercase)
                .tracking(size * 0.09)
                .monospacedDigit()
        }
    }

    static func face(_ weight: Font.Weight) -> String {
        switch weight {
        case .bold, .heavy, .black: return "BarlowCondensed-Bold"
        default: return "BarlowCondensed-SemiBold"
        }
    }

    /// The typewriter by weight: Takt's label face (American Typewriter ships with iOS and macOS).
    static func typewriter(_ weight: Font.Weight) -> String {
        switch weight {
        case .semibold, .bold, .heavy, .black: return "AmericanTypewriter-Semibold"
        default: return "AmericanTypewriter"
        }
    }
}

/// Body text, scaled with Dynamic Type. The Back Room: Barlow Condensed Medium, three points
/// over the asked size (the face is narrow, and these lines are read from a piano bench).
/// Takt's look: New York, the system serif, at the asked size, like Takt's liner notes.
struct BodyText: ViewModifier {
    @ScaledMetric private var size: CGFloat
    private let weight: Font.Weight

    init(size: CGFloat, weight: Font.Weight, relativeTo style: Font.TextStyle) {
        _size = ScaledMetric(wrappedValue: size, relativeTo: style)
        self.weight = weight
    }

    func body(content: Content) -> some View {
        switch Skin.current.typeface {
        case .barlow:
            let heavy = weight == .semibold || weight == .bold || weight == .heavy
            return content.font(.custom(heavy ? "BarlowCondensed-SemiBold" : "BarlowCondensed-Medium", fixedSize: size + 3))
        case .takt:
            return content.font(.system(size: size, weight: weight, design: .serif))
        }
    }
}

extension View {
    /// Handbill: printed short of ink, the way a poster comes off a worn press: the edges eaten a
    /// little and nudged off true (`InkWear.metal`). Nothing in other skins.
    /// `size` is the type's size in points: the wear scales with it.
    @ViewBuilder func inkWorn(size: CGFloat) -> some View {
        let ink = Skin.current.wear.ink
        if ink > 0 {
            self.layerEffect(ShaderLibrary.inkWear(.float(Float(ink)), .float(Float(size))), maxSampleOffset: CGSize(width: 2, height: 2))
        } else {
            self
        }
    }

    /// A screen's title (`ScreenTitle`).
    func screenTitle(_ size: CGFloat) -> some View {
        modifier(ScreenTitle(size: size))
    }

    func dataLabel(_ size: CGFloat = 12, weight: Font.Weight = .regular) -> some View {
        modifier(DataLabel(size: size, weight: weight))
    }

    func bodyText(_ size: CGFloat = 15, weight: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> some View {
        modifier(BodyText(size: size, weight: weight, relativeTo: style))
    }

    /// The name of what you are playing (`VoiceTitle`).
    func voice(_ size: CGFloat) -> some View {
        modifier(VoiceTitle(size: size))
    }
}

/// A screen's title: the display face, or in Handbill the landing page's headline face,
/// Caprasimo, printed short of ink. Caprasimo comes in one weight, a heavy one, so it goes only
/// on titles (and big names, `VoiceTitle`): everything else set in `display` (numbers, chord
/// names, small headers) stays Barlow, where a fat face would fill in. It is set the way the
/// landing page sets it, never in capitals: Caprasimo in caps shouts (the inner `textCase(nil)`
/// wins over a call site's `.textCase(.uppercase)`).
struct ScreenTitle: ViewModifier {
    let size: CGFloat

    func body(content: Content) -> some View {
        if Skin.current.poster {
            content.font(.custom("Caprasimo-Regular", fixedSize: size * 0.8)).textCase(nil).inkWorn(size: size * 0.8)
        } else {
            content.font(.display(size))
        }
    }
}
