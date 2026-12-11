# Charting: how a Stage part becomes a level

One file decides every level of every song: `Takt/Content/charting.json`. What the levels
must come out as for a blues track, part by part, is `BLUES.md` (the reference sheet, with the
measured figures of every blues song); this file is the mechanism. How hard a level may be for
a player at a given map level, on both axes (notes a second and hand moves), is `LEVELING.md`. The songs carry
their parts whole, as the record plays them, and the app cuts each level from them at load
time by these rules. To change how a level feels, change a number there (or tell Claude what
felt wrong: "Warm Nine chords on Medium is too busy", "Easy is boring at 90 bpm") and rebuild.
No song needs regenerating. Since 2026-11-08 every such change is made through the
`takt-chart` skill (`.claude/skills/takt-chart`, Bart's call: always; the rule is the first
section of `CLAUDE.md` here), which reads this file, measures first and writes his call into
its `references/feedback.md`.

## What a song gives the charter

Every note of a part (`scripts/songs/*.py`, `pnote` / `pchord` in `common.py`) carries:

- **a weight, `lv`**: 1 for the hits the part stands on (the 1 of the bar, the long notes of
  the tune), 2 for the ones that make it groove (the 3, the answers), 3 for pushes, pickups
  and ornaments;
- **a role, `r`** (chord notes only): `root`, `third`, `fifth`, `sixth`, `seventh`, `ninth`;
- **a floor, `from`** (optional, 0.1 (109)): the lowest tier the note is on at all, in every
  pass, the phrase cover included. A weight says how a note ranks among the notes a tier
  plays; `from` keeps it off the lower tiers altogether, for a figure whose new keys would
  otherwise land one onset each on every level below (the phrase pass covers every key a
  phrase has). Blue Lantern II's hand-move figures are `from` 6 (Medium) and its Hard-only
  extras `from` 7; the rest of the part has none.

## The ladder

Each part, chords and melody, has a ladder of **tiers**, easiest first. A tier has five knobs
(and may name a `phrase` of its own, below):

| knob | what it does |
|---|---|
| `notes` | chord notes kept, in the ladder's `keep` order (`root, third, fifth, seventh, sixth, ninth`: two notes are root and third, three a triad). `null` keeps them all |
| `hits` | the heaviest weight played as written: 1 only the main hits, 3 all of them |
| `gap` | seconds at least between two onsets. Seconds, not beats: it reads the same at 90 bpm and at 127 |
| `space` | seconds at most without an onset where the part is playing. A longer silence borrows a lighter hit inside it (the heaviest that fits the gap, nearest the middle), so a sparse section or a slow song isn't boring. `null` never borrows (it can only borrow what the part has: where the part itself rests, rule 24 asks for notes of the part's own) |
| `bonus` | points per hit times this |

**Every tier is the one below plus more** (since 0.1 (50)): the charter seeds each tier with
the tier below and adds, Rock Band's rule that everything on a lower difficulty is on the
higher one, so climbing a level never takes a note away and what the player learned stays.
A tier may therefore only loosen a rule going up: a smaller `gap`, heavier `hits`, more
`notes` (the loader traps otherwise). The chords ladder goes **two-note chords spread out →
two-note chords on the groove → three-note chords on the groove → plus the pushes → four
notes → the record**: every step changes one thing (the rhythm, then the chord size, then the
rhythm again). The old third tier, three-note chords spread out again, was sparser than the
tier under it and is gone. The melody ladder goes anchors → long notes only → main notes → most
of the tune → with pickups → nearly every note → the record.

**Beginner** (0.1 (52), the bottom tier of each ladder) is half of Easy: Bart found Slow Burn's
melody on Easy "charted like a Medium" (the line itself is under a note a second, so Easy sat
close to the top). Beginner takes one onset every 2.4 s at most, a note at least every 5 s
(chords: one note a chord, 2.4 / 4 s), and keeps every key of each *four* bars (a tier's own
`phrase`, see below) instead of two. Slow Burn melody: 0.25 onsets a second against Easy's
0.67; every song's Beginner is 0.2–0.35 a second, Easy 0.5–1.1.

**`fromAbove`** (the bottom tier only; Beginner has it): the tier is **cut from the chart the
tier above makes with nothing under it**. The charter first charts the tier above from scratch
(then undoes it), and the bottom tier may take only the onsets that chart takes *by rule* (its
phrase picks, or its hits where the ladder has no phrase; not what it borrowed for a silence);
the tier above then takes those same picks first. The point: every tier is seeded with the one
below, so a free bottom tier would move the whole ladder. An anchor a tick or two from the only
D of a phrase blocks that D at the tier above, and the hits grid shifts around every anchor.
With `fromAbove`, Easy and everything over it chart exactly as they did before Beginner
existed. The check: the same charting with the `fromAbove` tier cut away charts levels 2–7
identically, every song and part.

**`minBeats`** (beats, a tier knob; melody Beginner 1, since 0.1 (53)): the tier may take only
an onset with a note at least this long, capped at the part's usual weight-1 length (the median)
so a line of short stabs (Hypnotist, every note 4 ticks) keeps them all. Bart on Slow Burn
melody Beginner: some notes "instead of coming down like a full bar, one beat at a time, are
half length and don't attach correctly": the phrase cover had taken a 4- or 8-tick ornament
off the beat as the only F or Bb of its four bars, a stub among the anchors. With the cap the
cover takes a longer onset of the key, or skips the key in that phrase. The check: no Beginner
note shorter than a beat (or the usual length) in any song or part.

**`phrase`** (bars, a ladder knob; melody 2; a tier may name a longer one, Beginner 4): before
the weights, every tier takes every key the line plays in each phrase (a depth-first search over
the keys for the widest cover a phrase can have, since 0.1 (52) one that may also skip a key and
never calls a partial cover complete; a tier with a longer phrase spreads its keys over the
ladder's phrases inside it, one a slot where it can), at its heaviest, earliest onset that fits the gap. Without it a
line whose strong beats are all one note (Hypnotist: every weight-1 note is the low A) cut to
one key for its first three levels, a rhythm game on one key that teaches nothing about the
line. The check: in every phrase where the line plays more than one key, a level that plays
two notes or more plays two keys or more (the gap can leave room for no more).

The weights do the rest, so a line written to be learned puts its keys on the strong beats
itself: **Hypnotist II** (`hypnotist.py --ii`) is three keys, A C D, turning in dotted
eighths, and every level is a rhythm of all three (the keys one at a time; the half-time
turn; with two pickups; the phase whole; with its 16th repeats). Its check: seven levels, each
the one below plus more, A C D in every phrase of every one over Beginner (which keeps two of
them in every four bars).

`beginner`, `easy`, `easy+`, `medium`, `hard` name a tier of each ladder (chords 1 / 3 / 4 / 4 / 7,
melody 1 / 3 / 4 / 5 / 7; Easy+ since 0.1 (109), the chords ladder has no rung of its own for
it yet). Easy, Medium and Hard are the same charts they were before Beginner came.
`songs` overrides a part's ladder per song (since 0.1 (59) more than the tier a difficulty
names): `"easy": 2` names a tier, `"phrase": 12` replaces the ladder's phrase (bars), and
`"tiers": {"2": {"space": 0}}` patches one tier's `gap` or `space` (0 = never borrows). The
patched ladder must still loosen going up; the loader traps otherwise.

**Slow Burn melody** (both songs, 0.1 (59)): `{"easy": 2, "phrase": 12, "tiers": {"2":
{"space": 0}}}`. Bart: "melody / easy on Slow Burn is 2x too hard". The sax line marks one
anchor a bar (0.41 onsets a second at 90), but the ladder's two-bar cover (the head uses five
or six keys in every two bars) and Easy's 1.8 s borrowing filled it to 0.88, near the top of
its own ladder (1.23). With a chorus-long phrase and no borrowing, tier 2 is the anchors plus
the few keys they miss: Easy 0.43 a second, half of what it was; Beginner 0.29 (its own
four-bar phrase, unchanged), Medium 1.09 and Hard 1.23 as before. Adaptive climbs 0.29 → 0.43
→ 0.84 → 0.87 → 1.09 → 1.11 → 1.23 instead of jumping from 0.30 to 0.66. No other song's ladder
changed (every onsets-a-second figure of every other song and part is the same as in 0.1 (58)).

A detail that made this possible: Beginner (`fromAbove`) chooses among what the tier above
takes *by rule*. Until 0.1 (59) that was the phrase picks alone on a ladder with a phrase; with
a chorus-long phrase those are eight or nine onsets a chorus, and Beginner left four bars
empty. Beginner's pool is the tier above's phrase picks and its hits now. Since 0.1 (60) the
tier above is **seeded with that whole by-rule set** (`aboveRule`) before its own passes, so
whatever Beginner chose among it, the tier's taken set is the one it reaches on its own and its
borrows follow from it: Easy and above chart exactly as without Beginner (the check), and every
other song's Beginner is unchanged. (Preferring the phrase picks alone was not enough once
Beginner could take a hit: a hit taken first counted its key as covered and the cover dropped
its own pick for that key; Boogie Shoes showed it at bar 64.)

**Slow Burn chords** (both songs, 0.1 (63)): `"chords": {"easy": 2}`. Bart: "remove (almost)
half of the chords to make it feel almost half as hard". Easy named tier 3, the two-note shell
on the 1, the 3 and the 4 (1.11 onsets a second); tier 2 is the shell on the 1 and the 3 (0.74),
a third fewer, not half. The ladder has no rung in between: the one under tier 2 is the root
alone on the 1 (0.38, Beginner's rhythm with two notes), so a true half would be that. Nothing
else moved (Medium stays tier 4, Adaptive's rungs are the same charts). See "What makes a good
chart" below for the rule this taught.

## Adaptive

**Since 0.1 (151), 2026-12-10, nothing in the app starts an Adaptive run.** Bart: "our adaptive
feature should just be the flex mode throughout the app, at medium difficulty". The last level chip
reads **Flex**: the Medium chart with the Flex switch on (`FlexTempo`: the band slows when notes
are missed and comes back; a run it slowed is practice). The two 1920s records have no Flex. What
follows describes the level-walking code, which is still in the charter and its checks, unused.

**The song's speed never changes by itself.** Each song's `tempo` is its 1x speed, set by the
generator, and the Stage plays it at exactly that at every level and in Adaptive: `startGame`
stops the band, sends the song's tempo, counts in, plays, and nothing in the app touches the
tempo after. Only the player does, with the knob (0.1 (103)): half speed to full, and a run
under full speed is practice (its result shows, but it goes on no board and clears no goal). Since
0.1 (57) a stop also clears a tempo change left waiting for a downbeat (a lesson's ramp or the
knob), which used to land on bar 1 of the song and play it at the lesson's tempo (Slow Burn at
90 instead of 68 in one run, 68 in the next). Measured 2026-10-31 on this Mac, Slow Burn melody at
Beginner and at Adaptive: every kick on the 90 bpm grid from the first bar. A low level sounds
slow because it asks for few notes, not because the band is slower. Slow Burn and Slow Burn
Short are 90 since 0.1 (57) (68 before; Bart found 68 too slow for the blues).

`adaptive` walks the ladder one tier at a time. The song is cut in blocks of `window` bars
(4); `ahead` bars (2) before a block starts, its tier is decided. Two windows are read
(0.1 (50)): **a drop** reads the last `window` bars, reaching back up to twice that until
`judged` notes (8) have been judged, so a sparse level at a slow tempo is judged on enough
notes to mean something; **a climb** reads the bars played at the current tier, a whole
window of them at least and up to two (a window that is mostly the easier tier before a
climb says nothing about the new one). Falling apart shows in one phrase; being ready for
more takes a phrase at the tier (Rocksmith's documented complaint was levelling up before
the player was ready). **The record fills what the level leaves out** (0.1 (51)): the part's
notes a tier doesn't ask for are scheduled on the part's instrument at the band's own
velocity, a bar ahead, so a low level still sounds like the song and the player plays a part
of it, the way a Guitar Hero track keeps playing. A first run starts on `start` (4: most of
the tune, three-note chords on the groove; the same chart it was before Beginner), because drops are fast and climbs slow: a
beginner is down a level within a phrase, and a player who can play isn't sat on one note a
bar for a minute. The rules:

- under `ease` (60%) hit rate, or after `missRun` (3) misses in a row anywhere in the window,
  it drops a tier, then holds climbs for `afterDrop` (2) blocks: long enough to recover, and
  what stops ping-pong;
- at or over `climb` (85%) with the hits' median offset inside `spreadMaxMs` (60: lucky isn't
  solid) it climbs a tier, then holds climbs for `afterClimb` (1) block, so the player meets
  the new tier for a whole phrase. A hold never stops a drop;
- a climb or a drop lands on the next tier whose chart actually differs: a thin part (Abyss's
  long tones) cuts the same notes on its top three tiers, and a climb that changes nothing
  teaches nothing;
- it never sinks under `floorBelowStart` (1) tiers below where the run began, and never under 1.

**Adaptive's own rungs between two tiers** (0.1 (134), rule 25). Adaptive walks a longer ladder
than the chips show: every tier, and between two neighbours whose step is big, one or two rungs
of its own (`Charting.rungs`, `rungs` in charting.ts; `adaptive.ghosts` in charting.json). A
rung is the lower tier plus part of what the upper one adds, in this order: the notes it adds
on the lower tier's own onsets (a chord's next note); on a melody each new key with every note
of it, nearest the lower tier's keys first, then the new onsets on the keys the hand already
has; on a chords part the new onsets by weight, the heaviest first; each group's notes on a beat
before those between. A step gets a rung when it adds `share` (25%) of the lower tier's notes
or `keys` (2) new keys, two when it adds `twoShare` (40%) or `twoKeys` (3); a rung is cut where
the notes added come nearest an even share, at a group's edge (a key never arrives half), and
only where every rung adds 15% of the step. Each rung holds the one below and sits inside the
one above, so the gap, the silence rule and "a climb never takes a note away" hold on every
rung. The HUD names a rung by its share of the way up ("Level 4.5", "6.3"); the result, the
board and `resume` count the tier under it; the floor is in tiers; a rung's points are its
share of the way between the two tiers' bonuses. Fixed difficulties never see a rung.
`measure.ts` prints them ("L4.5 (Adaptive only)"), `charting-check.ts` compares the Swift and the
TS rung by rung (108/108 with the tiers), and 91 rungs sit between the tiers of the 23 songs.

A wrong key (one the record doesn't play there at any tier) counts as a miss; playing more of
the record than the level asks doesn't. In a chord, a dropped finger is a miss for that note but
breaks the combo only when the whole chord went by unplayed. The first run starts at `start`;
later ones `resume` tiers (1) under the top of your last adaptive run of that song and part
(`GameEngine.adaptiveStart`, from the board's records), so a player who reached level 5
doesn't sit through the start again. The result records the highest tier reached;
`GameEngine.changes` keeps every change with the window's rate and spread.

Open (from `misc/game-level-design.txt`, for Bart): memory per section instead of per song;
Swap / Both hands / call-and-response modes; boards per input class; stars; a `span` knob
(Pro Keys' 7 / 9 / 11-semitone stretch limits) and position shifts for wide melodies.

## What makes a good chart: the rules so far

The knowledge base. Every rule here came from Bart playing a chart and saying what was wrong;
the date and the build say where. `BLUES.md` holds the blues-specific targets; these hold for
every song and part.

1. **Difficulty is onsets a second, and "half as hard" means half that figure.** Notes a bar
   lies (a 90 and a 120 bpm chart read differently); the `-LessonCheck` ladder line is the
   measure. When Bart says a level is "2x too hard" or wants it "half as hard", read the
   level's figure, find the rung nearest half, and say which rung that is and what it plays
   (Slow Burn melody Easy 0.88 → 0.43, 0.1 (59); chords Easy 1.11 → 0.74, 0.1 (63)).

2. **Easy ≈ the weight-1 notes alone.** On a melody, Easy is the anchors (about one a bar) and
   the few keys they miss over a chorus; on a comping part, two hits a bar (the 1 and the 3 on
   a slow blues). If the phrase cover or the silence-borrowing push Easy over its band, give the
   song a chorus-long `phrase` and `space: 0` on that tier before touching the weights.

3. **A ladder needs a rung near every target, or it has nothing to offer.** Slow Burn's chords
   ladder read 0.38 · 0.74 · 1.11 · 1.11 · 1.11 · 1.11 · 1.84: four rungs with one rhythm (the
   steps there are chord size), none between two hits a bar and one. When Bart asks for a level
   the ladder has no rung for, say so plainly and name the nearest rungs on both sides; don't
   invent a knob. If a part keeps asking for a missing rung, write the part with weights that
   make it (weight 2 on the groove hits, weight 3 on the pushes and fills), so the ladder's
   rhythm steps exist.

4. **Patch the song, never the ladder.** A global knob change moves every song at once (a tier-2
   change for Slow Burn broke Hypnotist II's checks and shifted the others, 0.1 (59)); a `songs`
   patch in `charting.json` moves one. The check that every other song's figures are unchanged
   is part of every charting change.

5. **No rung more than twice the one below.** Adaptive walks the rungs; a doubling is a wall.
   Slow Burn melody once jumped 0.30 → 0.66; after the patch 0.29 → 0.43 → 0.84 → 0.87 → 1.09.

6. **Beginner never moves the levels above it** (`fromAbove`, `aboveRule`): a bottom tier that
   chose freely would seed every tier over it. Easy, Medium and Hard are the same charts with or
   without Beginner, and the check proves it for every song and part.

7. **A level is still the line, and its notes are whole.** Every key of the phrase at every
   level (the cover), never one key with a rhythm (Hypnotist, 0.1 (48)); no stub shorter than a
   beat on Beginner (`minBeats`, 0.1 (53)).

8. **The band plays what the level leaves out** (0.1 (51)), so a sparse level still sounds like
   the record and a chart can be as thin as the player needs.

9. **The speed never changes by itself** (0.1 (57)). A level is easier because it asks for fewer
   notes, never because the band slows down; a slow blues at 90 is not made easier at 68, it is
   made boring. The player may turn the knob down to learn a part (0.1 (103)), and that run is
   practice: the chart is still written for 1x.

10. **Write the weights for the ladder, then measure.** One anchor a bar as the rule for a
    melody (Boogie Shoes had two and Easy was the whole riff, 0.1 (60)); downbeats weight 1,
    groove hits 2, pushes 3 for a comping part. Then run the ladder line and read the figures
    against the sheet's bands before anyone plays it; a new song written this way landed inside
    the bands at first charting (Pearl Street, Blue Lantern).

11. **Write down the next step when a request can't be met exactly.** "A third fewer, the rung
    under it is the 1 alone" belongs in the sheet with the date, so the next play-through can
    decide instead of re-deriving.

12. **Fingers follow the hand, not the pitch** (0.1 (104)). A melody's `f` in the song file is
    the generator's per-pitch rule (the thumb on the chart's lowest note and again every
    octave), and it had Blue Lantern II jumping an octave onto 1 and 2 with 3–5 idle. The Stage
    ignores it and fingers each tier's own line by hand position (`Game/Fingering.swift`: a
    dynamic program with a pianist's costs), since the line at Medium is not the line at Hard.
    Chord voicings keep the fingers written for them. Since 0.1 (107) a finger may reach the
    next key over after a beat and a half (the thumb on F taking an E after a held note, the
    hand staying put); inside a beat it never slides, the thumb tucks.

13. **A first song is one riff** (0.1 (107)). Blue Lantern II at Medium was the sax line's 120
    notes in 24 different bars, and Bart found it too hard: "make it at least 1/3 easier … by
    having simpler patterns that repeat more often". The cure was the line, not the ladder: one
    riff bar (D5 held, F4 on the "and" of 3) and a held note that follows the chord, four bars
    to learn, one hand position, 72 notes at Medium. The ladder then needs the song's `space: 0`
    on tiers 2–5, because the held notes are long silences and every tier would borrow the Hard
    passing note back into them.

14. **The next rung up is the same line with a few moves** (0.1 (109)). A day later Bart asked
    for that chart to keep its name's place as "EZ-2" and for a Medium "a little harder: 2 or 3
    moments in the song where it requires a hand repositioning". So a level between Easy and
    Medium, **Easy+** (`"easy+"` in the ladders, tier 4 of both; Blue Lantern II's riff lands
    there by the ladder's default), and Medium named tier 6 for the song (`"medium": 6`), where
    three figures sit: the climb C5 D5 E5 F5 off the B4 of bars 12 and 24, the run F4 to D5 off
    the E4 of bar 34, eighths with a thumb under in each and the hand back on the riff's F
    after. The figures bring two keys the line never had (E5, F5), and the phrase cover would
    have put one of each on every level down to Beginner, so they carry `from: 6` (and the
    Hard-only passing C and pickups `from: 7`, since tier 6 plays weight 3): the lower charts
    don't change by a note. Easy+ 72, Medium 86, Hard 120.

15. **A fast song takes fewer anchors, and its levels must stay fingerable** (Halsted, 148, 0.1
    (115), 2026-11-07). One anchor a bar is a rate, not a rule: at 148 it is 0.62 a second, so
    Halsted has one every two bars. A level is a line the hand can play: when a reduction leaves
    keys a beat apart that need the whole hand to jump inside a fifth (A4 G4 C4 A3 then E4), fix
    the weights (the riff's C♯ became the main note and the low A its ornament), never only the
    fingers. `Fingering` now prices what the hand check forbids inside a beat (a slide, a
    crossing other than the thumb's, a stretch past the pair's reach) as impossible, where
    before a jump after exactly one beat cost 2.5 and a 148 riff took it; Maxwell Street and
    Blue Lantern moved 14 and 6 fingers and joined the check. The phrase cover's search has a
    budget (200,000 steps a phrase, the TS charter the same): a chorus-long phrase over a run
    whose keys can't all fit tried every subset for over ten minutes; every earlier song finishes
    under it, and its charts are byte for byte what they were.

16. **The hand is the other axis** (2026-11-08, `LEVELING.md`). Bart on the first Solo track:
    "not per se the difficulty of hitting those notes, but the FINGER MOVEMENTS required. it's
    CONSTANTLY telling me to move my hands around… at level 1, maybe I have to move my hand 4
    times in the course of playing the full song, NOT 20+". Every melody tier's line is
    fingered as the Stage fingers it (`Fingering`) and read as hand moves over the song, the
    moments they group into, the positions the hand sits in and the span; `-LessonCheck`
    prints them beside the onsets a second (`hand (moves/moments · positions · span) by level`)
    and asserts the plan's Level 1 goal song against the Level 1 budget (6 moves in 3 moments,
    inside an octave and a step; Blue Lantern II's Medium is exactly 6/3). The budgets per
    level, and the figures of every song, are in `LEVELING.md`; a chart over its level's budget
    is cured in the line (rules 13 and 14), never by thinning or slowing it.

17. **When the cover alone keeps Easy over its band, the passing notes go on `from: 3`**
    (Boogie Shoes, 2026-11-08). Rule 2's patch (a chorus-long phrase, no borrowing) assumes the
    anchors miss a *few* keys; a riff with eleven keys a chorus and four anchor keys hands the
    cover seven picks a chorus, and Easy read 0.64 against 0.4–0.55 while the anchors alone were
    0.50. A longer phrase is not the cure: 24 bars measured 0.56, the whole song 0.53, both
    uneven (the picks pile into the first chorus) and still over twice Beginner. The cover can't
    be told to skip a key by weight (it picks before the weights), only by `from`: every
    non-anchor note on `from: 3` makes Easy the anchors (0.52 with one landing F a chorus left off the floor, so Beginner's four-bar phrases keep two keys: rule 7), tier 3 the first chart
    with the whole line, and the song names tier 3 Easy+ (`"easy+": 3`) so the named ladder
    climbs 0.25 → 0.52 → 0.83 → 1.58 → 2.17 with no step over twice. The tiers above re-pick a
    few notes (each is seeded by the one under it: 114 → 119, 226 → 228); the band channels
    never move, and `measure.ts --compare` proves the other songs don't either.

18. **At 96 the ladder's seconds sit right on the bar's beats: read the two edges** (McLemore,
    2026-11-09). A bar is 2.5 s, so Beginner's 2.4 s gap keeps every downbeat anchor and Beginner
    is Easy (0.40 against 0.45); a `gap` of 2.6 makes it every other bar (0.19, 5 s of nothing),
    and nothing lies between. The rung is made in the line: a second anchor on the 3 of a few
    answer bars (a beat and a half from both downbeats; the 4 is 0.63 s from the next one, under
    Easy's gap) lifts Easy to 0.49 and leaves Beginner at one note a bar. The other edge: the 3
    is 1.25 s from the next downbeat, over tier 5's `space` of 1.2, so Medium borrows a weight-3
    ornament into every riff bar (1.31 for 1.11); the song's patch sets `space` 1.3 on tier 5
    (still between tier 4's 1.5 and tier 6's 1.0). Any song from about 92 to 100 has both edges.

19. **A motor line is charted by its place in the bar, with `from` as the rungs, and the 1 of
    every bar has to move** (Gezeiten, 2026-11-10). A line that plays the same four steps every
    bar (0, 3, 8, 11) has only three weights for five rungs, and the phrase cover would hand
    every level the keys of the off-beat notes. So each place in the bar gets a weight and a
    floor: the 1 weight 1 (every level), the 3 weight 2 with `from` 3 in even bars and 4 in odd
    ones, the "a" of 1 weight 3 `from` 6, the "a" of 3 weight 3 `from` 7. The ladder reads 0.23
    · 0.47 · 0.69 · 0.91 · 0.91 · 1.31 · 1.67: every other 1, every 1, a 3 every other bar, every
    3, then the syncopation, then all of it, with no rung over twice the one below. And since
    Easy is then the 1s alone, **the notes on the 1s must be a tune** (rule 7): the crest's
    first draft opened two bars running on G5 and `-LessonCheck` failed it ("every level plays
    the line's keys, not one": one key in three two-bar phrases at tier 2). The cure was the
    line: the second bar opens on E5. Write a motor's downbeats as a melody of their own before
    filling in the steps between.

20. **Beginner's `minBeats` reads the anchors' median length, so anchors of two lengths can lose
    a key** (Gegenlicht, 2026-11-10). An acid line's notes are all shorter than a beat, so
    `minBeats` falls back to the usual length of the weight-1 notes, the upper median. With an
    A2 of 1.5 steps and an E3 of 2.5 steps as the anchors, half and half, the median was the
    longer one and Beginner kept only the E3: one key with a rhythm (rule 7; measure.ts printed
    span 0). The cure was a third anchor of the short length (the A2 or D3 on step 12), which
    moves the median to it; then the ladder's own Beginner `gap` (2.4 s, over a 1.9 s bar at
    128) left it at 0.22 against the next rung's 0.58, and the song's patch sets tier 1's `gap`
    to 0.9 (0.44 · 0.72). Read span and keys on Beginner, not only the onsets.

21. **A bass riff is charted by its place in the riff, and a voicing's wide note is the record's**
    (Restlicht, 2026-11-10). A two-bar riff that never transposes has its rungs in its steps: the
    accent on the 1 and the note on the kick's "and" of 2 in the second bar (two keys, a bar
    apart) are the anchors, the second bar's 1 comes in on Easy, the first bar's F on Easy+, the
    climb on Medium, and the record's sixteenths and its tied note on Hard. The anchors' two
    keys decide Beginner (rule 7). On the chords side, a pad whose top note moves from a ninth to
    an eleventh over the pinky (D3 A3 G4) gets that note on the top rung only (`from` 7), so every
    level below is a hand that stays. And a song whose part starts after the record does (the
    riff at bar 8, the kick at 4) takes the riff's first note on the 1 of the bars between, so
    the hand is on the key the riff opens on: notes to play, not a tune written on top.

22. **A sixteenth row drifting against the bar is charted by its stage, and its density by
    `from`, not by gaps** (Streulicht, 2026-11-10). The line is an eight-stage row played one
    stage a sixteenth, its length changed to seven or six by section so it walks against the
    bar; a place in the bar means nothing there, a stage does. And at 122 a sixteenth is 0.123 s,
    which broke the ladder's arithmetic: a tier starts from the whole tier below, so with every
    candidate note two sixteenths from the next, a rung either takes the note between each pair
    the tier below left (×2) or nothing. Gaps and spaces did not move the figure (swept: tier 5
    held at 1.64, 1.77 or 3.55 a second whatever its `gap` and `space`). What moved it was which
    stages a tier may take at all: anchors on stages 1 and 3 (E3 and G3), the groove the B3 on
    stage 7, every other stage `from` 6 or 7, so tier 5 can take three stages in eight and lands
    at 2.60 between 1.51 and 5.12. Then the song's patch spaces tiers 2–6 at about four, three,
    two and one sixteenth (`gap` 0.9, 0.6, 0.36, 0.24, 0.12). Read the ladder before touching a
    gap: if a rung is stuck, the candidates are the limit, not the rule.

23. **A bass whose octave is the record's own is charted around one end of the octave** (Irrlicht,
    2026-11-10). LEVELING.md counts an octave as a hand move (the pinky on B2 puts the thumb three
    white keys from B1), so a line that leaps B1 to B2 and back over and over is a move on every
    leap: the first draft's Beginner moved the hand 28 times. The levels to Medium sit on the
    lower end, B1 under the thumb to F#2 under the pinky, with the accented notes as the anchors
    (the record's own reduction: the note the ear follows); the B2 comes in with the sixteenths.
    Two exceptions, both by rule 7: in bars 8–15 the record plays only B1 and B2, so the B2 stays
    at every level there (one moment of 16 moves, the only one to Medium); and where the accents
    all land on B1 (the cycle of five), a phrase was one key at Easy to Medium, until the D2 on
    the "and" of 2 lost its floor so the key cover could take it. `-LessonCheck` caught that;
    `measure.ts` does not run that check, so build and run it before believing a ladder.

24. **Never more than 15 seconds with nothing to play, and only once a song** (2026-11-12, 0.1
    (133)). Bart, on Halbschatten's melody at Easy: "2 sections where there's nothing to play for
    +30 seconds… 15 seconds or so should be the longest break ever, and not more than once a
    game, at any level of difficulty". At every tier of every part: no silence over 15 s, and at
    most one of 10 s or more. A silence is measured from the start to the first onset, onset to
    onset, and from the last note's end to where the game ends (half a bar into the tail). The
    scan found 60 charts in 11 songs over it, and they were of two kinds:
    - **The part itself rests.** Halbschatten's lead plays bars 48–71 and 80–87 and nothing
      after (a 71 s end at every level), Irrlicht's pad starts at bar 24 (46 s), Hypnotist's
      stab at bar 16 (31 s), and Warm Nine, Abyss and Hypnotist open on 8 empty bars (15–17 s).
      No ladder knob can fix this: a tier only chooses among the part's notes. The fix is
      **notes of the part's own**, chart-only (not mirrored into the band's channel, so the
      record is unchanged). They are in the hand the line already sits in, weight-1 anchors a
      bar or two apart, and they grow from or answer the record's line. Examples:
      - Halbschatten's intro line, carried through bars 72–79 and walked back down to the end;
      - Restlicht's D2 on the 1 of bars 116–119;
      - the pad's first chord every other bar in Irrlicht's bars 4–23;
      - the line's anchors in bars 4–7 of Warm Nine, Abyss and Hypnotist;
      - a quiet closing chord after the record's last stab (Halbschatten, Gezeiten).
    - **A low tier skips what the part has.** These are mostly Beginner's last hit, lost to the
      2.4 s gap's every-other-bar rhythm, plus Halsted's Beginner, whose solo has few notes a
      beat long, so `minBeats` 1 left it three silences of 10–14 s. The levers: make the
      record's last chord an anchor (Streulicht, Irrlicht: `lv` 1 on the last bar), or a song's
      tier patch `minBeats` (new: Halsted tier 1, 0.5).

    `scripts/takt/gaps.ts` lists every silence of every chart. `measure.ts` prints each tier's
    longest and FAILs the rule; Agent mode's ladder line carries the same figure, and its prompt
    the rule. `-LessonCheck` asserts it for every song, part and level (315 checks). **A new
    track's parts are written so the rule holds before any ladder is cut:** where the record's
    voice rests for more than about 8 bars, the part gets its own notes there.

25. **When two levels are too far apart, Adaptive makes the level between** (2026-11-13, 0.1
    (134)). Bart, on Restlicht's melody: "Easy is too easy (just two notes); Medium a little
    challenging (5 notes / fingers, quite spread out). In adaptive mode, it toggles correctly
    between those two modes. HOWEVER, what would be better is if there was either (a) a little
    algorithm that can make up a difficulty in between easy/medium or any other two levels OR
    (b) 'ghost difficulties' not shown in the ui that are used for adaptive mode". Both, as one
    thing: the charter makes the in-between rungs (the Adaptive section) from the two tiers
    around them, and only Adaptive walks them. Restlicht's melody: Easy+ is D and F at 0.90 a
    second, Medium D F A C at 1.33; the rung between them, 4.5, is D F A at 1.12. One new key a
    step, the nearest first. Don't add a tier to the ladder for one song's gap (rule 4: the
    ladder moves every song); a fixed level that is wrong for a song is still a song patch.

## Where this comes from

Rhythm-game charters (Rock Band, Guitar Hero, Clone Hero) chart the top difficulty first and
reduce downward. Each tier down removes something: chord size (Pro Keys allows no chords on
Easy, two-note chords on Medium, three on Hard), density (Easy about two notes a bar with a
quarter note between them, Medium mostly quarters, Hard up to runs of eighths) and hand span.
Everything in a reduction must exist on the top chart. Takt follows the same idea with two
changes. Spacing is measured in seconds, so a slow blues isn't sparse. Tiers sit between the
named difficulties, so Adaptive can climb in small steps.

## Checking a change

Without a build: `npx tsx scripts/takt/measure.ts <song> [--level N] [--scale pcs]` (2026-11-08)
prints every tier's onsets a second, hand figures and keys from the TS ports of the charter and
the hand planner, judges the named levels against BLUES.md's bands and the goal tier against
LEVELING.md's budget, and `--snapshot` / `--compare` prove every other song's figures unchanged
(rule 4). The two skills that make material (`.claude/skills/takt-blues`, `takt-chart`) run it
first. `npx tsx scripts/takt/chart-dump.ts <song> [--part chords] [--tier N] [--bars a-b]` prints a
tier's chart bar by bar with the Stage's fingers and a `^` on every hand move (2026-11-09): the
read that shows an anchor missing from one bar or where the planner moved the hand. `npx tsx
scripts/takt/gaps.ts [song] [--all]` lists every chart's silences against rule 24 (2026-11-12). Then, with a build:

`-LessonCheck 1` checks that every tier of every song keeps its rules (gap and chord size, the
top tier is the whole part), that every level is the one below plus more and never thinner
(printing notes a second per level and the rise per step; level 1 at most half the top, 65%
for a part under 1.5 notes a second), runs the adaptive rules against scripted players (clean,
scattered, a miss cluster, nothing played, and a seeded player model that must settle a tier
above its own without ping-pong), and prints the ladder per song and part: onsets a second,
with the quietest and the busiest eight bars, so an uneven level shows up as a wide range:

    stage: Warm Nine melody ... onsets/s by level [quietest–busiest 8 bars]: 0.47 [0.4–0.6] · 0.64 [0.5–0.9] · …

The engine is `Takt/Game/Charting.swift`; `GameEngine` takes its masks and the adaptive rules.
