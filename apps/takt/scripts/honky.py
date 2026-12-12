#!/usr/bin/env python3
"""The honky-tonk for your keys (Settings → Sound → Your instrument → Honky-tonk; Bart,
2026-12-11: "give me an alt piano - a sick old school one that sounds a little detuned (A LITTLE)").

Not a new recording: our own upright (Takt/Sounds/pno-*.caf, scripts/sounds.py) with the strings
of each note set a few cents apart, the way a bar-room piano drifts. A piano key strikes two or
three strings tuned to one pitch; on an old upright they are no longer quite one pitch, and the
note beats slowly. Each sample becomes three copies of itself: one near pitch, one a few cents
sharp, one a few cents flat, at unequal levels, every note with its own amounts (seeded by the
note, so a rebuild is the same piano). Then the box: a little less top, a little more middle, a
touch of drive. Written to Takt/Sounds/hnk-<root>-<layer>.caf and registered as `honky`, the
piano's entry with these files.

    <venv with numpy, scipy, soundfile>/bin/python apps/takt/scripts/honky.py

The amounts (cents): sharp string 4-7, flat string 2-5, the note itself within 1.5 of pitch;
six tenths of that under C3, where a piano has one or two strings a note. At A4 the two outer
strings beat about three times a second. More than this reads as broken, not old.
"""
import json
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

SOUNDS = Path(__file__).resolve().parent.parent / "Takt" / "Sounds"


def shifted(x, cents):
    """`x` (frames, channels) played `cents` sharp: resampled shorter, as a string tuned up is."""
    n = int(round(len(x) / 2 ** (cents / 1200)))
    return signal.resample(x, n, axis=0)


def box(x, sr):
    """An old upright's case: the top rolled off a little, a bump in the middle, light drive."""
    b, a = signal.butter(1, 5200 / (sr / 2), "low")
    dark = signal.lfilter(b, a, x, axis=0)
    x = 0.55 * dark + 0.45 * x
    b, a = signal.iirpeak(1300 / (sr / 2), 1.2)
    x = x + 0.22 * signal.lfilter(b, a, x, axis=0)
    drive = 1.6
    return np.tanh(drive * x) / np.tanh(drive)


def main():
    manifest_path = SOUNDS / "instruments.json"
    manifest = json.loads(manifest_path.read_text())
    piano = manifest["piano"]
    zones = []
    for zone in piano["zones"]:
        root = zone["root"]
        rng = np.random.default_rng(1924 + root)
        scale = 0.6 if root < 48 else 1.0
        centre = rng.uniform(-1.5, 1.5) * scale
        sharp = rng.uniform(4, 7) * scale
        flat = rng.uniform(2, 5) * scale
        files = []
        for name in zone["files"]:
            x, sr = sf.read(SOUNDS / f"{name}.caf", always_2d=True)
            strings = [(shifted(x, centre), 1.0), (shifted(x, centre + sharp), 0.75), (shifted(x, centre - flat), 0.55)]
            n = min(len(s) for s, _ in strings)
            y = sum(s[:n] * g for s, g in strings)
            y = box(y / 2.3, sr)
            # The piano's level: the same loudness over the first second, never over its peak.
            k = int(min(n, sr))
            rms = lambda v: float(np.sqrt(np.mean(v[:k] ** 2)) + 1e-12)
            y *= rms(x) / rms(y)
            peak = float(np.abs(y).max())
            if peak > 0.98:
                y *= 0.98 / peak
            fade = int(0.04 * sr)
            y[-fade:] *= np.linspace(1, 0, fade)[:, None]
            out = name.replace("pno-", "hnk-")
            wav = SOUNDS / f"{out}.wav"
            sf.write(wav, y, sr, subtype="PCM_16")
            subprocess.run(["afconvert", "-f", "caff", "-d", "alac", str(wav), str(SOUNDS / f"{out}.caf")], check=True)
            wav.unlink()
            files.append(out)
        zones.append({**zone, "files": files})
        print(f"{root}: centre {centre:+.1f}, sharp +{sharp:.1f}, flat -{flat:.1f} cents")
    manifest["honky"] = {**piano, "zones": zones}
    manifest_path.write_text(json.dumps(manifest, indent=1) + "\n")
    print(f"honky: {sum(len(z['files']) for z in zones)} files")


if __name__ == "__main__":
    main()
