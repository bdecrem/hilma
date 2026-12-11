# Blues tracks on the Stage: the reference sheet

Other people's blues we may ship (public-domain records and songs, with links and measured
tempo): [`FREE-BLUES.md`](FREE-BLUES.md).

What a blues song on Takt's Stage should feel like to play, level by level, for the chords part
and the melody part. Started 2026-10-31 (0.1 (59)) after two days of tuning Slow Burn by ear;
every chart we make for a blues track is held to this sheet, and the sheet grows as Bart plays.
The mechanism (tiers, knobs, the phrase cover, per-song patches) is `CHARTING.md`; this sheet
says what the result must be. The general rules every chart follows, blues or not, are
`CHARTING.md` "What makes a good chart" (one item a lesson learned, dated).

The tracks today: **Slow Burn** (slow blues in G, 90, four choruses, 2:08), **Slow Burn Short**
(the same once round, 0:32), **Boogie Shoes** (jump blues in C, 120, six choruses, 2:24),
**Pearl Street** (Texas shuffle in E, 112, five choruses with a stop-time chorus, 2:09, added
2026-10-31) and **Blue Lantern** (minor blues in D, 84, straight eighths over a sixteenth hat,
Rhodes, four choruses, 2:17, added 2026-10-31), and under the Stage's "All tracks" card three
old-school ones (2026-11-01): **Dockery** (Delta blues in A, 96, one guitar and a foot stomp,
stop-time tops, 2:00) and **Friars Point** (Delta boogie in E, 116, the boogie thumb under the
slide's triplets, 2:04), both charted to this sheet in 0.1 (73) (their columns below), and
**Maxwell Street** (Chicago blues in A, 80, the stop-time 12-bar with a unison riff, 2:24), not
charted yet (Bart: "without any charts"; its ladder falls out of the rules alone). **Halsted** (Chicago boogie in A, 148, the electric guitar through the
amp on the riff and a rolling piano, seven choruses with a stop-time chorus, 2:16, added
2026-11-07) sits under All tracks too, charted to this sheet (its columns below). **McLemore** (Memphis soul blues in F, 96,
straight eighths, the electric guitar and the piano trading over one riff in unison, five choruses with a
piano chorus and a guitar chorus that opens on four bars of breaks, 2:30, added 2026-11-09) sits beside it,
written by the `takt-blues` skill and charted by `takt-chart` (its columns below). **Roosevelt Road** (West Side minor blues in A minor, 90, 2:08, 2026-12-09) and **Lake Street** (Chicago shuffle in E, 96, the guitar through the amp and the piano on one riff with a push, five choruses with four bars of breaks, 2:30, 2026-12-09) are the songs of the Learn modules B2 and B3 and sit under All tracks; their figures are in the notes of §2 and §3. **Two real records** (2026-12-10, public domain, `FREE-BLUES.md`): **Texas Moaner Blues** (Clarence Williams' Blue Five, 1924, E flat, about 78, 3:10) and **Dipper Mouth Blues** (King Oliver's Jazz Band, 1923, C, about 200, 2:17): the record is the band and the clock, the chords part is the only part, their figures are in the notes of §3 and how they are made in §5. Generators in `scripts/songs/`, charts cut at
load time by `Takt/Content/charting.json`; every blues melody carries the same `songs` patch
there (Easy = tier 2, a chorus-long phrase, no borrowing on tier 2).

## 1. The ground rules

- **One speed.** The `tempo` in the song block is the song's 1x; the Stage plays every level and
  Adaptive at exactly that. Slow blues is 90, not 68 (Bart, 2026-10-31: 68 is "too boring");
  jump blues 120. A level is easier because it asks for fewer notes, never because the band
  slows down. The player's knob (0.1 (103)) can take a run under 1x to learn it; that run is
  practice, not a score. Flex (0.1 (145), the switch by the knob, off unless turned on) does
  the same by itself: the band gives when the notes go wrong and comes back when they go right,
  and a run or a chorus it slowed is practice too. No level is ever cut by it. A song played
  for a goal (0.1 (146)) opens in Practice, with Flex on, where nothing counts at any speed;
  its other side, "For the A", is the run at 1x that passes.
- **The band plays the rest.** Whatever a level leaves out of the part, the band's own
  instrument plays, so every level sounds like the record. The player hears the whole tune and
  plays a slice of it.
- **Every level is the one below plus more.** Climbing never takes a note away. What a player
  learned on Easy is still there on Medium.
- **Density is measured in onsets a second**, not in notes a bar, so a 90 and a 120 bpm chart
  read on the same scale. The `-LessonCheck` line "every level keeps its rules" prints the
  figure for every song, part and level; the numbers below come from it.
- **A level is still the line.** The melody levels keep the tune's keys, not one key with a
  rhythm (the phrase cover); the chord levels keep the changes (a note of every chord).
- **Notes are full length.** A level never shows a stub: on Beginner a note is at least a beat
  (or the part's usual weight-1 length). A grace note or an ornament lives on Hard.

## 2. Melody (the horn line on the piano)

The line is written with weights: **1** the anchors the phrase stands on (the long note on the
1, the landing of a lick; about one a bar in a slow blues), **2** the main passing notes and
answers, **3** pickups, triplet pushes, grace notes, turnarounds' ornaments. The levels are cut
from those weights, but **the density targets below are the spec**: when a line's weights give
a level the wrong density, patch the song in `charting.json` (`songs`) or rewrite the weights,
and say which in the song's generator docstring.

| Level | What you play | Onsets / s target | Slow Burn | Boogie Shoes | Pearl Street | Blue Lantern | Dockery | Friars Point | Halsted | McLemore |
|---|---|---|---|---|---|---|---|---|---| --- |
| Beginner | The anchors, one at a time, with room: never two inside 2.4 s, never 5 s of nothing. Every key of each four bars appears once. Learn where the phrases land. | 0.2 – 0.35 | 0.29 | 0.25 | 0.26 | 0.26 | 0.27 | 0.24 | 0.18 (one anchor every two bars, cut from Easy's chorus cover) | 0.36 (the 1 of nearly every bar: at 96 a bar is 2.5 s, just over the 2.4 s gap) |
| Easy | The anchors, all of them, plus the few keys they miss over a chorus. About one note a bar. No borrowing into silences. **Half of Medium.** | 0.4 – 0.55 | 0.43 | 0.52 (the anchors and the riff's landing F once a chorus, since 2026-11-08; was 0.88, then 0.64) | 0.51 | 0.41 | 0.50 | 0.55 | 0.65 (about a note a bar: at 148 a bar is 1.62 s) | 0.49 (the anchors, and the answer's main note on the 3 in three bars a chorus) |
| Medium | Most of the tune: anchors and main notes, nothing quicker than a beat's division you can read. | 0.8 – 1.1 (a jump-blues riff runs to 1.6) | 1.09 | 1.58 | 1.31 | 0.88 | 1.18 | 1.42 (a boogie) | 1.14 (tier 4, the riff without its ornaments) | 1.11 (the riff's bones F, A♭ B♭ and the answers; `space` 1.3 on tier 5) |
| Hard | The line as the record plays it: pushes, pickups, grace notes, the turnaround ornaments. | the record | 1.23 | 2.17 | 1.86 | 0.97 | 1.50 | 2.80 (the slide's triplets) | 4.29 (the riff, the runs, the solo's rakes) | 1.91 (the riff in full, the answers, the solo's stings up to A♭5) |
| Adaptive | Starts one rung under your last run's top (first time: rung 4); clean 4-bar blocks climb one rung, under 60 % or three misses in a row drop one. The seven rungs must climb smoothly: no rung more than twice the one below it. | | 0.29 · 0.43 · 0.84 · 0.87 · 1.09 · 1.11 · 1.23 | 0.25 · 0.52 · 0.83 · 1.49 · 1.58 · 1.69 · 2.17 | 0.26 · 0.51 · 0.77 · 1.23 · 1.31 · 1.42 · 1.86 | 0.26 · 0.41 · 0.68 · 0.74 · 0.88 · 0.94 · 0.97 | 0.27 · 0.50 · 0.78 · 1.11 · 1.18 · 1.18 · 1.50 | 0.24 · 0.55 · 0.80 · 1.34 · 1.42 · 1.86 · 2.80 | 0.18 · 0.65 · 0.81 · 1.14 · 1.93 · 2.46 · 4.29 | 0.36 · 0.49 · 0.77 (Easy+) · 0.93 · 1.11 · 1.89 · 1.91 |

Notes from play:

- 2026-10-30, Slow Burn melody Easy "charted like a Medium": the line is under a note a second,
  so Easy sat near the top of its own ladder. Beginner was added under it.
- 2026-10-30, Slow Burn Beginner notes "half length and don't attach": an ornament had been
  taken as the only F of its four bars. Hence `minBeats` (no stubs on Beginner).
- 2026-10-31, Slow Burn Easy "2x too hard": the two-bar key cover and 1.8 s borrowing filled it
  to 0.88 on a line with 0.41 anchors a second. Easy is now the anchors (0.43). Rule of thumb
  for every blues line: **Easy ≈ the weight-1 notes alone**; if the cover or the borrowing
  push it over 0.55, give the song a chorus-long phrase and no borrowing on that tier.
- 2026-10-31, Boogie Shoes re-weighted: the riff had two anchors a bar (0.95 a second of
  weight-1 notes), so Easy was the whole riff. One anchor a bar now, the note the bar lands on
  (the G on the 1, the C the lick falls to); Easy went from 0.88 to 0.64, Beginner 0.27 to 0.25,
  Medium and Hard unchanged. Easy still sits over the band because the riff repeats five keys
  every two bars and the chorus cover keeps them; the step Easy → Medium is 0.64 → 1.57, wide.
  Fixed 2026-11-08, below: Easy is the anchors alone.
- 2026-10-31, the two new tracks were written to the §4 recipe and landed inside the bands at
  the first charting: Pearl Street Easy 0.51, Blue Lantern Easy 0.41.
- 2026-11-01, the two Delta tracks (0.1 (73)): with the blues melody patch, Dockery's voice is
  0.27 · 0.50 · 1.18 on Beginner / Easy / Medium, inside the bands (Medium a hair over 1.1).
  **Friars Point's Beginner is every other anchor**: at 116 the bar is 2.07 s, under Beginner's
  2.4 s gap, so the first rung takes 0.24 and Easy (0.55, the anchors and the cover) is 2.3 times
  it, over the "twice" rule. Beginner cannot borrow (`fromAbove`), so a `space` patch on it does
  nothing; the rung between doesn't exist short of a 2.0 s gap, which would make Beginner the
  anchors themselves (≈ 0.48, over its band). Left as is, to hear: Beginner there is one note
  every other bar, which may be the right first rung for a 116 bpm boogie anyway.
- 2026-11-07, **Halsted** (148, the fastest blues on the Stage). At that tempo a bar is 1.62 s, so
  one anchor a bar is 0.62 a second, over Easy's band before the cover adds a key; the line has
  one anchor every two bars (the odd bar's plays as a main note, `halsted.py`), the blues melody
  patch (Easy tier 2, a chorus-long phrase, tier 2 `space: 0`) and Medium named tier 4 (tier 5,
  the default, is 1.93, the riff in full). Easy is 0.65, over the band: a chorus of this riff
  over A7, D7 and E7 has nine to thirteen keys and the cover keeps each, so a chorus can't go
  under about 0.6; it is a note a bar, which is what Easy reads like at 120. Beginner (0.18) is
  3.6 times under it, over the "twice" rule, as on Friars Point; it is cut from Easy's chart
  (`fromAbove`) and Easy's cover spends the chorus on keys, not anchors. To hear.
- 2026-11-08, **Boogie Shoes Easy is the anchors alone.** Bart: "still over the band (0.64, we
  want 0.4-0.55)… fix it without touching any other song and without making medium or hard a
  cliff". The riff has eleven keys a chorus and the anchors four, so the chorus cover alone kept
  Easy at 0.64 (92 notes: 72 anchors and 20 cover picks); a `phrase` of 24 measured 0.56 and of
  72 0.53, both uneven over the song (0.4–0.7 across eight bars: the picks pile into the first
  chorus) and still 2.1–2.3 times Beginner. The cover can't skip a key by weight (it picks before
  the weights), only by `from`: every non-anchor note carries `from: 3` now (`boogie_shoes.py`;
  CHARTING.md rule 17), so Easy is the anchors (70 of 72; two of the solo's fall inside the
  0.9 s gap), 0.49 a second and even, and the passing keys come back on tier 3, which the song
  names Easy+ (`"easy+": 3`, 0.83). Ladder 0.25 · 0.52 · 0.83 · 1.49 · 1.58 · 1.69 · 2.17,
  every rung under twice the one below (the ×2.6 Beginner → Easy warning is gone); the named
  levels 0.25 → 0.52 → 0.83 → 1.58 → 2.17. Medium 1.57 → 1.58 (two notes re-picked: each tier
  is seeded by the one under it), Hard the record, the band channels byte-identical, the other
  sixteen songs unchanged (`measure.ts --compare`). To hear: Easy's hand still jumps the record's
  octaves (23 moves in 12 moments, 3 positions, 19 semitones; §6 and LEVELING.md §4).

- 2026-12-09, **Roosevelt Road** melody (no column yet): 0.33 · 0.45 · 0.71 · 1.15 · 1.70 for Beginner, Easy (tier 2), Easy+ (3), Medium, Hard on McLemore's patch; hand 0 moves below Medium, 8 in 5 moments at Medium, 12 in 5 at Hard. Not played yet.
- 2026-12-09, **Lake Street** melody (no column yet; a shuffle at 96): 0.38 · 0.48 · 0.80 · 1.21 · 1.89 for Beginner, Easy (tier 2), Easy+ (3), Medium, Hard on McLemore's patch; the hand 0 moves below Medium (E4 under the thumb, G A B, D5 under the pinky), 4 in 3 moments at Medium, 8 in 4 at Hard. Beginner is a hair over its band (the 1 of nearly every bar, as on McLemore); Medium is over 1.1 the way a riff is. **Swing below Hard is a push**: a note on the late eighth held across the next beat (the riff's B on tick 20) is a second apart from its neighbors and plays from Easy+ up; a pickup four ticks before a beat is 0.208 s at 96, under every tier's gap but the record's, so the swung pairs are Hard's alone. The head's second landing hangs on the B so Beginner has two keys in the first four bars (the app's check failed on E alone). Not played yet.
- 2026-12-10, **Tutwiler** melody (no column yet; a lazy shuffle at 84, in C): 0.27 · 0.40 · 0.71 · 1.17 · 1.63 for Beginner, Easy (tier 2), Easy+ (3), Medium, Hard on Lake Street's patch. Medium is 0.07 over its band and stays: it is the riff ("a riff may run to 1.6"). The hand is the lesson's own five keys, middle C under the thumb and B♭ under the pinky, 0 moves through tier 4; the part carries a `box` (a finger per key) because the planner, left alone, moved the hand 10 times at Medium to keep the pinky off the black key.
- 2026-11-09, **McLemore** (96, straight eighths, the first track through both skills). One
  anchor a bar on the 1, every anchor and main note one of five keys (F4 A♭4 B♭4 C5 E♭5, the F
  minor pentatonic under one hand; the riff keeps its shape on those keys over the IV and the V
  instead of transposing), the reaches above (F5, A♭5) on `from` 5 and 6. With the blues melody
  patch Easy first read 0.45 and Beginner 0.40, the same chart twice: at 96 a bar is 2.5 s, so
  Beginner's 2.4 s gap keeps every anchor. A `gap` of 2.6 on Beginner made it every other bar
  (0.19, ×2.3 under Easy, 5 s between notes); the ladder has no rung between those two, so the
  cure was the line: the answer's main note on the 3 is a second anchor in three answer bars a
  chorus (a beat and a half from both downbeats), which lifts Easy to 0.49 and leaves Beginner
  at 0.36, a hair over its band and one note a bar. Easy+ is tier 3 (0.77: the anchors and one
  note of the riff a bar). Medium was 1.31 because tier 5's `space` (1.2 s) borrowed an ornament
  after the 3 of every riff bar (the 3 is 1.25 s from the next downbeat at 96); the song sets
  `space` 1.3 on that tier and Medium is the bones, 1.11. Named levels 0.36 → 0.49 → 0.77 →
  1.11 → 1.91, every step under twice. The hand: Easy 5 moves in 5 moments, 2 positions, inside
  an octave; Medium 14 in 11, 2 positions; Hard 20 in 9, 3 positions, a tenth (LEVELING.md §1):
  the lightest hand of any record melody here.

## 3. Chords (the comping)

The comping is written as chord hits with a weight per hit (**1** the downbeat hits the form
stands on, **2** the groove hits, the 3 or the and-of-2, **3** the pushes) and a role per note
(`root, third, fifth, seventh, sixth, ninth`). Levels cut both the rhythm (which hits) and the
voicing (how many notes, in that role order), one thing at a time.

| Level | What you play | Onsets / s target | Slow Burn | Boogie Shoes | Pearl Street | Blue Lantern | Dockery | Friars Point | Halsted | McLemore |
|---|---|---|---|---|---|---|---|---|---| --- |
| Beginner | One note a chord, the root, on the downbeat hits only, with room (2.4 s). Learn the changes. | 0.2 – 0.4 | 0.38 | 0.25 | 0.23 | 0.35 | 0.31 | 0.24 | 0.30 | 0.39 |
| Easy | Two-note chords (root + third). Slow Burn: the shell on the 1 and the 3 (tier 2, since 0.1 (63)); the others: the groove hits (tier 3). The Delta tracks: the chick after the 1 and the 3, on the off beat (Dockery tier 2). | 0.6 – 1.0 | 0.74 (was 1.11) | 0.99 | 0.87 | 0.99 | 0.76 | 0.96 | 0.60 (tier 2: the root and third on the 1) | 0.74 (tier 2: the root and third on the 1 and the 3) |
| Medium | Three-note chords on the groove. Same rhythm as Easy, the triad. Dockery: the three-note chick on every off beat. | 0.9 – 1.2 | 1.11 | 0.99 | 0.87 | 0.99 | 1.38 | 0.96 | 1.14 (tier 4: the triad on every beat) | 0.91 (tier 4: the triad on the 1 and the 3, and the 4 of every answer bar; Easy+ is tier 3, that rhythm in two notes) |
| Hard | The comping as the record plays it: four-note voicings, every push. The Delta tracks: the thumb and every chick. | the record | 1.84 | 1.31 | 1.55 | 1.10 | 2.82 | 3.68 | 4.35 (four notes on every beat and its eighth) | 1.26 (four notes, the pushes on the "and" of 2 and of 4) |
| Adaptive | Rungs: root alone → two-note spread → two-note on the groove → triad → + pushes → four notes → the record. | | 0.38 · 0.74 · 1.11 · 1.11 · 1.11 · 1.11 · 1.84 | 0.25 · 0.50 · 0.99 · 0.99 · 1.00 · 1.30 · 1.31 | 0.23 · 0.47 · 0.87 · 0.87 · 0.87 · 0.87 · 1.55 | 0.35 · 0.35 · 0.99 · 0.99 · 0.99 · 0.99 · 1.10 | 0.31 · 0.76 · 1.38 · 1.38 · 1.54 · 1.54 · 2.82 | 0.24 · 0.52 · 0.96 · 0.96 · 1.84 · 1.91 · 3.68 | 0.30 · 0.60 · 1.14 · 1.14 · 2.21 · 2.21 · 4.35 | 0.39 · 0.74 · 0.91 · 0.91 · 0.91 · 1.26 · 1.26 |

Notes from play:

- Easy and Medium share a rhythm by design (the step from Easy to Medium is the chord size, from
  Medium to Hard the rhythm). Slow Burn's rungs 3–6 all read 1.11: the pushes only arrive at the
  record. If a blues comping wants a middle step, write weight-2 hits on the and-of-4 pushes and
  keep weight 3 for the turnaround fills.
- The left hand plays the lower two notes, the right the melody, in the Stage's finger badges
  (the pinky low, as the lessons comp).
- 2026-10-31, Slow Burn chords Easy: "remove (almost) half of the chords to make it feel almost
  half as hard". Easy played the 1, the 3 and the 4 of every bar (three two-note chords a bar,
  1.11 a second); it is tier 2 now for both Slow Burn songs (`"chords": {"easy": 2}`): the
  shell on the 1 and the 3, two a bar, 0.74 a second, a third fewer. The ladder has no rung
  between that and the 1 alone (0.38, Beginner's rhythm with two notes), so "half" would mean
  the 1 alone; to hear which Bart means.
- 2026-11-01, the Delta thumbs (0.1 (73); superseded by the chick-first weights of 2026-11-02 below): a thumb part is a note a beat, so its ladder is the 1
  alone → the 1 and the 3 → every beat → every beat with the chick (the chick sits 0.21 s before
  the next thumb at 96, so only the record's tier takes it). Dockery Medium is 1.54 a second,
  over the 0.9–1.2 band, because the rung under it (0.79) is Easy; a Delta thumb has no rung
  between "half the beats" and "every beat". Friars Point's boogie walks root, fifth, sixth,
  seventh a note a beat with the chick on every late eighth: 0.24 · 0.48 · 0.96 (Easy, the 1
  and the 3) · 0.96 (Medium) · 1.91 · 1.91 · 3.68, every step at most double.
- 2026-11-02, chords on the Delta tracks. Bart: on Easy "i'm not seeing traditional
  chords, instead i see bass notes"; he wants to practice the chords, two-note on Easy, and
  "playing on the off beats is fine". The chart's weights now put the chick first (after the 1
  and the 3 = 1, after the 2 and the 4 = 2) and the thumb last (3, the record's tier only); the
  record is untouched (velocities and the bass are read from the old weights before the swap,
  the band channels are byte-identical). Easy is the root and the third on the "and" of 1 and 3:
  Dockery 0.76, Friars Point 0.96; Medium the three-note chick (Dockery four a bar, 1.38, over the
  0.9–1.2 band; Friars Point two a bar, 0.96). The stop-time bars and Friars Point's turnaround
  have no chick, so below the record they rest (the thumb alone there is the record's).
- Blue Lantern's Rhodes comps the 1, the "and" of 2 and the 4 (weight 2), with the push on the
  last sixteenth (3): Easy to Hard keep the one rhythm until the record, so the ladder reads
  0.99 four times; Beginner and the second rung are both one chord a bar (0.35). Pearl Street's
  stab-and-chank (the 1, the "a" of 2, the 3) does the same at 0.87. If the comping ladders
  want a rhythm step, the sheet's note above applies to these two as well.
- 2026-12-09, **Roosevelt Road** chords (no column yet): 0.36 · 0.68 · 0.84 · 0.84 · 1.15; Medium is 0.06 under the 0.9 band (Easy+ to Medium is the third note of the chord, the rhythm is the same). The lesson version (`-triads`) is the triad on every beat, 1.48 at Medium on purpose.
- 2026-12-10, **the two records** (no columns; chords only, from `scripts/songs/records.py`). They break
  ground rule 1 the other way round: the speed is the record's, so there is no knob and no Flex,
  and nothing fills what a level leaves out. **Texas Moaner Blues** (78): 0.32 · 0.63 · 0.94 ·
  1.24 · 1.24 for Beginner, Easy (tier 2), Easy+ (3), Medium, Hard: a hit a bar more at every
  rung (the 1; the 1 and the 3; the 1, 2 and 3; all four as triads; all four in four notes, the
  way a 1924 pianist comps a slow blues). **Dipper Mouth Blues** (200): 0.40 · 0.80 · 1.11 · 1.72
  for Beginner, Easy, Medium, Hard: a chord every two bars (the 12-bar's changes fall on exactly
  those bars; 0.40 is the fast-song exception at the top of the band), a chord a bar, the 3 added
  in every other bar, the two-beat in four notes; in the two stop-time choruses Hard plays the
  band's three hits a bar. Where a bar reads differently from chorus to chorus the voicing holds
  only the notes every reading shares (no root), so no level plays a note the record contradicts.
- 2026-12-09, **Lake Street** chords (no column yet): 0.39 · 0.57 · 0.93 · 0.93 · 1.09 for Beginner, Easy (tier 2), Easy+ (3), Medium, Hard. Written for a rhythm at every level: Easy is the 1, and the 3 in the answer bars (0.03 under the 0.6 band); Easy+ and Medium the Charleston in the riff bars (the 1 and the push on the late eighth of 2) and the 1, the 3 and the 4 in the answer bars; Hard the pushes into the next chord. The three lesson versions: `-triads` the triad on every beat (0.40 · 0.79 · 1.58, over the band on purpose, as the other two modules); `-boogie` the root with the fifth, sixth, seventh, sixth (0.40 · 0.79 the 1 and the 3 · 1.58 every beat · 3.15 the lump, each beat doubled on its late eighth); `-comp` the third and the seventh alone in the record's rhythm (0.39 · 0.57 · 0.93 · 1.09).
- 2026-12-10, **the two records' chords** (Bart: "at all levels should be three finger chords. But on beginner just two chords with lots of time to swap, on easy a little less time to swap and three chords"): Texas Moaner 0.16 · 0.27 · 0.55 · 0.91 · 1.19 and Dipper Mouth 0.28 · 0.41 · 0.63 · 1.11 · 1.72 for Beginner, Easy, Easy+, Medium, Hard, every hit three notes. Beginner and Easy sit under the sheet's bands on purpose: his rule for these two is the time to change a whole shape, not the figure. Texas Easy → Easy+ is ×2.1 (the 3 joins every bar), left.
- 2026-12-10, **Tutwiler** chords (no column yet): 0.35 · 0.53 · 0.87 · 0.87 · 1.03 for Beginner, Easy (tier 2), Easy+ (3), Medium, Hard. Easy is 0.07 under its band and Medium 0.03 under: the same writing as Lake Street at 84 instead of 96, and the speed is the song's. Left as they are.
- 2026-11-09, McLemore's stabs are written for a rhythm step (the open item of §6): the 1
  weight 1, the 3 weight 2, the 4 weight 2 in the answer bars only, the pushes (the "and" of 2
  with the riff, the "and" of 4 into the next bar) weight 3. Easy is tier 2 (two notes on the 1
  and the 3, 0.74), Easy+ tier 3 (the same two notes with the 4 of every other bar, 0.91),
  Medium tier 4 (that rhythm as triads), Hard the four-note stabs with the pushes (1.26). To
  hear: whether the step from Easy to Easy+ (a rhythm) and from Easy+ to Medium (a third note)
  is the order a player wants.
- 2026-11-07, Halsted's piano comps four notes on every beat and its shuffle eighth (the 1 at
  weight 1, the other beats 2, the eighths 3): the default Easy (tier 3) was 1.14, so the song
  names tier 2, the root and third on the 1, 0.60; Medium is the triad on every beat (1.14),
  Hard the record (4.35, 17 notes a second: a boogie piano). Every step at most double.

## 4. Writing a new blues track so the levels fall out right

The skill `.claude/skills/takt-blues` (2026-11-08) is the worked form of this section: the
instruments and gains, the closest generator to copy per style, the register-build-measure-
render loop, and Bart's calls to date (`references/feedback.md`). **Every new track goes through
it** (his call, 2026-11-08; the rule is the first section of `CLAUDE.md` here); a level the
weights cannot bring into its band is then `takt-chart`'s.

- Tempo 90 for a slow blues (12/8 feel), 120 for a jump blues; the generator's `Song(...)` tempo
  is the 1x.
- Melody: one weight-1 note a bar as the rule, two at most, on the 1 or the landing of the lick;
  the anchors should cover the tune's keys over a chorus (G, Bb, C, D in G blues). Weight 2 for
  the notes that make the phrase, weight 3 for everything quicker than an eighth and every
  ornament. Check: weight-1 notes alone at 0.35–0.5 a second.
- Chords: weight 1 on the downbeat of every chord change (and bar 1 of each four), weight 2 on
  the comping hits of the groove, weight 3 on the pushes. Voicings carry roles, root first.
- Run `npx tsx scripts/takt/measure.ts apps/takt/Takt/Content/song-<name>.json` before any
  build (the TS port of the charter: the two ladders, the bands above judged, the hand figures;
  2026-11-08), then `-LessonCheck 1` and read the song's two ladder lines against the tables above. A level
  outside its band gets a `songs` patch in `charting.json` (named tier, `phrase`, `gap` /
  `space` by tier), and a line here saying why.
- Render it (`scripts/takt/render-song.sh song-<name> <seconds>`: through the booted simulator,
  an MP3 on the Desktop and ffmpeg's mean and peak; the band tracks sit at about −23 dBFS with
  the peak under −1) and set `levels` and the kit's gains from the numbers.
- Then play it: Beginner should feel like learning where the phrases land, Easy like playing the
  tune's bones with the band, Medium like playing the tune, Hard like the record.

## 5. The four tracks, as a producer hears them

- **Slow Burn**, G, 90, 12/8. The slow one: snare in from bar 1, the sax head with its grace
  notes the second and fourth time, a sax solo on the ride, a stop. The piano comps the 1 and
  the 3 with triplet pushes.
- **Boogie Shoes**, C, 120, shuffle. The jump: walking bass R 3 5 6 / b7 6 5 3, chanks on 2 and
  4, a riff you hum; shout chorus an octave up, a piano solo chorus, fills, a stop.
- **Pearl Street**, E, 112, heavy shuffle. Texas: the boogie bass doubling every beat, kick on 1
  and 3 with the shuffle push, the snare fat; quick four in bar 2; chorus 3 is **stop time** (the
  band hits the 1 and lays out for eight bars while the sax talks, a fill back in), then the sax
  solo on the ride and an out chorus with the bell. Piano: stab the 1, chank the "a" of 2 and
  the 3. Sax line in E minor pentatonic with the blue B♭.
- **Blue Lantern**, D minor, 84, straight eighths. The moody one: a sixteenth hat with an open
  hat into the 1 every other bar, kick on the 1 and the "and" of 3, the bass on the root with the
  seventh and the fifth answering; Dm7 / Gm7 / B♭7 A7; a Rhodes instead of the piano, long sax
  tones (the melody's Hard is only 0.97 a second: it is a slow line, by design). Sax solo on the
  ride, out chorus, the last Dm held.
- **Blue Lantern II** and **Maxwell Street II** (2026-11-04, the map's Level 1 and Level 2
  songs): the same records with the melody on a level's notes only, the white keys and A C D E
  G (`--white`, `--five`; GOALS.md §2). Maxwell Street II has had a line of its own since
  2026-11-08 (LEVELING.md §4: the first one charted the original's answers and was a Level 4–6
  hand, 30 moves in 9 moments): two pentatonic boxes an octave apart, the second chorus and
  the solo up the octave, the turnarounds low; with the blues melody patch 0.26 · 0.49 · 0.64 ·
  0.90 · 0.93 · 1.21 · 1.21 a second (37 · 71 · 92 · 130 · 134 · 174 · 174 notes), Medium 4
  hand moves in 3 moments, 2 positions, 22 semitones; the plan asks for an A on Medium. Blue
  Lantern II has had a line of its own since 0.1 (107), 2026-11-05: one
  riff in one hand, a held note between (Bart found the sax line's Medium, 120 notes, too hard,
  and asked for simpler patterns that repeat more often), and since 0.1 (109), 2026-11-06, a
  rung above it: 0.35 · 0.38 · 0.38 · 0.53 · 0.53 · 0.63 · 0.88 a second (48 · 52 · 52 · 72 ·
  72 · 86 · 120 notes): the anchors, then the riff (Easy+), then the riff with three hand-move
  figures (Medium, tier 6 by the song's own naming), then with its passing note and pickups too.
- **Halsted**, A, 148, Chicago boogie. The loud one with a band: the electric guitar (Emilyguitar
  through the channel amp) alone on the riff for two bars, then the band; the riff doubled a fifth
  up on the record in the heads; a rolling boogie piano with a triplet solo chorus; a verse of
  held notes and answers; stop time with blues-scale runs; a guitar solo of rakes and hammered
  figures on the ride; one big stop. Your keys play the piano on both parts.

- **Roosevelt Road**, A minor, 90, West Side Chicago minor blues, straight eighths (2026-12-09). Am Dm Em, the plain minor twelve bars. One riff with a push on the "and" of 2, the guitar and the bass in unison and the kick with them, the piano on the 1 and in the hole on the 3; a verse the guitar sings falling from the G with the piano answering; four bars of breaks, a solo on the ride; out on the riff. `--triads` is the chord lesson's song.
- **Lake Street**, E, 96, Chicago shuffle (2026-12-09). The plain twelve bars in sevenths. One riff in E minor pentatonic under one hand: E on the 1, a D, the B pushed on the late half of 2 and held across the 3, A, and a G falling into the next bar; the band stabs the 1 and the push with it, so the piano's two hits in a riff bar are the Charleston, and in the answer bars it takes the 3 and the 4. The guitar alone for two bars, then the band with the snare from the start; a verse down on the cross-stick and a two-beat bass where the guitar sings one line twice, over the I and then the IV, and the piano's right hand answers with crushed thirds; four bars of stop time; a solo on the ride over the piano's left-hand lump; out on the riff with the bell, a stop, the chord a half step above, and home. Emilyguitar through the amp between McLemore's and Halsted's (drive 20). `--triads`, `--boogie` and `--comp` are the E module's three chord songs.
- **Tutwiler**, C, 84, a lazy shuffle (2026-12-10), the first song a beginner meets. The plain twelve bars in sevenths, the boogie bass walking C E G A B♭. The guitar's riff is C minor pentatonic under one hand from middle C, and it is written to show the thing the module teaches: major chords under a minor tune. The head's E♭ lands on the 3 of bar 2 on top of the piano's E, the verse opens on it, and the piano's answers crush E♭ into E. Head, verse, a guitar chorus that climbs to the C above and brings in the G♭, and out. −23.9 dBFS mean, peak −1.4.
- **McLemore**, F, 96, Memphis soul blues, straight eighths. The guitar and the piano trading:
  one riff in an arch (F, then A♭ B♭ C B♭ A♭ from the "and" of 2) played in unison by the bass
  and the guitar an octave apart, the piano stabbing its accents, the kick with it and the snare
  fat on 2 and 4. The guitar and the piano alone on the riff for two bars, then the band; a verse
  where the piano's left hand takes the riff, the guitar sings and the piano's right hand answers
  in the gaps; a piano chorus on the ride with the guitar sitting back; a guitar chorus that
  opens on four bars of breaks; everybody on the riff, the bell, one stop. The guitar is
  Emilyguitar through a cleaner amp than Halsted's (drive 16, presence 6), with a fourth under
  the held stings and a slide from the fret below into them. Your keys play the piano on both
  parts.
- **Texas Moaner Blues** and **Dipper Mouth Blues** (2026-12-10): not ours, and not produced:
  the records themselves (Clarence Williams' Blue Five with Armstrong and Bechet, OKeh 1924;
  King Oliver's Jazz Band with Armstrong on second cornet, Gennett 1923), played untouched.
  What we made is the map (`scripts/records/map.py`: every beat tracked, the bar lines placed
  where the chords change, the key and the tuning, the chord of each bar with its score) and
  the pianist's chart on it. The player's keys are tuned to the record (E flat 5 cents sharp;
  Dipper Mouth's transfer runs slow, so its C chart sounds 79 cents low). Read by measurement
  only: the doubtful bars are named in the generator's docstring. Texas Moaner is a beat short
  in chorus 3 (about 1:32; found because choruses 3 to 5 fitted the chart a beat early), so one
  bar there is three beats long, and its last chord is out of tempo and timed by itself.
  `scripts/records/fit.py` scores a chart against its record (the chord's notes against the
  record's chroma, as written, transposed, and chorus by chorus a beat either way): run it
  before believing a map; it found the short bar. To add another record:
  `FREE-BLUES.md` for what is free, `map.py` for the map, `records.py` for the chart.

## 6. Open

- The two records (2026-12-10) were charted without anyone hearing them against the chart: the
  bar lines, the keys, bar 10 of Texas Moaner and bars 2, 6 and 8 of Dipper Mouth are for Bart's
  ear. A melody part for either wants someone to take the horn lines down by ear.

- **Boogie Shoes melody Easy** is inside its band since 2026-11-08 (0.52: the anchors, and the riff's landing F in the form's first bar so Beginner has a second key there; §2
  notes), with Easy+ at 0.83 between it and Medium. Open on the other axis: that Easy moves the
  hand 23 times in 12 moments over 3 positions and 19 semitones (C4 under the thumb, then the C5
  on the IV, the D5 on the V, the shout chorus an octave up), a Level 4–6 hand (LEVELING.md §2)
  on a song that is no level's goal. If Bart wants a Level 1–2 Boogie Shoes, it is a line (a
  Boogie Shoes II with the riff kept in one octave, as Blue Lantern II's was), not a patch.
- The chords' Easy → Medium step is voicing only on all four tracks; whether a blues wants a
  rhythm step between them is Bart's call after playing a chords part on both.
