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
