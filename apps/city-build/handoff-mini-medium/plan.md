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

### Job 1 — sim: state + placement
- **File:** sim.js
- **Depends on:** none
- **Build:** Write `sim.js` as a plain classic script (no modules, no imports) that works in the browser via a `<script>` tag and in node via `module.exports`. It exposes: constants `ROWS=12`, `COLS=16`, `START_FUNDS=500`, `BANKRUPT_AT=-100`, `TOOLS = { road:{cost:10,name:'Road',glyph:'🛣️'}, house:{cost:20,name:'House',glyph:'🏠'}, shop:{cost:50,name:'Shop',glyph:'🏪'}, park:{cost:15,name:'Park',glyph:'🌳'}, plant:{cost:100,name:'Power Plant',glyph:'🏭'}, bulldoze:{cost:0,name:'Bulldoze',glyph:'🗑️'} }`. Functions: `createState()` returning a fresh state `{ funds:500, grid: ROWS×COLS of nulls, month:1, year:1, running:true, bankrupt:false }`; `canPlace(state,r,c,tool)` returning `{ok, message}`; `place(state,r,c,tool)` that returns `{ok, message, state}` — for bulldoze, removes the tile (no cost, fails if empty: "Nothing to bulldoze"); otherwise requires an empty cell ("Tile occupied") and `funds >= cost` ("Not enough funds"); on success writes the tile `{type:tool}` (house tiles also `{pop:0}`) and deducts cost. Guard `if (typeof module !== 'undefined' && module.exports) module.exports = { ROWS, COLS, START_FUNDS, BANKRUPT_AT, TOOLS, createState, canPlace, place };` at the end. Do NOT add the simulation tick yet.
- **Test (node, test/sim.test.js):**
```js
const nodeTest = require('node:test');
const assert = require('node:assert');
const { ROWS, COLS, TOOLS, createState, canPlace, place } = require('../sim.js');

nodeTest('createState starts at 500, month 1 year 1, flat 12x16 grid', () => {
  const s = createState();
  assert.equal(s.funds, 500);
  assert.equal(s.month, 1);
  assert.equal(s.year, 1);
  assert.equal(s.grid.length, ROWS);
  assert.equal(s.grid[0].length, COLS);
  assert.equal(s.bankrupt, false);
});

nodeTest('road placement deducts 10 and writes the tile', () => {
  const s = createState();
  const r = place(s, 5, 5, 'road');
  assert.ok(r.ok);
  assert.equal(s.funds, 490);
  assert.equal(s.grid[5][5].type, 'road');
});

nodeTest('occupied tile is rejected with nothing changed', () => {
  const s = createState();
  place(s, 5, 5, 'road');
  const r = place(s, 5, 5, 'house');
  assert.equal(r.ok, false);
  assert.match(r.message, /occupied/i);
  assert.equal(s.funds, 490);
});

nodeTest('insufficient funds is rejected', () => {
  const s = createState();
  s.funds = 5;
  const r = place(s, 0, 0, 'road');
  assert.equal(r.ok, false);
  assert.match(r.message, /funds/i);
});

nodeTest('bulldoze removes a tile and costs nothing; bulldozing empty fails', () => {
  const s = createState();
  place(s, 2, 2, 'park');
  const ok = place(s, 2, 2, 'bulldoze');
  assert.ok(ok.ok, 'bulldoze should succeed');
  assert.equal(s.grid[2][2], null);
  assert.equal(s.funds, 485);
  const fail = place(s, 2, 2, 'bulldoze');
  assert.equal(fail.ok, false);
});
```
- **Spec note:** bulldozing an empty tile is not explicitly listed in the spec; it is treated as an invalid placement with the toast ("Nothing to bulldoze").

### Job 2 — sim: tick, work, happiness
- **File:** sim.js
- **Depends on:** Job 1
- **Build:** Extend `sim.js` (keep all Job 1 code). Add: `isPowered(state,r,c)` — true if any plant tile within Euclidean distance ≤ 3; `adjacentRoad(state,r,c)` — any 4-directional neighbor is a road; `isWorking(state,r,c)` — powered AND adjacentRoad; `houseHappiness(state,r,c)` — base 50, +20 if powered, +15 if any park within Chebyshev distance ≤ 2 (max of |dr|,|dc| ≤ 2), −25 if no adjacent road, clamp 0–100; `cityHappiness(state)` — average of houseHappiness across placed houses, or 0 if no houses; `population(state)` — sum of house pops; `tick(state)` — if bankrupt, return unchanged; compute `cityHappiness` once, then per tile: plant → upkeep 5; park → upkeep 1; working house → income 3; working shop → income 6. Add `income − upkeep` to funds. Then for each working house: if happiness ≥ 40 and pop < 6 → pop++; else if happiness < 20 and pop > 0 → pop−−. Then advance the date: month++ (12 → 1, year++). If funds ≤ −100 → bankrupt = true. Return the state. Export the new functions alongside the old ones.
- **Test (node, test/sim.test.js):**
```js
const { tick, houseHappiness, cityHappiness, isPowered, isWorking, population } = require('../sim.js');

nodeTest('plant powers within Euclidean distance 3 only', () => {
  const s = createState();
  s.grid[0][0] = { type: 'plant' };
  assert.ok(isPowered(s, 0, 3));
  assert.ok(isPowered(s, 0, 0));
  assert.ok(!isPowered(s, 0, 4));
  assert.ok(!isPowered(s, 3, 3));
});

nodeTest('house happiness: base 50, +20 powered, +15 park within Chebyshev 2, -25 no road', () => {
  const s = createState();
  s.grid[5][0] = { type: 'plant' };      // powers house at (4,1): dist sqrt(1+1) ~1.41
  s.grid[5][2] = { type: 'park' };        // Chebyshev distance 1 from house
  s.grid[4][1] = { type: 'house', pop: 0 };
  // no road adjacent -> -25
  assert.equal(houseHappiness(s, 4, 1), 50 + 20 + 15 - 25);
  s.grid[5][1] = { type: 'road' };        // adjacent to house
  assert.equal(houseHappiness(s, 4, 1), 50 + 20 + 15); // 85
});

nodeTest('city happiness averages houses, 0 when none', () => {
  const s = createState();
  s.grid[5][5] = { type: 'park' }; // no houses yet
  assert.equal(cityHappiness(s), 0);
  s.grid[5][5] = { type: 'house', pop: 0 };
  assert.equal(cityHappiness(s), 50);
});

nodeTest('working house +$3, working shop +$6, plant upkeep -$5, park upkeep -$1, growth, bankruptcy', () => {
  const s = createState();
  s.grid[5][2] = { type: 'plant' };
  s.grid[5][4] = { type: 'road' };
  s.grid[4][4] = { type: 'house', pop: 0 };   // powered (dist ~2.24) + adjacent road
  s.grid[5][3] = { type: 'shop' };            // adjacent to road (5,4), powered
  const before = s.funds;
  tick(s);
  assert.equal(s.funds, before + 3 + 6 - 5);
  assert.equal(s.grid[4][4].pop, 1);          // happiness 70 >= 40, grew
  assert.equal(population(s), 1);
});

nodeTest('house not working without road earns nothing and does not grow', () => {
  const s = createState();
  s.grid[5][2] = { type: 'plant' };
  s.grid[5][0] = { type: 'house', pop: 0 };   // powered, but no road
  tick(s);
  assert.equal(s.funds, 500 - 5); // only plant upkeep
  assert.equal(s.grid[5][0].pop, 0);
});

nodeTest('bankrupt at funds <= -100, date rolls year, bankrupt is sticky', () => {
  const s = createState();
  s.month = 12; s.year = 3;
  for (let i = 0; i < 5; i++) { s.grid[0][i] = { type: 'plant' }; }
  s.funds = 0;
  tick(s); tick(s); tick(s); tick(s);
  assert.equal(s.month, 4);  // year 3 -> 1 tick: Dec->Jan year 4 (start 12 + 4 ticks = 16 -> month 4, year 4)
  assert.equal(s.year, 4);
  assert.equal(s.funds, -100);
  assert.equal(s.bankrupt, true);
  const pop0 = population(s);
  tick(s);
  assert.equal(s.funds, -100); // sticky
  assert.equal(population(s), pop0);
});
```
- **Spec note:** growth/shrink (+1/−1 occupant) apply only to working houses, since the spec attaches growth to "Working house". If the builder reads "growth" as applying to all houses, the node tests are the tie-breaker.

### Job 3 — page shell: index.html (markup + styles)
- **File:** index.html
- **Depends on:** none
- **Build:** Create `index.html` from scratch (keep everything else untouched). Dark full-viewport page (`body { background: var(--bg); color: var(--text); font-family: "Trebuchet MS", Verdana, sans-serif; }`). CSS variables exactly: `--bg:#141b26; --panel:#1f2a3a; --panel2:#26334a; --line:#33415c; --text:#e8e3d3; --muted:#9aa7bd; --accent:#ffd166; --good:#7bd88f; --bad:#ff6b6b;`. Top bar `#topbar` exactly 56px tall, flex row, holds: brand "Pocket Metro" (accent), a `.stat` for funds (`#stat-funds`, includes a `.k` label "Funds" and a `<b id="funds-val">`), population (`#stat-population`), happiness (`#stat-happiness`), date (`#stat-date`), and a `#btn-pause` button (accent text). Add the rule `#stat-funds.neg { color: var(--bad); }` (or equivalent `.neg` styling) so funds turn red when negative. Main flex row: `#grid-area` (flex:1, centers a `#grid` panel with 2px gap, `grid-template-columns: repeat(16, 40px)`, each cell 40×40) and `#sidebar` (`width:260px`, border-left, background `--panel`). Sidebar contains h2 "Build", a `#toolbar` with six `<button class="tool" id="tool-{road,house,shop,park,plant,bulldoze}" data-tool="X">` buttons each showing glyph + name and cost: Road $10, House $20, Shop $50, Park $15, Power Plant $100, Bulldoze free — all full-width, `--panel2` background, 1px `--line` border, 8px radius; the `.selected` class must yield a 2px `--accent` border and `--accent` text; then h2 "How to play" with 3 bullet rules (place roads/houses/shops; houses & shops need power within 3 cells of a plant AND a road next to them; each tick = 1 month, funds at −$100 = bankrupt); then h2 "Legend" with a small list of the glyphs + names. Grid cells get `class="cell"` and `data-r`/`data-c` attributes (JS-generated in Job 4 — the container, styles and layout are all in place here). Grass classes `.grass-a`/`.grass-b` (`#2e5b41`/`#346549`) already styled; `.road{background:#3b4252}` with a dashed `--accent` center line via `::after`; `.house{background:#6b4f2a}`; `.shop{background:#274b63}`; `.park{background:#2f5d43}`; `.plant{background:#5a2f33}`; glyph font-size 22px, centered; toast div `#toast` (fixed bottom center, pointer-events none, opacity 0, z-index above everything, `.show` class makes it visible) and `#bankrupt-overlay` (fixed inset 0, semi-transparent dark backdrop, centered column, "Bankrupt!" in `--bad`, a `#btn-restart` accent button, `hidden` attribute). Do NOT add `<script>` tags yet — Job 4 adds `sim.js` and `main.js`.
- **Test (node, test/static.test.js):**
```js
const nodeTest = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

nodeTest('CSS variables and pinned palette', () => {
  for (const v of ['--bg:#141b26', '--panel:#1f2a3a', '--panel2:#26334a', '--line:#33415c', '--text:#e8e3d3', '--muted:#9aa7bd', '--accent:#ffd166', '--good:#7bd88f', '--bad:#ff6b6b']) {
    assert.ok(html.includes(v), 'missing ' + v);
  }
  assert.ok(html.includes('#2e5b41') && html.includes('#346549'));
  assert.ok(html.includes('#6b4f2a') && html.includes('#274b63') && html.includes('#2f5d43') && html.includes('#5a2f33'));
  assert.ok(html.includes('Trebuchet MS'));
  assert.match(html, /\.neg/);
});

nodeTest('layout pinned: 56px top bar, 260px sidebar, 40px cells in a 16-column grid', () => {
  assert.ok(/topbar[^}]*height:\s*56px/.test(html) || html.includes('#topbar{height:56px'));
  assert.ok(html.includes('width:260px'));
  assert.ok(/grid-template-columns:\s*repeat\(16,\s*40px\)/.test(html));
  assert.ok(html.includes('id="grid"'));
});

nodeTest('top bar has the four stats; toolbar has six tool buttons', () => {
  for (const id of ['stat-funds', 'stat-population', 'stat-happiness', 'stat-date', 'btn-pause']) {
    assert.ok(html.includes('id="' + id + '"'), 'missing ' + id);
  }
  for (const t of ['road', 'house', 'shop', 'park', 'plant', 'bulldoze']) {
    assert.ok(html.includes('id="tool-' + t + '"'), 'missing tool ' + t);
  }
});

nodeTest('sidebar sections and overlay present', () => {
  assert.ok(html.includes('How to play'));
  assert.ok(html.includes('Legend'));
  assert.ok(html.includes('id="toast"'));
  assert.ok(html.includes('id="bankrupt-overlay"') && html.includes('id="btn-restart"'));
});
```
- **Spec note:** exact styling of road cells (dashed center line + glyph), layout text wrapping, and such are not specified — the pinned values (56px top bar, 260px sidebar, 40px cells, two-tone green checkerboard) are what is checked.

### Job 4 — main.js: render, toolbar, placement, toast, top bar
- **File:** index.html, main.js
- **Depends on:** Job 2, Job 3
- **Build:** `index.html`: add `<script src="sim.js"></script>` then `<script src="main.js"></script>` inside `<body>` before `</body>`. `main.js`: on load, read `Sim = window.Sim` (or the globals exposed at top level). Build 192 cells (`#grid .cell`, `data-r`/`data-c`, `class="cell"` plus `grass-a`/`grass-b` alternating on `(r+c)%2`), append to `#grid`. Tracker: `let state = Sim.createState(); let selectedTool = null;` Toolbar: clicking a `.tool` button sets `selectedTool`, removes `.selected` from all buttons, adds it to the clicked one. Cell click: if `selectedTool` is null, do nothing; otherwise `const res = Sim.place(state, r, c, selectedTool); if (!res.ok) showToast(res.message); render();`. `render()`: per cell, set class `cell` + type class (or grass class), and textContent to the emoji glyph for road/house/shop/park/plant (empty string for bulldoze/grass). Update stats: `#funds-val` (and `#stat-funds` gets `.neg` when funds < 0), `#stat-population` = `Population: {Sim.population(state)}`, `#stat-happiness` = `Happiness: {Sim.cityHappiness(state)}`, `#stat-date` = `Month {m}, Year {y}`. Toast: `showToast(msg)` sets `#toast` text, adds `.show`, clearTimeouts prior timer, setTimeout removes `.show` after 2000ms. Initial `render()` on load. Pause/restart/clock logic comes in Job 5 — do not wire them yet.
- **Test (page):**
```js
(async () => {
  const cells = document.querySelectorAll('#grid .cell');
  if (cells.length !== 192) throw new Error('expected 192 cells, got ' + cells.length);
  if (document.querySelectorAll('#grid .cell.grass-a').length === 0 || document.querySelectorAll('#grid .cell.grass-b').length === 0) throw new Error('grass-a/grass-b classes missing');
  if (!document.querySelector('#stat-funds').textContent.includes('$500')) throw new Error('funds not $500: ' + document.querySelector('#stat-funds').textContent);
  if (!/Month 1, Year 1/.test(document.querySelector('#stat-date').textContent)) throw new Error('date wrong: ' + document.querySelector('#stat-date').textContent);
  // select road tool
  await user.click('#tool-road');
  if (!document.querySelector('#tool-road').classList.contains('selected')) throw new Error('road tool not selected');
  // place on a grass cell (5,5)
  await user.click('#grid .cell[data-r="5"][data-c="5"]');
  await user.wait(250);
  if (!document.querySelector('#stat-funds').textContent.includes('490')) throw new Error('funds not deducted: ' + document.querySelector('#stat-funds').textContent);
  const cell = document.querySelector('#grid .cell[data-r="5"][data-c="5"]');
  if (cell.textContent.trim() === '') throw new Error('no glyph rendered');
  if (!cell.classList.contains('road')) throw new Error('road cell class missing');
  // invalid placement -> toast + no change
  await user.click('#grid .cell[data-r="5"][data-c="5"]');
  await user.wait(250);
  if (!document.querySelector('#toast').textContent.toLowerCase().includes('occupied')) throw new Error('toast not shown: ' + document.querySelector('#toast').textContent);
  if (!document.querySelector('#stat-funds').textContent.includes('490')) throw new Error('invalid placement changed funds');
})()
```
- **Spec note:** the stat-number placement inside `.stat` is flexible; only the four `id`s and funds-with-bad-color are pinned.

### Job 5 — sim clock: pause, bankrupt overlay, restart
- **File:** main.js
- **Depends on:** Job 4
- **Build:** Extend `main.js`. Add `setInterval(tick, 1000)` where `tick()` is a guarded function — does nothing (or returns immediately, not ticking) when `!state.running`, `state.bankrupt`, or `document.hidden`; otherwise calls `Sim.tick(state)`, then re-renders the grid/stats. When `state.bankrupt` becomes true: set `state.running = false`; show `#bankrupt-overlay` (remove `hidden`); set pause button text to "Pause". `#btn-pause` click: toggles `state.running`, updates button text ("Pause" ↔ "Resume"). `#btn-restart` click: `state = Sim.createState()`, remove `hidden` from overlay, reset pause button text to "Pause", re-render. Initial `render()` already exists; DO NOT rebuild the grid — reuse it.
- **Test (page):**
```js
(async () => {
  function totalMonths(d) { const m = /Month (\d+), Year (\d+)/.exec(d); return (+m[2]) * 12 + (+m[1]); }
  const before = document.querySelector('#stat-date').textContent;
  await user.wait(2300);
  const after = document.querySelector('#stat-date').textContent;
  const diff = totalMonths(after) - totalMonths(before);
  if (diff < 2) throw new Error('date advanced only ' + diff + ' months: ' + before + ' -> ' + after);
  // pause
  await user.click('#btn-pause');
  if (document.querySelector('#btn-pause').textContent.trim() !== 'Resume') throw new Error('pause button did not switch to Resume');
  const dPaused = document.querySelector('#stat-date').textContent;
  await user.wait(1600);
  if (document.querySelector('#stat-date').textContent !== dPaused) throw new Error('date advanced while paused');
  await user.click('#btn-pause');
  if (document.querySelector('#btn-pause').textContent.trim() !== 'Pause') throw new Error('pause button did not switch back to Pause');
})()
```
- **Test note:** the page test needs a `totalMonths` helper defined in the page's global scope. Since the page test is `(async () => { ... })()` and shares the page scope, add `function totalMonths(d) { const m = /Month (\d+), Year (\d+)/.exec(d); return (+m[2]) * 12 + (+m[1]); }` inside the test block before use.
- **Spec note:** the bankruptcy auto-trigger is reachable by the sim engine from the restart state (funds can drop through upkeep over time), which is why the acceptance job restarts the sim after the bankruptcy check; tick rate (1 month/second) is not specified and is a deliberate choice.

### Job 6 — acceptance: one start-to-finish playthrough through the user
- **File:** index.html, main.js, sim.js (only if a real bug is found; otherwise no changes)
- **Depends on:** Job 5
- **Build:** No code changes expected — a full clean-page playthrough through `user` only, exercising every item under "What a person can do": pick a tool, place tiles, invalid placement toast (occupied AND insufficient funds), live top bar (funds/population/happiness/date), pause/resume, bankruptcy overlay + restart, bulldoze. Do not edit index.html/main.js/sim.js unless the acceptance test exposes a real, reproducible failure; if it fails, return to the appropriate earlier job.
- **Test (page) — acceptance:**
```js
(async () => {
  function totalMonths(d) { const m = /Month (\d+), Year (\d+)/.exec(d); return (+m[2]) * 12 + (+m[1]); }
  // 1) Bankruptcy path on a fresh page
  await user.click('#tool-plant');
  if (!document.querySelector('#tool-plant').classList.contains('selected')) throw new Error('tool not selected');
  for (const [r, c] of [[0,0],[0,1],[0,2],[1,0],[1,1]]) await user.click('#grid .cell[data-r="' + r + '"][data-c="' + c + '"]');
  await user.wait(250);
  if (!document.querySelector('#stat-funds').textContent.includes('$0')) throw new Error('funds not $0 after 5 plants: ' + document.querySelector('#stat-funds').textContent);
  // invalid placement: not enough funds (funds $0)
  await user.click('#grid .cell[data-r="2"][data-c="2"]');
  await user.wait(200);
  if (!document.querySelector('#toast').textContent.toLowerCase().includes('funds')) throw new Error('toast missing: ' + document.querySelector('#toast').textContent);
  if (!document.querySelector('#stat-funds').textContent.includes('$0')) throw new Error('invalid placement changed funds: ' + document.querySelector('#stat-funds').textContent);
  await user.wait(4300);
  if (document.querySelector('#bankrupt-overlay').hidden) throw new Error('bankruptcy overlay not shown');
  const ff = document.querySelector('#stat-funds');
  if (!ff.classList.contains('neg') || !ff.textContent.includes('-$100')) throw new Error('funds not marked bad: ' + ff.textContent);
  await user.click('#btn-restart');
  if (!document.querySelector('#stat-funds').textContent.includes('$500')) throw new Error('funds not reset after restart');
  if (document.querySelector('#stat-date').textContent.trim() !== 'Month 1, Year 1') throw new Error('date not reset after restart');
  // 2) A fresh playthrough
  await user.click('#tool-road');
  await user.click('#grid .cell[data-r="5"][data-c="5"]');
  await user.click('#tool-plant');
  await user.click('#grid .cell[data-r="5"][data-c="4"]');
  await user.click('#tool-house');
  await user.click('#grid .cell[data-r="4"][data-c="5"]');
  // invalid placement: clicking an occupied cell shows the toast and changes nothing
  await user.click('#grid .cell[data-r="5"][data-c="5"]');
  await user.wait(200);
  if (!document.querySelector('#toast').textContent.toLowerCase().includes('occupied')) throw new Error('toast missing');
  // live top bar: date advances by >= 2 months while unpaused
  const before = document.querySelector('#stat-date').textContent;
  await user.wait(2600);
  const after = document.querySelector('#stat-date').textContent;
  if (totalMonths(after) - totalMonths(before) < 2) throw new Error('date advanced < 2 months: ' + before + ' -> ' + after);
  // live top bar: population grew (house is powered + adjacent to road)
  const popMatch = /Population:\s*(\d+)/.exec(document.querySelector('#stat-population').textContent);
  if (!popMatch || Number(popMatch[1]) < 1) throw new Error('population did not grow: ' + document.querySelector('#stat-population').textContent);
  // bulldoze: remove the house cell, reverts to plain grass
  await user.click('#tool-bulldoze');
  await user.click('#grid .cell[data-r="4"][data-c="5"]');
  await user.wait(200);
  const hcell = document.querySelector('#grid .cell[data-r="4"][data-c="5"]');
  if (hcell.classList.contains('house') || hcell.textContent.trim() !== '') throw new Error('bulldoze failed: ' + hcell.outerHTML);
  // pause / resume
  await user.click('#btn-pause');
  if (document.querySelector('#btn-pause').textContent.trim() !== 'Resume') throw new Error('pause failed');
  const dPaused = document.querySelector('#stat-date').textContent;
  await user.wait(1500);
  if (document.querySelector('#stat-date').textContent !== dPaused) throw new Error('date advanced while paused');
  await user.click('#btn-pause');
  if (document.querySelector('#btn-pause').textContent.trim() !== 'Pause') throw new Error('resume failed');
})()
```
- **Spec note:** the acceptance path waits ~4s for funds to reach −100 naturally via plant upkeep, which is the only user-driven way to reach the bankruptcy overlay without manipulating state — planned deliberately so that the bankruptcy path is exercised end-to-end.
