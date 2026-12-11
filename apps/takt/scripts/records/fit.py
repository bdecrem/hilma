"""Does a record's chart agree with the record?

    python3 -I fit.py <song.json> <audio> [<beats a chorus> <the chart beat chorus 1 starts on>]

For every chord hit of the song file, the record's chroma over that beat (on the file's tuning)
against the chord's pitch classes: the notes of the chord minus the rest. Then the same chart
transposed, shifted in time, and chorus by chorus shifted a few beats either way. The written
key and bar lines should score best everywhere. Run it before believing a map: on Texas Moaner
Blues it showed choruses 3 to 5 fitting a beat early, which is how the short bar was found.
numpy and ffmpeg only; nothing listens."""
import sys, json, importlib.util
from pathlib import Path
import numpy as np
spec = importlib.util.spec_from_file_location("map", Path(__file__).resolve().parent / "map.py")
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
song = json.load(open(sys.argv[1])); wav = sys.argv[2]
rec = song["record"]; beats = np.array(rec["beats"]); cents = rec["cents"]
x = m.load(wav); S = m.stft(x)
hop = lambda t: np.clip(((t * m.SR - m.N / 2) / m.H).round().astype(int), 0, len(S) - 1)
bc = m.chroma_at(S, cents, hop(beats[:-1]), hop(beats[1:]))      # chroma of each beat, on the file's tuning
hits = {}
for n in song["song"]["parts"]["chords"]["notes"]:
    hits.setdefault(n["t"] // 12, set()).add(n["n"] % 12)
def score(tr=0, shift=0):
    v = []
    for b, pcs in hits.items():
        i = b + shift
        if 0 <= i < len(bc):
            mask = np.zeros(12, bool); mask[[(p + tr) % 12 for p in pcs]] = True
            v.append(bc[i][mask].mean() - bc[i][~mask].mean())
    return float(np.mean(v))
print(f"{song['song']['title']}: {len(hits)} chord beats, cents {cents}")
print("by transposition (0 = as written):", " ".join(f"{tr:+d}:{score(tr):.3f}" for tr in range(-5, 7)))
print("by shift in beats (0 = as written):", " ".join(f"{sh:+d}:{score(0, sh):.3f}" for sh in (-8, -4, -2, -1, 0, 1, 2, 4, 8)))
print("by shift in bars of the 12:", " ".join(f"{sh:+d}:{score(0, sh * 4):.3f}" for sh in range(-6, 7)))
form = int(sys.argv[3]) if len(sys.argv) > 3 else 0
first = int(sys.argv[4]) if len(sys.argv) > 4 else 0
if form:
    print("by chorus, shift in beats -3..+3:")
    c = 0
    while first + (c + 1) * form <= max(hits) + 1:
        a, b = first + c * form, first + (c + 1) * form
        row = []
        for sh in range(-3, 4):
            v = []
            for bt, pcs in hits.items():
                if a <= bt < b and 0 <= bt + sh < len(bc):
                    mask = np.zeros(12, bool); mask[list(pcs)] = True
                    v.append(bc[bt + sh][mask].mean() - bc[bt + sh][~mask].mean())
            row.append(np.mean(v))
        print(f"  chorus {c + 1}: " + " ".join(f"{v:.3f}" for v in row) + f"   best {int(np.argmax(row)) - 3:+d}")
        c += 1
