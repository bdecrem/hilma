import SwiftUI
import UIKit
import CoreText

/// A song's cover: a small letterpress handbill, the kind a job printer ran off for a Saturday
/// dance or a new record between the wars and somebody nailed to the wall of the juke joint
/// (Bart, 2026-12-12: "make them feel much more like old school blues"). One sheet of cheap
/// colored stock per song family, one black ink, wood type, the family's printer's cut (a
/// woodcut made by `scripts/covers.mjs`, kept as a one-ink mask the cover tints), and now and
/// then a rule, a star or a line of small italic.
///
/// Printed the way a small shop printed: the form a hair off square on the sheet, the ink
/// starved in patches and salted with specks where the stock shows through, the sheet mottled
/// and darker at its edges. All of it seeded from the song's name, so a cover is the same on
/// every launch, and stronger in the worn looks (Juke Joint, Bare Bulb) than in Takt's.
///
/// A song's versions (Short, Groove, Chords, Boogie, II) and the player's mods are the same bill
/// with a strip pasted across its foot, the way a snipe went over a show card: the family is the
/// sheet, the version is the strip. The two record songs are not bills: they keep their 78.
struct SongCover: View {
    let song: Song

    var body: some View {
        if let pressing = song.meta.pressing {
            RecordDisc(pressing: pressing)
        } else {
            let bill = CoverBill.of(song)
            Canvas { ctx, size in
                CoverPrinter(bill: bill, snipe: bill.snipe(for: song), seed: CoverPrinter.seed(song.name),
                             wear: CoverPrinter.wear).print(&ctx, side: min(size.width, size.height))
            }
            .clipShape(RoundedRectangle(cornerRadius: Radius.card))
            .accessibilityHidden(true)
        }
    }
}

/// One song family's handbill: its stock, its cut, and how the printer set it.
struct CoverBill {
    /// The sheet's color: cheap colored stock, aged and muted so it sits in a dark room.
    let stock: UInt32
    /// The family's title as the card names it ("Slow Burn"): a version's title is this and a word.
    let title: String
    /// The cut's mask in the asset catalog (`Covers/cut-<family>`), nil for a bill of type only.
    let cut: String?
    /// The column, top to bottom.
    let pieces: [CoverPiece]

    /// The strip over a version's or a mod's foot. A version: the words its title adds to the
    /// family's ("SHORT"). A mod: its own label, "MOD 01", with the version it was made from
    /// ahead of it ("SHORT · MOD 01") only where that still sets at 0.85 of the strip's type
    /// size, so it reads on the phone's 72 pt tile; else the label alone.
    func snipe(for song: Song) -> String? {
        if let mod = song.mod, !mod.isSolo {
            let label = Self.modLabel(song.meta.title)
            if let version = versionWord(mod.baseTitle), CoverPrinter.stripTakes("\(version) · \(label)") {
                return "\(version) · \(label)"
            }
            return label
        }
        return versionWord(song.meta.title)
    }

    private func versionWord(_ t: String) -> String? {
        guard t.count > title.count, t.hasPrefix(title) else { return nil }
        return t.dropFirst(title.count).trimmingCharacters(in: .whitespaces).uppercased()
    }

    /// The server names a mod "<base title> mod 01" (`src/lib/takt/mods.ts`); one the agent has
    /// renamed has no number left in its title and gets "MOD".
    static func modLabel(_ title: String) -> String {
        guard let r = title.range(of: #"mod\s+\d+$"#, options: [.regularExpression, .caseInsensitive]) else { return "MOD" }
        let number = title[r].split(whereSeparator: \.isWhitespace).last ?? ""
        return "MOD \(number)"
    }

    /// The bill for a song's family (`meta.art`). A family nobody has made a bill for yet gets
    /// its title in gothic on warm grey, no cut: `scripts/covers.mjs` and a line in `bills` fix it.
    static func of(_ song: Song) -> CoverBill {
        if let bill = bills[song.meta.art] { return bill }
        #if DEBUG
        Swift.print("SongCover: no bill for the family \"\(song.meta.art)\" (\(song.name)): add one to CoverBill.bills")
        #endif
        return CoverBill(stock: 0x8B867A, title: song.meta.title, cut: nil, pieces: [.word(song.meta.title.uppercased(), .gothic)])
    }

    // The twelve families. Each has its own stock and one layout from a printer's small set:
    // the cut over the title or under it (or between two lines), the title in the condensed
    // gothic (Anton) or the slab (Alfa Slab One), reversed out of a black band or not, and a
    // rule, a star or a line of small italic, or none. The stocks sit between 38% and 58%
    // lightness, so black ink reads on all of them and none glares against a near-black room.
    //
    // The sums are at 96 pt, where the margin is 8.6 pt and the column 78.7 pt each way (above
    // a version's strip, 60.5). Type is measured by its ink. A scene's cut may lose some of its
    // top and bottom so the column fills the sheet at full measure (`focus`, `least`); an object
    // on the paper (the amp, the piano, the boots, the shoes) is never trimmed, the column comes
    // down round it instead.
    static let bills: [String: CoverBill] = [
        // Slow Burn, slow blues in G. Brick. The river (moon cut out of the night, the far bank,
        // the water as a few strokes of black) over "SLOW BURN" in gothic (16.6 pt) and the
        // small line (12 pt Fell, 9.0 tall): the cut keeps 86% of its height, 45.0 pt, so all of
        // it sets at full measure.
        "river": CoverBill(
            stock: 0x8E4A36, title: "Slow Burn", cut: "cut-river",
            pieces: [.cut(focus: 0.42, least: 0.6), .gap(0.05), .word("SLOW BURN", .gothic),
                     .gap(0.035), .line("Slow blues in G")]),
        // Lake Street, Chicago shuffle in E. Mustard. The name in gothic at the top (15.3 pt),
        // the trestle under it standing on the foot of the sheet (the picture from 8% to 74%
        // down, 52.0 pt): 72.1 pt with the gap.
        "el": CoverBill(
            stock: 0xA5843A, title: "Lake Street", cut: "cut-el",
            pieces: [.word("LAKE STREET", .gothic), .gap(0.05),
                     .cut(crop: CGRect(x: 0, y: 0.08, width: 1, height: 0.66), focus: 0.42, least: 0.6)]),
        // Blue Lantern, minor blues in D minor. Green slate. Word, cut, word: "BLUE" spaced in
        // the slab (8.6 pt), the lit lantern in its night as wide as the measure (44.6 pt, 85%
        // of the block), "LANTERN" in gothic under it (19.7).
        "lantern": CoverBill(
            stock: 0x6F7F7E, title: "Blue Lantern", cut: "cut-lantern",
            pieces: [.word("BLUE", .slab, fill: 0.44, tracking: 0.1), .gap(0.03), .cut(focus: 0.5, least: 0.75),
                     .gap(0.03), .word("LANTERN", .gothic, fill: 0.9)]),
        // Tutwiler, a lazy shuffle in C. Kraft. The name reversed out of a black band at the top
        // (21.0 pt), the rails running off to the depot and the water tower under it (52.5): the
        // whole picture, 77.4 pt with the gap.
        "rails": CoverBill(
            stock: 0x9A7F5E, title: "Tutwiler", cut: "cut-rails",
            pieces: [.band("TUTWILER", .gothic), .gap(0.04), .cut(focus: 0.55, least: 0.6)]),
        // Roosevelt Road, minor blues in A. Blue grey, and spare: the street lamp, the trolley
        // wires and the dark row of shops (48.0 pt), a rule, and the name in the slab in two
        // lines of the same cap height (9.5 pt each, "ROAD" at 0.475 of the measure).
        "road": CoverBill(
            stock: 0x6C7884, title: "Roosevelt Road", cut: "cut-road",
            pieces: [.cut(focus: 0.5, least: 0.7), .gap(0.045), .rule(0.012), .gap(0.04),
                     .word("ROOSEVELT", .slab), .gap(0.025), .word("ROAD", .slab, fill: 0.475)]),
        // Maxwell Street, Chicago blues in A. Newsprint grey. The name in the slab in two lines
        // of one cap height (10.3 pt, "STREET" at 0.72), a star between rules, and the market
        // (a striped awning and a pushcart) under it (43.3 pt, 82% of the picture).
        "stoptime": CoverBill(
            stock: 0x8B867A, title: "Maxwell Street", cut: "cut-stoptime",
            pieces: [.word("MAXWELL", .slab), .gap(0.025), .word("STREET", .slab, fill: 0.72), .gap(0.03),
                     .star(0.07), .gap(0.03), .cut(focus: 0.5, least: 0.6)]),
        // Dockery, Delta blues in A. Olive. The crossroads and its signpost over the name
        // reversed out of a band (23.0 pt): the cut at 51.9 pt, all of it but a sliver.
        "crossroads": CoverBill(
            stock: 0x7B7746, title: "Dockery", cut: "cut-crossroads",
            pieces: [.cut(focus: 0.55, least: 0.6), .gap(0.04), .band("DOCKERY", .gothic)]),
        // Friars Point, Delta boogie in E. Dusty rose. The steamboat at the landing (38.1 pt, 72%
        // of the picture, trimmed from the river so the stacks keep their tops), a star,
        // "FRIARS POINT" in gothic (14.4) and the small line.
        "triplets": CoverBill(
            stock: 0x9A6762, title: "Friars Point", cut: "cut-triplets",
            pieces: [.cut(focus: 0.4, least: 0.6), .gap(0.04), .star(0.07), .gap(0.035), .word("FRIARS POINT", .gothic),
                     .gap(0.035), .line("Delta boogie in E")]),
        // Halsted, Chicago boogie in A. Bottle green. "HALSTED" in the slab across the measure, a
        // rule, the amp, the small line: the column comes down to 0.84 round the amp (48.4 pt).
        "amp": CoverBill(
            stock: 0x66785A, title: "Halsted", cut: "cut-amp",
            pieces: [.word("HALSTED", .slab), .gap(0.03), .rule(0.012), .gap(0.04), .cut(),
                     .gap(0.035), .line("Chicago boogie in A")]),
        // McLemore, Memphis blues in F. Manila. A star between rules, "McLEMORE" in gothic
        // (16.2 pt), the upright piano with the guitar against it (49.4): 0.97 of full size.
        "duo": CoverBill(
            stock: 0xB09C73, title: "McLemore", cut: "cut-duo",
            pieces: [.star(0.07), .gap(0.03), .word("McLEMORE", .gothic), .gap(0.04), .cut()]),
        // Pearl Street, a Texas shuffle in E. Saddle. The name in the slab in two lines of one cap
        // height ("PEARL" at 0.857), the boots, the small line.
        "boots": CoverBill(
            stock: 0x8C6744, title: "Pearl Street", cut: "cut-boots",
            pieces: [.word("PEARL", .slab, fill: 0.857), .gap(0.02), .word("STREET", .slab), .gap(0.04), .cut(),
                     .gap(0.035), .line("Texas shuffle in E")]),
        // Boogie Shoes, jump blues in C. Faded orange. "BOOGIE" over the two-tone shoes over
        // "SHOES", the two words in gothic at one cap height (0.55 and 0.498 of the measure).
        "boogie": CoverBill(
            stock: 0xAC6A3C, title: "Boogie Shoes", cut: "cut-boogie",
            pieces: [.word("BOOGIE", .gothic, fill: 0.55), .gap(0.03), .cut(), .gap(0.03),
                     .word("SHOES", .gothic, fill: 0.498)]),
    ]
}

/// One thing in a bill's column, top to bottom. Widths are fractions of the measure (the sheet
/// less its margins), heights fractions of the side.
enum CoverPiece {
    /// A line of wood type as wide as `fill` of the measure (`tracking` in em between letters).
    case word(String, CoverFace, fill: CGFloat = 1, tracking: CGFloat = 0)
    /// A solid block of ink `fill` of the measure wide with the word cut out of it.
    case band(String, CoverFace, fill: CGFloat = 1)
    /// A rule across the measure, `weight` of the side thick.
    case rule(CGFloat)
    /// A five-pointed star `size` of the side tall, a short rule each side of it.
    case star(CGFloat)
    /// The small line, in IM Fell English italic. It drops out on the phone's 72 pt tile and
    /// under a version's strip.
    case line(String)
    /// The family's cut: the part of the picture in `crop` (unit rect), `fill` of the measure
    /// wide. With a `focus` (a height in the picture, 0 top to 1 bottom) the printer may trim the
    /// block top and bottom round it, down to `least` of its height, to make the column fit.
    case cut(crop: CGRect = CGRect(x: 0, y: 0, width: 1, height: 1), fill: CGFloat = 1, focus: CGFloat? = nil, least: CGFloat = 1)
    /// Space, a fraction of the side.
    case gap(CGFloat)
}

/// The cases of type the shop has: a condensed gothic and an Antique slab in wood, and a text
/// face for the small line.
enum CoverFace {
    case gothic, slab, fell

    var postScriptName: String {
        switch self {
        case .gothic: "Anton-Regular"
        case .slab: "AlfaSlabOne-Regular"
        case .fell: "IM_FELL_English_Italic"
        }
    }
}

/// Prints one bill on one sheet into a canvas.
struct CoverPrinter {
    let bill: CoverBill
    let snipe: String?
    let seed: UInt64
    /// 0 to 1: how worn the print and the sheet are.
    let wear: Double

    /// The print's own imperfection is there in every look; the worn looks make it heavier.
    static var wear: Double { 0.4 + 0.6 * Skin.current.wear.scuffs }

    /// Black ink with a little warmth, printed multiply so the stock's hue comes through it.
    static let ink = Color(hex: 0x1A1612)
    /// The strip pasted over a version: bone stock gone yellow, a little lighter than the
    /// lightest sheet so it reads as another paper, not as a label.
    static let snipeStock: UInt32 = 0xB3A684

    // The strip: 0.17 of the side tall (16.3 pt at 96, 12.2 at 72), from 0.77 to 0.94 down; its
    // word's caps 0.62 of that (10.1 pt at 96, 7.6 at 72) and at most 0.74 of the side across.
    static let stripHeight: CGFloat = 0.17, stripCaps: CGFloat = 0.62, stripMeasure: CGFloat = 0.74

    /// Whether `word` sets on the strip at 0.85 of the full type size or more (6.4 pt caps on the
    /// phone's tile): "SHORT · MOD 01" does (at 0.98), anything over 8.3 times as wide as tall does not.
    static func stripTakes(_ word: String) -> Bool {
        let b = WoodType.bounds(word, face: .gothic, tracking: 0.04)
        return stripMeasure / (stripHeight * stripCaps * b.width / b.height) >= 0.85
    }

    /// FNV-1a of the song's name: the seed for everything random on its cover.
    static func seed(_ name: String) -> UInt64 {
        var h: UInt64 = 0xCBF29CE484222325
        for b in name.utf8 { h = (h ^ UInt64(b)) &* 0x100000001B3 }
        return h
    }

    func print(_ ctx: inout GraphicsContext, side s: CGFloat) {
        var rng = CoverRandom(state: seed)
        let sheet = CGRect(x: 0, y: 0, width: s, height: s)
        let compact = s < 80
        let stock = Color(hex: bill.stock)

        // The sheet, mottled: soft patches lighter and darker than the stock, and flecks.
        ctx.fill(Path(sheet), with: .color(stock))
        paper(&ctx, sheet, rng: &rng, strength: 1)

        // The form: the bill's column, a hair off square and off center, as a small press prints.
        // Margin 0.09 of the side (8.6 pt at 96), so nothing comes within 8 pt of the edge.
        let m = s * 0.09
        let measure = CGRect(x: m, y: m, width: s - 2 * m, height: s - 2 * m)
        let turn = Double.random(in: -0.9...0.9, using: &rng) * .pi / 180
        let shift = CGSize(width: CGFloat.random(in: -0.008...0.008, using: &rng) * s, height: CGFloat.random(in: -0.008...0.008, using: &rng) * s)
        var pieces = bill.pieces
        // The small line has no room on the phone's tile, and on a version the strip takes its place.
        if compact || snipe != nil { pieces = Self.dropSmallLine(pieces) }
        // A version's strip covers the bill's foot: the column stops above it. The strip's top is
        // at 0.77 of the side and at most 0.024 higher at its ends (2.5 degrees over 0.55), so the
        // column ends at 0.72: 0.63 of the side tall in place of 0.82.
        var column = measure
        if snipe != nil { column.size.height = s * 0.72 - m }

        var inkCtx = ctx
        inkCtx.blendMode = .multiply
        inkCtx.drawLayer { layer in
            layer.translateBy(x: s / 2 + shift.width, y: s / 2 + shift.height)
            layer.rotate(by: .radians(turn))
            layer.translateBy(x: -s / 2, y: -s / 2)
            set(pieces, in: column, side: s, &layer)
            starve(&layer, sheet, rng: &rng)
        }

        if let snipe { paste(snipe, &ctx, side: s, rng: &rng) }

        // The sheet's edges, darkened by hands and smoke.
        var edge = ctx
        edge.addFilter(.blur(radius: s * 0.05))
        edge.stroke(Path(sheet.insetBy(dx: -s * 0.01, dy: -s * 0.01)), with: .color(.black.opacity(0.42 * wear)), lineWidth: s * 0.1)
    }

    /// The small line and the rule and space above it, which have no room on a 72 pt tile.
    static func dropSmallLine(_ pieces: [CoverPiece]) -> [CoverPiece] {
        var out = pieces
        while let i = out.firstIndex(where: { if case .line = $0 { return true }; return false }) {
            out.remove(at: i)
            var j = i - 1
            while j >= 0 {
                switch out[j] {
                case .gap, .rule: out.remove(at: j); j -= 1
                default: j = -1
                }
            }
        }
        return out
    }

    // MARK: Setting the column

    /// Each piece's height at full size, then the column fitted into `box`: first a scene's cut
    /// gives up some of its top and bottom (no further than its `least`), then the pieces that
    /// scale (type, bands, stars, the cut) come down together until the whole column fits, and
    /// the column is centered in what is left.
    private func set(_ pieces: [CoverPiece], in box: CGRect, side s: CGFloat, _ g: inout GraphicsContext) {
        // The small line's type: 0.125 of the side (12 pt at 96, an x-height near 5 pt), or
        // smaller where the line is wider than the measure.
        let lineSize = s * 0.125
        struct Placed { var height: CGFloat; var width: CGFloat; var scales: Bool; var crop: CGRect? = nil }
        var placed: [Placed] = pieces.map { piece in
            switch piece {
            case let .word(text, face, fill, tracking):
                let b = WoodType.bounds(text, face: face, tracking: tracking)
                let w = box.width * fill
                return Placed(height: w * b.height / b.width, width: w, scales: true)
            case let .band(text, face, fill):
                let b = WoodType.bounds(text, face: face, tracking: 0.06)
                let w = box.width * fill
                // The word is 0.72 of the block's width; the block a third of the word's height
                // over and under it.
                let h = w * 0.72 * b.height / b.width
                return Placed(height: h * 1.66, width: w, scales: true)
            case let .rule(weight):
                return Placed(height: max(1, weight * s), width: box.width, scales: false)
            case let .star(size):
                return Placed(height: size * s, width: box.width, scales: true)
            case let .line(text):
                let b = WoodType.bounds(text, face: .fell)
                let k = min(lineSize / 100, box.width / b.width)
                return Placed(height: b.height * k, width: b.width * k, scales: false)
            case let .cut(crop, fill, _, _):
                let w = box.width * fill
                return Placed(height: w * crop.height / crop.width / CoverCuts.aspect(bill.cut), width: w, scales: true, crop: crop)
            case let .gap(f):
                return Placed(height: f * s, width: 0, scales: false)
            }
        }
        // A scene's cut trimmed to take up the column's overrun.
        let over = placed.reduce(0) { $0 + $1.height } - box.height
        if over > 0, let i = pieces.firstIndex(where: { if case .cut(_, _, .some, _) = $0 { return true }; return false }),
           case let .cut(crop, _, focus?, least) = pieces[i], let full = placed[i].crop {
            let h = max(placed[i].height * least, placed[i].height - over)
            let keep = full.height * h / placed[i].height
            let top = min(max(focus - keep / 2, full.minY), full.maxY - keep)
            placed[i].crop = CGRect(x: crop.minX, y: top, width: crop.width, height: keep)
            placed[i].height = h
        }
        let fixed = placed.filter { !$0.scales }.reduce(0) { $0 + $1.height }
        let scaling = placed.filter(\.scales).reduce(0) { $0 + $1.height }
        let k = scaling > 0 ? min(1, (box.height - fixed) / scaling) : 1
        let total = fixed + scaling * k
        var y = box.minY + (box.height - total) / 2
        for (piece, p) in zip(pieces, placed) {
            let h = p.scales ? p.height * k : p.height
            let w = p.scales ? p.width * k : p.width
            let rect = CGRect(x: box.midX - w / 2, y: y, width: w, height: h)
            draw(piece, in: rect, crop: p.crop, side: s, &g)
            y += h
        }
    }

    private func draw(_ piece: CoverPiece, in r: CGRect, crop: CGRect?, side s: CGFloat, _ g: inout GraphicsContext) {
        let ink = Self.ink
        switch piece {
        case let .word(text, face, _, tracking):
            g.fill(WoodType.path(text, face: face, tracking: tracking, in: r), with: .color(ink))
        case let .band(text, face, _):
            g.fill(Path(r), with: .color(ink))
            let b = WoodType.bounds(text, face: face, tracking: 0.06)
            let w = r.width * 0.72, h = w * b.height / b.width
            let word = CGRect(x: r.midX - w / 2, y: r.midY - h / 2, width: w, height: h)
            var cut = g
            cut.blendMode = .destinationOut
            cut.fill(WoodType.path(text, face: face, tracking: 0.06, in: word), with: .color(.black))
        case .rule:
            g.fill(Path(r), with: .color(ink))
        case .star:
            // The star's points on a circle of radius R; a five-pointed star is 1.81 R tall from
            // its top point to the line under its two feet, so R fits the piece's height. The
            // rules sit on the star's middle, from 0.16 of the measure in to 0.7 R short of its
            // points: the whole ornament is 0.68 of the measure.
            let R = r.height / 1.809, c = CGPoint(x: r.midX, y: r.minY + R)
            var star = Path()
            for i in 0..<10 {
                let a = -CGFloat.pi / 2 + CGFloat(i) * .pi / 5, rad = i.isMultiple(of: 2) ? R : R * 0.4
                let p = CGPoint(x: c.x + rad * cos(a), y: c.y + rad * sin(a))
                if i == 0 { star.move(to: p) } else { star.addLine(to: p) }
            }
            star.closeSubpath()
            g.fill(star, with: .color(ink))
            let weight = max(1, s * 0.012), inset = r.width * 0.16, reach = R * 1.7
            g.fill(Path(CGRect(x: r.minX + inset, y: c.y - weight / 2, width: r.midX - reach - r.minX - inset, height: weight)), with: .color(ink))
            g.fill(Path(CGRect(x: r.midX + reach, y: c.y - weight / 2, width: r.maxX - inset - r.midX - reach, height: weight)), with: .color(ink))
        case let .line(text):
            g.fill(WoodType.path(text, face: .fell, in: r), with: .color(ink))
        case .cut:
            guard let name = bill.cut, let crop else { return }
            var image = g.resolve(Image(name))
            image.shading = .color(ink)
            let full = CGRect(x: r.minX - crop.minX * r.width / crop.width, y: r.minY - crop.minY * r.height / crop.height,
                              width: r.width / crop.width, height: r.height / crop.height)
            var block = g
            block.clip(to: Path(r))
            block.draw(image, in: full)
        case .gap:
            break
        }
    }

    // MARK: Wear

    /// The stock's own unevenness: big soft patches a little lighter and darker, and flecks.
    private func paper(_ g: inout GraphicsContext, _ r: CGRect, rng: inout CoverRandom, strength: Double) {
        let dark = CoverNoise.smooth(seed: rng.next(), cells: 9, power: 1.6)
        let light = CoverNoise.smooth(seed: rng.next(), cells: 7, power: 2.2)
        let flecks = CoverNoise.specks(seed: rng.next(), cells: 240, density: 0.012 + 0.018 * wear)
        tint(&g, dark, r, .black, 0.22 * strength * (0.5 + 0.5 * wear))
        tint(&g, light, r, Color(hex: 0xF4E9D0), 0.12 * strength * (0.5 + 0.5 * wear))
        tint(&g, flecks, r, .black, 0.35 * strength * wear, sharp: true)
    }

    /// The ink knocked back where the press starved it: patches where it printed thin, and salt,
    /// pinholes where the stock shows through a solid. The salt is fine (240 cells across the
    /// sheet: under half a point on a 96 pt tile) and sparse, so a solid still reads solid.
    private func starve(_ g: inout GraphicsContext, _ r: CGRect, rng: inout CoverRandom) {
        var out = g
        out.blendMode = .destinationOut
        let patches = CoverNoise.smooth(seed: rng.next(), cells: 6, power: 2.6)
        let salt = CoverNoise.specks(seed: rng.next(), cells: 240, density: 0.02 + 0.05 * wear)
        tint(&out, patches, r, .black, 0.5 * wear)
        tint(&out, salt, r, .black, 0.55 + 0.35 * wear, sharp: true)
    }

    /// A version's strip: bone stock pasted across the foot of the bill, a degree or two off
    /// level, its word in gothic (sizes at `stripHeight`).
    private func paste(_ word: String, _ g: inout GraphicsContext, side s: CGFloat, rng: inout CoverRandom) {
        let h = s * Self.stripHeight
        let strip = CGRect(x: -s * 0.05, y: s * 0.77, width: s * 1.1, height: h)
        var p = g
        p.translateBy(x: s / 2, y: strip.midY)
        p.rotate(by: .degrees(Double.random(in: -2.5 ... -1, using: &rng)))
        p.translateBy(x: -s / 2, y: -strip.midY)
        p.fill(Path(strip), with: .color(Color(hex: Self.snipeStock)))
        paper(&p, strip, rng: &rng, strength: 0.6)
        let b = WoodType.bounds(word, face: .gothic, tracking: 0.04)
        var th = h * Self.stripCaps, tw = th * b.width / b.height
        if tw > s * Self.stripMeasure { tw = s * Self.stripMeasure; th = tw * b.height / b.width }
        let rect = CGRect(x: s / 2 - tw / 2, y: strip.midY - th / 2, width: tw, height: th)
        var inkCtx = p
        inkCtx.blendMode = .multiply
        inkCtx.drawLayer { layer in
            layer.fill(WoodType.path(word, face: .gothic, tracking: 0.04, in: rect), with: .color(Self.ink))
            starve(&layer, strip, rng: &rng)
        }
    }

    /// Draws a noise image over `r` in `color`: smooth noise scaled up soft into patches, specks
    /// (`sharp`) scaled with little smoothing so they stay pinholes and do not blur into smudges.
    private func tint(_ g: inout GraphicsContext, _ image: CGImage, _ r: CGRect, _ color: Color, _ opacity: Double, sharp: Bool = false) {
        var resolved = g.resolve(Image(decorative: image, scale: 1).renderingMode(.template).interpolation(sharp ? .low : .high))
        resolved.shading = .color(color.opacity(opacity))
        g.draw(resolved, in: r)
    }
}

/// The cuts' shapes: width over height of each mask (most are 3:2 scenes; an object is cut to
/// its own ink), read once from the asset catalog.
enum CoverCuts {
    private static var aspects: [String: CGFloat] = [:]

    static func aspect(_ name: String?) -> CGFloat {
        guard let name else { return 1 }
        if let a = aspects[name] { return a }
        guard let size = UIImage(named: name)?.size, size.height > 0 else { fatalError("cover cut \(name) is not in the asset catalog") }
        aspects[name] = size.width / size.height
        return size.width / size.height
    }
}

/// Wood type as paths: a word's outlines from CoreText at 100 pt, y down, kept once made, and
/// fitted to a box by its ink (not its line box), so a line of type fills its measure exactly.
enum WoodType {
    private static var cache: [String: Path] = [:]

    static func outline(_ text: String, face: CoverFace, tracking: CGFloat = 0) -> Path {
        let key = "\(face.postScriptName)|\(tracking)|\(text)"
        if let p = cache[key] { return p }
        let font = CTFontCreateWithName(face.postScriptName as CFString, 100, nil)
        #if DEBUG
        if CTFontCopyPostScriptName(font) as String != face.postScriptName { Swift.print("WoodType: \(face.postScriptName) is not registered") }
        #endif
        let attributed = NSAttributedString(string: text, attributes: [
            NSAttributedString.Key(kCTFontAttributeName as String): font,
            NSAttributedString.Key(kCTKernAttributeName as String): tracking * 100,
        ])
        let line = CTLineCreateWithAttributedString(attributed)
        let out = CGMutablePath()
        for run in CTLineGetGlyphRuns(line) as! [CTRun] {
            let n = CTRunGetGlyphCount(run)
            var glyphs = [CGGlyph](repeating: 0, count: n)
            var positions = [CGPoint](repeating: .zero, count: n)
            CTRunGetGlyphs(run, CFRange(location: 0, length: n), &glyphs)
            CTRunGetPositions(run, CFRange(location: 0, length: n), &positions)
            let runFont = (CTRunGetAttributes(run) as NSDictionary)[kCTFontAttributeName as String] as! CTFont
            for i in 0..<n {
                guard let glyph = CTFontCreatePathForGlyph(runFont, glyphs[i], nil) else { continue }
                out.addPath(glyph, transform: CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: positions[i].x, ty: -positions[i].y))
            }
        }
        let p = Path(out)
        cache[key] = p
        return p
    }

    /// The word's ink at 100 pt.
    static func bounds(_ text: String, face: CoverFace, tracking: CGFloat = 0) -> CGRect {
        outline(text, face: face, tracking: tracking).boundingRect
    }

    /// The word scaled so its ink fills `r`'s width, its top on `r`'s top.
    static func path(_ text: String, face: CoverFace, tracking: CGFloat = 0, in r: CGRect) -> Path {
        let p = outline(text, face: face, tracking: tracking)
        let b = p.boundingRect
        let k = r.width / b.width
        return p.applying(CGAffineTransform(translationX: r.minX, y: r.minY).scaledBy(x: k, y: k).translatedBy(x: -b.minX, y: -b.minY))
    }
}

/// Seeded noise as small alpha images the printer tints: smooth patches (a few cells scaled up
/// soft) and specks (many cells, most clear). Made once per seed.
enum CoverNoise {
    private static var cache: [String: CGImage] = [:]

    /// `cells` × `cells` of alpha, each random to the `power` (higher: fewer strong patches).
    static func smooth(seed: UInt64, cells: Int, power: Double) -> CGImage {
        make("s\(seed)|\(cells)|\(power)", cells: cells, seed: seed) { rng in
            pow(Double.random(in: 0...1, using: &rng), power)
        }
    }

    /// `cells` × `cells`, `density` of them a speck at half to full alpha.
    static func specks(seed: UInt64, cells: Int, density: Double) -> CGImage {
        make("k\(seed)|\(cells)|\(density)", cells: cells, seed: seed) { rng in
            Double.random(in: 0...1, using: &rng) < density ? Double.random(in: 0.5...1, using: &rng) : 0
        }
    }

    private static func make(_ key: String, cells n: Int, seed: UInt64, _ alpha: (inout CoverRandom) -> Double) -> CGImage {
        if let image = cache[key] { return image }
        var rng = CoverRandom(state: seed)
        var bytes = [UInt8](repeating: 0, count: n * n * 4)
        for i in 0..<(n * n) {
            // Premultiplied black: only the alpha byte carries anything.
            bytes[i * 4 + 3] = UInt8(max(0, min(255, alpha(&rng) * 255)))
        }
        let provider = CGDataProvider(data: Data(bytes) as CFData)!
        let image = CGImage(width: n, height: n, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: n * 4,
                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                            provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)!
        cache[key] = image
        return image
    }
}

/// SplitMix64: the same numbers from the same seed on every launch.
struct CoverRandom: RandomNumberGenerator {
    var state: UInt64
    mutating func next() -> UInt64 {
        state &+= 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }
}

#if DEBUG
/// `-Route covers`: every song's cover that is not a record, on the room's ground, at twice the
/// real size with its title under it, then all of them again at the real size (96 pt) and the
/// phone's (72 pt). Two made-up mods close each grid, to show the strip a mod gets.
struct CoverSheet: View {
    let app: AppModel

    /// Every song file in the bundle, the set list's and the lessons' versions (Chords, Groove…).
    private static let all: [Song] = (Bundle.main.urls(forResourcesWithExtension: "json", subdirectory: nil) ?? [])
        .map { $0.deletingPathExtension().lastPathComponent }
        .filter { $0.hasPrefix("song-") }
        .map(Song.bundled)

    /// A mod of a version ("Slow Burn Short mod 01") and of a family's own song ("Halsted mod 02"),
    /// made from the bundled files with the title the server gives a mod.
    private static let mods: [Song] = [("song-slow-burn-short", 1), ("song-halsted", 2)].map { base, n in
        let original = Song.bundled(base)
        let title = "\(original.meta.title) mod \(String(format: "%02d", n))"
        var file = try! JSONSerialization.jsonObject(with: Data(contentsOf: Bundle.main.url(forResource: base, withExtension: "json")!)) as! [String: Any]
        var song = file["song"] as! [String: Any]
        song["title"] = title
        file["song"] = song
        let data = try! JSONSerialization.data(withJSONObject: file)
        return try! Song(name: "\(base)-mod", data: data,
                         mod: Song.ModInfo(id: "sheet-\(n)", base: base, baseTitle: original.meta.title, version: 1, override: nil))
    }

    @Environment(\.offscreen) private var offscreen

    var body: some View {
        let songs = Self.order(Self.all.filter { $0.meta.pressing == nil }) + Self.mods
        let sheet = VStack(alignment: .leading, spacing: 22) {
            Text("Covers · \(songs.count) songs in \(Set(songs.map(\.meta.art)).count) families")
                .dataLabel(12, weight: .semibold)
                .foregroundStyle(Palette.muted)
            rows(songs, per: 5, side: 192, spacing: 18, titled: true)
            rows(songs, per: 10, side: 96, spacing: 10, titled: false)
            rows(songs, per: 13, side: 72, spacing: 10, titled: false)
        }
        .padding(28)
        .frame(maxWidth: .infinity, alignment: .leading)
        Group {
            // Offscreen (`-OffscreenShot`) a ScrollView draws blank.
            if offscreen { sheet.frame(minHeight: 0, maxHeight: .infinity, alignment: .top).clipped() } else { ScrollView { sheet } }
        }
        .background(Palette.ground.ignoresSafeArea())
    }

    /// The covers in rows of `per`, each `side` square, with the title under it when `titled`.
    private func rows(_ songs: [Song], per: Int, side: CGFloat, spacing: CGFloat, titled: Bool) -> some View {
        VStack(alignment: .leading, spacing: spacing) {
            ForEach(Array(stride(from: 0, to: songs.count, by: per)), id: \.self) { start in
                HStack(alignment: .top, spacing: spacing) {
                    ForEach(songs[start..<min(start + per, songs.count)], id: \.name) { song in
                        VStack(alignment: .leading, spacing: 8) {
                            SongCover(song: song).frame(width: side, height: side)
                            if titled {
                                Text(song.meta.title)
                                    .dataLabel(11)
                                    .foregroundStyle(Palette.text)
                                    .lineLimit(1)
                                    .frame(width: side, alignment: .leading)
                            }
                        }
                    }
                }
            }
        }
    }

    /// By family, in the order of `CoverBill.bills`' notes, each family's own song before its versions.
    static func order(_ songs: [Song]) -> [Song] {
        let families = ["river", "el", "lantern", "rails", "road", "stoptime", "crossroads", "triplets", "amp", "duo", "boots", "boogie"]
        return songs.sorted { a, b in
            let fa = families.firstIndex(of: a.meta.art) ?? 99, fb = families.firstIndex(of: b.meta.art) ?? 99
            if fa != fb { return fa < fb }
            if a.meta.title.count != b.meta.title.count { return a.meta.title.count < b.meta.title.count }
            return a.name < b.name
        }
    }
}
#endif
