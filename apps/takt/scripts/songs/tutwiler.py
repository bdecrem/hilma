#!/usr/bin/env python3
"""Tutwiler: a lazy shuffle in C at 84, four choruses (2:17), the electric guitar through the
amp and the piano. Bart, 2026-12-10, after the E module showed him a G♯ nobody had explained
("i thought blues was all minor scales") and he asked what the correct pedagogy is for a year
of this: one key first, C, with the rub said out loud. "build a new module, that's much like
our modules we built for A E G but add one or two explanation cards about the scales we are
playing, and again as we hop from chords to melody". This is that module's song. Named for the
Mississippi depot where W. C. Handy, waiting on a late train in 1903, first heard the blues
played; the music is ours. The band is the one he called great (guitar, piano, bass, drums).

    python3 apps/takt/scripts/songs/tutwiler.py            -> Takt/Content/song-tutwiler.json
    python3 apps/takt/scripts/songs/tutwiler.py --triads   -> song-tutwiler-triads.json
    python3 apps/takt/scripts/songs/tutwiler.py --boogie   -> song-tutwiler-boogie.json
    python3 apps/takt/scripts/songs/tutwiler.py --comp     -> song-tutwiler-comp.json
    python3 apps/takt/scripts/songs/tutwiler.py --sevens   -> apps/wrongnote/…/song-tutwiler-sevens.json
    python3 apps/takt/scripts/songs/tutwiler.py --boogie --wrongnote  -> apps/wrongnote/…/song-tutwiler-boogie.json

Wrong Note's two (Bart, 2026-12-13: "never 4 left-hand fingers" for the 7 chords, his teacher's
plan): `--sevens` is the chord split between the hands, the root under the left pinky on the 1
(C3, F2, G2) and three notes in the right on the 2 and the 4, fingers 1 2 4 (C7 E G B♭, F7
E♭ F A, G7 D F B); every note names its hand (`h`). `--boogie --wrongnote` is the boogie with
the thumb on every top key and the IV and the V on the low roots (F2, G2). Both are written to
Wrong Note's Content, never Takt's.

The three variants are the songs of the Learn module "C Blues: Tutwiler" (lesson-B0): the same
record with the chords part replaced by what a lesson just taught. `--triads`: C, F and G
(pinky, middle finger, thumb, all white keys) on every beat. `--boogie`: the shuffle left hand,
the root with the fifth, the sixth, the seventh and the sixth again, a beat each; Hard doubles
every one on the late eighth. `--comp`: the sevenths in two notes, the third and the seventh
(C7 E B♭, F7 E♭ A, G7 F B: one key down to the IV, one key up to the V), in the record's
rhythm. None of the three is on the Stage's set list; the module opens them.

The form is the plain twelve bars: C7 ×4, F7 F7 C7 C7, G7 F7 C7 G7. The chords are major with a
flat seventh; the melody is the C minor pentatonic under one hand (middle C under the thumb,
E♭, F, G, B♭ under the pinky). The song is written so that difference is heard, not hidden:
the landing bars put the guitar's E♭ on the 3, on top of the piano's E, and the verse opens on
it.

The riff is one bar, lazy and hammered: G on the 1, the 2 and the 3 (a B♭ flicked on the late
eighth between them), F on the 4 and an E♭ falling into the next bar's C. Over the IV it keeps
its shape a key down (F F F, E♭, C). Its swing is long-short pairs on the beat and the late
eighth, the rhythm the module's "Long, short" lesson teaches, where Lake Street's was the push.
The landing bar holds C, answers with the E♭ on the 3 and leaves the 4 to the piano.

Choruses, one thing each: Head (the whole band from the first bar, the riff), Verse (down to
the cross-stick and a two-beat bass; the guitar sings one line twice, over the I and then over
the IV, and a third that answers it, AAB, and the piano's right hand answers up high with the
E♭ crushed into the E), Guitar (the solo on the ride, starting low and climbing, over the
piano's left-hand lump), Out (everybody on the riff, the bell, and a plain ending: the lick
home, a stop, and the C).

Chords part: the piano (keys channel), four-note sevenths voiced close and led by step (C7
C E G B♭, F7 C E♭ F A, G7 D F G B). Riff bars: the 1 (weight 1) and the push before the 3 (2).
Landing bars: the 1 (1), the 3 and the 4 (2), the push into the next chord (3). Melody part:
the guitar (horns channel, `eguitar` through `amp.horns`), one anchor a bar on the 1 and a
second on the 3 in three landing bars a chorus; the reach above the box (C5) carries `from` 5
or 6, the blue note's crush (G♭ into G) `from` 7.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import BAR, TPB, Song  # noqa: E402

TRIADS = "--triads" in sys.argv
BOOGIE = "--boogie" in sys.argv
COMP = "--comp" in sys.argv
SEVENS = "--sevens" in sys.argv
WRONGNOTE = SEVENS or "--wrongnote" in sys.argv
if WRONGNOTE:
    import common
    common.CONTENT = Path(__file__).resolve().parents[3] / "wrongnote/WrongNote/Content"
    assert common.CONTENT.is_dir(), common.CONTENT
FORM = ["C7", "C7", "C7", "C7", "F7", "F7", "C7", "C7", "G7", "F7", "C7", "G7"]
NAMES = ["Head", "Verse", "Guitar", "Out"]
HEAD, VERSE, SOLO, OUT = range(4)
STYLE, KEY, TEMPO, ART, SEED = "Lazy shuffle", "C", 84, "rails", 1903
# The song list's line for Wrong Note's both-hands version: its words are in the lesson text file.
SEVENS_LINE = ""
if SEVENS:
    import json
    SEVENS_LINE = json.load(open(Path(__file__).resolve().parents[3] / "wrongnote/scripts/path-text.json"))["W2"]["song"]["line"]
if TRIADS:
    s = Song("song-tutwiler-triads", "Tutwiler Chords", STYLE, KEY, TEMPO, ART,
             "C, F and G on every beat, under the guitar.", seed=SEED)
elif BOOGIE:
    s = Song("song-tutwiler-boogie", "Tutwiler Boogie", STYLE, KEY, TEMPO, ART,
             "The left hand that drives a shuffle: the root with the fifth, the sixth, the seventh and back.", seed=SEED)
elif SEVENS:
    s = Song("song-tutwiler-sevens", "Tutwiler, Both Hands", STYLE, KEY, TEMPO, ART,
             SEVENS_LINE, seed=SEED)
elif COMP:
    s = Song("song-tutwiler-comp", "Tutwiler Groove", STYLE, KEY, TEMPO, ART,
             "C7, F7 and G7 in two notes, the way the piano plays them: the 1, the push, and the gaps.", seed=SEED)
else:
    s = Song("song-tutwiler", "Tutwiler", STYLE, KEY, TEMPO, ART,
             "A lazy shuffle in C. Major chords under a minor tune: one hammered riff, a verse, a guitar chorus, and home.", seed=SEED)
s.sounds = {
    "kick": {"kit": "kick", "gainDb": -3},
    "snare": {"kit": "snare", "gainDb": -5},
    "hat": {"kit": "hat", "gainDb": -14},
    "hatOpen": {"kit": "hatOpen", "gainDb": -16},
    "hatFoot": {"kit": "hatFoot", "gainDb": -13},
    "ride": {"kit": "ride", "gainDb": -12},
    "rideBell": {"kit": "rideBell", "gainDb": -14},
    "crash": {"kit": "crash", "gainDb": -13},
    "tomHi": {"kit": "tomHi", "gainDb": -7},
    "tomLo": {"kit": "tomLo", "gainDb": -6},
    "xstick": {"kit": "xstick", "gainDb": -6},
}
s.instruments = {"bass": "bass", "keys": "piano", "horns": "eguitar", "monitor": "piano"}
# Lake Street's levels to start from (the same band); trimmed from this song's own stems below.
s.levels = {"keys": -4.3, "bass": -0.4, "horns": -4.4}
# A little cleaner than Lake Street's (drive 20): a lazy song, the grit in the hands.
s.amp = {"horns": {"drive": 17, "bias": 0.2, "tight": 120, "mid": 5, "tone": 6000, "presence": 5, "level": -9, "room": 0.28}}
s.bars = 12 * len(NAMES)
s.chords = [FORM[b % 12] for b in range(s.bars)]
s.chords[-1] = "C7"
for c, name in enumerate(NAMES):
    s.section(c * 12, name)
LAST = s.bars - 1
LATE = 8  # the shuffle's late eighth


def chord_at(bar):
    return "C7" if bar >= LAST else FORM[bar % 12]


def kind(bar):
    """A: a riff bar. B: the landing and the piano's answer. T: the turnaround."""
    b = bar % 12
    return "T" if b == 11 else "A" if b in (0, 2, 4, 6, 8, 9) else "B"


# MARK: Drums: a lazy shuffle. The kick on the 1 and the 3 and under the push, the snare on 2 and 4.

FILLS = [  # bar 12 of each chorus, into the next
    [(36, "snare", 0.7), (40, "snare", 0.55), (44, "snare", 0.9)],
    [(24, "snare", 0.55), (32, "snare", 0.65), (36, "tomHi", 0.78), (44, "tomLo", 0.9)],
    [(24, "tomHi", 0.7), (28, "tomHi", 0.6), (32, "tomHi", 0.75), (36, "tomLo", 0.85), (40, "tomLo", 0.7), (44, "snare", 0.95)],
]
SMALL = [(36, "snare", 0.8), (44, "tomLo", 0.9)]
ENDING_FILL = [(36, "snare", 0.75), (40, "snare", 0.7), (44, "snare", 0.95)]
for bar in range(s.bars):
    o = bar * BAR
    c, b = divmod(bar, 12)
    if bar == LAST:
        # The stop on the 1, and the C on the 3.
        for t, v in [(0, 1.0), (24, 1.0)]:
            s.hit(o + t, "kick", v)
            s.hit(o + t, "snare", v)
        s.hit(o, "crash", 0.85)
        s.hit(o + 24, "crash", 1.0)
        continue
    fill = ENDING_FILL if bar == LAST - 1 else FILLS[c] if b == 11 else SMALL if b == 7 and c in (SOLO, OUT) else None
    fill_from = fill[0][0] if fill else BAR
    ride = c in (SOLO, OUT)
    quiet = c == VERSE
    s.hit(o, "kick", 0.86 if quiet else 0.96)
    if 24 < fill_from:
        s.hit(o + 24, "kick", 0.72 if quiet else 0.82)
    if kind(bar) == "A" and 20 < fill_from and not quiet:
        s.hit(o + 20, "kick", 0.6)  # under the piano's push
    if c >= SOLO and b % 2 == 1 and 44 < fill_from:
        s.hit(o + 44, "kick", 0.42)
    if b == 0 or (b in (4, 8) and c in (SOLO, OUT)):
        s.hit(o, "crash", 0.85 if b == 0 else 0.62)
    for t in (12, 36):
        if t < fill_from:
            if quiet:
                s.hit(o + t, "xstick", 0.85, 0.04)
            else:
                s.hit(o + t, "snare", 0.88 if c == HEAD else 0.96, 0.04)
    if not quiet:
        for t in (8, 32):
            if t < fill_from and s.rng.random() < 0.5:
                s.hit(o + t, "snare", 0.15, 0.04)
    for beat in range(4):
        t = beat * TPB
        if t >= fill_from:
            break
        if ride:
            s.hit(o + t, "rideBell" if c == OUT and beat in (0, 2) else "ride", 0.64 if beat in (0, 2) else 0.54)
            if t + LATE < fill_from:
                s.hit(o + t + LATE, "ride", 0.42)
            if beat in (1, 3):
                s.hit(o + t, "hatFoot", 0.5)
        else:
            s.hit(o + t, "hat", (0.5 if beat in (0, 2) else 0.38) if quiet else (0.62 if beat in (0, 2) else 0.48))
            if t + LATE < fill_from:
                if beat == 3 and b in (3, 7) and not quiet:
                    s.hit(o + t + LATE, "hatOpen", 0.5)  # the open hat into the change
                else:
                    s.hit(o + t + LATE, "hat", 0.28 if quiet else 0.36)
    if fill:
        for t, sound, v in fill:
            s.hit(o + t, sound, v)

# MARK: Bass: the boogie line, a note a beat (root, third, fifth, sixth, and back from the
# seventh). Two beats a bar in the verse; the late eighth doubled from the solo on.

E1, F1, Fs1, G1, Gs1, A1, Bb1, B1, C2, Db2, D2, Eb2, E2, F2, G2, A2, Bb2 = 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 43, 45, 46
WALK = [  # by bar of the form
    [C2, E2, G2, A2], [Bb2, A2, G2, E2], [C2, E2, G2, A2], [Bb2, A2, G2, E2],
    [F1, A1, C2, D2], [Eb2, D2, C2, A1], [C2, E2, G2, A2], [C2, Bb1, A1, Gs1],
    [G1, B1, D2, E2], [F2, Eb2, D2, Db2], [C2, E2, G2, A2], [G2, F2, E2, D2],
]
ROOT = {"C7": C2, "F7": F1, "G7": G1}
FIFTH = {"C7": G2, "F7": C2, "G7": D2}
INTO = {"C7": Db2, "F7": E1, "G7": Fs1}  # a half step from the next root
for bar in range(s.bars):
    o = bar * BAR
    c, b = divmod(bar, 12)
    ch = chord_at(bar)
    nxt = chord_at(bar + 1)
    if bar == LAST:
        s.note(s.bass, o, C2, 1.0, 8)
        s.note(s.bass, o + 24, C2, 1.0, 40)
        continue
    if c == VERSE and b != 11:
        s.note(s.bass, o, ROOT[ch], 0.92, 20)
        s.note(s.bass, o + 24, FIFTH[ch], 0.78, 12)
        s.note(s.bass, o + 44, INTO[nxt], 0.7, 4)
        continue
    for beat, n in enumerate(WALK[b]):
        s.note(s.bass, o + beat * TPB, n, 0.95 if beat == 0 else 0.82, 11)
        if c in (SOLO, OUT) and bar != LAST - 1:
            s.note(s.bass, o + beat * TPB + LATE, n, 0.46, 3)  # the lump in the bass

# MARK: Chords part: the piano's sevenths (each variant: what its lesson taught).

VOICING = {  # (note, role, finger), the left hand, the pinky low
    "C7": [(48, "root", 5), (52, "third", 3), (55, "fifth", 2), (58, "seventh", 1)],   # C E G B♭
    "F7": [(48, "fifth", 5), (51, "seventh", 3), (53, "root", 2), (57, "third", 1)],   # C E♭ F A
    "G7": [(50, "fifth", 5), (53, "seventh", 3), (55, "root", 2), (59, "third", 1)],   # D F G B
}
# The lesson's two notes, the third and the seventh: one key down to the IV, one key up to the V.
SHELL = {
    "C7": [(52, "third", 2), (58, "seventh", 1)],   # E B♭
    "F7": [(51, "seventh", 2), (57, "third", 1)],   # E♭ A
    "G7": [(53, "seventh", 2), (59, "third", 1)],   # F B
}
# The lesson's keys (displayRoot 48 + the root): C E G, F A C, G B D.
ROOT3 = {"C7": 48, "F7": 53, "G7": 55}
LUMP = [(7, "fifth", 2), (9, "sixth", 1), (10, "seventh", 1), (9, "sixth", 1)]
if WRONGNOTE:
    # The left pinky's roots where Wrong Note teaches them (the IV and the V below the I), and
    # the thumb on every top key of the boogie.
    ROOT3 = {"C7": 48, "F7": 41, "G7": 43}
    LUMP = [(step, role, 1) for step, role, _ in LUMP]
# Wrong Note's right hand over that root: three notes, fingers 1 2 4.
RIGHT3 = {
    "C7": [(64, "third", 1), (67, "fifth", 2), (70, "seventh", 4)],   # E G B♭
    "F7": [(63, "seventh", 1), (65, "root", 2), (69, "third", 4)],    # E♭ F A
    "G7": [(62, "fifth", 1), (65, "seventh", 2), (71, "third", 4)],   # D F B
}
title = "Three chords" if TRIADS else "The boogie" if BOOGIE else "The groove" if COMP else "Root and chord" if SEVENS else "The comp"
chords = s.part("chords", title, "piano", "keys", "piano")
V = SHELL if COMP else VOICING
for bar in range(s.bars):
    o = bar * BAR
    ch = chord_at(bar)
    nxt = chord_at(bar + 1)
    if TRIADS:
        # Every beat of every bar; the last bar is the stop, the C once, held.
        for beat in range(1 if bar == LAST else 4):
            for step, role, f in ((0, "root", 5), (4, "third", 3), (7, "fifth", 1)):
                s.pnote(chords, o + beat * TPB, ROOT3[ch] + step, 40 if bar == LAST else 10, 1, f, role)
        continue
    if SEVENS:
        # The left pinky's root on the 1 (weight 1), the right hand's chord on the 2 and the 4
        # (weight 2, short). The last bar is the stop: both hands on the 1, held.
        s.pnote(chords, o, ROOT3[ch], 40 if bar == LAST else 10, 1, 5, "root", hand="l")
        for beat in ((0,) if bar == LAST else (1, 3)):
            for n, role, f in RIGHT3[ch]:
                s.pnote(chords, o + beat * TPB, n, 40 if bar == LAST else 6, 1 if bar == LAST else 2, f, role, hand="r")
        continue
    if BOOGIE:
        if bar == LAST:
            s.pnote(chords, o, ROOT3[ch], 40, 1, 5, "root")
            s.pnote(chords, o, ROOT3[ch] + 7, 40, 1, LUMP[0][2], "fifth")
            continue
        for beat, (step, role, f) in enumerate(LUMP):
            # The beat (the 1 weight 1, the others 2), then the same two keys on the late eighth (3).
            for t, lv, ln in ((beat * TPB, 1 if beat == 0 else 2, 7), (beat * TPB + LATE, 3, 4)):
                s.pnote(chords, o + t, ROOT3[ch], ln, lv, 5, "root")
                s.pnote(chords, o + t, ROOT3[ch] + step, ln, lv, f, role)
        continue
    if bar == LAST:
        s.pchord(chords, o, V["C7"], 1, 8)
        s.pchord(chords, o + 24, V["C7"], 1, 22)
        continue
    if kind(bar) == "A":
        # The 1 and the push before the 3, under the hammered riff.
        s.pchord(chords, o, V[ch], 1, 8)
        s.pchord(chords, o + 20, V[ch], 2, 10)
    else:
        # The landing: the 1, then the 3 and the 4 where the guitar leaves room, and the push.
        s.pchord(chords, o, V[ch], 1, 10)
        s.pchord(chords, o + 24, V[ch], 2, 8)
        s.pchord(chords, o + 36, V[ch], 2, 6)
        if bar + 1 != LAST:
            s.pchord(chords, o + 44, V[nxt], 3, 4)


def comp_v(e):
    t = e["t"] % BAR
    if TRIADS:
        return 0.62 if t == 0 else 0.5
    if BOOGIE:
        return 0.68 if t == 0 else 0.6 if t % TPB == 0 else 0.42
    if SEVENS:
        return 0.7 if t == 0 else 0.6
    soft = 0.85 if e["t"] // BAR // 12 == VERSE else 1.0
    return soft * (0.8 if t == 0 else 0.7 if t in (20, 24, 36) else 0.58)


s.chart_to_channel(chords, s.keys, comp_v)

# The right hand (the channel only), above the guitar. In the verse it answers the sung line:
# the E♭ crushed into the E with the G on top (the rub, out loud), a tremolo, a line down. In
# the out chorus it doubles the landing bars' 3 and 4.
C5, Eb5, E5, F5, G5, Ab5, A5, Bb5, C6 = 72, 75, 76, 77, 79, 80, 81, 82, 84
ANSWERS = {
    1: [(24, [Eb5], 2), (26, [E5, G5], 10), (36, [Bb5], 8), (44, [G5], 4)],
    5: [(24, [Ab5], 2), (26, [A5, C6], 10), (36, [F5], 8), (44, [Eb5], 4)],
    7: [(t, [C5 if (t // 4) % 2 == 0 else C6], 4) for t in range(24, 48, 4)],
    10: [(24, [C6], 8), (32, [Bb5], 4), (36, [G5], 8), (44, [Eb5], 4)],
}
for b, fill in ANSWERS.items():
    for t, notes, ln in fill:
        s.chord(s.keys, (VERSE * 12 + b) * BAR + t, notes, 0.6, ln)
HIGH = {"C7": [E5, G5, C6], "F7": [Eb5, A5, C6]}
for b in (1, 3, 5, 7):
    for t in (24, 36):
        s.chord(s.keys, (OUT * 12 + b) * BAR + t, HIGH[FORM[b]], 0.52, 6)
if not (TRIADS or BOOGIE or SEVENS):
    # The left hand's lump under the guitar's solo (the channel only): the root with the fifth,
    # then with the sixth, each on the beat and its late eighth.
    LOW = {"C7": 36, "F7": 41, "G7": 43}
    for bar in range(SOLO * 12, SOLO * 12 + 12):
        for beat in range(4):
            pair = [LOW[chord_at(bar)], LOW[chord_at(bar)] + (7 if beat % 2 == 0 else 9)]
            s.chord(s.keys, bar * BAR + beat * TPB, pair, 0.5, 7)
            s.chord(s.keys, bar * BAR + beat * TPB + LATE, pair, 0.36, 4)

# MARK: Melody part: the guitar. One box: middle C under the thumb, E♭, F, G, B♭ under the pinky.

C, Eb, F, Gb, G, Bb, Ct = 60, 63, 65, 66, 67, 70, 72
# (tick, note, length, weight[, from])
RIFF = {
    "C7": [(0, G, 12, 1), (12, G, 8, 2), (20, Bb, 4, 3), (24, G, 12, 2), (36, F, 8, 2), (44, Eb, 4, 3)],
    "F7": [(0, F, 12, 1), (12, F, 8, 2), (20, G, 4, 3), (24, F, 12, 2), (36, Eb, 8, 2), (44, Eb, 4, 3)],
    "G7": [(0, G, 12, 1), (12, G, 8, 2), (20, Bb, 4, 3), (24, G, 12, 2), (36, F, 8, 2), (44, G, 4, 3)],
}
# The turnaround: down the box a note a beat, B♭ G F E♭, and the riff comes round again.
TURN = [(0, Bb, 12, 1), (12, G, 12, 2), (24, F, 12, 2), (36, Eb, 8, 2), (44, F, 4, 3)]
# The landing bars of the head: C, then the E♭ on the 3, over the piano's E.
HEAD_LINE = {
    1: [(0, C, 18, 1), (24, Eb, 12, 1), (36, C, 12, 2)],
    3: [(0, C, 18, 1), (24, Eb, 8, 2), (32, F, 4, 3), (36, G, 8, 2), (44, Bb, 4, 3)],
    5: [(0, C, 18, 1), (24, Eb, 12, 1), (36, F, 12, 2)],
    7: [(0, C, 18, 1), (24, F, 8, 2), (32, G, 4, 3), (36, Bb, 12, 2)],
    10: [(0, C, 18, 1), (24, Eb, 12, 1), (36, C, 12, 2)],
}
# The verse: one line sung twice, over the I and then over the IV, and a third that answers it
# (AAB). It opens on the E♭. The long notes are where the piano answers.
SUNG = [(0, Eb, 8, 1), (8, Eb, 4, 3), (12, F, 12, 2), (24, G, 20, 2)]
VERSE_LINE = {
    0: SUNG + [(44, F, 4, 3)],
    1: [(0, Eb, 12, 1), (12, C, 24, 2)],
    2: SUNG + [(44, Bb, 4, 3)],
    3: [(0, G, 12, 1), (12, F, 8, 3), (20, Eb, 26, 2)],
    4: SUNG + [(44, F, 4, 3)],
    5: [(0, Eb, 12, 1), (12, C, 24, 2)],
    6: [(0, Eb, 8, 1), (8, Eb, 4, 3), (12, F, 12, 2), (24, Eb, 12, 2), (36, C, 12, 2)],
    7: [(0, C, 30, 1)],
    8: [(0, G, 12, 1), (12, G, 8, 3), (20, Bb, 16, 2), (36, G, 12, 2)],
    9: [(0, F, 12, 1), (12, F, 8, 3), (20, G, 16, 2), (36, Eb, 12, 2)],
    10: [(0, C, 30, 1)],
    11: TURN,
}
# The solo: it starts low and climbs. Every bar stands on a key of the box; the reach over it
# (C5) comes in at Medium, the blue note's crush only on Hard.
SOLO_LINE = {
    0: [(0, C, 12, 1), (12, Eb, 8, 2), (20, F, 4, 3), (24, G, 20, 2), (44, F, 4, 3)],
    1: [(0, Eb, 12, 1), (12, C, 20, 2), (36, Eb, 8, 2), (44, F, 4, 3)],
    2: [(0, G, 8, 1), (8, Bb, 4, 3), (12, G, 8, 2), (20, Bb, 4, 3), (24, Ct, 12, 2, 5), (36, Bb, 8, 2), (44, G, 4, 3)],
    3: [(0, F, 12, 1), (12, Eb, 8, 2), (20, C, 16, 2), (36, Eb, 8, 2), (44, C, 4, 3)],
    4: [(0, F, 8, 1), (8, G, 4, 3), (12, F, 12, 2), (24, Eb, 12, 2), (36, F, 8, 2), (44, G, 4, 3)],
    5: [(0, Bb, 20, 1), (20, G, 4, 3), (24, F, 12, 2), (36, Eb, 12, 2)],
    6: [(0, C, 12, 1), (12, Eb, 8, 2), (20, F, 2, 3), (22, Gb, 2, 3, 7), (24, G, 12, 1), (36, Bb, 8, 2), (44, Ct, 4, 3, 6)],
    7: [(0, Bb, 12, 1), (12, G, 12, 2), (24, F, 8, 2), (32, Eb, 4, 3), (36, C, 12, 2)],
    8: [(0, G, 8, 1), (8, G, 4, 3), (12, Bb, 12, 2), (24, G, 12, 2), (36, F, 8, 2), (44, G, 4, 3)],
    9: [(0, F, 8, 1), (8, F, 4, 3), (12, G, 12, 2), (24, Eb, 12, 2), (36, C, 8, 2), (44, Eb, 4, 3)],
    10: [(0, C, 18, 1), (24, Eb, 12, 2), (36, C, 12, 2)],
    11: TURN,
}
# The last two bars: the lick home, then the stop and the C.
ENDING = [(0, C, 12, 1), (12, Eb, 8, 3), (20, F, 4, 3), (24, G, 8, 2), (32, F, 4, 3), (36, Eb, 12, 2)]
STOP = [(0, C, 12, 1), (12, Eb, 10, 2), (24, C, 22, 1)]

# The fingers the module teaches (thumb on middle C, the pinky on B♭ and reaching the C above;
# the ring finger slides G♭ into G): the Stage shows these, not its planner's.
BOX = {C: 1, Eb: 2, F: 3, Gb: 4, G: 4, Bb: 5, Ct: 5}
melody = s.part("melody", "Electric guitar", "piano", "horns", "eguitar", box=BOX)
for bar in range(s.bars):
    o = bar * BAR
    c, b = divmod(bar, 12)
    k = kind(bar)
    if bar == LAST:
        line = STOP
    elif bar == LAST - 1:
        line = ENDING
    elif c == VERSE:
        line = VERSE_LINE[b]
    elif c == SOLO:
        line = SOLO_LINE[b]
    elif k == "T":
        line = TURN
    elif k == "A":
        line = RIFF[chord_at(bar)]
    else:
        line = HEAD_LINE[b]
    for t, n, ln, lv, *frm in line:
        s.pnote(melody, o + t, n, ln, lv, tier=frm[0] if frm else None)
s.fingered(melody)


def guitar_v(e):
    return 0.98 if e["lv"] == 1 else 0.88 if e["lv"] == 2 else 0.8


s.chart_to_channel(melody, s.horns, guitar_v)
# The record's own: the riff an octave down under the guitar (and an octave up in the out
# chorus), a fourth under the held stings, and the finger sliding into them from the fret below.
for e in list(melody):
    bar = e["t"] // BAR
    c = bar // 12
    riff = c in (HEAD, OUT) and (kind(bar) in ("A", "T") or bar >= LAST - 1)
    if riff:
        s.note(s.horns, e["t"], e["n"] - 12, 0.86, e["len"])
        if c == OUT and e["lv"] <= 2:
            s.note(s.horns, e["t"], e["n"] + 12, 0.66, e["len"])
        continue
    sting = e["n"] >= Bb and e["len"] >= 12
    if sting and c in (VERSE, SOLO):
        s.note(s.horns, e["t"], e["n"] - 5, 0.74, e["len"])
    if sting and e["t"] >= 2:
        s.note(s.horns, e["t"] - 2, e["n"] - 1, 0.66, 2)
s.horns.sort(key=lambda e: e["t"])

if TRIADS or BOOGIE:
    # The bars by the chord the hand plays (C, F, G).
    s.chords = [c.rstrip("7") for c in s.chords]
if TRIADS:
    assert len(chords) == (s.bars - 1) * 12 + 3 and all(e["lv"] == 1 for e in chords)
s.write()
