# SPEC — "Pocket Metro" City Builder

**What it is.** A single web page (`index.html`) that runs offline in a browser. A person builds a small city on a 16×12 tile grid: they place roads, houses, shops, parks and power plants, and watch the city tick forward month by month. No server, no libraries, no build step.

**What a person can do.**
- Pick a tool from a toolbar: Road ($10), House ($20), Shop ($50), Park ($15), Power Plant ($100), Bulldoze (free).
- Click any tile to place the selected tool. Invalid placements (occupied tile, not enough money) show a toast message and change nothing.
- Watch a live top bar: Funds, Population, Happiness (0–100), and the current date (month + year; each tick = 1 month).
- Pause/resume the simulation. If funds drop to −100, a "Bankrupt!" overlay appears with a Restart button.

**How it works (simulation rules, all deterministic).**
- A power plant powers every tile within Euclidean distance ≤ 3 of itself.
- A house or shop only works if it is powered AND adjacent (4-direction) to a road.
- Working house: +$3/month tax, grows +1 occupant/month up to 6 if happiness ≥ 40; loses 1 occupant/month if happiness < 20.
- Working shop: +$6/month. Plant upkeep: −$5/month. Park upkeep: −$1/month.
- House happiness: base 50, +20 if powered, +15 if a park is within Chebyshev distance ≤ 2, −25 if no adjacent road. Clamped 0–100. City happiness = average house happiness (0 if no houses).
- Starting funds: $500. Bankruptcy at funds ≤ −100.

**How it looks (pinned down).**
- Layout: dark full-viewport page. Top bar 56px tall. Below it, a flex row: grid area (left) + 260px sidebar (right). Grid is 16×12 cells of exactly 40px (640×480), gap 2px, panel background behind it.
- Palette (CSS variables): `--bg:#141b26; --panel:#1f2a3a; --panel2:#26334a; --line:#33415c; --text:#e8e3d3; --muted:#9aa7bd; --accent:#ffd166; --good:#7bd88f; --bad:#ff6b6b;` grass tiles alternate `#2e5b41` / `#346549`; road `#3b4252` with a dashed `#ffd166` center line; house `#6b4f2a`; shop `#274b63`; park `#2f5d43`; plant `#5a2f33`.
- Font: `"Trebuchet MS", Verdana, sans-serif`. Tile glyphs are emoji at 22px: road 🛣️, house 🏠, shop 🏪, park 🌳, plant 🏭. Bulldozed tiles revert to plain grass.
- Toolbar buttons: full-width, `--panel2` background, 1px `--line` border, 8px radius; the selected tool gets a 2px `--accent` border and `--accent` text. Funds turn `--bad` when negative.
- Sidebar sections: "Build" (tools with costs), "How to play" (3 bullet rules), and a small legend.

**Definition of done (script/screenshot checkable).**
1. `node --test` exits 0; all tests in `test/sim.test.js` and `test/static.test.js` pass.
2. Page loads with zero console errors; `#grid .cell` count is exactly 192.
3. Clicking a tool selects it (accent border); clicking a grass cell places the tile, deducts the cost, and re-renders.
4. After ~3 seconds of unpaused running, the date advances by ≥ 2 months.
5. Screenshot shows: dark page, gold-accented top bar with four stats, a two-tone green checkerboard grid, and the sidebar with six tool buttons and "How to play".

---

# JOBS

Shared conventions: `sim.js` is a plain script that also works in Node — it ends with `if (typeof module !== 'undefined') module.exports = Sim;` and in the browser sets `window.Sim`. `game.js` similarly exports only its pure helpers for Node and touches the DOM only inside `init()`, which runs on `window.load`. Tests run with `node --test` from the project root.

### Job 1 — Page skeleton and static test
- **File:** `index.html`, `test/static.test.js`
- **Depends on:** nothing
- **Build:** `index.html` with `<link>` to `style.css`, `<script src="sim.js">` and `<script src="game.js">` at the end of body. Structure: `#topbar` containing `#funds`, `#population`, `#happiness`, `#date`, and `#pauseBtn`; `<main>` containing `#grid` (empty div) and `<aside id="sidebar">` containing `#toolbar` with six `<button data-tool="road|house|shop|park|plant|bulldoze">` (each showing name + cost), a "How to play" section, and a legend; `#toast` (hidden) and `#gameover` overlay (hidden, with `#restartBtn`). Empty `style.css` with just `body{margin:0}`.
- **Test (write first, `test/static.test.js`):**
```js
const test=require('node:test'), assert=require('node:assert'), fs=require('fs');
test('skeleton has all required hooks',()=>{
  const h=fs.readFileSync('index.html','utf8');
  for(const s of ['id="topbar"','id="funds"','id="population"','id="happiness"','id="date"','id="pauseBtn"','id="grid"','id="toolbar"','data-tool="road"','data-tool="house"','data-tool="shop"','data-tool="park"','data-tool="plant"','data-tool="bulldoze"','id="toast"','id="gameover"','id="restartBtn"','src="sim.js"','src="game.js"'])
    assert.ok(h.includes(s), 'missing '+s);
});
```

### Job 2 — Simulation core: state and constants
- **File:** `sim.js`, `test/sim.test.js`
- **Depends on:** Job 1
- **Build:** `COLS=16, ROWS=12`; `TOOLS` cost table (`road:10, house:20, shop:50, park:15, plant:100, bulldoze:0`); `BANKRUPT_AT=-100`; `MONTHS` array; `createState()` returning `{cols:16, rows:12, tiles:[…192 × {type:'grass', occupants:0}], funds:500, tick:0, bankrupt:false}`; helpers `idx(x,y)`, `inBounds(x,y)`, `tileAt(state,x,y)`.
- **Test (write first, start `test/sim.test.js`):**
```js
const test=require('node:test'), assert=require('node:assert');
const Sim=require('../sim.js');
test('createState: 192 grass tiles, $500, tick 0',()=>{
  const s=Sim.createState();
  assert.equal(s.tiles.length,192);
  assert.ok(s.tiles.every(t=>t.type==='grass'&&t.occupants===0));
  assert.equal(s.funds,500); assert.equal(s.tick,0); assert.equal(s.bankrupt,false);
});
test('costs table',()=>{ assert.equal(Sim.TOOLS.road.cost,10); assert.equal(Sim.TOOLS.plant.cost,100); });
```

### Job 3 — Placement and bulldozing
- **File:** `sim.js`, `test/sim.test.js`
- **Depends on:** Job 2
- **Build:** `placeTile(state,x,y,tool)` → `{ok:true}` or `{ok:false, reason}`. Rules: out of bounds → fail; `bulldoze`: non-grass → set to grass (free, ok), grass → ok no-op; any other tool: target must be grass and funds ≥ cost, else fail with reason; on success deduct cost, set type, `occupants:0` for houses.
- **Test (write first):**
```js
test('placing road deducts $10',()=>{ const s=Sim.createState(); assert.equal(Sim.placeTile(s,0,0,'road').ok,true); assert.equal(s.funds,490); assert.equal(s.tiles[0].type,'road'); });
test('cannot afford plant with $50',()=>{ const s=Sim.createState(); s.funds=50; const r=Sim.placeTile(s,0,0,'plant'); assert.equal(r.ok,false); assert.equal(s.tiles[0].type,'grass'); });
test('cannot place on occupied tile',()=>{ const s=Sim.createState(); Sim.placeTile(s,1,1,'house'); assert.equal(Sim.placeTile(s,1,1,'shop').ok,false); });
test('bulldoze clears for free',()=>{ const s=Sim.createState(); Sim.placeTile(s,2,2,'house'); const f=s.funds; assert.equal(Sim.placeTile(s,2,2,'bulldoze').ok,true); assert.equal(s.tiles[Sim.idx(2,2)].type,'grass'); assert.equal(s.funds,f); });
test('out of bounds fails',()=>{ const s=Sim.createState(); assert.equal(Sim.placeTile(s,-1,0,'road').ok,false); assert.equal(Sim.placeTile(s,16,0,'road').ok,false); });
```

### Job 4 — Power grid
- **File:** `sim.js`, `test/sim.test.js`
- **Depends on:** Job 3
- **Build:** `computePowered(state)` → `Set` of tile indices. Every plant powers itself and all tiles with Euclidean distance ≤ 3 from any plant.
- **Test (write first):**
```js
test('plant powers tiles within radius 3 only',()=>{
  const s=Sim.createState(); Sim.placeTile(s,5,5,'plant');
  const p=Sim.computePowered(s);
  assert.ok(p.has(Sim.idx(5,5))); assert.ok(p.has(Sim.idx(8,5))); assert.ok(!p.has(Sim.idx(9,5))); assert.ok(!p.has(Sim.idx(5,9)));
});
test('no plants means nothing powered',()=>{ const s=Sim.createState(); assert.equal(Sim.computePowered(s).size,0); });
```

### Job 5 — Road access and happiness
- **File:** `sim.js`, `test/sim.test.js`
- **Depends on:** Job 4
- **Build:** `hasRoadAccess(state,i)` — true if any 4-neighbor is a road. `parkNear(state,i,r)` — true if any park within Chebyshev distance ≤ r. `happinessAt(state,i)` — 0 for non-houses; else `clamp(50 + (powered?20:0) + (parkNear(…,2)?15:0) + (hasRoadAccess?0:-25), 0, 100)`. `cityHappiness(state)` — rounded average of house happiness, 0 if none.
- **Test (write first):**
```js
test('road access via 4-neighbors',()=>{ const s=Sim.createState(); Sim.placeTile(s,3,3,'house'); assert.equal(Sim.hasRoadAccess(s,Sim.idx(3,3)),false); Sim.placeTile(s,4,3,'road'); assert.equal(Sim.hasRoadAccess(s,Sim.idx(3,3)),true); });
test('happiness: unpowered, no road = 25',()=>{ const s=Sim.createState(); Sim.placeTile(s,3,3,'house'); assert.equal(Sim.happinessAt(s,Sim.idx(3,3)),25); });
test('happiness: powered + road + park = 100 cap',()=>{ const s=Sim.createState(); Sim.placeTile(s,5,5,'plant'); Sim.placeTile(s,5,6,'house'); Sim.placeTile(s,5,7,'road'); Sim.placeTile(s,6,6,'park'); assert.equal(Sim.happinessAt(s,Sim.idx(5,6)),100); });
test('cityHappiness is 0 with no houses',()=>{ assert.equal(Sim.cityHappiness(Sim.createState()),0); });
```

### Job 6 — Tick: economy and growth
- **File:** `sim.js`, `test/sim.test.js`
- **Depends on:** Job 5
- **Build:** `tick(state)` — increments `state.tick`; computes powered set once; per tile: working house (powered + road) → +$3 and, if happiness ≥ 40 and occupants < 6, +1 occupant (if happiness < 20, −1 occupant, min 0); working shop (powered) → +$6; plant → −$5; park → −$1. Applies net to funds. Sets `state.bankrupt=true` if funds ≤ `BANKRUPT_AT`.
- **Test (write first):**
```js
test('tick advances month and pays working house',()=>{
  const s=Sim.createState(); Sim.placeTile(s,5,5,'plant'); Sim.placeTile(s,5,6,'house'); Sim.placeTile(s,5,7,'road');
  const f=s.funds; Sim.tick(s);
  assert.equal(s.tick,1);
  assert.equal(s.funds, f + 3 - 5); // house tax minus plant upkeep
  assert.equal(s.tiles[Sim.idx(5,6)].occupants,1);
});
test('unpowered house earns nothing and does not grow',()=>{
  const s=Sim.createState(); Sim.placeTile(s,0,0,'house'); Sim.placeTile(s,1,0,'road');
  const f=s.funds; Sim.tick(s); assert.equal(s.funds,f); assert.equal(s.tiles[0].occupants,0);
});
test('bankruptcy flag at funds <= -100',()=>{ const s=Sim.createState(); s.funds=-100; Sim.tick(s); assert.equal(s.bankrupt,true); });
```

### Job 7 — Summary and date label
- **File:** `sim.js`, `test/sim.test.js`
- **Depends on:** Job 6
- **Build:** `summary(state)` → `{funds, population (sum of occupants), happiness (cityHappiness), dateLabel}` where `dateLabel = MONTHS[tick % 12] + ', Year ' + (Math.floor(tick/12)+1)`.
- **Test (write first):**
```js
test('summary: population and date',()=>{
  const s=Sim.createState(); Sim.placeTile(s,5,5,'plant'); Sim.placeTile(s,5,6,'house'); Sim.placeTile(s,5,7,'road');
  Sim.tick(s); Sim.tick(s);
  const sum=Sim.summary(s);
  assert.equal(sum.population,2);
  assert.equal(sum.dateLabel,'Mar, Year 1');
});
```

### Job 8 — Full visual theme
- **File:** `style.css`
- **Depends on:** Job 1
- **Build:** All CSS variables from the SPEC; layout (topbar flex, main flex, 640px grid with 2px gap on `--panel`, 40px cells, sidebar 260px); tile classes `.cell.grass-a/.grass-b/.road/.house/.shop/.park/.plant` with the pinned colors; road cell uses a repeating-linear-gradient dashed gold center line; toolbar button styles + `.selected` (accent border/text); `#toast` bottom-center pill; `#gameover` full-screen dim overlay with centered panel; `.funds-negative` red. No layout overflow at 1024×640.
- **Test:** screenshot check — the page must show: dark `#141b26` background, gold-accented top bar, a two-tone green checkerboard grid area, sidebar with six buttons; selected tool button has a gold border. (No JS yet, so grid cells may be absent — check chrome only.)

### Job 9 — Grid rendering and tile visuals
- **File:** `game.js`, `test/game.test.js`
- **Depends on:** Jobs 2, 8
- **Build:** `TILE_VISUAL` map `{grass:{emoji:'',cls:'grass'}, road:{emoji:'🛣️',cls:'road'}, house:{emoji:'🏠',cls:'house'}, shop:{emoji:'🏪',cls:'shop'}, park:{emoji:'🌳',cls:'park'}, plant:{emoji:'🏭',cls:'plant'}}`; pure `tileVisual(type)`; `renderGrid()` builds 192 `.cell` divs once and `render()` updates each cell's class (grass alternates `grass-a`/`grass-b` by `(x+y)%2`) and emoji. `window.game = { state, render }` exposed for checks. Node-safe export of `tileVisual` only.
- **Test (write first, `test/game.test.js`):**
```js
const test=require('node:test'), assert=require('node:assert');
const {tileVisual}=require('../game.js');
test('tile visuals',()=>{ assert.equal(tileVisual('house').emoji,'🏠'); assert.equal(tileVisual('plant').cls,'plant'); assert.equal(tileVisual('grass').emoji,''); });
```
- **Screenshot check:** after load, 192 `.cell` divs are visible as a green checkerboard.

### Job 10 — Tool selection and click-to-place
- **File:** `game.js`
- **Depends on:** Jobs 3, 9
- **Build:** Clicking a `[data-tool]` button sets `selectedTool` and toggles `.selected` (default `road`). Clicking a cell calls `Sim.placeTile(state,x,y,selectedTool)`; on `ok:false` show `#toast` with `reason` for 1.8s; on success `render()` and update the top bar. Cells get `data-x`/`data-y`.
- **Test (page-state check, write first):** open the page; assert `document.querySelectorAll('#grid .cell').length === 192`; click `[data-tool="road"]` → it has class `selected`; click cell `(0,0)` → `#funds` text contains `490`; click cell `(0,0)` again → `#toast` is visible and funds still `490`.

### Job 11 — Simulation loop with pause/resume
- **File:** `game.js`, `index.html` (no markup change)
- **Depends on:** Jobs 6, 10
- **Build:** `setInterval` at 1000ms calling `Sim.tick(state)` then `render()` + top-bar update, only when `!paused`. `#pauseBtn` toggles `paused` and its label (`⏸ Pause` / `▶ Play`). Expose `window.game.paused`.
- **Test (page-state check, write first):** open page; read `window.game.state.tick`; click `#pauseBtn`; wait 2.2s; assert `tick` unchanged; click again; wait 2.2s; assert `tick` increased by ≥ 2.

### Job 12 — Top bar live update
- **File:** `game.js`
- **Depends on:** Jobs 7, 11
- **Build:** `updateTopBar()` writes `#funds` (`$` + value, toggles `.funds-negative` when < 0), `#population`, `#happiness` (number + face emoji: 😞 <34, 😐 <67, 😊 ≥67), `#date` from `Sim.summary(state).dateLabel`. Called after every render and tick.
- **Test (page-state check, write first):** open page; place a plant, a house and a road next to it; wait 2.5s; assert `#date` matches `/^[A-Za-z]{3}, Year \d+$/`; assert `#population` text is a number ≥ 1; assert `#happiness` contains one of 😞😐😊.

### Job 13 — Bankruptcy overlay and restart
- **File:** `game.js`
- **Depends on:** Jobs 6, 12
- **Build:** After each tick, if `state.bankrupt`, show `#gameover` (remove `hidden`). `#restartBtn` replaces `window.game.state` with `Sim.createState()`, re-renders, hides overlay, resets pause.
- **Test (page-state check, write first):** open page; set `window.game.state.funds = -100` via console; wait 1.2s; assert `#gameover` is visible; click `#restartBtn`; assert `#gameover` hidden and `#funds` shows `$500`.

### Job 14 — Sidebar content: how to play and legend
- **File:** `index.html`, `style.css`
- **Depends on:** Job 8
- **Build:** Fill the sidebar: "How to play" with three bullets ("Houses and shops need power and a neighboring road", "Parks make nearby houses happier", "Go broke past −$100 and it's game over"); a legend listing the six tiles with emoji and cost; tool buttons show emoji + name + cost.
- **Test:** extend `test/static.test.js`: assert `index.html` contains `How to play`, `data-tool="bulldoze"` with `Free`, and all six tool emojis (🛣️🏠🏪🌳🏭🚜 or 🧹 for bulldoze — use 🧹). Run `node --test` → green.

### Job 15 — Full test suite green
- **File:** `test/sim.test.js` (add edge cases only)
- **Depends on:** Jobs 2–7
- **Build:** Add edge tests: bulldozing grass is a free no-op; placing beyond bounds; `cityHappiness` with mixed houses; `summary` at tick 12 → `'Jan, Year 2'`; occupant decline when happiness < 20 (house with no road loses occupants after seeding `occupants=3`).
- **Test:** `node --test` exits 0 with all suites passing.

### Job 16 — Final screenshot acceptance
- **File:** none (verification only)
- **Depends on:** Jobs 1–15
- **Build:** Nothing. Open the page, place a small starter city via scripted clicks (plant at (5,5), house at (5,6), road at (5,7), park at (6,6)), wait 3 seconds, screenshot.
- **Test (screenshot must show):** dark page; gold-accented top bar with four stats and a date later than "Jan, Year 1"; a 16×12 two-tone green grid containing a 🏭, 🏠, 🛣️ and 🌳 on their colored tiles; sidebar with six tool buttons, the road tool selected (gold border), "How to play" and legend visible; no console errors.

**Build order:** 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11 → 12 → 13 → 14 → 15 → 16. Jobs 8 and 2–7 can proceed in parallel; everything else is sequential.