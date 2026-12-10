#!/usr/bin/env python3
"""Lake Street: a Chicago shuffle in E at 96, five choruses (2:30), the electric guitar through
the amp and the piano. Bart, 2026-12-09: "make a learning module like we did for a and g, but
this one is for e. And I want it to be by far our most musical one: the song needs to have
awesome composition in one of the blues genres we liked, the instrumentation needs to be
carefully chosen and tuned, it must have swing and grit ... I want to be able to send this to a
music teacher friend who loves blues and they should feel like we respect the music and the
music learning process". Named for the West Side street the L runs over; the music is ours.
The band is the one he called great on McLemore and Halsted (guitar, piano, bass, drums), now
on a shuffle.

    python3 apps/takt/scripts/songs/lake_street.py            -> Takt/Content/song-lake-street.json
    python3 apps/takt/scripts/songs/lake_street.py --triads   -> song-lake-street-triads.json
    python3 apps/takt/scripts/songs/lake_street.py --boogie   -> song-lake-street-boogie.json
    python3 apps/takt/scripts/songs/lake_street.py --comp     -> song-lake-street-comp.json

The three variants are the songs of the Learn module "E Blues: Lake Street" (lesson-B3): the
same record with the chords part replaced by what a lesson just taught. `--triads`: E, A and B
(pinky, middle finger, thumb) on every beat. `--boogie`: the shuffle left hand, the root with
the fifth, the sixth, the seventh and the sixth again, a beat each; Hard doubles every one on
the late eighth, which is the lump itself. `--comp`: the sevenths in two notes, the third and
the seventh (E7 G♯ D, A7 G C♯, B7 A D♯: a half step down to the IV, a whole step up to the V),
in the record's rhythm. None of the three is on the Stage's set list; the module opens them.

The form is the plain twelve bars: E7 ×4, A7 A7 E7 E7, B7 A7 E7 B7. The feel is a shuffle: the
late eighth is tick 8 of 12, and the swing in the parts comes from pushes, notes on that late
eighth held across the next beat, so it survives at Medium (a pickup four ticks before a beat is
only the record's).

The riff is one bar in E minor pentatonic under one hand (E4 under the thumb, G A B, D5 under
the pinky): E on the 1, a D on the 2, the B pushed on the late half of 2 and held across the 3,
A on the 4 and a G falling into the next bar's E. Over the IV and the V it keeps its shape on
the same five keys (A, G pushed, E; B, B pushed, A). The band stabs the 1 and the push with it:
the piano's two hits in a riff bar are the Charleston. The answer bar lands on the root and
leaves the 3 and the 4 to the piano.

Choruses, one thing each: Head (the guitar alone on the riff for two bars, then the band, the
snare from the start), Verse (down to the cross-stick and a two-beat bass; the guitar sings one
line twice, over the I and then over the IV, the way a blues is sung, and the piano's right hand
answers with crushed thirds), Breaks (four bars of stop time, the band on the 1 and the guitar
alone, then the riff), Guitar (the solo on the ride over the piano's left-hand lump), Out
(everybody on the riff, the bell, the piano's right hand up high, and the ending every blues
band knows: a stop, the chord a half step above, and home).

Chords part: the piano (keys channel), four-note sevenths voiced close and led by step (E7
E G♯ B D, A7 E G A C♯, B7 F♯ A B D♯). Riff bars: the 1 (weight 1) and the push (2). Answer
bars: the 1 (1), the 3 and the 4 (2), the push into the next chord (3). Melody part: the guitar
(horns channel, `eguitar` through `amp.horns`), one anchor a bar on the 1 and a second on the 3
in three answer bars a chorus; the reach above the box (E5) carries `from` 5, the blue note's
crush (B♭ into B) `from` 7.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import BAR, TPB, Song  # noqa: E402

TRIADS = "--triads" in sys.argv
BOOGIE = "--boogie" in sys.argv
COMP = "--comp" in sys.argv
FORM = ["E7", "E7", "E7", "E7", "A7", "A7", "E7", "E7", "B7", "A7", "E7", "B7"]
NAMES = ["Head", "Verse", "Breaks", "Guitar", "Out"]
HEAD, VERSE, BREAKS, SOLO, OUT = range(5)
STYLE, KEY, TEMPO, ART, SEED = "Chicago shuffle", "E", 96, "el", 1954
if TRIADS:
    s = Song("song-lake-street-triads", "Lake Street Chords", STYLE, KEY, TEMPO, ART,
             "E, A and B on every beat, under the guitar.", seed=SEED)
elif BOOGIE:
    s = Song("song-lake-street-boogie", "Lake Street Boogie", STYLE, KEY, TEMPO, ART,
             "The left hand that drives a shuffle: the root with the fifth, the sixth, the seventh and back.", seed=SEED)
elif COMP:
    s = Song("song-lake-street-comp", "Lake Street Groove", STYLE, KEY, TEMPO, ART,
             "E7, A7 and B7 in two notes, the way the piano plays them: the 1, the push, and the gaps.", seed=SEED)
else:
    s = Song("song-lake-street", "Lake Street", STYLE, KEY, TEMPO, ART,
             "A shuffle in E under the L tracks. One riff with a push, four bars of breaks, the half-step ending.", seed=SEED)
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
# From the stems of the first render (drums −29.6, bass −28.6, keys −28.7, horns −27.1 dBFS mean
# against the blues band's −28 / −29 / −30 / −28.5): the drums stay, the rest come down to them.
s.levels = {"keys": -4.3, "bass": -0.4, "horns": -4.4}
# Between McLemore's amp (drive 16) and Halsted's (22): grit without the fuzz.
s.amp = {"horns": {"drive": 20, "bias": 0.2, "tight": 125, "mid": 5, "tone": 6200, "presence": 6, "level": -9, "room": 0.25}}
s.bars = 12 * len(NAMES)
s.chords = [FORM[b % 12] for b in range(s.bars)]
s.chords[-1] = "E7"
for c, name in enumerate(NAMES):
    s.section(c * 12, name)
LAST = s.bars - 1
LATE = 8  # the shuffle's late eighth


def chord_at(bar):
    return "E7" if bar >= LAST else FORM[bar % 12]


def kind(bar):
    """A: a riff bar. B: the landing and the piano's answer. T: the turnaround."""
    b = bar % 12
    return "T" if b == 11 else "A" if b in (0, 2, 4, 6, 8, 9) else "B"


def intro(bar):
    """The first two bars: the guitar alone on the riff."""
    return bar < 2


def broken(bar):
    """The breaks: the band hits the 1 and lays out."""
    return bar // 12 == BREAKS and bar % 12 < 4


# MARK: Drums: a shuffle. The kick on the 1 and the 3 and under the push, the snare fat on 2 and 4.

INTO_BAND = [(36, "snare", 0.7), (40, "snare", 0.55), (44, "snare", 0.9)]
FILLS = [  # bar 12 of each chorus, into the next
    [(24, "snare", 0.6), (32, "snare", 0.7), (36, "tomHi", 0.8), (44, "tomLo", 0.9)],
    [(24, "snare", 0.55), (28, "snare", 0.5), (32, "snare", 0.65), (36, "snare", 0.78), (40, "snare", 0.72), (44, "snare", 0.95)],
    [(24, "tomHi", 0.7), (28, "tomHi", 0.6), (32, "tomHi", 0.75), (36, "tomLo", 0.85), (40, "tomLo", 0.7), (44, "snare", 0.95)],
    [(12, "snare", 0.5), (20, "snare", 0.6), (24, "snare", 0.62), (28, "snare", 0.55), (32, "snare", 0.7), (36, "tomHi", 0.8), (40, "tomLo", 0.86), (44, "snare", 1.0)],
]
BACK_IN = [(24, "snare", 0.5), (32, "snare", 0.6), (36, "snare", 0.7), (40, "snare", 0.8), (44, "snare", 0.94)]
SMALL = [(36, "snare", 0.8), (44, "tomLo", 0.9)]
ENDING_FILL = [(36, "snare", 0.75), (40, "snare", 0.7), (44, "snare", 0.95)]
for bar in range(s.bars):
    o = bar * BAR
    c, b = divmod(bar, 12)
    if bar == LAST:
        # The stop, the chord a half step above on the 2, and home on the 3.
        for t, v in [(0, 1.0), (12, 0.86), (24, 1.0)]:
            s.hit(o + t, "kick", v)
            s.hit(o + t, "snare", v)
        s.hit(o, "crash", 0.9)
        s.hit(o + 24, "crash", 1.0)
        continue
    if intro(bar):
        for t in (12, 36):
            if bar == 0 or t < INTO_BAND[0][0]:
                s.hit(o + t, "hatFoot", 0.6)
        if bar == 1:
            for t, sound, v in INTO_BAND:
                s.hit(o + t, sound, v)
        continue
    if broken(bar):
        s.hit(o, "kick", 1.0)
        s.hit(o, "snare", 0.95)
        s.hit(o, "crash", 0.9 if b == 0 else 0.7)
        if b == 3:
            s.hit(o + 12, "hatFoot", 0.5)
            for t, sound, v in BACK_IN:
                s.hit(o + t, sound, v)
        else:
            for t in (12, 36):
                s.hit(o + t, "hatFoot", 0.5)
        continue
    fill = ENDING_FILL if bar == LAST - 1 else FILLS[c] if b == 11 else SMALL if b == 7 and c in (SOLO, OUT) else None
    fill_from = fill[0][0] if fill else BAR
    ride = c in (SOLO, OUT)
    quiet = c == VERSE
    s.hit(o, "kick", 0.88 if quiet else 0.98)
    if 24 < fill_from:
        s.hit(o + 24, "kick", 0.74 if quiet else 0.84)
    if kind(bar) == "A" and 20 < fill_from:
        s.hit(o + 20, "kick", 0.5 if quiet else 0.74)  # under the push
    if c >= BREAKS and b % 2 == 1 and 44 < fill_from:
        s.hit(o + 44, "kick", 0.42)
    if b == 0 or bar == 2 or (b in (4, 8) and c in (SOLO, OUT)) or (c == BREAKS and b == 4):
        s.hit(o, "crash", 0.85 if b == 0 or bar == 2 else 0.62)
    for t in (12, 36):
        if t < fill_from:
            if quiet:
                s.hit(o + t, "xstick", 0.85, 0.04)
            else:
                s.hit(o + t, "snare", 0.9 if c == HEAD else 0.97, 0.04)
    if not quiet:
        for t in (8, 32):
            if t < fill_from and s.rng.random() < 0.55:
                s.hit(o + t, "snare", 0.16, 0.04)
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

# MARK: Bass: the walk, a note a beat. Two beats a bar in the verse.

E1, F1, Fs1, G1, Gs1, A1, As1, B1, Cs2, D2, Ds2, E2, Fs2, G2, A2 = 28, 29, 30, 31, 32, 33, 34, 35, 37, 38, 39, 40, 42, 43, 45
WALK = [  # by bar of the form
    [E1, Gs1, B1, Cs2], [D2, Cs2, B1, Gs1], [E1, Gs1, B1, Cs2], [D2, Cs2, B1, Gs1],
    [A1, Cs2, E2, Fs2], [G2, Fs2, E2, Cs2], [E1, Gs1, B1, Cs2], [D2, Cs2, B1, As1],
    [B1, Ds2, Fs2, A2], [A1, G1, Fs1, F1], [E1, Gs1, B1, Cs2], [B1, A1, Gs1, Fs1],
]
ROOT = {"E7": E1, "A7": A1, "B7": B1}
FIFTH = {"E7": B1, "A7": E2, "B7": Fs2}
INTO = {"E7": F1, "A7": Gs1, "B7": As1}  # a half step from the next root
for bar in range(s.bars):
    o = bar * BAR
    c, b = divmod(bar, 12)
    ch = chord_at(bar)
    nxt = chord_at(bar + 1)
    if intro(bar):
        continue
    if bar == LAST:
        s.note(s.bass, o, E1, 1.0, 8)
        s.note(s.bass, o + 12, F1, 0.9, 10)
        s.note(s.bass, o + 24, E1, 1.0, 40)
        continue
    if broken(bar):
        s.note(s.bass, o, ROOT[ch], 1.0, 8)
        if b == 3:
            s.note(s.bass, o + 24, E1, 0.75, 10)
            s.note(s.bass, o + 36, Gs1, 0.85, 10)
        continue
    if c == VERSE and b != 11:
        s.note(s.bass, o, ROOT[ch], 0.92, 20)
        s.note(s.bass, o + 24, FIFTH[ch], 0.78, 12)
        s.note(s.bass, o + 44, INTO[nxt], 0.7, 4)
        continue
    for beat, n in enumerate(WALK[b]):
        s.note(s.bass, o + beat * TPB, n, 0.95 if beat == 0 else 0.82, 11)
    if c in (SOLO, OUT) and bar != LAST - 1:
        s.note(s.bass, o + 44, WALK[b][3], 0.5, 3)  # the shuffle in the walk

# MARK: Chords part: the piano's sevenths (each variant: what its lesson taught).

VOICING = {  # (note, role, finger), the left hand, the pinky low
    "E7": [(52, "root", 5), (56, "third", 3), (59, "fifth", 2), (62, "seventh", 1)],   # E G♯ B D
    "A7": [(52, "fifth", 5), (55, "seventh", 3), (57, "root", 2), (61, "third", 1)],   # E G A C♯
    "B7": [(54, "fifth", 5), (57, "seventh", 3), (59, "root", 2), (63, "third", 1)],   # F♯ A B D♯
    "F7": [(53, "root", 5), (57, "third", 3), (60, "fifth", 2), (63, "seventh", 1)],   # the ending's chord
}
# The lesson's two notes, the third and the seventh: a half step down to the IV, a whole step up to the V.
SHELL = {
    "E7": [(56, "third", 2), (62, "seventh", 1)],   # G♯ D
    "A7": [(55, "seventh", 2), (61, "third", 1)],   # G C♯
    "B7": [(57, "seventh", 2), (63, "third", 1)],   # A D♯
    "F7": [(57, "third", 2), (63, "seventh", 1)],   # A E♭
}
# The lesson's keys (displayRoot 48 + the root): E G♯ B, A C♯ E, B D♯ F♯.
ROOT3 = {"E7": 52, "A7": 57, "B7": 59}
LUMP = [(7, "fifth", 2), (9, "sixth", 1), (10, "seventh", 1), (9, "sixth", 1)]
title = "Three chords" if TRIADS else "The boogie" if BOOGIE else "The groove" if COMP else "The comp"
chords = s.part("chords", title, "piano", "keys", "piano")
V = SHELL if COMP else VOICING
for bar in range(s.bars):
    o = bar * BAR
    ch = chord_at(bar)
    nxt = chord_at(bar + 1)
    if TRIADS:
        # Every beat of every bar; the last bar is the stop, the E once, held.
        for beat in range(1 if bar == LAST else 4):
            for step, role, f in ((0, "root", 5), (4, "third", 3), (7, "fifth", 1)):
                s.pnote(chords, o + beat * TPB, ROOT3[ch] + step, 40 if bar == LAST else 10, 1, f, role)
        continue
    if BOOGIE:
        if bar == LAST:
            s.pnote(chords, o, ROOT3[ch], 40, 1, 5, "root")
            s.pnote(chords, o, ROOT3[ch] + 7, 40, 1, 2, "fifth")
            continue
        for beat, (step, role, f) in enumerate(LUMP):
            # The beat (the 1 weight 1, the others 2), then the same two keys on the late eighth (3).
            for t, lv, ln in ((beat * TPB, 1 if beat == 0 else 2, 7), (beat * TPB + LATE, 3, 4)):
                s.pnote(chords, o + t, ROOT3[ch], ln, lv, 5, "root")
                s.pnote(chords, o + t, ROOT3[ch] + step, ln, lv, f, role)
        continue
    if intro(bar):
        continue
    if bar == LAST:
        s.pchord(chords, o, V["E7"], 1, 8)
        s.pchord(chords, o + 12, V["F7"], 2, 10)
        s.pchord(chords, o + 24, V["E7"], 1, 22)
        continue
    if broken(bar):
        s.pchord(chords, o, V[ch], 1, 8)
        continue
    if kind(bar) == "A":
        # The Charleston: the 1 and the push, with the riff.
        s.pchord(chords, o, V[ch], 1, 8)
        s.pchord(chords, o + 20, V[ch], 2, 10)
    else:
        # The answer: the 1, then the 3 and the 4 where the guitar leaves room, and the push.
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
    soft = 0.85 if e["t"] // BAR // 12 == VERSE else 1.0
    return soft * (0.8 if t == 0 else 0.7 if t in (20, 24, 36) else 0.58)


s.chart_to_channel(chords, s.keys, comp_v)

# The right hand (the channel only). In the verse it answers the guitar: a crushed third, a
# tremolo, a line down. In the out chorus it doubles the answer bars' 3 and 4 up high.
E5, G5, Gs5, A5, B5, C6, Cs6, D6, E6 = 76, 79, 80, 81, 83, 84, 85, 86, 88
ANSWERS = {
    1: [(24, [G5], 2), (26, [Gs5, B5], 10), (36, [D6], 8), (44, [B5], 4)],
    5: [(24, [C6], 2), (26, [Cs6, E6], 10), (36, [A5], 8), (44, [G5], 4)],
    7: [(t, [E5 if (t // 4) % 2 == 0 else E6], 4) for t in range(24, 48, 4)],
    10: [(24, [E6], 8), (32, [D6], 4), (36, [B5], 8), (44, [G5], 4)],
}
for b, fill in ANSWERS.items():
    for t, notes, ln in fill:
        s.chord(s.keys, (VERSE * 12 + b) * BAR + t, notes, 0.6, ln)
HIGH = {"E7": [Gs5, B5, E6], "A7": [G5, Cs6, E6]}
for b in (1, 3, 5, 7):
    for t in (24, 36):
        s.chord(s.keys, (OUT * 12 + b) * BAR + t, HIGH[FORM[b]], 0.52, 6)
if not (TRIADS or BOOGIE):
    # The left hand's lump under the guitar's solo (the channel only): the root with the fifth,
    # then with the sixth, each on the beat and its late eighth.
    LOW = {"E7": 40, "A7": 45, "B7": 47}
    for bar in range(SOLO * 12, SOLO * 12 + 12):
        for beat in range(4):
            pair = [LOW[chord_at(bar)], LOW[chord_at(bar)] + (7 if beat % 2 == 0 else 9)]
            s.chord(s.keys, bar * BAR + beat * TPB, pair, 0.5, 7)
            s.chord(s.keys, bar * BAR + beat * TPB + LATE, pair, 0.36, 4)

# MARK: Melody part: the guitar. One box: E4 under the thumb, G4, A4, B4, D5 under the pinky.

E4, G4, A4, Bb4, B4, D5, E5m = 64, 67, 69, 70, 71, 74, 76
# (tick, note, length, weight[, from])
RIFF = {
    "E7": [(0, E4, 12, 1), (12, D5, 8, 3), (20, B4, 16, 2), (36, A4, 8, 2), (44, G4, 4, 3)],
    "A7": [(0, A4, 12, 1), (12, B4, 8, 3), (20, G4, 16, 2), (36, E4, 8, 2), (44, G4, 4, 3)],
    "B7": [(0, B4, 12, 1), (12, D5, 8, 3), (20, B4, 16, 2), (36, A4, 8, 2), (44, B4, 4, 3)],
}
TURN = [(0, B4, 12, 1), (12, D5, 8, 3), (20, B4, 16, 2), (36, A4, 8, 2), (44, G4, 4, 3)]
# The answer bars of the head: the root, then a few notes on the 3 and the 4 with the piano.
# The second landing hangs on the fifth (B), the question before the IV; Beginner gets a second
# key in the first four bars from it.
HEAD_LINE = {
    1: [(0, E4, 18, 1), (24, G4, 8, 1), (32, A4, 4, 3), (36, B4, 12, 2)],
    3: [(0, B4, 18, 1), (24, D5, 8, 2), (32, B4, 4, 3), (36, A4, 8, 2), (44, G4, 4, 3)],
    5: [(0, A4, 18, 1), (24, G4, 8, 1), (32, E4, 4, 3), (36, G4, 12, 2)],
    7: [(0, E4, 18, 1), (24, G4, 8, 2), (32, A4, 4, 3), (36, B4, 8, 2), (44, D5, 4, 3)],
    10: [(0, E4, 18, 1), (24, G4, 8, 1), (32, A4, 4, 3), (36, G4, 12, 2)],
}
# The verse: one line sung twice, over the I and then over the IV, and a third that answers it
# (AAB). The long notes are where the piano answers.
VERSE_LINE = {
    0: [(0, B4, 20, 1), (20, D5, 16, 2), (36, B4, 8, 2), (44, A4, 4, 3)],
    1: [(0, G4, 12, 1), (12, E4, 24, 2)],
    2: [(0, B4, 20, 1), (20, D5, 16, 2), (36, B4, 8, 2), (44, D5, 4, 3)],
    3: [(0, B4, 12, 1), (12, A4, 8, 3), (20, G4, 26, 2)],
    4: [(0, B4, 20, 1), (20, D5, 16, 2), (36, B4, 8, 2), (44, A4, 4, 3)],
    5: [(0, G4, 12, 1), (12, E4, 24, 2)],
    6: [(0, B4, 20, 1), (20, A4, 16, 2), (36, G4, 12, 2)],
    7: [(0, E4, 30, 1)],
    8: [(0, B4, 12, 1), (12, B4, 8, 3), (20, D5, 16, 2), (36, B4, 12, 2)],
    9: [(0, A4, 12, 1), (12, A4, 8, 3), (20, B4, 16, 2), (36, G4, 12, 2)],
    10: [(0, E4, 30, 1)],
    11: TURN,
}
# The breaks: four bars with the guitar alone, up the box and back, the blue note crushed into
# the B. Then the riff.
BREAK_LINE = {
    0: [(0, E4, 12, 1), (12, G4, 8, 2), (20, A4, 2, 3), (22, Bb4, 2, 3, 7), (24, B4, 12, 2), (36, D5, 8, 2), (44, B4, 4, 3)],
    1: [(0, D5, 12, 1), (12, B4, 8, 3), (20, A4, 16, 2), (36, G4, 8, 2), (44, E4, 4, 3)],
    2: [(0, E4, 12, 1), (12, G4, 8, 2), (20, A4, 2, 3), (22, Bb4, 2, 3, 7), (24, B4, 12, 2), (36, D5, 8, 2), (44, E5m, 4, 3, 6)],
    3: [(0, D5, 12, 1), (12, B4, 4, 3), (16, A4, 4, 3), (20, G4, 4, 3), (24, E4, 12, 2), (36, G4, 8, 2), (44, G4, 4, 3)],
}
# The solo: every bar stands on a key of the box; the reach over it (E5) comes in at Medium.
SOLO_LINE = {
    0: [(0, B4, 8, 1), (8, D5, 4, 3), (12, B4, 8, 2), (20, D5, 16, 2), (36, B4, 8, 2), (44, A4, 4, 3)],
    1: [(0, G4, 12, 1), (12, E4, 8, 2), (20, G4, 4, 3), (24, A4, 8, 2), (34, Bb4, 2, 3, 7), (36, B4, 12, 2)],
    2: [(0, D5, 12, 1), (12, D5, 8, 3), (20, E5m, 16, 2, 5), (36, D5, 8, 2), (44, B4, 4, 3)],
    3: [(0, A4, 8, 1), (8, B4, 4, 3), (12, A4, 8, 2), (20, G4, 16, 2), (36, E4, 8, 2), (44, G4, 4, 3)],
    4: [(0, A4, 12, 1), (12, G4, 8, 2), (20, E4, 4, 3), (24, G4, 8, 2), (32, A4, 4, 3), (36, B4, 8, 2), (44, A4, 4, 3)],
    5: [(0, G4, 20, 1), (20, A4, 4, 3), (24, B4, 4, 3), (28, A4, 4, 3), (32, G4, 4, 3), (36, E4, 12, 2)],
    6: [(0, D5, 12, 1), (12, E5m, 12, 2, 5), (24, D5, 12, 1), (36, B4, 8, 2), (44, A4, 4, 3)],
    7: [(0, B4, 20, 1), (20, A4, 4, 3), (24, G4, 8, 2), (32, A4, 4, 3), (36, B4, 8, 2), (44, D5, 4, 3)],
    8: [(0, D5, 8, 1), (8, D5, 4, 3), (12, D5, 8, 3), (20, B4, 16, 2), (36, A4, 8, 2), (44, B4, 4, 3)],
    9: [(0, A4, 12, 1), (12, B4, 8, 3), (20, G4, 16, 2), (36, E4, 8, 2), (44, G4, 4, 3)],
    10: [(0, E4, 18, 1), (24, G4, 8, 2), (32, A4, 4, 3), (36, B4, 8, 2), (44, D5, 4, 3)],
    11: TURN,
}
# The last two bars: the lick home, then the stop, the fall of a third over the chord above, home.
ENDING = [(0, E4, 12, 1), (12, G4, 8, 3), (20, A4, 4, 3), (24, B4, 8, 2), (32, A4, 4, 3), (36, G4, 12, 2)]
STOP = [(0, E4, 12, 1), (12, G4, 10, 2), (24, E4, 22, 1)]

melody = s.part("melody", "Electric guitar", "piano", "horns", "eguitar")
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
    elif broken(bar):
        line = BREAK_LINE[b]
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
# chorus), a fourth under the held stings, the way a blues guitar grabs two strings, and the
# finger sliding into them from the fret below.
for e in list(melody):
    bar = e["t"] // BAR
    c = bar // 12
    riff = (c in (HEAD, OUT) or (c == BREAKS and not broken(bar))) and (kind(bar) in ("A", "T") or bar >= LAST - 1)
    if riff:
        s.note(s.horns, e["t"], e["n"] - 12, 0.86, e["len"])
        if c == OUT and e["lv"] <= 2:
            s.note(s.horns, e["t"], e["n"] + 12, 0.66, e["len"])
        continue
    sting = e["n"] >= D5 and e["len"] >= 12
    if sting and c in (VERSE, BREAKS, SOLO):
        s.note(s.horns, e["t"], e["n"] - 5, 0.74, e["len"])
    if sting and e["t"] >= 2:
        s.note(s.horns, e["t"] - 2, e["n"] - 1, 0.66, 2)
s.horns.sort(key=lambda e: e["t"])

if TRIADS or BOOGIE:
    # The bars by the chord the hand plays (E, A, B).
    s.chords = [c.rstrip("7") for c in s.chords]
if TRIADS:
    assert len(chords) == (s.bars - 1) * 12 + 3 and all(e["lv"] == 1 for e in chords)
s.write()
