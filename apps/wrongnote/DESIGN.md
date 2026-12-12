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

## Takt's look (`Skin.takt`, the default since 2026-12-12)

Bart: "i don't love the themes we have. make one that has font and other aesthetic choices like dark
mode on the TAKT app." Settings → Display → Look, first of four (Takt, Back Room, Juke Joint, Bare
Bulb); a new install opens in it. Stored as `skin` = `takt` in the app's defaults; `-skin takt` on the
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

## The icon

`branding/icon.py` writes the Back Room icon from the page's own geometry (`art.tsx`,
`BackRoomIcon`) as `branding/icon.svg` and renders every size into the asset catalog.
