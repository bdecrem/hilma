#!/usr/bin/env python3
"""The notes of a solo piano recording, for the landing page's keyboard (src/app/design/wrong-note/landing/play.tsx).

Runs the ByteDance piano transcriber (Kong et al. 2021, `piano_transcription_inference`) over the recording and writes
the notes as JSON: [seconds from the file's start, seconds held, MIDI note, velocity 0..1], in time order.
The times are the recording's own, so a tempo that drifts (Suitcase Blues runs from about 110 to 130 BPM) needs no grid.

  uv run --python 3.11 --with piano_transcription_inference --with torch --with librosa --with mido \\
    python scripts/wrong-note/transcribe.py <recording.mp3> <model.pth> public/design/wrong-note/suitcase-blues.json

The model (172 MB) is https://zenodo.org/record/4034264/files/CRNN_note_F1%3D0.9677_pedal_F1%3D0.9186.pth?download=1
"""
import json, sys
import numpy as np
import librosa
from piano_transcription_inference import PianoTranscription, sample_rate

src, model, out = sys.argv[1:4]
audio, _ = librosa.load(src, sr=sample_rate, mono=True)
import os, tempfile
result = PianoTranscription(device='cpu', checkpoint_path=model).transcribe(audio, os.path.join(tempfile.mkdtemp(), 'notes.mid'))
events = sorted(result['est_note_events'], key=lambda e: e['onset_time'])

# A 1925 disc: surface noise comes out as very quiet, very short notes, mostly at the ends of the keyboard.
notes = [e for e in events if e['velocity'] >= 24 and e['offset_time'] - e['onset_time'] >= 0.04 and 28 <= e['midi_note'] <= 96]
rows = [[round(float(e['onset_time']), 3), round(float(e['offset_time'] - e['onset_time']), 3), int(e['midi_note']), round(float(e['velocity']) / 127, 2)] for e in notes]
json.dump({'title': 'Suitcase Blues', 'performer': 'Hersal Thomas', 'year': 1925, 'length': round(float(len(audio)) / sample_rate, 2), 'notes': rows},
          open(out, 'w'), separators=(',', ':'))

# How well the notes sit on the sound: each note's start against the nearest onset the audio itself shows.
y, sr = librosa.load(src, sr=22050, mono=True)
on = librosa.onset.onset_detect(y=y, sr=sr, hop_length=256, units='time', backtrack=False)
t = np.array([r[0] for r in rows])
gap = np.array([np.min(np.abs(on - x)) for x in t]) if len(on) else np.array([])
m = np.array([r[2] for r in rows])
print(f"{len(events)} notes found, {len(rows)} kept; first {t[0]:.2f}s, last {t[-1]:.2f}s of {len(audio) / sample_rate:.1f}s")
print(f"MIDI {m.min()}..{m.max()}, median {int(np.median(m))}; below G2 (43): {np.mean(m < 43) * 100:.0f}%, above G5 (79): {np.mean(m > 79) * 100:.0f}%")
print(f"note starts within 50 ms of an onset in the audio: {np.mean(gap < 0.05) * 100:.0f}% (median distance {np.median(gap) * 1000:.0f} ms)")
print(f"notes a second: {len(rows) / (t[-1] - t[0]):.1f}; most used keys: {', '.join(str(k) for k, _ in sorted(zip(*np.unique(m, return_counts=True)), key=lambda p: -p[1])[:8])}")
