#if os(iOS)
import AVFoundation
#endif
import OlaKit
import SwiftUI
import UniformTypeIdentifiers
import WebKit

// A page the agent built, shown from where it lives. A model wrote the page, so it is untrusted:
// it may run its own JavaScript, and it can load files from the project folder through the
// `ola-page` scheme, and nothing else. No http, https, websockets, file URLs or other schemes:
// a content rule blocks every load that is not ola-page, and navigation away is refused. The one call
// that leaves: a POST to `ola/ai/` (or `ola/search/`) beside the page, which the handler passes to the app server for a
// cloud project (AI in pages Ola builds); a project on this Mac gets a plain refusal.

enum PageScheme {
  static let scheme = "ola-page"

  static func url(for path: String) -> URL {
    let encoded = path.split(separator: "/").map { $0.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? String($0) }.joined(separator: "/")
    return URL(string: "\(scheme)://project/\(encoded)")!
  }

  /// Everything that is not ola-page is blocked, before WebKit makes the request.
  static let rules = """
  [{"trigger":{"url-filter":".*"},"action":{"type":"block"}},
   {"trigger":{"url-filter":"^ola-page://project/"},"action":{"type":"ignore-previous-rules"}}]
  """

  @MainActor
  static func makeWebView(store: OlaStore, path: String) -> WKWebView {
    let config = WKWebViewConfiguration()
    let handler = Handler(store: store)
    config.setURLSchemeHandler(handler, forURLScheme: scheme)
    config.websiteDataStore = .nonPersistent()
    config.defaultWebpagePreferences.allowsContentJavaScript = true
    // Sound in a page Ola made (OLA-459; Bart, Nov 25: a drum machine "sounds good" on the desktop, "no
    // sound on iphone"). Two causes, both ours to remove: a page that starts its sound on finger-down is
    // refused by iOS, which counts only finger-up as a person's say-so (the Mac counts mouse-down); and an
    // app that never says it plays audio is muted by the phone's silent switch.
    config.mediaTypesRequiringUserActionForPlayback = []
    #if os(iOS)
    config.allowsInlineMediaPlayback = true
    try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
    try? AVAudioSession.sharedInstance().setActive(true)
    #endif
    let web = WKWebView(frame: .zero, configuration: config)
    web.navigationDelegate = handler
    objc_setAssociatedObject(web, &handlerKey, handler, .OBJC_ASSOCIATION_RETAIN)
    WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "ola-page-only", encodedContentRuleList: rules) { list, _ in
      Task { @MainActor in
        if let list { web.configuration.userContentController.add(list) }
        // Load only once the rules are in force.
        web.load(URLRequest(url: url(for: path)))
        #if DEBUG
        debugPress(web)
        #endif
      }
    }
    return web
  }

  nonisolated(unsafe) static var handlerKey = 0

  #if DEBUG
  /// `-OlaPagePress <selector> <result selector>` (checks only; the simulator has no tap): once the
  /// page has loaded, the first element is clicked, and the second's text is logged with the seconds
  /// it took, as soon as it has any (`OLA-PAGE-PRESS` in the log).
  @MainActor
  static func debugPress(_ web: WKWebView) {
    let a = ProcessInfo.processInfo.arguments
    guard let i = a.firstIndex(of: "-OlaPagePress"), i + 2 < a.count else { return }
    let sel = a[i + 1], out = a[i + 2]
    func js(_ s: String) -> String { String(data: try! JSONSerialization.data(withJSONObject: [s], options: .fragmentsAllowed), encoding: .utf8)!.dropFirst().dropLast().description }
    Task { @MainActor in
      for _ in 0..<60 {
        try? await Task.sleep(nanoseconds: 500_000_000)
        if (try? await web.evaluateJavaScript("!!document.querySelector(\(js(sel)))")) as? Bool == true { break }
      }
      let t0 = Date()
      _ = try? await web.evaluateJavaScript("document.querySelector(\(js(sel))).click(); 1")
      NSLog("OLA-PAGE-PRESS clicked %@", sel)
      for _ in 0..<400 {
        try? await Task.sleep(nanoseconds: 500_000_000)
        let text = (try? await web.evaluateJavaScript("(document.querySelector(\(js(out)))||{}).textContent||''")) as? String ?? ""
        if !text.isEmpty {
          NSLog("OLA-PAGE-PRESS after %.1f s: %@", Date().timeIntervalSince(t0), text)
          return
        }
      }
      NSLog("OLA-PAGE-PRESS nothing after 200 s")
    }
  }
  #endif

  final class Handler: NSObject, WKURLSchemeHandler, WKNavigationDelegate {
    let store: OlaStore
    private var stopped = Set<ObjectIdentifier>()
    init(store: OlaStore) { self.store = store }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
      guard let url = task.request.url, url.host == "project" else {
        task.didFailWithError(URLError(.unsupportedURL))
        return
      }
      let path = (url.path.removingPercentEncoding ?? url.path).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
      let id = ObjectIdentifier(task)
      // AI in a page Ola built (README "AI in pages Ola builds"): the page's POST to ola/ai/ beside
      // itself goes to the app server as this device, for this project, and the answer comes back as
      // the web's does. Nothing else leaves the project's files.
      // Its web search, ola/search/, the same way (Dec 9, pagesearch.mjs).
      let search = PageAIReply.isSearchPath(path)
      if search || PageAIReply.isAIPath(path) {
        let method = task.request.httpMethod ?? "GET"
        let body = task.request.httpBody ?? Self.drain(task.request.httpBodyStream)
        Task { @MainActor in
          let reply = method == "POST" ? await store.pageAI(body, search: search) : (search ? .searchBadMethod : .badMethod)
          guard !stopped.contains(id) else { return }
          var headers = ["Content-Type": "application/json; charset=utf-8", "Content-Length": String(reply.body.count), "Cache-Control": "no-store"]
          if let r = reply.retryAfter { headers["Retry-After"] = r }
          task.didReceive(HTTPURLResponse(url: url, statusCode: reply.status, httpVersion: "HTTP/1.1", headerFields: headers)!)
          task.didReceive(reply.body)
          task.didFinish()
        }
        return
      }
      Task { @MainActor in
        let result: Result<Data, Error>
        do { result = .success(try await store.read(path.isEmpty ? "index.html" : path)) } catch { result = .failure(error) }
        guard !stopped.contains(id) else { return }
        switch result {
        case .success(let data):
          let ext = (path as NSString).pathExtension
          let type = UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
          let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-store"]
          task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
          task.didReceive(data)
          task.didFinish()
        case .failure:
          let body = Data("Not found in the project: \(path)".utf8)
          task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/plain"])!)
          task.didReceive(body)
          task.didFinish()
        }
      }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
      stopped.insert(ObjectIdentifier(task))
    }

    /// A body WebKit hands over as a stream, read whole (at most 64 KiB and a byte: the app server
    /// refuses anything larger as too long).
    static func drain(_ stream: InputStream?) -> Data {
      guard let stream else { return Data() }
      stream.open()
      defer { stream.close() }
      var out = Data()
      var buf = [UInt8](repeating: 0, count: 16 * 1024)
      while out.count <= 64 * 1024 {
        let n = stream.read(&buf, maxLength: buf.count)
        if n <= 0 { break }
        out.append(buf, count: n)
      }
      return out
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
      action.request.url?.scheme == PageScheme.scheme ? .allow : .cancel
    }
  }
}

#if os(macOS)
struct PageView: NSViewRepresentable {
  var store: OlaStore
  var path: String
  func makeNSView(context: Context) -> WKWebView { PageScheme.makeWebView(store: store, path: path) }
  func updateNSView(_ nsView: WKWebView, context: Context) {}
}

struct PageWindow: View {
  var store: OlaStore
  var path: String
  var body: some View {
    PageView(store: store, path: path)
      .navigationTitle((path as NSString).lastPathComponent)
      .navigationSubtitle("From the project: \(path)")
  }
}
#else
struct PageView: UIViewRepresentable {
  var store: OlaStore
  var path: String
  func makeUIView(context: Context) -> WKWebView { PageScheme.makeWebView(store: store, path: path) }
  func updateUIView(_ uiView: WKWebView, context: Context) {}
}
#endif
