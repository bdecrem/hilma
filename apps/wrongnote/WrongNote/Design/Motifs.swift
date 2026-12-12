import SwiftUI

/// One device pixel of `line`, horizontal or vertical.
struct Hairline: View {
    var vertical = false
    @Environment(\.displayScale) private var scale

    var body: some View {
        Rectangle()
            .fill(Palette.line)
            .frame(width: vertical ? 1 / scale : nil, height: vertical ? nil : 1 / scale)
    }
}

/// The rule beside a screen's name: the brass rail that runs over the keys on the landing page,
/// here unpolished. (Takt drew a five-line staff in this place; the name is kept for its call
/// sites.)
struct StaffLines: View {
    var spacing: CGFloat = 4

    var body: some View {
        Rectangle()
            .fill(Palette.rail)
            .frame(height: 2)
            .opacity(0.8)
            .accessibilityHidden(true)
    }
}

/// A square status LED: filled `signal` when lit, a `line` outline when off.
struct LED: View {
    let lit: Bool
    var size: CGFloat = 8

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 1.5)
        ZStack {
            if lit {
                shape.fill(Palette.signal)
            } else {
                shape.strokeBorder(Palette.line, lineWidth: 1)
            }
        }
        .frame(width: size, height: size)
    }
}

/// The "next" mark: a small right triangle tucked into the bottom-right corner,
/// so next differs from now in shape as well as hue.
struct CornerTick: Shape {
    var inset: CGFloat = 5
    var leg: CGFloat = 9

    func path(in rect: CGRect) -> Path {
        var p = Path()
        let x = rect.maxX - inset, y = rect.maxY - inset
        p.move(to: CGPoint(x: x, y: y - leg))
        p.addLine(to: CGPoint(x: x, y: y))
        p.addLine(to: CGPoint(x: x - leg, y: y))
        p.closeSubpath()
        return p
    }
}

/// Gate rings: one per clean chorus the gate needs. A clean chorus lights its ring in `cue`.
struct GateRings: View {
    let clean: Int
    let required: Int
    var size: CGFloat = 12

    var body: some View {
        HStack(spacing: 6) {
            ForEach(0..<required, id: \.self) { i in
                ZStack {
                    if i < clean {
                        Circle().strokeBorder(Palette.cue, lineWidth: 2)
                        Circle().fill(Palette.cue).padding(size * 0.3)
                    } else {
                        Circle().strokeBorder(Palette.line, lineWidth: 1)
                    }
                }
                .frame(width: size, height: size)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(clean) of \(required) clean choruses")
    }
}

/// Film grain over the whole picture, the one texture in the app: the room is seen the way a
/// photograph taken in it would be. One 192 pt tile of noise, made once, laid over everything
/// at a few percent; it never takes a touch.
struct Grain: View {
    private static let tile: UIImage = {
        let side = 192
        var rng = SystemRandomNumberGenerator()
        var bytes = [UInt8](repeating: 0, count: side * side)
        for i in bytes.indices { bytes[i] = UInt8.random(in: 0...255, using: &rng) }
        let provider = CGDataProvider(data: Data(bytes) as CFData)!
        let cg = CGImage(width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: side,
                         space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGBitmapInfo(rawValue: 0), provider: provider,
                         decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
        return UIImage(cgImage: cg, scale: 2, orientation: .up)
    }()

    var body: some View {
        Image(uiImage: Self.tile)
            .resizable(resizingMode: .tile)
            // A plain blend, not .overlay: an overlay over the whole window makes the window
            // composite offscreen on every frame of the play screen (2026-12-12, the skips).
            .opacity(0.035)
            .ignoresSafeArea()
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}
