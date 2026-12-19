# Wrong Note

A fork of Takt (`apps/takt/`), started 2026-12-12: blues piano only, a new name and look, one
numbered lesson path, a play screen with a chord chart and a piano roll in place of falling notes.
Tabs: Lessons, Songs, Map. Spec: https://ola.cx/design/wrong-note (`src/app/design/wrong-note/`,
`public/design/wrong-note/curriculum.md`). The look: `DESIGN.md`, read it before changing a screen.

The engine is Takt's (band, MIDI, `Player`, `LessonEngine`, `GameEngine`, scoring, progress, map,
streak). `apps/takt/CLAUDE.md` explains all of it and still applies.

## Build and look

```bash
scripts/build.sh                       # xcodegen + the Mac build (ad-hoc signed), prints errors or BUILD SUCCEEDED
scripts/shot.sh <name> [launch args]   # one screenshot → build/shots/<name>.png (WAIT=<seconds> to let it play)
pkill -x "Wrong Note"; rm -rf ~/Applications/"Wrong Note.app"; cp -R "build/dd/Build/Products/Debug-maccatalyst/Wrong Note.app" ~/Applications/
```

Launch args that open a screen (Takt's debug hooks, all still there):
`-Route lessons|stage|map`, `-Module W1` (a lesson's page), `-Module W4 -Route lesson -Step 2 -Autoplay perfect -TestBegin 1`
(a step, played), `-Route game -Song song-slow-burn -Part melody -Difficulty medium -Autoplay sloppy`
(a song, played), `-Offline 1` (no account calls), `-mode light` or `-mode dark` (the look's two
modes; Settings → Display → Mode sets it for good, `DESIGN.md`).
`-Route covers` shows every song's cover at 192, 96 and 72 pt (debug builds; `DESIGN.md`, "Song covers").
`OFFSCREEN=1 scripts/shot.sh <name> -Route stage|covers [-ShotSize WxH]` has the app draw the screen
itself and quit, which works while the Mac is locked (`FULL=1` keeps the 2x picture).

Bundle `com.bartdecrem.WrongNote`, version 0.1 (1). The samples are Takt's, by reference
(`../takt/Takt/Sounds` in `project.yml`), not copied.

## The lesson path

`scripts/path.py` writes it: `Content/path.json` (the eleven lessons of months 1 to 3 from
curriculum.md), `lesson-W*.json`, and `plan-wrongnote.json` (the map: stop 1, Dockery Farms, is
lessons 1 and 2 together, Bart 2026-12-13, cleared when every part of both is done, their songs
not needed, Bart 2026-12-16: goal kind `lesson` in `LearningPlan`; from there a stop is the next
lesson's songs). Lessons 1, 9-10, 11 and the warm-up are Takt's, word for word, except their first two parts (Find it, 2026-12-13). **Lessons 2, 3 and 4 are
Wrong Note's own since 2026-12-13** (Bart: "never 4 left-hand fingers" for the 7 chords, with his
teacher's plan): their notes and fingers are in `path.py`, their words in `scripts/path-text.json`
(written by an Opus agent). They are the first steps for both hands: a step with `hand: "both"`
names a hand on every pattern note, its intro draws the two hands, and the keyboard under the
chart widens to reach the left hand's low roots (F2, G2).

| Lesson | What it is | State |
|---|---|---|
| Warm-up (W0) | Takt's scales S1: up and down, the left hand, the blues scale | plays |
| 1 12-bar in C (W1) | Takt's Tutwiler lessons 1 to 3 and the triads song; since 2026-12-13 part 1 is Find the chords (C, F, G bar by bar, left hand 5 3 1, no band) in place of the form, chords and kind cards, part 2 the chord on the 1 then every beat, part 3 up to speed, the hands over the bars in parts 2 and 3. Still three parts, so a finished record stays finished | plays |
| 2 Make it bluesy (W2) | three parts since 2026-12-13. Part 1, Find the 7 chords, is one card and nothing else, so it can be played again from the lesson's page (Bart: "once i did it once i could not get it again - it should be a separate step in the UI that i can repeat"): a picture of both hands over a keyboard that waits, shows the bar's chord, the player plays it (keys go green, a wrong key red), lets go, and the hands slide to the next, through all twelve bars; no band; after the twelfth (or Continue) the part is complete (`LessonEngine.continueCard` ends a lesson whose last step is a card). card figure `find` (`HandsFigure`, below; the 7-chord-only drawings `SevensFigure` / `SevensArt` it started as were retired 2026-12-13 once the general hand drew them as well); try it with `-TestChords "48+64+67+70,41+63+65+69" [-TestChordHold 1]`. Part 2, Play with the band: C7 F7 G7 split between the hands (left pinky on the root, right 1 2 4), held, clean at 60, then 70, then 80 (a ramp with `through`: the top tempo is played clean too; Bart: "you need to get to 80 to complete that part, not 60 ... you beat 60, then 70, then 80"), with the same picture above the twelve bars following the band (`figure: "hands"` on a play step; the next bar's keys get their blue marks on beat 4). Part 3: root on the 1 and chord on the 2 and 4 up to 84. Song `song-tutwiler-sevens` (`tutwiler.py --sevens`), after part 3 | plays |
| 3 Right hand melody (W4) | seven parts since 2026-12-13: Find the five notes (key by key up and back), Five notes with the band, Find the blue note, The blue note with the band, then the song and the jam, Find the two notes (the left hand's root and seventh bar by bar), Two notes for a chord (hands over the bars), Both hands. The Find parts replace Takt's two keys cards and the shell card | plays |
| 4 Boogie left hand (W3) | pinky and thumb only, four parts since 2026-12-13: Find the rock (one bar each of C, F, G: 5th then 6th), The rock (at 72, swung at 60), Find the walk up (5th, 6th, 7th, 6th), Up to the B♭ (72 and 84); the hands over the bars on every band step; song `song-tutwiler-boogie` (`tutwiler.py --boogie --wrongnote`: low roots, thumb on top) after part 4 | plays |
| 5 Licks, 6 Turnarounds and endings, 7-8 The routine in F | nothing written | not written, shown as such |
| 9-10 The routine in G (W9) | Takt's Slow Burn; part 1 Find the chords and part 2 with the band as in lesson 1, the hands over the bars on the chord steps | plays |
| 11 Minor blues in A (W11) | Takt's Roosevelt Road; part 1 Find the chords and part 2 with the band as in lesson 1, the hands over the bars on the chord steps | plays |

Lesson 3 is file W4 and lesson 4 is file W3: the order changed on 2026-12-13 and the files kept
their names so nobody's record moved.

Any new lesson text goes through an Opus agent (the EXPLAINING rule) and the `takt-chart` skill.

## The hands picture: Find it, and hands over the bars (2026-12-13)

Bart: "the hand with animations panels + showing the finger positions above the 12 bars - much
much better than what we did before, so update the app throughout to reflect this".
`HandsFigure.swift` draws any shape the lessons teach: one hand or both, chords, two-note shapes,
single notes. `HandPose` poses `PianoHand` so each used fingertip lands on its key (the hand rises
when a thumb or pinky is on a black key, the fingers lean the rest of the way, the ones between
follow) and slides between shapes. Two ways a lesson asks for it, both in `path.py`:

- **Find it**: `find(code, id, pattern, hand=…, sevens=…, cycle=…)`, a card with figure `find`
  and its own pattern, alone in its part so it can be played again from the lesson's page. No
  band. It waits for each shape (`HandWalk.played`: every key of the shape held in any octave,
  nothing else, the shape's lowest key lowest), ticks a square, marks the next shape, and moves on
  when the hands lift; after the last the part is complete. Without `cycle` the pattern is walked
  bar by bar through the form; with one, once through (a run up and back, `cycle: 12` with notes
  only in some bars for one bar of each chord). Try it with `-TestChords` (a group of one key is a
  single note).
- **Hands over the bars**: `figure='hands'` on a play or ramp step with chords (not on melody or
  scale steps: the strip and the keyboard already carry the fingers there). `PlayChart.hands`
  carries the walk (`Player+Hands.swift`); the picture follows the transport a beat at a time.

A lit black key stays a black key (Bart, 2026-12-14: in the same green as a white key it was
"hard to tell what key to press"): in this picture and on the bottom keyboard a black key keeps
its ebony and its edge, and the color (to press, right, wrong) sits on it at `Palette.onEbony`,
darker and greyer than on a white key.

A song's chord part gets the same hands over its bars on the play screen when every shape in the
bars on screen fits a hand (`Player.songHands`: a finger on every key, an octave at most a hand,
fingers in order); otherwise the chart is drawn alone. Held in practice, the hands sit on the
shape of the bar the rail is on.

On the map, a song goal has a third button beside Play the song and Practice: the Find it part
its lesson teaches its shapes in (`AppModel.findPart`: the last Find part before the song whose
walk matches the part, chords or single notes), titled as that part ("Find the 7 chords", "Find
the walk up"). Leaving it goes back to the map. Look at it with `-Route map -Venue 3 -Goal
tutwiler-boogie -GoalFind 1`.

## The strip scrolls, and a step ends with its chorus (2026-12-16)

Bart, in Right hand melody: the strip under the chord rows showed the four bars of the row being
played and nothing of bar 5 ("this makes the app basically unuseable ... THINK LIKE A UX
designer"), in songs and in the scale steps alike. Now (`PlayChart`, `Player+Chart.swift`) the
strip scrolls: its line stands one bar in from the left, the bar just played behind it and three
bars ahead, each bar's chord in the strip's top lane, across a song's section ends and round a
lesson's chorus. Through the count-in it is already moving (2026-12-18, Bart: "at least TWO
quarter note of the scroll bar moving before i have to hit a note"): the first bar comes in from a
bar away, so the first note meets the line on the downbeat after four beats of travel; not looked
at on screen yet (he was playing). The chord rows above do not move; their own line still walks the row. The lanes
and their names are the still layer; the notes, the grid and the line are drawn every frame.

A play step judged run by run (a `cycle`: Five notes, The blue note, Both hands) used to pass
on its second clean run and show Lesson complete in the middle of the chorus, the band and the
notes still going. It now plays the chorus to its end first (`LessonEngine.handOverAt`), or hands
over at once if the band is stopped. Find it cards: the way out is a quiet Skip, not a yellow
Continue (that read as the way in and ended the part), and a wrong key pressed beside a held
shape no longer counts as letting go of it (it moved the walk on, and on the last shape ended
the part).

Checks: `-Autoplay perfect -Gated 1 -TestBegin 1` plays a step the way the app runs it (autoplay
alone is ungated: steps hand over by themselves), with `-SnapshotAt "name:tick,…" -SnapshotDir
<the app container's tmp>` for pictures (12 ticks a beat); the offscreen picture draws a scroll
view blank and cannot show a Find walk's place (it lives in the view).

The teacher's idea after an improv ("your version", `Improv.versionStep`) is drawn the same way
since 2026-12-18: the chart and the strip (Bart: it was "in the OLD layout from Takt, guitar hero
style ... it should show the melody in the new way we use throughout"). `LessonState.highway` is
always false now; the falling-notes view (`VersionHighway`) is still compiled in, unused. Not
looked at on screen yet (he was playing).

## A lesson's song: one way to play it (2026-12-15)

There is no Practice / For the A switch any more (Bart played two A runs on its Practice side,
got "Go for the A" twice and took it for a glitch; asked to think like a UX designer, the Opus
answer was: drop the switch, keep practice-then-test on the result card; he said "do it"). Under
the title: "An A at 84bpm passes the song" (the song's tempo; Bart, 2026-12-18: on screen the tempo is named in bpm, never "full speed"). A run that stays at the song's tempo or over all
the way counts and goes on the board, Flex on or off; the knob goes to 125% (Bart: "if i play in
Flex, or at a higher tempo then required, and pass the % required, i still pass, right?"). Flex
(the pill by the knob) opens on for a goal song not passed yet, unless the player turned it off
on one (`flexPractice`), and off for a passed one; it does nothing over full speed. A run the band
was slowed in (Flex or the knob) is practice: the result card says how far down it went and its
first button is Play at full speed (`Player.playFullSpeed`: Flex off, the knob back to 100%).
Bars on their own: Practice, held at a bar with the scrubber. Look with `-Route map -Venue 1
-Goal tutwiler-sevens -Autoplay perfect|sloppy` (`WAIT=158`, longer when Flex slows it).

## Cut from Takt, and what is only hidden

Deleted: the electronic songs, map and pictures; Takt's own lesson and plan files.
Hidden, code still compiled in: the vibe switch (`Vibe.current` is always blues), Ask the teacher, Call, Jam and Agent mode on the song cards, the highway / staff switch in a song,
the count-in launch. The electronic rack and its samples are still in the build (240 MB app).

## Not done

- Lessons 5, 6 and 7-8, and months 4 to 12 (curriculum.md still lists house, electronic and a DAW
  there, which a blues-only app cannot teach; waiting on a rewrite).
- The treble staff in place of the strip (month 4).
- The server is Takt's: accounts and progress go to `/api/takt/*` (a new install gets its own guest
  account). The daily text says Wrong Note since 2026-12-12: the server recognizes the app by its
  default User-Agent (`Wrong%20Note/1 CFNetwork/…`) and stores it in `takt_users.app`, so an account
  last synced from Wrong Note gets "Wrong Note: you're on a N-day streak…" and "Wrong Note code: 1234"
  (see "Daily text" in `apps/takt/CLAUDE.md`).
- `-LessonCheck` and the scripts in `apps/takt/scripts` name Takt's lessons and are not adapted.
- iPhone: compiles in principle, never built or looked at. No TestFlight record.
- The map stops being playable after stop 4 until lessons 5 to 8 exist.
