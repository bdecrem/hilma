// The pixel runner and its palette, shared by the page's animation (BartWasHere.tsx)
// and the share image (opengraph-image.tsx). Plain data, no 'use client', so a server
// file can import the values.
export const INK = '#1a1714';
export const RUST = '#b8552c';
export const SKIN = '#f0c9a0';
export const DUST = '#d9c6b2';

// 9 wide × 12 tall. k ink, r rust shirt, s skin, . empty. Four frames: a run cycle
// with the arms swinging over the head, which is as much dancing as a runner can do.
export const FRAMES = [
  [
    'k.......k',
    '.k.sss.k.',
    '..ksssk..',
    '...sss...',
    '...rrr...',
    '..rrrrr..',
    '..rrrrr..',
    '...rrr...',
    '...k.k...',
    '..k...k..',
    '.k.....k.',
    'kk.....kk',
  ],
  [
    '.........',
    '...sss...',
    '.k.sss.k.',
    '..ksssk..',
    '...rrr...',
    '..rrrrr..',
    '..rrrrr..',
    '...rrr...',
    '...k.k...',
    '...k.k...',
    '...k.k...',
    '..kk.kk..',
  ],
  [
    '....k....',
    '...sss...',
    '...sss.k.',
    '.k.sssk..',
    '..krrr...',
    '..rrrrr..',
    '..rrrrr..',
    '...rrr...',
    '...k.k...',
    '..k...k..',
    '.k.....k.',
    'kk.....kk',
  ],
  [
    '.........',
    '...sss...',
    '...sss...',
    '.k.sss.k.',
    '..krrrk..',
    '..rrrrr..',
    '..rrrrr..',
    '...rrr...',
    '...k.k...',
    '...k.k...',
    '...k.k...',
    '..kk.kk..',
  ],
];
export const COLORS: Record<string, string> = { k: INK, r: RUST, s: SKIN };
export const SPRITE_W = 9;
export const SPRITE_H = 12;
export const TEXT = 'bart was here';

// The dog of the trial (Trial.tsx flips the coin, BartWasHere.tsx runs the scene): it
// steals the sign, which then reads STOLEN. 14 wide × 9 tall, facing right, drawn
// mirrored when it runs off to the left. b coat, k ink (ear, nose), e eye, t tail.
// Two frames of a gallop: stretched out, then gathered.
export const STOLEN = 'luke was here';
export const COAT = '#7a4a2a';
export const EYE = '#fff6ea';
export const DOG_FRAMES = [
  [
    '..........k...',
    't........bbb..',
    '.t.......bebbk',
    '..bbbbbbbbbbb.',
    '..bbbbbbbbb...',
    '..bbbbbbbbb...',
    '.bb......bb...',
    'b..b....b..b..',
    '..............',
  ],
  [
    '.t........k...',
    '.t.......bbb..',
    '..t......bebbk',
    '..bbbbbbbbbbb.',
    '..bbbbbbbbb...',
    '..bbbbbbbbb...',
    '...b.b.b.b....',
    '....bb.bb.....',
    '..............',
  ],
];
export const DOG_COLORS: Record<string, string> = { b: COAT, t: COAT, k: INK, e: EYE };
export const DOG_W = 14;
export const DOG_H = 9;
