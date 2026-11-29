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

# JOBS

### Job 1 — Simulation core: state, tools, placement
- **File:** sim.js (new), test/sim.test.js (new)
- **Depends on:** none
- **Build:** Create `sim.js` as a UMD-ish module (`module.exports` in Node, `window.Sim` in the browser). Export: `GRID_W=16`, `GRID_H=12`, `START_FUNDS=500`, `BANKRUPT_THRESHOLD=-100`; `TOOLS` = road {name:'Road',cost:10,emoji:'🛣️'}, house {name:'House',cost:20,emoji:'🏠'}, shop {name:'Shop',cost:50,emoji:'🏪'}, park {name:'Park',cost:15,emoji:'🌳'}, plant {name:'Power Plant',cost:100,emoji:'🏭'}, bulldoze {name:'Bulldoze',cost:0,emoji:'🔨'}; `TOOL_ORDER` = ['road','house','shop','park','plant','bulldoze']; `createState()` → `{funds:500, grid: 12 rows × 16 cells of null, month:1, year:2025, paused:false, bankrupt:false}`; `inBounds(x,y)`; `cellAt(state,x,y)`; `applyTool(state,x,y,toolId)` → returns `{ok, reason, message}`. Rules: out-of-bounds/unknown tool → `{ok:false, reason:'unknown'}`; bulldoze on occupied cell → set cell null, `{ok:true, reason:'bulldozed'}`; bulldoze on empty cell → `{ok:false, reason:'empty', message:'Nothing to bulldoze'}`; other tool on occupied cell → `{ok:false, reason:'occupied', message:'Tile is occupied'}`; other tool with insufficient funds → `{ok:false, reason:'funds', message:'Not enough funds'}`; otherwise deduct cost, set cell `{type: toolId, occupants: 0}`, return `{ok:true, reason:'placed'}`. Bulldoze deducts/refunds nothing.
- **Test (node, test/sim.test.js):**
```js
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const Sim = require(path.join(__dirname, '..', 'sim.js'));

test('createState starts at $500 with an empty 16x12 grid', () => {
  const s = Sim.createState();
  assert.strictEqual(s.funds, 500);
  assert.strictEqual(s.month, 1);
  assert.strictEqual(s.year, 2025);
  assert.strictEqual(s.paused, false);
  assert.strictEqual(s.bankrupt, false);
  assert.strictEqual(s.grid.length, 12);
  assert.strictEqual(s.grid[0].length, 16);
  assert.strictEqual(s.grid.flat().filter(Boolean).length, 0);
});

test('road placement deducts $10 and occupies the cell', () => {
  const s = Sim.createState();
  const r = Sim.applyTool(s, 3, 4, 'road');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.funds, 490);
  assert.strictEqual(s.grid[4][3].type, 'road');
});

test('placing on an occupied cell fails and changes nothing', () => {
  const s = Sim.createState();
  Sim.applyTool(s, 3, 4, 'road');
  const before = JSON.stringify(s.grid);
  const r = Sim.applyTool(s, 3, 4, 'road');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'occupied');
  assert.strictEqual(s.funds, 490);
  assert.strictEqual(JSON.stringify(s.grid), before);
});

test('not enough funds fails without changing state', () => {
  const s = Sim.createState();
  s.funds = 5;
  const r = Sim.applyTool(s, 2, 2, 'house');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'funds');
  assert.strictEqual(s.funds, 5);
  assert.strictEqual(s.grid[2][2], null);
});

test('bulldoze clears an occupied tile but not an empty one', () => {
  const s = Sim.createState();
  Sim.applyTool(s, 1, 1, 'house');
  assert.strictEqual(s.funds, 480);
  const cleared = Sim.applyTool(s, 1, 1, 'bulldoze');
  assert.strictEqual(cleared.ok, true);
  assert.strictEqual(s.grid[1][1], null);
  assert.strictEqual(s.funds, 480);
  const empty = Sim.applyTool(s, 1, 1, 'bulldoze');
  assert.strictEqual(empty.ok, false);
  assert.strictEqual(s.funds, 480);
});
```

### Job 2 — Simulation logic: power, adjacency, happiness
- **File:** sim.js (append), test/sim.test.js (append)
- **Depends on:** 1
- **Build:** Append to sim.js. `plantsList(state)` (all cells with type 'plant'); `isPowered(state,x,y)` (true if any plant is within Euclidean distance ≤ 3); `hasAdjacentRoad(state,x,y)` (4-direction neighbors, only cardinal moves); `hasParkWithin(state,x,y,chebyshev)` (any park cell with max(|dx|,|dy|) ≤ chebyshev); `houseHappiness(state,x,y)` — returns null if not a house; base 50, +20 if powered, +15 if a park is within Chebyshev distance ≤ 2, −25 if no adjacent road, clamped 0–100; `isWorking(state,x,y)` — cell is house or shop AND isPowered AND hasAdjacentRoad; `cityHappiness(state)` — average of houseHappiness over all houses (0 if no houses); `population(state)` — sum of house occupants. Do not change existing functions.
- **Test (node, test/sim.test.js):**
```js
test('power: Euclidean distance <= 3 from a plant', () => {
  const s = Sim.createState();
  s.grid[0][0] = { type: 'plant', occupants: 0 };
  assert.strictEqual(Sim.isPowered(s, 3, 0), true);
  assert.strictEqual(Sim.isPowered(s, 3, 1), false);
  assert.strictEqual(Sim.isPowered(s, 2, 2), true);
  assert.strictEqual(Sim.isPowered(s, 4, 0), false);
});

test('road adjacency is 4-direction only', () => {
  const s = Sim.createState();
  s.grid[2][4] = { type: 'road', occupants: 0 };
  assert.strictEqual(Sim.hasAdjacentRoad(s, 3, 2), true);
  assert.strictEqual(Sim.hasAdjacentRoad(s, 4, 2), false);
});

test('park proximity is Chebyshev <= 2', () => {
  const s = Sim.createState();
  s.grid[0][0] = { type: 'park', occupants: 0 };
  assert.strictEqual(Sim.hasParkWithin(s, 2, 2, 2), true);
  assert.strictEqual(Sim.hasParkWithin(s, 2, 3, 2), false);
});

test('house happiness: powered + park nearby - 25 if no adjacent road', () => {
  const t1 = Sim.createState();
  t1.grid[2][1] = { type: 'plant', occupants: 0 };   // x=1,y=2
  t1.grid[0][3] = { type: 'park', occupants: 0 };     // x=3,y=0
  t1.grid[2][3] = { type: 'house', occupants: 0 };    // x=3,y=2
  assert.strictEqual(Sim.houseHappiness(t1, 3, 2), 60); // 50+20+15-25

  const t2 = Sim.createState();
  t2.grid[2][1] = { type: 'plant', occupants: 0 };
  t2.grid[3][3] = { type: 'road', occupants: 0 };
  t2.grid[2][3] = { type: 'house', occupants: 0 };
  assert.strictEqual(Sim.houseHappiness(t2, 3, 2), 70); // 50+20, no park, adjacent road

  const t3 = Sim.createState();
  t3.grid[2][3] = { type: 'house', occupants: 0 };
  assert.strictEqual(Sim.houseHappiness(t3, 3, 2), 25); // 50-25
});

test('city happiness averages houses; 0 when no houses', () => {
  const empty = Sim.createState();
  assert.strictEqual(Sim.cityHappiness(empty), 0);
  const s = Sim.createState();
  s.grid[2][1] = { type: 'plant', occupants: 0 };   // x=1,y=2
  s.grid[0][3] = { type: 'park', occupants: 0 };    // x=3,y=0
  s.grid[2][3] = { type: 'house', occupants: 0 };   // happiness 60
  s.grid[10][10] = { type: 'house', occupants: 0 }; // happiness 25
  assert.strictEqual(Sim.cityHappiness(s), 42.5);
});

test('population sums house occupants', () => {
  const s = Sim.createState();
  assert.strictEqual(Sim.population(s), 0);
  s.grid[1][1] = { type: 'house', occupants: 4 };
  s.grid[2][2] = { type: 'house', occupants: 1 };
  assert.strictEqual(Sim.population(s), 5);
});
```

### Job 3 — Simulation logic: monthly tick
- **File:** sim.js (append), test/sim.test.js (append)
- **Depends on:** 1, 2
- **Build:** Append `tick(state)` and export it. For each house cell: if `isWorking(state,x,y)`, funds += 3; occupants +1 (max 6) if houseHappiness ≥ 40; occupants −1 (min 0) if houseHappiness < 20. For each shop cell: if isWorking, funds += 6. For each plant: funds -= 5. For each park: funds -= 1. Then month++ (wraps 12 → 1 and year++). Then if funds ≤ −100, set `bankrupt = true`. Return state. Do not change existing functions.
- **Test (node, test/sim.test.js):**
```js
test('tick: working house adds $3 tax and grows 1 occupant', () => {
  const s = Sim.createState();
  s.grid[1][1] = { type: 'plant', occupants: 0 };   // x=1,y=1
  s.grid[1][2] = { type: 'road', occupants: 0 };    // x=2,y=1 (north of house)
  s.grid[2][2] = { type: 'house', occupants: 2 };   // x=2,y=2
  const funds0 = s.funds;
  Sim.tick(s);
  assert.strictEqual(s.grid[2][2].occupants, 3);
  assert.strictEqual(s.funds, funds0 + 3 - 5); // +3 tax, -5 plant upkeep
  assert.strictEqual(s.month, 2);
});

test('tick: working shop adds $6, park costs $1, plant costs $5', () => {
  const s = Sim.createState();
  s.grid[2][2] = { type: 'plant', occupants: 0 };   // x=2,y=2
  s.grid[2][3] = { type: 'road', occupants: 0 };    // x=3,y=2
  s.grid[3][3] = { type: 'shop', occupants: 0 };    // x=3,y=3, adjacent to road
  s.grid[3][5] = { type: 'park', occupants: 0 };    // x=5,y=3
  const funds0 = s.funds;
  Sim.tick(s);
  assert.strictEqual(s.funds, funds0 + 6 - 5 - 1);
  assert.strictEqual(s.month, 2);
});

test('tick: unpowered house earns nothing and does not grow', () => {
  const s = Sim.createState();
  s.grid[5][5] = { type: 'house', occupants: 1 };
  Sim.tick(s);
  assert.strictEqual(s.grid[5][5].occupants, 1);
  assert.strictEqual(s.funds, 500);
});

test('tick: upkeep subtracts every month', () => {
  const s = Sim.createState();
  s.grid[0][0] = { type: 'plant', occupants: 0 };
  s.grid[1][0] = { type: 'park', occupants: 0 };
  const funds0 = s.funds;
  Sim.tick(s);
  assert.strictEqual(s.funds, funds0 - 6);
});

test('tick: funds <= -100 sets bankrupt flag and month advances', () => {
  const s = Sim.createState();
  s.funds = -95;
  s.grid[0][0] = { type: 'plant', occupants: 0 };
  Sim.tick(s);
  assert.strictEqual(s.funds, -100);
  assert.strictEqual(s.bankrupt, true);
  assert.strictEqual(s.month, 2);
});

test('tick: month wraps to January and year increments', () => {
  const s = Sim.createState();
  s.month = 12;
  s.year = 2025;
  Sim.tick(s);
  assert.strictEqual(s.month, 1);
  assert.strictEqual(s.year, 2026);
});
```

### Job 4 — index.html + styles.css: layout, palette, sidebar shell
- **File:** index.html (new), styles.css (new), test/static.test.js (new)
- **Depends on:** none
- **Build:** Create `index.html`: full-viewport dark body; `header#topbar` (56px, gold-accented: gold brand text + accent bottom border) with brand "Pocket Metro", four stats — markup `<div class="stat"><span class="label">Funds</span><span class="value" id="stat-funds">$500</span></div>` (same pattern for `#stat-pop` starting "0", `#stat-happiness` starting "0", `#stat-date` starting "Jan 2025"), and `<button id="pause-btn" aria-label="Pause or resume simulation">⏸</button>`; `main` flex row containing `#board-wrap` (which holds an empty `#grid` div) and `aside#sidebar` (260px) with sections: **Build** (six `.tool-btn` buttons with `data-tool="road"|"house"|"shop"|"park"|"plant"|"bulldoze"`, each showing emoji+name and a cost label: Road $10, House $20, Shop $50, Park $15, Power Plant $100, Bulldoze Free), **How to play** (three `<li>` rules: pick a tool then click a tile; houses and shops need power and an adjacent road to work; watch funds/happiness/date and avoid bankruptcy at −$100), **Legend** (small rows: 🛣️ Road, 🏠 House, 🏪 Shop, 🌳 Park, 🏭 Power Plant). Plus `#toast` (empty, initially hidden) and `#bankrupt-overlay.hidden` containing a card with `<h1>Bankrupt!</h1>`, a paragraph, and `<button id="restart-btn">Restart</button>`. Link `styles.css`; scripts `sim.js`, then `app.js`, in that order. Create `styles.css` with: CSS variables `--bg:#141b26; --panel:#1f2a3a; --panel2:#26334a; --line:#33415c; --text:#e8e3d3; --muted:#9aa7bd; --accent:#ffd166; --good:#7bd88f; --bad:#ff6b6b;`; `body { background: var(--bg); color: var(--text); font-family: "Trebuchet MS", Verdana, sans-serif; height:100vh; overflow:hidden; display:flex; flex-direction:column; }`; `#topbar { height:56px; }` flex row with brand (accent gold, bold), `.stats` flex with muted labels and values, pause button styled; `main { flex:1; display:flex; min-height:0; }`; `#board-wrap { flex:1; display:flex; align-items:center; justify-content:center; padding:16px; overflow:auto; }`; `#grid { display:grid; grid-template-columns:repeat(16, 40px); gap:2px; padding:8px; background:var(--panel2); border:1px solid var(--line); border-radius:12px; width:max-content; }`; `.cell { width:40px; height:40px; display:flex; align-items:center; justify-content:center; font-size:22px; line-height:1; border-radius:4px; cursor:pointer; user-select:none; }` with `.cell.grass-a { background:#2e5b41; }`, `.cell.grass-b { background:#346549; }`, `.cell.road { background-color:#3b4252; background-image:linear-gradient(90deg, var(--accent) 60%, transparent 40%); background-size:14px 3px; background-repeat:repeat-x; background-position:center; }`, `.cell.house{background:#6b4f2a}`, `.cell.shop{background:#274b63}`, `.cell.park{background:#2f5d43}`, `.cell.plant{background:#5a2f33}`; `.cell:hover { outline:2px dashed var(--accent); }`; `#sidebar { width:260px; flex:0 0 260px; background:var(--panel); border-left:1px solid var(--line); padding:14px; overflow-y:auto; display:flex; flex-direction:column; gap:14px; }`; `.tool-btn { width:100%; display:flex; justify-content:space-between; align-items:center; background:var(--panel2); border:1px solid var(--line); border-radius:8px; padding:8px 10px; color:var(--text); font-size:14px; cursor:pointer; }` `.tool-btn.selected { border:2px solid var(--accent); color:var(--accent); }` `.tool-btn.selected .cost { color:var(--accent); }` `.cost { color:var(--muted); }`; `#stat-funds.negative { color:var(--bad); }`; `#toast { position:fixed; left:16px; bottom:16px; background:var(--panel2); border:1px solid var(--bad); color:var(--text); padding:10px 14px; border-radius:8px; opacity:0; transform:translateY(8px); transition:all .18s ease; pointer-events:none; z-index:50; }` `#toast.show { opacity:1; transform:none; }`; `#bankrupt-overlay { position:fixed; inset:0; background:rgba(10,14,20,0.82); display:flex; align-items:center; justify-content:center; z-index:100; }` `#bankrupt-overlay.hidden { display:none; }` `#restart-btn { background:var(--accent); color:#141b26; border:none; padding:10px 22px; border-radius:8px; font-weight:700; cursor:pointer; }`; How-to and Legend styles (small, muted, emoji spans). No external fonts or images.
- **Test (node, test/static.test.js):**
```js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8').toLowerCase();
const sim = require(path.join(root, 'sim.js'));

test('palette CSS variables match spec', () => {
  for (const hex of ['#141b26','#1f2a3a','#26334a','#33415c','#e8e3d3','#9aa7bd','#ffd166','#7bd88f','#ff6b6b']) {
    assert.ok(css.includes(hex), 'missing color ' + hex);
  }
  for (const name of ['--bg','--panel','--panel2','--line','--text','--muted','--accent','--good','--bad']) {
    assert.ok(css.includes(name), 'missing variable ' + name);
  }
});

test('layout dimensions match spec', () => {
  assert.ok(css.includes('56px'), 'top bar 56px');
  assert.ok(css.includes('260px'), 'sidebar 260px');
  assert.ok(css.includes('40px'), 'cells 40px');
  assert.ok(css.includes('gap: 2px') || css.includes('gap:2px'), 'gap 2px');
  assert.ok(css.includes('#grid'), 'grid styled');
});

test('grass checkerboard and road colors present', () => {
  assert.ok(css.includes('#2e5b41'), 'grass-a');
  assert.ok(css.includes('#346549'), 'grass-b');
  assert.ok(css.includes('#3b4252'), 'road');
  assert.ok(css.includes('#6b4f2a'), 'house');
  assert.ok(css.includes('#274b63'), 'shop');
  assert.ok(css.includes('#2f5d43'), 'park');
  assert.ok(css.includes('#5a2f33'), 'plant');
});

test('html structure and link order', () => {
  assert.ok(html.includes('styles.css'), 'styles.css linked');
  assert.ok(html.includes('sim.js'), 'sim.js linked');
  assert.ok(html.includes('app.js'), 'app.js linked');
  assert.ok(html.indexOf('sim.js') < html.indexOf('app.js'), 'sim.js before app.js');
  assert.ok(!/<script[^>]+src="https?:/.test(html), 'no external scripts');
  assert.ok(!/<link[^>]+href="https?:/.test(html), 'no external styles');
});

test('sidebar has six tool buttons and required sections', () => {
  for (const id of ['road','house','shop','park','plant','bulldoze']) {
    assert.ok(html.includes('data-tool="' + id + '"'), 'missing button ' + id);
  }
  assert.match(html, /Build/i);
  assert.match(html, /How to play/i);
  assert.match(html, /Legend/i);
});

test('tool costs match spec', () => {
  assert.strictEqual(sim.TOOLS.road.cost, 10);
  assert.strictEqual(sim.TOOLS.house.cost, 20);
  assert.strictEqual(sim.TOOLS.shop.cost, 50);
  assert.strictEqual(sim.TOOLS.park.cost, 15);
  assert.strictEqual(sim.TOOLS.plant.cost, 100);
  assert.strictEqual(sim.TOOLS.bulldoze.cost, 0);
});
```
- **Test (page):**
```js
(async () => {
  const errors = window.__consoleErrors || [];
  if (errors.length) throw new Error('console errors: ' + errors.join('; '));
  const buttons = document.querySelectorAll('.tool-btn');
  if (buttons.length !== 6) throw new Error('expected 6 tool buttons, got ' + buttons.length);
  if (!document.getElementById('topbar')) throw new Error('missing topbar');
  if (!document.getElementById('grid')) throw new Error('missing grid');
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) throw new Error('missing sidebar');
  if (!/How to play/i.test(sidebar.textContent)) throw new Error('sidebar missing How to play');
  if (!/Legend/i.test(sidebar.textContent)) throw new Error('sidebar missing Legend');
  const overlay = document.getElementById('bankrupt-overlay');
  if (!overlay || !overlay.classList.contains('hidden')) throw new Error('bankrupt overlay should start hidden');
  if (document.getElementById('toast').classList.contains('show')) throw new Error('toast should start hidden');
})()
```

### Job 5 — app.js: grid construction, render, console-error capture
- **File:** app.js (new)
- **Depends on:** 1, 4
- **Build:** Create `app.js` in an IIFE. `const Sim = window.Sim; let state = Sim.createState(); let selectedTool = 'road';`. `window.__consoleErrors = []`; capture errors: `window.addEventListener('error', ...)` and `'unhandledrejection'` pushing message to `__consoleErrors`, and wrap `console.error` to push its joined arguments (call the original too). Build grid cells into `#grid`: 192 `.cell` divs with `data-x`/`data-y` and class `cell grass-a` or `grass-b` by `(x+y)%2`. `render()` updates: each cell (class `cell <type>` when occupied, textContent emoji, else `cell grass-*` and empty textContent); `#stat-funds` text (`$n` or `-$n`, toggles `.negative` when funds < 0); `#stat-pop` (Sim.population), `#stat-happiness` (Math.round(Sim.cityHappiness)), `#stat-date` (`Jan 2025`-style: short month name + year); toolbar `.selected` class toggles by `data-tool === selectedTool`; `#pause-btn` text `▶` when paused else `⏸`; `#bankrupt-overlay` `.hidden` toggling by `state.bankrupt`; `window.__state = state`. Call `buildGrid(); render();` at the end. Also expose `window.__sim = Sim`.
- **Test (page):**
```js
(async () => {
  const errors = window.__consoleErrors || [];
  if (errors.length) throw new Error('console errors: ' + errors.join('; '));
  const cells = document.querySelectorAll('#grid .cell');
  if (cells.length !== 192) throw new Error('expected 192 cells, got ' + cells.length);
  const selected = document.querySelector('.tool-btn.selected');
  if (!selected) throw new Error('no toolbar tool selected by default');
  if (selected.getAttribute('data-tool') !== 'road') throw new Error('default tool should be road, got ' + selected.getAttribute('data-tool'));
  if (document.getElementById('stat-funds').textContent.trim() !== '$500') throw new Error('funds text wrong: ' + document.getElementById('stat-funds').textContent);
  if (document.getElementById('stat-pop').textContent.trim() !== '0') throw new Error('pop should be 0');
  if (!/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}$/.test(document.getElementById('stat-date').textContent.trim()))
    throw new Error('bad date format: ' + document.getElementById('stat-date').textContent);
})()
```

### Job 6 — app.js: toolbar selection + cell placement + toast
- **File:** app.js (extend)
- **Depends on:** 5
- **Build:** Extend app.js (keep the existing code). Add `showToast(message)`: sets `#toast` textContent, adds `.show`, clears/re-creates a ~1800ms timeout that removes `.show`. Wire `#grid` click (delegated): `e.target.closest('.cell')` → read `data-x`/`data-y` → `Sim.applyTool(state, x, y, selectedTool)` → if `!result.ok`, `showToast(result.message)` → `render()`. Wire each `.tool-btn` click: set `selectedTool = btn.dataset.tool`, `render()`. Do not remove anything from the Job 5 file.
- **Test (page):**
```js
(async () => {
  await user.click('[data-tool="road"]');
  const btn = document.querySelector('[data-tool="road"]');
  if (!btn.classList.contains('selected')) throw new Error('road button not selected after click');
  const borderColor = getComputedStyle(btn).borderTopColor;
  if (!/rgb\(255,\s*209,\s*102\)/.test(borderColor)) throw new Error('selected tool should have gold accent border, got ' + borderColor);
  await user.click('#grid .cell[data-x="2"][data-y="2"]');
  const cell = document.querySelector('#grid .cell[data-x="2"][data-y="2"]');
  if (!cell.classList.contains('road')) throw new Error('cell not placed as road');
  if (!cell.textContent.includes('🛣️')) throw new Error('road emoji missing');
  if (document.getElementById('stat-funds').textContent.trim() !== '$490')
    throw new Error('funds not $490: ' + document.getElementById('stat-funds').textContent);
  await user.click('#grid .cell[data-x="2"][data-y="2"]');
  const toast = document.getElementById('toast');
  if (!toast.classList.contains('show')) throw new Error('toast should show on invalid placement');
  if (!/occupied/i.test(toast.textContent)) throw new Error('unexpected toast: ' + toast.textContent);
  if (document.getElementById('stat-funds').textContent.trim() !== '$490') throw new Error('funds changed on invalid placement');
})()
```

### Job 7 — app.js: simulation loop, pause/resume, restart
- **File:** app.js (extend)
- **Depends on:** 6
- **Build:** Extend app.js (keep Job 6 code). In the IIFE: `setInterval(() => { if (state.paused || state.bankrupt) return; Sim.tick(state); render(); }, 1000);`. Wire `#pause-btn` click: if `state.bankrupt` do nothing; else toggle `state.paused`, `render()`. Wire `#restart-btn` click: `state = Sim.createState(); selectedTool = 'road'; render();`. Keep `__state`/`__consoleErrors`/`__sim`. Ensure every render resets the toast state if needed.
- **Test (page):**
```js
(async () => {
  const start = { m: window.__state.month, y: window.__state.year };
  await user.wait(3200);
  const elapsed = (window.__state.year - start.y) * 12 + (window.__state.month - start.m);
  if (elapsed < 2) throw new Error('date advanced only ' + elapsed + ' months');
  await user.click('#pause-btn');
  const before = { m: window.__state.month, y: window.__state.year };
  await user.wait(1500);
  const after = { m: window.__state.month, y: window.__state.year };
  if (after.m !== before.m || after.y !== before.y) throw new Error('date advanced while paused');
  if (document.getElementById('pause-btn').textContent.trim() !== '▶') throw new Error('pause button should show resume icon');
  await user.click('#pause-btn');
  const beforeResume = { m: window.__state.month, y: window.__state.year };
  await user.wait(2600);
  const afterResume = { m: window.__state.month, y: window.__state.year };
  const resumed = (afterResume.y - beforeResume.y) * 12 + (afterResume.m - beforeResume.m);
  if (resumed < 1) throw new Error('date did not advance after resume');
})()
```

### Job 8 — Acceptance: person plays the game start to finish
- **File:** none (no code changes)
- **Depends on:** 7
- **Build:
