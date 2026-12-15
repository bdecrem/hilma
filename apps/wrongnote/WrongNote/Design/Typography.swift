import SwiftUI

// Handbill's type, the same in both modes: four faces, all in the bundle (`Fonts/`, OFL).
// Barlow Condensed is the room's signage: names, numbers, labels, and what you read. IM Fell
// English italic is the room's voice: the name of what you are playing when it is set small.
// Caprasimo, the landing page's headline face, is the title: a screen's name and the name of
// what you play, set big and printed short of ink (`inkWorn`). Fell is cut rough on purpose (a
// seventeenth-century face, set from worn punches), which is where the small type gets its grit:
// no texture is laid over it.
//
// Sizes go through @ScaledMetric with point bases, because the Mac idiom shrinks text styles.

extension Font {
    /// Display. Numbers, chord names, small headers: Barlow Condensed Bold a touch under the asked
    /// size (it sets wider than Takt's compressed SF, which these sizes were chosen for). A
    /// screen's title is `screenTitle(_:)`, not this.
    static func display(_ size: CGFloat) -> Font {
        .custom("BarlowCondensed-Bold", fixedSize: size * 0.94)
    }

    /// The voice. A name set big (26 pt and up) is Caprasimo; a small one IM Fell English italic,
    /// where Caprasimo's counters would fill in.
    static func voice(_ size: CGFloat) -> Font {
        if size >= 26 { return .custom("Caprasimo-Regular", fixedSize: size * 0.82) }
        return .custom("IM_FELL_English_Italic", fixedSize: size)
    }

    /// A chord's name on the chart: Barlow Condensed SemiBold.
    static func chordName(_ size: CGFloat) -> Font {
        .custom("BarlowCondensed-SemiBold", fixedSize: size)
    }

    /// A label drawn into a canvas, where the `dataLabel` modifier cannot go: the label face at
    /// exactly this size.
    static func chartLabel(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
        .custom(weight == .medium || weight == .regular ? "BarlowCondensed-Medium" : DataLabel.face(weight), fixedSize: size)
    }

    /// A finger number on a note: Barlow Condensed Bold.
    static func fingerNumber(_ size: CGFloat) -> Font {
        .custom("BarlowCondensed-Bold", fixedSize: size)
    }
}

/// The name of what you are playing: set big, Caprasimo printed short of ink, never in capitals;
/// set small, IM Fell English italic.
struct VoiceTitle: ViewModifier {
    let size: CGFloat

    func body(content: Content) -> some View {
        if size >= 26 {
            content.font(.voice(size)).textCase(nil).inkWorn(size: size * 0.82)
        } else {
            content.font(.voice(size))
        }
    }
}

/// Labels, uppercase and tracked: Barlow Condensed SemiBold, tracked wide, the way the name is
/// set on the landing page. They follow Dynamic Type up to 1.35x (they label boxes that do not grow).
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
        // Condensed capitals read a size small: two points up from Takt's mono sizes.
        return content
            .font(.custom(Self.face(weight), fixedSize: size + 2))
            .textCase(.uppercase)
            .tracking((size + 2) * 0.13)
            .monospacedDigit()
    }

    static func face(_ weight: Font.Weight) -> String {
        switch weight {
        case .bold, .heavy, .black: return "BarlowCondensed-Bold"
        default: return "BarlowCondensed-SemiBold"
        }
    }
}

/// Body text, scaled with Dynamic Type: Barlow Condensed Medium, three points over the asked size
/// (the face is narrow, and these lines are read from a piano bench).
struct BodyText: ViewModifier {
    @ScaledMetric private var size: CGFloat
    private let weight: Font.Weight

    init(size: CGFloat, weight: Font.Weight, relativeTo style: Font.TextStyle) {
        _size = ScaledMetric(wrappedValue: size, relativeTo: style)
        self.weight = weight
    }

    func body(content: Content) -> some View {
        let heavy = weight == .semibold || weight == .bold || weight == .heavy
        return content.font(.custom(heavy ? "BarlowCondensed-SemiBold" : "BarlowCondensed-Medium", fixedSize: size + 3))
    }
}

extension View {
    /// Printed short of ink, the way a poster comes off a worn press: the edges nudged a little
    /// off true and the ink thin in patches, so the ground shows through it (`InkWear.metal`):
    /// the dark room at night, the paper by day. `size` is the type's size in points: the wear
    /// scales with it. At half strength since 2026-12-14 (Bart: the titles looked like they had
    /// "dirt stains"; "make it half as prominent").
    func inkWorn(size: CGFloat) -> some View {
        layerEffect(ShaderLibrary.inkWear(.float(0.5), .float(Float(size))), maxSampleOffset: CGSize(width: 2, height: 2))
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

/// A screen's title: the landing page's headline face, Caprasimo, printed short of ink. Caprasimo
/// comes in one weight, a heavy one, so it goes only on titles (and big names, `VoiceTitle`):
/// everything else set in `display` (numbers, chord names, small headers) stays Barlow, where a fat
/// face would fill in. It is set the way the landing page sets it, never in capitals: Caprasimo
/// in caps shouts (the inner `textCase(nil)` wins over a call site's `.textCase(.uppercase)`).
struct ScreenTitle: ViewModifier {
    let size: CGFloat

    func body(content: Content) -> some View {
        content.font(.custom("Caprasimo-Regular", fixedSize: size * 0.8)).textCase(nil).inkWorn(size: size * 0.8)
    }
}
