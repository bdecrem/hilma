# Wrong Note: how it looks

The brand is **Back Room**, chosen on ola.cx/design/wrong-note: a dark blue room, brass, old ivory,
one key knocked out of line and lit blue. The landing page and the app icon are the brand at its
cleanest. The app has one look, **Handbill** (below): the landing page's look, in two modes, Dark
(the poster at night, the room at 2 a.m.) and Light (the same poster on its paper in daylight).

Every choice below answers one of three questions for the player: what is this, where am I in the
music, what do I press. `docs/no-ai-slop-design.md` applies to every screen.

## Colour (`WrongNote/Design/Palette.swift`)

Two modes, Settings → Display → Mode: **Dark** or **Light**. Stored as `mode` = `dark` | `light` in
the app's defaults (`-mode light` on the command line for screenshots); a new install opens in Dark.
The switch redraws the window at once (`WrongNoteApp` rebuilds the view tree on a new mode and sets
the system controls' colour scheme to match), nothing to relaunch.

| Token | Dark | Light | Used for |
|---|---|---|---|
| `ground` | `#0A0B11` | `#E8E0CA` | the room; in Light the sheet, a bone stock |
| `panel` | `#13141D` | `#F1EBDA` | a surface on it; in Light a fresher sheet pasted over |
| `line` | `#2A2B38` | `#C4B89D` | rules, bar lines, borders |
| `text` | `#E4DDCB` | `#1A1612` | words: ivory, or the song covers' warm black ink |
| `muted` | `#8A8C9E` | `#655C4C` | smaller words: smoke, or the ink run thin |
| `signal` | `#C9A45C` | `#7E5B1A` | brass: what you can press, what is chosen, what is done |
| `cue` | `#4A74FF` | `#2E52D0` | blue: where the music is now, and the ghost keys |
| `cueWash` | `cue` at 13% | `#C9D3EE` | the lit bar on the chart |
| `mastery` | `#E9CD8A` | `#7C5A0C` | a level mastered, the brass polished |
| `good` / `bad` | `#4FBF7A` / `#E0533F` | `#2A6E42` / `#B3361F` | a key you played right / wrong, and nothing else |
| `warn` | `#D9A441` | `#95520F` | early or late on the timing needle |
| `rail` | `#9C7C40` | `#9C7C40` | the brass rule in a header and over the keys, unpolished |
| `lane` | `#0E0F17` | `#DFD6BF` | a black key's lane in the roll |
| `ivory` | `#D8D1BE` | `#1A1612` | white keys in Dark, and the roll's notes still ahead |
| `whiteKey` / `keyEdge` | `ivory` / ground at 55% | `#F4EFE2` / `#A2967C` | the white keys at rest |
| `ebony` | `#07080E` | `#1C1915` | the black keys |
| `blackKey` | `#07080E` | `#F3EDDF` | words and marks on a filled spot (a button, a key you played, a finger down) |
| `onCue` | `text` | `#F3EDDF` | a finger number on the note sounding |

Brass and blue never swap jobs. Brass is a thing you act on or have finished. Blue is time: the
current bar, the line across the chart, the note sounding, the key that comes next. Green and red
appear only on keys you played and on a note you missed.

**Why Light looks the way it does** (2026-12-13, Bart: "get rid of all themes except Handbill, but
offer light and dark modes for that"). It is not the dark one inverted: it is the poster in daylight.
The paper is a bone stock, darker and warmer than a screen's white, with the covers' ink for words;
the night's two lights become two inks. The brass that reads on the dark (`#C9A45C`, 1.8:1 on the
paper) is printed as a deep brass, and the blue light as a printer's blue, both dark enough to set
type in. Every word colour is at least 4.5:1 on the paper (text 13.7, muted 5.0, signal 4.7, cue
4.9, bad 4.6, good 4.7, mastery 4.8, warn 4.6). A filled spot carries its words dropped out to the
paper (`blackKey`), the way a printer reverses type out of a solid, so a button or a key you played
reads 5:1 or better either way. The piano is the piano, not the print: its rail is the same brass in
both modes, its ivories a little whiter than the sheet and edged so they read as keys, its black keys
ink. The lit bar is a flat pale blue, because a thin blue laid over the warm sheet only turns it grey.
The roll's notes still ahead are printed in the ink, the loudest thing in the strip as the ivory
ones are on the dark.

## Type (`Typography.swift`, fonts bundled in `WrongNote/Fonts`, OFL, the marker Apache 2.0)

- **Caprasimo**: the title. A screen's name and the name of what you play, set big, printed short of
  ink (see Handbill below).
- **Barlow Condensed** (Medium, SemiBold, Bold): the sign painter. Chord names, numbers, labels
  (uppercase, tracked), body text, buttons.
- **IM Fell English italic** (`Font.voice`): the room's voice, for the name of what you play when
  it is set small (under 26 pt).
- **Permanent Marker**: the names on the masking tape on the Cs. **Anton** and **Alfa Slab One**:
  the wood type on the song covers.

## Grit

- Film grain over everything (`Grain` in `Motifs.swift`): 4.5% in Dark, 4% in Light (its dark specks
  show on paper where its light ones show on the dark), no hit testing.
- The corners a little dark: black at 22% in Dark, a handled sheet's brown (`#5A4426`) at 15% in Light.
- Square corners, radius 2. The one rounded shape is the lit bar on the chart (radius 5), from the spec.
- Lists are ruled lines like a set list, not cards.
- No gradients, glows or shadows in the app beyond the corners. The icon keeps its glow; the app's
  blue is flat light.

## The play screen (`Game/PlayChart.swift`, `Lesson/Player+Chart.swift`)

From the "Play screen UI" section of `public/design/wrong-note/curriculum.md`. Lessons and songs draw
the same `ChartView` from a `PlayChart` built each frame.

1. **The chord chart.** One box per bar, four bars a row, and it never moves. The current bar is lit
   blue. Under each chord name is its rhythm: a dot per hit, a pill for a chord you play once and
   hold. Dots turn blue as the beat reaches them and brass once the bar is past. A bar whose first
   chord came early, late or not at all says so in red in its corner.
2. **The melody.** A strip under the chart, drawn like a piano roll: the four bars of the current
   row, left to right, a lane per key, key names in the gutter. A note is ivory before the line
   reaches it, blue while it sounds, grey after, red if you missed it. No notes fall.
3. **Both at once.** One blue line runs through the current chord row, dashed across the gap, and
   through the strip. With a melody on screen the chord rows shrink and the other rows dim.
4. **Ghost keys.** The keyboard at the bottom has ivory and black keys under a brass rail. The key
   that comes next glows faint blue, stronger when it is due. A right key goes green, a wrong one
   red. Settings → Display → Ghost keys: Off, When I hesitate (0.8 s with the due key unplayed), Always.

Not built: the swap from the strip to a treble staff around month 4.

## Looks removed (2026-12-13)

Takt, Back Room, Juke Joint and Bare Bulb were the other four looks in Settings → Display → Look
(2026-12-12). Bart: "get rid of all themes except Handbill, but offer light and dark modes for that".
They are gone from the code with their colours, Takt's system type and corners, and Juke Joint's dust
and scratches; the old `skin` default is no longer read, so whatever look was stored opens as Handbill.
Their story is in git history before this date.

## Song covers (`Menu/SongCover.swift`, since 2026-12-12)

Bart: "make them feel much more like old school blues". Each song family's cover is a small
letterpress handbill, the kind a job printer ran off for a Saturday dance and somebody nailed to a
juke joint wall: one sheet of aged colored stock, one black ink, wood type (Anton, a condensed
gothic, and Alfa Slab One), and a printer's cut, a one-ink woodcut of a place or an object. It is
printed imperfectly (the form a hair off square, starved ink, salt, a mottled sheet darker at the
edges), seeded from the song's name. A version (Short, Groove, Chords,
Boogie, II) is its family's bill with a strip of bone stock pasted across the foot; a mod's strip
says "MOD 01", or "SHORT · MOD 01" when the base is a version and it still sets at 72 pt. The two
record songs keep their 78s.

Each family has its own stock and one layout from a small set: the cut over the title, under it or
between two lines; the title in gothic or slab, plain or reversed out of a black band; and at most a
rule, a star between rules, or a small italic line (Fell, dropped at 72 pt and under a strip).

| Family (`meta.art`) | Song | Stock | Layout | Cut |
|---|---|---|---|---|
| river | Slow Burn | brick `#8E4A36` | cut, gothic, small line | the river at night, the moon left as stock |
| el | Lake Street | mustard `#A5843A` | gothic, cut | the elevated trestle and a train |
| lantern | Blue Lantern | green slate `#6F7F7E` | slab, cut, gothic | a lit brakeman's lantern in the night |
| rails | Tutwiler | kraft `#9A7F5E` | gothic in a band, cut | rails to a depot and a water tower |
| road | Roosevelt Road | blue grey `#6C7884` | cut, rule, slab in two lines | a street lamp, trolley wires, a row of shops |
| stoptime | Maxwell Street | newsprint grey `#8B867A` | slab in two lines, star, cut | an awning and a pushcart |
| crossroads | Dockery | olive `#7B7746` | cut, gothic in a band | a dirt crossroads, a signpost, cotton |
| triplets | Friars Point | dusty rose `#9A6762` | cut, star, gothic, small line | a sternwheeler at the landing |
| amp | Halsted | bottle green `#66785A` | slab, rule, cut, small line | a small tube amp |
| duo | McLemore | manila `#B09C73` | star, gothic, cut | an upright piano, a guitar against it |
| boots | Pearl Street | saddle `#8C6744` | slab in two lines, cut, small line | a pair of boots |
| boogie | Boogie Shoes | faded orange `#AC6A3C` | gothic, cut, gothic | a pair of two-tone shoes |

A new family gets a cover in three steps. Add its picture to `CUTS` in `scripts/covers.mjs` (the
house style is in the script; a scene fills the frame, an object stands on the paper with
`trim: true`), run `(set -a; source ../../.env.local; set +a; node scripts/covers.mjs <family>)`
from this folder (it keeps the raw picture in `branding/covers/` and writes the mask to
`Assets.xcassets/Covers/cut-<family>`; `--mask` remakes masks without the API). Then add a bill to
`CoverBill.bills`. A family without a bill prints its title on warm grey with no cut. Look with
`-Route covers` (every song at 192, 96 and 72 pt, two sample mods at the end), or headless with
`OFFSCREEN=1 FULL=1 scripts/shot.sh covers-all -Route covers -ShotSize 1148x2090`.

Ruled out: people and faces (the race-record ads of the period drew caricatures), text in the
picture, sunburst rays, neon, flames, vintage badges, distressed-stamp clip art, the craft-beer
look, and fine grey line work, which dies at 72 pt. The river, the lantern, the road, the market and
the steamboat were each made a second time as bolder shapes for that reason.

## The icon

`branding/icon.py` writes the Back Room icon from the page's own geometry (`art.tsx`,
`BackRoomIcon`) as `branding/icon.svg` and renders every size into the asset catalog.

## The hand (2026-12-13, in the app)

Bart called the old Hand picker (Kontur, Linie, Skizze, Automat, Greif, Schaltplan, Bauhaus in
`Lesson/Hands.swift`) terrible. A brush-ink and a woodcut hand followed and he turned both down
("those give me the ick ... they should be gracious piano fingers in simple smooth curves"). What
stands is `src/lib/wrongnote/hand.ts` (`handSvg`): one smooth cream line, no nails, folds or texture,
the curve passing through a few points per finger. Its first version had long, even fingers and he
said it had "alien vibes", so it is drawn to a real hand's proportions: a wide palm, the middle
finger about as long as the palm, the little finger about two thirds of it, fingers of slightly
different widths close together at the base, tips on a soft arc, a faint swell at the middle
knuckle, and a shorter thumb growing from the low, fleshy side of the palm. Same 240 by 200 box as
`Hands.swift`, but the thumb pivot moved to (97,170), resting at -31° and tucked at +40°. A finger down is filled brass (`signal`), the next one is
outlined blue (`cue`), a tucked thumb is a dashed thumb under the palm, the left hand is the right one
mirrored with upright numbers, and `small` thickens the line for 64 to 120 px.
`scripts/wrongnote/hand-export.ts` writes the 26 files to `branding/hand/` and
`public/design/wrong-note/hand/`; the designs page shows it at ola.cx/design/wrong-note#hand. In the
app it is `Lesson/PianoHand.swift`, a point-for-point port drawn in the mode's colours (Canvas), and
the only hand `HandView` draws; the heavier line switches on when the hand is drawn under 130 pt
wide. The seven old styles and the Hand picker in Settings are gone (2026-12-13, Bart: "get rid of
all the hand animations in Settings EXCEPT Wrong Note"); a stored choice of one is no longer read.

## Handbill, the one look (2026-12-13)

The landing page's look (ola.cx/design/wrong-note/landing?alt=7) in the app: the Back Room's colours,
Caprasimo for the headline, and grit that is not specks (Bart: every agent adds specks when asked for
grit; that is not it). It was the fifth of five looks for a morning; since the same day it is the only
one, in Dark and Light (`Skin.dark`, `Skin.light`, the colours above). Everything below holds in both.

- **Caprasimo only on titles.** It has one weight, a heavy one. At title size (a screen's name, a
  lesson's or song's name, 26 pt and up) that weight is what makes it a headline; under that its
  counters fill in, so labels, numbers, chord names and small names stay Barlow and Fell. Titles go
  through `screenTitle(_:)` and `voice(_:)`, at 0.8 and 0.82 of
  the asked size (it sets much bigger than Barlow). Never in capitals: Caprasimo in caps shouts, and
  the landing page sets it in sentence case, so `screenTitle` overrides a call site's uppercase.
- **The type is printed short of ink** (`inkWorn(size:)`, `Design/InkWear.metal`), the landing
  page's headline filter (`InkFilter` in `gritty.tsx`) made for the app. Two things, both soft: the
  edge is read a fraction of a point off true along a smooth noise (a move, so the edge keeps its
  antialiased pixel), and the whole letter goes 0 to 26% transparent in patches about a third of a
  letter wide, so the ground comes through where the ink ran thin: the dark room at night, the
  paper by day, which is how starved ink looks on a real sheet. Both scale with the type's
  size. Only on the titles. The first version (2026-12-13) cut the edge at a threshold and wobbled
  it at the size of a pixel; Bart: "pixelated ... silly / tacky ... amateur" beside the landing
  page. The rule it broke: wear on type is tone and a soft edge, never a hard cut, and nothing
  about it may be the size of a pixel. Judge it on a full-resolution window capture, title
  cropped, beside the landing page.
- **The keys of an old upright** (`KeyWear` in `KeyboardStrip.swift`): no two ivories alike, grime at
  the back by the fallboard, the black keys rubbed lighter at the front, E4 chipped to the wood, F4
  gone dull, and masking tape on each C with its name in Permanent Marker.
- **The rail tarnished in patches** (`Tarnish`), over the keys and under the screen names.
- No dust, scratches or stains; a little grain, the corners a little dark (see Grit).
  Small to medium, never loud (Bart, on the landing page: "too loud ... I want small to medium").

Building the shader needs Xcode's Metal toolchain (`xcodebuild -downloadComponent MetalToolchain`).
