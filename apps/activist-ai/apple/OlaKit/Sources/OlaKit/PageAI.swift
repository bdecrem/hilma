import Foundation

/// The answer to a page's `ola/ai/` call in the apps' page view (README "AI in pages Ola builds"):
/// a status, a JSON body (`{text}`, or `{error, message}` with a sentence the page shows as it is)
/// and Retry-After when the app server sent one.
public struct PageAIReply: Sendable, Equatable {
  public let status: Int
  public let body: Data
  public let retryAfter: String?

  public init(status: Int, body: Data, retryAfter: String? = nil) {
    self.status = status
    self.body = body
    self.retryAfter = retryAfter
  }

  static func refusal(_ status: Int, _ error: String, _ message: String, retryAfter: String? = nil) -> PageAIReply {
    let j: JSON = ["error": .string(error), "message": .string(message)]
    return PageAIReply(status: status, body: j.data, retryAfter: retryAfter)
  }

  /// The app server could not be reached: the page hears it as busy, in the web's own words.
  public static let failed = refusal(503, "busy", "The AI could not answer just now. Try again in a minute.", retryAfter: "30")

  /// A project on this Mac (not in Ola's cloud): its pages have no AI, said plainly, never a hang.
  public static let notHere = refusal(501, "not_here", "AI in this page works when the project is in Ola’s cloud. This project is on this Mac.")

  /// What the page sent that is not a call: anything but a POST.
  public static let badMethod = refusal(405, "bad_request", "The page sent a request the AI cannot read.")

  /// Web search in a page (Dec 9, the app server's pagesearch.mjs): the same refusals in its own words.
  public static let searchFailed = refusal(503, "busy", "The search could not be done just now. Try again in a minute.", retryAfter: "30")
  public static let searchNotHere = refusal(501, "not_here", "Web search in this page works when the project is in Ola’s cloud. This project is on this Mac.")
  public static let searchBadMethod = refusal(405, "bad_request", "The page sent a search that cannot be read.")

  /// True for a page's AI address: "ola/ai" as the path's last two parts, a trailing slash too
  /// (the app server's isAiPath).
  public static func isAIPath(_ path: String) -> Bool { ends(path, "ola/ai") }

  /// True for a page's web search address, "ola/search" the same way (the app server's isSearchPath).
  public static func isSearchPath(_ path: String) -> Bool { ends(path, "ola/search") }

  static func ends(_ path: String, _ tail: String) -> Bool {
    let p = path.hasSuffix("/") ? String(path.dropLast()) : path
    return p == tail || p.hasSuffix("/" + tail)
  }
}
