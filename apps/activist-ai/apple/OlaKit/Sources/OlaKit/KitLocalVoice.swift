import Foundation

// Kit's local voice (OLA-534): the network half of a meeting whose ears and mouth are Kit's voice
// server on the Mac Studio (hilma's apps/venture/voice-local/server.py, at https://kit-voice.tunn3l.sh),
// ported from the talk page's client (src/app/venture/local-voice.ts). Plain HTTP, one whole
// request and answer each, the token in the query string:
//   POST /call                -> {"call": id, "end_silence_ms": 256}
//   POST /call/<id>/audio     body: ~96 ms of 16 kHz mono int16 PCM -> {"events": [...]}
//                             (&k=1 while Kit's voice plays: his turn then needs clearer speech to start)
//   POST /call/<id>/speak     body: one piece of a reply -> 24 kHz mono int16 PCM
//   POST /call/<id>/end
// The server decides when he has finished: a quarter second of quiet and a model that says whether
// the turn sounds complete (longer when it does not). The phone app's LocalKitTransport drives the
// microphone and the speaker around this.
//
// Dec 11, 2026, measured against the paid voice (scripts/venture/voice-latency.mjs and ElevenLabs'
// own numbers): outside Claude's writing the local voice took 2.5 s to the first sound, the paid
// one 0.4 s. Now 0.7 s: the turn ends sooner, the posts are 96 ms instead of 256, and the reply's
// first piece is spoken at its first clause instead of its first full stop.

public enum KitLocalEvent: Equatable, Sendable {
  case speechStarted, speechStopped
  case transcript(String)
}

public enum KitLocalError: Error, Equatable, LocalizedError {
  /// The Studio did not answer at all (asleep, off the network, the tunnel down).
  case unreachable
  /// The call is gone on the server (expired, or the token is no longer good).
  case callGone
  case failed(Int)

  public var errorDescription: String? {
    switch self {
    case .unreachable: "The Mac Studio voice is not answering. Turn off Local voice in Kit to talk with the usual voice."
    case .callGone: "The Mac Studio dropped the call."
    case .failed(let s): "The Mac Studio voice answered \(s)."
    }
  }
}

public struct KitLocalVoice: Sendable {
  public static let sampleRateIn: Double = 16000
  public static let sampleRateOut: Double = 24000
  /// Samples per microphone post: 96 ms (three of the server's 32 ms frames), so a cut-in is seen fast.
  public static let chunk = 1536

  public var url: URL
  public var token: String
  public var urlSession: URLSession

  public init(url: URL, token: String, urlSession: URLSession = .shared) {
    self.url = url; self.token = token; self.urlSession = urlSession
  }

  func request(_ path: String, body: Data? = nil, timeout: TimeInterval, kitSpeaking: Bool = false) -> URLRequest {
    var c = URLComponents(url: url.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
    c.queryItems = [URLQueryItem(name: "t", value: token)] + (kitSpeaking ? [URLQueryItem(name: "k", value: "1")] : [])
    var r = URLRequest(url: c.url!, timeoutInterval: timeout)
    r.httpMethod = "POST"
    r.setValue("text/plain", forHTTPHeaderField: "Content-Type")
    r.httpBody = body
    return r
  }

  func send(_ r: URLRequest) async throws -> Data {
    let data: Data, res: URLResponse
    do { (data, res) = try await urlSession.data(for: r) } catch { throw KitLocalError.unreachable }
    let status = (res as? HTTPURLResponse)?.statusCode ?? 0
    if status == 401 || status == 404 { throw KitLocalError.callGone }
    guard (200..<300).contains(status) else { throw KitLocalError.failed(status) }
    return data
  }

  /// Opens a call; throws `.unreachable` if the Studio does not answer in eight seconds.
  public func open() async throws -> (call: String, endSilenceMs: Int) {
    let d = try await send(request("call", timeout: 8))
    let j = JSON.parse(d) ?? .null
    guard let call = j["call"].string else { throw KitLocalError.failed(200) }
    return (call, j["end_silence_ms"].int ?? 800)
  }

  /// One stretch of microphone (16 kHz mono int16, little-endian) → the events since the last post.
  /// `kitSpeaking`: Kit's voice is playing now, so the server asks for clearer speech before it
  /// calls it his turn (the phone's echo cancelling leaves traces of Kit in the microphone).
  public func audio(_ call: String, _ pcm: Data, kitSpeaking: Bool = false) async throws -> [KitLocalEvent] {
    let d = try await send(request("call/\(call)/audio", body: pcm, timeout: 5, kitSpeaking: kitSpeaking))
    return (JSON.parse(d) ?? .null)["events"].array.compactMap { e in
      switch e["type"].string {
      case "speech_started": .speechStarted
      case "speech_stopped": .speechStopped
      case "transcript": .transcript(e["text"].str)
      default: nil
      }
    }
  }

  /// One piece of a reply → its audio, 24 kHz mono int16, little-endian.
  public func speak(_ call: String, _ sentence: String) async throws -> Data {
    try await send(request("call/\(call)/speak", body: Data(sentence.utf8), timeout: 15))
  }

  public func end(_ call: String) async {
    _ = try? await send(request("call/\(call)/end", timeout: 4))
  }
}

/// Splits a reply into the pieces to speak as it streams in. The first piece ends at the first
/// clause of four words or more (a comma, semicolon, colon or dash), so Kit starts talking before
/// the first full stop is written; after that, whole sentences. A sentence ends at . ! or ? (maybe
/// followed by a closing quote or bracket) and then a space, so "3.5" stays whole.
public struct KitSentences: Sendable {
  var pending = ""
  var first = true
  static let sentence = #"[.!?]["')\]]?\s+"#
  static let clause = #"[,;:]\s+|\s[—–]\s+|[.!?]["')\]]?\s+"#
  public init() {}

  /// Adds text; returns the pieces it completed.
  public mutating func add(_ text: String) -> [String] {
    pending += text
    var out: [String] = []
    while let end = boundary() {
      let s = pending[..<end].trimmingCharacters(in: .whitespacesAndNewlines)
      pending = String(pending[end...])
      if !s.isEmpty { out.append(s); first = false }
    }
    return out
  }

  /// Where the next piece ends: after its punctuation and the spaces that follow.
  private func boundary() -> String.Index? {
    guard first else { return pending.range(of: Self.sentence, options: .regularExpression)?.upperBound }
    var from = pending.startIndex
    while let r = pending.range(of: Self.clause, options: .regularExpression, range: from..<pending.endIndex) {
      let endsSentence = pending[r].contains { ".!?".contains($0) }
      if endsSentence || pending[..<r.upperBound].split(whereSeparator: \.isWhitespace).count >= 4 { return r.upperBound }
      from = r.upperBound
    }
    return nil
  }

  /// The rest, once the reply is complete.
  public mutating func finish() -> String? {
    let s = pending.trimmingCharacters(in: .whitespacesAndNewlines)
    pending = ""
    return s.isEmpty ? nil : s
  }
}

/// What a line he said while Kit was talking, or while Kit's reply was on its way, is. Nov 29, 2026:
/// he waited six seconds, said "Hello?", and that one word threw away the reply that was about to
/// play, twice, and he hung up. A listening sound must not stop Kit, and Kit's own voice coming
/// back through the microphone is not him.
public enum KitCutIn {
  static let listening: Set<String> = ["mm", "hmm", "hm", "mhm", "mmhmm", "uh", "huh", "um", "oh", "ah", "yeah", "yes", "yep", "yup", "ok", "okay", "right", "sure", "got", "it", "i", "see", "cool", "nice", "wow"]
  static let waiting: Set<String> = ["hello", "hey", "hi", "kit", "are", "you", "there"]

  static func words(_ s: String) -> [String] {
    s.lowercased().split { !($0.isLetter || $0.isNumber) }.map(String.init)
  }

  /// Does Kit stop for it? `kitSaying` is what Kit has said aloud in this reply so far, and
  /// `secondsLeft` how much of the reply is still to be played: in its last second a "yes" or
  /// "okay" is an answer, not a listening sound. `waiting`: Kit has not started to speak yet.
  public static func stops(_ heard: String, kitSaying: String, secondsLeft: Double, waiting: Bool = false) -> Bool {
    let w = words(heard)
    guard !w.isEmpty else { return false }
    // Kit's own words, heard back.
    if w.count >= 2, words(kitSaying).joined(separator: " ").contains(w.joined(separator: " ")) { return false }
    guard w.count <= 3 else { return true }
    if waiting { return !w.allSatisfy { listening.contains($0) || Self.waiting.contains($0) } }
    return secondsLeft <= 1 || !w.allSatisfy(listening.contains)
  }
}
