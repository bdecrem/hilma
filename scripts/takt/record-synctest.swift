// The record engine's check (Takt's Stage songs whose band is a real recording, `BandData.record`).
// Driven by scripts/takt/record-synctest.sh, which builds, renders and cleans up; this tool makes
// the synthetic record and measures the renders.
//
//   swiftc -O scripts/takt/record-synctest.swift -o /tmp/record-synctest
//   record-synctest make <takt-dir> <wav-out>        # the record as a 16-bit WAV (the .sh makes it ALAC),
//                                                     # Takt/Content/song-synctest.json (cents 0) and
//                                                     # song-synctest-sharp.json (cents 50)
//   record-synctest fills <from-beat> <to-beat>       # RenderScript items: a piano note on each beat's tick
//   record-synctest sync <with-record.wav> <keys-only.wav> <one-note.wav> <start-s> [from-s [to-s]] [-v]  # click vs piano, per beat
//   record-synctest pitch <cents0.wav> <cents50.wav>  # the monitor's fundamental in each, and the cents between
//   record-synctest identity <record-only.wav> <record.wav> <gainDb>    # the render's record against the file
//   record-synctest compare <a.wav> <b.wav>           # largest sample difference
//
// The record: 2 s of lead-in, then 72 beats whose tempo drifts 110 → 125 → 105 bpm with ±2.5 %
// jitter on every beat, a sharp click on each (a 2.5 kHz cosine from its peak, 2 ms decay) that
// starts exactly on its beat's sample, over a quiet bed of noise and a 110 Hz hum, at 44.1 kHz mono.
import AVFoundation

let fileRate = 44100.0
let lead = 2.0
let beatCount = 73  // 18 bars of 4 and the end of the last
let bars = 18

func beatSamples() -> [Int] {
    var seed: UInt32 = 12345
    func rnd() -> Double {  // -1...1
        seed = seed &* 1664525 &+ 1013904223
        return Double(seed >> 8) / Double(1 << 24) * 2 - 1
    }
    var t = lead
    var out: [Int] = []
    for i in 0..<beatCount {
        out.append(Int((t * fileRate).rounded()))
        let tempo = i < 24 ? 110 + 15 * Double(i) / 24 : 125 - 20 * Double(i - 24) / 48
        t += 60 / tempo * (1 + 0.025 * rnd())
    }
    return out
}

func readMono(_ path: String) -> (x: [Float], rate: Double) {
    let file = try! AVAudioFile(forReading: URL(fileURLWithPath: path))
    let buf = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length))!
    try! file.read(into: buf)
    let n = Int(buf.frameLength)
    return (Array(UnsafeBufferPointer(start: buf.floatChannelData![0], count: n)), file.processingFormat.sampleRate)
}

func readStereo(_ path: String) -> (l: [Float], r: [Float], rate: Double) {
    let file = try! AVAudioFile(forReading: URL(fileURLWithPath: path))
    let buf = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length))!
    try! file.read(into: buf)
    let n = Int(buf.frameLength)
    let ch = buf.floatChannelData!
    let r = file.processingFormat.channelCount > 1 ? ch[1] : ch[0]
    return (Array(UnsafeBufferPointer(start: ch[0], count: n)), Array(UnsafeBufferPointer(start: r, count: n)), file.processingFormat.sampleRate)
}

/// Onsets: where |x| first crosses `level` after `quiet` seconds under it, the crossing
/// interpolated between the two samples (seconds).
func crossings(_ x: [Float], rate: Double, level: Float, quiet: Double) -> [Double] {
    var out: [Double] = []
    var lastAbove = -Int.max / 2
    let gap = Int(quiet * rate)
    for i in 1..<x.count {
        let a = abs(x[i])
        if a >= level {
            if i - lastAbove > gap {
                let b = abs(x[i - 1])
                let frac = Double((level - b) / max(a - b, 1e-12))
                out.append((Double(i - 1) + frac) / rate)
            }
            lastAbove = i
        }
    }
    return out
}

let args = CommandLine.arguments
guard args.count >= 2 else { print("usage: see the header"); exit(2) }

switch args[1] {
case "make":
    let dir = args[2], wav = args[3]
    let beats = beatSamples()
    let n = beats.last! + Int(1.5 * fileRate)
    var x = [Float](repeating: 0, count: n)
    var seed: UInt32 = 777
    for i in 0..<n {
        seed = seed &* 1664525 &+ 1013904223
        let noise = Float(Double(seed >> 8) / Double(1 << 24) * 2 - 1)
        x[i] = 0.004 * noise + 0.004 * Float(sin(2 * Double.pi * 110 * Double(i) / fileRate))
    }
    for b in beats {
        for k in 0..<Int(0.02 * fileRate) where b + k < n {
            let t = Double(k) / fileRate
            x[b + k] += Float(0.3 * cos(2 * Double.pi * 2500 * t) * exp(-t / 0.002))
        }
    }
    let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: fileRate, channels: 1, interleaved: false)!
    let file = try! AVAudioFile(forWriting: URL(fileURLWithPath: wav), settings: [
        AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: fileRate, AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 16,
    ], commonFormat: .pcmFormatFloat32, interleaved: false)
    let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(n))!
    buf.frameLength = AVAudioFrameCount(n)
    x.withUnsafeBufferPointer { buf.floatChannelData![0].update(from: $0.baseAddress!, count: n) }
    try! file.write(from: buf)
    let seconds = beats.map { String(format: "%.9f", Double($0) / fileRate) }.joined(separator: ", ")
    let notes = (0..<(bars - 1) * 4).map { "{\"t\": \($0 * 12), \"n\": 60, \"len\": 6, \"lv\": 1, \"f\": 1, \"r\": \"root\"}" }.joined(separator: ", ")
    for (name, cents) in [("song-synctest", 0), ("song-synctest-sharp", 50)] {
        let json = """
        {"name": "\(name)", "ticksPerBeat": 12, "beatsPerBar": 4, "bars": \(bars),
         "form": [\(Array(repeating: "\"C\"", count: bars).joined(separator: ", "))],
         "sounds": {"xstick": {"kit": "xstick", "gainDb": -5}},
         "instruments": {"keys": "piano", "monitor": "piano"},
         "record": {"file": "rec-synctest", "cents": \(cents), "gainDb": -6.0, "beats": [\(seconds)]},
         "channels": {"drums": [], "bass": [], "keys": [], "horns": []},
         "song": {"title": "Sync Test", "style": "Test", "key": "C", "tempo": 115, "art": "river", "line": "The record engine's check.",
                  "sections": [{"bar": 0, "name": "Head"}],
                  "parts": {"chords": {"title": "Chords", "monitor": "piano", "channel": "keys", "notes": [\(notes)]}}}}
        """
        try! json.write(toFile: "\(dir)/Takt/Content/\(name).json", atomically: true, encoding: .utf8)
    }
    print("record: \(String(format: "%.2f", Double(n) / fileRate)) s, \(beats.count) beats from \(lead) s, tempo 110 → 125 → 105 with jitter")

case "fills":
    let from = Int(args[2])!, to = Int(args[3])!
    print((from...to).map { "0:fill=60@0.8@\($0 * 12)@3" }.joined(separator: ","))

case "sync":
    // The record alone is the difference of the two renders (the second has the drums channel,
    // which the record rides, muted); the keys alone are the second.
    // Optional: only the stretch from `from-s` to `to-s` (a run between a seek and the end, say).
    let a = readMono(args[2]), b = readMono(args[3])
    let verbose = args.contains("-v")
    let window = args.dropFirst(6).filter { $0 != "-v" }.compactMap(Double.init)
    let lo = Int((window.first ?? 0) * a.rate)
    let n = min(a.x.count, b.x.count, window.count > 1 ? Int(window[1] * a.rate) : .max)
    var rec = [Float](repeating: 0, count: n)
    for i in lo..<n { rec[i] = a.x[i] - b.x[i] }
    var keys = [Float](repeating: 0, count: n)
    for i in lo..<n { keys[i] = b.x[i] }
    let clicks = crossings(rec, rate: a.rate, level: 0.05, quiet: 0.1)
    guard let firstClick = clicks.first else { print("FAIL: no record clicks"); exit(1) }
    // The keys: each note found where it crosses a quarter of its peak (the count-in's clicks, on
    // the same bus, come before the first beat and are left out), then placed exactly by matching
    // the first 20 ms of the same note rendered alone from a known frame (the template): the
    // offset with the best correlation, refined between samples. A threshold alone jumps a
    // quarter period (~1 ms on C4) when the last note's tail adds to the attack.
    let one = readMono(args[4])
    let t0 = Int((Double(args[5])! * one.rate).rounded())
    let len = Int(0.02 * one.rate)
    let template = Array(one.x[t0..<(t0 + len)])
    let lag = (crossings(one.x, rate: one.rate, level: 0.25 * (one.x.map(abs).max() ?? 1), quiet: 0.1).first ?? 0) - Double(t0) / one.rate
    let from = max(0, Int((firstClick - 0.05) * b.rate))
    let peak = keys[from...].map(abs).max() ?? 1
    let notes = crossings(Array(keys[from...]), rate: b.rate, level: 0.25 * peak, quiet: 0.1).map { $0 + Double(from) / b.rate }
    func corr(_ s: Int) -> Double {
        guard s >= 0, s + len <= keys.count else { return -1 }
        var xy = 0.0, xx = 0.0, yy = 0.0
        for i in 0..<len {
            let x = Double(keys[s + i]), y = Double(template[i])
            xy += x * y; xx += x * x; yy += y * y
        }
        return xy / max((xx * yy).squareRoot(), 1e-12)
    }
    let reach = Int(0.003 * b.rate)
    // An onset that does not look like the note (correlation under 0.95) is not a piano note: the
    // count-in's clicks after a seek, which share the bus. Left out, and counted.
    var worstCorr = 1.0, notPiano = 0
    let starts: [Double] = notes.compactMap { c in
        let guess = Int(((c - lag) * b.rate).rounded())
        var best = guess, bestV = -2.0
        for s in (guess - reach)...(guess + reach) {
            let v = corr(s)
            if v > bestV { bestV = v; best = s }
        }
        if bestV < 0.95 { notPiano += 1; return nil }
        worstCorr = min(worstCorr, bestV)
        let y0 = corr(best - 1), y2 = corr(best + 1)
        let d = y0 - 2 * bestV + y2
        return (Double(best) + (d < 0 ? 0.5 * (y0 - y2) / d : 0)) / b.rate
    }
    if notPiano > 0 { print("\(notPiano) onsets on the keys' bus are not the piano (count-in clicks): left out") }
    var pairs: [(click: Double, offset: Double, index: Int)] = []
    for (i, c) in clicks.enumerated() {
        guard let k = starts.min(by: { abs($0 - c) < abs($1 - c) }), abs(k - c) < 0.03 else { continue }
        pairs.append((c, k - c, i))
    }
    guard pairs.count >= 2 else { print("FAIL: \(clicks.count) clicks, \(notes.count) notes, \(pairs.count) paired"); exit(1) }
    let offs = pairs.map { $0.offset * 1000 }
    let mean = offs.reduce(0, +) / Double(offs.count)
    // Trend: least squares of the offset over time, in ms a minute.
    let ts = pairs.map(\.click)
    let tm = ts.reduce(0, +) / Double(ts.count)
    var sxy = 0.0, sxx = 0.0
    for (t, o) in zip(ts, offs) {
        sxy += (t - tm) * (o - mean)
        sxx += (t - tm) * (t - tm)
    }
    let slope = sxy / sxx * 60
    // Which beats of the record these are: the click intervals against the file's beat intervals
    // (the beats jitter, so the pattern is unique), counting the intervals that match within half
    // a millisecond; an interval with a pause in it matches none and is skipped.
    let file = beatSamples().map { Double($0) / fileRate }
    let gaps = zip(clicks.dropFirst(), clicks).map { $0 - $1 }
    var first = -1, bestHits = -1, intervalErr = 0.0
    for b0 in 0..<max(1, file.count - gaps.count) {
        var hits = 0, w = 0.0
        for j in gaps.indices where b0 + j + 1 < file.count {
            let e = abs(gaps[j] - (file[b0 + j + 1] - file[b0 + j]))
            if e < 0.0005 { hits += 1; w = max(w, e) }
        }
        if hits > bestHits { bestHits = hits; first = b0; intervalErr = w }
    }
    print(String(format: "clicks %d = record beats %d…%d (%d of %d intervals as in the file, within %.3f ms), keys %d, paired %d: record beats %d…%d",
                 clicks.count, first, first + clicks.count - 1, bestHits, gaps.count, intervalErr * 1000, notes.count, pairs.count,
                 first + pairs.first!.index, first + pairs.last!.index))
    print(String(format: "keys − record: mean %+.3f ms, min %+.3f, max %+.3f, trend %+.4f ms/min (notes placed by the lone note's attack, correlation ≥ %.4f)",
                 mean, offs.min()!, offs.max()!, slope, worstCorr))
    if verbose { for (p, o) in zip(pairs, offs) { print(String(format: "  beat %2d  %8.3f s  %+.3f ms", first + p.index, p.click, o)) } }
    let worst = offs.map(abs).max()!
    print(worst <= 2 ? "PASS: every beat within 2 ms" : "FAIL: a beat off by \(worst) ms")

case "pitch":
    // The fundamental by autocorrelation over 0.3…1.3 s (the note sounds from 0.1 s), refined
    // by a parabola through the peak.
    func f0(_ path: String) -> Double {
        let s = readMono(path)
        let from = Int(0.3 * s.rate), len = Int(1.0 * s.rate)
        let x = Array(s.x[from..<(from + len)])
        func ac(_ lag: Int) -> Double {
            var sum = 0.0
            for i in 0..<(len - lag) { sum += Double(x[i]) * Double(x[i + lag]) }
            return sum
        }
        // A4 (440 Hz) within a semitone either way.
        let lo = Int(s.rate / 470), hi = Int(s.rate / 410)
        var best = lo, bestV = -Double.infinity
        for lag in lo...hi { let v = ac(lag); if v > bestV { bestV = v; best = lag } }
        let y0 = ac(best - 1), y1 = bestV, y2 = ac(best + 1)
        let p = Double(best) + 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2)
        return s.rate / p
    }
    let a = f0(args[2]), b = f0(args[3])
    let cents = 1200 * log2(b / a)
    print(String(format: "monitor A4: %.2f Hz at cents 0, %.2f Hz at cents 50: %+.2f cents", a, b, cents))
    print(abs(cents - 50) <= 1 ? "PASS: raised by 50 cents" : "FAIL")

case "identity":
    // The render is the record alone at the file's own rate: it must be the file's samples times
    // the record's gain, shifted to where the transport started it.
    let r = readStereo(args[2]), f = readMono(args[3])
    let gain = Float(pow(10, Double(args[4])! / 20))
    guard r.rate == f.rate else { print("FAIL: render at \(r.rate) Hz, file at \(f.rate) Hz"); exit(1) }
    // The shift: the first click in each.
    let rc = crossings(r.l, rate: r.rate, level: 0.05, quiet: 0.1), fc = crossings(f.x.map { $0 * gain }, rate: f.rate, level: 0.05, quiet: 0.1)
    guard rc.count > 4, fc.count > 4 else { print("FAIL: no clicks"); exit(1) }
    // The render's clicks are a run of the file's; find which, then the whole-sample shift.
    var best = (shift: 0, err: Double.infinity)
    for j in 0..<(fc.count - 3) {
        let shift = Int(((rc[2] - fc[j]) * r.rate).rounded())
        var err = 0.0
        let from = Int(rc[2] * r.rate) + 100, to = min(r.l.count, from + Int(r.rate))
        for i in from..<to where i - shift >= 0 && i - shift < f.x.count { err = max(err, Double(abs(r.l[i] - f.x[i - shift] * gain))) }
        if err < best.err { best = (shift, err) }
    }
    // Then a long stretch, both channels: the largest difference and the correlation.
    let from = Int(rc[2] * r.rate), to = min(r.l.count, f.x.count + best.shift) - Int(0.1 * r.rate)
    var maxDiff = 0.0, sxy = 0.0, sxx = 0.0, syy = 0.0
    for i in from..<to {
        let y = Double(f.x[i - best.shift] * gain)
        for x in [Double(r.l[i]), Double(r.r[i])] {
            maxDiff = max(maxDiff, abs(x - y))
            sxy += x * y; sxx += x * x; syy += y * y
        }
    }
    let corr = sxy / (sxx * syy).squareRoot()
    print(String(format: "%.1f s of the render against the file: largest difference %.2e (%.1f dBFS), correlation %.9f",
                 Double(to - from) / r.rate, maxDiff, 20 * log10(max(maxDiff, 1e-12)), corr))
    print(maxDiff < 1e-4 ? "PASS: the file's samples" : "FAIL")

case "compare":
    let a = readStereo(args[2]), b = readStereo(args[3])
    let n = min(a.l.count, b.l.count)
    var diff: Float = 0, peak: Float = 0
    for i in 0..<n {
        diff = max(diff, abs(a.l[i] - b.l[i]), abs(a.r[i] - b.r[i]))
        peak = max(peak, abs(a.l[i]), abs(a.r[i]))
    }
    print(String(format: "%d frames (%d and %d), peak %.4f, largest difference %.3e%@", n, a.l.count, b.l.count, peak, diff,
                 diff == 0 ? " (identical)" : String(format: " (%.1f dBFS)", 20 * log10(Double(diff)))))

default:
    print("unknown command \(args[1])")
    exit(2)
}
