'use client';

import { useEffect } from 'react';

// Tap anywhere and the headline blows up from that spot: the lights go out, the letters
// fly off as embers with a shockwave and sparks, the page shakes, and two seconds later
// the pieces fly home. With a mouse the letters also scatter away from the cursor.
//
// At rest the real <h1> is what you see. The moment anything moves, the h1's ink goes
// transparent and a canvas draws the same headline as a few thousand squares, sampled
// from the h1's own font, size and position, so the swap does not show. When every
// square is home again the canvas clears and the h1 comes back.
//
// Units: everything on the canvas is in device pixels (dpr capped at 2). A particle's
// position is relative to the h1's top-left corner, so the page shake (a transform on
// <main>) and a scroll carry the particles with the page.
const MAX_PARTICLES = 9000;
const GLOW_SECONDS = 2; // how long the lights stay out, start to finish
const ARM_AFTER = 1000; // ms after mount: the rise-in has finished, the h1 is where it stays

type P = { x: number; y: number; hx: number; hy: number; vx: number; vy: number; a: number; k: number; heat: number; free: number };
type Spark = { x: number; y: number; px: number; py: number; vx: number; vy: number; life: number; max: number };
type Ring = { x: number; y: number; t: number };

// Ink → rust → orange → pale yellow, 32 steps. Index 0 is the resting ink.
const STOPS: [number, number[]][] = [
  [0, [26, 23, 20]],
  [0.35, [184, 85, 44]],
  [0.7, [255, 138, 48]],
  [1, [255, 226, 150]],
];
const PALETTE = Array.from({ length: 32 }, (_, i) => {
  const t = i / 31;
  let j = 0;
  while (j < STOPS.length - 2 && t > STOPS[j + 1][0]) j++;
  const [t0, c0] = STOPS[j];
  const [t1, c1] = STOPS[j + 1];
  const u = (t - t0) / (t1 - t0);
  const c = c0.map((v, n) => Math.round(v + (c1[n] - v) * u));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
});

export default function Blast() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const main = document.querySelector<HTMLElement>('.hw2');
    const h1 = main?.querySelector<HTMLElement>('h1');
    if (!main || !h1) return;
    const hint = document.querySelector<HTMLElement>('[data-hw2-hint]');
    hint?.removeAttribute('hidden');

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const mounted = performance.now();

    const dark = document.createElement('div');
    Object.assign(dark.style, { position: 'fixed', inset: '0', background: '#14110f', opacity: '0', pointerEvents: 'none', zIndex: '5' });
    const canvas = document.createElement('canvas');
    Object.assign(canvas.style, { position: 'fixed', left: '0', top: '0', pointerEvents: 'none', zIndex: '6' });
    for (const el of [dark, canvas]) {
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
    }
    const ctx = canvas.getContext('2d')!;

    let particles: P[] = [];
    let size = 3; // side of one square, device px
    let built = false;
    let sparks: Spark[] = [];
    let rings: Ring[] = [];
    let glow = 0; // 1 at the blast, 0 when the lights are back
    let shake = 0;
    let pointer: { x: number; y: number } | null = null; // viewport device px
    let running = false;
    let raf = 0;
    let last = 0;
    const batches = Array.from({ length: 32 * 4 }, () => new Float32Array(256));
    const counts = new Int32Array(32 * 4);

    const fit = () => {
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
    };

    // Draw the headline off screen exactly where the h1 has it, then cut it into squares.
    const build = () => {
      const rect = h1.getBoundingClientRect();
      const cs = getComputedStyle(h1);
      const fontPx = parseFloat(cs.fontSize);
      const spacing = parseFloat(cs.letterSpacing) || 0;
      const pad = Math.ceil(fontPx * 0.3);
      const W = Math.ceil((rect.width + pad * 2) * dpr);
      const H = Math.ceil((rect.height + pad * 2) * dpr);
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const o = off.getContext('2d', { willReadFrequently: true })!;
      o.scale(dpr, dpr);
      o.font = `${cs.fontWeight} ${fontPx}px ${cs.fontFamily}`;
      o.textBaseline = 'alphabetic';
      o.fillStyle = '#000';
      const native = 'letterSpacing' in CanvasRenderingContext2D.prototype; // older Safari lacks it
      if (native) (o as unknown as { letterSpacing: string }).letterSpacing = `${spacing}px`;

      for (const node of Array.from(h1.childNodes)) {
        const text = node.nodeType === 3 ? node.textContent ?? '' : '';
        if (!text.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const left = range.getBoundingClientRect().left;
        // A zero-size inline-block sits on the baseline: its edge is the line's baseline.
        const probe = document.createElement('span');
        probe.style.cssText = 'display:inline-block;width:0;height:0';
        h1.insertBefore(probe, node);
        const baseline = probe.getBoundingClientRect().bottom;
        probe.remove();
        let x = left - rect.left + pad;
        const y = baseline - rect.top + pad;
        if (native) o.fillText(text, x, y);
        else
          for (const ch of text) {
            o.fillText(ch, x, y);
            x += o.measureText(ch).width + spacing;
          }
      }

      const data = o.getImageData(0, 0, W, H).data;
      const cut = (s: number) => {
        const out: P[] = [];
        for (let cy = 0; cy + s <= H; cy += s)
          for (let cx = 0; cx + s <= W; cx += s) {
            let sum = 0;
            for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) sum += data[((cy + yy) * W + cx + xx) * 4 + 3];
            const a = sum / (s * s * 255);
            if (a < 0.06) continue;
            const hx = cx - pad * dpr;
            const hy = cy - pad * dpr;
            out.push({ x: hx, y: hy, hx, hy, vx: 0, vy: 0, a, k: 0.045 + Math.random() * 0.05, heat: 0.65 + Math.random() * 0.35, free: 0 });
          }
        return out;
      };
      size = Math.max(2, Math.round(dpr * 1.5));
      particles = cut(size);
      while (particles.length > MAX_PARTICLES) particles = cut(++size);
      built = true;
    };

    const origin = () => {
      const r = h1.getBoundingClientRect();
      return { x: Math.round(r.left * dpr), y: Math.round(r.top * dpr), w: r.width * dpr, h: r.height * dpr };
    };

    const rest = () => {
      running = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      h1.style.color = '';
      dark.style.opacity = '0';
      main.style.transform = '';
    };

    const frame = (now: number) => {
      // A slow phone drops frames, it does not go slow motion. Never negative: the frame's own
      // timestamp can be a hair earlier than the tap that started the loop.
      const dt = Math.max(0, Math.min((now - last) / 1000, 1 / 15));
      last = now;
      const f = dt * 60; // frames at 60 fps
      const o = origin();
      const R = 64 * dpr; // how far the cursor pushes
      const px = pointer ? pointer.x - o.x : 0;
      const py = pointer ? pointer.y - o.y : 0;

      glow = Math.max(0, glow - dt / GLOW_SECONDS);
      // Full dark for the first half, then a smooth fade back to paper.
      const g2 = Math.min(1, glow / 0.5);
      dark.style.opacity = String(0.93 * g2 * g2 * (3 - 2 * g2));
      shake = Math.max(0, shake - dt / 0.45);
      main.style.transform = shake > 0 ? `translate(${(Math.random() - 0.5) * 22 * shake}px, ${(Math.random() - 0.5) * 22 * shake}px)` : '';

      // Trails while the lights are out; a clean redraw otherwise, so soft edges do not pile up.
      if (glow > 0.15) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.globalCompositeOperation = 'source-over';
      } else ctx.clearRect(0, 0, canvas.width, canvas.height);

      let moving = false;
      const damp = Math.pow(0.86, f);
      const drag = Math.pow(0.986, f);
      for (const p of particles) {
        if (p.free > 0) {
          p.free -= dt;
          p.vy += 0.12 * dpr * f;
          p.vx *= drag;
          p.vy *= drag;
        } else {
          if (pointer) {
            const dx = p.x - px;
            const dy = p.y - py;
            const d2 = dx * dx + dy * dy;
            if (d2 < R * R) {
              const d = Math.sqrt(d2) + 0.01;
              const push = (1 - d / R) ** 2 * 3.2 * dpr * f;
              p.vx += (dx / d) * push;
              p.vy += (dy / d) * push;
            }
          }
          p.vx = (p.vx + (p.hx - p.x) * p.k * f) * damp;
          p.vy = (p.vy + (p.hy - p.y) * p.k * f) * damp;
        }
        p.x += p.vx * f;
        p.y += p.vy * f;
        if (p.free > 0 || Math.abs(p.x - p.hx) > 0.4 || Math.abs(p.y - p.hy) > 0.4 || Math.abs(p.vx) + Math.abs(p.vy) > 0.08) moving = true;
        else {
          p.x = p.hx;
          p.y = p.hy;
        }
        // One of 32 colours × 4 opacities: squares are filled a batch at a time below.
        const b = Math.min(31, Math.floor(Math.min(1, glow * 1.5 * p.heat) * 31)) * 4 + Math.min(3, Math.floor(p.a * 4));
        const n = counts[b];
        if (n + 2 > batches[b].length) {
          const grown = new Float32Array(batches[b].length * 2);
          grown.set(batches[b]);
          batches[b] = grown;
        }
        batches[b][n] = o.x + Math.round(p.x);
        batches[b][n + 1] = o.y + Math.round(p.y);
        counts[b] = n + 2;
      }
      for (let b = 0; b < batches.length; b++) {
        const n = counts[b];
        if (!n) continue;
        counts[b] = 0;
        ctx.globalAlpha = ((b % 4) + 1) / 4;
        ctx.fillStyle = PALETTE[b >> 2];
        for (let i = 0; i < n; i += 2) ctx.fillRect(batches[b][i], batches[b][i + 1], size, size);
      }
      ctx.globalAlpha = 1;

      ctx.lineCap = 'round';
      sparks = sparks.filter((s) => s.life > 0);
      for (const s of sparks) {
        s.life -= dt;
        s.px = s.x;
        s.py = s.y;
        s.vy += 0.35 * dpr * f;
        s.vx *= Math.pow(0.95, f);
        s.vy *= Math.pow(0.95, f);
        s.x += s.vx * f;
        s.y += s.vy * f;
        const u = Math.max(0, s.life / s.max);
        ctx.globalAlpha = u;
        ctx.strokeStyle = PALETTE[12 + Math.floor(u * 19)];
        ctx.lineWidth = (1 + u * 1.5) * dpr;
        ctx.beginPath();
        ctx.moveTo(o.x + s.px, o.y + s.py);
        ctx.lineTo(o.x + s.x, o.y + s.y);
        ctx.stroke();
      }
      rings = rings.filter((r) => r.t < 0.7);
      for (const r of rings) {
        r.t += dt;
        const u = Math.min(1, r.t / 0.7);
        ctx.globalAlpha = (1 - u) ** 2;
        ctx.strokeStyle = PALETTE[26];
        ctx.lineWidth = (10 * (1 - u) + 1) * dpr;
        ctx.beginPath();
        ctx.arc(o.x + r.x, o.y + r.y, (1 - (1 - u) ** 3) * Math.max(canvas.width, canvas.height) * 0.75, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (moving || glow > 0 || shake > 0 || sparks.length || rings.length) raf = requestAnimationFrame(frame);
      else rest();
    };

    const wake = () => {
      if (!built) build();
      if (running) return;
      running = true;
      h1.style.color = 'transparent';
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const blast = (cx: number, cy: number) => {
      wake();
      const o = origin();
      const bx = cx * dpr - o.x;
      const by = cy * dpr - o.y;
      for (const p of particles) {
        const dx = p.x + size / 2 - bx;
        const dy = p.y + size / 2 - by;
        const d = Math.hypot(dx, dy) + 1;
        // Strong up close, still a real shove across the whole headline.
        const force = ((30 * dpr) / (1 + d / (140 * dpr)) + 5 * dpr) * (0.5 + Math.random());
        const turn = (Math.random() - 0.5) * 0.9;
        const ux = dx / d;
        const uy = dy / d;
        p.vx += (ux * Math.cos(turn) - uy * Math.sin(turn)) * force;
        p.vy += (ux * Math.sin(turn) + uy * Math.cos(turn)) * force - 2 * dpr;
        p.free = 0.45 + Math.random() * 0.5;
      }
      for (let i = 0; i < 80; i++) {
        const ang = Math.random() * Math.PI * 2;
        const sp = (6 + Math.random() * 26) * dpr;
        const max = 0.45 + Math.random() * 0.7;
        sparks.push({ x: bx, y: by, px: bx, py: by, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 4 * dpr, life: max, max });
      }
      rings.push({ x: bx, y: by, t: 0 });
      glow = 1;
      shake = 1;
    };

    const armed = () => performance.now() - mounted > ARM_AFTER;
    const onDown = (e: PointerEvent) => {
      if (!armed() || e.button !== 0) return;
      if ((e.target as Element | null)?.closest?.('a, button')) return;
      blast(e.clientX, e.clientY);
      window.dispatchEvent(new Event('hw2:blast')); // Trial.tsx counts these as taps
    };
    const onMove = (e: PointerEvent) => {
      if (!armed()) return;
      pointer = { x: e.clientX * dpr, y: e.clientY * dpr };
      if (running) return;
      // Only wake for a cursor that is actually near the headline.
      const r = h1.getBoundingClientRect();
      const m = 64;
      if (e.clientX > r.left - m && e.clientX < r.right + m && e.clientY > r.top - m && e.clientY < r.bottom + m) wake();
    };
    const onGone = () => {
      pointer = null;
    };
    const onResize = () => {
      cancelAnimationFrame(raf);
      sparks = [];
      rings = [];
      glow = 0;
      shake = 0;
      built = false; // the headline has moved or changed size: cut it again on the next touch
      particles = [];
      fit();
      rest();
    };

    fit();
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onGone);
    window.addEventListener('pointercancel', onGone);
    document.documentElement.addEventListener('pointerleave', onGone);
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onGone);
      window.removeEventListener('pointercancel', onGone);
      document.documentElement.removeEventListener('pointerleave', onGone);
      window.removeEventListener('resize', onResize);
      rest();
      canvas.remove();
      dark.remove();
      hint?.setAttribute('hidden', '');
    };
  }, []);

  return null;
}
