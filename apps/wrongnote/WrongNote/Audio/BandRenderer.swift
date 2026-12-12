import Foundation
import os

/// Mixer channels. The monitor is the player's own notes.
enum Channel: Int, CaseIterable {
    case drums, bass, keys, horns, monitor

    var bit: UInt8 { 1 << UInt8(rawValue) }
    /// The band's channels, the monitor aside.
    static let band: [Channel] = [.drums, .bass, .keys, .horns]
    /// The stem a channel's own bus is in a rack's solo (`-RackSolo`): the drums channel
    /// carries only the kick there, the kit's other sounds have buses of their own.
    var stem: String {
        switch self {
        case .drums: "kick"
        case .bass: "bass"
        case .keys: "keys"
        case .horns: "horns"
        case .monitor: "monitor"
        }
    }
}

enum EngineCommand {
    case play
    case pause
    /// Stop and rewind to bar 1 of chorus 1.
    case stop
    /// Applied at the next downbeat while playing, at once while stopped.
    case tempo(Double)
    /// Mute is immediate; unmute waits for the next downbeat while playing.
    case mute(Channel, Bool)
    /// Live notes carry the host time of the key event (0 = as soon as possible).
    case noteOn(note: Int, velocity: Float, hostTime: UInt64 = 0)
    case noteOff(note: Int, hostTime: UInt64 = 0)
    /// A monitor note at a transport tick, sample-accurate (autoplay). Held for `lengthTicks`.
    case schedule(note: Int, velocity: Float, tick: Double, lengthTicks: Double, fill: Bool = false)
    /// Muffle (2026-11-14): the notes a level leaves out (`schedule(fill: true)`) play muffled,
    /// so your own stand out: quieter, softer, and through a lowpass where the voice has one.
    case muffleFills(Bool)
    /// A cross-stick click at a transport tick, sample-accurate, on the monitor's bus so it
    /// sounds whatever the mutes (calibration).
    case click(tick: Double, velocity: Float)
    /// Held: the transport starts `beats` beats before where it sits, with a click on each, so
    /// the band comes in on that bar after a count-in (bar 1 from the top; any bar in
    /// practice, after a `.seek`). Send before `.play`.
    case countIn(beats: Int)
    /// Held (paused if playing): the transport moves to `tick`, the band's cursor with it,
    /// scheduled notes dropped. Practice scrubs with it; `.play` goes on from there.
    case seek(tick: Double)
    /// Seconds from render to the speaker; beat times the UI sees include it.
    case outputLatency(Double)
    /// The band sits out from tick `from` to `to` (absolute transport ticks), sample-accurately:
    /// no band note starts in the window (the payoff's turnaround alone). Stop clears it.
    case silence(from: Double, to: Double)
    /// The player's level trims from Settings, 0...1.5: the whole band, and the monitor.
    case trim(band: Float, monitor: Float)
    /// Semitones added to every pitched band note (the minor band in another key).
    case transpose(Int)
    /// Your keys play this instrument (Settings → Sound → Your instrument: the organ) instead of
    /// the band's monitor instrument; nil: the band's own.
    case monitor(SampledInstrument?)
    /// Another band's events (`BandRenderer.load`), picked up at the same tick.
    case band(BandRenderer.Events)
}

/// What the render thread tells everyone else. Fixed-size (no arrays), copied under a lock.
struct EngineSnapshot {
    struct Beat {
        /// Host time at which this beat reaches the speaker (0 when unknown, e.g. offline).
        var hostTime: UInt64 = 0
        var bar = 0
        var beat = 0
        var chorus = 0
    }

    /// The frame → tick mapping from `frame` on. Held (paused, stopped): `samplesPerTick` is
    /// infinite and every frame maps to `tick`.
    struct Anchor {
        var frame: Int64 = 0
        var tick = 0.0
        var samplesPerTick = Double.infinity
        var tempo = 0.0

        var rolling: Bool { samplesPerTick.isFinite }
    }

    var playing = false
    /// Counts stops: ticks restart from 0 in a new epoch.
    var epoch = 0
    var tempo = 0.0
    /// The tempo waiting for the next downbeat, 0 when none.
    var pendingTempo = 0.0
    var lastBeat = Beat()
    var previousBeat = Beat()
    /// Peak level per channel in dBFS, smoothed.
    var levels: (Float, Float, Float, Float, Float) = (-120, -120, -120, -120, -120)
    var muted: UInt8 = 0
    var pendingUnmute: UInt8 = 0

    // Clock mapping: host time → frame → transport tick (see TransportClock).
    var sampleRate = 48000.0
    var refFrame: Int64 = 0
    var refHostTime: UInt64 = 0
    /// The mapping now, and the one before it: a note played just before a tempo change
    /// (or a pause) can be read after the render thread has moved on.
    var anchor = Anchor()
    var previousAnchor = Anchor()
    /// The anchors before those, newest first, `olderCount` of them valid: a record re-anchors on
    /// every beat (300 ms at 200 bpm), and a press read late still finds the beat it fell in.
    var olderAnchors = (Anchor(), Anchor(), Anchor(), Anchor())
    var olderCount = 0

    /// The band the render thread plays, how many `.band` commands it has applied, and the
    /// records it may still read (the band's, and one fading out; 0: none). `AudioEngine` frees a
    /// replaced record only when none of these is it.
    var bandSerial = 0
    var bandsApplied = 0
    var recordSerials = (0, 0)

    func olderAnchor(_ i: Int) -> Anchor {
        switch i {
        case 0: olderAnchors.0
        case 1: olderAnchors.1
        case 2: olderAnchors.2
        default: olderAnchors.3
        }
    }

    /// The anchor that maps `frame`: the newest that starts at or before it (within half a
    /// frame: a tick mapped to a host time and back can land a hair early). Back past the
    /// previous one only through rolling anchors (a record's beats), never past a hold: a frame
    /// from before a stop or a pause reads as that hold, as it always has.
    func anchorAt(frame: Double) -> Anchor {
        if frame >= Double(anchor.frame) - 0.5 { return anchor }
        var a = previousAnchor
        for i in 0..<olderCount {
            if frame >= Double(a.frame) - 0.5 || !a.rolling { return a }
            a = olderAnchor(i)
        }
        return a
    }

    func level(_ c: Channel) -> Float {
        switch c {
        case .drums: levels.0
        case .bass: levels.1
        case .keys: levels.2
        case .horns: levels.3
        case .monitor: levels.4
        }
    }
}

/// The single clock and everything that sounds. One instance, owned by AudioEngine; `render`
/// runs on the audio thread. Time is the frame counter: frames rendered since the engine
/// started. The transport maps frames to ticks through an anchor (frame, tick) and the
/// samples-per-tick of the current tempo; a tempo change re-anchors on a downbeat, so event
/// times are computed from the anchor, never accumulated, and nothing drifts.
final class BandRenderer {
    let sampleRate: Double
    let ticksPerBeat: Int
    let ticksPerBar: Int
    /// The loaded band's: a song is longer than the lesson's loop (`.band` swaps them).
    private(set) var loopTicks: Int
    private(set) var chorusBars: Int

    // MARK: Cross-thread

    private let inbox = OSAllocatedUnfairLock(initialState: [EngineCommand]())
    private let published = OSAllocatedUnfairLock(initialState: EngineSnapshot())

    func send(_ command: EngineCommand) {
        inbox.withLock { $0.append(command) }
    }

    func snapshot() -> EngineSnapshot {
        published.withLock { $0 }
    }

    // MARK: Render-thread state

    fileprivate struct Event {
        var tick: Int
        var channel: Channel
        /// Drum: index into `drumSounds`. Otherwise the MIDI note.
        var value: Int
        var velocity: Float
        var lengthTicks: Int
        /// Pitched: index into `instruments`.
        var instrument: Int
        /// Pitched: the channel's level from the band's `levels` (times the note's own `g`).
        /// A drum: the hit's `g`.
        var gain: Float = 1
        /// Later than `tick` by this many ticks (the swing, a humanized hit).
        var late: Float = 0
        /// A drum: its own pan (`Hit.p`), NaN for none.
        var pan: Float = .nan
        /// Pitched: the gate in ticks when a whole number is not it (`Note.hold`), 0 for `lengthTicks`.
        var hold: Double = 0
        /// A drum: a slice of its file under its own envelope (`Hit.o / n / d`), seconds; `decay` 0 for none.
        var from: Double = 0
        var span: Double = 0
        var decay: Double = 0
    }

    /// What plays a pitched instrument: a recording, the live stab, or a voice of the band's rack.
    fileprivate enum Kind {
        case sample, dubStab
        /// One of the reference's raw stab buffers into the rack's stab bus.
        case rackHit
        /// A stab note synthesized into that bus, and the rack's FM lead.
        case rackStab, rackLead
        /// The acid rack's 303 and its gated pad (`AcidRack`; `ElectroRack`'s bass voice and pad).
        case rackAcid, rackPad
        /// The moog rack's bass voice (`MoogRack`).
        case rackBass
    }

    fileprivate struct DrumSound {
        var kit: SampledInstrument
        var gain: Float
        var group: Int
        var chokes: Int
        /// A kick: it ducks the band's `duck` channels.
        var kick: Bool
        /// The rack bus it plays into (-1: the drums channel).
        var aux = -1
    }

    /// A band as the renderer plays it: its events, its kit, its instruments and the monitor's,
    /// its length. Built on the main thread by `load`, kept alive for the renderer (`.band`
    /// swaps the whole set: a song brings its own kit and its synth for your keys).
    final class Events {
        fileprivate let buffer: UnsafeMutableBufferPointer<Event>
        fileprivate let drumSounds: UnsafeMutableBufferPointer<DrumSound>
        fileprivate let clickSound: Int
        /// nil: the live stab (`DubStab`).
        fileprivate let instruments: [SampledInstrument?]
        fileprivate let stab: DubStab.Settings?
        fileprivate let monitor: Int
        /// Your keys' level (the band's `levels["monitor"]`: a song's part).
        fileprivate let monitorGain: Float
        /// Sidechain depth per channel (drums, bass, keys, horns, monitor) and its release.
        fileprivate let duck: [Float]
        fileprivate let duckRelease: Double
        /// The dub send: each channel's send level, and the chamber's settings (nil: no dub).
        fileprivate let sends: [Float]
        fileprivate let dub: DubChamber.Settings?
        fileprivate let knee: Float
        /// The amp on each channel (drums, bass, keys, horns, monitor), nil: none.
        fileprivate let amps: [GuitarAmp.Settings?]
        /// The duck's shape (`BandData.Duck`): attack, hold and length in seconds (0: the plain one).
        fileprivate let duckShape: (attack: Double, hold: Double, length: Double)
        fileprivate let kinds: [Kind]
        /// The song's console, when it has one.
        fileprivate let rack: (any Console)?
        /// The second duck envelope's shape (`Duck.second`), nil when the band has none.
        fileprivate let duckSecond: BandData.Duck.Shape?
        /// The band's record (`BandData.Record`): the clock and the sound, nil for a band of events.
        let record: RecordTrack?
        /// Tells this band apart from every other one built (the render thread publishes the one it plays).
        let serial: Int
        private static var nextSerial = 0
        /// A band with its own chamber or console skips the app's room reverb: its low end stays dry.
        /// So does a record: the recording has its own room.
        var hasDub: Bool { dub != nil || rack != nil || record != nil }
        let loopTicks: Int
        let chorusBars: Int
        let name: String
        fileprivate init(_ buffer: UnsafeMutableBufferPointer<Event>, drumSounds: UnsafeMutableBufferPointer<DrumSound>,
                         clickSound: Int, instruments: [SampledInstrument?], stab: DubStab.Settings?, monitor: Int, monitorGain: Float,
                         duck: [Float], duckRelease: Double, sends: [Float], dub: DubChamber.Settings?, knee: Float,
                         amps: [GuitarAmp.Settings?],
                         duckShape: (attack: Double, hold: Double, length: Double), kinds: [Kind], rack: (any Console)?,
                         duckSecond: BandData.Duck.Shape?, record: RecordTrack?,
                         loopTicks: Int, chorusBars: Int, name: String) {
            Self.nextSerial += 1
            serial = Self.nextSerial
            self.record = record
            self.buffer = buffer
            self.drumSounds = drumSounds
            self.clickSound = clickSound
            self.instruments = instruments
            self.stab = stab
            self.monitor = monitor
            self.monitorGain = monitorGain
            self.duck = duck
            self.duckRelease = duckRelease
            self.sends = sends
            self.dub = dub
            self.knee = knee
            self.amps = amps
            self.duckShape = duckShape
            self.kinds = kinds
            self.rack = rack
            self.duckSecond = duckSecond
            self.loopTicks = loopTicks
            self.chorusBars = chorusBars
            self.name = name
        }
    }

    private var events: UnsafeMutableBufferPointer<Event>
    private var transpose = 0
    private var drumSounds: UnsafeMutableBufferPointer<DrumSound>
    private var clickSound: Int
    /// The pitched instruments of the loaded band (nil: the live stab); `monitor` is the one
    /// your keys play.
    private var instruments: [SampledInstrument?]
    private var kinds: [Kind]
    /// The loaded band's console (`Rack`, `AcidRack`, `ElectroRack`, `MoogRack`), nil for a band without one.
    private var rack: (any Console)?
    private var duckSecond: BandData.Duck.Shape?
    /// Where in the chunk being rendered the event or note firing now falls.
    private var chunkOffset = 0
    private var stab: DubStab.Settings?
    private var monitor: Int
    private var monitorGain: Float = 1
    /// Sidechain: depth per channel, the release's per-sample decay, the last kick's frame and
    /// the kicks fired in the chunk being mixed.
    private var duck: [Float] = [0, 0, 0, 0, 0]
    private var duckDecay: Float = 1
    private var duckShape: (attack: Double, hold: Double, length: Double) = (0, 0, 0)
    private var previousKick: Int64 = .min / 2
    private var lastKick: Int64 = .min / 2
    private let chunkKicks = UnsafeMutableBufferPointer<Int64>.allocate(capacity: 64)
    private var chunkKickCount = 0
    /// The duck envelope across the chunk being mixed (1 right after a kick), and the second one.
    private let kickEnv: UnsafeMutablePointer<Float>
    private let kickEnv2: UnsafeMutablePointer<Float>
    /// The dub send: per-channel send levels, the send bus and the chamber.
    private var sends: [Float] = [0, 0, 0, 0, 0]
    private let sendL: UnsafeMutablePointer<Float>
    private let sendR: UnsafeMutablePointer<Float>
    private let chamber: DubChamber
    /// A guitar amp per channel bus (a band's `amp`), inactive unless the band names one.
    private let amps: [GuitarAmp]

    private var commands: [EngineCommand] = []

    /// Live notes for the current buffer, placed at frames (see `render`).
    private struct LiveNote {
        var frame: Int64
        var note: Int
        var velocity: Float
        var on: Bool
    }
    private let live = UnsafeMutableBufferPointer<LiveNote>.allocate(capacity: 128)
    private var liveCount = 0
    private var liveNext = 0

    /// Scheduled monitor notes (autoplay, Play it back) and clicks, sorted by tick.
    private struct Scheduled {
        var tick: Double
        var note: Int
        var velocity: Float
        var lengthTicks: Double
        /// A click (the cross-stick) instead of a monitor note.
        var click = false
        /// A note the level leaves out, played for you (muffled under Muffle).
        var fill = false
    }
    /// Muffle: the fills' gain (−5 dB), their velocity (a softer layer, no accent) and the
    /// lowpass on a sampled voice.
    private var muffleFills = false
    private static let muffleGain: Float = 0.55
    private static let muffleVelocity: Float = 0.75
    private static let muffleHz = 900.0
    private let scheduled = UnsafeMutableBufferPointer<Scheduled>.allocate(capacity: 256)
    private var scheduledCount = 0

    private var frame: Int64 = 0
    private var playing = false
    private var tempo: Double
    private var pendingTempo = 0.0
    private var samplesPerTick: Double
    private var anchorFrame: Int64 = 0
    private var anchorTick = 0.0
    /// Paused/stopped position in ticks.
    private var heldTick = 0.0
    private var nextEvent = 0
    private var loopBase = 0
    private var nextBeatTick = 0
    private var lastBeat = EngineSnapshot.Beat()
    private var previousBeat = EngineSnapshot.Beat()
    private var muted: UInt8 = 0
    private var pendingUnmute: UInt8 = 0
    private var latencySeconds = 0.0
    private var silenceFrom = 0.0
    private var silenceTo = 0.0
    private var bandTrim: Float = 1
    private var monitorTrim: Float = 1
    private var hostTicksPerSecond: Double
    private var epoch = 0
    private var anchor = EngineSnapshot.Anchor()
    private var previousAnchor = EngineSnapshot.Anchor()

    private let maxChunk = 4096
    private let busL: UnsafeMutablePointer<Float>
    private let busR: UnsafeMutablePointer<Float>
    private var channelGain: (Float, Float, Float, Float, Float) = (1, 1, 1, 1, 1)
    private var levels: (Float, Float, Float, Float, Float) = (0, 0, 0, 0, 0)
    /// Channel faders: drums, bass, keys, horns, monitor. Set from solo renders at 80 bpm
    /// (RMS: drums -27, bass -28, keys -30, horns -31 dBFS; the monitor sits with the keys).
    private let mix: [Float] = [1.6, 0.32, 0.88, 0.54, 0.9]
    /// Headroom: kick, bass and crash land together on the tops.
    private let master: Float = 0.72
    /// The band's knee scale (`BandData.knee`).
    private var knee: Float = 1
    private let levelDecay: Float

    private let drumVoices = UnsafeMutableBufferPointer<SampleVoice>.allocate(capacity: 24)
    private let bassVoices = UnsafeMutableBufferPointer<SampleVoice>.allocate(capacity: 4)
    private let keyVoices = UnsafeMutableBufferPointer<SampleVoice>.allocate(capacity: 24)
    private let hornVoices = UnsafeMutableBufferPointer<SampleVoice>.allocate(capacity: 8)
    private let monitorVoices = UnsafeMutableBufferPointer<SampleVoice>.allocate(capacity: 24)
    /// The live stab's notes, on whichever bus plays it (keys, horns, monitor).
    private let stabVoices = UnsafeMutableBufferPointer<DubStab.Voice>.allocate(capacity: 48)
    /// Your keys' instrument when it is not the band's (`.monitor`): the organ.
    private var monitorOverride: SampledInstrument?
    private var age = 0

    /// The band's record (nil: a band of events). While it rolls, its file starts at engine frame
    /// `recordOrigin`, and the transport re-anchors on every beat from there (`beat`).
    private var record: RecordTrack?
    private var recordOrigin: Int64 = 0
    private var recordVoice = RecordVoice()
    private let recL: UnsafeMutablePointer<Float>
    private let recR: UnsafeMutablePointer<Float>
    /// The record's 5 ms fade, per frame.
    private let recordFade: Float
    /// The band being played, and how many `.band` commands have been applied: `AudioEngine`
    /// frees a replaced record only once the render thread is past it.
    private var bandSerial = 0
    private var bandsApplied = 0
    /// The anchors before `previousAnchor`, newest first (a record re-anchors on every beat).
    private var olderAnchors = (EngineSnapshot.Anchor(), EngineSnapshot.Anchor(), EngineSnapshot.Anchor(), EngineSnapshot.Anchor())
    private var olderCount = 0
    /// The band the renderer was built with, kept alive: its buffers are the renderer's until a
    /// `.band` replaces them, and must not be freed on the render thread.
    private let firstBand: Events

    init(band: BandData, sampleRate: Double, tempo: Double) {
        self.sampleRate = sampleRate
        self.tempo = tempo
        ticksPerBeat = band.ticksPerBeat
        ticksPerBar = band.ticksPerBar
        loopTicks = band.loopTicks
        chorusBars = band.chorusBars
        samplesPerTick = sampleRate * 60 / (tempo * Double(band.ticksPerBeat))

        var mach = mach_timebase_info_data_t()
        mach_timebase_info(&mach)
        hostTicksPerSecond = 1e9 * Double(mach.denom) / Double(mach.numer)

        let first = Self.load(band, sampleRate: sampleRate, maxChunk: 4096)
        firstBand = first
        record = first.record
        bandSerial = first.serial
        recL = .allocate(capacity: 4096)
        recR = .allocate(capacity: 4096)
        recordFade = Float(1 / (0.005 * sampleRate))
        events = first.buffer
        drumSounds = first.drumSounds
        clickSound = first.clickSound
        instruments = first.instruments
        kinds = first.kinds
        rack = first.rack
        duckSecond = first.duckSecond
        duckShape = first.duckShape
        stab = first.stab
        monitor = first.monitor
        monitorGain = first.monitorGain
        duck = first.duck
        duckDecay = Float(exp(-1 / (first.duckRelease * sampleRate)))
        sends = first.sends
        knee = first.knee
        chamber = DubChamber(sampleRate: sampleRate)
        chamber.configure(first.dub)
        amps = (0..<5).map { _ in GuitarAmp(sampleRate: sampleRate) }
        for (amp, s) in zip(amps, first.amps) { amp.configure(s) }
        kickEnv = .allocate(capacity: maxChunk)
        kickEnv2 = .allocate(capacity: maxChunk)
        sendL = .allocate(capacity: maxChunk)
        sendR = .allocate(capacity: maxChunk)

        busL = .allocate(capacity: maxChunk * 5)
        busR = .allocate(capacity: maxChunk * 5)
        levelDecay = Float(exp(-Double(1) / (0.25 * sampleRate)))
        drumVoices.initialize(repeating: SampleVoice())
        bassVoices.initialize(repeating: SampleVoice())
        keyVoices.initialize(repeating: SampleVoice())
        hornVoices.initialize(repeating: SampleVoice())
        monitorVoices.initialize(repeating: SampleVoice())
        stabVoices.initialize(repeating: DubStab.Voice())
        commands.reserveCapacity(256)
        inbox.withLock { $0.reserveCapacity(256) }
        holdRecord()
        anchor = .init(frame: 0, tick: 0, samplesPerTick: .infinity, tempo: self.tempo)
        previousAnchor = anchor
        publish(hostTime: nil, frames: 0)
    }

    /// A band as the renderer plays it, built on the main thread: its kit (a closed hat or the
    /// foot chokes the open one), its pitched instruments (each channel's own, any a note
    /// names, and the monitor's; shared by name across bands), its events in tick order.
    private static func load(_ band: BandData, sampleRate: Double, maxChunk: Int) -> Events {
        let rack: (any Console)? = band.rack.map { Rack($0, sampleRate: sampleRate, maxChunk: maxChunk) }
            ?? band.acidRack.map { AcidRack($0, sampleRate: sampleRate, maxChunk: maxChunk) }
            ?? band.electroRack.map { ElectroRack($0, sampleRate: sampleRate, maxChunk: maxChunk) }
            ?? band.moogRack.map { MoogRack($0, sampleRate: sampleRate, maxChunk: maxChunk) }
        let rated = { SampledInstrument.rated($0, sampleRate: sampleRate) }
        let names = band.sounds.keys.sorted()
        let drumSounds = UnsafeMutableBufferPointer<DrumSound>.allocate(capacity: names.count)
        for (i, name) in names.enumerated() {
            let s = band.sounds[name]!
            drumSounds.initializeElement(at: i, to: DrumSound(
                kit: SampledInstrument.shared(rated(s.kit)), gain: Float(pow(10, s.gainDb / 20)),
                group: s.kit.hasPrefix("hatOpen") ? 1 : 0, chokes: (s.kit.hasPrefix("hat") && !s.kit.hasPrefix("hatOpen")) ? 1 : 0,
                kick: s.kit.hasPrefix("kick"),
                aux: s.bus.map { bus in
                    guard let i = rack?.busNames.firstIndex(of: bus) else { fatalError("band \(band.name): sound \(name) on bus \(bus), which its rack does not have") }
                    return i
                } ?? -1))
        }
        guard let click = names.firstIndex(of: "xstick") else { fatalError("band \(band.name): no xstick for the click") }

        var instrumentNames: [String] = []
        func instrument(_ name: String) -> Int {
            if let i = instrumentNames.firstIndex(of: name) { return i }
            instrumentNames.append(name)
            return instrumentNames.count - 1
        }
        let channelNotes = ["bass": band.channels.bass, "keys": band.channels.keys, "horns": band.channels.horns]
        for key in ["bass", "keys", "horns", "monitor"] {
            guard let name = band.instruments[key] else {
                // A channel with nothing to play needs no instrument (a record's band).
                if channelNotes[key]?.contains(where: { $0.i == nil }) == false { continue }
                fatalError("band \(band.name): no instrument for \(key)")
            }
            _ = instrument(name)
        }
        for n in band.channels.bass + band.channels.keys + band.channels.horns { if let i = n.i { _ = instrument(i) } }
        let monitor = instrumentNames.firstIndex(of: band.instruments["monitor"]!)!
        let kinds: [Kind] = instrumentNames.map {
            switch $0 {
            case DubStab.name: .dubStab
            case "rackStab": .rackStab
            case "rackLead": .rackLead
            case "rackAcid": .rackAcid
            case "rackPad": .rackPad
            case "rackBass": .rackBass
            default: $0.hasPrefix("hsStab") ? .rackHit : .sample
            }
        }
        let instruments = zip(instrumentNames, kinds).map { name, kind in kind == .sample || kind == .rackHit ? SampledInstrument.shared(rated(name)) : nil }
        if kinds.contains(.dubStab) && band.stab == nil { fatalError("band \(band.name): \(DubStab.name) without a stab") }
        if kinds.contains(where: { $0 != .sample && $0 != .dubStab }) && rack == nil { fatalError("band \(band.name): a rack voice without a rack") }
        let duck = ["drums", "bass", "keys", "horns", "monitor"].map { Float(band.duck?.channels[$0] ?? 0) }
        let sends = ["drums", "bass", "keys", "horns", "monitor"].map { Float(band.dub?.sends[$0] ?? 0) }
        return Events(events(of: band, sounds: names, instruments: instrumentNames), drumSounds: drumSounds, clickSound: click,
                      instruments: instruments, stab: band.stab?.settings, monitor: monitor, monitorGain: Float(pow(10, (band.levels?["monitor"] ?? 0) / 20)),
                      duck: duck, duckRelease: max(0.01, band.duck?.release ?? 0.2), sends: sends, dub: band.dub?.settings,
                      knee: Float(band.knee ?? 1),
                      amps: ["drums", "bass", "keys", "horns", "monitor"].map { band.amp?[$0] },
                      duckShape: (band.duck?.attack ?? 0, band.duck?.hold ?? 0, band.duck?.length ?? 0), kinds: kinds, rack: rack,
                      duckSecond: band.duck?.second, record: band.record.map { RecordTrack($0, sampleRate: sampleRate) },
                      loopTicks: band.loopTicks, chorusBars: band.chorusBars, name: band.name)
    }

    /// A band's events as the renderer plays them, in tick order.
    private static func events(of band: BandData, sounds names: [String], instruments: [String]) -> UnsafeMutableBufferPointer<Event> {
        func instrument(_ name: String) -> Int {
            guard let i = instruments.firstIndex(of: name) else { fatalError("band \(band.name): instrument \(name) is not loaded") }
            return i
        }
        var list: [Event] = []
        for h in band.channels.drums {
            guard let i = names.firstIndex(of: h.s) else { fatalError("band \(band.name): unknown drum sound \(h.s)") }
            list.append(Event(tick: h.t, channel: .drums, value: i, velocity: Float(h.v), lengthTicks: 0, instrument: 0,
                              gain: Float(h.g ?? 1), late: Float(h.late ?? 0), pan: h.p.map(Float.init) ?? .nan,
                              from: h.o ?? 0, span: h.n ?? 0, decay: h.d ?? 0))
        }
        for (channel, key, notes) in [(Channel.bass, "bass", band.channels.bass), (.keys, "keys", band.channels.keys),
                                      (.horns, "horns", band.channels.horns)] {
            let gain = Float(pow(10, (band.levels?[key] ?? 0) / 20))
            for n in notes {
                // The channel's own instrument (`load` has it whenever a note plays it).
                let i = n.i.map(instrument) ?? instrument(band.instruments[key]!)
                list.append(Event(tick: n.t, channel: channel, value: n.n, velocity: Float(n.v), lengthTicks: n.len,
                                  instrument: i, gain: gain * Float(n.g ?? 1), late: Float(n.late ?? 0),
                                  hold: n.hold ?? 0))
            }
        }
        list.sort { $0.tick < $1.tick }
        let buffer = UnsafeMutableBufferPointer<Event>.allocate(capacity: list.count)
        _ = buffer.initialize(from: list)
        return buffer
    }

    /// Another band for `.band`, built on the main thread: its own kit, instruments and length
    /// (the minor blues beside the shuffle; a song with its synths), on the same tick grid.
    func load(_ band: BandData) -> Events {
        precondition(band.ticksPerBeat == ticksPerBeat && band.ticksPerBar == ticksPerBar, "band \(band.name): a different tick grid")
        return Self.load(band, sampleRate: sampleRate, maxChunk: maxChunk)
    }

    // MARK: Render

    /// Called by the source node. `hostTime` is the buffer's host time, nil offline.
    ///
    /// Live notes get a constant latency instead of a jittery one: a key event that happened
    /// k frames into the buffer period before this callback starts k frames into this buffer, so
    /// every note sounds one buffer period after it was played (calibration can only remove a
    /// latency that holds still). The callbacks are clocked by the hardware, so "now" at the top
    /// of the callback is the reference; the timestamp's host time is when the buffer will be
    /// heard, which is in the future. Without host times (offline) notes start at frame 0.
    func render(frames n: Int, hostTime: UInt64?, outL: UnsafeMutablePointer<Float>, outR: UnsafeMutablePointer<Float>) {
        liveCount = 0
        liveNext = 0
        let callbackTime = mach_absolute_time()
        if inbox.withLockIfAvailable({ swap(&$0, &commands) }) != nil {
            for c in commands {
                switch c {
                case .noteOn(let note, let velocity, let host):
                    queueLive(note: note, velocity: velocity, on: true, host: host, now: callbackTime, frames: n)
                case .noteOff(let note, let host):
                    queueLive(note: note, velocity: 0, on: false, host: host, now: callbackTime, frames: n)
                case .schedule(let note, let velocity, let tick, let length, let fill):
                    schedule(Scheduled(tick: tick, note: note, velocity: velocity, lengthTicks: length, fill: fill))
                case .click(let tick, let velocity):
                    schedule(Scheduled(tick: tick, note: 0, velocity: velocity, lengthTicks: 0, click: true))
                default:
                    apply(c)
                }
            }
            commands.removeAll(keepingCapacity: true)
        }

        var done = 0
        while done < n {
            let count = min(maxChunk, n - done)
            renderChunk(count, hostTime: hostTime.map { $0 + UInt64(Double(done) / sampleRate * hostTicksPerSecond) },
                        outL: outL + done, outR: outR + done)
            done += count
        }
        publish(hostTime: hostTime, frames: n)
    }

    private func queueLive(note: Int, velocity: Float, on: Bool, host: UInt64, now: UInt64, frames n: Int) {
        guard liveCount < live.count else { return }
        var offset = 0
        let period = UInt64(Double(n) / sampleRate * hostTicksPerSecond)
        if host > 0, now > period, host > now - period {
            offset = min(n - 1, Int(Double(host - (now - period)) / hostTicksPerSecond * sampleRate))
        }
        // Keep the list sorted by frame (insertion; a buffer holds a handful at most).
        var i = liveCount
        let item = LiveNote(frame: frame + Int64(offset), note: note, velocity: velocity, on: on)
        while i > 0 && live[i - 1].frame > item.frame {
            live[i] = live[i - 1]
            i -= 1
        }
        live[i] = item
        liveCount += 1
    }

    private func schedule(_ item: Scheduled) {
        guard scheduledCount < scheduled.count else { return }
        var i = scheduledCount
        while i > 0 && scheduled[i - 1].tick > item.tick {
            scheduled[i] = scheduled[i - 1]
            i -= 1
        }
        scheduled[i] = item
        scheduledCount += 1
    }

    private func renderChunk(_ n: Int, hostTime: UInt64?, outL: UnsafeMutablePointer<Float>, outR: UnsafeMutablePointer<Float>) {
        busL.update(repeating: 0, count: maxChunk * 5)
        busR.update(repeating: 0, count: maxChunk * 5)
        rack?.begin(n)

        let start = frame
        let end = frame + Int64(n)
        var cursor = start
        // The kicks still to come (a late kick's own frame can lie past the chunk it fired in) stay.
        while true {
            // The next thing to happen in this chunk: a beat, a band event, a scheduled note or a
            // live note. A beat goes before an event on the same tick (a tempo change re-anchors
            // first). Frames are recomputed each pass, so everything after a re-anchor moves with it.
            var at = end
            var what = 0
            if playing {
                let beatTick = Double(nextBeatTick)
                // A record's band may have no events at all.
                let eventTick = events.count > 0 ? Double(loopBase + events[nextEvent].tick) : .infinity
                if beatTick <= eventTick {
                    // A record's beat sits where its map puts it, from the one origin (never
                    // through the last beat's pace, which would round a frame either way).
                    let f = record.map { max(cursor, recordOrigin + $0.frame(ofBeat: nextBeatTick / ticksPerBeat)) }
                        ?? frameFor(tick: beatTick)
                    if f < at { at = f; what = 1 }
                } else {
                    let f = frameFor(tick: eventTick)
                    if f < at { at = f; what = 2 }
                }
                if scheduledCount > 0 {
                    // A note scheduled for a tick already rendered plays at once.
                    let f = max(cursor, frameFor(tick: scheduled[0].tick))
                    if f < at { at = f; what = 4 }
                }
            }
            if liveNext < liveCount, live[liveNext].frame < at {
                at = max(cursor, live[liveNext].frame)
                what = 3
            }
            if what == 0 { break }
            renderVoices(from: Int(cursor - start), to: Int(at - start))
            cursor = at
            chunkOffset = Int(at - start)
            switch what {
            case 1: beat(tick: nextBeatTick, at: at, chunkStart: start, hostTime: hostTime)
            case 2: fire(at: at)
            case 4: fireScheduled()
            default:
                let l = live[liveNext]
                liveNext += 1
                l.on ? startLive(l.note, velocity: l.velocity) : stopLive(l.note)
            }
        }
        renderVoices(from: Int(cursor - start), to: n)
        mixDown(n, outL: outL, outR: outR)
        frame = end
    }

    private func fireScheduled() {
        let s = scheduled[0]
        scheduledCount -= 1
        for i in 0..<scheduledCount { scheduled[i] = scheduled[i + 1] }
        age += 1
        if s.click {
            let d = drumSounds[clickSound]
            let p = d.kit.pick(note: 0, velocity: s.velocity)
            // On the monitor's bus: the drums may be muted. Its fader is lower than the drums'.
            monitorVoices[slot(monitorVoices)].start(p.buffer, ratio: 1, gain: 1.8 * d.gain * p.gain * (0.3 + 0.7 * s.velocity),
                                                     heldFrames: .max, releaseSeconds: d.kit.release, group: 0, age: age,
                                                     sampleRate: sampleRate)
            return
        }
        let muffle = s.fill && muffleFills
        play(monitor, note: s.note, velocity: muffle ? s.velocity * Self.muffleVelocity : s.velocity, held: Int(s.lengthTicks * samplesPerTick),
             live: false, in: monitorVoices, bus: .monitor, gain: monitorGain * (muffle ? Self.muffleGain : 1), tick: s.tick, muffle: muffle)
    }

    // MARK: The record's clock

    /// The beat a tick falls in (the count-in's ticks are negative).
    @inline(__always) private func beatIndex(of tick: Double) -> Int {
        Int((tick / Double(ticksPerBeat)).rounded(.down))
    }

    private func setRecordPace(_ spt: Double) {
        samplesPerTick = spt
        tempo = sampleRate * 60 / (spt * Double(ticksPerBeat))
    }

    /// A record rolling from `tick` at this frame: its file starts at the frame that puts `tick`
    /// where the map has it (a whole frame, so the samples go out as they are), and the
    /// transport runs at that beat's pace until the next beat re-anchors it (`beat`).
    private func rollRecord(from tick: Double) {
        guard let record else { return }
        let b = beatIndex(of: tick)
        let spt = record.samplesPerTick(beat: b, ticksPerBeat: ticksPerBeat)
        let into = Double(record.frame(ofBeat: b)) + (tick - Double(b * ticksPerBeat)) * spt
        recordOrigin = frame - Int64(into.rounded())
        anchorFrame = frame
        anchorTick = tick
        setRecordPace(spt)
    }

    /// Held over a record: the pace of the beat it sits in (the tempo it shows, and what a
    /// note's length is measured in until it rolls).
    private func holdRecord() {
        guard let record, !playing else { return }
        setRecordPace(record.samplesPerTick(beat: beatIndex(of: heldTick), ticksPerBeat: ticksPerBeat))
    }

    /// Publishes the frame → tick mapping after the transport changed it. The anchors before
    /// it are kept (four of them): a record re-anchors on every beat, and a press read a little
    /// late must still map through the anchor of the beat it fell in.
    private func reanchor() {
        olderAnchors = (previousAnchor, olderAnchors.0, olderAnchors.1, olderAnchors.2)
        olderCount = min(4, olderCount + 1)
        previousAnchor = anchor
        anchor = playing
            ? .init(frame: anchorFrame, tick: anchorTick, samplesPerTick: samplesPerTick, tempo: tempo)
            : .init(frame: frame, tick: heldTick, samplesPerTick: .infinity, tempo: tempo)
    }

    @inline(__always) private func frameFor(tick: Double) -> Int64 {
        anchorFrame + Int64(((tick - anchorTick) * samplesPerTick).rounded(.up))
    }

    private func tickAt(frame f: Int64) -> Double {
        anchorTick + Double(f - anchorFrame) / samplesPerTick
    }

    private func beat(tick: Int, at: Int64, chunkStart: Int64, hostTime: UInt64?) {
        let beatIndex = tick / ticksPerBeat
        let beatInBar = beatIndex % (ticksPerBar / ticksPerBeat)
        if let record {
            // The record is the clock: every beat re-anchors where the map puts it, at that
            // beat's own pace (`at` is the origin plus the beat's frame).
            anchorFrame = at
            anchorTick = Double(tick)
            setRecordPace(record.samplesPerTick(beat: beatIndex, ticksPerBeat: ticksPerBeat))
            reanchor()
        }
        if beatInBar == 0 {
            if pendingTempo > 0 {
                tempo = pendingTempo
                pendingTempo = 0
                anchorFrame = at
                anchorTick = Double(tick)
                samplesPerTick = sampleRate * 60 / (tempo * Double(ticksPerBeat))
                reanchor()
            }
            if pendingUnmute != 0 {
                muted &= ~pendingUnmute
                pendingUnmute = 0
            }
        }
        previousBeat = lastBeat
        var hostAt: UInt64 = 0
        if let hostTime {
            let seconds = Double(at - chunkStart) / sampleRate + latencySeconds
            hostAt = hostTime + UInt64(seconds * hostTicksPerSecond)
        }
        let barIndex = tick / ticksPerBar
        lastBeat = .init(hostTime: hostAt, bar: barIndex % chorusBars, beat: beatInBar, chorus: barIndex / chorusBars)
        nextBeatTick = tick + ticksPerBeat
    }

    private func fire(at frameAt: Int64) {
        let tick = events[nextEvent].tick
        while true {
            let e = events[nextEvent]
            if e.tick != tick { break }
            let at = Double(loopBase + e.tick)
            if muted & e.channel.bit == 0 && !(at >= silenceFrom && at < silenceTo) {
                // A late event's own frame, rounded from its exact tick, less this tick's.
                let delay = e.late > 0 ? max(0, Int(anchorFrame + Int64(((at + Double(e.late) - anchorTick) * samplesPerTick).rounded()) - frameAt)) : 0
                trigger(e, delay: delay)
                if e.channel == .drums && drumSounds[e.value].kick && chunkKickCount < chunkKicks.count {
                    // The duck starts where the kick sounds.
                    chunkKicks[chunkKickCount] = frameAt + Int64(delay)
                    chunkKickCount += 1
                }
            }
            nextEvent += 1
            if nextEvent == events.count {
                nextEvent = 0
                loopBase += loopTicks
                break
            }
        }
    }

    private func trigger(_ e: Event, delay: Int) {
        age += 1
        let held = Int((e.hold > 0 ? e.hold : Double(e.lengthTicks)) * samplesPerTick)
        switch e.channel {
        case .drums:
            let s = drumSounds[e.value]
            if s.chokes != 0 {
                for i in drumVoices.indices where drumVoices[i].active && drumVoices[i].group == s.chokes {
                    drumVoices[i].stop(releaseSeconds: 0.012, sampleRate: sampleRate)
                }
            }
            let p = s.kit.pick(note: 0, velocity: e.velocity)
            let sliced = e.decay > 0
            drumVoices[slot(drumVoices)].start(p.buffer, ratio: 1, gain: s.gain * p.gain * (0.3 + 0.7 * e.velocity) * e.gain,
                                               heldFrames: sliced ? Int((e.span * sampleRate).rounded()) : .max,
                                               releaseSeconds: s.kit.release, group: s.group, age: age, sampleRate: sampleRate,
                                               delay: delay, aux: s.aux, pan: e.pan,
                                               from: sliced ? (e.from * p.buffer.rate).rounded() : 0, decay: e.decay)
        case .bass:
            // Monophonic: the new note cuts the last one.
            for i in bassVoices.indices where bassVoices[i].active {
                bassVoices[i].stop(releaseSeconds: 0.012, sampleRate: sampleRate)
            }
            play(e.instrument, note: e.value + transpose, velocity: e.velocity, held: held, live: false, in: bassVoices, bus: .bass,
                 gain: e.gain, tick: Double(e.tick), delay: delay)
        case .keys:
            play(e.instrument, note: e.value + transpose, velocity: e.velocity, held: held, live: false, in: keyVoices, bus: .keys,
                 gain: e.gain, tick: Double(e.tick), delay: delay)
        case .horns:
            play(e.instrument, note: e.value + transpose, velocity: e.velocity, held: held, live: false, in: hornVoices, bus: .horns,
                 gain: e.gain, tick: Double(e.tick), delay: delay)
        case .monitor:
            break
        }
    }

    /// Starts a pitched note on instrument `index`: the same note still sounding is damped first
    /// (a key restruck). The live stab reads its breath at `tick` (the song's, from its top).
    private func play(_ index: Int, note: Int, velocity: Float, held: Int, live: Bool,
                      in pool: UnsafeMutableBufferPointer<SampleVoice>, bus: Channel, gain: Float = 1, tick: Double, delay: Int = 0,
                      muffle: Bool = false) {
        age += 1
        if let rack, kinds[index] != .sample, kinds[index] != .dubStab {
            // The rack's voices, in the reference's own units: your keys bring their trim.
            let level = gain * (bus == .monitor ? monitorTrim : 1)
            let offset = chunkOffset + delay
            switch kinds[index] {
            case .rackHit:
                if let inst = instruments[index] { rack.hit(inst.pick(note: note, velocity: 1).buffer, gain: velocity * level, offset: offset) }
            case .rackStab:
                rack.note(note, velocity: velocity, gain: level, offset: offset, live: live)
            case .rackAcid:
                if muffle { rack.muffleNext() }
                rack.acid(note, velocity: velocity, gain: level, held: held, offset: offset, live: live)
            case .rackBass:
                rack.bass(note, velocity: velocity, gain: level, held: held, offset: offset, live: live)
            case .rackPad:
                rack.pad(note, velocity: velocity, gain: level, held: held, offset: offset, live: live || bus == .monitor)
            default:
                rack.pluck(note, velocity: velocity, gain: level, held: held, offset: offset, live: live)
            }
            return
        }
        guard let inst = (bus == .monitor ? monitorOverride : nil) ?? instruments[index] else {
            guard let stab else { return }
            let b = bus.rawValue
            for i in stabVoices.indices where stabVoices[i].active && stabVoices[i].bus == b && stabVoices[i].note == note {
                stabVoices[i].stop()
                stabVoices[i].note = -1
            }
            let local = (tick.truncatingRemainder(dividingBy: Double(loopTicks)) + Double(loopTicks))
                .truncatingRemainder(dividingBy: Double(loopTicks))
            var slot = 0
            for i in stabVoices.indices {
                if !stabVoices[i].active { slot = i; break }
                if stabVoices[i].age < stabVoices[slot].age { slot = i }
            }
            stabVoices[slot].start(note: note, velocity: velocity, breath: stab.breath(tick: local, ticksPerBar: ticksPerBar), held: held,
                                   gain: gain, bus: b, live: live, age: age, settings: stab, sampleRate: sampleRate)
            return
        }
        for i in pool.indices where pool[i].active && pool[i].note == note {
            pool[i].stop(releaseSeconds: 0.03, sampleRate: sampleRate)
            pool[i].note = -1
        }
        let p = inst.pick(note: note, velocity: velocity)
        // Level follows velocity on top of the layer's own loudness. Over a record every pitched
        // note (your keys above all) is tuned to it.
        let k = slot(pool)
        pool[k].start(p.buffer, ratio: p.ratio * (record?.tune ?? 1), gain: p.gain * gain * (0.35 + 0.65 * p.velocity), heldFrames: held,
                      releaseSeconds: inst.release, note: note, live: live, sustain: true, age: age, sampleRate: sampleRate,
                      delay: delay)
        if muffle { pool[k].muffle(hz: Self.muffleHz, sampleRate: sampleRate) }
    }

    /// A free voice, or the oldest one.
    private func slot(_ pool: UnsafeMutableBufferPointer<SampleVoice>) -> Int {
        var oldest = 0
        for i in pool.indices {
            if !pool[i].active { return i }
            if pool[i].age < pool[oldest].age { oldest = i }
        }
        return oldest
    }

    private func renderVoices(from a: Int, to b: Int) {
        guard b > a else { return }
        let c = maxChunk
        for i in drumVoices.indices where drumVoices[i].active {
            if drumVoices[i].aux >= 0, let rack {
                let (l, r) = rack.bus(drumVoices[i].aux)
                drumVoices[i].render(l, r, from: a, to: b)
            } else {
                drumVoices[i].render(busL, busR, from: a, to: b)
            }
        }
        for i in bassVoices.indices where bassVoices[i].active {
            bassVoices[i].render(busL + c, busR + c, from: a, to: b)
        }
        for i in keyVoices.indices where keyVoices[i].active {
            keyVoices[i].render(busL + 2 * c, busR + 2 * c, from: a, to: b)
        }
        for i in hornVoices.indices where hornVoices[i].active {
            hornVoices[i].render(busL + 3 * c, busR + 3 * c, from: a, to: b)
        }
        for i in monitorVoices.indices where monitorVoices[i].active {
            monitorVoices[i].render(busL + 4 * c, busR + 4 * c, from: a, to: b)
        }
        for i in stabVoices.indices where stabVoices[i].active {
            let k = stabVoices[i].bus * c
            stabVoices[i].render(busL + k, busR + k, from: a, to: b)
        }
    }

    /// Buses → output: channel gains glide (~5 ms) toward 0 when muted, the sidechain dips the
    /// ducked channels after every kick, the dub send takes its share of each channel after
    /// that and the chamber's return joins the sum, meters take the peak, and a soft knee above
    /// 0.8 keeps the sum under 1.
    private func mixDown(_ n: Int, outL: UnsafeMutablePointer<Float>, outR: UnsafeMutablePointer<Float>) {
        let c = maxChunk
        let glide = Float(1 - exp(-1 / (0.005 * sampleRate)))
        for i in 0..<n {
            outL[i] = 0
            outR[i] = 0
            sendL[i] = 0
            sendR[i] = 0
        }
        // The duck envelope: 1 right after a kick, back toward 0 with the release.
        let chunkStart = frame
        var nextKick = 0
        if duckShape.attack > 0 {
            // The shaped envelope: each kick's own curve from its frame, the larger of the last two.
            let attack = Float(duckShape.attack * sampleRate), hold = Float(duckShape.hold * sampleRate)
            let length = duckShape.length > 0 ? Float(duckShape.length * sampleRate) : .infinity
            let logDecay = logf(duckDecay)
            func curve(_ t: Float) -> Float {
                t < 0 || t >= length ? 0 : min(t / attack, 1) * expf(max(t - hold, 0) * logDecay)
            }
            // The second envelope (`Duck.second`), from the same kicks in its own shape.
            let second = duckSecond
            let attack2 = Float((second?.attack ?? 1) * sampleRate), hold2 = Float((second?.hold ?? 0) * sampleRate)
            let length2 = Float((second?.length ?? 0) * sampleRate)
            let logDecay2 = Float(-1 / ((second?.release ?? 1) * sampleRate))
            func curve2(_ t: Float) -> Float {
                t < 0 || t >= length2 ? 0 : min(t / attack2, 1) * expf(max(t - hold2, 0) * logDecay2)
            }
            var last = lastKick, previous = previousKick
            for i in 0..<n {
                if nextKick < chunkKickCount, chunkKicks[nextKick] - chunkStart <= Int64(i) {
                    previous = last
                    last = chunkKicks[nextKick]
                    nextKick += 1
                }
                let now = chunkStart + Int64(i)
                kickEnv[i] = max(curve(Float(now - last)), curve(Float(now - previous)))
                kickEnv2[i] = second == nil ? kickEnv[i] : max(curve2(Float(now - last)), curve2(Float(now - previous)))
            }
            if nextKick > 1 { previousKick = chunkKicks[nextKick - 2] } else if nextKick == 1 { previousKick = lastKick }
        } else {
            var e = Float(pow(Double(duckDecay), Double(max(0, chunkStart - lastKick))))
            for i in 0..<n {
                if nextKick < chunkKickCount, chunkKicks[nextKick] - chunkStart <= Int64(i) {
                    e = 1
                    nextKick += 1
                }
                kickEnv[i] = e
                kickEnv2[i] = e
                e *= duckDecay
            }
        }
        // The record: the file as it is, at its own level at the output. It rides the drums
        // channel's fader (its mute, the band's trim from Settings, the master's knee) but not
        // its duck, amp or send, and not the room (`Events.hasDub`).
        var recordScale: Float = 0
        if record != nil || recordVoice.track != nil {
            recL.update(repeating: 0, count: n)
            recR.update(repeating: 0, count: n)
            if recordVoice.render(recL, recR, n: n, start: chunkStart, record: record, origin: recordOrigin, running: playing,
                                  fade: recordFade) {
                recordScale = 1 / (mix[Channel.drums.rawValue] * master)
            }
        }
        let dub = chamber.settings != nil
        for ch in Channel.allCases {
            let k = ch.rawValue
            let l = busL + k * c
            let r = busR + k * c
            if amps[k].active { amps[k].process(l, r, n: n) }
            // A rack runs at the reference's own levels: the band's trim comes after its master.
            let trim = ch == .monitor ? monitorTrim : rack != nil ? 1 : bandTrim
            let audible: Float = rack?.passes(ch.stem) ?? true ? 1 : 0
            let target: Float = muted & ch.bit == 0 ? mix[k] * trim : 0
            var g = gain(ch)
            var level = self.level(ch)
            let depth = duck[k]
            let send = dub ? sends[k] : 0
            let rec: Float = ch == .drums ? recordScale : 0
            for i in 0..<n {
                g += (target - g) * glide
                let d: Float = 1 - depth * kickEnv[i]
                let sl = l[i] * g * d, sr = r[i] * g * d
                outL[i] += sl * audible
                outR[i] += sr * audible
                if send > 0 {
                    sendL[i] += sl * send
                    sendR[i] += sr * send
                }
                level = max(abs(sl), level * levelDecay)
                if rec > 0 {
                    // The fader's share (mute, trim), undone for the master's gain.
                    let k = g * rec
                    outL[i] += recL[i] * k
                    outR[i] += recR[i] * k
                    level = max(abs(recL[i] * k * master), level)
                }
            }
            setGain(ch, g)
            setLevel(ch, level)
        }
        // The kicks this chunk reached are done; the ones past it wait for theirs.
        if nextKick > 0 { lastKick = chunkKicks[nextKick - 1] }
        for i in nextKick..<chunkKickCount { chunkKicks[i - nextKick] = chunkKicks[i] }
        chunkKickCount -= nextKick
        if dub {
            chamber.process(sendL: sendL, sendR: sendR, kick: kickEnv, n: n, samplesPerBeat: samplesPerTick * Double(ticksPerBeat),
                            playing: playing, outL: outL, outR: outR)
        }
        if let rack {
            // The console adds its buses and runs its own master (no knee: it has the reference's).
            let tick = playing ? tickAt(frame: frame) : heldTick
            rack.process(n, tick: tick, ticksPerFrame: playing ? 1 / samplesPerTick : 0, ticksPerBar: ticksPerBar,
                         samplesPerBeat: samplesPerTick * Double(ticksPerBeat), kick: kickEnv, kick2: kickEnv2,
                         drums: channelGain.0 / mix[0], keys: channelGain.2 / mix[2], trim: bandTrim, outL: outL, outR: outR)
            return
        }
        for i in 0..<n {
            outL[i] = Self.softClip(outL[i] * master / knee) * knee
            outR[i] = Self.softClip(outR[i] * master / knee) * knee
        }
    }

    @inline(__always) private static func softClip(_ x: Float) -> Float {
        let a = abs(x)
        if a <= 0.8 { return x }
        let y = 0.8 + 0.2 * tanh((a - 0.8) / 0.2)
        return x < 0 ? -y : y
    }

    private func gain(_ ch: Channel) -> Float {
        switch ch {
        case .drums: channelGain.0
        case .bass: channelGain.1
        case .keys: channelGain.2
        case .horns: channelGain.3
        case .monitor: channelGain.4
        }
    }

    private func setGain(_ ch: Channel, _ v: Float) {
        switch ch {
        case .drums: channelGain.0 = v
        case .bass: channelGain.1 = v
        case .keys: channelGain.2 = v
        case .horns: channelGain.3 = v
        case .monitor: channelGain.4 = v
        }
    }

    private func level(_ ch: Channel) -> Float {
        switch ch {
        case .drums: levels.0
        case .bass: levels.1
        case .keys: levels.2
        case .horns: levels.3
        case .monitor: levels.4
        }
    }

    private func setLevel(_ ch: Channel, _ v: Float) {
        switch ch {
        case .drums: levels.0 = v
        case .bass: levels.1 = v
        case .keys: levels.2 = v
        case .horns: levels.3 = v
        case .monitor: levels.4 = v
        }
    }

    // MARK: Commands

    private func apply(_ c: EngineCommand) {
        switch c {
        case .play:
            guard !playing else { return }
            playing = true
            anchorFrame = frame
            anchorTick = heldTick
            // A record rolls from the place in its file the map gives the tick.
            if record != nil { rollRecord(from: heldTick) }
            nextBeatTick = Int((heldTick / Double(ticksPerBeat)).rounded(.up)) * ticksPerBeat
            reanchor()
        case .pause:
            guard playing else { return }
            heldTick = tickAt(frame: frame)
            playing = false
            releaseBand()
            holdRecord()
            reanchor()
        case .stop:
            playing = false
            heldTick = 0
            nextEvent = 0
            loopBase = 0
            nextBeatTick = 0
            // Nothing waiting for a downbeat survives a stop: a lesson's tempo change left
            // pending here used to land on bar 1 of the next song and play it at the lesson's
            // tempo (Slow Burn at 90 instead of 68, 2026-10-31).
            pendingTempo = 0
            pendingUnmute = 0
            previousBeat = .init()
            lastBeat = .init()
            scheduledCount = 0
            epoch += 1
            silenceFrom = 0
            silenceTo = 0
            releaseBand()
            rack?.reset()
            lastKick = .min / 2
            previousKick = .min / 2
            chunkKickCount = 0
            holdRecord()
            reanchor()
        case .countIn(let beats):
            guard !playing, beats > 0 else { return }
            // The cursor stays where it sits, so the bars before it don't sound under the clicks.
            let from = heldTick
            heldTick = from - Double(beats * ticksPerBeat)
            for b in 0..<beats {
                schedule(Scheduled(tick: from - Double((beats - b) * ticksPerBeat), note: 0, velocity: b == 0 ? 1 : 0.7,
                                   lengthTicks: 0, click: true))
            }
            holdRecord()
            reanchor()
        case .seek(let tick):
            if playing {
                playing = false
                releaseBand()
            }
            heldTick = tick
            scheduledCount = 0
            nextBeatTick = Int((heldTick / Double(ticksPerBeat)).rounded(.up)) * ticksPerBeat
            repositionCursor()
            holdRecord()
            reanchor()
        case .tempo(let bpm):
            // A record plays at its own speed: its map is the tempo.
            if record != nil { break }
            if playing {
                pendingTempo = bpm == tempo ? 0 : bpm
            } else {
                tempo = bpm
                pendingTempo = 0
                samplesPerTick = sampleRate * 60 / (tempo * Double(ticksPerBeat))
                anchor.tempo = tempo
            }
        case .mute(let ch, let on):
            if on {
                muted |= ch.bit
                pendingUnmute &= ~ch.bit
            } else if playing {
                pendingUnmute |= ch.bit & muted
            } else {
                muted &= ~ch.bit
            }
        case .noteOn, .noteOff, .schedule, .click:
            break  // placed in time by `render`
        case .muffleFills(let on):
            muffleFills = on
        case .outputLatency(let s):
            latencySeconds = s
        case .silence(let from, let to):
            silenceFrom = from
            silenceTo = to
        case .trim(let band, let monitor):
            bandTrim = band
            monitorTrim = monitor
        case .transpose(let n):
            transpose = n
        case .monitor(let inst):
            monitorOverride = inst
        case .band(let e):
            // The new band from the same tick: the event cursor moves to where the transport is.
            // Its kit and instruments come with it; voices still sounding keep their buffers.
            let tick = playing ? tickAt(frame: frame) : heldTick
            let hadRecord = record != nil
            record = e.record
            bandSerial = e.serial
            bandsApplied += 1
            if record != nil {
                // The record is the clock from here: nothing waits for a downbeat.
                pendingTempo = 0
                if playing {
                    rollRecord(from: tick)
                    reanchor()
                } else {
                    holdRecord()
                    anchor.tempo = tempo
                }
            } else if hadRecord {
                // Back to a band with a tempo of its own: a whole number again, from where it is.
                tempo = tempo.rounded()
                samplesPerTick = sampleRate * 60 / (tempo * Double(ticksPerBeat))
                if playing {
                    anchorFrame = frame
                    anchorTick = tick
                    reanchor()
                } else {
                    anchor.tempo = tempo
                }
            }
            events = e.buffer
            drumSounds = e.drumSounds
            clickSound = e.clickSound
            instruments = e.instruments
            kinds = e.kinds
            rack = e.rack
            rack?.reset()
            duckSecond = e.duckSecond
            duckShape = e.duckShape
            stab = e.stab
            monitor = e.monitor
            monitorGain = e.monitorGain
            duck = e.duck
            duckDecay = Float(exp(-1 / (e.duckRelease * sampleRate)))
            sends = e.sends
            knee = e.knee
            chamber.configure(e.dub)
            for (amp, s) in zip(amps, e.amps) { amp.configure(s) }
            loopTicks = e.loopTicks
            chorusBars = e.chorusBars
            repositionCursor()
        }
    }

    /// The band's event cursor moves to where the transport is (a new band, or a seek).
    private func repositionCursor() {
        let t = playing ? tickAt(frame: frame) : heldTick
        let local = ((t.truncatingRemainder(dividingBy: Double(loopTicks))) + Double(loopTicks)).truncatingRemainder(dividingBy: Double(loopTicks))
        loopBase = Int((t - local).rounded())
        var i = 0
        while i < events.count && Double(events[i].tick) < local { i += 1 }
        if i == events.count {
            i = 0
            loopBase += loopTicks
        }
        nextEvent = i
    }

    private func startLive(_ note: Int, velocity: Float) {
        play(monitor, note: note, velocity: velocity, held: .max, live: true, in: monitorVoices, bus: .monitor, gain: monitorGain,
             tick: playing ? tickAt(frame: frame) : heldTick)
    }

    private func stopLive(_ note: Int) {
        let release = (monitorOverride ?? instruments[monitor])?.release ?? 0
        for i in monitorVoices.indices where monitorVoices[i].active && monitorVoices[i].live && monitorVoices[i].note == note {
            monitorVoices[i].stop(releaseSeconds: release, sampleRate: sampleRate)
            monitorVoices[i].live = false
        }
        let b = Channel.monitor.rawValue
        for i in stabVoices.indices where stabVoices[i].active && stabVoices[i].live && stabVoices[i].bus == b && stabVoices[i].note == note {
            stabVoices[i].stop()
            stabVoices[i].live = false
        }
        rack?.release(note, offset: chunkOffset)
    }

    private func releaseBand() {
        for i in drumVoices.indices where drumVoices[i].active { drumVoices[i].stop(releaseSeconds: 0.05, sampleRate: sampleRate) }
        for i in bassVoices.indices where bassVoices[i].active { bassVoices[i].stop(releaseSeconds: 0.03, sampleRate: sampleRate) }
        for i in keyVoices.indices where keyVoices[i].active { keyVoices[i].stop(releaseSeconds: 0.15, sampleRate: sampleRate) }
        for i in hornVoices.indices where hornVoices[i].active { hornVoices[i].stop(releaseSeconds: 0.08, sampleRate: sampleRate) }
        let monitorBus = Channel.monitor.rawValue
        for i in stabVoices.indices where stabVoices[i].active && stabVoices[i].bus != monitorBus { stabVoices[i].stop() }
        rack?.releaseBand()
    }

    private func publish(hostTime: UInt64?, frames: Int) {
        func db(_ x: Float) -> Float { x < 0.000001 ? -120 : 20 * log10(x) }
        _ = published.withLockIfAvailable { s in
            s.playing = playing
            s.epoch = epoch
            s.tempo = tempo
            s.pendingTempo = pendingTempo
            s.lastBeat = lastBeat
            s.previousBeat = previousBeat
            s.levels = (db(levels.0), db(levels.1), db(levels.2), db(levels.3), db(levels.4))
            s.muted = muted
            s.pendingUnmute = pendingUnmute
            s.sampleRate = sampleRate
            if let hostTime {
                // The buffer that just rendered reaches the speaker `latency` after its host time.
                s.refFrame = frame - Int64(frames)
                s.refHostTime = hostTime + UInt64(latencySeconds * hostTicksPerSecond)
            }
            s.anchor = anchor
            s.previousAnchor = previousAnchor
            s.olderAnchors = olderAnchors
            s.olderCount = olderCount
            s.bandSerial = bandSerial
            s.bandsApplied = bandsApplied
            s.recordSerials = (record?.serial ?? 0, recordVoice.serial)
        }
    }
}
