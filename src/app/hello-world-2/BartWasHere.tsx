'use client';

import { useEffect } from 'react';

// A little pixel runner carrying "bart was here" across the screen, once per load.
// Everything is drawn 1 unit = 1 pixel on a small canvas and blitted at SCALE with
// smoothing off, so the sprite and the text come out equally blocky.
const SCALE = 4;
const DURATION = 3.5; // seconds for the whole crossing, whatever the screen width
const START_DELAY = 1.3; // after the page's rise-in has finished
const INK = '#1a1714';
const RUST = '#b8552c';
const SKIN = '#f0c9a0';

// 9 wide × 12 tall. k ink, r rust shirt, s skin, . empty. Four frames: a run cycle
// with the arms swinging over the head, which is as much dancing as a runner can do.
const FRAMES = [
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
const COLORS: Record<string, string> = { k: INK, r: RUST, s: SKIN };
const SPRITE_W = 9;
const SPRITE_H = 12;
const TEXT = 'bart was here';

export default function BartWasHere() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const screen = document.createElement('canvas');
    const h = 40; // small-canvas height: 12 sprite + room for the bob and the text line
    const w = Math.ceil(window.innerWidth / SCALE);
    screen.width = w * SCALE;
    screen.height = h * SCALE;
    Object.assign(screen.style, {
      position: 'fixed',
      left: '0',
      bottom: 'calc(env(safe-area-inset-bottom) + 14vh)',
      width: `${w * SCALE}px`,
      height: `${h * SCALE}px`,
      pointerEvents: 'none',
      zIndex: '10',
    } as CSSStyleDeclaration);
    screen.setAttribute('aria-hidden', 'true');
    document.body.appendChild(screen);

    const small = document.createElement('canvas');
    small.width = w;
    small.height = h;
    const sctx = small.getContext('2d')!;
    const ctx = screen.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    sctx.font = 'bold 9px system-ui, sans-serif';
    sctx.textBaseline = 'alphabetic';
    const textW = Math.ceil(sctx.measureText(TEXT).width);
    const gap = 4; // between the text and the runner
    const totalW = textW + gap + SPRITE_W;
    const distance = w + totalW; // from fully off the left to fully off the right
    const duration = DURATION;
    const speed = distance / duration; // small-canvas px per second

    let raf = 0;
    let t0 = 0;
    const draw = (now: number) => {
      if (!t0) t0 = now;
      const t = (now - t0) / 1000 - START_DELAY;
      if (t < 0) {
        raf = requestAnimationFrame(draw);
        return;
      }
      if (t > duration) {
        screen.remove();
        return;
      }
      sctx.clearRect(0, 0, w, h);
      const x = Math.floor(-totalW + t * speed); // left edge of the text
      const frame = FRAMES[Math.floor(t * 9) % FRAMES.length];
      const bob = Math.round(Math.abs(Math.sin(t * Math.PI * 4.5)) * 2); // two bounces a cycle
      const baseline = h - 6;

      // Runner
      const sx = x + textW + gap;
      const sy = baseline - SPRITE_H - bob;
      for (let r = 0; r < SPRITE_H; r++) {
        for (let c = 0; c < SPRITE_W; c++) {
          const ch = frame[r][c];
          if (ch === '.') continue;
          sctx.fillStyle = COLORS[ch];
          sctx.fillRect(sx + c, sy + r, 1, 1);
        }
      }
      // Dust
      if (bob === 0 && Math.floor(t * 9) % 2 === 0) {
        sctx.fillStyle = '#d9c6b2';
        sctx.fillRect(sx - 2, baseline - 1, 1, 1);
        sctx.fillRect(sx - 4, baseline - 2, 1, 1);
      }
      // Words, each letter bobbing a little behind the runner
      sctx.fillStyle = INK;
      let lx = x;
      for (let i = 0; i < TEXT.length; i++) {
        const dy = Math.round(Math.sin(t * 9 + i * 0.7) * 1);
        sctx.fillText(TEXT[i], lx, baseline - 1 + dy);
        lx += sctx.measureText(TEXT[i]).width;
      }

      ctx.clearRect(0, 0, screen.width, screen.height);
      ctx.drawImage(small, 0, 0, w, h, 0, 0, w * SCALE, h * SCALE);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      screen.remove();
    };
  }, []);

  return null;
}
