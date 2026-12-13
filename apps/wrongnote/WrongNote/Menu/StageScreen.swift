import SwiftUI

/// Stage: the set list. Every song open: a cover, the style, key, tempo and length, the
/// part and the level you take it at, your best, Play. The band on the menu keeps playing
/// until a song starts.
struct StageScreen: View {
    let app: AppModel
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.offscreen) private var offscreen
    /// The debug offscreen picture only (`DebugHooks.offscreenShotIfRequested`): never in a
    /// release build, where the Songs list always scrolls.
    private var unscrolled: Bool {
        #if DEBUG
        offscreen
        #else
        false
        #endif
    }
    @State private var board: Song?
    /// `-AllTracks 1` opens the card at launch (the screenshots).
    @State private var allTracks = UserDefaults.standard.bool(forKey: "AllTracks")
    /// The tracks pinned until the player changes them (the four blues tracks and the two Delta
    /// ones, Bart 2026-11-01); the rest go under "All tracks". The player's own set is
    /// `AppModel.pinnedSongs` (2026-11-07: the pin on a card, or its context menu).
    /// Since the vibes (2026-11-10) the default set carries electronic tracks too, so either
    /// vibe opens on a stage with something on it.
    static let bluesPins = Array(Song.catalog.prefix(6))
    static let electronicPins: [String] = []
    /// The two 1920s records (2026-12-10), pinned on the blues stage after the six.
    static let recordPins = ["song-texas-moaner", "song-dipper-mouth"]
    static let defaultPins = bluesPins + recordPins + electronicPins
    /// Tracks that joined the default set after players had sets of their own, and when: a
    /// stored set older than the date gets the track too (it had no say about it), one changed
    /// since is as the player set it. The electronic defaults joined with the vibes; a new
    /// track that should open pinned goes here with the day it shipped.
    /// Gezeiten shipped at 11:29 PT on 2026-11-10 (eef25ff), after sets changed that day. The
    /// date has to be the real ship time, never later: a set changed before it gets the track
    /// back on every read, so an unpin made before a future date never sticks.
    static let gezeitenShipped = ISO8601DateFormatter().date(from: "2026-11-10T19:29:29Z")!
    /// Gegenlicht, the same day, once it was built (a time before the build that shipped it).
    static let gegenlichtShipped = ISO8601DateFormatter().date(from: "2026-11-10T21:16:03Z")!
    /// Restlicht, later the same day, on the MacBook Air (again a time before its build).
    static let restlichtShipped = ISO8601DateFormatter().date(from: "2026-11-11T02:37:12Z")!
    /// Streulicht, with it.
    static let streulichtShipped = ISO8601DateFormatter().date(from: "2026-11-11T02:57:24Z")!
    /// Irrlicht, that evening.
    static let irrlichtShipped = ISO8601DateFormatter().date(from: "2026-11-11T04:16:53Z")!
    static let joinedLater: [(song: String, at: Date)] = electronicPins.map {
        ($0, $0 == "song-gezeiten" ? gezeitenShipped : $0 == "song-gegenlicht" ? gegenlichtShipped
            : $0 == "song-restlicht" ? restlichtShipped : $0 == "song-streulicht" ? streulichtShipped
            : $0 == "song-irrlicht" ? irrlichtShipped : Vibe.pinsEpoch)
    } + recordPins.map { ($0, recordsShipped) }
    /// The records, 0.1 (148) (a time before its build).
    static let recordsShipped = ISO8601DateFormatter().date(from: "2026-12-11T01:40:00Z")!
    /// The other vibe's pinned tracks, open under their header. Stored: once opened they stay
    /// open, on either vibe and across launches, until the player closes them (Bart, 2026-11-10).
    @AppStorage("stageOtherOpen") private var otherOpen = false
    /// The line under the stage after a pin or an unpin, with Undo, for a few seconds.
    @State private var toast: PinToast?

    /// "Ten" for 10: the count of songs, in words up to twenty.
    static func spelled(_ n: Int) -> String {
        let words = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
                     "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty"]
        return n < words.count ? words[n] : String(n)
    }

    var body: some View {
        let compact = sizeClass == .compact
        // The pinned tracks and the player's own versions of them (a version unpinned on its own
        // card goes under All tracks); the rest under All tracks.
        // By genre (2026-11-10): the pinned tracks of the vibe that's on are the set; the other
        // vibe's pinned tracks sit under a disclosure header below them.
        let vibe = app.vibe
        let pinned = app.songs.filter { app.isPinned($0) }
        let featured = pinned.filter { $0.genre == vibe }
        let others = pinned.filter { $0.genre != vibe }
        // All tracks: the vibe's own first, each group in set-list order.
        let unpinned = app.songs.filter { !app.isPinned($0) }
        let rest = unpinned.filter { $0.genre == vibe } + unpinned.filter { $0.genre != vibe }
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 16) {
                Text("Songs")
                    .font(.display(compact ? 40 : 52))
                    .textCase(.uppercase)
                    .foregroundStyle(Palette.text)
                StaffLines()
                    .frame(maxWidth: .infinity)
                EmptyView()
                AskButton(size: compact ? 34 : 36)
                TransportButton(symbol: "gearshape", lit: false, size: compact ? 34 : 36, label: "Settings") {
                    app.route = .settings
                }
            }
            .padding(.top, compact ? 8 : 24)

            ScrollViewReader { proxy in
            // The list scrolls. Only in a debug build's offscreen picture (`-OffscreenShot`),
            // where ImageRenderer draws a ScrollView blank, is it set unscrolled and cut at the
            // bottom (`unscrolled`, false in a release build).
            let list =
                VStack(alignment: .leading, spacing: 12) {
                    Text("\(Self.spelled(app.bundledSongs.count)) songs, all yours from the start. Take the chords or the melody, pick a level, and play with the band. Flex slows the band when you miss notes.")
                        .bodyText(compact ? 14 : 16)
                        .foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, compact ? 16 : 24)
                    // The set: the four blues tracks in full, each with the player's own versions
                    // under it. The rest sit under a small "All tracks" card at the bottom, open
                    // on a tap (Bart, 2026-11-01).
                    ForEach(featured, id: \.name) { song in
                        SongCard(app: app, song: song, compact: compact, onPin: pinAction(song)) { board = song }
                            .id(song.name)
                    }
                    if featured.isEmpty {
                        Text(pinned.isEmpty ? "Nothing pinned. Pin a track under All tracks to keep it up here."
                             : "No \(vibe.title.lowercased()) tracks pinned. Pin one under All tracks to keep it up here.")
                            .bodyText(compact ? 13 : 14)
                            .foregroundStyle(Palette.muted)
                            .padding(.vertical, 6)
                    }
                    if !others.isEmpty {
                        GenreHeader(vibe: vibe.other, count: others.filter { $0.mod == nil }.count, names: others.map(\.meta.title), open: $otherOpen, compact: compact)
                            .id("other")
                        if otherOpen {
                            ForEach(others, id: \.name) { song in
                                SongCard(app: app, song: song, compact: compact, onPin: pinAction(song)) { board = song }
                                    .id(song.name)
                            }
                        }
                    }
                    if !rest.isEmpty {
                        AllTracksCard(count: rest.count, names: rest.map(\.meta.title), open: $allTracks, compact: compact)
                            .id("all")
                        if allTracks || featured.isEmpty {
                            ForEach(rest, id: \.name) { song in
                                SongCard(app: app, song: song, compact: compact, onPin: pinAction(song)) { board = song }
                                    .id(song.name)
                            }
                        }
                    }
                }
                .padding(.bottom, 16)
            Group {
                if unscrolled {
                    list.frame(minHeight: 0, maxHeight: .infinity, alignment: .top).clipped()
                } else {
                    ScrollView { list }
                        .scrollBounceBehavior(.basedOnSize)
                }
            }
            .onAppear {
                // `-ScrollTo all` lands on the All tracks card, `-ScrollTo <song name>` on that
                // card (the screenshots).
                if let to = UserDefaults.standard.string(forKey: "ScrollTo") { proxy.scrollTo(to, anchor: .top) }
            }
            }

            Spacer(minLength: 12)
            if let toast {
                PinToastView(toast: toast, compact: compact) { undo(toast) }
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .padding(.bottom, 10)
            }
            if let player = app.player {
                NowPlayingStrip(player: player)
            }
            TabBar(app: app)
                .padding(.top, 10)
                .padding(.bottom, compact ? 4 : 20)
        }
        .padding(.horizontal, compact ? 16 : 40)
        .frame(maxWidth: compact ? .infinity : 820, alignment: .leading)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.ground.ignoresSafeArea())
        .sheet(item: $board) { song in
            BoardSheet(app: app, song: song)
        }
        #if DEBUG
        // `-PinTap <song>` taps that card's pin a second in (screenshots of the toast).
        .task {
            guard let name = UserDefaults.standard.string(forKey: "PinTap"), let song = app.songs.first(where: { $0.name == name }) else { return }
            try? await Task.sleep(for: .seconds(1))
            pinAction(song)?(!app.isPinned(song))
        }
        #endif
        .task(id: toast?.id) {
            guard toast != nil else { return }
            try? await Task.sleep(for: .seconds(4))
            withAnimation(.easeOut(duration: 0.2)) { toast = nil }
        }
    }

    /// A card's pin: a bundled song in the set, a mod on its own (it follows its song until then).
    private func pinAction(_ song: Song) -> ((Bool) -> Void)? {
        { on in
            withAnimation(.easeInOut(duration: 0.25)) {
                app.setPinned(song, on)
                toast = PinToast(song: song.name, title: song.meta.title, pinned: on)
            }
        }
    }

    private func undo(_ t: PinToast) {
        guard let song = app.songs.first(where: { $0.name == t.song }) else { return }
        withAnimation(.easeInOut(duration: 0.25)) {
            app.setPinned(song, !t.pinned)
            toast = nil
        }
    }
}

/// What a pin or an unpin just did, for the line under the stage.
struct PinToast: Equatable {
    let id = UUID()
    let song: String
    let title: String
    let pinned: Bool
}

/// "Slow Burn moved to All tracks · Undo": one quiet line, gone after a few seconds.
struct PinToastView: View {
    let toast: PinToast
    let compact: Bool
    let undo: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: toast.pinned ? "pin.fill" : "pin.slash")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(toast.pinned ? Palette.signal : Palette.muted)
            Text(toast.pinned ? "\(toast.title) is pinned" : "\(toast.title) moved to All tracks")
                .bodyText(compact ? 13 : 14)
                .foregroundStyle(Palette.text)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Spacer(minLength: 8)
            Button("Undo", action: undo)
                .dataLabel(11, weight: .semibold)
                .foregroundStyle(Palette.signal)
                .buttonStyle(.plain)
        }
        .padding(.horizontal, 14)
        .frame(height: 40)
        .background(RoundedRectangle(cornerRadius: Radius.card).fill(Palette.panel))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Palette.line, lineWidth: 1))
    }
}

/// The pin in a card's corner: filled when the track is pinned to the stage, an outline when it
/// sits under All tracks. Quiet until hovered (Mac) or pressed.
struct PinButton: View {
    let pinned: Bool
    let title: String
    let action: () -> Void
    @State private var hover = false

    var body: some View {
        Button(action: action) {
            Image(systemName: pinned ? "pin.fill" : "pin")
                .font(.system(size: 13, weight: .semibold))
                .rotationEffect(.degrees(45))
                .foregroundStyle(hover ? Palette.text : pinned ? Palette.muted : Palette.muted.opacity(0.7))
                .frame(width: 30, height: 30)
                .background(RoundedRectangle(cornerRadius: Radius.control).fill(hover ? Palette.ground : .clear))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hover = $0 }
        .help(pinned ? "Unpin: move it to All tracks" : "Pin it to the Stage")
        .accessibilityLabel(pinned ? "Unpin \(title)" : "Pin \(title)")
    }
}

extension Song: Identifiable {
    var id: String { name }
}

/// One song on the set list.
struct SongCard: View {
    let app: AppModel
    let song: Song
    let compact: Bool
    /// Pin or unpin this track.
    var onPin: ((Bool) -> Void)? = nil
    let showBoard: () -> Void

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Radius.card)
        let pinned = app.isPinned(song)
        let part = app.stagePart(song)
        let difficulty = app.stageDifficulty(song)
        // Solo (0.1 (114)): the teacher's whole track from the player's take, a level of this
        // song once it exists; its best is the track's own.
        let solo = app.solo(of: song)
        let levels = app.stageLevels(song).map { ($0.rawValue, $0.title) }
        let mastered = Set(app.masteredLevels(song).map(\.rawValue))
        let best = difficulty == .solo && solo != nil ? app.progress.best(song: solo!.name, part: Song.PartKey.melody.rawValue) : app.progress.best(song: song.name, part: part.rawValue)
        VStack(alignment: .leading, spacing: compact ? 12 : 14) {
            HStack(alignment: .top, spacing: compact ? 14 : 20) {
                if let pressing = song.meta.pressing {
                    // A real record (Bart, 2026-12-10: "mark the two new tracks visually
                    // differently ... so people can tell these two tracks are special"): the card
                    // is its sleeve and the disc sits a little out of it. Wider than a cover tile
                    // (124 against 96, 92 against 72), and `rise` of it above the card's edge:
                    // inside the 12 pt between two cards, so it never touches the one above.
                    let d: CGFloat = compact ? 92 : 124, rise: CGFloat = RecordDisc.rise
                    RecordDisc(pressing: pressing)
                        .frame(width: d, height: d)
                        .padding(.top, -((compact ? 16 : 20) + rise))
                        .accessibilityHidden(true)
                } else {
                    SongCover(song: song)
                        .frame(width: compact ? 72 : 96, height: compact ? 72 : 96)
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text(song.meta.title)
                        .voice(compact ? 28 : 36)
                        .foregroundStyle(Palette.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    HStack(spacing: 8) {
                        // A mod wears its version; the title says what it came from.
                        if let mod = song.mod { VersionBadge(version: mod.version) }
                        // A record names its disc where another song names its style.
                        Text("\(song.meta.pressing.map { "\($0.label) \($0.catalog) · recorded \($0.year)" } ?? song.meta.style) · \(song.meta.key) · \(song.meta.tempo) bpm · \(song.length)")
                            .dataLabel(11)
                            .foregroundStyle(Palette.muted)
                            .lineLimit(1)
                    }
                    Text(song.meta.line)
                        .bodyText(compact ? 13 : 14)
                        .foregroundStyle(Palette.text)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                if let onPin {
                    PinButton(pinned: pinned, title: song.meta.title) { onPin(!pinned) }
                        .offset(x: compact ? 6 : 8, y: compact ? -6 : -8)
                }
            }
            HStack(spacing: compact ? 10 : 16) {
                Chips(title: "Part", options: song.partKeys.map { ($0.rawValue, $0.title) }, picked: part.rawValue) {
                    app.pick(song: song, part: Song.PartKey(rawValue: $0)!)
                }
                if !compact {
                    Chips(title: "Level", options: levels, picked: difficulty.rawValue, scrolls: true, accent: GameEngine.Difficulty.solo.rawValue, mastered: mastered) {
                        app.pick(song: song, difficulty: GameEngine.Difficulty(rawValue: $0)!)
                    }
                }
            }
            if compact {
                Chips(title: "Level", options: levels, picked: difficulty.rawValue, scrolls: true, accent: GameEngine.Difficulty.solo.rawValue, mastered: mastered) {
                    app.pick(song: song, difficulty: GameEngine.Difficulty(rawValue: $0)!)
                }
            }
            // The picked level mastered: the line says so first, in brass.
            (Text(mastered.contains(difficulty.rawValue) ? "Mastered · " : "").foregroundColor(Palette.mastery)
             + Text(difficulty == .solo && solo != nil ? "The teacher's whole track from your take, every note as written. \(solo!.meta.line)" : song.charting.line(difficulty, song: song.name, part: part)).foregroundColor(Palette.muted))
                .dataLabel(10)
                .fixedSize(horizontal: false, vertical: true)
            // Play · Board · Practice · Agent and the best, one row; on the phone the two small
            // ones take a row of their own (four buttons and the best don't fit 360 pt).
            HStack(spacing: 10) {
                PrimaryButton(title: "Play") { app.play(song: song) }
                QuietButton(title: "Board", action: showBoard)
                if !compact { smallButtons }
                Spacer(minLength: 8)
                bestView(best)
            }
            if compact {
                HStack(spacing: 10) { smallButtons }
            }
        }
        .padding(compact ? 16 : 20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(shape.fill(Palette.panel))
        .overlay(shape.strokeBorder(Palette.line, lineWidth: 1))
        .contentShape(.contextMenuPreview, shape)
        .contextMenu {
            if let onPin {
                Button { onPin(!pinned) } label: {
                    Label(pinned ? "Unpin · move to All tracks" : "Pin to the Stage", systemImage: pinned ? "pin.slash" : "pin")
                }
            }
        }
    }

    /// Practice, a size down: the song held at bar 1, the scrubber and the speed. Call, the
    /// same: the notes called out one at a time (Call.swift). Agent mode, lit: your own version
    /// of the track.
    private var smallButtons: some View {
        Group {
            Button { app.practice(song: song) } label: {
                Text("Practice")
                    .dataLabel(11, weight: .semibold)
                    .foregroundStyle(Palette.muted)
                    .padding(.horizontal, 12)
                    .frame(height: 32)
                    .overlay(RoundedRectangle(cornerRadius: Radius.control).strokeBorder(Palette.line, lineWidth: 1))
            }
            .buttonStyle(.plain)
            if false { Button { app.call(song: song) } label: {
                Text("Call")
                    .dataLabel(11, weight: .semibold)
                    .foregroundStyle(Palette.muted)
                    .padding(.horizontal, 12)
                    .frame(height: 32)
                    .overlay(RoundedRectangle(cornerRadius: Radius.control).strokeBorder(Palette.line, lineWidth: 1))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Call: \(song.meta.title) one note at a time, each called out, finger then key") }
            // Jam (Bart, 2026-11-13): the song's band, your solo, the teacher after. Not over a
            // record: a jam loops the band by its form, and a record plays once through.
            if false {
                Button { app.jam(song: song) } label: {
                    Text("Jam")
                        .dataLabel(11, weight: .semibold)
                        .foregroundStyle(Palette.muted)
                        .padding(.horizontal, 12)
                        .frame(height: 32)
                        .overlay(RoundedRectangle(cornerRadius: Radius.control).strokeBorder(Palette.line, lineWidth: 1))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Jam: improvise over \(song.meta.title)'s band; the teacher sends back an idea at your level")
            }
            // Not on a record either: a version would need the record's beats rewritten.
            if false {
                Button { app.openAgent(song: song) } label: {
                    Text("Agent")
                        .dataLabel(11, weight: .semibold)
                        .foregroundStyle(Palette.signal)
                        .padding(.horizontal, 12)
                        .frame(height: 32)
                        .overlay(RoundedRectangle(cornerRadius: Radius.control).strokeBorder(Palette.line, lineWidth: 1))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(song.mod == nil ? "Agent mode: your own version of \(song.meta.title)" : "Agent mode: continue \(song.meta.title)")
            }
        }
    }

    @ViewBuilder
    private func bestView(_ best: ProgressStore.ScoreRecord?) -> some View {
                if let best {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("Best")
                            .dataLabel(10)
                            .foregroundStyle(Palette.muted)
                        Text(best.grade)
                            .font(.display(compact ? 22 : 26))
                            .foregroundStyle(Palette.signal)
                        Text("\(best.score)")
                            .font(.display(compact ? 22 : 26))
                            .monospacedDigit()
                            .foregroundStyle(Palette.text)
                    }
                } else {
                    Text("Not played yet")
                        .dataLabel(10)
                        .foregroundStyle(Palette.muted)
                }
    }
}

/// The disclosure header over the other vibe's pinned tracks: a chevron, "Blues · Six pinned",
/// their names in one faint line and a hairline to the edge. A header, not a card: the cards
/// under it are the same cards. A tap opens or closes them, and they stay that way.
struct GenreHeader: View {
    let vibe: Vibe
    let count: Int
    let names: [String]
    @Binding var open: Bool
    let compact: Bool

    var body: some View {
        Button {
            withAnimation(.easeInOut(duration: 0.2)) { open.toggle() }
        } label: {
            HStack(alignment: .center, spacing: 10) {
                Image(systemName: "chevron.right")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(Palette.muted)
                    .rotationEffect(.degrees(open ? 90 : 0))
                    .frame(width: 12)
                VibeGlyph(vibe: vibe, size: 11)
                    .foregroundStyle(Palette.muted)
                    .frame(width: 14)
                Text("\(vibe.title) · \(StageScreen.spelled(count)) pinned")
                    .dataLabel(13, weight: .semibold)
                    .foregroundStyle(open ? Palette.text : Palette.muted)
                    .fixedSize()
                if open {
                    Hairline()
                } else {
                    Text(names.joined(separator: " · "))
                        .dataLabel(10)
                        .foregroundStyle(Palette.muted.opacity(0.75))
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .frame(height: 36)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.top, 6)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(vibe.title) tracks, \(count) pinned")
        .accessibilityValue(open ? "expanded" : "collapsed")
        .accessibilityAddTraits(.isButton)
    }
}

/// The small card at the bottom of the set list that holds every other track: the count,
/// their names in one line, a chevron. A tap opens them below it as full cards.
struct AllTracksCard: View {
    let count: Int
    let names: [String]
    @Binding var open: Bool
    let compact: Bool

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Radius.card)
        Button {
            withAnimation(.easeInOut(duration: 0.2)) { open.toggle() }
        } label: {
            HStack(alignment: .center, spacing: compact ? 12 : 16) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("All tracks")
                        .font(.display(compact ? 20 : 24))
                        .textCase(.uppercase)
                        .foregroundStyle(Palette.text)
                    Text("\(StageScreen.spelled(count)) more · \(names.joined(separator: " · "))")
                        .dataLabel(10)
                        .foregroundStyle(Palette.muted)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
                Spacer(minLength: 8)
                Image(systemName: "chevron.down")
                    .font(.system(size: compact ? 13 : 15, weight: .semibold))
                    .foregroundStyle(Palette.muted)
                    .rotationEffect(.degrees(open ? 180 : 0))
            }
            .padding(.horizontal, compact ? 16 : 20)
            .padding(.vertical, compact ? 12 : 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(shape.fill(Palette.panel))
            .overlay(shape.strokeBorder(Palette.line, lineWidth: 1))
            .contentShape(shape)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("All tracks, \(count) more")
        .accessibilityAddTraits(open ? [.isSelected] : [])
    }
}

/// A row of small choices; the picked one is filled `signal`.
/// A row of choices. `scrolls`: the row slides sideways when it is wider than its place (the
/// levels, six since Easy+ in 0.1 (109), on the phone), and takes the width it is given; off,
/// it is as wide as its chips (the parts, beside the levels on the Mac).
struct Chips: View {
    let title: String
    let options: [(key: String, title: String)]
    let picked: String
    var scrolls = false
    /// A key drawn apart (outlined in `cue`): the Solo level, another line rather than a rung.
    var accent: String? = nil
    /// Keys mastered (an A or better at full speed): drawn in brass with a small seal,
    /// `Palette.mastery` (Bart, 2026-11-09).
    var mastered: Set<String> = []
    let pick: (String) -> Void
    @Environment(\.offscreen) private var offscreen

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .dataLabel(9)
                .foregroundStyle(Palette.muted)
            if scrolls && !offscreen {
                // The picked chip in view from the start (Flex is the last of six).
                ScrollViewReader { proxy in
                    ScrollView(.horizontal, showsIndicators: false) { row }
                        .scrollBounceBehavior(.basedOnSize)
                        .onAppear { proxy.scrollTo(picked) }
                }
            } else {
                row
            }
        }
    }

    private var row: some View {
        HStack(spacing: 4) {
            ForEach(options, id: \.key) { o in
                let on = o.key == picked
                let won = mastered.contains(o.key)
                let apart = o.key == accent
                // Mastered: brass, filled when picked, a brass tint and outline when not; the seal
                // says it without the colour too.
                let tint = won ? Palette.mastery : apart ? Palette.cue : Palette.signal
                Button { pick(o.key) } label: {
                    HStack(spacing: 4) {
                        if won {
                            Image(systemName: "checkmark.seal.fill")
                                .font(.system(size: 9, weight: .semibold))
                        }
                        Text(o.title)
                            .dataLabel(10, weight: .semibold)
                    }
                    .foregroundStyle(on ? Palette.blackKey : won ? Palette.mastery : apart ? Palette.cue : Palette.text)
                    .padding(.horizontal, 10)
                    .frame(height: 28)
                    .background(RoundedRectangle(cornerRadius: 5).fill(on ? tint : won ? Palette.mastery.opacity(0.12) : Palette.ground))
                    .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(on ? tint : won ? Palette.mastery.opacity(0.75) : apart ? Palette.cue.opacity(0.7) : Palette.line, lineWidth: 1))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(won ? "\(o.title), mastered" : o.title)
                .accessibilityAddTraits(on ? [.isSelected] : [])
                .help(won ? "\(o.title): mastered, an A or better at full speed" : "")
                .id(o.key)
            }
        }
    }
}

/// A song's board, the whole thing.
struct BoardSheet: View {
    let app: AppModel
    let song: Song
    @Environment(\.dismiss) private var dismiss
    @Environment(\.horizontalSizeClass) private var sizeClass

    var body: some View {
        let compact = sizeClass == .compact
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .center) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(song.meta.title)
                        .font(.display(32))
                        .textCase(.uppercase)
                        .foregroundStyle(Palette.text)
                    Text("Board · best runs, any part")
                        .dataLabel(11)
                        .foregroundStyle(Palette.muted)
                }
                Spacer()
                QuietButton(title: "Done") { dismiss() }
            }
            ScrollView {
                // The song's runs and, under them in the same list, the runs of its Solo level.
                let scores = (app.progress.scores(song: song.name) + (app.solo(of: song).map { app.progress.scores(song: $0.name) } ?? []))
                    .sorted { ($0.score, $0.date) > ($1.score, $1.date) }
                Leaderboard(scores: Array(scores.prefix(20)), compact: compact)
            }
        }
        .padding(24)
        .frame(minWidth: compact ? 0 : 560, minHeight: compact ? 0 : 420)
        .background(Palette.ground.ignoresSafeArea())
    }
}

/// A 78 as a record song's cover: the shellac disc, its grooves with the light across them, and
/// the label in the pressing's own color with its name and year in gold. Flat: no gradient.
/// By radius (of half the side): the disc 1, grooves 0.94 down to 0.50 every 0.055, the label
/// 0.40 with a gold rule at 0.36, the spindle hole 0.045; the name sits 0.19 above the centre and
/// the year 0.19 under it, both inside the label's chord there (0.70 wide).
struct RecordDisc: View {
    let pressing: Song.Pressing
    /// How far the disc stands out of the card's top edge. `-DiscRise 0` keeps it inside.
    static var rise: CGFloat { UserDefaults.standard.object(forKey: "DiscRise") == nil ? 10 : UserDefaults.standard.double(forKey: "DiscRise") }

    var body: some View {
        let label = Color(uiColor: UIColor(hex: UInt32(pressing.color, radix: 16) ?? 0x7A2A22))
        let gold = Color(uiColor: UIColor(hex: 0xE9D8A6))
        Canvas { ctx, size in
            let r = min(size.width, size.height) / 2, c = CGPoint(x: size.width / 2, y: size.height / 2)
            func ring(_ k: CGFloat) -> Path { Path(ellipseIn: CGRect(x: c.x - r * k, y: c.y - r * k, width: 2 * r * k, height: 2 * r * k)) }
            ctx.fill(ring(1), with: .color(Color(uiColor: UIColor(hex: 0x0A0908))))
            ctx.stroke(ring(1 - 0.5 / r), with: .color(.white.opacity(0.16)), lineWidth: 1)
            // Nine grooves; the light lies across them in two opposite wedges of 34 degrees.
            for i in 0..<9 {
                let k = 0.94 - 0.055 * CGFloat(i)
                ctx.stroke(ring(k), with: .color(.white.opacity(0.07)), lineWidth: 0.75)
                for start in [-62.0, 118.0] {
                    var arc = Path()
                    arc.addArc(center: c, radius: r * k, startAngle: .degrees(start), endAngle: .degrees(start + 34), clockwise: false)
                    ctx.stroke(arc, with: .color(.white.opacity(0.26)), lineWidth: 0.75)
                }
            }
            ctx.fill(ring(0.40), with: .color(label))
            ctx.stroke(ring(0.36), with: .color(gold.opacity(0.7)), lineWidth: 0.75)
            ctx.draw(Text(pressing.label).font(.system(size: r * 0.17, weight: .heavy).width(.condensed)).foregroundColor(gold),
                     at: CGPoint(x: c.x, y: c.y - r * 0.19))
            ctx.draw(Text(String(pressing.year)).font(.system(size: r * 0.14, weight: .semibold).monospacedDigit()).foregroundColor(gold),
                     at: CGPoint(x: c.x, y: c.y + r * 0.19))
            ctx.fill(ring(0.045), with: .color(Palette.panel))
        }
    }
}
