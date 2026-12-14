# What Bart has said about difficulty, dated

Every call he has made about how hard something is, in his words where they are on record
(`apps/takt/CLAUDE.md` status entries, `CHARTING.md` rules, `BLUES.md` notes, `LEVELING.md` §4,
`GOALS.md`), what it meant on the two axes, and what we did. **Add the next one at the bottom**;
when it becomes a rule, it goes into CHARTING.md's numbered list, and a number into
LEVELING.md, and this file keeps the pointer.

- **2026-12-09.** On the Slow Burn chord lesson (B1): "This is great but now make the exact same
  lesson approach but for a track in Aminor." The B1 shape (two picture cards, the chord on the
  1, on every beat, a ramp to the song's speed, then the song's triad chart with an A) is an
  approved template: a new key is a new `lesson-B<n>.json` and a `--triads` variant of the
  song, no code. Done as B2 on Roosevelt Road (Am Dm Em).

- **2026-12-09.** Same day, on B2: "after play the full song, add another more advanced chord
  progression mode that's more musical ... which is i think the approach we take in many of the
  songs in our catalog already", then the scale, "a companion melody line, in that scale", and
  "a scale improv, just like we offer improv in other parts of the app". Read as: a key's
  module is a suite (chords explained, practiced, the song plain, the song in the record's
  rhythm, the scale, the melody, an improv). The "more musical" chart keeps the hand shapes the
  lesson taught and changes only the rhythm (`--comp`), one new thing at a time.

## Lessons

- **2026-10-26 (0.1 (23–24)).** The shuffle lesson wanted the chord on the 1 and again on the
  3; his first logged chorus hit the chord on the 1 and held it, correct in every bar, and read
  "missed". "That's how a musician plays": the pattern became the chord on the 1, held. **Read
  the log before guessing about a session.**
- **2026-10-27 (0.1 (27–29)).** A scale as a 12-bar chord grid: "the two higher scales are not
  shown"; then "autistic, not artistic", declutter; then Up and down in eighths at 60 was two
  notes a second against a shuffle: "it should be slow for that lesson" → one note a beat over
  four bars. **A drill's first form is one note a beat.**
- **2026-10-29 (0.1 (50)).** "improve two core things: the pedagogy / lessons structure…
  think like a music curriculum expert… (2) game mode: difficulty level construction in
  particular for Adaptive play… the difficulty curve is smooth" → CURRICULUM.md (one new thing
  a lesson, keys by fingering group, common before rare) and every tier the one below plus more.
- **2026-11-04 (0.1 (92–93)).** "add one additional module at the top of the Lesson 1
  requirements: C major scale up and down in eights"; the eighths were "completely out of sync
  with the music" (straight eighths over a shuffle: `feel: straight`); after 20 runs at 50 with
  none counted, "about half are valid in my opinion" → the run is the judged unit, not the
  chorus. **A gate judges what the player played as a unit.**
- **2026-11-04 (0.1 (94)).** "draw the user's attention for all the scale assignments to the
  finger pattern, with a text line… '1-2-3, tuck, 1, 2, 3 tuck, 1, 2, 3, 4, 5 and reverse'" →
  the fingering line, generated from the pattern. **The written fingering is the lesson.**
- **2026-11-04 (GOALS §2).** Chapter 1 cut into three levels: "a level is 2–3 goals and about a
  week of practice." Level 1 white keys (the two scales in eighths at 72, Blue Lantern II
  Medium at an A, an improv), Level 2 five notes (the pentatonic both hands, Maxwell Street II,
  an improv), Level 3 the minor blues (three chords, the 12-bar, a jam on five notes).

## Stage charts

- **2026-10-28 (0.1 (43)).** "leveling is bad… make a charting system with basic rules/formulas
  for what makes for Easy Medium and Hard both in Chord and Melody modes… and Adaptive… that I
  can easily tweak" → `charting.json`, the weights, the ladder. **Every rule is a number in one
  file; a song is never regenerated to change a level.**
- **2026-10-29 (0.1 (48)).** Hypnotist melody on Adaptive showed only a low A: how is that "a
  useful learning opportunity" → the phrase cover (every key of each phrase at every level);
  Hypnotist II, three keys turning. **A level is still the line (rule 7).**
- **2026-10-29 (0.1 (51)).** Hypnotist II "it's just a broken song… 0 notes to play in the
  first +30 seconds, then a VERY REPETITIVE terrible set of notes, at maybe one a second" →
  the record fills what the level leaves out (rule 8); Adaptive starts higher. **A sparse level
  must still sound like the song, and a run must have something to play from bar 1.**
- **2026-10-30 (0.1 (52)).** "the MELODY line on Easy is charted like a Medium… keep Easy as is
  but add a new Beginner level… HALF as hard… fewer notes, more time between them", and "in all
  games, all game modes do not change the speed of the songs" → Beginner (`fromAbove`, 2.4 s
  gap, 4-bar phrase); nothing above it moves (rule 6).
- **2026-10-30 (0.1 (53)).** Beginner notes "instead of coming down like a full bar, one beat at
  a time, are half length and don't attach correctly" → `minBeats` (no stubs on Beginner).
- **2026-10-30 (0.1 (54)).** 51% on a run he played well: "make it less autistic, more normal.
  if I MISS the note, my percentage takes a hit. if I hit the wrong note also, but if I hit it
  with reasonable accuracy I get my points" → accuracy = hits / (hits + missed + wrong). **A
  difficulty complaint can be a scoring bug; check the scoring before the chart.**
- **2026-10-31 (0.1 (57)).** Slow Burn Beginner "approx 66bpm but normal speed, which I get in
  Adaptive game mode, is 90bpm approx - WAY FASTER… ALL songs should play at their 1x tempo"
  and 68 "too boring" → 90, and the speed never changes by itself (rule 9).
- **2026-10-31 (0.1 (59)).** "melody / easy on Slow Burn is 2x too hard" → Easy from 0.88 to
  0.43 a second: tier 2, a chorus-long phrase, no borrowing (rules 1, 2, 4). **"2x" is the
  figure, halved.**
- **2026-10-31 (0.1 (63)).** "slow burn, chords, easy: remove (almost) half of the chords to
  make it feel almost half as hard… whenever I say slow burn, I mean both the full and the short
  versions" → tier 2 (0.74, a third fewer); the rung under it is the 1 alone (0.38), written
  down for the next play-through (rules 3, 11). Then: "add this to your charting rules
  document - we are building a knowledge base for how to build good charts."
- **2026-10-31.** "make a reference sheet for BLUES tracks… guidance for melody and chord
  gameplay difficulty, for each level… notes that will be used for all game charts" → BLUES.md.
- **2026-10-31 (0.1 (60)).** "update the Beginner and Easy levels, Melody, on the OTHER blues
  track… add a third and a fourth blues track… chart the melody beginner / easy levels per the
  rules you just established" → Boogie Shoes re-weighted to one anchor a bar (rule 10); Pearl
  Street and Blue Lantern landed inside the bands at first charting.
- **2026-11-01 (0.1 (73)).** "give them each melody and chords parts to be played on keys…
  make sure to use our .md file that has the technical details of how to do the difficulty
  leveling" → the Delta tracks charted to BLUES.md.
- **2026-11-02.** Chords on Easy, Dockery and Friars Point: "i'm not seeing traditional chords,
  instead i see bass notes"; two-note is fine, "playing on the off beats is fine" → the chick
  first in the weights, the thumb last.
- **2026-11-02 (0.1 (84)).** Agent mode: "chords, on EASY should be all 2 note chords… not just
  an octave… a 1 and a v" → two notes of a voicing are never root + root; `add_interval`.
- **2026-11-05 (0.1 (103)).** "i also need the tempo adjustment widget… present in all games,
  incl games played from the level/map tab" → the knob on every song; a run under full speed is
  practice, not a score. **Slowing is the player's move, never the chart's.**
- **2026-11-05 (0.1 (104)).** Blue Lantern II's fingers "way too complicated… I'm expected to
  jump up a full octave to play notes on the 1 and 2 fingers, but 3-5 are never needed" → the
  Stage fingers each tier's line by hand position (rule 12).
- **2026-11-05 (0.1 (107)).** "blue lantern ii on medium is too hard - make it at least 1/3
  easier", then "do it by have simpler patterns that repeat more often" → the line, not the
  ladder: one riff bar and a landing bar, one hand position, 72 notes (rule 13). **A first song
  is one riff.**
- **2026-11-06 (0.1 (108)).** A D at 55% on a run he felt was a B: "don't change the
  difficulty/chart but review how you're scoring, seems too harsh" → the right key inside half
  a beat is Early / Late, played.
- **2026-11-06 (0.1 (109)).** "(2) rename the CURRENT Blue Lantern II Medium to EZ-2 or some
  such (3) then make a new Medium difficulty… an evolution of the current chart, BUT a little
  harder: 2 or 3 moments in the song where it requires a hand repositioning" → Easy+, Medium =
  the riff plus three figures with `from` 6 (rule 14). **The next rung up is the same line with
  a few moves.** His Medium is exactly 6 moves in 3 moments: the Level 1 budget.
- **2026-11-07 (0.1 (115)).** "make beginner, easy, medium charts for the new track" (Halsted,
  148) → one anchor every two bars, the C♯ a main note so a level stays fingerable (rule 15).
- **2026-11-07 (0.1 (114)).** The whole track: "NOT TOO HARD, but make it interesting." Then,
  2026-11-08, on that track: "the difficulty is WAY OFF, not per se the difficulty of hitting
  those notes, but the FINGER MOVEMENTS required. it's CONSTANTLY telling me to move my hands
  around. that is CRAZY… level complexity includes BOTH the notes variety AND the required
  hand positioning. at level 1, maybe I have to move my hand 4 times in the course of playing
  the full song, NOT 20+" → LEVELING.md: the hand is an axis, budgets per level (Level 1 solo
  track: 4 moves), the solo agent and the idea checker write to it, every tier's hand figures
  printed (rule 16). **Measured: 10 moves in 7 moments was "crazy"; 6 in 3 was "2 or 3
  moments", right.**

- **2026-11-09, Halbschatten melody, Medium.** "there was nothing to do for a minute/ at any
  level there should always be notes to play - add notes to play to the charts for this song".
  Not a rung: the line. A part whose record enters late (the lead from bar 48) gets a line of
  its own under the empty bars, in the record's keys and one hand position, growing into the
  record's phrase; the band's channel stays the record. Figures in LEVELING.md §4. Rule: no
  level has a stretch of more than eight bars with nothing to play.

## Done by the skill's first runs (2026-11-08, to hear)

- **Maxwell Street II** (Level 2's song): the `--five` line rewritten into two pentatonic boxes
  an octave apart; Medium 4 moves in 3 moments, 2 positions, 22 semitones at 0.93 a second (was
  30/9 · 5 · 24 at 1.01); Beginner 0.26, Easy 0.49 with the blues melody patch. The original
  Maxwell Street byte-identical. Not yet played by Bart.
- **Boogie Shoes** melody Easy 0.64 → 0.49: `from: 3` on every passing note (the cover alone
  kept Easy over its band; weights and a longer phrase could not reach it), Easy+ named tier 3
  so the step to Medium is not a cliff. The hand at Easy (23/12 · 3 · 19) is the record's own
  octave leaps: a Level 1–2 Boogie Shoes would be a line, not a patch.

- **McLemore** (2026-11-09, a new track's charts, both parts, five named levels each). Melody
  0.36 · 0.49 · 0.77 (Easy+, tier 3) · 1.11 · 1.91; chords 0.39 · 0.74 · 0.91 (Easy+, two notes)
  · 0.91 (Medium, three) · 1.26. What it took beyond the blues patch: second anchors on the 3 of
  three answer bars a chorus (Beginner and Easy were one chart at 96), `space` 1.3 on tier 5
  (Medium was borrowing an ornament a bar), Easy+ named tier 3 on both parts (CHARTING.md rule
  18). The hand at Easy 5/5 · 2 · 10, Medium 14/11 · 2 · 12. Bart, the same day, on the track
  and its charts in the app: "THIS IS GREAT! GOOD JOB!" (the whole, no level singled out).

- **Halbschatten** (2026-11-09, dub techno; the parts of a record that is its reference). Chords,
  the stab: 0.24 · 0.48 (Easy, tier 2: two notes once a bar) · 0.93 (Easy+, tier 3: twice a bar)
  · 0.93 (Medium, the triad) · 1.26 · 1.26 · 1.32; the rung at two hits a bar exists because the
  louder answer (steps 11 and 13) is weight 2 and the quiet hits weight 3 (rule 3). Melody, the
  lead: it plays 32 of 120 bars, so the whole-song figures (0.08 to 0.36 a second) read low; in
  its own bars it is 0.5 a second on Easy (each bar's first note) to 1.4 on Hard. BLUES.md's
  bands do not apply to it. Not yet played by Bart.

- **Gezeiten** (2026-11-10, dub techno; the second record on the rack, both parts the record's
  own). Melody, the bell: one hand position all song (A4 under the thumb to G5 under the pinky),
  0/0 · 1 · 10 at every tier; 0.23 · 0.47 (Easy) · 0.69 · 0.91 (Easy+) · 0.91 · 1.31 (Medium) ·
  1.67 (Hard). A motor line charted by its place in the bar with `from` floors (CHARTING.md rule
  19); `-LessonCheck` failed the first draft where two bars opened on the same key (rule 7), and
  the cure was the line. Chords, the cluster: 0.23 · 0.46 (Easy) · 0.87 (Easy+) · 0.87 (Medium) ·
  0.97 (Hard); the eleventh on top carries the role `ninth` (the ladder has no name for it, and
  it is the note to drop first). Not yet played by Bart.

- **2026-11-10, 0.1 (128).** "now implement misc/Restlich* and misc/restlicht* into the game,
  faithfully, like the other tracks you've done", then "and then the same for misc/streu* and
  misc/Streulich*". Two records from the Claude app; both carriers already sit in one hand, so
  the work was the rungs. Restlicht, the bass riff, rungs by place in the two-bar riff (CHARTING.md
  rule 21): 0/0 · 1 to Medium, 0.23 → 2.65 a second. Streulicht, an eight-stage row in sixteenths
  drifting against the bar: charted by stage, and the ladder would only double or stand still
  until the `from` floors cut tier 5's stages to three in eight (rule 22); E G B under one hand
  to tier 6, Medium named tier 4 (1.51 a second), Hard the record's 7.71. LEVELING.md §4 has the
  figures. Not played yet.

- **2026-11-10, 0.1 (129).** "now add Irrlicht to the game". The bass as the melody: one position
  on the octave's lower end to Medium, the octave in bars 8–15 only (CHARTING.md rule 23). The
  first draft passed `measure.ts` and failed `-LessonCheck`'s "every level plays the line's
  keys": a phrase where every accent lands on B1 was one key at Easy to Medium. Build and run the
  app's checks before believing a ladder.

## Open (LEVELING.md §4, BLUES.md §6)

- Whether the comping ladders want a rhythm step between Easy and Medium.
- Whether the Level 1 budget (6 / 3 · 3 · 13) is right for the other songs once Bart plays them;
  the figure is in the check, his ear decides.
- The Level 2 and Level 3 goal songs' figures are printed by `-LessonCheck`, Level 1's asserted;
  assert Level 2's now that Maxwell Street II holds its budget.

- **2026-11-10, 0.1 (126).** "now implement GEGENLICHT in the app … and then use our skills to
  also create charts for the track." Both axes, from scratch: an acid line (E2–A3) charted in
  one hand position up to Medium (0/0 · 1 · 7; Hard 67/2 · 3 · 17), with a line of the part's
  own in the bars the record has no acid (his 2026-11-09 rule: always notes to play). Beginner
  first kept one key (CHARTING.md rule 20: `minBeats` and anchors of two lengths); a third anchor
  and the song's Beginner `gap` 0.9 made it 0.44 · 0.72. The pad's chords: tiers 2–4 `space` 4.0
  so they hold to two hits per four-bar chord. LEVELING.md §4 has the figures. Not played yet.

- **2026-11-12, 0.1 (133): the silence rule.** "halbschatten Melody on Easy has 2 sections
  where there's nothing to play for +30 seconds. one about 2/3 thru and then the last 60 or so
  seconds at the end. 15 seconds or so should be the longest break ever, and not more than once
  a game, at any level of difficulty. (1) fix / update Halbschatten accordingly (2) and ALL
  levels, chords and melody, at all difficulties (3) and update the prompts/instructions for
  charting so this won't happen in the future." A third axis next to density and the hand.
  Read as: no silence over 15 s at any tier, and at most one of 10 s or more (his "15 or so,
  once"; 10 s is where a stretch with nothing to do reads as a break). Measured by the new
  `scripts/takt/gaps.ts`. Halbschatten's melody was 17 s and 71 s at every level, because the
  record's lead rests there. Across the Stage, 60 charts in 11 songs broke the rule. Fixed:
  - notes of the part's own where the record's voice rests (Halbschatten's intro line carried
    through bars 72–79 and walked down to the end; Irrlicht, Hypnotist, Warm Nine, Abyss,
    Restlicht, Gezeiten);
  - the last chord made an anchor (Streulicht, Irrlicht);
  - Halsted's Beginner `minBeats` 0.5, a new tier-patch knob.

  Every chart now keeps it (the worst is 14.5 s, an ending). The rule is now CHARTING.md
  rule 24, LEVELING.md §2, a FAIL in `measure.ts`, a figure on Agent mode's ladder line with
  rule 9 in its prompt, and 315 `-LessonCheck` assertions.

- **2026-11-13, 0.1 (134): a level between two levels, for Adaptive.** "Adaptive mode: I'm
  practicing Restlicht, Melody. Easy is too easy (just two notes); Medium a little challenging
  (5 notes/ fingers, quite spread out). In adaptive mode, it toggles correctly between those two
  modes. HOWEVER, what would be better is if there was either (a) a little algorithm that can
  make up a difficulty in between easy/medium or any other two levels OR if (b) there were
  'ghost difficulties' not shown in the ui that are used for adaptive mode." Both axes: Easy+
  was D F at 0.90 a second, Medium D F A C at 1.33. Read as: Adaptive's step is too big where a
  tier adds keys and density at once, and no song patch fixes a gap the ladder has everywhere.
  Built: the charter makes rungs between two tiers whose step is big (CHARTING.md rule 25,
  `Charting.rungs` / `rungs`), new keys one at a time, nearest first; only Adaptive walks them,
  and the HUD names them "Level 4.5". Restlicht's 4.5 is D F A at 1.12. 91 rungs across the set
  list; fixed levels untouched (LessonCheck, charting-check 108/108). Not played by him yet.
- **2026-11-13, 0.1 (134): the teacher's variants at the take's level.** "Improvise: for all
  games, offer an JAM/improvize mode like we offer in the Map… And then the agent offers a
  variant on that. The key for all agent variants on jams is that it should be at the same
  general complexity / difficulty as what the user did." A jam on every Stage card (IMPROV.md
  "Jam on any song"), and the idea and the whole track held to the take's own measure
  (`take-shape.ts`: density, quickest value, keys at once, hand moves) instead of a fixed
  beginner's (IMPROV.md "The same level as the take"). The level's budget stays the ceiling on a
  map level's improv.
- **2026-11-14, 0.1 (136), Gegenlicht chords Easy**: "the fingering is all wrong ... chords
  should be mostly left hand, right? so i'm seeing mostly 5 - 1 is what's needed." The hand
  (fingering). Gegenlicht was the only one of 23 songs whose chords carried right-hand fingers
  (the thumb on the low note, `FINGERS = {2: (1, 3), 3: (1, 3, 5)}` in
  `scripts/songs/gegenlicht.py`); now the left hand like the rest, 5 1 on the fifth and 5 2 1 on
  the ninth and tenth shapes. A chords part's fingers are the song file's own (the Stage fingers
  only the melody), so a new track's generator must write them pinky-low. Same report: "not
  hearing my chords play at all": the record's pad is a haze (A3 E4 alone −36 dB against a
  −20.5 dB mix); a part now takes `level` (dB, `Song.Part.level`) for your keys, Gegenlicht's
  pad +12 (−24.3 dB alone).

- **2026-12-08, 0.1 (138), a lesson of its own on one song's chords.** "USE or MAKE a chart
  that faithfully uses the standard 3-finger chords in that progression in some really simple
  form - eg hit every 1/4 note", then "practice that at various speeds until i can play that
  progression and THEN it has me play the song and master it". Density, asked for by name: the
  chords part of `song-slow-burn-triads` is the root-position triad on every beat, 1.48/s at
  Medium (over the 0.9–1.2 band, his call), Easy 0.74, Beginner 0.38. The chart and the lesson
  steps use the same keys and fingers (G3 B3 D4, C3 E3 G3, D3 F♯3 A3; 5 3 1), so the drill is
  the song. Not yet played by him.

- **2026-12-09, 0.1 (142), feedback while playing (not a chart).** "it gives me a b and 87 stray
  keys, but i swear i'm hitting all the chords right" and, on the scale, "it's again marking me
  doing stuff wrong and i don't know why". The charts were right: the key log showed a fourth key
  in most chords (B with A C E, as hard as the others) and the scale played an octave up. What he
  asked for: "fix those two lack of feedback issues ... throughout the app, in a way that makes
  the UI less cluttered, more helpful, less wordy ... more musical, more fun". What moved: a wrong
  key is red and breaks the streak, a repeated one is named, the wrong octave stops the step with
  a picture of where to go (`apps/takt/CLAUDE.md`, 0.1 (142)). My reading: before calling a chart
  too hard or the scoring wrong, read the run's key presses (the system log) and say which keys.
- 2026-12-09, 0.1 (144), the E module (lesson-B3, Lake Street): "we want the same lessons approach
  and overall difficulty but we want to add in more musical chords with swing and rhythmic
  patterns that just have great taste at each difficulty and of course especially at the end of
  chords and for the melody tracks". Both axes held where B1 and B2 are, the music added on top:
  the triads on every beat are 1.58 a second at 96 (1.48 at 90); the boogie is the same 1.58 in
  two notes; the sevenths are two notes (third and seventh) at 0.93. What "taste at each
  difficulty" became (my reading): a level's rhythm is a real pattern, never a thinned one. The
  comp is the 1 → the 1 and the answer bars' 3 → the Charleston (the 1 and the push) with the 3
  and 4 in the answer bars → the pushes; the boogie is the 1 and the 3 → every beat → the lump.
  The melody's Easy+ is the root and the pushed B (0.80, 0 hand moves, one position). Swing below
  Hard has to be a push: a pickup four ticks before a beat is under every tier's gap but the
  record's (0.208 s at 96 against 0.25). A riff's first note under a beat long (10 ticks) is not
  on Beginner at all (`minBeats` 1): 0.23 until it was 12. Not played by him yet.

- 2026-12-10, 0.1 (145), Flex (not a chart; the speed as a practice aid): "a toggle in the UI next
  to the BPM ... it slows down automatically below the 100% speed if i make a bunch of mistakes,
  and starts speeding up again if i do better. but only for practices ... it's OFF by default, and
  if it's ON and it gets triggered, then that run will not count to pass the next treshold". What
  moved: the Flex switch on the tempo knob, in lessons and songs (`FlexTempo.swift`: the third
  mistake in eight notes takes a tenth off, eight right in a row or two clean bars give a
  twentieth back, 60% to full speed; a chorus or a run it slowed does not count). The rule that a
  level is never made easier by slowing the band stands: Flex cuts no chart and passes no gate,
  it is the knob turned for you. My reading: when he says a step or a song is too fast to get
  through, the answer is still the rung or the line, and Flex is what he practices with. The
  thresholds are a first guess; his next word on them ("too jumpy", "too slow to come back")
  changes the numbers in `FlexTempo`, nothing else. Not played by him yet.

- 2026-12-10, 0.1 (146), after he played Flex on Roosevelt Road's melody (the B2 module's song,
  an A to pass): "THAT TYPE of level should go like this: (1) Practice it, in flex mode (2) and
  then when you're ready, it goes, 'now do the test' ... flex mode: on by default for these
  types of cases, (ii) jump down / up in steps that are twice as big ... (iii) jumps are twice
  as sticky: don't jump down or up as fast - take twice as long", and of the UI: "either (a) the
  practice is a different step ... or (b) there are two buttons in the UI: Practice and Do It
  ... THINK LIKE A DESIGNER AND PICK THE BEST ONE". What moved: every song played for a goal (a
  module's song, a level's song on the map) has two modes on one switch, Practice and "For the
  A"; it opens in Practice with Flex on, nothing in Practice counts, the run for the grade is
  full speed with no Flex; a Practice run at full speed at the grade says "You're ready" and
  offers the other side. Two buttons, not two steps: practice has nothing to pass and the way
  between the two goes both ways. Flex's steps are a fifth down and a tenth up now, on the sixth
  mistake in sixteen notes and after sixteen right (or four clean bars), everywhere it runs,
  lessons included (my call: one feel under one name; he asked for it on these songs). The
  goal's number in the HUD is the accuracy against the grade, not points. My reading: a gate
  that wants a grade at full speed is two activities, rehearsing and performing, and he wants
  the app to say which one he is in and when to move. His reaction to the feel is the next
  line here.

- **2026-12-10, 0.1 (147), the scoring, not the chart.** On Roosevelt Road's improv, after
  Try my version: "it returned a cool loop, but when i play it back it never registers my notes
  as correct - something wrong with the scoring of that". Neither axis: the loop was fine and
  he played it clean (8/8 at 90 in the log). While playing, a key above C5 was marked wrong
  (the live mark's range ended at C5; the verdict's covers the step's notes), so the keys lit
  red and Flex slowed the band to 54, where no run counts. Fixed in `LessonEngine.markPress`.
  My reading: when he says nothing registers, read `lesson-log.txt` first and compare the live
  marks with the verdicts before touching a chart.

- **2026-12-11, 0.1 (154), a lesson step that brings a new note.** At the C boogie: "so this is a
  different scale?", "you must properly explain this shit. IT's WAY harder than normal piano lessons
  for kids ... you have to explain that". Not density, not the hand: the step asked for a note
  (B♭) nobody had shown him. Rule for every lesson step from here: a new note gets a card with
  the keys and the note lit before the step that plays it (CURRICULUM.md principle 9; the blues
  modules are checked in LessonCheck). And when he asks what something is, answer in the lesson's
  own words (chord notes, the lowered seventh), not theory names.

- **2026-12-10, 0.1 (151), the two 1920s records' chords.** "For the two vintage tracks, chord mode:
  at all levels should be three finger chords. But on beginner just two chords with lots of time to
  swap, on easy a little less time to swap and three chords". Both axes at once, and a third he
  named himself: **how many different chords, and how long the hand has to move the shape**. Before:
  Beginner one note a chord (0.32 / 0.40 a second), Easy two notes, four-note voicings on top. After:
  root-position triads at every level; Beginner the I and the IV with two bars or more round a
  change (0.16 / 0.28), Easy the V too (0.27 / 0.41). Lever: `from` on every hit with all weights 1,
  the song's tiers named in charting.json, and a tier patch's new `notes` (chord size) and `line`.
  My reading: for a chords part on a real record he judges a level by the chord vocabulary and the
  time to change, before onsets a second.
- **2026-12-10, 0.1 (151), Adaptive is gone as a level.** "our adaptive feature should just be the flex
  mode throughout the app, at medium difficulty. Change that everywhere". The chip reads Flex: the
  Medium chart with the band slowing when notes are missed. A complaint about "Adaptive toggling
  between levels" can no longer arise; the rungs between tiers (rule 25) are unused.

- **2026-12-10, 0.1 (149), a module's song keeps the lesson's fingers.** No words from Bart yet; found
  while measuring Tutwiler. The hand axis read 10 moves at Medium on a line that sits on five keys:
  the planner keeps the pinky off a black key (B♭), so it re-fingered what the lesson had just taught
  as 1 2 3 4 5 on C E♭ F G B♭. Lever: a part's `box` (key → finger) in the song file, honored by the
  Stage (`GameEngine`) and by `measure.ts` / `charting.ts`; with it 0 moves through tier 4. Use it
  when a module's song is written in the position its lesson teaches; any key outside the box and
  the planner takes the whole line.

- **2026-12-11, 0.1 (156), the words of a lesson step.** Bart, on Tutwiler's boogie lesson: "explain
  how to play the boogie - what notes for C chord", then, on an answer with a table of beats and
  finger pairs, "SAY IT NORMAL", then "say it simple like that in the app - it's super confusing the
  way it explains it". The step's text named the chord's notes by theory ("the pinky plays the root
  ... the fifth with the index finger, then the sixth and the seventh") before saying any key. What he
  accepted: "Keep your pinky on C and play it on every beat. With each C, play one more key above
  it: first G, then A, then B♭, then A again. Then start over." Not a density or hand call: the
  lesson's words. Rule for any step text at Level 1: which keys and which fingers, in the order the
  hand does it. (A check refusing root, third, fifth, sixth, seventh was added and removed the same night:
  Bart's own explainer, `apps/takt/BLUES-EXPLAINER.md`, uses "root" and "the 5" and reads clearly; the fault was
  starting from theory before the keys, not the words.)
  The same evening he asked what "his scale" was, why the G chord ends on F, and whether the chords
  of a scale must all belong to it: the blues adding a key outside the scale to each chord has to
  be said once, plainly, on a card, before the step that plays it. And: "FOR ALL EXPLAINING ALWAYS
  using opus from now on": lesson cards and step text are written by an Opus agent, not by the
  session (`.claude/hooks/bart-done.py` prints the rule with every message).

- **2026-12-11, 0.1 (157), a lesson that explains before it drills.** Bart: "before the current lesson
  4 we have to explain that .md we just created. a tutorial with a test ... The 7 chords. and make me
  play it a few times for the I IV and V. that sets me up for the boogie lesson right after." A new
  sound on the hand (the added key) gets its own lesson, a card with the rule and a step that plays
  only that, before the lesson that uses it in a pattern. In B0 and B3: The 7 chords (four keys on
  the 1, held, at 60) before the boogie. The melody's rule waits: "we don't YET explain the rules
  for the melody".

- **2026-12-13, Wrong Note, the 7 chords are never four fingers of the left hand.** Bart: "we're
  changing the fingering and exercises for the dominant 7 chords: never 4 left-hand fingers for
  those chords", with his teacher's plan for C7, F7, G7. The hand axis, said as a rule about one
  hand: a full four-note seventh in one hand is not a beginner's shape. What moved (Wrong Note
  only, `apps/wrongnote/scripts/path.py` and `path-text.json`; Takt's B0 still has the four keys):
  the chord is split between the hands (left pinky on the root, C3 F2 G2; right 1 2 4 on E G B♭,
  E♭ F A, D F B), held on the 1 at 60, then root on the 1 and the chord on the 2 and the 4 up to
  84; the left hand's two notes (root and seventh, pinky and thumb) under the right hand's five
  notes; the boogie with pinky and thumb only (5th and 6th, then swung at 60, then up to the 7th).
  Order: chords, melody over two notes, boogie. The first steps for both hands (`hand: "both"`, a
  `hand` on every pattern note; the Stage song `song-tutwiler-sevens` has `h` on every note).
  `measure.ts --step` reads a pinky-and-thumb pair as a thumb tuck on every hit (rock-swing: 191
  moves), so its hand figure means nothing for two-note patterns; the density is 1.97 a second at 60.

- **2026-12-13, Wrong Note, show the new shape moving, with almost no words.** Bart, about the
  card that opened the 7 chords lesson (three small keyboards and a five-sentence paragraph on what
  a 7 chord is): "we need to explain this better ... replace that explainer with the animation ...
  and MINIMAL words", pointing at a design of both hands over one keyboard playing C7, F7, G7 in
  turn. A new hand shape is explained by a picture of the hands doing it in time (which keys, which
  fingers, how far each hand travels, the next chord's keys marked on the 4), and the words under
  it are one line that says what to watch. What moved: card figure `sevens` (`SevensFigure.swift`,
  `SevensArt.swift`), the card's text from 58 words to 10, the next step's intro from 90 to 17
  (`path-text.json`, by an Opus agent). The same hour, on the picture playing by itself: "almost
  perfect. but let me do it step by step and play along ... it shows the hands and waits for me to
  play the chord correctly, then the next one ... through all twelve ... and THEN in the next step i
  do the 12 bar play to the music." A new shape is first played with no clock: the picture waits
  for each bar's chord, shows what is right and wrong on its keys, moves on when the hands lift,
  and only the step after it has the band and a tempo. The card has no band now.
  After playing it: "the tutorial with the step by step was great, but once i did it once i could
  not get it again - it should be a separate step in the UI that i can repeat", and "in the
  exercise after it, where the music plays, show the fingering drawing - either on the right or
  above the 12 bar box". The untimed walk-through is a part of its own on the lesson's page (a
  part that is one card), so it can be opened again; the step that follows with the band keeps
  the same hands picture above the bars, following the band. A picture that taught the shape
  stays on screen for the first timed step.

- **2026-12-13, Wrong Note, the hands picture everywhere a shape is taught.** Bart, after
  playing lesson 2: "the new UI for EXPLAINING stuff and then doing exercises is AWESOME: the hand
  with animations panels + showing the finger positions above the 12 bars - much much better than
  what we did before, so update the app throughout to reflect this - and think like a product
  owner." Axis: hand moves (how a new position is first met), not density. Wherever a lesson
  introduces a shape, the first part is Find it: the hands over one keyboard, the shape lit with
  its fingers, waiting for it to be played, no band and no clock; chords bar by bar through the
  form, single notes key by key up and back; a part of its own, so it can be played again. The
  timed steps that follow keep the same hands above the bars. A paragraph explainer card for a
  shape goes. What moved: one general picture (`HandsFigure.swift`, `HandPose`, the `PianoHand`
  posed so each used fingertip lands on its key), figure `find` on a card with its own pattern and
  `hands` on a play or ramp step (`path.py`); lesson 2's own drawings (`SevensFigure`,
  `SevensArt`) retired once the general hand drew C7, F7 and G7 as well. Lessons 1, 9-10 and 11
  open on Find the chords in place of the form, chords and kind cards; lesson 3 has Find the five
  notes, Find the blue note and Find the two notes in place of its three keys cards (4 parts to
  7); lesson 4 has Find the rock and Find the walk up (2 parts to 4), one bar of each chord,
  because the boogie's shapes change inside a bar and twelve bars would be 24 to 48 shapes. A run
  of single notes under one hand position keeps the hand still and puts down only the finger.
  The hands go over the bars of every band step that plays chords, not over melody or scale
  steps (their strip already carries the fingers). On the map each song opens its lesson's Find
  part from a button beside Practice.

## How to add a line

Date and build, his words in quotes, which axis, the figure before and after, what moved (the
file). If it is a rule, number it in CHARTING.md and point here; if it is a number, LEVELING.md
first, then `leveling.ts`, `Fingering.swift`, `LessonCheck.swift`.
