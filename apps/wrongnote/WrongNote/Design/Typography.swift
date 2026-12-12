import SwiftUI

// Two faces, both in the bundle (`Fonts/`, OFL): Barlow Condensed and IM Fell English.
// Barlow Condensed is the room's signage: names, numbers, labels, and what you read.
// IM Fell English italic is the room's voice: the name of what you are playing and what the
// teacher says about it. Fell is cut rough on purpose (it is a seventeenth-century face, set
// from worn punches), which is where the type gets its grit: no texture is laid over it.
// Sizes go through @ScaledMetric with point bases, because the Mac idiom shrinks text styles.

extension Font {
    /// Display: Barlow Condensed Bold. Screen names, numbers, chord names. A touch under the
    /// asked size: it sets wider than Takt's compressed SF, which these sizes were chosen for.
    static func display(_ size: CGFloat) -> Font {
        .custom("BarlowCondensed-Bold", fixedSize: size * 0.94)
    }

    /// The voice: IM Fell English italic. A lesson's or a song's name, a verdict, the tagline.
    static func voice(_ size: CGFloat) -> Font {
        .custom("IM_FELL_English_Italic", fixedSize: size)
    }
}

/// Labels: Barlow Condensed SemiBold, uppercase, tracked wide, the way the name is set on the
/// landing page. They follow Dynamic Type up to 1.35x (they label boxes that do not grow).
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
        // Condensed capitals read a size small: two points up from Takt's mono sizes.
        let size = min(scaled, base * Self.maxScale) + 2
        return content
            .font(.custom(Self.face(weight), fixedSize: size))
            .textCase(.uppercase)
            .tracking(size * 0.13)
            .monospacedDigit()
    }

    static func face(_ weight: Font.Weight) -> String {
        switch weight {
        case .bold, .heavy, .black: return "BarlowCondensed-Bold"
        default: return "BarlowCondensed-SemiBold"
        }
    }

    /// Kept for Takt's call sites that ask for the typewriter by name.
    static func typewriter(_ weight: Font.Weight) -> String { face(weight) }
}

/// Body: Barlow Condensed Medium, scaled with Dynamic Type. Three points over the asked size:
/// the face is narrow, and these lines are read from a piano bench.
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
    func dataLabel(_ size: CGFloat = 12, weight: Font.Weight = .regular) -> some View {
        modifier(DataLabel(size: size, weight: weight))
    }

    func bodyText(_ size: CGFloat = 15, weight: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> some View {
        modifier(BodyText(size: size, weight: weight, relativeTo: style))
    }
}
