"""Two real records on the Stage: Texas Moaner Blues (1924) and Dipper Mouth Blues (1923).

    python3 scripts/songs/records.py

Bart, 2026-12-10: "the actual recording, do not 'reinterpret it' ... it must have a chart for me
to play. YOUR CALL: whether just chords and/or a melody line, but definitely on various
difficulty levels." Both records are in the public domain in the US (FREE-BLUES.md).

The band here is the record itself (`record` in the song file: the audio, the second every beat
falls on, its tuning, its level); the app plays it untouched at its own speed and follows its
beats. The player is the band's pianist: one part, the chords, comped on the changes. No melody
part: the horns' lines could not be taken down from a 1920s record by measurement alone.

Where everything comes from: `scripts/records/map.py` tracked each record's beats and read its
bars (the maps beside it hold the beats and the evidence bar by bar). The forms below are
written by hand from that evidence. Nobody has listened: where a bar reads differently from
chorus to chorus, the chart plays only the notes every reading shares, and says so here.

**Texas Moaner Blues**: Clarence Williams' Blue Five (Louis Armstrong, Sidney Bechet), OKeh,
1924. E flat, 5 cents sharp, 78 a minute. Five 12-bar choruses from the first beat, then a
two-bar ending: 62 bars, 3:10.
    Eb | Bb7 | Eb | Eb7 | Ab7 | Abm | Eb | Eb | Bb7 | (Ab) Bb7 | Eb | Eb7 Bb7
- Bar 2 reads Bb7 in choruses 1 to 3 and Eb7 in 4 and 5; written that way.
- Bar 6: C flat is the strongest low note in every chorus, so A flat minor.
- Bar 10's first half is the doubtful one (E flat, C and A flat or A): the chart plays E flat
  and C there, which sit in every reading, and Bb7 on the 3.
- **One bar is a beat short.** From chorus 3 on, every chord change sits one tracked beat
  earlier than in choruses 1 and 2 (each chorus fits the chart best that way, and the low
  notes of bars 9 and 10 say the same); the beat goes missing in bars 5 to 8 of chorus 3,
  about 1:32, where the tracked beats also bunch up. The band dropping a beat, or the disc
  skipping: the measurement cannot tell. Bars 7 and 8 hold the same chord, so the short bar
  is written as bar 7 (`SHORT`): its four beats are spread over the record's three and the
  chart plays only its 1.
- The ending: the band stops on the 4 of the last chorus's last bar, a break of five seconds,
  then one last chord. Its low notes read B flat with E flat and G above: written as E flat
  without a third (E flat and B flat, in every reading).
A slow blues pianist of 1924 plays four to the bar, so that is the record's level: the 1
(weight 1), the 3 (2), the 4 from Medium up, the 2 last.

**Dipper Mouth Blues**: King Oliver's Jazz Band (Oliver and Armstrong, cornets; Johnny Dodds,
clarinet), Gennett, 1923. The tune is in C; this transfer runs slow and sounds 79 cents under
C, so the chart is in C and the keys are tuned down to the record. 200 a minute. A 4-bar intro,
nine 12-bar choruses, a 2-bar tag: 114 bars, 2:17.
    C | (F7 or F#dim) | C | C7 | F7 | F#dim | C | (A7) | G7 | G7 | C | C
- Bar 2 holds A, C and E flat in choruses 1 to 5 (F7 or F sharp diminished: the two differ
  only in the root, so the chart leaves the root out) and plain C in 6 to 9.
- Bar 6 reads F sharp diminished, D7 or F7 by the chorus: again A, C and E flat, no root.
- Bar 8 reads A7 in about half the choruses and C in the rest: the chart plays A, E and G,
  which are C6 under one reading and A7 under the other.
- Choruses 3 and 4 (the clarinet) are stop time, measured: the band hits the 1, the 2 and the
  3 and leaves the 4 empty (6 to 12 dB down) for ten bars. The record's level plays those hits.
- Chorus 8 ends in the break ("Oh, play that thing!"): the band stops after the 1 of bar 11.
- The intro's chords were not read; the chart rests there (4.8 s) and comes in with the band.
At 200 a bar is 1.2 s, so a chord every two bars is Beginner (the changes of a 12-bar fall on
exactly those bars), a chord a bar Easy, the 3 added in every other bar Medium, and the
two-beat (the 1 and the 3 of every bar) Hard.
"""
import json
from pathlib import Path

from common import TPB, BAR, Song

MAPS = Path(__file__).resolve().parent.parent / "records"


def beats(name, first, bars, short=(), pin=None):
    """The record's beats from bar 1 beat 1 (the map's beat `first`), one more than the song's
    (with its tail bar) needs; past the tracked end, the last beat length repeated.
    `short`: bars (0-based) the record plays in three beats. The app's bars are four beats, so
    such a bar's four are spread over the record's three; the chart plays only its 1.
    `pin`: {(bar, beat): seconds}, a beat put on an attack that was timed by itself (an ending
    out of tempo); the beats after it move with it."""
    m = json.loads((MAPS / f"{name}.map.json").read_text())
    g = m["beats"][first:]
    need = (bars + 1) * 4 + 1
    while len(g) < need:
        g.append(round(g[-1] + (g[-1] - g[-2]), 4))
    b, i = [], 0
    for bar in range(bars + 1):
        n = 3 if bar in short else 4
        b += [round(g[i] + (g[i + n] - g[i]) * k / 4, 4) for k in range(4)]
        i += n
    b.append(g[i])
    for (bar, beat), at in (pin or {}).items():
        k = bar * 4 + beat
        b[k:] = [round(t + at - b[k], 4) for t in b[k:]]
    assert all(y > x for x, y in zip(b, b[1:]))
    return b, m


def record_song(name, title, key, tempo, art, line, file, first, bars, cents, gain_db, pressing, short=(), pin=None):
    s = Song(name, title, "1920s record", key, tempo, art, line)
    # The disc itself (Licenses/README.md has the dates): the Stage draws the card's cover as
    # this record and names it where other songs name a style.
    s.pressing = pressing
    s.human = 0
    s.bars = bars
    b, m = beats(file.removeprefix("rec-"), first, bars, short, pin)
    s.record = {"file": file, "beats": b, "cents": cents, "gainDb": gain_db}
    # The count-in's click, and the piano for your keys; the band's channels stay empty.
    s.sounds = {"xstick": {"kit": "xstick", "gainDb": -4}}
    s.instruments = {"bass": "bass", "keys": "piano", "horns": "piano", "monitor": "piano"}
    return s


def hit(notes, bar, beat, voicing, lv, ln=11, tier=None):
    """A chord of weight `lv` on `beat` (0-3) of `bar`: `voicing` is [(note, role)] low to high,
    fingered for the left hand, pinky low."""
    fingers = {1: [1], 2: [5, 1], 3: [5, 3, 1], 4: [5, 3, 2, 1]}[len(voicing)]
    for (n, role), f in zip(voicing, fingers):
        Song.pnote(notes, bar * BAR + beat * TPB, n, ln, lv, f, role, tier)


# MARK: Texas Moaner Blues

# Chorus 3, bar 7: the record is a beat short here (about 1:32).
SHORT = 30


def texas():
    s = record_song("song-texas-moaner", "Texas Moaner Blues", "E♭", 78, "gramophone",
                    "Clarence Williams' Blue Five, 1924, with Louis Armstrong and Sidney Bechet. "
                    "The record itself, slow. You are the piano.",
                    "rec-texas-moaner", first=0, bars=62, cents=5, gain_db=-8.0,
                    pressing={"label": "OKeh", "catalog": "8171", "year": 1924, "color": "7A2A22"}, short=(SHORT,),
                    pin={(61, 1): 187.99})
    chords = s.part("chords", "The piano's chords", "piano", "keys", "piano")
    V = {
        "Eb": [(51, "root"), (55, "third"), (58, "fifth"), (63, "root")],
        "Eb7": [(51, "root"), (55, "third"), (58, "fifth"), (61, "seventh")],
        "Bb7": [(50, "third"), (53, "fifth"), (56, "seventh"), (58, "root")],
        "Ab7": [(51, "fifth"), (54, "seventh"), (56, "root"), (60, "third")],
        "Abm": [(51, "fifth"), (56, "root"), (59, "third"), (63, "fifth")],
        # Bar 10's first half: the two notes every reading of it holds.
        "Ab": [(51, "fifth"), (60, "third")],
    }
    for c in range(5):
        s.section(c * 12, f"Chorus {c + 1}")
        two = "Bb7" if c < 3 else "Eb7"
        form = ["Eb", two, "Eb", "Eb7", "Ab7", "Abm", "Eb", "Eb", "Bb7", ("Ab", "Bb7"), "Eb", ("Eb7", "Bb7")]
        for k, ch in enumerate(form):
            bar = c * 12 + k
            a, b = ch if isinstance(ch, tuple) else (ch, ch)
            s.chords.append(a if a == b else f"{a} {b}")
            hit(chords, bar, 0, V[a], 1)
            if bar == SHORT:
                continue
            hit(chords, bar, 1, V[a], 3)
            hit(chords, bar, 2, V[b], 2)
            if bar == 59:
                continue  # the band stops on the 4 of the last bar: the break
            hit(chords, bar, 3, V[b], 2, tier=4)
    # The ending: two bars of break (the chart rests, 5 s), then the last chord, out of tempo:
    # its attack was timed by itself (187.99 s) and the 2 of the last bar is pinned to it.
    s.section(60, "Ending")
    s.chords += ["—", "Eb"]
    hit(chords, 61, 1, [(51, "root"), (58, "fifth"), (63, "root")], 1, ln=24)
    s.write()


# MARK: Dipper Mouth Blues

def dipper():
    s = record_song("song-dipper-mouth", "Dipper Mouth Blues", "C", 200, "cornet",
                    "King Oliver's Jazz Band, 1923, young Louis Armstrong on second cornet. "
                    "The record itself, fast. You are the piano.",
                    "rec-dipper-mouth", first=10, bars=114, cents=-79, gain_db=-2.5,
                    pressing={"label": "Gennett", "catalog": "5132", "year": 1923, "color": "1F3A5F"})
    chords = s.part("chords", "The piano's chords", "piano", "keys", "piano")
    V = {
        "C": [(55, "fifth"), (57, "sixth"), (60, "root"), (64, "third")],
        "C7": [(55, "fifth"), (58, "seventh"), (60, "root"), (64, "third")],
        "F7": [(53, "root"), (57, "third"), (60, "fifth"), (63, "seventh")],
        # F7 or F sharp diminished: what the two share (no root).
        "F7*": [(57, "third"), (60, "fifth"), (63, "seventh")],
        "F#dim": [(57, "third"), (60, "fifth"), (63, "seventh")],
        # A7 or C6: A, E and G.
        "A7": [(55, "seventh"), (57, "root"), (64, "fifth")],
        "G7": [(55, "root"), (59, "third"), (62, "fifth"), (65, "seventh")],
    }
    NAME = {"F7*": "F7"}
    s.section(0, "Intro")
    s.chords += ["C"] * 4
    names = ["Ensemble", "Ensemble", "Clarinet", "Clarinet", "Ensemble", "Cornet", "Cornet", "Cornet", "Out chorus"]
    for c in range(9):
        if c == 0 or names[c] != names[c - 1]:
            s.section(4 + c * 12, names[c])
        stops = c in (2, 3)
        two = "F7*" if c < 5 else "C"
        form = ["C", two, "C", "C7", "F7", "F#dim", "C", "A7", "G7", "G7", "C", "C"]
        for k, ch in enumerate(form):
            bar = 4 + c * 12 + k
            s.chords.append(NAME.get(ch, ch))
            if c == 7 and k == 11:
                continue  # the break: "Oh, play that thing!"
            # The changes fall on the odd bars: those are the form's own hits.
            hit(chords, bar, 0, V[ch], 1 if k % 2 == 0 else 2)
            if c == 7 and k == 10:
                continue  # the band stops after the 1
            if stops and k < 10:
                hit(chords, bar, 1, V[ch], 3)
                hit(chords, bar, 2, V[ch], 3)
            elif k % 2 == 0:
                hit(chords, bar, 2, V[ch], 2, tier=4)  # Medium's step: the 3 of the form's bars
            else:
                hit(chords, bar, 2, V[ch], 3)
    s.section(112, "Tag")
    s.chords += ["C", "C"]
    hit(chords, 112, 0, V["C"], 1)
    hit(chords, 113, 0, V["C"], 1, ln=22)
    s.write()


if __name__ == "__main__":
    texas()
    dipper()
