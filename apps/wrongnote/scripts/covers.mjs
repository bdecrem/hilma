// The printer's cuts on the song covers (SongCover.swift): one small woodcut per song family,
// made with OpenAI's image model in one house style, then cut down to one ink. Each picture is
// kept as it came (greyscale, in branding/covers/, since a second run never gives the same
// picture and costs about $0.04 at medium quality) and turned into a mask the app tints: black
// where the ink is, clear where the stock shows (WrongNote/Assets.xcassets/Covers/cut-<name>).
//
//   (set -a; source ../../.env.local; set +a; node scripts/covers.mjs [name ...] [--force])
//   node scripts/covers.mjs --mask [name ...]      # remake the masks from the kept pictures only
//
// Needs ImageMagick (`magick`) for the threshold. A picture already kept is not made again
// unless --force or named.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODEL = process.env.COVERS_MODEL || 'gpt-image-2';

// One house style for every cut: a stock cut from a job printer's case, the kind a 1930s shop
// set beside wood type on a dance bill. No words (the cover sets its own type), no people (the
// race-record ads of the period drew caricatures; places and objects only), no frame (the
// cover prints the block's own edge).
const STYLE = "A 1930s job printer's woodcut stock cut. Pure black ink on pure white paper, bold simple shapes, coarse visible gouge lines carved into the black areas, strong contrast, no gray tones, no shading gradients, no halftone dots, no cross-hatching fine enough to turn gray. No text, no letters, no numbers, no people, no figures, no faces, no hands, no border, no frame, no signature.";

// name: the family's cut (song.meta.art); size: the API's; trim: an object on the paper, cut to
// its own ink so it fills its place on the bill (a scene is a block and keeps its edges);
// prompt: the picture. Landscape: most bills set the cut across the measure.
const CUTS = {
  // The second river: the first was a black block with a moon, murky at 96 and 72 pt. This one
  // is mostly paper, the moon the stock itself.
  river: {
    size: '1536x1024',
    prompt: 'A slow wide river at night, cut with very few bold shapes and mostly white paper: across the top a band of solid black night sky with a large round full moon cut out of it as plain white paper, under it a low black silhouette of trees along the far bank, and below that the wide river left as white paper crossed by a few bold black horizontal strokes of slow water, the moon\'s reflection a broken white path. More white paper than black ink. The carved block fills the whole frame to its edges.',
  },
  el: {
    size: '1024x1024',
    prompt: "The steel trestle of a Chicago elevated railway over an empty street at night, seen from below at a low angle: riveted steel girders, lattice cross-bracing and tall columns in heavy black against the white night sky, a short train of two cars passing on the deck above, its windows lit. The carved block fills the whole square to its edges.",
  },
  // The third lantern. The first (in a black block with carved rays) went to grey mush and its
  // rays were a sunburst; the second (a silhouette on the paper) was narrow and left the sheet
  // empty round it. This one is a block as wide as the bill, the lantern lit: paper in the night.
  lantern: {
    size: '1536x1024',
    prompt: "A railroad brakeman's kerosene lantern hanging from an iron hook at night, large, filling most of the height of the block: the lantern's glass globe left as bold white paper with a small black flame shape inside, its wire guards, cap, bail handle and base in thick black and white shapes; the night around it solid black crossed by a few bold horizontal gouges. No rays, no light beams, no halo lines, no glow lines. The carved block fills the whole frame to its edges.",
  },
  rails: {
    size: '1536x1024',
    prompt: 'Railroad tracks running straight across flat Mississippi farmland toward a small wooden depot and a water tower on stilts near the horizon: the rails and ties in bold black converging, the depot and the water tower as bold black silhouettes, a low line of trees, a wide sky left as plain white paper. Few large shapes, plenty of white paper. The carved block fills the whole frame.',
  },
  // The second road: the first (the corner in a black block, the lamp's pool of light) was a
  // dark square at 72 pt, the way the first river was. This one is mostly paper.
  road: {
    size: '1536x1024',
    prompt: 'A spare city street at night, cut mostly as white paper: one tall cast-iron street lamp as a bold black silhouette standing at the left, its glass globe white inside a heavy black frame; two trolley wires as bold black lines crossing the white sky; along the far side of the street a row of low storefronts as one flat black band with a few white lit windows; the empty street in front left as white paper with a few bold black strokes. More white paper than black ink, few large shapes. The carved block fills the whole frame.',
  },
  // The second market: the first (a row of stalls, crates and baskets in fine line) went grey
  // at 72 pt. This one is one awning and the cart, in bold shapes.
  stoptime: {
    size: '1536x1024',
    prompt: 'A street market on a city street, cut with few bold shapes: one wide striped canvas awning over a stall, its stripes broad black and white bands, a few bold round shapes of produce in crates beneath it, and in front a wooden pushcart with two large spoked wheels as a bold black silhouette. The street left as white paper with a few bold black strokes, the sky plain white paper. No fine lines, no small details. The carved block fills the whole frame.',
  },
  crossroads: {
    size: '1536x1024',
    prompt: 'A dirt crossroads in the flat Mississippi Delta: two dirt roads crossing, a plain wooden signpost with two blank arrow boards at the corner, rows of cotton running off to the horizon, one bare tree, a wide sky left as white paper. The signboards are blank wood with no writing. Bold simple shapes. The carved block fills the whole frame.',
  },
  // The second landing: the first steamboat (decks, railings and rigging in fine line) was a
  // grey tangle at 72 pt. This one is the boat as one silhouette.
  triplets: {
    size: '1536x1024',
    prompt: 'A Mississippi river landing cut with few bold shapes and mostly white paper: a sternwheel steamboat seen from the side as one bold black silhouette, two tall smokestacks and a big paddle wheel at its stern, a row of white windows along its decks; tied up at a low dark levee; the river in front left white with a few bold black strokes; the sky plain white paper. No fine lines, no railings, no small details. The carved block fills the whole frame.',
  },
  amp: {
    size: '1536x1024',
    trim: true,
    prompt: 'A small 1940s tube guitar amplifier seen from the front, large and filling the frame: a wooden cabinet, a round speaker behind a grille cloth cut as bold vertical strokes, a leather handle on top, a few knobs on the top panel. No logo, no lettering, no badge. Bold black shapes with white gouged highlights, on plain white paper.',
  },
  duo: {
    size: '1536x1024',
    trim: true,
    prompt: 'An old upright piano seen at a slight angle with its lid closed, and an acoustic guitar leaning against its side, standing on a plain wooden floor. Bold black shapes with white gouged highlights on the wood, on plain white paper, the piano and the guitar large and filling the frame.',
  },
  boots: {
    size: '1536x1024',
    trim: true,
    prompt: 'A pair of worn cowboy boots standing side by side, seen from the side, large and filling the frame: bold black leather with a few white carved stitching lines on the shafts, on plain white paper.',
  },
  boogie: {
    size: '1536x1024',
    trim: true,
    prompt: 'A pair of two-tone wingtip dance shoes side by side, seen from the side, large and filling the frame: the toe caps, the heels and the laces solid black, the middle of each shoe left as white paper, a few carved stitching lines; on plain white paper.',
  },
};

const argv = process.argv.slice(2);
const maskOnly = argv.includes('--mask');
const force = argv.includes('--force');
const named = argv.filter((a) => CUTS[a]);
const names = named.length ? named : Object.keys(CUTS);

const rawDir = path.join(root, 'branding', 'covers');
const setDir = (name) => path.join(root, 'WrongNote', 'Assets.xcassets', 'Covers', `cut-${name}.imageset`);
mkdirSync(rawDir, { recursive: true });

async function generate(name) {
  const KEY = process.env.OPENAI_API_KEY;
  if (!KEY) throw new Error('OPENAI_API_KEY missing: run in a subshell after sourcing ../../.env.local');
  const { size, prompt } = CUTS[name];
  const t0 = Date.now();
  const res = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, prompt: `${prompt} ${STYLE}`, size, quality: process.env.COVERS_QUALITY || 'medium', n: 1 }),
  });
  const body = await res.json();
  if (!res.ok || !body.data?.[0]?.b64_json) throw new Error(`${name}: ${res.status} ${JSON.stringify(body.error || body).slice(0, 200)}`);
  const tmp = path.join(rawDir, `${name}.tmp.png`);
  writeFileSync(tmp, Buffer.from(body.data[0].b64_json, 'base64'));
  run('magick', [tmp, '-colorspace', 'Gray', path.join(rawDir, `${name}.png`)]);
  run('rm', [tmp]);
  console.log(`made ${name} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

// The kept picture → the mask: grey to black or white at the middle (a print has one ink, no
// greys), cut to the ink's own edges when `trim`, the ink made the alpha, the color black, at
// most 768 px on the long side (a cut across a cover at twice its 96 pt size on a 2x screen is
// under 400 px).
function mask(name) {
  const src = path.join(rawDir, `${name}.png`);
  if (!existsSync(src)) throw new Error(`${name}: no kept picture at ${src}`);
  const dir = setDir(name);
  mkdirSync(dir, { recursive: true });
  const trim = CUTS[name].trim ? ['-bordercolor', 'white', '-border', '4', '-fuzz', '10%', '-trim', '+repage'] : [];
  run('magick', [src, '-colorspace', 'Gray', '-threshold', '50%', ...trim, '-negate', '-resize', '768x768',
    '-alpha', 'copy', '-fill', 'black', '-colorize', '100', '-define', 'png:color-type=6', path.join(dir, `cut-${name}.png`)]);
  writeFileSync(path.join(dir, 'Contents.json'), JSON.stringify({
    images: [{ filename: `cut-${name}.png`, idiom: 'universal' }],
    info: { author: 'xcode', version: 1 },
    properties: { 'template-rendering-intent': 'template' },
  }, null, 2) + '\n');
  console.log(`mask cut-${name}`);
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr}`);
}

const folder = path.join(root, 'WrongNote', 'Assets.xcassets', 'Covers');
mkdirSync(folder, { recursive: true });
writeFileSync(path.join(folder, 'Contents.json'), JSON.stringify({ info: { author: 'xcode', version: 1 } }, null, 2) + '\n');

// Made side by side (each takes about a minute), then masked.
const todo = maskOnly ? [] : names.filter((n) => force || named.includes(n) || !existsSync(path.join(rawDir, `${n}.png`)));
const results = await Promise.allSettled(todo.map(generate));
const failed = results.filter((r) => r.status === 'rejected').map((r) => r.reason.message);
for (const name of names) if (existsSync(path.join(rawDir, `${name}.png`))) mask(name);
if (failed.length) { console.error(failed.join('\n')); process.exit(1); }
