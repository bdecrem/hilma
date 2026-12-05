'use client';

import { useEffect } from 'react';
import { COLORS, DOG_COLORS, DOG_FRAMES, DOG_H, DOG_W, DUST, FRAMES, INK, RUST, SPRITE_H, SPRITE_W, STOLEN, TEXT } from './sprite';

// A little pixel runner carrying "bart was here" across the screen, once per load.
// Everything is drawn 1 unit = 1 pixel on a small canvas and blitted at SCALE with
// smoothing off, so the sprite and the text come out equally blocky.
//
// With `dog` (the trial's other half, see Trial.tsx) the crossing is interrupted:
//   1. the runner comes in exactly as without the dog, a dog close behind the sign;
//   2. mid-screen the dog lunges and bites the sign's tail: everything stops, the first
//      word flips letter by letter to "luke", the runner jumps with a "!";
//   3. the dog turns and drags "luke was here" back off the left, the runner after it.
//
// A click on the names (Names.tsx) plays the dog's version again at once, `delay` 0, with
// the sign in the order the names now read: `carried` in, `stolen` out.
const SCALE = 4;
const DURATION = 3.5; // seconds for the whole crossing, whatever the screen width
const START_DELAY = 1.3; // after the page's rise-in has finished
const DOG_GAP = 3; // between the dog's nose and the sign
const DOG_TRAIL = 12; // how far behind the sign the dog runs before it lunges
const LUNGE = 0.3; // seconds
const FLIP = 0.1; // seconds per letter of the first word
const PAUSE = 0.8; // the bite: four letters flip, then a beat to read it
const CHASE_LAG = 0.25; // the runner needs a moment before he gives chase

export default function BartWasHere({
  dog = false,
  carried = TEXT,
  stolen = STOLEN,
  delay = START_DELAY,
}: {
  dog?: boolean;
  carried?: string;
  stolen?: string;
  delay?: number;
}) {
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
    screen.dataset.hw2Runner = dog ? 'dog' : 'plain';
    document.body.appendChild(screen);

    const small = document.createElement('canvas');
    small.width = w;
    small.height = h;
    const sctx = small.getContext('2d')!;
    const ctx = screen.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    sctx.font = 'bold 9px system-ui, sans-serif';
    sctx.textBaseline = 'alphabetic';
    const textW = Math.ceil(sctx.measureText(carried).width);
    const word = carried.indexOf(' '); // the letters the dog changes: the name
    const gap = 4; // between the text and the runner
    const totalW = textW + gap + SPRITE_W;
    const distance = w + totalW; // from fully off the left to fully off the right
    const speed = distance / DURATION; // small-canvas px per second
    const baseline = h - 6;

    // The dog's version, in the same units. The bite happens with dog, sign and runner
    // centred on the screen (on a phone the three of them are about as wide as it is).
    const groupW = DOG_W + DOG_GAP + totalW;
    const meetX = Math.round((w - groupW) / 2) + DOG_W + DOG_GAP; // the sign's left edge at the bite
    const t1 = (meetX + totalW) / speed; // the bite
    const t2 = t1 + PAUSE; // the dog turns
    const back = speed * 1.25; // px per second on the way out
    const t3 = t2 + CHASE_LAG + (meetX + totalW + 4) / back; // the runner is gone

    const sprite = (rows: string[], colors: Record<string, string>, x: number, y: number, mirror = false) => {
      const cols = rows[0].length;
      for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c < cols; c++) {
          const ch = rows[r][mirror ? cols - 1 - c : c];
          if (ch === '.') continue;
          sctx.fillStyle = colors[ch];
          sctx.fillRect(x + c, y + r, 1, 1);
        }
      }
    };
    // The sign: each letter bobbing a little behind whoever carries it. `flipped` is how
    // many leading letters already read `stolen`; `hop` is the one in the air right now.
    const sign = (x: number, t: number, flipped = 0, hop = -1) => {
      sctx.fillStyle = INK;
      let lx = x;
      for (let i = 0; i < carried.length; i++) {
        const ch = i < flipped ? stolen[i] : carried[i];
        const dy = i === hop ? -3 : Math.round(Math.sin(t * 9 + i * 0.7) * 1);
        sctx.fillText(ch, lx, baseline - 1 + dy);
        lx += sctx.measureText(ch).width;
      }
    };
    const runner = (x: number, frame: string[], lift: number) => {
      sprite(frame, COLORS, x, baseline - SPRITE_H - lift);
    };
    const dust = (x: number) => {
      sctx.fillStyle = DUST;
      sctx.fillRect(x, baseline - 1, 1, 1);
      sctx.fillRect(x - 2, baseline - 2, 1, 1);
    };

    const plain = (t: number) => {
      const x = Math.floor(-totalW + t * speed); // left edge of the text
      const frame = FRAMES[Math.floor(t * 9) % FRAMES.length];
      const bob = Math.round(Math.abs(Math.sin(t * Math.PI * 4.5)) * 2); // two bounces a cycle
      const sx = x + textW + gap;
      runner(sx, frame, bob);
      if (bob === 0 && Math.floor(t * 9) % 2 === 0) dust(sx - 2);
      sign(x, t);
    };

    const withDog = (t: number) => {
      const stride = Math.floor(t * 11) % 2;
      const dogY = baseline - DOG_H + 1 - (stride ? 1 : 0);
      if (t < t1) {
        // 1. In, as ever, with company.
        plain(t);
        const x = -totalW + t * speed;
        const left = t1 - t;
        const trail = left > LUNGE ? DOG_TRAIL : DOG_TRAIL * (left / LUNGE) ** 2;
        sprite(DOG_FRAMES[stride], DOG_COLORS, Math.floor(x - DOG_GAP - DOG_W - trail), dogY);
        return;
      }
      const sx = meetX + textW + gap; // where the runner stopped
      const dogX = meetX - DOG_GAP - DOG_W;
      if (t < t2) {
        // 2. The bite.
        const p = t - t1;
        const flipped = Math.min(word, Math.floor(p / FLIP) + 1);
        const hop = p < word * FLIP ? Math.floor(p / FLIP) : -1;
        const jump = p > 0.12 && p < 0.4 ? Math.round(Math.sin(((p - 0.12) / 0.28) * Math.PI) * 4) : 0;
        runner(sx, FRAMES[1], jump);
        if (p > 0.12) {
          sctx.fillStyle = RUST;
          sctx.fillText('!', sx + 3, baseline - SPRITE_H - jump - 3);
        }
        sign(meetX, 0, flipped, hop);
        sprite(DOG_FRAMES[1], DOG_COLORS, dogX - (Math.floor(p * 14) % 2), baseline - DOG_H + 1); // a tug
        return;
      }
      // 3. Off with it, the way it came.
      const q = t - t2;
      const run = (s: number) => (s <= 0 ? 0 : s < 0.2 ? (back * s * s) / 0.4 : back * (s - 0.1)); // a short wind-up
      const dx = run(q);
      sprite(DOG_FRAMES[stride], DOG_COLORS, Math.floor(dogX - dx), dogY, true);
      sign(Math.floor(meetX - dx), t, word);
      const chase = run(q - CHASE_LAG);
      const bob = chase > 0 ? Math.round(Math.abs(Math.sin(t * Math.PI * 4.5)) * 2) : 0;
      const rx = Math.floor(sx - chase);
      runner(rx, chase > 0 ? FRAMES[Math.floor(t * 9) % FRAMES.length] : FRAMES[1], bob);
      if (chase > 0 && bob === 0 && Math.floor(t * 9) % 2 === 0) dust(rx + SPRITE_W + 2);
    };

    const end = dog ? t3 : DURATION;
    let raf = 0;
    let t0 = 0;
    const draw = (now: number) => {
      if (!t0) t0 = now;
      const t = (now - t0) / 1000 - delay;
      if (t < 0) {
        raf = requestAnimationFrame(draw);
        return;
      }
      if (t > end) {
        screen.remove();
        return;
      }
      sctx.clearRect(0, 0, w, h);
      if (dog) withDog(t);
      else plain(t);
      ctx.clearRect(0, 0, screen.width, screen.height);
      ctx.drawImage(small, 0, 0, w, h, 0, 0, w * SCALE, h * SCALE);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      screen.remove();
    };
  }, [dog, carried, stolen, delay]);

  return null;
}
