# Wrong Note hand

A piano player's hand for Wrong Note in the Back Room look: one smooth cream line on dark, drawn to a
real hand's proportions. 26 SVG files, one per state. Generated, do not edit by hand:
the source is `src/lib/wrongnote/hand.ts` (`handSvg(options)`) and
`node --experimental-strip-types scripts/wrongnote/hand-export.ts` rewrites this folder.

![rest](right-rest.svg) ![3 down](right-3-down.svg) ![4 next](right-4-next.svg) ![thumb tucked](right-thumb-tucked.svg) ![left, 2 down](left-2-down.svg)

## Files

| File | Shows |
|---|---|
| `right-rest.svg`, `left-rest.svg` | the hand with nothing highlighted |
| `right-rest-small.svg`, `left-rest-small.svg` | the same with a heavier line, for 64 to 120 px wide |
| `right-N-down.svg` (N = 1 to 5) | finger N is the one being played: filled brass |
| `right-N-next.svg` | finger N plays next: outlined blue with a faint blue fill |
| `right-thumb-tucked.svg` | the thumb tucked under the palm (drawn dashed), here playing (brass dashes) |
| `left-...` | the same set for the left hand |

## How it works

- **Box**: every file is `viewBox="0 0 240 200"`, width 240, height 200, transparent background. Scale freely.
- **Fingers** are numbered the piano way: 1 thumb, 2 index, 3 middle, 4 ring, 5 little finger. The
  number sits on each finger, always upright.
- **Right hand** is seen from above, fingers up, thumb on the left. The **left hand** is the right
  hand mirrored (`x -> 240 - x`), with the numbers kept upright and in place.
- **Down** (the finger played): filled `signal` #C9A45C, its number in `ground` #0A0B11.
- **Next** (the finger that plays next): a `cue` #4A74FF line round it, a #4A74FF fill at 16%
  opacity, its number in #4A74FF. Down and next can be shown together (`handSvg({ down: 3, next: 4 })`).
- **Tucked thumb** (the thumb passing under the hand): the thumb leaves the outline and is drawn as a
  dashed shape under the palm; brass dashes when it plays, blue when it is next, `muted` #8A8C9E otherwise.
- **Everything else**: outline `text` #E4DDCB, 2 px (3.4 px in the small files), round joins; hand
  filled `ground` #0A0B11; other numbers `muted` #8A8C9E. Numbers are paths, so no font is needed.
- **Several states at once** (two fingers down, a chord): `handSvg({ lit: [1, 3, 5] })` fills each one.
- **Several hands on one page**: pass a different `seed` to each so their clip-path ids differ.

## Options of `handSvg`

`down` (1-5), `next` (1-5), `lit` (list of fingers), `tuck` (thumb under), `right` (false for the
left hand), `small` (heavier line), `background` (a colour behind the hand), `seed` (unique ids).

## In the app

The app's own hands are in `apps/wrongnote/WrongNote/Lesson/Hands.swift` (same 240 by 200 box). This
drawing is in the app as `Lesson/PianoHand.swift` (the default hand). Its thumb pivots at (97,170): -31 degrees at rest, +40 tucked.
