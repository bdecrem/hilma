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
/// here unpolished. Takt's look draws Takt's five-line staff in this place, five hairlines.
struct StaffLines: View {
    var spacing: CGFloat = 4

    var body: some View {
        Group {
            if Skin.current.rails {
                Rectangle()
                    .fill(Palette.rail)
                    .overlay(Tarnish())
                    .frame(height: 2)
                    .opacity(0.8)
            } else {
                VStack(spacing: spacing) {
                    ForEach(0..<5, id: \.self) { _ in Hairline() }
                }
            }
        }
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

/// The wear on the picture, over everything: film grain in every skin (the room is seen the way
/// a photograph taken in it would be), and in the worn skins dust and scratches and corners that
/// go dark. All of it is made once and never takes a touch.
struct Grain: View {
    /// One 192 pt tile of specks, light and dark, each with its own alpha: a plain blend, not
    /// .overlay (an overlay over the whole window makes the window composite offscreen on every
    /// frame of the play screen; 2026-12-12, the skips).
    private static let tile: UIImage = {
        let side = 192
        var rng = SystemRandomNumberGenerator()
        var bytes = [UInt8](repeating: 0, count: side * side * 4)
        for i in 0..<(side * side) {
            let light = Bool.random(using: &rng)
            // Premultiplied RGBA: a light speck is white at up to 60% alpha, a dark one black at up to 100%.
            let a = UInt8.random(in: 0...(light ? 153 : 255), using: &rng)
            let v: UInt8 = light ? a : 0
            bytes[i * 4] = v; bytes[i * 4 + 1] = v; bytes[i * 4 + 2] = v; bytes[i * 4 + 3] = a
        }
        let provider = CGDataProvider(data: Data(bytes) as CFData)!
        let cg = CGImage(width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: side * 4,
                         space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                         provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
        return UIImage(cgImage: cg, scale: 2, orientation: .up)
    }()

    var body: some View {
        let wear = Skin.current.wear
        ZStack {
            if wear.vignette > 0 {
                // One light in the room: the corners fall off into the dark.
                EllipticalGradient(colors: [.clear, .black.opacity(wear.vignette * 0.4), .black.opacity(wear.vignette)],
                                   center: .center, startRadiusFraction: 0.28, endRadiusFraction: 0.78)
            }
            if wear.scuffs > 0 { Scuffs(strength: wear.scuffs) }
            if wear.grain > 0 {
                Image(uiImage: Self.tile)
                    .resizable(resizingMode: .tile)
                    .opacity(wear.grain)
            }
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Dust and scratches, the same every launch: specks, a few hairs, and long faint scratches that
/// run nearly straight down like the ones a projector leaves.
private struct Scuffs: View {
    let strength: Double

    private struct Seeded: RandomNumberGenerator {
        var state: UInt64
        mutating func next() -> UInt64 {
            state &+= 0x9E3779B97F4A7C15
            var z = state
            z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
            z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
            return z ^ (z >> 31)
        }
    }

    var body: some View {
        Canvas { ctx, size in
            var rng = Seeded(state: 1936)
            let bone = Color(hex: 0xE6DCC4)
            // Stains: the black is not one black. A few big soft patches, lighter where smoke
            // settled and darker where the wall is damp.
            ctx.drawLayer { layer in
                layer.addFilter(.blur(radius: 70))
                for i in 0..<16 {
                    let w = CGFloat.random(in: size.width * 0.15...size.width * 0.45, using: &rng)
                    let h = CGFloat.random(in: size.height * 0.12...size.height * 0.4, using: &rng)
                    let x = CGFloat.random(in: -w / 2...size.width - w / 2, using: &rng), y = CGFloat.random(in: -h / 2...size.height - h / 2, using: &rng)
                    let color = i % 3 == 0 ? Color.black.opacity(0.32 * strength) : bone.opacity(Double.random(in: 0.018...0.04, using: &rng) * strength)
                    layer.fill(Path(ellipseIn: CGRect(x: x, y: y, width: w, height: h)), with: .color(color))
                }
            }
            // Specks of dust.
            for _ in 0..<Int(size.width * size.height / 5200) {
                let x = CGFloat.random(in: 0...size.width, using: &rng), y = CGFloat.random(in: 0...size.height, using: &rng)
                let r = CGFloat.random(in: 0.3...1.1, using: &rng)
                ctx.fill(Path(ellipseIn: CGRect(x: x, y: y, width: r * 2, height: r * 2)),
                         with: .color(bone.opacity(Double.random(in: 0.05...0.22, using: &rng) * strength)))
            }
            // Hairs: short curls.
            for _ in 0..<Int(size.width / 110) {
                let x = CGFloat.random(in: 0...size.width, using: &rng), y = CGFloat.random(in: 0...size.height, using: &rng)
                let len = CGFloat.random(in: 8...26, using: &rng), turn = CGFloat.random(in: -14...14, using: &rng)
                let angle = CGFloat.random(in: 0...(2 * .pi), using: &rng)
                var p = Path()
                p.move(to: CGPoint(x: x, y: y))
                p.addQuadCurve(to: CGPoint(x: x + cos(angle) * len, y: y + sin(angle) * len),
                               control: CGPoint(x: x + cos(angle) * len / 2 - sin(angle) * turn, y: y + sin(angle) * len / 2 + cos(angle) * turn))
                ctx.stroke(p, with: .color(bone.opacity(Double.random(in: 0.06...0.16, using: &rng) * strength)), lineWidth: 0.6)
            }
            // Scratches: nearly vertical, broken, very faint.
            for _ in 0..<Int(size.width / 120) {
                let x = CGFloat.random(in: 0...size.width, using: &rng)
                let lean = CGFloat.random(in: -10...10, using: &rng)
                var y = CGFloat.random(in: -40...size.height * 0.5, using: &rng)
                let end = y + CGFloat.random(in: size.height * 0.2...size.height * 0.9, using: &rng)
                let alpha = Double.random(in: 0.04...0.12, using: &rng) * strength
                while y < end {
                    let seg = CGFloat.random(in: 20...140, using: &rng)
                    var p = Path()
                    p.move(to: CGPoint(x: x + lean * y / size.height, y: y))
                    p.addLine(to: CGPoint(x: x + lean * (y + seg) / size.height, y: y + seg))
                    ctx.stroke(p, with: .color(bone.opacity(alpha)), lineWidth: 0.5)
                    y += seg + CGFloat.random(in: 4...60, using: &rng)
                }
            }
        }
    }
}
