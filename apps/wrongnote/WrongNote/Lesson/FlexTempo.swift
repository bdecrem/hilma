import Foundation

/// Flex, the switch by the tempo knob (Bart, 2026-12-10: "it slows down automatically below the
/// 100% speed if i make a bunch of mistakes, and starts speeding up again if i do better"). Off
/// unless turned on (on by default in a goal song not passed yet, `GoalRun`; it does nothing with the knob over full speed). The band gives
/// a fifth of full speed on the sixth mistake in the last sixteen notes, never under 60% (or
/// the knob's bottom), and comes back a tenth after sixteen right in a row, or four bars of
/// nothing but right notes where the part is sparser than that, never over full speed. Those
/// are twice the first build's steps and twice its patience (Bart, the same day, after playing
/// it on Roosevelt Road: "make the leaps twice as big", "jumps are twice as sticky: don't jump
/// down or up as fast - take twice as long"). Full speed is the tempo that counts: the step's
/// in a lesson, the song's on the Stage. Nothing played while the band is under it counts (the
/// lesson's chorus, the Stage's run), so "at full speed" stays true of everything that passes.
/// The hosts turn the band one step a bar at most (a change lands on the next downbeat).
///
/// A mistake is a note that went by unplayed or a wrong key; a right key a little early or
/// late is not one. A chord is one note here, a mistake when any of its keys was.
struct FlexTempo {
    static let window = 16
    static let mistakes = 6
    static let floor = 0.6
    static let ease = 0.20
    static let climb = 0.10
    /// Bars of nothing but right notes that bring the band back where a part has fewer than
    /// `window` notes in them.
    static let cleanBars = 4

    /// The last notes, oldest first: where each sat (so a chord's keys land on one entry) and
    /// whether it was played right.
    private var recent: [(onset: Int, ok: Bool)] = []
    /// Right notes in a row since the last mistake or turn, and the tick of the first.
    private var streak: (count: Int, from: Int)?

    mutating func reset() {
        recent = []
        streak = nil
    }

    /// A note went by at `onset`: its tick in the song or the lesson, the same for the keys of
    /// one chord (a wrong key that belongs to no note: any number of its own). The tempo to
    /// turn the band to when this one tips it, from `tempo` (where the band is), with `top` the
    /// full speed, `bottom` the lowest the knob goes and `bar` the ticks in a bar.
    mutating func note(ok: Bool, onset: Int, tempo: Int, top: Int, bottom: Int, bar: Int) -> Int? {
        if let i = recent.lastIndex(where: { $0.onset == onset }) {
            // Another key of the same chord: a mistake on any of them makes it one.
            guard recent[i].ok, !ok else { return nil }
            recent[i].ok = false
        } else {
            recent.append((onset, ok))
            if recent.count > Self.window { recent.removeFirst(recent.count - Self.window) }
            if ok { streak = ((streak?.count ?? 0) + 1, streak?.from ?? onset) }
        }
        if !ok {
            streak = nil
            guard recent.filter({ !$0.ok }).count >= Self.mistakes else { return nil }
            recent = []
            let low = max(bottom, Int((Double(top) * Self.floor).rounded()))
            let next = max(low, tempo - max(3, Int((Double(top) * Self.ease).rounded())))
            return next < tempo ? next : nil
        }
        if let s = streak, s.count >= Self.window || (s.count >= 2 && onset - s.from >= Self.cleanBars * bar) {
            reset()
            let next = min(top, tempo + max(2, Int((Double(top) * Self.climb).rounded())))
            return next > tempo ? next : nil
        }
        return nil
    }
}
