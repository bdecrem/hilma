import AVFoundation

/// A band's record (`BandData.Record`) as the renderer plays it: the recording in memory as
/// 16-bit integers at its own rate (mono points both sides at one channel), and its beats as
/// engine frames from the file's start. Built on the main thread by `BandRenderer.load`; the
/// samples are freed when the last owner lets go, which `AudioEngine` keeps on the main thread
/// (a replaced record waits there until the render thread has let go of it).
///
/// The record is the clock: beat `b` of the transport sits at `origin + frame(ofBeat: b)`, where
/// `origin` is the engine frame at which the file starts while the transport rolls. Every beat's
/// frame comes from the one origin, so the tick grid and the audio cannot drift apart.
final class RecordTrack {
    private static var nextSerial = 0

    /// Tells this record apart from every other one loaded (the render thread publishes the
    /// serials it still reads).
    let serial: Int
    let left: UnsafeMutablePointer<Int16>
    let right: UnsafeMutablePointer<Int16>
    /// Frames in the file (one guard sample after them, for the interpolation).
    let count: Int
    /// File frames per engine frame: exactly 1 when the file is at the engine's rate.
    let ratio: Double
    /// The record's level at the output (`gainDb`).
    let gain: Float
    /// What a pitched note is multiplied by to sit with the record (`cents` from A440).
    let tune: Double
    /// Beat `i` in engine frames from the file's start, rounded once at load.
    private let beats: UnsafeMutableBufferPointer<Int64>

    init(_ record: BandData.Record, sampleRate: Double) {
        Self.nextSerial += 1
        serial = Self.nextSerial
        guard let url = Bundle.main.url(forResource: record.file, withExtension: "caf") else {
            fatalError("record \(record.file).caf is not in the bundle")
        }
        do {
            let file = try AVAudioFile(forReading: url, commonFormat: .pcmFormatInt16, interleaved: false)
            let format = file.processingFormat
            let n = Int(file.length)
            let stereo = format.channelCount > 1
            let l = UnsafeMutablePointer<Int16>.allocate(capacity: n + 1)
            let r = stereo ? UnsafeMutablePointer<Int16>.allocate(capacity: n + 1) : l
            // In pieces, so loading never holds the file twice.
            let piece: AVAudioFrameCount = 1 << 16
            guard let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: piece) else { fatalError("record \(record.file): no buffer") }
            var at = 0
            while at < n {
                try file.read(into: buf, frameCount: min(piece, AVAudioFrameCount(n - at)))
                let got = Int(buf.frameLength)
                if got == 0 { break }
                let ch = buf.int16ChannelData!
                (l + at).update(from: ch[0], count: got)
                if stereo { (r + at).update(from: ch[1], count: got) }
                at += got
            }
            // A short read leaves silence, never garbage.
            if at < n {
                (l + at).update(repeating: 0, count: n - at)
                if stereo { (r + at).update(repeating: 0, count: n - at) }
            }
            l[n] = 0
            r[n] = 0
            left = l
            right = r
            count = n
            ratio = format.sampleRate / sampleRate
        } catch {
            fatalError("record \(record.file): \(error)")
        }
        gain = Float(pow(10, (record.gainDb ?? 0) / 20))
        tune = pow(2, (record.cents ?? 0) / 1200)
        beats = .allocate(capacity: record.beats.count)
        for (i, s) in record.beats.enumerated() { beats[i] = Int64((s * sampleRate).rounded()) }
    }

    deinit {
        if right != left { right.deallocate() }
        left.deallocate()
        beats.deallocate()
    }

    /// Beat `b`'s engine frame from the file's start; before the first beat (the count-in) at
    /// the first beat's length, past the last at the last one's.
    @inline(__always) func frame(ofBeat b: Int) -> Int64 {
        let n = beats.count
        if b < 0 { return beats[0] + Int64(b) * (beats[1] - beats[0]) }
        if b >= n { return beats[n - 1] + Int64(b - n + 1) * (beats[n - 1] - beats[n - 2]) }
        return beats[b]
    }

    /// Engine frames a tick lasts inside beat `b`.
    @inline(__always) func samplesPerTick(beat b: Int, ticksPerBeat: Int) -> Double {
        Double(frame(ofBeat: b + 1) - frame(ofBeat: b)) / Double(ticksPerBeat)
    }
}

/// Plays the band's record on the render thread. While the transport rolls, the file position of
/// engine frame `f` is `(f − origin) × ratio`: a pure function of the frame, so the samples go out
/// untouched at rate 1 (a clean linear read between rates) and stay on the beat map. Held, it is
/// silent. Every start, stop and jump fades over `fade` (5 ms): a stop keeps reading where it was
/// while it fades out, and a jump fades the old place out before the new one fades in. No
/// allocation; the track is kept alive by its band.
struct RecordVoice {
    private(set) var track: RecordTrack?
    /// The file position of the next frame, while fading out (following, it comes from `origin`).
    private var pos = 0.0
    private var level: Float = 0
    /// Reading the rolling transport's place, from `origin`.
    private var following = false
    private var origin: Int64 = 0

    /// The serial of the record this voice may still read (0: none).
    var serial: Int { track?.serial ?? 0 }

    /// Adds `n` frames from engine frame `start` into `l` / `r` (zeroed by the caller): `record` is
    /// the band's, `origin` where its file starts while `running`. Returns whether it added
    /// anything.
    mutating func render(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, n: Int, start: Int64,
                         record: RecordTrack?, origin: Int64, running: Bool, fade: Float) -> Bool {
        // Another band's record takes over once this one is silent.
        if track !== record, level == 0 {
            track = record
            following = false
        }
        guard let t = track else { return false }
        let mine = running && t === record
        // Stopped, or moved while sounding (a jump): fade out from where it was first.
        if !mine || origin != self.origin { following = false }
        if mine, !following, level == 0 {
            following = true
            self.origin = origin
        }
        if !following, level == 0 { return false }
        let ratio = t.ratio, count = t.count
        let gain = t.gain / 32768
        let bl = t.left, br = t.right
        for i in 0..<n {
            if following { pos = Double(start + Int64(i) - self.origin) * ratio }
            let target: Float = following ? 1 : 0
            if level < target { level = min(target, level + fade) } else if level > target { level = max(target, level - fade) }
            if level > 0, pos >= 0 {
                let ip = Int(pos)
                if ip < count {
                    let fr = Float(pos - Double(ip))
                    var sl = Float(bl[ip]), sr = Float(br[ip])
                    if fr > 0 {
                        sl += (Float(bl[ip + 1]) - sl) * fr
                        sr += (Float(br[ip + 1]) - sr) * fr
                    }
                    let g = gain * level
                    l[i] += sl * g
                    r[i] += sr * g
                }
            }
            if !following {
                pos += ratio
                if level == 0 {
                    // The fade-out is done: in at the new place, or quiet.
                    guard mine else { return true }
                    following = true
                    self.origin = origin
                }
            }
        }
        return true
    }
}
