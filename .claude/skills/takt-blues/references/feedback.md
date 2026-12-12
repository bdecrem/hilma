# What Bart has said about the tracks, dated

The taste, as he gave it. Every line: the date, his words (or the closest record of them in
`apps/takt/CLAUDE.md`'s status entries), what it meant, what changed. **Add to the bottom when
he says something new about a track**; move a line that turns out to be a rule into
`BLUES.md` (a band or a ground rule) or `CHARTING.md` (a charting rule), and leave the pointer
here.

## The brief

- **2026-10-24.** Takt is "the conservatory and the club": a groove is always playing, mastery
  is measured by MIDI, Level 1 is the blues. The band plays the moment the app opens.
- **2026-10-28, the Stage.** "a new game mode… in the style of Guitar Hero… two blues, two
  electronic… chords and melody lines… easy, medium, hard, or adaptive… no gate." The first blues
  tracks: Slow Burn (slow blues in G) and Boogie Shoes (jump blues in C).
- **2026-10-28.** "Replace those 2 tracks with the 3 new tracks… add a MATCHING melody line
  (think like a music producer and don't ruin the vibes!!)." A part written to a record keeps
  the record's vibe: the melody is written in the record's own voice, where the record leaves
  room.

## Sound

- **2026-10-29.** The dub techno track "is still not good at all… make the version in the game
  sound the same" as his reference render. The lesson for every track: a reference is a target
  to measure against, not a description; levels are set from renders, bus by bus.
- **2026-10-31.** Slow Burn at 68 is "too boring… WAY FASTER" at 90 in Adaptive, and he wanted
  the faster one: **90 is the slow blues**, and "in game mode ALL songs should play at their 1x
  tempo". Never slow a band to make a level easier.
- **2026-10-31.** The notes the user plays "should be distinct from the sound of the baked-in
  instruments": the player's monitor is not the band's comping instrument by default; Settings
  → Sound → Your instrument (piano / organ / Rhodes).
- **2026-10-31 → 2026-11-01.** The synthesized Hammond: "it's TERRIBLE. sounds like the
  dumbest instrument ever made." Then, on the sampled one: "this sounds alright - samples,
  right? … so why not do samples for a rhodes too." **Samples, never synthesized imitations of
  real instruments** (the Berlin synth voices are their own thing, not imitations).
- **2026-11-01.** "make 2 new blues tracks with a slightly different musical taste, more like
  super old school blues" (Robert Johnson's Delta, Muddy Waters' Chicago) "without any charts"
  → Dockery and Maxwell Street. Old school is instrumentation and device (one guitar and a foot;
  stop time with a unison riff), not a slower tempo.
- **2026-11-01.** "Dockery needs some more dirt. maybe a kick drum, or a little louder chords or
  something... make it hit harder" → a kick under the foot, the chick louder, a cross-stick slap
  on the backbeat, the bass doubling the thumb an octave down, the hands playing hard; RMS from
  −26.5 to −21.7, the peak −1.0. Then "try the sampled steel string guitar - add it to dockery -
  make it dirty" → the whole track on Shinyguitar at its hardest layers.
- **2026-11-01.** "make another delta blues track, still in the style of Robert Johnson… a
  louder or faster kind" → Friars Point, the boogie thumb under the slide's triplets at 116.
- **2026-11-07.** "make a high energy blues track that uses our new guitar and also has a keys
  track" → Halsted, Chicago boogie at 148, the electric through the amp, a rolling piano. Then,
  asking for its charts: "which sounds great btw". The amp settings and the seven-chorus
  arrangement are the reference for a loud track.
- **2026-11-09.** "create an awesome new blues track that has both guitar (not the steel one -
  the regular one) and piano, and then create charts for that for beginning - advanced on both
  rhythm and melody lines" → McLemore, Memphis soul blues in F at 96, the electric and the piano
  trading over one riff; the first track written by this skill and charted by `takt-chart` in
  one go. "The regular one" is `eguitar` through the amp; "the steel one" is `guitar`
  (Shinyguitar). After playing it in the app the same day: "THIS IS GREAT! GOOD JOB!" The
  reference for a mid-tempo track: one riff in unison on the bass and the guitar, the piano on
  its accents, a chorus each for the piano and the guitar, the amp at drive 16, a melody written
  in one hand box.
- **2026-11-09.** On a record Claude rendered in Python for him (Halbschatten): "implement this
  track into TAKT but make sure it sounds EXACTLY the same as the wav… we have struggled with
  this in the past". Exact is measured, not judged: the reference's own events and samples,
  its render ported per sample, every bus nulled (DUB-TECHNO.md §8). The app's level stays the
  Stage's (−8 dB under that reference). Not heard by him yet.
- **2026-11-07.** On the pinned tracks: the first six of the catalog show on the Stage, the rest
  under All tracks; a new track goes under All tracks unless he says pin it.

## The parts (what the player is handed)

- **2026-10-30.** Slow Burn melody on Easy "charted like a Medium"; Beginner notes "half length
  and don't attach correctly". Weights are what the levels are cut from: an ornament taken as
  an anchor is a stub on Beginner.
- **2026-10-31.** "melody / easy on Slow Burn is 2x too hard"; "slow burn, chords, easy: remove
  (almost) half of the chords". Easy is the anchors alone (about one a bar) on a melody and two
  hits a bar on a comping part. Write the weights for that.
- **2026-10-31.** "make a reference sheet for BLUES tracks… guidance for melody and chord
  gameplay difficulty, for each level… for all game charts" → `BLUES.md`. Every new track's
  figures go in its tables.
- **2026-11-01.** On the Delta tracks: "give them each melody and chords parts to be played on
  keys… make sure to use our .md file that has the technical details of how to do the
  difficulty leveling." A track without charts is not finished.
- **2026-11-02.** Chords on Easy, Dockery and Friars Point: "i'm not seeing traditional chords,
  instead i see bass notes"; he wants two-note chords from Easy, "playing on the off beats is
  fine". The chick-first weights.
- **2026-11-05.** Blue Lantern II on Medium: "too hard - make it at least 1/3 easier… by having
  simpler patterns that repeat more often." A first song is one riff.
- **2026-11-06.** Then: keep that chart as "EZ-2" and make a Medium "a little harder: 2 or 3
  moments in the song where it requires a hand repositioning." Difficulty climbs by figures
  that move the hand, a few, each coming home.
- **2026-11-07.** On Halsted: "make beginner, easy, medium charts for the new track." A fast
  song takes one anchor every two bars, and its reductions must stay fingerable.
- **2026-11-08.** On the teacher's solo track: "the FINGER MOVEMENTS required… CONSTANTLY
  telling me to move my hands around… at level 1, maybe I have to move my hand 4 times in the
  course of playing the full song, NOT 20+." The hand is the second axis of difficulty
  (`LEVELING.md`); a melody written for a level is measured on it.

## Open, to hear

- Boogie Shoes melody Easy: 0.64 → 0.49 on 2026-11-08 (`from: 3` on the passing notes, by the
  takt-chart skill's first run); to hear. Its hand at Easy is the record's octave leaps.
- Whether a blues comping wants a rhythm step between Easy and Medium (voicing only today).
- Friars Point's and Halsted's Beginner are under their band (a fast song), noted, to hear.
- Maxwell Street II (the Level 2 song): its line rewritten into two pentatonic boxes on 2026-11-08 (Medium 4/3 · 2 · 22); to hear.

- McLemore (2026-11-09): approved as a whole ("THIS IS GREAT!"); no call yet on single levels.
  Its Beginner melody is one note a bar (0.36, a hair over the band); its chords ladder has the
  rhythm step between Easy and Medium.

- Roosevelt Road (2026-12-09): asked for as "a new blues track if needed ... awesome in the type
  of blues we like", in A minor, for the second chord-progression lesson. Read as: McLemore's
  build (the one he called great) in a minor key, West Side Chicago. Not heard by him yet.

- Lake Street (2026-12-09, 0.1 (144)): "make a learning module like we did for a and g, but this
  one is for e. And I want it to be by far our most musical one: 1- the song needs to have
  awesome composition in one of the blues genres we liked 2- the instrumentation needs to be
  carefully chosen and tuned etc 3- and it must have swing and grit ... I want to be able to
  send this to a music teacher friend who loves blues and they should feel like we respect the
  music and the music learning process". Read as (mine): the band of the two tracks he praised
  (McLemore, Halsted: guitar through the amp, piano, bass, drums) on a shuffle, a Chicago shuffle
  in E at 96; swing written as pushes (a note on the late eighth held across the beat) so it
  survives at Medium; things a teacher would recognize (a verse sung AAB, four bars of stop
  time, the half-step ending). Levels set from stems, not guessed: drums −29.6, bass −28.6,
  keys −28.7, horns −27.1 on the first render, so keys −1.3, horns −1.4, bass −0.4; the mix
  −23.0 mean, peak −1.3. Not heard by him yet, and I cannot hear it either.

- 2026-12-10, real records on the Stage. Bart, after the list of free 1920s blues
  (`apps/takt/FREE-BLUES.md`): "add the easiest two, Texas Moaner and Dipper Mouth to the game,
  like so: the actual recording, do not 'reinterpret it' but DO add it to the Game section of
  our app, so it must have a chart for me to play. YOUR CALL: whether just chords and/or a
  melody line, but definitely on various difficulty levels." Read as (mine): the record plays
  untouched and is the clock (the app follows its beats; no tempo knob, no Flex, no fills), and
  the player is the band's pianist. Chords only, my call: the changes can be read from a 1920s
  record by measurement, the horn lines cannot. Built in 0.1 (148): `scripts/records/map.py`,
  `scripts/songs/records.py`, the `record` block in a song file. Not heard by him yet, and I
  cannot hear it either: the bar lines, keys and doubtful bars wait for his ear.

- **2026-12-10, the E module (Lake Street), and what a first module must say.** Bart, shown E G♯ B
  on the chords card: "so why the fuck are there G# notes in your lesson for E??", "this is blues!!!
  i don't want major scales!!!", then, when the answers mixed the two up: "you jsut said blues is minor
  chords. THen one sentence later you said that your blues tracks are in MAJOR", "i was playing blues
  with my friend and we always just played minor scales", "what is the correct pedagogy? i'm going to
  spend a year doing this." Nothing in any module said that most blues is major (dominant seventh)
  chords under a minor-scale tune, or that Roosevelt Road is the other kind (minor chords too). What
  it means for a track and its module: **say which kind of blues it is, in the module, before the
  first chord and again where the lesson changes hands**; C7 is a major chord with a B♭, never called
  "major 7". He chose C as the one key for the first months ("lets start with 1. do it."), and asked
  for the C module: "much like our modules we built for A E G but add one or two explanation cards
  about the scales we are playing, and again as we hop from chords to melody, since that will be
  confusing." Built as Tutwiler and module B0 (0.1 (149)): cards "Major chords, minor tune", "The
  other hand, other notes", "One more note", each with two small keyboards (the card figure `keys`).
  A minor blues is written later and labeled as one. His ear on Tutwiler: not yet.

## How to add a line

Date, his words in quotes, what it meant for the music, what changed (the build number). If it
moved a number, change the sheet it lives in first and point at it from here.

- **2026-12-11, your keys: a honky-tonk (0.1 (153)).** "give me an alt piano - a sick old school one
  that sounds a little detuned (A LITTLE)". Built from our own upright samples with each note's
  strings a few cents apart (`scripts/honky.py`: 4 to 7 sharp, 2 to 5 flat, per note), a fourth
  option under Your instrument. His reaction to the amount is not in yet.
