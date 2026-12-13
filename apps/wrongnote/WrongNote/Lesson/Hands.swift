import SwiftUI

/// The hand under a scale lesson: the Wrong Note hand (`PianoHand`), on one contract: `down` is
/// filled `signal` (and `lit`, an intro's whole-hand pose), `next` is outlined `cue`, `tuck`
/// folds the thumb in under the palm, `right` mirrors the drawing for the left hand. The seven
/// older drawings and the Settings picker for them are gone (Bart, 2026-12-13: "get rid of all
/// the hand animations in Settings EXCEPT Wrong Note"); a stored choice of one of them ("hand"
/// in the defaults) is no longer read.

enum HandTone { case on, cue, rest }

/// A right (or left) hand from above, fingers up, in a 240 × 200 box scaled to fit, every finger
/// with its number. Under 130 pt wide it draws the heavier line of the small files.
struct HandView: View {
    var down: Int?
    /// Fingers filled `signal` besides `down` (an intro lights every finger the run uses).
    var lit: Set<Int> = []
    var next: Int?
    var tuck = false
    var right = true

    /// The fingertips of the first drawing, which the Show me stage still aims at
    /// (`DemoStage.tip`): (center x, top y, width), thumb to pinky by number. Fingers end at
    /// `fingerBottom`; the thumb is `thumbLength` long from `thumbBase`.
    static let fingers: [(x: CGFloat, top: CGFloat, w: CGFloat)] = [
        (0, 0, 0),
        (86, 72, 40),
        (92, 22, 38),
        (134, 6, 38),
        (175, 20, 36),
        (212, 52, 32),
    ]
    static let fingerBottom: CGFloat = 132
    static let thumbBase = CGPoint(x: 86, y: 164)
    static let thumbLength: CGFloat = 92

    func tone(_ f: Int) -> HandTone {
        down == f || lit.contains(f) ? .on : next == f ? .cue : .rest
    }

    var body: some View {
        GeometryReader { g in
            let s = min(g.size.width / 240, g.size.height / 200)
            PianoHand(tone: tone, tuck: tuck, right: right, heavy: s * 240 < 130)
                .frame(width: 240, height: 200)
                .scaleEffect(s)
                .frame(width: g.size.width, height: g.size.height)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    private var spoken: String {
        var parts: [String] = []
        if let down { parts.append("\(LessonState.Run.fingerWord(down)) down") }
        if !lit.isEmpty { parts.append(lit.sorted().map { LessonState.Run.fingerWord($0).lowercased() }.joined(separator: ", ")) }
        if let next { parts.append("\(LessonState.Run.fingerWord(next).lowercased()) next") }
        if tuck { parts.append("thumb tucks under") }
        return (right ? "Right hand" : "Left hand") + (parts.isEmpty ? "" : ": " + parts.joined(separator: ", "))
    }
}
