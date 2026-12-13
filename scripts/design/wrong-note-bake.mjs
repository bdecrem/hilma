// Bakes the three soft textures of the Wrong Note landing page (wrongnote.xyz) into small images, so the page
// draws them as pictures. They were SVG noise filters computed by the browser on every repaint, about two thirds
// of the cost of drawing the page (Bart's M1 iMac, 2026-12-13). Rerun after changing a filter below or the
// keyboard's geometry in src/app/design/wrong-note/landing/gritty.tsx:
//   node scripts/design/wrong-note-bake.mjs
import { chromium } from 'playwright'
import sharp from 'sharp'
import { writeFile } from 'node:fs/promises'

const OUT = 'src/app/design/wrong-note/landing/textures'

// The keyboard's numbers, as in gritty.tsx.
const W = 1440, H = 420, KEY_W = 70, GAP = 4, START_X = -166, FELT_Y = 44, BLACK_H = 236, BENT = 11
const top = FELT_Y + H * 0.006
const blackW = KEY_W * 0.56
const bx = START_X + BENT * (KEY_W + GAP) + KEY_W + GAP / 2 - blackW / 2
// The glow's box, in the keyboard's units: the lit key with room for the blur around it. gritty.tsx places the image here.
export const GLOW = { x: Math.round(bx - 34), y: Math.round(top - 50), w: 108, h: 336 }
// The ink tile repeats every 512 CSS px (landing.css, mask-size).
const TILE = 512

const jobs = [
  {
    // Thin ink: the headline printed a little light in places. Opaque black whose alpha is the ink's strength.
    name: 'ink.webp', w: TILE, h: TILE, scale: 1, shrink: 2,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE}" height="${TILE}">
      <filter id="f" filterUnits="userSpaceOnUse" x="0" y="0" width="${TILE}" height="${TILE}">
        <feTurbulence type="fractalNoise" baseFrequency="0.03 0.06" numOctaves="2" seed="8" stitchTiles="stitch" />
        <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -0.35 0 0 0 1.12" />
      </filter>
      <rect width="${TILE}" height="${TILE}" filter="url(#f)" />
    </svg>`,
  },
  {
    // Grime on the ivories: low blotches, only where a hand or a glass has been. The page clips it to the white keys at 7%.
    name: 'grime.webp', w: W, h: H, scale: 1, shrink: 3,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <filter id="f" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.018 0.05" numOctaves="3" seed="11" />
        <feColorMatrix type="matrix" values="0 0 0 0 0.32  0 0 0 0 0.24  0 0 0 0 0.12  0 0 0 -2.2 1.1" />
      </filter>
      <rect x="0" y="${top}" width="${W}" height="${H - top}" filter="url(#f)" />
    </svg>`,
  },
  {
    // The blue light around E flat.
    name: 'glow.webp', w: GLOW.w, h: GLOW.h, scale: 2,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${GLOW.w}" height="${GLOW.h}" viewBox="${GLOW.x} ${GLOW.y} ${GLOW.w} ${GLOW.h}">
      <filter id="f" x="-80%" y="-20%" width="260%" height="140%"><feGaussianBlur stdDeviation="${blackW * 0.22}" /></filter>
      <rect x="${bx}" y="${top - 1}" width="${blackW}" height="${BLACK_H}" rx="${blackW * 0.08}" fill="none" stroke="#3f6dff" stroke-width="${blackW * 0.3}" filter="url(#f)" />
    </svg>`,
  },
]

if (import.meta.url === `file://${process.argv[1]}`) {
  const browser = await chromium.launch()
  for (const j of jobs) {
    const page = await browser.newPage({ viewport: { width: j.w, height: j.h }, deviceScaleFactor: j.scale })
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${j.svg}`)
    const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: j.w, height: j.h } })
    // Soft textures: half size is enough for the two that are only blotches.
    const px = { width: Math.round((j.w * j.scale) / (j.shrink || 1)), height: Math.round((j.h * j.scale) / (j.shrink || 1)) }
    const webp = await sharp(png).resize(px.width, px.height).webp({ quality: 60, alphaQuality: 80 }).toBuffer()
    await writeFile(`${OUT}/${j.name}`, webp)
    console.log(`${j.name}  ${px.width}×${px.height}  ${(webp.length / 1024).toFixed(1)} KB`)
    await page.close()
  }
  console.log('glow box', GLOW)
  await browser.close()
}
