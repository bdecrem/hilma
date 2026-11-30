import Foundation
import CoreGraphics
import CoreText
import ImageIO

/// Made-up conversations with charts Ola drew (OLA-569): the pictures shown inline under the answer.
/// Every number here is invented.
extension Fixture {
  static let trustAnswer = """
  **Trust in local government rises with age.** On the survey's 1 to 5 scale, people aged 18 to 29 \
  average 2.1 and people 75 and over 3.8; each older group trusts a little more than the one before.

  The chart is in `charts/trust-by-age.png` (and `.svg` for pages), with the numbers it drew in \
  `charts/trust-by-age.csv`. 412 people answered the question; 9 left it blank and are not counted.
  """

  static func trustTurn() -> Turn {
    var t = Turn(id: "p1", request: "Chart how trust in local government differs by age group", at: t(0), status: .done, steps: [
      Step(id: "q1", tool: "read", words: Words(icon: .read, verb: "Read", object: "survey.csv"), result: "422 lines", status: .done, started: t(2), ended: t(3)),
      Step(id: "q2", tool: "shell", words: Words(icon: .run, verb: "Ran", object: "chart.py"), result: "chart check passed", status: .done, input: "python3 /opt/ola/skills/chart/scripts/chart.py draw --csv trust.csv --x age --y trust --kind bar --out charts/trust-by-age", output: "chart check passed: trust-by-age.png, .svg, .csv and .json agree (5 rows, 1 series).", started: t(20), ended: t(26)),
    ], answer: "[[ola:react done]]\n" + trustAnswer, ended: t(40))
    // The project's record: a shell command made them (and Ola's own look at the chart, never shown).
    t.changed = ["charts/trust-by-age.png", "charts/trust-by-age.svg", "charts/trust-by-age.csv", "charts/trust-by-age.json", ".shots/check-trust.png"]
    return t
  }

  static let cities = ["Oakland", "Fresno", "Stockton", "Modesto", "Merced"]

  static func perCityTurn() -> Turn {
    var t = Turn(id: "p2", request: "Now one small chart per city, same question.", at: t(120), status: .done, steps: [
      Step(id: "q3", tool: "shell", words: Words(icon: .run, verb: "Ran", object: "chart.py"), result: "5 charts", status: .done, input: "for c in oakland fresno stockton modesto merced; do python3 /opt/ola/skills/chart/scripts/chart.py draw ...; done", output: "chart check passed (5 charts)", started: t(130), ended: t(150)),
    ], answer: "[[ola:react done]]\nThe pattern holds in every city. **Oakland** is the tallest chart because I kept all five age groups there; the others merge 60 and over.", ended: t(160))
    t.changed = cities.map { "charts/trust-\($0.lowercased()).png" }
    return t
  }

  static var trustFiles: [String: Data] {
    var d: [String: Data] = [
      "charts/trust-by-age.png": barChartPNG(title: "Trust in local government by age group", labels: ["18-29", "30-44", "45-59", "60-74", "75+"], values: [2.1, 2.7, 3.2, 3.5, 3.8], width: 800, height: 460),
      ".shots/check-trust.png": barChartPNG(title: "Ola's own look", labels: ["x"], values: [1], width: 200, height: 120),
    ]
    for (i, c) in cities.enumerated() {
      // Oakland's is tall (taller than the column allows), the others wide.
      let tall = i == 0
      d["charts/trust-\(c.lowercased()).png"] = barChartPNG(title: c, labels: tall ? ["18-29", "30-44", "45-59", "60-74", "75+"] : ["18-29", "30-59", "60+"], values: tall ? [2.0, 2.5, 3.0, 3.4, 3.9] : [2.2 + Double(i) * 0.1, 2.9, 3.6 - Double(i) * 0.05], width: tall ? 420 : 560, height: tall ? 900 : 300)
    }
    return d
  }

  /// One finished answer with a chart.
  public static var pictures: Fixture {
    var f = main
    f.conversations["s1"] = Conversation(sessionID: "s1", directory: dir, turns: [trustTurn()])
    f.running = []
    f.fileData = trustFiles
    return f
  }

  /// A second answer with five charts: three show, "and 2 more pictures".
  public static var picturesMore: Fixture {
    var f = pictures
    f.conversations["s1"] = Conversation(sessionID: "s1", directory: dir, turns: [trustTurn(), perCityTurn()])
    return f
  }

  /// The cloud: no record of who changed what, so the chart is found by when it last changed in the
  /// project's file list (the person's upload, survey.csv, is not in that list).
  public static var picturesCloud: Fixture {
    var f = pictures
    var turn = trustTurn()
    turn.changed = nil
    f.conversations["s1"] = Conversation(sessionID: "s1", directory: dir, turns: [turn])
    f.fileTimes = ["charts/trust-by-age.png": t(25), "charts/trust-by-age.svg": t(25), "charts/trust-by-age.csv": t(24), "old-chart.png": t(-5_000)]
    return f
  }

  /// A bar chart with its title, axis and value labels, drawn with Core Graphics at twice the point
  /// size (a Retina picture), as PNG.
  static func barChartPNG(title: String, labels: [String], values: [Double], width: Int, height: Int) -> Data {
    let scale = 2
    let w = width * scale, h = height * scale
    guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return Data() }
    ctx.scaleBy(x: CGFloat(scale), y: CGFloat(scale))
    let W = CGFloat(width), H = CGFloat(height)
    ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: W, height: H))
    let ink = CGColor(red: 0.13, green: 0.13, blue: 0.15, alpha: 1)
    let quiet = CGColor(red: 0.42, green: 0.42, blue: 0.45, alpha: 1)
    func text(_ s: String, _ size: CGFloat, _ color: CGColor, at p: CGPoint, center: Bool = false, bold: Bool = false) {
      let font = CTFontCreateWithName((bold ? "Helvetica-Bold" : "Helvetica") as CFString, size, nil)
      let attr = NSAttributedString(string: s, attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font, NSAttributedString.Key(kCTForegroundColorAttributeName as String): color])
      let line = CTLineCreateWithAttributedString(attr)
      let width = CTLineGetTypographicBounds(line, nil, nil, nil)
      ctx.textPosition = CGPoint(x: center ? p.x - CGFloat(width) / 2 : p.x, y: p.y)
      CTLineDraw(line, ctx)
    }
    // y goes up: the plot from 56 above the bottom to 64 under the top.
    let left: CGFloat = 52, right: CGFloat = 20, bottom: CGFloat = 56, top: CGFloat = 64
    let plotW = W - left - right, plotH = H - bottom - top
    let ymax = 5.0
    text(title, 18, ink, at: CGPoint(x: left - 30, y: H - 34), bold: true)
    ctx.setStrokeColor(CGColor(red: 0.88, green: 0.88, blue: 0.9, alpha: 1))
    ctx.setLineWidth(1)
    for k in 0...5 {
      let y = bottom + plotH * CGFloat(Double(k) / ymax)
      ctx.move(to: CGPoint(x: left, y: y)); ctx.addLine(to: CGPoint(x: W - right, y: y)); ctx.strokePath()
      text("\(k)", 12, quiet, at: CGPoint(x: left - 16, y: y - 4))
    }
    let slot = plotW / CGFloat(labels.count)
    for (i, v) in values.enumerated() {
      let x = left + slot * CGFloat(i) + slot * 0.19
      let bh = plotH * CGFloat(v / ymax)
      ctx.setFillColor(CGColor(red: 0.24, green: 0.35, blue: 0.60, alpha: 1))
      ctx.fill(CGRect(x: x, y: bottom, width: slot * 0.62, height: bh))
      text(String(format: "%.1f", v), 13, ink, at: CGPoint(x: x + slot * 0.31, y: bottom + bh + 6), center: true)
      text(labels[i], 13, ink, at: CGPoint(x: x + slot * 0.31, y: bottom - 20), center: true)
    }
    text("Average trust, 1 (none) to 5 (complete). Made-up survey of 412 people.", 11, quiet, at: CGPoint(x: left - 30, y: 12))
    guard let img = ctx.makeImage() else { return Data() }
    let out = NSMutableData()
    guard let dest = CGImageDestinationCreateWithData(out, "public.png" as CFString, 1, nil) else { return Data() }
    CGImageDestinationAddImage(dest, img, nil)
    CGImageDestinationFinalize(dest)
    return out as Data
  }
}
