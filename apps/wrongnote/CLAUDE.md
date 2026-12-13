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
(a song, played), `-Offline 1` (no account calls).
`-Route covers` shows every song's cover at 192, 96 and 72 pt (debug builds; `DESIGN.md`, "Song covers").
`OFFSCREEN=1 scripts/shot.sh <name> -Route stage|covers [-ShotSize WxH]` has the app draw the screen
itself and quit, which works while the Mac is locked (`FULL=1` keeps the 2x picture).

Bundle `com.bartdecrem.WrongNote`, version 0.1 (1). The samples are Takt's, by reference
(`../takt/Takt/Sounds` in `project.yml`), not copied.

## The lesson path

`scripts/path.py` writes it from Takt's lessons, word for word (no lesson text was written for
Wrong Note): `Content/path.json` (the eleven lessons of months 1 to 3 from curriculum.md),
`lesson-W*.json`, and `plan-wrongnote.json` (the map: stop n is cleared by lesson n's songs).

| Lesson | From Takt | State |
|---|---|---|
| Warm-up (W0) | scales S1: up and down, the left hand, the blues scale | plays |
| 1 12-bar in C (W1) | Tutwiler lessons 1 to 3 and the triads song | plays |
| 2 Make it bluesy (W2) | the 7 chords, sevenths, the comp song | plays |
| 3 Boogie left hand (W3) | the boogie and its song | plays |
| 4 Right hand melody (W4) | five notes, the blue note, the melody song, a jam | plays |
| 5 Licks, 6 Turnarounds and endings, 7-8 The routine in F | nothing in Takt | not written, shown as such |
| 9-10 The routine in G (W9) | Slow Burn | plays |
| 11 Minor blues in A (W11) | Roosevelt Road | plays |

Any new lesson text goes through an Opus agent (the EXPLAINING rule) and the `takt-chart` skill.

## Cut from Takt, and what is only hidden

Deleted: the electronic songs, map and pictures; Takt's own lesson and plan files.
Hidden, code still compiled in: the vibe switch (`Vibe.current` is always blues), the paper theme,
Ask the teacher, Call, Jam and Agent mode on the song cards, the highway / staff switch in a song,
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
