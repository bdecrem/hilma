# Wrong Note: how it looks

The brand is **Back Room**, chosen on ola.cx/design/wrong-note: a dark blue room, brass, old ivory,
one key knocked out of line and lit blue. The landing page and the app icon are the brand at its
cleanest. The app is the same room at 2 a.m.: darker, flatter, worn. Takt's dark blues theme was the
starting point for that.

Every choice below answers one of three questions for the player: what is this, where am I in the
music, what do I press. `docs/no-ai-slop-design.md` applies to every screen.

## Colour (`WrongNote/Design/Palette.swift`)

Dark only. There is no light theme and no theme switch.

| Token | Hex | Used for |
|---|---|---|
| `ground` | `#0A0B11` | the room |
| `panel` | `#13141D` | a surface on it |
| `line` | `#2A2B38` | rules, bar lines, borders |
| `text` | `#E4DDCB` | words, in ivory |
| `muted` | `#8A8C9E` | smaller words |
| `signal` | `#C9A45C` | brass: what you can press, what is chosen, what is done |
| `cue` | `#4A74FF` | blue light: where the music is now, and the ghost keys |
| `good` / `bad` | `#4FBF7A` / `#E0533F` | a key you played right / wrong, and nothing else |
| `rail` | `#9C7C40` | the brass rule in a header and over the keys, unpolished |
| `ivory` / `blackKey` | `#D8D1BE` / `#07080E` | the piano's keys |

Brass and blue never swap jobs. Brass is a thing you act on or have finished. Blue is time: the
current bar, the line across the chart, the note sounding, the key that comes next. Green and red
appear only on keys you played and on a note you missed.

## Type (`Typography.swift`, fonts bundled in `WrongNote/Fonts`, both OFL)

- **Barlow Condensed** (Medium, SemiBold, Bold): the sign painter. Screen titles, chord names, labels
  (uppercase, tracked), body text, buttons.
- **IM Fell English italic** (`Font.voice`): the room's voice. Only for the name of the thing you are
  playing: a lesson's title, a song's title. Nothing else, so it stays a name and not decoration.

## Grit

- Film grain over everything (`Grain` in `Motifs.swift`): 5.5% overlay, no hit testing.
- Square corners, radius 2. The one rounded shape is the lit bar on the chart (radius 5), from the spec.
- Lists are ruled lines like a set list, not cards.
- No gradients, glows or shadows in the app. The icon keeps its glow; the app's blue is flat light.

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

## Takt's look (`Skin.takt`)

Bart: "i don't love the themes we have. make one that has font and other aesthetic choices like dark
mode on the TAKT app." Settings → Display → Look, first of four (Takt, Back Room, Juke Joint, Bare
Bulb). It was the default for a few hours on 2026-12-12; Bart found it "a little off" and went back
to Juke Joint, which is what a new install opens in now (`Skin.fallback`). Stored as `skin` = `takt` in the app's defaults; `-skin takt` on the
command line. It is Takt's dark theme with the Blues vibe (Takt's default vibe, and Wrong Note is blues
only), read from `apps/takt/Takt/Design/`, on Wrong Note's own screens:

- **Colors** (Takt's dark Blues pairs): ground `#100E0B`, panel `#1C1813`, line `#322B21`, text
  `#F3E9D6`, muted `#A69B86`, signal `#F2811F` (amber), cue `#8DA9D6` (denim), mastery `#D9A35E`,
  good / warn / bad `#4ADE80` / `#FACC15` / `#F87171`, black keys `#0D0D0D`. The roles stay Wrong Note's.
- **Type**, all system fonts as in Takt: display SF Pro compressed heavy (titles in capitals, the
  word mark at 52, the name of what you play capped at 44), labels American Typewriter (a point over
  the size, 9% tracking), body New York (the system serif), finger numbers SF Rounded bold.
- **Drawn**: Takt's corners (8 on a card, 6 on a control, `Radius`), five hairlines for the staff
  beside a screen's name, no rail over the keys, a keyboard of dark keys (white keys `panel` with
  `line` edges, as in Takt), the roll's notes ahead in Takt's ink, no grain.

The other three looks are as they were; `Skin.typeface`, `Skin.rails`, `Radius` and the optional
key colors in `Skin.Colors` are where a look differs beyond its colors.

## Song covers (`Menu/SongCover.swift`, since 2026-12-12)

Bart: "make them feel much more like old school blues". Each song family's cover is a small
letterpress handbill, the kind a job printer ran off for a Saturday dance and somebody nailed to a
juke joint wall: one sheet of aged colored stock, one black ink, wood type (Anton, a condensed
gothic, and Alfa Slab One), and a printer's cut, a one-ink woodcut of a place or an object. It is
printed imperfectly (the form a hair off square, starved ink, salt, a mottled sheet darker at the
edges), seeded from the song's name, and heavier in the worn looks. A version (Short, Groove, Chords,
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
`OFFSCREEN=1 FULL=1 scripts/shot.sh covers-all-juke -Route covers -skin juke -ShotSize 1148x2090`.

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
app it is `Lesson/PianoHand.swift`, a point-for-point port drawn in the skin's colours (Canvas), and
the only hand `HandView` draws; the heavier line switches on when the hand is drawn under 130 pt
wide. The seven old styles and the Hand picker in Settings are gone (2026-12-13, Bart: "get rid of
all the hand animations in Settings EXCEPT Wrong Note"); a stored choice of one is no longer read.

## Handbill (`Skin.handbill`, 2026-12-13, not the default)

The landing page's look (ola.cx/design/wrong-note/landing?alt=7) in the app: the Back Room's colours,
Caprasimo for the headline, and grit that is not specks (Bart: every agent adds specks when asked for
grit; that is not it). Settings → Display → Look, fifth; `-skin handbill`.

- **Caprasimo only on titles.** It has one weight, a heavy one. At title size (a screen's name, a
  lesson's or song's name, 26 pt and up) that weight is what makes it a headline; under that its
  counters fill in, so labels, numbers, chord names and small names stay Barlow and Fell. Titles go
  through `screenTitle(_:)` (Barlow `display` in the other skins) and `voice(_:)`, at 0.8 and 0.82 of
  the asked size (it sets much bigger than Barlow). Never in capitals: Caprasimo in caps shouts, and
  the landing page sets it in sentence case, so `screenTitle` overrides a call site's uppercase.
- **The type is printed short of ink** (`inkWorn(size:)`, `Design/InkWear.metal`), the landing
  page's headline filter (`InkFilter` in `gritty.tsx`) made for the app. Two things, both soft: the
  edge is read a fraction of a point off true along a smooth noise (a move, so the edge keeps its
  antialiased pixel), and the whole letter goes 0 to 26% transparent in patches about a third of a
  letter wide, so the dark ground comes through where the ink ran thin. Both scale with the type's
  size. Only on the titles. The first version (2026-12-13) cut the edge at a threshold and wobbled
  it at the size of a pixel; Bart: "pixelated ... silly / tacky ... amateur" beside the landing
  page. The rule it broke: wear on type is tone and a soft edge, never a hard cut, and nothing
  about it may be the size of a pixel. Judge it on a full-resolution window capture, title
  cropped, beside the landing page.
- **The keys of an old upright** (`KeyWear` in `KeyboardStrip.swift`): no two ivories alike, grime at
  the back by the fallboard, the black keys rubbed lighter at the front, E4 chipped to the wood, F4
  gone dull, and masking tape on each C with its name in Permanent Marker.
- **The rail tarnished in patches** (`Tarnish`), over the keys and under the screen names.
- No dust, scratches or stains; grain a touch over the Back Room's, the corners a little dark.
  Small to medium, never loud (Bart, on the landing page: "too loud ... I want small to medium").

Building the shader needs Xcode's Metal toolchain (`xcodebuild -downloadComponent MetalToolchain`).
