"""Map a recording for the Stage: where every beat falls, where the bars and the choruses are,
what key it sounds in and which chord each bar of the 12-bar form holds.

    python3 -I map.py <audio> --bpm 78 [--form 12] [--out map.json] [--half]

numpy and ffmpeg only. Nothing here listens: it measures, and prints how sure each answer is.
The numbers go to `<out>` (beats in seconds into the file, the bar phase, the chorus starts,
the tonic, the chord of each bar of the chorus with its score) for `scripts/songs/records.py`,
where the form is then written down by hand from this evidence.

How:
- Beats: spectral-flux onsets, a tempo near `--bpm` from their autocorrelation, then Ellis's
  dynamic-programming beat tracker; the tracked beats are smoothed over a few beats (a band
  drifts smoothly; the tracker's jitter is the hop size). `--half`: track at half of `--bpm`
  (a fast two-beat record is steadier there) and put a beat halfway between.
- Tuning: the offset from A440 that makes the spectrum's peaks sit best on semitones.
- Chords: a chroma vector per beat on that tuning. For every tonic, every beat-in-the-bar and
  every bar-in-the-chorus phase, how well the bars fit I7 / IV7 / V7 laid out as a 12-bar
  blues; the best wins, and the runner-up is printed so a close call shows.
"""
import argparse
import json
import subprocess
import sys

import numpy as np

SR = 22050
N, H = 2048, 128
NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
# The onset curve peaks this long before a note's attack is heard (the analysis window sees
# it coming): measured on a synthetic record with known beats (4 ms attacks −33 ms, 30 ms
# attacks −28 ms). Added to every tracked beat.
BIAS = 0.031


def load(path):
    raw = subprocess.run(["/opt/homebrew/bin/ffmpeg", "-v", "quiet", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def stft(x, n=N, h=H):
    win = np.hanning(n)
    frames = 1 + (len(x) - n) // h
    out = np.empty((frames, n // 2 + 1), dtype=np.float32)
    for a in range(0, frames, 4096):
        b = min(frames, a + 4096)
        idx = np.arange(n)[None, :] + h * np.arange(a, b)[:, None]
        out[a:b] = np.abs(np.fft.rfft(x[idx] * win, axis=1))
    return out


def onsets(S):
    """Spectral flux, 80 Hz to 5 kHz, with the slow part taken out. One value a hop."""
    freqs = np.fft.rfftfreq(N, 1 / SR)
    band = (freqs >= 80) & (freqs <= 5000)
    L = np.log1p(50 * S[:, band])
    flux = np.maximum(0, np.diff(L, axis=0)).sum(axis=1)
    flux = np.concatenate([[0], flux])
    k = int(0.4 * SR / H)
    flux = flux - np.convolve(flux, np.ones(k) / k, mode="same")
    flux = np.maximum(flux, 0)
    return flux / (flux.std() + 1e-9)


def tempo(env, near):
    """The beat period in hops, from the autocorrelation, within 12% of `near` bpm."""
    fps = SR / H
    e = env - env.mean()
    lo, hi = int(fps * 60 / (near * 1.12)), int(fps * 60 / (near / 1.12))
    ac = np.array([np.dot(e[:-l], e[l:]) for l in range(lo, hi + 1)])
    l = lo + int(np.argmax(ac))
    return l, 60 * fps / l


def track(env, period, tight=200.0):
    """Ellis (2007): the beat sequence that lands on onsets and keeps the period."""
    n = len(env)
    score = env.copy()
    back = np.full(n, -1)
    lo, hi = int(round(period / 2)), int(round(period * 2))
    offs = np.arange(-hi, -lo + 1)
    pen = -tight * np.log(-offs / period) ** 2
    for t in range(hi, n):
        cand = score[t + offs] + pen
        j = int(np.argmax(cand))
        score[t] = env[t] + cand[j]
        back[t] = t + offs[j]
    # The best last beat is in the final period and a half.
    t = n - int(1.5 * period) + int(np.argmax(score[n - int(1.5 * period):]))
    beats = [t]
    while back[t] >= 0:
        t = back[t]
        beats.append(t)
    return np.array(beats[::-1])


def smooth(times, span=5):
    """Each beat as the middle of a line fitted through `span` beats either side: the band's
    drift stays, the tracker's jitter goes."""
    out = times.copy()
    idx = np.arange(len(times))
    for i in range(len(times)):
        a, b = max(0, i - span), min(len(times), i + span + 1)
        p = np.polyfit(idx[a:b], times[a:b], 2 if b - a >= 7 else 1)
        out[i] = np.polyval(p, i)
    return out


def tuning(S):
    """Cents from A440 (−50…50) where the strongest peaks sit best on semitones."""
    freqs = np.fft.rfftfreq(N, 1 / SR)
    band = (freqs >= 150) & (freqs <= 2000)
    spec = S[::8, band]
    f = freqs[band]
    # Peaks: bins above both neighbours, weighted by level.
    pk = (spec[:, 1:-1] > spec[:, :-2]) & (spec[:, 1:-1] > spec[:, 2:]) & (spec[:, 1:-1] > 4 * np.median(spec, axis=1)[:, None])
    w = np.where(pk, spec[:, 1:-1], 0).sum(axis=0)
    # Parabolic interpolation is not worth it at 10.8 Hz bins; the histogram over many peaks is.
    cents = 1200 * np.log2(f[1:-1] / 440.0)
    best, best_c = -1, 0
    for c in range(-50, 50):
        d = (cents - c + 50) % 100 - 50
        s = (w * np.cos(2 * np.pi * d / 100)).sum()
        if s > best:
            best, best_c = s, c
    return best_c


def chroma_at(S, cents, starts, ends):
    """A 12-bin chroma (C first) summed over each [start, end) span of hops, 100 Hz to 2 kHz."""
    freqs = np.fft.rfftfreq(N, 1 / SR)
    band = (freqs >= 100) & (freqs <= 2000)
    f = freqs[band]
    midi = 69 + 12 * np.log2(f / 440.0) - cents / 100
    pc = np.round(midi).astype(int) % 12
    near = np.cos(np.pi * (midi - np.round(midi))) ** 2  # a bin between two semitones counts less
    M = np.zeros((12, len(f)))
    M[pc, np.arange(len(f))] = near / np.sqrt(f)  # de-emphasize the top: many bins a semitone up there
    out = np.zeros((len(starts), 12))
    P = S[:, band].astype(np.float64) ** 2
    for i, (a, b) in enumerate(zip(starts, ends)):
        if b > a:
            v = M @ P[a:b].mean(axis=0)
            out[i] = v / (np.linalg.norm(v) + 1e-12)
    return out


def chord(root, kind="7"):
    v = np.zeros(12)
    for iv, w in {"7": ((0, 1), (4, 0.8), (7, 0.8), (10, 0.5)), "m7": ((0, 1), (3, 0.8), (7, 0.8), (10, 0.5))}[kind]:
        v[(root + iv) % 12] = w
    return v / np.linalg.norm(v)


BLUES = [0, 0, 0, 0, 5, 5, 0, 0, 7, 7, 0, 0]  # roots over the tonic, the plain 12-bar


def fit(beat_chroma, form=12):
    """(score, tonic, beat phase, bar phase) of the best 12-bar blues reading of the beats."""
    results = []
    nb = len(beat_chroma)
    for phase in range(4):
        bars = (nb - phase) // 4
        bc = beat_chroma[phase:phase + bars * 4].reshape(bars, 4, 12).mean(axis=1)
        bc /= np.linalg.norm(bc, axis=1, keepdims=True) + 1e-12
        for tonic in range(12):
            T = np.array([chord((tonic + r) % 12) for r in BLUES])
            for start in range(form):
                which = (np.arange(bars) - start) % form
                s = float((bc * T[which]).sum(axis=1).mean())
                results.append((s, tonic, phase, start))
    results.sort(reverse=True)
    return results


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio")
    ap.add_argument("--bpm", type=float, required=True)
    ap.add_argument("--half", action="store_true")
    ap.add_argument("--form", type=int, default=12)
    ap.add_argument("--out")
    ap.add_argument("--phase", type=int, help="the tracked beat bar 1 starts on, when the fit's own pick is a beat off")
    ap.add_argument("--start", type=int, help="bars before the first chorus, with --phase")
    ap.add_argument("--tonic", help="the key, with --phase")
    a = ap.parse_args()

    x = load(a.audio)
    S = stft(x)
    env = onsets(S)
    fps = SR / H
    near = a.bpm / 2 if a.half else a.bpm
    period, bpm = tempo(env, near)
    frames = track(env, period)
    # The frame of a hop is its window's middle.
    times = smooth((frames * H + N / 2) / SR) + BIAS
    if a.half:
        mid = (times[:-1] + times[1:]) / 2
        times = np.sort(np.concatenate([times, mid]))
    ibi = np.diff(times)
    print(f"{a.audio}: {len(x) / SR:.1f} s · tracked at {bpm:.1f} bpm{' (half)' if a.half else ''} · {len(times)} beats "
          f"from {times[0]:.2f} to {times[-1]:.2f} s")
    print(f"beat length: median {np.median(ibi) * 1000:.0f} ms = {60 / np.median(ibi):.1f} bpm, "
          f"5–95% {60 / np.percentile(ibi, 95):.1f}–{60 / np.percentile(ibi, 5):.1f} bpm")
    # How much stronger the onsets are on the beats than halfway between them.
    hop = lambda t: np.clip((((t - BIAS) * SR - N / 2) / H).round().astype(int), 0, len(env) - 1)
    win = lambda idx: np.array([env[max(0, i - 3):i + 4].max() for i in idx])
    on, off = win(hop(times)), win(hop((times[:-1] + times[1:]) / 2))
    print(f"onset strength on the beats {on.mean():.2f}, halfway between {off.mean():.2f}")

    cents = tuning(S)
    print(f"tuning: {cents:+d} cents from A440")
    starts = hop(times[:-1])
    ends = hop(times[1:])
    bc = chroma_at(S, cents, starts, ends)
    res = fit(bc, a.form)
    print("12-bar fits (score, tonic, beat phase, bars before the first chorus):")
    seen = set()
    for s, tonic, phase, start in res[:400]:
        if (tonic, phase) in seen:
            continue
        seen.add((tonic, phase))
        print(f"  {s:.3f}  {NAMES[tonic]:2}  phase {phase}  start {start}")
        if len(seen) >= 6:
            break
    s, tonic, phase, start = res[0]
    if a.phase is not None:
        phase, start = a.phase, a.start or 0
        tonic = NAMES.index(a.tonic) if a.tonic else tonic
    # The same tonic and phase at every chorus start, to see how sharp the bar phase is.
    same = sorted([(r[0], r[3]) for r in res if r[1] == tonic and r[2] == phase], reverse=True)[:4]
    print("  chorus start, same tonic and phase:", ", ".join(f"{st}: {sc:.3f}" for sc, st in same))

    bars = (len(bc) - phase) // 4
    barc = bc[phase:phase + bars * 4].reshape(bars, 4, 12).mean(axis=1)
    barc /= np.linalg.norm(barc, axis=1, keepdims=True) + 1e-12
    cands = {"I": chord(tonic), "IV": chord((tonic + 5) % 12), "V": chord((tonic + 7) % 12),
             "II": chord((tonic + 2) % 12), "VI": chord((tonic + 9) % 12), "i": chord(tonic, "m7"),
             "iv": chord((tonic + 5) % 12, "m7"), "bVII": chord((tonic + 10) % 12), "#IVdim": chord((tonic + 6) % 12, "m7")}
    print(f"\nkey {NAMES[tonic]} · bar 1 on tracked beat {phase} ({times[phase]:.2f} s) · first chorus starts at bar {start + 1}")
    print("each bar's best chord (the song as tracked), a chorus a line from the first chorus start:")
    row = []
    per_bar = []
    for b in range(bars):
        sc = {k: float(barc[b] @ v) for k, v in cands.items()}
        best = max(sc, key=sc.get)
        per_bar.append({"bar": b, "t": round(float(times[phase + 4 * b]), 3), "best": best, "scores": {k: round(v, 3) for k, v in sc.items()}})
        second = sorted(sc, key=sc.get, reverse=True)[1]
        row.append(f"{best:>3}" + (f"/{second:<3}" if sc[best] - sc[second] < 0.05 else "    "))
        if (b - start) % a.form == a.form - 1 or b == bars - 1:
            first = b - len(row) + 1
            print(f"  bar {first + 1:3} ({times[phase + 4 * first]:6.1f} s): " + " ".join(row))
            row = []
    print("the 12 bars averaged over every whole chorus (I, IV, V scores):")
    whole = [(b0, b0 + a.form) for b0 in range(start, bars - a.form + 1, a.form)]
    for k in range(a.form):
        v = np.mean([barc[b0 + k] for b0, _ in whole], axis=0)
        v /= np.linalg.norm(v)
        sc = {n: float(v @ c) for n, c in cands.items()}
        top = sorted(sc, key=sc.get, reverse=True)[:3]
        print(f"  bar {k + 1:2}: " + "  ".join(f"{n} {sc[n]:.2f}" for n in top))

    if a.out:
        json.dump({"audio": a.audio, "bpm": round(60 / float(np.median(ibi)), 2), "cents": cents, "tonic": NAMES[tonic],
                   "phase": phase, "chorusStart": start, "beats": [round(float(t), 4) for t in times], "bars": per_bar},
                  open(a.out, "w"), indent=1)
        print("wrote", a.out)


if __name__ == "__main__":
    sys.exit(main())
