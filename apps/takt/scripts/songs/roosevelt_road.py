#!/usr/bin/env python3
"""Roosevelt Road: a West Side Chicago minor blues in A minor at 90, straight eighths, four
choruses (2:08), the electric guitar and the piano over one riff. Bart, 2026-12-09: "the exact
same lesson approach but for a track in Aminor. Make a new blues track if needed. Make it
awesome in the type of blues we like". Named for the road on Chicago's West Side where Cobra
cut Otis Rush and Magic Sam in minor keys; the music is ours, built the way McLemore was (the
one he called great): one riff in unison on the bass and the guitar, the piano on its accents.

    python3 apps/takt/scripts/songs/roosevelt_road.py            -> Takt/Content/song-roosevelt-road.json
    python3 apps/takt/scripts/songs/roosevelt_road.py --triads   -> Takt/Content/song-roosevelt-road-triads.json

`--triads` is **Roosevelt Road Chords**, the song of the Learn module "Blues Chord Progressions:
Roosevelt Road": the same record, the chords part replaced by the plain triad of the bar (Am,
Dm, Em: pinky, middle finger, thumb, all white keys) on every beat, the keys the lesson's steps
teach. It is not on the Stage's set list; the module opens it.

The form is the plain minor twelve bars, i iv v: Am Am Am Am, Dm Dm Am Am, Em Dm Am Em. The
riff is one bar in A minor pentatonic with a push: A on the 1, C on the 2, D on the "and" of 2
held across the 3, then E and C in eighths falling back onto the next bar's A. Over the iv and
the v it keeps its shape on the same five keys (D A C, D C; E D E, G E), so the tune sits under
one hand: A4 under the thumb, G5 under the pinky. The kick plays the push with it.

Choruses, one thing each: Head (the guitar and the piano alone on the riff for two bars, then
the band on the cross-stick; the guitar answers itself), Verse (the snare in, the piano's left
hand takes the riff, the guitar sings a line a singer would, the piano's right hand answers in
the gaps), Guitar (four bars of breaks, the band hitting the 1 and the guitar alone, then the
solo on the ride), Out (everybody on the riff, the bell, the lick home and the stop).

Chords part: the piano (keys channel), minor seventh voicings. The 1 weight 1; the 3, and the
4 of the answer bars, weight 2; the pushes weight 3. Melody part: the guitar (horns channel,
`eguitar` through `amp.horns`), single notes, one anchor a bar on the 1; the peaks above the
box (A5, C6) carry `from` tiers.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import BAR, TPB, Song  # noqa: E402

TRIADS = "--triads" in sys.argv
# `--comp` is **Roosevelt Road Groove**, the module's second song: the same three triads in the
# record's own rhythm (the 1, the push with the riff, the 3; the 4 and the push into the next
# chord in the answer bars; out for the intro, one hit a bar in the breaks).
COMP = "--comp" in sys.argv
FORM = ["Am7", "Am7", "Am7", "Am7", "Dm7", "Dm7", "Am7", "Am7", "Em7", "Dm7", "Am7", "Em7"]
NAMES = ["Head", "Verse", "Guitar", "Out"]
HEAD, VERSE, SOLO, OUT = range(4)
LINE = "The guitar and the piano on one riff in A minor. A push on the two, a verse that sings, the breaks."
if TRIADS:
    s = Song("song-roosevelt-road-triads", "Roosevelt Road Chords", "Minor blues", "A minor", 90, "road",
             "Am, Dm and Em on every beat, under the guitar.", seed=1957)
elif COMP:
    s = Song("song-roosevelt-road-comp", "Roosevelt Road Groove", "Minor blues", "A minor", 90, "road",
             "Am, Dm and Em the way the piano plays them: on the 1 and the 3, with the pushes.", seed=1957)
else:
    s = Song("song-roosevelt-road", "Roosevelt Road", "Minor blues", "A minor", 90, "road", LINE, seed=1957)
s.sounds = {
    "kick": {"kit": "kick", "gainDb": -4},
    "snare": {"kit": "snare", "gainDb": -6},
    "hat": {"kit": "hat", "gainDb": -15},
    "hatOpen": {"kit": "hatOpen", "gainDb": -17},
    "hatFoot": {"kit": "hatFoot", "gainDb": -14},
    "ride": {"kit": "ride", "gainDb": -13},
    "rideBell": {"kit": "rideBell", "gainDb": -15},
    "crash": {"kit": "crash", "gainDb": -14},
    "tomHi": {"kit": "tomHi", "gainDb": -8},
    "tomLo": {"kit": "tomLo", "gainDb": -7},
    "xstick": {"kit": "xstick", "gainDb": -7},
}
s.instruments = {"bass": "bass", "keys": "piano", "horns": "eguitar", "monitor": "piano"}
s.levels = {"keys": -3.5, "bass": -0.5, "horns": -3.0}
# The West Side amp: a little more gain than McLemore's, a bigger room.
s.amp = {"horns": {"drive": 18, "bias": 0.22, "tight": 120, "mid": 5, "tone": 6200, "presence": 6, "level": -9, "room": 0.3}}
s.bars = 12 * len(NAMES)
s.chords = [FORM[b % 12] for b in range(s.bars)]
s.chords[-1] = "Am7"
for c, name in enumerate(NAMES):
    s.section(c * 12, name)
LAST = s.bars - 1
E = 6  # an eighth


def chord_at(bar):
    return FORM[bar % 12]


def kind(bar):
    """A: a riff bar. B: the landing and its answer. T: the turnaround."""
    b = bar % 12
    return "T" if b == 11 else "A" if b in (0, 2, 4, 6, 8, 9) else "B"


def intro(bar):
    """The first two bars: the guitar and the piano alone on the riff."""
    return bar < 2


def broken(bar):
    """The breaks at the top of the guitar chorus: the band hits the 1 and lays out."""
    return bar // 12 == SOLO and bar % 12 < 4


# MARK: Drums: the kick with the riff's push, the backbeat growing from the stick to the snare.

FILLS = [
    [(36, "snare", 0.7), (39, "snare", 0.55), (42, "snare", 0.85), (45, "snare", 0.95)],
    [(24, "snare", 0.6), (30, "snare", 0.7), (36, "tomHi", 0.8), (42, "tomLo", 0.9)],
    [(24, "tomHi", 0.7), (27, "tomHi", 0.6), (30, "tomHi", 0.75), (36, "tomLo", 0.85), (39, "tomLo", 0.7), (42, "snare", 0.95)],
    [(24, "snare", 0.55), (27, "snare", 0.5), (30, "snare", 0.65), (33, "snare", 0.6), (36, "snare", 0.78), (39, "snare", 0.72), (42, "snare", 0.9), (45, "snare", 1.0)],
    [(36, "snare", 0.8), (42, "tomLo", 0.9)],
]
for bar in range(s.bars):
    o = bar * BAR
    c, b = divmod(bar, 12)
    if bar == LAST:
        s.hit(o, "kick", 1.0)
        s.hit(o, "snare", 1.0)
        s.hit(o, "crash", 1.0)
        continue
    if intro(bar):
        for beat in range(4):
            s.hit(o + beat * TPB, "hatFoot", 0.6)
        if bar == 1:
            for t, sound, v in FILLS[0]:
                s.hit(o + t, sound, v)
        continue
    if broken(bar):
        s.hit(o, "kick", 1.0)
        s.hit(o, "snare", 0.95)
        s.hit(o, "crash", 0.9 if b == 0 else 0.7)
        for beat in (1, 3):
            s.hit(o + beat * TPB, "hatFoot", 0.5)
        if b == 3:
            for t, sound, v in FILLS[2]:
                s.hit(o + t, sound, v)
        continue
    fill = FILLS[3] if bar == LAST - 1 else FILLS[c] if b == 11 else FILLS[4] if b == 7 and c in (SOLO, OUT) else None
    fill_from = fill[0][0] if fill else BAR
    ride = c in (SOLO, OUT)
    stick = c == HEAD
    quiet = c == VERSE
    s.hit(o, "kick", 1.0 if not quiet else 0.9)
    if kind(bar) == "A":
        # With the riff: the push on the "and" of 2, and the "and" of 3 under the hold.
        s.hit(o + 18, "kick", 0.85)
        if 30 < fill_from:
            s.hit(o + 30, "kick", 0.6)
    else:
        if 30 < fill_from:
            s.hit(o + 30, "kick", 0.82)
        if not quiet and not stick and 42 < fill_from:
            s.hit(o + 42, "kick", 0.5)
    if b == 0 or bar == 2 or (b in (4, 8) and c in (SOLO, OUT)):
        s.hit(o, "crash", 0.85 if b == 0 or bar == 2 else 0.6)
    for t in (12, 36):
        if t < fill_from:
            if stick:
                s.hit(o + t, "xstick", 0.85, 0.04)
            else:
                s.hit(o + t, "snare", 0.82 if quiet else 0.96, 0.04)
    if not quiet and not stick:
        for t in (21, 45):
            if t < fill_from and s.rng.random() < 0.55:
                s.hit(o + t, "snare", 0.16, 0.04)
    for i in range(8):
        t = i * E
        if t >= fill_from:
            break
        on = i % 2 == 0
        if ride:
            if on:
                s.hit(o + t, "rideBell" if c == OUT and i in (0, 4) else "ride", 0.66 if i in (0, 4) else 0.56)
                if i in (2, 6):
                    s.hit(o + t, "hatFoot", 0.5)
            else:
                s.hit(o + t, "ride", 0.4)
        elif i == 7 and b % 4 == 3 and not quiet:
            s.hit(o + t, "hatOpen", 0.55)
        else:
            s.hit(o + t, "hat", (0.5 if on else 0.3) if (quiet or stick) else (0.62 if on else 0.4))
    if fill:
        for t, sound, v in fill:
            s.hit(o + t, sound, v)

# MARK: Bass: the riff, low, in unison with the guitar.

E1, G1, A1, B1, C2, D2, E2, G2 = 28, 31, 33, 35, 36, 38, 40, 43
ROOT = {"Am7": A1, "Dm7": D2, "Em7": E2}
FIFTH = {"Am7": E2, "Dm7": A1, "Em7": B1}
BASS_RIFF = {
    "Am7": [A1, C2, D2, E2, C2],
    "Dm7": [D2, A1, C2, D2, C2],
    "Em7": [E2, D2, E2, G2, E2],
}
RIFF_T = [0, 12, 18, 36, 42]
RIFF_LEN = [12, 6, 18, 6, 6]
for bar in range(s.bars):
    o = bar * BAR
    ch = chord_at(bar)
    nxt = chord_at(bar + 1) if bar + 1 < s.bars else "Am7"
    if intro(bar):
        continue
    if bar == LAST:
        s.note(s.bass, o, A1, 1.0, 40)
        continue
    if broken(bar):
        s.note(s.bass, o, ROOT[ch], 1.0, 8)
        if bar % 12 == 3:
            s.note(s.bass, o + 36, A1, 0.7, 5)
            s.note(s.bass, o + 42, 37, 0.8, 5)
        continue
    k = kind(bar)
    if k == "A":
        for i, (t, n, ln) in enumerate(zip(RIFF_T, BASS_RIFF[ch], RIFF_LEN)):
            s.note(s.bass, o + t, n, 0.95 if i == 0 else 0.9 if i == 2 else 0.8, ln - 1)
    elif k == "B":
        s.note(s.bass, o, ROOT[ch], 0.95, 16)
        s.note(s.bass, o + 24, FIFTH[ch], 0.78, 6)
        s.note(s.bass, o + 30, ROOT[ch], 0.66, 5)
        s.note(s.bass, o + 42, ROOT[nxt] - 2 if nxt != ch else ROOT[ch] + 3, 0.76, 5)
    else:
        # The turnaround: E, then walking down to the A at the top.
        for t, n, ln in [(0, E2, 16), (24, E2, 6), (30, D2, 6), (36, C2, 6), (42, B1, 5)]:
            s.note(s.bass, o + t, n, 0.9 if t == 0 else 0.78, ln)

# MARK: Chords part: the piano's stabs (the lesson version: the triad of the bar on every beat).

VOICING = {  # (note, role, finger), the left hand, the pinky low
    "Am7": [(55, "seventh", 5), (57, "root", 4), (60, "third", 2), (64, "fifth", 1)],   # G A C E
    "Dm7": [(53, "third", 5), (57, "fifth", 3), (60, "seventh", 2), (62, "root", 1)],   # F A C D
    "Em7": [(55, "third", 5), (59, "fifth", 3), (62, "seventh", 2), (64, "root", 1)],   # G B D E
}
# The lesson's keys (displayRoot 48 + the root), pinky middle thumb: A C E, D F A, E G B.
TRIAD = {"Am7": [57, 60, 64], "Dm7": [50, 53, 57], "Em7": [52, 55, 59]}
chords = s.part("chords", "Three chords" if TRIADS else "The groove" if COMP else "The stabs", "piano", "keys", "piano")
if COMP:
    VOICING = {ch: list(zip(TRIAD[ch], ("root", "third", "fifth"), (5, 3, 1))) for ch in TRIAD}
for bar in range(s.bars):
    o = bar * BAR
    ch = chord_at(bar)
    nxt = chord_at(bar + 1) if bar + 1 < s.bars else "Am7"
    if TRIADS:
        # Every beat of every bar; the last bar is the stop, the Am once, held.
        for beat in range(1 if bar == LAST else 4):
            for n, role, f in zip(TRIAD["Am7" if bar == LAST else ch], ("root", "third", "fifth"), (5, 3, 1)):
                s.pnote(chords, o + beat * TPB, n, 40 if bar == LAST else 10, 1, f, role)
        continue
    if intro(bar):
        continue
    if bar == LAST:
        s.pchord(chords, o, VOICING["Am7"], 1, 44)
        continue
    if broken(bar):
        s.pchord(chords, o, VOICING[ch], 1, 8)
        continue
    if kind(bar) == "A":
        # The 1, the push with the riff, and the 3 in the hole the held note leaves.
        s.pchord(chords, o, VOICING[ch], 1, 10 if COMP else 6)
        s.pchord(chords, o + 18, VOICING[ch], 3, 5)
        s.pchord(chords, o + 24, VOICING[ch], 2, 8)
    else:
        s.pchord(chords, o, VOICING[ch], 1, 16)
        s.pchord(chords, o + 24, VOICING[ch], 2, 6)
        s.pchord(chords, o + 36, VOICING[ch], 2, 5)
        if bar + 1 != LAST:
            s.pchord(chords, o + 42, VOICING[nxt], 3, 5)


def comp_v(e):
    if TRIADS:
        return 0.62 if e["t"] % BAR == 0 else 0.5
    soft = 0.85 if e["t"] // BAR // 12 == VERSE else 1.0
    t = e["t"] % BAR
    return soft * (0.78 if t == 0 else 0.66 if t in (24, 36) else 0.56)


s.chart_to_channel(chords, s.keys, comp_v)

# The left hand on the riff (the channel only): the intro, the verse and the out chorus.
PIANO_RIFF = {k: [n + 12 for n in v] for k, v in BASS_RIFF.items()}
for bar in range(s.bars):
    c = bar // 12
    if kind(bar) != "A" or not (intro(bar) or c in (VERSE, OUT)) or bar == LAST:
        continue
    for i, (t, n, ln) in enumerate(zip(RIFF_T, PIANO_RIFF[chord_at(bar)], RIFF_LEN)):
        s.note(s.keys, bar * BAR + t, n, 0.8 if i in (0, 2) else 0.7, ln - 1)
        if intro(bar) or c == OUT:
            s.note(s.keys, bar * BAR + t, n + 12, 0.7 if i in (0, 2) else 0.6, ln - 1)
# The intro's answer bar: the piano lands with the guitar.
s.note(s.keys, BAR, 45, 0.8, 18)
s.note(s.keys, BAR, 57, 0.7, 18)

# The right hand's answers in the verse's gaps (the channel only): crushed notes, a tremolo.
A5, C6, D6, Eb6, E6, G6, A6 = 81, 84, 86, 87, 88, 91, 93
ANSWERS = {
    1: [(24, [Eb6], 2), (26, [E6, G6], 10), (36, [D6], 6), (42, [C6], 6)],
    3: [(24, [E6], 6), (30, [D6], 6), (36, [C6], 3), (39, [A5, C6], 9)],
    5: [(24, [A5, D6], 6), (30, [A5, D6], 6), (36, [C6], 6), (42, [D6], 6)],
    7: [(t, [A5 if (t // 3) % 2 == 0 else A6], 3) for t in range(24, 45, 3)] + [(45, [G6], 3)],
    10: [(24, [Eb6], 2), (26, [E6, G6], 10), (36, [D6], 6), (42, [C6], 6)],
}
for b, fill in ANSWERS.items():
    for t, notes, ln in fill:
        s.chord(s.keys, (VERSE * 12 + b) * BAR + t, notes, 0.62, ln)

# MARK: Melody part: the guitar. One box: A4 under the thumb, C5, D5, E5, G5 under the pinky.

A4, C5, D5, Eb5, E5, G5 = 69, 72, 74, 75, 76, 79
# (tick, note, length, weight[, from])
RIFF = {
    "Am7": [(0, A4, 12, 1), (12, C5, 6, 3), (18, D5, 18, 2), (36, E5, 6, 3), (42, C5, 6, 3)],
    "Dm7": [(0, D5, 12, 1), (12, A4, 6, 3), (18, C5, 18, 2), (36, D5, 6, 3), (42, C5, 6, 3)],
    "Em7": [(0, E5, 12, 1), (12, D5, 6, 3), (18, E5, 18, 2), (36, G5, 6, 3), (42, E5, 6, 3)],
}
TURN = [(0, E5, 18, 1), (24, G5, 6, 2), (30, E5, 6, 3), (36, D5, 6, 2), (42, C5, 6, 3)]
# The head: the riff, and the guitar answering itself in the landing bars.
HEAD_LINE = {
    1: [(0, A4, 18, 1), (24, C5, 12, 1), (36, D5, 6, 3), (42, C5, 6, 3)],
    3: [(0, A4, 18, 1), (24, E5, 12, 1), (36, D5, 6, 2), (42, C5, 6, 3)],
    5: [(0, D5, 18, 1), (24, C5, 6, 2), (30, D5, 6, 3), (36, E5, 12, 2)],
    7: [(0, A4, 18, 1), (18, E5, 6, 3), (24, G5, 12, 1), (36, A5, 12, 2, 5)],
    10: [(0, A4, 18, 1), (24, C5, 6, 2), (30, A4, 6, 3), (36, C5, 6, 2), (42, D5, 6, 3)],
}
# The verse: the line a singer would take, AAB, falling from the G; a held note where the
# piano answers.
VERSE_LINE = {
    0: [(0, G5, 18, 1), (18, E5, 6, 3), (24, D5, 12, 2), (36, C5, 6, 3), (42, D5, 6, 3)],
    1: [(0, E5, 30, 1)],
    2: [(0, G5, 18, 1), (18, E5, 6, 3), (24, D5, 12, 2), (36, C5, 6, 2), (42, A4, 6, 3)],
    3: [(0, C5, 30, 1)],
    4: [(0, A4, 12, 1), (12, C5, 6, 3), (18, D5, 6, 3), (24, E5, 12, 2), (36, D5, 12, 2)],
    5: [(0, D5, 30, 1)],
    6: [(0, E5, 18, 1), (24, D5, 6, 2), (30, C5, 6, 3), (36, A4, 12, 2)],
    7: [(0, A4, 30, 1)],
    8: [(0, E5, 12, 1), (12, E5, 6, 3), (18, G5, 6, 3), (24, E5, 12, 2), (36, D5, 12, 2)],
    9: [(0, D5, 12, 1), (12, D5, 6, 3), (18, E5, 6, 3), (24, D5, 12, 2), (36, C5, 12, 2)],
    10: [(0, A4, 30, 1)],
    11: [(0, E5, 18, 1), (24, G5, 6, 2), (30, E5, 6, 3), (36, D5, 6, 2), (42, C5, 6, 3)],
}
# The guitar's chorus: four bars of breaks, then the solo. Every bar stands on a key of the box;
# the reaches over it (A5, C6) come in at Medium and Hard.
SOLO_LINE = {
    0: [(0, E5, 12, 1), (12, G5, 6, 2), (18, E5, 6, 3), (24, G5, 3, 3), (27, A5, 9, 3, 6), (36, G5, 6, 2), (42, E5, 6, 3)],
    1: [(0, D5, 12, 1), (12, C5, 6, 3), (18, A4, 6, 2), (24, C5, 6, 3), (30, D5, 6, 3), (36, E5, 12, 2)],
    2: [(0, G5, 12, 1), (12, G5, 6, 3), (18, E5, 6, 3), (24, G5, 12, 1), (36, E5, 6, 2), (42, D5, 6, 3)],
    3: [(0, A4, 12, 1), (12, C5, 6, 3), (18, D5, 6, 3), (24, E5, 6, 2), (30, G5, 6, 3), (36, A5, 12, 2, 5)],
    4: [(0, D5, 18, 1), (18, E5, 3, 3), (21, D5, 3, 3), (24, C5, 6, 2), (30, D5, 6, 3), (36, A4, 12, 2)],
    5: [(0, D5, 24, 1), (24, E5, 6, 3), (30, G5, 6, 3), (36, A5, 6, 2, 5), (42, C6, 6, 3, 6)],
    6: [(0, E5, 12, 1), (12, A5, 12, 2, 5), (24, G5, 12, 1), (36, D5, 6, 3), (42, E5, 6, 3)],
    7: [(0, A4, 24, 1), (24, C5, 6, 2), (30, D5, 6, 3), (36, E5, 6, 2), (42, G5, 6, 3)],
    8: [(0, G5, 12, 1), (12, G5, 6, 3), (18, A5, 6, 3, 6), (24, G5, 6, 2), (30, E5, 6, 3), (36, G5, 12, 2)],
    9: [(0, D5, 12, 1), (12, E5, 6, 3), (18, G5, 6, 2), (24, E5, 6, 2), (30, D5, 6, 3), (36, C5, 12, 2)],
    10: [(0, A4, 18, 1), (24, C5, 6, 2), (30, D5, 6, 3), (36, E5, 6, 2), (42, G5, 6, 3)],
    11: [(0, E5, 18, 1), (18, Eb5, 3, 3, 7), (24, G5, 6, 2), (30, E5, 6, 3), (36, D5, 6, 2), (42, C5, 6, 3)],
}
# The last two bars: the lick home, and the stop.
ENDING = [(0, A4, 12, 1), (12, C5, 6, 3), (18, D5, 6, 2), (24, E5, 6, 2), (30, D5, 6, 3), (36, C5, 12, 2)]

melody = s.part("melody", "Electric guitar", "piano", "horns", "eguitar")
for bar in range(s.bars):
    o = bar * BAR
    c, b = divmod(bar, 12)
    ch = chord_at(bar)
    k = kind(bar)
    if bar == LAST:
        line = [(0, A4, 44, 1)]
    elif bar == LAST - 1:
        line = ENDING
    elif c == VERSE:
        line = VERSE_LINE[b]
    elif c == SOLO:
        line = SOLO_LINE[b]
    elif k == "T":
        line = TURN
    elif k == "A":
        line = RIFF[ch]
    else:
        line = HEAD_LINE[b]
    for t, n, ln, lv, *frm in line:
        s.pnote(melody, o + t, n, ln, lv, tier=frm[0] if frm else None)
s.fingered(melody)


def guitar_v(e):
    return 0.98 if e["lv"] == 1 else 0.88 if e["lv"] == 2 else 0.8


s.chart_to_channel(melody, s.horns, guitar_v)
# The record's own: the riff an octave down under the guitar (not where it sings or solos), and
# a fourth under the held stings, the way a blues guitar grabs two strings.
for e in list(melody):
    bar = e["t"] // BAR
    c = bar // 12
    if c in (HEAD, OUT) and (kind(bar) == "A" or bar >= LAST - 1):
        s.note(s.horns, e["t"], e["n"] - 12, 0.86, e["len"])
        continue
    sting = e["n"] >= D5 and e["len"] >= 12
    if sting and e["lv"] == 2 and c in (HEAD, SOLO, OUT):
        s.note(s.horns, e["t"], e["n"] - 5, 0.74, e["len"])
    if sting and e["t"] >= 2:
        # The finger sliding into the note from the fret below.
        s.note(s.horns, e["t"] - 2, e["n"] - 1, 0.66, 2)
s.horns.sort(key=lambda e: e["t"])

if TRIADS or COMP:
    # The bars by the chord the hand plays (Am, Dm, Em).
    s.chords = [c.rstrip("7") for c in s.chords]
if TRIADS:
    assert len(chords) == (s.bars - 1) * 12 + 3 and all(e["lv"] == 1 for e in chords)
s.write()
