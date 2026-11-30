import OlaKit
import SwiftUI
import WebKit
import ImageIO

/// Pictures a turn made, drawn right under its answer (OLA-569; which ones: `TurnPictures` in OlaKit):
/// at the column's width at most (never past the picture's own Retina size), at most 520 points tall,
/// its file name under it. A click opens it full size, as View does. One that does not load shows
/// nothing (its row is still there). SVG is drawn as an image, with no scripts and no loads.
struct InlinePictures: View {
  var pick: TurnPictures.Pick
  @Binding var expanded: Bool
  var load: (String) async -> Data?
  var open: (ResultItem) -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: Space.l) {
      ForEach(expanded ? pick.shown + pick.more : pick.shown) { item in InlinePicture(item: item, load: load, open: open) }
      if !pick.more.isEmpty, !expanded {
        // The simpler of the two: the rest join the pictures here (their rows go).
        Button(TurnPictures.moreWords(pick.more.count)) { expanded = true }
          .buttonStyle(.plain).font(OlaFont.sans(Metrics.meta, .medium)).foregroundStyle(Ola.blue)
          .help("Show the other pictures this answer made")
      }
    }
  }
}

struct InlinePicture: View {
  var item: ResultItem
  var load: (String) async -> Data?
  var open: (ResultItem) -> Void
  @State private var loaded: Loaded?
  static let maxHeight: CGFloat = 520

  /// What is drawn, with its size in points, known before anything shows: the picture takes its
  /// place once, at its size (no placeholder that then grows).
  struct Loaded {
    var image: Image?
    var svg: Data?
    var size: CGSize
  }

  var body: some View {
    if let loaded {
      VStack(alignment: .leading, spacing: 6) {
        picture(loaded)
          .clipShape(RoundedRectangle(cornerRadius: 4))
          .overlay(RoundedRectangle(cornerRadius: 4).strokeBorder(Ola.rule, lineWidth: 1))
          .frame(maxWidth: loaded.size.width, maxHeight: min(Self.maxHeight, loaded.size.height), alignment: .leading)
          .contentShape(Rectangle())
          .onTapGesture { open(item) }
          #if os(macOS)
          .help("Open \(item.name) full size")
          .onHover { inside in if inside { NSCursor.pointingHand.push() } else { NSCursor.pop() } }
          #endif
          .accessibilityAddTraits(.isButton)
          .accessibilityLabel("Picture \(item.name). Opens full size.")
        Text(item.target).font(OlaFont.sans(Metrics.meta)).foregroundStyle(Ola.ink3).lineLimit(1).truncationMode(.middle)
          .textSelection(.enabled)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    } else {
      // Nothing until it has loaded, and nothing at all when it cannot.
      Color.clear.frame(height: 0)
        .task(id: item.target) { loaded = await Self.make(item, load: load) }
    }
  }

  @ViewBuilder func picture(_ l: Loaded) -> some View {
    let ratio = l.size.width / max(l.size.height, 1)
    if let image = l.image {
      image.resizable().interpolation(.high).aspectRatio(ratio, contentMode: .fit)
    } else if let svg = l.svg {
      SVGView(svg: svg).aspectRatio(ratio, contentMode: .fit)
    }
  }

  static func make(_ item: ResultItem, load: (String) async -> Data?) async -> Loaded? {
    guard let data = await load(item.target), !data.isEmpty else { return nil }
    if (item.target as NSString).pathExtension.lowercased() == "svg" {
      // The Mac draws SVG as a plain image (Core SVG: no scripts, no loads); the phone has no
      // public SVG image API, so it uses the locked-down web view below.
      if let (img, size) = svgImage(data) { return Loaded(image: img, size: size) }
      #if os(macOS)
      return nil
      #else
      let r = svgRatio(data)
      return Loaded(svg: data, size: CGSize(width: 2000, height: 2000 / r))
      #endif
    }
    guard let (img, size) = image(data) else { return nil }
    return Loaded(image: img, size: size)
  }

  static func svgImage(_ d: Data) -> (Image, CGSize)? {
    #if os(macOS)
    guard let img = NSImage(data: d), img.size.width > 0, img.size.height > 0 else { return nil }
    // An SVG has no pixels: up to the column's width, at its own shape.
    let r = img.size.width / img.size.height
    return (Image(nsImage: img), CGSize(width: 2000, height: 2000 / r))
    #else
    return nil
    #endif
  }

  /// The picture and its size in points: its pixels at Retina density (two to a point), so a small
  /// picture is never blown up past sharp, and a big one is fitted to the column.
  static func image(_ d: Data) -> (Image, CGSize)? {
    guard let src = CGImageSourceCreateWithData(d as CFData, nil), let cg = CGImageSourceCreateImageAtIndex(src, 0, nil),
          cg.width > 0, cg.height > 0 else { return nil }
    let size = CGSize(width: CGFloat(cg.width) / 2, height: CGFloat(cg.height) / 2)
    #if os(macOS)
    guard let img = NSImage(data: d) else { return nil }
    return (Image(nsImage: img), size)
    #else
    guard let img = UIImage(data: d) else { return nil }
    return (Image(uiImage: img), size)
    #endif
  }

  /// Width over height, from the SVG's viewBox (or width and height), else 4:3.
  static func svgRatio(_ d: Data) -> CGFloat {
    let s = String(decoding: d.prefix(4000), as: UTF8.self)
    func nums(_ pattern: String) -> [Double]? {
      guard let re = try? NSRegularExpression(pattern: pattern), let m = re.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)),
            let r = Range(m.range(at: 1), in: s) else { return nil }
      return s[r].split(whereSeparator: { $0 == " " || $0 == "," }).compactMap { Double($0) }
    }
    if let v = nums(#"viewBox\s*=\s*"([^"]+)""#), v.count == 4, v[2] > 0, v[3] > 0 { return v[2] / v[3] }
    if let w = nums(#"\swidth\s*=\s*"([\d.]+)"#)?.first, let h = nums(#"\sheight\s*=\s*"([\d.]+)"#)?.first, w > 0, h > 0 { return w / h }
    return 4.0 / 3.0
  }
}

/// An SVG as a picture: no JavaScript, no loads (a content rule blocks everything but the data URL).
struct SVGView {
  var svg: Data

  @MainActor static func make(_ svg: Data) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.defaultWebpagePreferences.allowsContentJavaScript = false
    config.websiteDataStore = .nonPersistent()
    let web = WKWebView(frame: .zero, configuration: config)
    #if os(macOS)
    web.setValue(false, forKey: "drawsBackground")
    #else
    web.isOpaque = false
    web.backgroundColor = .clear
    web.scrollView.isScrollEnabled = false
    #endif
    let html = "<!doctype html><meta name=viewport content='width=device-width'><style>html,body{margin:0;background:transparent}img{display:block;width:100%;height:100vh;object-fit:contain}</style><img src='data:image/svg+xml;base64,\(svg.base64EncodedString())'>"
    let rules = #"[{"trigger":{"url-filter":".*"},"action":{"type":"block"}},{"trigger":{"url-filter":"^data:"},"action":{"type":"ignore-previous-rules"}}]"#
    WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "ola-svg-only", encodedContentRuleList: rules) { list, _ in
      Task { @MainActor in
        if let list { web.configuration.userContentController.add(list) }
        web.loadHTMLString(html, baseURL: nil)
      }
    }
    return web
  }
}

#if os(macOS)
extension SVGView: NSViewRepresentable {
  func makeNSView(context: Context) -> WKWebView { Self.make(svg) }
  func updateNSView(_ v: WKWebView, context: Context) {}
}
#else
extension SVGView: UIViewRepresentable {
  func makeUIView(context: Context) -> WKWebView { Self.make(svg) }
  func updateUIView(_ v: WKWebView, context: Context) {}
}
#endif
