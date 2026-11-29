## SPEC

### One-sentence product

A single-page, top-down, flat CSS city builder where the user places roads, housing, parks, and shops on a 16x12 grid, watches money/population/happiness update each day, and can pause, speed up, reset, and inspect cells.

### Target deliverable

- One local web page.
- Preferred layout: one `index.html` with all HTML/CSS/JS inline.
- No server.
- No outside libraries, fonts, images, fetch calls, or network requests.
- Target screenshot size: `560px x 540px`.
- The map is drawn as DOM tiles, not canvas. This keeps the visual style simple and scriptable.

### What a person can do

1. Choose a tool:
   - Select
   - Remove
   - Road
   - Housing
   - Park
   - Shop
2. Click a map tile:
   - With a building tool, place that building if the tile is empty and money is sufficient.
   - With Remove, clear the tile and receive a partial refund.
   - With Select, inspect the tile and show info in `#info`.
3. Press Pause/Resume to stop or advance days.
4. Press Speed to cycle `1x`, `2x`, `4x`.
5. Press Reset to restore a clean starting state.
6. Hover the map:
   - Build tools show a yellow hover outline.
   - Remove shows a red hover outline.
   - Select shows a neutral inspection outline.

### Layout and visual style

Style: flat, dark UI around a bright top-down toy-city map.

- Page background: `#171a1b`.
- Main app background: `#252c2e`.
- Text: `#f2f4ef`.
- Muted text: `#b0b9b8`.
- Accent yellow: `#f4c95d`.
- Money green: `#7ad06b`.
- Population cyan: `#77c8d6`.
- Danger red: `#d95454`.
- Font: system sans-serif.
- HUD font: `12px` monospace or similar.
- Target app width: `536px`, centered.
- Map region:
  - Size: `512px x 384px`.
  - Grid: `16` columns by `12` rows.
  - Cell size: `32px x 32px`.
  - Tile boxes: `32px` including any inner border.
  - Inner cell border: `1px solid #75673c`.
- Toolbar:
  - Height: about `34px`.
  - Buttons: one per tool.
  - Inactive button: dark button background, light text.
  - Active tool button: background `#f4c95d`, text `#171a1b`.
- HUD:
  - One stats bar above the map.
  - Must show Money, Population, Happiness, and Day.
  - Must show values without overlap or clipping.

### Tile colors

Use exact solid background colors plus optional decorative pseudo-elements. A script can check background colors; a screenshot checks the full visual look.

| Tile type | Class | Base background color | Required look |
|---|---:|---|---|
| Empty | `.empty` | `#86c766` | grass green |
| Road | `.road` | `#6f7479` | dark gray road with a faint light dotted center pattern |
| Housing | `.house` | `#e8d5af` | cream/tan base with a red roof shape |
| Park | `.park` | `#3fa86d` | green base with darker tree dots |
| Shop | `.shop` | `#d95454` | red base with a small cream sign stripe |

Required computed background colors for tests:

- Empty: `rgb(134,199,102)`
- Road: `rgb(111,116,121)`
- Housing: `rgb(232,213,175)`
- Park: `rgb(63,168,109)`
- Shop: `rgb(217,84,84)`

### Tool costs and refunds

- Road: cost `10`
- Housing: cost `120`
- Park: cost `60`
- Shop: cost `90`
- Remove: refunds `40%` of the removed building cost, rounded down:
  - Road refund: `4`
  - Housing refund: `48`
  - Park refund: `24`
  - Shop refund: `36`

### Initial state

- Grid: all empty.
- Money: `2000`
- Day: `1`
- Population: `0`
- Happiness: `50`
- Paused: `true`
- Speed: `1`
- Selected tool: `select`

### Test-facing page state

Expose a global `window.CITY` object:

```js
window.CITY = {
  state: {
    grid: [],                 // length 192, values: empty | road | house | park | shop
    money: 2000,
    day: 1,
    population: 0,
    happiness: 50,
    income: 0,
    paused: true,
    speed: 1,
    tool: "select"
  },

  reset(),
  render(),
  getCell(x, y),
  setCell(x, y, type),
  fillGrid(array),
  clickCell(x, y),
  setTool(name),
  setPaused(bool),
  setSpeed(n),
  recalc(),
  tick(n),
  stepClock(ms)
};
```

`stepClock(ms)` is a test-friendly manual clock. It advances days based on `ms`, `paused`, and `speed`.

### Simulation rules

All coordinates are zero-based: `x = 0..15`, `y = 0..11`.

Orthogonal neighbors are only up, down, left, right.

Call a non-road tile “connected to road” if any orthogonal neighbor is `road`.

For each day tick:

1. Recompute population, happiness, and income from the current grid.
2. Add income to money.
3. Increase day by `1`.
4. Repeat that many times.

Income formulas:

- Road:
  - Money change: `-1`
- Housing:
  - Money change: `-2`
  - If connected to road:
    - Add `20` population.
    - Money change adds `+5`.
  - If not connected to road:
    - Happiness adds `-5`.
- Park:
  - Money change: `-1`
  - Happiness adds `+5`
- Shop:
  - Money change: `-3`
  - If connected to road AND orthogonally adjacent to at least one housing tile:
    - Money change adds `+12`
  - Else:
    - Happiness adds `-5`

Happiness starts at `50`, is clamped to `0..100`, and must be an integer.

No values may become `NaN`, `undefined`, or infinite during normal play or scripted tests.

### Time and clock

- Speed `1`: 1 day per `1000ms`
- Speed `2`: 1 day per `500ms`
- Speed `4`: 1 day per `250ms`
- If paused, no days advance.
- `stepClock(ms)` is used by tests to avoid flaky real-time checks.

### Definition of done

A script can check these:

1. Opening the page from `file://` causes no external network requests.
2. The page has a `#map` region that is `512px x 384px`.
3. The page has `192` `.tile` elements.
4. The test-facing `CITY` API exists after Job 2.
5. The Job 1 through Job 7 test bodies pass in order.
6. After a scripted custom city test:
   - `population` is `40`
   - `income` is `11`
   - Money increased by `33` over 3 ticks
   - No `NaN` values appear
7. Reset restores:
   - empty grid
   - money `2000`
   - day `1`
   - paused `true`
   - speed `1`
   - tool `select`

A screenshot can check these:

1. Initial screenshot: dark UI, green 16x12 grid, toolbar visible, stats bar visible.
2. Building-style screenshot: map region contains a gray dotted road strip, tan housing roofs, green park dots, red shop blocks.
3. Built-city screenshot: a road line with housing above, park below, and at least one shop, with readable stats.

---

## TEST CONVENTION

The test snippets below are “check bodies” meant to be run against the page state.

To run one:

- Open the page in a browser.
- Paste the whole IIFE into the browser console, or run it as `page.evaluate(() => { ... })` from a test script.
- If it throws, the job failed.
- If it finishes without throwing, the job passed.

These tests are not part of the shipped game. The game must still run without them.

# JOBS

### Job 1 — Page shell and dark theme
- **File:** index.html
- **Depends on:** none
- **Build:** Create one `index.html` with all HTML/CSS/JS inline. Inside a centered `#app` div (max-width 536px, background `#252c2e`, color `#f2f4ef`): a `#toolbar` div containing six `<button data-tool="…">` elements in order select, remove, road, house, park, shop; a stats row div containing four `<span id="stat-money">`, `<span id="stat-pop">`, `<span id="stat-happy">`, `<span id="stat-day">` elements; a `<div id="map">` sized 512×384px with no children yet. Page background `#171a1b`. Font: system sans-serif. HUD font-size 12px monospace. No JavaScript logic yet. No external resources, no fetch calls.
- **Test:**
```js
(() => {
  const app = document.getElementById("app");
  if (!app) throw new Error("Missing #app");

  const map = document.getElementById("map");
  if (!map) throw new Error("Missing #map");

  const r = map.getBoundingClientRect();
  if (Math.round(r.width) !== 512 || Math.round(r.height) !== 384) {
    throw new Error(`Expected map 512x384, got ${Math.round(r.width)}x${Math.round(r.height)}`);
  }

  const btns = document.querySelectorAll("[data-tool]");
  if (btns.length !== 6) throw new Error(`Expected 6 tool buttons, got ${btns.length}`);

  const ids = ["stat-money","stat-pop","stat-happy","stat-day"];
  for (const id of ids) {
    if (!document.getElementById(id)) throw new Error(`Missing #${id}`);
  }

  const ext = [...performance.getEntriesByType("resource")]
    .filter(e => !/^(file:|data:)/i.test(e.name));
  if (ext.length) throw new Error("External resources: " + ext.map(e=>e.name).join(", "));

  if (!document.querySelector("#toolbar")) throw new Error("Missing #toolbar");
})()
```

### Job 2 — Generate 192 empty tiles
- **File:** index.html
- **Depends on:** 1
- **Build:** Add an inline `<script>` that fills `#map` with exactly 192 `<div class="tile empty" data-x="X" data-y="Y">` elements (16 columns × 12 rows). CSS for `.tile`: width 32px, height 32px, box-sizing border-box, `border: 1px solid #75673c`. CSS for `.tile.empty`: `background: #86c766`. Use `display: grid` on `#map` with `grid-template-columns: repeat(16, 32px); grid-template-rows: repeat(12, 32px)`.
- **Test:**
```js
(() => {
  const tiles = document.querySelectorAll(".tile");
  if (tiles.length !== 192) throw new Error(`Expected 192 tiles, got ${tiles.length}`);

  const first = document.querySelector('.tile[data-x="0"][data-y="0"]');
  if (!first) throw new Error("Missing tile at 0,0");
  if (!first.classList.contains("empty")) throw new Error("Tile 0,0 missing .empty class");

  const bg = getComputedStyle(first).backgroundColor;
  if (bg !== "rgb(134, 199, 102)") throw new Error(`Empty bg wrong: ${bg}`);

  const last = document.querySelector('.tile[data-x="15"][data-y="11"]');
  if (!last) throw new Error("Missing tile at 15,11");

  const r = document.getElementById("map").getBoundingClientRect();
  if (Math.round(r.width) !== 512 || Math.round(r.height) !== 384)
    throw new Error(`Map size wrong: ${Math.round(r.width)}x${Math.round(r.height)}`);
})()
```

### Job 3 — Tile background colors
- **File:** index.html
- **Depends on:** 2
- **Build:** Add CSS for `.tile.road { background: #6f7479 }`, `.tile.house { background: #e8d5af }`, `.tile.park { background: #3fa86d }`, `.tile.shop { background: #d95454 }`. These are flat background colors only—no pseudo-element decorations yet.
- **Test:**
```js
(() => {
  if (!window.CITY) {
    // No CITY yet; test CSS by manually adding classes.
    const t = document.querySelector('.tile[data-x="1"][data-y="1"]');
    t.className = "tile road";
    if (getComputedStyle(t).backgroundColor !== "rgb(111, 116, 121)")
      throw new Error("Road color wrong");

    const t2 = document.querySelector('.tile[data-x="2"][data-y="2"]');
    t2.className = "tile house";
    if (getComputedStyle(t2).backgroundColor !== "rgb(232, 213, 175)")
      throw new Error("House color wrong");

    const t3 = document.querySelector('.tile[data-x="3"][data-y="3"]');
    t3.className = "tile park";
    if (getComputedStyle(t3).backgroundColor !== "rgb(63, 168, 109)")
      throw new Error("Park color wrong");

    const t4 = document.querySelector('.tile[data-x="4"][data-y="4"]');
    t4.className = "tile shop";
    if (getComputedStyle(t4).backgroundColor !== "rgb(217, 84, 84)")
      throw new Error("Shop color wrong");

    // Restore
    [t,t2,t3,t4].forEach(el => el.className = "tile empty");
    return;
  }
  // If CITY exists, use it.
  CITY.reset();
  CITY.setCell(1,1,"road"); CITY.setCell(2,2,"house");
  CITY.setCell(3,3,"park"); CITY.setCell(4,4,"shop");
  CITY.render();
  const get = (x,y) => document.querySelector(`.tile[data-x="${x}"][data-y="${y}"]`);
  if (getComputedStyle(get(1,1)).backgroundColor !== "rgb(111, 116, 121)") throw new Error("Road color wrong");
  if (getComputedStyle(get(2,2)).backgroundColor !== "rgb(232, 213, 175)") throw new Error("House color wrong");
  if (getComputedStyle(get(3,3)).backgroundColor !== "rgb(63, 168, 109)") throw new Error("Park color wrong");
  if (getComputedStyle(get(4,4)).backgroundColor !== "rgb(217, 84, 84)") throw new Error("Shop color wrong");
  CITY.reset(); CITY.render();
})()
```

### Job 4 — Decorative tile pseudo-elements
- **File:** index.html
- **Depends on:** 3
- **Build:** Add CSS pseudo-element decorations for screenshot purposes. `.tile.road::after`: a thin light dotted horizontal line (use a small repeating background-image with `radial-gradient` dots in `#ffffff55`, centered, 2px tall). `.tile.house::after`: a small red (#d95454) triangle or square at top representing a roof (use a pseudo-element 10×6px). `.tile.park::after`: two or three small dark (#2a7a4a) circles representing tree dots. `.tile.shop::after`: a small cream (#f2f4ef) horizontal stripe 2px tall at mid-height. All use `position: absolute` or `content: ""` with relative parent. Keep tile 32×32 total size intact.
- **Test:**
```js
(() => {
  // Visual-only job: verify the pseudo-elements don't break tile sizing.
  const t = document.querySelector('.tile[data-x="0"][data-y="0"]');
  const r = t.getBoundingClientRect();
  if (Math.round(r.width) !== 32 || Math.round(r.height) !== 32)
    throw new Error(`Tile size broken: ${Math.round(r.width)}x${Math.round(r.height)}`);

  const map = document.getElementById("map");
  const mr = map.getBoundingClientRect();
  if (Math.round(mr.width) !== 512 || Math.round(mr.height) !== 384)
    throw new Error("Map layout broken after decoration");

  const tiles = map.querySelectorAll(".tile");
  if (tiles.length !== 192) throw new Error(`Tile count changed: ${tiles.length}`);
})()
```

### Job 5 — CITY state object and reset
- **File:** index.html
- **Depends on:** 4
- **Build:** Add `window.CITY` as an object with a `state` property initialized to: `{ grid: Array(192).fill("empty"), money: 2000, day: 1, population: 0, happiness: 50, income: 0, paused: true, speed: 1, tool: "select" }`. Add `CITY.reset()` that restores all those exact initial values (new grid array of 192 `"empty"` strings). No other methods yet.
- **Test:**
```js
(() => {
  if (!window.CITY) throw new Error("Missing window.CITY");
  if (!CITY.state) throw new Error("Missing CITY.state");
  if (!CITY.reset) throw new Error("Missing CITY.reset()");

  CITY.reset();
  const s = CITY.state;

  if (!Array.isArray(s.grid) || s.grid.length !== 192)
    throw new Error(`Grid wrong: length ${s.grid && s.grid.length}`);
  if (!s.grid.every(t => t === "empty"))
    throw new Error("Grid should be all empty");
  if (s.money !== 2000) throw new Error(`Money: expected 2000, got ${s.money}`);
  if (s.day !== 1) throw new Error(`Day: expected 1, got ${s.day}`);
  if (s.population !== 0) throw new Error(`Pop: expected 0, got ${s.population}`);
  if (s.happiness !== 50) throw new Error(`Happy: expected 50, got ${s.happiness}`);
  if (s.income !== 0) throw new Error(`Income: expected 0, got ${s.income}`);
  if (s.paused !== true) throw new Error("Should start paused");
  if (s.speed !== 1) throw new Error(`Speed: expected 1, got ${s.speed}`);
  if (s.tool !== "select") throw new Error(`Tool: expected select, got ${s.tool}`);
})()
```

### Job 6 — CITY.getCell and CITY.setCell
- **File:** index.html
- **Depends on:** 5
- **Build:** Add `CITY.getCell(x, y)` returning `state.grid[y * 16 + x]`. Add `CITY.setCell(x, y, type)` that sets `state.grid[y * 16 + x] = type`. Neither calls render. Neither changes money. Bounds-check: if x<0, x>15, y<0, y>11, getCell returns undefined and setCell is a no-op.
- **Test:**
```js
(() => {
  CITY.reset();

  if (CITY.getCell(0, 0) !== "empty") throw new Error("Start should be empty");

  CITY.setCell(3, 4, "road");
  if (CITY.getCell(3, 4) !== "road") throw new Error("setCell/getCell mismatch at 3,4");

  CITY.setCell(15, 11, "shop");
  if (CITY.getCell(15, 11) !== "shop") throw new Error("setCell/getCell mismatch at 15,11");

  if (CITY.getCell(-1, 0) !== undefined) throw new Error("Out-of-bounds getCell should be undefined");
  if (CITY.getCell(16, 0) !== undefined) throw new Error("Out-of-bounds getCell(16) should be undefined");

  CITY.setCell(16, 0, "road"); // no-op
  if (CITY.getCell(0, 0) !== "empty") throw new Error("Out-of-bounds setCell changed grid");

  CITY.setCell(3, 4, "park");
  if (CITY.getCell(3, 4) !== "park") throw new Error("Overwrite failed");
})()
```

### Job 7 — CITY.fillGrid
- **File:** index.html
- **Depends on:** 6
- **Build:** Add `CITY.fillGrid(arr)` that replaces `state.grid` with a copy of the 192-entry array passed in. Also add to the public API signature (no-op stubs are fine) but no rendering or recalculation yet.
- **Test:**
```js
(() => {
  CITY.reset();

  const g = Array(192).fill("empty");
  g[0] = "road";
  g[1] = "house";
  g[191] = "shop";

  CITY.fillGrid(g);

  if (CITY.getCell(0, 0) !== "road") throw new Error("fillGrid slot 0 wrong");
  if (CITY.getCell(1, 0) !== "house") throw new Error("fillGrid slot 1 wrong");
  if (CITY.getCell(15, 11) !== "shop") throw new Error("fillGrid slot 191 wrong");
  if (CITY.getCell(2, 0) !== "empty") throw new Error("fillGrid slot 2 should be empty");

  // Verify it copies: mutating original array should not affect state
  g[0] = "park";
  if (CITY.getCell(0, 0) !== "road") throw new Error("fillGrid did not copy the array");

  CITY.reset();
  if (CITY.getCell(0, 0) !== "empty") throw new Error("reset after fillGrid failed");
})()
```

### Job 8 — CITY.render
- **File:** index.html
- **Depends on:** 7
- **Build:** Add `CITY.render()` that iterates the 192 `.tile` DOM elements and sets `className = "tile " + state.grid[i]` (e.g. `"tile road"`, `"tile empty"`). It does NOT update the stat text content yet. Call `CITY.render()` at the end of `CITY.reset()`.
- **Test:**
```js
(() => {
  if (!CITY.render) throw new Error("Missing CITY.render()");

  CITY.reset();
  const g = Array(192).fill("empty");
  g[2 * 16 + 3] = "road";
  g[3 * 16 + 4] = "house";
  g[4 * 16 + 5] = "park";
  g[5 * 16 + 6] = "shop";
  CITY.fillGrid(g);
  CITY.render();

  const get = (x,y) => document.querySelector(`.tile[data-x="${x}"][data-y="${y}"]`);

  if (!get(3,2).classList.contains("road")) throw new Error("Road class not applied");
  if (!get(4,3).classList.contains("house")) throw new Error("House class not applied");
  if (!get(5,4).classList.contains("park")) throw new Error("Park class not applied");
  if (!get(6,5).classList.contains("shop")) throw new Error("Shop class not applied");
  if (!get(0,0).classList.contains("empty")) throw new Error("Empty class missing");

  if (getComputedStyle(get(3,2)).backgroundColor !== "rgb(111, 116, 121)")
    throw new Error("Road color not applied by render");

  CITY.reset();
  if (!get(3,2).classList.contains("empty")) throw new Error("Reset did not clear tile classes");
})()
```

### Job 9 — CITY.setTool and active button
- **File:** index.html
- **Depends on:** 8
- **Build:** Add `CITY.setTool(name)`. Valid names: `select`, `remove`, `road`, `house`, `park`, `shop`. Sets `state.tool = name`. Removes `.active` class from all `[data-tool]` buttons, adds `.active` to the matching button. Invalid names are ignored. Add click handlers on toolbar buttons: `button.addEventListener("click", () => CITY.setTool(button.dataset.tool))`. Add CSS: `.active { background: #f4c95d; color: #171a1b; }`. Non-active buttons: dark background, light text.
- **Test:**
```js
(() => {
  if (!CITY.setTool) throw new Error("Missing CITY.setTool()");
  CITY.reset();

  const shopBtn = document.querySelector('[data-tool="shop"]');
  if (!shopBtn) throw new Error("Missing shop button");

  shopBtn.click();
  if (CITY.state.tool !== "shop") throw new Error(`Tool not shop: ${CITY.state.tool}`);
  if (!shopBtn.classList.contains("active")) throw new Error("Shop btn not active");

  const activeCount = document.querySelectorAll("[data-tool].active").length;
  if (activeCount !== 1) throw new Error(`Active count: ${activeCount}, expected 1`);

  CITY.setTool("road");
  const roadBtn = document.querySelector('[data-tool="road"]');
  if (!roadBtn.classList.contains("active")) throw new Error("Road btn not active");
  if (shopBtn.classList.contains("active")) throw new Error("Shop still active");

  CITY.setTool("select");
  if (CITY.state.tool !== "select") throw new Error("Select not set");

  // Invalid name ignored
  CITY.setTool("invalid");
  if (CITY.state.tool !== "select") throw new Error("Invalid tool accepted");

  CITY.reset();
})()
```

### Job 10 — Cursor mode per tool
- **File:** index.html
- **Depends on:** 9
- **Build:** In `CITY.setTool`, after updating state and button classes, set `#map.style.cursor`: build tools (road, house, park, shop) → `"crosshair"`; remove → `"pointer"`; select → `"default"`. The initial `#map` cursor should be `"default"` (select tool active).
- **Test:**
```js
(() => {
  CITY.reset();
  const map = document.getElementById("map");

  if (getComputedStyle(map).cursor !== "default")
    throw new Error(`Initial cursor: expected default, got ${getComputedStyle(map).cursor}`);

  CITY.setTool("road");
  if (getComputedStyle(map).cursor !== "crosshair")
    throw new Error(`Build cursor: expected crosshair, got ${getComputedStyle(map).cursor}`);

  CITY.setTool("house");
  if (getComputedStyle(map).cursor !== "crosshair")
    throw new Error("House cursor not crosshair");

  CITY.setTool("remove");
  if (getComputedStyle(map).cursor !== "pointer")
    throw new Error(`Remove cursor: expected pointer, got ${getComputedStyle(map).cursor}`);

  CITY.setTool("select");
  if (getComputedStyle(map).cursor !== "default")
    throw new Error("Select cursor not default");

  CITY.reset();
})()
```

### Job 11 — CITY.clickCell place building
- **File:** index.html
- **Depends on:** 10
- **Build:** Add `CITY.clickCell(x, y)`. If `state.tool` is a build tool (road, house, park, shop): get current tile type. If not empty, do nothing. If money < cost of the tool, do nothing. Costs: road 10, house 120, park 60, shop 90. On valid placement: subtract cost from `state.money`, call `CITY.setCell(x, y, tool)`, call `CITY.render()`. If tool is not a build tool, this job does nothing (other handlers come later).
- **Test:**
```js
(() => {
  if (!CITY.clickCell) throw new Error("Missing CITY.clickCell()");

  CITY.reset();
  CITY.setTool("road");
  const m1 = CITY.state.money;
  CITY.clickCell(3, 3);
  if (CITY.getCell(3, 3) !== "road") throw new Error("Road not placed");
  if (CITY.state.money !== m1 - 10) throw new Error(`Road cost: expected ${m1-10}, got ${CITY.state.money}`);

  CITY.reset();
  CITY.setTool("house");
  const m2 = CITY.state.money;
  CITY.clickCell(5, 5);
  if (CITY.getCell(5, 5) !== "house") throw new Error("House not placed");
  if (CITY.state.money !== m2 - 120) throw new Error(`House cost wrong: ${m2} -> ${CITY.state.money}`);

  CITY.reset();
  CITY.setTool("park");
  const m3 = CITY.state.money;
  CITY.clickCell(7, 7);
  if (CITY.getCell(7, 7) !== "park") throw new Error("Park not placed");
  if (CITY.state.money !== m3 - 60) throw new Error(`Park cost wrong: ${m3} -> ${CITY.state.money}`);

  CITY.reset();
  CITY.setTool("shop");
  const m4 = CITY.state.money;
  CITY.clickCell(8, 8);
  if (CITY.getCell(8, 8) !== "shop") throw new Error("Shop not placed");
  if (CITY.state.money !== m4 - 90) throw new Error(`Shop cost wrong: ${m4} -> ${CITY.state.money}`);

  // Insufficient money
  CITY.reset();
  CITY.state.money = 5;
  CITY.setTool("house");
  CITY.clickCell(0, 0);
  if (CITY.getCell(0, 0) !== "empty") throw new Error("Placed with insufficient money");
  if (CITY.state.money !== 5) throw new Error("Money changed on failed place");

  // Occupied tile
  CITY.reset();
  CITY.setTool("road");
  CITY.clickCell(1, 1);
  const m5 = CITY.state.money;
  CITY.setTool("park");
  CITY.clickCell(1, 1);
  if (CITY.getCell(1, 1) !== "road") throw new Error("Placed on occupied tile");
  if (CITY.state.money !== m5) throw new Error("Money changed on occupied tile");

  CITY.reset();
})()
```

### Job 12 — CITY.clickCell remove with refund
- **File:** index.html
- **Depends on:** 11
- **Build:** Extend `CITY.clickCell(x, y)`: if `state.tool === "remove"` and the tile is NOT empty: set tile to `"empty"`, refund `Math.floor(cost * 0.4)` where cost is the original building cost (road 10→4, house 120→48, park 60→24, shop 90→36). If the tile is empty, do nothing. Call `CITY.render()` after removal. Also call render after placement (already done).
- **Test:**
```js
(() => {
  CITY.reset();
  CITY.setTool("road");
  CITY.clickCell(2, 2);
  const m1 = CITY.state.money;
  CITY.setTool("remove");
  CITY.clickCell(2, 2);
  if (CITY.getCell(2, 2) !== "empty") throw new Error("Road not removed");
  if (CITY.state.money !== m1 + 4) throw new Error(`Road refund: expected +4, got +${CITY.state.money - m1}`);

  CITY.reset();
  CITY.setTool("house");
  CITY.clickCell(3, 3);
  const m2 = CITY.state.money;
  CITY.setTool("remove");
  CITY.clickCell(3, 3);
  if (CITY.state.money !== m2 + 48) throw new Error(`House refund: expected +48, got +${CITY.state.money - m2}`);

  CITY.reset();
  CITY.setTool("park");
  CITY.clickCell(4, 4);
  const m3 = CITY.state.money;
  CITY.setTool("remove");
  CITY.clickCell(4, 4);
  if (CITY.state.money !== m3 + 24) throw new Error(`Park refund: expected +24, got +${CITY.state.money - m3}`);

  CITY.reset();
  CITY.setTool("shop");
  CITY.clickCell(5, 5);
  const m4 = CITY.state.money;
  CITY.setTool("remove");
  CITY.clickCell(5, 5);
  if (CITY.state.money !== m4 + 36) throw new Error(`Shop refund: expected +36, got +${CITY.state.money - m4}`);

  // Remove empty does nothing
  CITY.reset();
  const m5 = CITY.state.money;
  CITY.setTool("remove");
  CITY.clickCell(0, 0);
  if (CITY.state.money !== m5) throw new Error("Removed empty changed money");

  CITY.reset();
})()
```

### Job 13 — Neighbor helpers
- **File:** index.html
- **Depends on:** 12
- **Build:** Add two internal helper functions (no UI change): `hasRoadNeighbor(x, y)` returns true if any orthogonal neighbor (up/down/left/right, in bounds) has type `"road"`. `hasHouseNeighbor(x, y)` returns true if any orthogonal neighbor has type `"house"`. These are used by recalc (coming later). For now just define them on `window.CITY` or in the script scope.
- **Test:**
```js
(() => {
  CITY.reset();

  const g = Array(192).fill("empty");
  g[2 * 16 + 3] = "road";   // (3,2)
  g[2 * 16 + 5] = "road";   // (5,2)
  g[3 * 16 + 4] = "house";  // (4,3)

  CITY.fillGrid(g);

  // hasRoadNeighbor
  if (!CITY.hasRoadNeighbor(4, 2)) throw new Error("(4,2) should have road neighbor (3,2)");
  if (!CITY.hasRoadNeighbor(4, 2) === false) throw new Error("check (4,2) left");
  // (4,2) neighbors: (3,2)=road ✓
  if (!CITY.hasRoadNeighbor(4, 1)) {
    // (4,1) neighbors: (3,1)=empty, (5,1)=empty, (4,0)=empty, (4,2)=road ✓
    // wait (4,2) is below (4,1). Let me check: neighbors of (4,1) are (3,1),(5,1),(4,0),(4,2).
    // (4,2)=road ✓
  }
  if (!CITY.hasRoadNeighbor(4, 1)) throw new Error("(4,1) should have road neighbor");

  if (CITY.hasRoadNeighbor(0, 0)) throw new Error("(0,0) should NOT have road neighbor");
  if (CITY.hasRoadNeighbor(15, 11)) throw new Error("(15,11) should NOT have road neighbor");

  // hasHouseNeighbor
  if (!CITY.hasHouseNeighbor(4, 2)) throw new Error("(4,2) should have house neighbor (4,3)");
  if (CITY.hasHouseNeighbor(0, 0)) throw new Error("(0,0) should NOT have house neighbor");

  CITY.reset();
})()
```

### Job 14 — Recalc road income
- **File:** index.html
- **Depends on:** 13
- **Build:** Add `CITY.recalc()`. For each `"road"` tile in the grid, subtract 1 from income. (Start income at 0, start population at 0, start happiness at 50.) Only handle roads in this job. Other tile types are handled in later jobs. After recalc, `state.income` reflects total. `state.population` and `state.happiness` are set (will grow in later jobs). Call `recalc()` from `tick()` and from `fillGrid()`.
- **Test:**
```js
(() => {
  if (!CITY.recalc) throw new Error("Missing CITY.recalc()");

  CITY.reset();

  // Single road
  const g1 = Array(192).fill("empty");
  g1[2 * 16 + 2] = "road";
  CITY.fillGrid(g1);
  CITY.recalc();
  if (CITY.state.income !== -1) throw new Error(`1 road: expected income -1, got ${CITY.state.income}`);

  // Two roads
  const g2 = Array(192).fill("empty");
  g2[2 * 16 + 2] = "road";
  g2[2 * 16 + 3] = "road";
  CITY.fillGrid(g2);
  CITY.recalc();
  if (CITY.state.income !== -2) throw new Error(`2 roads: expected -2, got ${CITY.state.income}`);

  // Empty grid
  CITY.reset();
  CITY.recalc();
  if (CITY.state.income !== 0) throw new Error(`Empty: expected 0, got ${CITY.state.income}`);

  CITY.reset();
})()
```

### Job 15 — Recalc housing connected to road
- **File:** index.html
- **Depends on:** 14
- **Build:** Extend `CITY.recalc()`: for each `"house"` tile, if `hasRoadNeighbor(x,y)` is true: income adds +5, population adds +20. (The base -2 housing cost is NOT applied in this job—it comes in Job 16 for the not-connected case. Connected houses only get the bonus +5. Total money change for connected house = +5 per the spec formula "Money change: -2 … adds +5" meaning net is -2+5=+3. Implement net as +3 for connected houses.) Corrected: connected house contributes +3 income and +20 population.
- **Test:**
```js
(() => {
  // Road + house connected to road.
  CITY.reset();
  const g = Array(192).fill("empty");
  g[2 * 16 + 2] = "road";  // (2,2)
  g[2 * 16 + 3] = "house"; // (3,2) — neighbor (2,2) is road
  CITY.fillGrid(g);
  CITY.recalc();

  // income: road(-1) + houseConnected(+3) = +2
  if (CITY.state.income !== 2) throw new Error(`Expected income 2, got ${CITY.state.income}`);
  if (CITY.state.population !== 20) throw new Error(`Expected pop 20, got ${CITY.state.population}`);
  if (CITY.state.happiness !== 50) throw new Error(`Expected happy 50, got ${CITY.state.happiness}`);

  // Two connected houses
  CITY.reset();
  const g2 = Array(192).fill("empty");
  g2[2 * 16 + 1] = "road";
  g2[2 * 16 + 2] = "house";
  g2[2 * 16 + 0] = "house"; // (0,2) neighbors (1,2) which is... let me use different coords
  // Let me use: road at (5,5), house at (4,5), house at (6,5)
  const g3 = Array(192).fill("empty");
  g3[5 * 16 + 5] = "road";
  g3[5 * 16 + 4] = "house"; // (4,5): neighbors (3,5)=empty,(5,5)=road → connected
  g3[5 * 16 + 6] = "house"; // (6,5): neighbors (5,5)=road,(7,5)=empty → connected
  CITY.fillGrid(g3);
  CITY.recalc();

  // income: -1 + 3 + 3 = 5. pop: 40. happy: 50.
  if (CITY.state.income !== 5) throw new Error(`Two connected: expected 5, got ${CITY.state.income}`);
  if (CITY.state.population !== 40) throw new Error(`Two connected pop: expected 40, got ${CITY.state.population}`);

  CITY.reset();
})()
```

### Job 16 — Recalc housing not connected to road
- **File:** index.html
- **Depends on:** 15
- **Build:** Extend `CITY.recalc()`: for each `"house"` tile, if NOT `hasRoadNeighbor(x,y)`: income adds -2, happiness adds -5. Population stays 0. Connected houses are handled by Job 15 (net +3, +20 pop).
- **Test:**
```js
(() => {
  // Single house, no road anywhere → not connected.
  CITY.reset();
  const g = Array(192).fill("empty");
  g[5 * 16 + 5] = "house";
  CITY.fillGrid(g);
  CITY.recalc();

  // income: -2. pop: 0. happy: 50-5 = 45.
  if (CITY.state.income !== -2) throw new Error(`Disconnected house: expected income -2, got ${CITY.state.income}`);
  if (CITY.state.population !== 0) throw new Error(`Disconnected house: expected pop 0, got ${CITY.state.population}`);
  if (CITY.state.happiness !== 45) throw new Error(`Disconnected house: expected happy 45, got ${CITY.state.happiness}`);

  // Two disconnected houses
  CITY.reset();
  const g2 = Array(192).fill("empty");
  g2[3 * 16 + 3] = "house";
  g2[7 * 16 + 7] = "house";
  CITY.fillGrid(g2);
  CITY.recalc();

  // income: -2 + -2 = -4. happy: 50 -5 -5 = 40.
  if (CITY.state.income !== -4) throw new Error(`Two disconnected: expected -4, got ${CITY.state.income}`);
  if (CITY.state.happiness !== 40) throw new Error(`Two disconnected happy: expected 40, got ${CITY.state.happiness}`);

  CITY.reset();
})()
```

### Job 17 — Recalc park
- **File:** index.html
- **Depends on:** 16
- **Build:** Extend `CITY.recalc()`: for each `"park"` tile, income adds -1, happiness adds +5. Parks have no population effect and no road-adjacency condition.
- **Test:**
```js
(() => {
  CITY.reset();
  const g = Array(192).fill("empty");
  g[5 * 16 + 5] = "park";
  CITY.fillGrid(g);
  CITY.recalc();

  if (CITY.state.income !== -1) throw new Error(`Park income: expected -1, got ${CITY.state.income}`);
  if (CITY.state.happiness !== 55) throw new Error(`Park happy: expected 55, got ${CITY.state.happiness}`);
  if (CITY.state.population !== 0) throw new Error(`Park pop: expected 0, got ${CITY.state.population}`);

  // Three parks
  CITY.reset();
  const g2 = Array(192).fill("empty");
  g2[0] = "park"; g2[1] = "park"; g2[2] = "park";
  CITY.fillGrid(g2);
  CITY.recalc();

  if (CITY.state.income !== -3) throw new Error(`3 parks income: expected -3, got ${CITY.state.income}`);
  if (CITY.state.happiness !== 65) throw new Error(`3 parks happy: expected 65, got ${CITY.state.happiness}`);

  CITY.reset();
})()
```

### Job 18 — Recalc shop connected to road and adjacent to housing
- **File:** index.html
- **Depends on:** 17
- **Build:** Extend `CITY.recalc()`: for each `"shop"` tile, if `hasRoadNeighbor(x,y)` AND `hasHouseNeighbor(x,y)`: income adds -3 + 12 = +9. (Base -3 always applies to shops; the +12 bonus makes it +9 net.) If conditions NOT met (handled in Job 19). For now implement the success branch.
- **Test:**
```js
(() => {
  // Shop with road neighbor and house neighbor.
  CITY.reset();
  const g = Array(192).fill("empty");
  // Shop at (5,5). Neighbors: (4,5)=road, (6,5)=house.
  g[5 * 16 + 4] = "road";  // (4,5)
  g[5 * 16 + 5] = "shop";  // (5,5)
  g[5 * 16 + 6] = "house"; // (6,5)

  CITY.fillGrid(g);
  CITY.recalc();

  // road(-1) + shop(+9) + house not connected to road? (6,5) neighbors: (5,5)=shop,(7,5)=empty,(6,4)=empty,(6,6)=empty → NOT connected → -2, -5 happy
  // Wait: I need house to be connected for clean test. Let me add another road.
  CITY.reset();
  const g2 = Array(192).fill("empty");
  // Road at (4,5), shop at (5,5), house at (6,5), road at (7,5)
  g2[5 * 16 + 4] = "road";   // (4,5)
  g2[5 * 16 + 5] = "shop";   // (5,5)
  g2[5 * 16 + 6] = "house";  // (6,5)
  g2[5 * 16 + 7] = "road";   // (7,5) → house (6,5) connected to road

  CITY.fillGrid(g2);
  CITY.recalc();

  // road(4,5): -1, road(7,5): -1, shop: +9, house connected: +3
  // Total: -1 -1 +9 +3 = +10. Pop: 20. Happy: 50.
  if (CITY.state.income !== 10) throw new Error(`Shop+road+house: expected income 10, got ${CITY.state.income}`);
  if (CITY.state.population !== 20) throw new Error(`Shop+road+house: expected pop 20, got ${CITY.state.population}`);
  if (CITY.state.happiness !== 50) throw new Error(`Shop+road+house: expected happy 50, got ${CITY.state.happiness}`);

  CITY.reset();
})()
```

### Job 19 — Recalc shop not connected or not adjacent to housing
- **File:** index.html
- **Depends on:** 18
- **Build:** Extend `CITY.recalc()`: for each `"shop"` tile where NOT (`hasRoadNeighbor` AND `hasHouseNeighbor`): income adds -3, happiness adds -5. This is the "bad shop" penalty branch. Only fires when the good condition from Job 18 is false.
- **Test:**
```js
(() => {
  // Shop alone (no road, no house neighbor) → bad shop.
  CITY.reset();
  const g = Array(192).fill("empty");
  g[5 * 16 + 5] = "shop";
  CITY.fillGrid(g);
  CITY.recalc();

  if (CITY.state.income !== -3) throw new Error(`Bad shop: expected income -3, got ${CITY.state.income}`);
  if (CITY.state.happiness !== 45) throw new Error(`Bad shop: expected happy 45, got ${CITY.state.happiness}`);

  // Shop with road neighbor but NO house neighbor → still bad.
  CITY.reset();
  const g2 = Array(192).fill("empty");
  g2[5 * 16 + 4] = "road";  // (4,5)
  g2[5 * 16 + 5] = "shop";  // (5,5): neighbor (4,5)=road but no house neighbor
  CITY.fillGrid(g2);
  CITY.recalc();

  // road(-1) + bad shop(-3, -5 happy)
  if (CITY.state.income !== -4) throw new Error(`Shop+road no house: expected -4, got ${CITY.state.income}`);
  if (CITY.state.happiness !== 45) throw new Error(`Shop+road no house: expected happy 45, got ${CITY.state.happiness}`);

  // Two bad shops
  CITY.reset();
  const g3 = Array(192).fill("empty");
  g3[0] = "shop"; g3[1] = "shop";
  CITY.fillGrid(g3);
  CITY.recalc();

  if (CITY.state.income !== -6) throw new Error(`2 bad shops: expected -6, got ${CITY.state.income}`);
  if (CITY.state.happiness !== 40) throw new Error(`2 bad shops: expected happy 40, got ${CITY.state.happiness}`);

  CITY.reset();
})()
```

### Job 20 — CITY.tick(n)
- **File:** index.html
- **Depends on:** 19
- **Build:** Add `CITY.tick(n)`. For `i = 0` to `n-1`: call `recalc()`, then `state.money += state.income`, then `state.day += 1`. Call `recalc()` after `fillGrid` (already done in Job 14). Call `tick()` inside `stepClock` (coming next). The full custom city test verifies all rules together. After tick, call `render()` to update stats.
- **Test:**
```js
(() => {
  if (!CITY.tick) throw new Error("Missing CITY.tick()");

  // Empty grid: 5 ticks, no change except day.
  CITY.reset();
  CITY.state.money = 100;
  const d1 = CITY.state.day;
  CITY.tick(5);
  if (CITY.state.day !== d1 + 5) throw new Error(`Day: expected ${d1+5}, got ${CITY.state.day}`);
  if (CITY.state.money !== 100) throw new Error(`Empty money: expected 100, got ${CITY.state.money}`);
  if (CITY.state.income !== 0) throw new Error(`Empty income: expected 0, got ${CITY.state.income}`);

  // Custom city: road×3, house×2 (connected), shop (good), park.
  CITY.reset();
  const g = Array(192).fill("empty");
  const set = (x, y, type) => { g[y * 16 + x] = type; };
  set(1, 1, "road"); set(2, 1, "road"); set(3, 1, "road");
  set(1, 0, "house"); set(3, 0, "house");
  set(2, 0, "shop");
  set(2, 2, "park");
  CITY.fillGrid(g);
  CITY.state.money = 1000;

  CITY.tick(3);

  // income = 3(-1) + 2(+3) + (+9) + (-1) = -3+6+9-1 = 11
  if (CITY.state.income !== 11) throw new Error(`Custom income: expected 11, got ${CITY.state.income}`);
  if (CITY.state.money !== 1033) throw new Error(`Custom money: expected 1033, got ${CITY.state.money}`);
  if (CITY.state.population !== 40) throw new Error(`Custom pop: expected 40, got ${CITY.state.population}`);
  if (CITY.state.happiness !== 55) throw new Error(`Custom happy: expected 55, got ${CITY.state.happiness}`);

  if (Number.isNaN(CITY.state.money) || Number.isNaN(CITY.state.population) ||
      Number.isNaN(CITY.state.happiness) || Number.isNaN(CITY.state.income))
    throw new Error("NaN in state");

  CITY.reset();
})()
```

### Job 21 — CITY.stepClock(ms)
- **File:** index.html
- **Depends on:** 20
- **Build:** Add `CITY.stepClock(ms)`. If `state.paused` is true, do nothing. Otherwise compute days = `Math.floor(ms * state.speed / 1000)`. Call `CITY.tick(days)`. Also add a `setInterval` running every 100ms that calls `stepClock(100)` when not paused (real-time clock for human play). Tests use `stepClock` directly.
- **Test:**
```js
(() => {
  if (!CITY.stepClock) throw new Error("Missing CITY.stepClock()");

  CITY.reset();
  CITY.setPaused(false);
  CITY.setSpeed(1);
  const d1 = CITY.state.day;
  CITY.stepClock(3000);
  if (CITY.state.day !== d1 + 3) throw new Error(`Speed 1 3000ms: expected 3 days, got ${CITY.state.day - d1}`);

  CITY.reset();
  CITY.setPaused(true);
  const d2 = CITY.state.day;
  CITY.stepClock(9000);
  if (CITY.state.day !== d2) throw new Error(`Paused: day advanced by ${CITY.state.day - d2}`);

  CITY.reset();
  CITY.setPaused(false);
  CITY.setSpeed(4);
  const d3 = CITY.state.day;
  CITY.stepClock(4000);
  // 4000 * 4 / 1000 = 16
  if (CITY.state.day !== d3 + 16) throw new Error(`Speed 4 4000ms: expected 16 days, got ${CITY.state.day - d3}`);

  CITY.reset();
  CITY.setPaused(false);
  CITY.setSpeed(2);
  const d4 = CITY.state.day;
  CITY.stepClock(2500);
  // 2500 * 2 / 1000 = 5
  if (CITY.state.day !== d4 + 5) throw new Error(`Speed 2 2500ms: expected 5 days, got ${CITY.state.day - d4}`);

  CITY.reset();
})()
```

### Job 22 — CITY.setPaused and CITY.setSpeed
- **File:** index.html
- **Depends on:** 21
- **Build:** Add `CITY.setPaused(bool)` setting `state.paused`. Add `CITY.setSpeed(n)` accepting only 1, 2, or 4; sets `state.speed`. These are needed for the stepClock test in Job 21 to call them, so define them here (Job 21 test uses them; if missing, Job 21 would have failed—so they must exist by now. Ensure they are present).
- **Test:**
```js
(() => {
  if (!CITY.setPaused) throw new Error("Missing CITY.setPaused()");
  if (!CITY.setSpeed) throw new Error("Missing CITY.setSpeed()");

  CITY.reset();
  if (CITY.state.paused !== true) throw new Error("Should start paused");
  if (CITY.state.speed !== 1) throw new Error("Should start speed 1");

  CITY.setPaused(false);
  if (CITY.state.paused !== false) throw new Error("setPaused(false) failed");

  CITY.setPaused(true);
  if (CITY.state.paused !== true) throw new Error("setPaused(true) failed");

  CITY.setSpeed(2);
  if (CITY.state.speed !== 2) throw new Error("setSpeed(2) failed");

  CITY.setSpeed(4);
  if (CITY.state.speed !== 4) throw new Error("setSpeed(4) failed");

  CITY.setSpeed(3); // invalid
  if (CITY.state.speed !== 4) throw new Error(`Invalid speed accepted: ${CITY.state.speed}`);

  CITY.reset();
})()
```

### Job 23 — Stats HUD display
- **File:** index.html
- **Depends on:** 22
- **Build:** In `CITY.render()`, after updating tile classes, also update the four stat spans: `#stat-money` shows `"$" + Math.floor(state.money)`, `#stat-pop` shows `"Pop: " + state.population`, `#stat-happy` shows `"Happy: " + state.happiness`, `#stat-day` shows `"Day " + state.day`. Ensure no overflow: use `overflow: hidden; white-space: nowrap` on stat spans if needed.
- **Test:**
```js
(() => {
  CITY.reset();

  // After reset, render should show initial stats.
  CITY.render();
  const moneyEl = document.getElementById("stat-money");
  const popEl = document.getElementById("stat-pop");
  const happyEl = document.getElementById("stat-happy");
  const dayEl = document.getElementById("stat-day");

  if (!moneyEl.textContent.includes("2000"))
    throw new Error(`Money display: expected 2000, found "${moneyEl.textContent}"`);
  if (!popEl.textContent.includes("0"))
    throw new Error(`Pop display: expected 0, found "${popEl.textContent}"`);
  if (!happyEl.textContent.includes("50"))
    throw new Error(`Happy display: expected 50, found "${happyEl.textContent}"`);
  if (!dayEl.textContent.includes("1"))
    throw new Error(`Day display: expected 1, found "${dayEl.textContent}"`);

  // After tick with custom grid
  CITY.reset();
  const g = Array(192).fill("empty");
  const set = (x, y, type) => { g[y * 16 + x] = type; };
  set(1,1,"road"); set(2,1,"road"); set(3,1,"road");
  set(1,0,"house"); set(3,0,"house"); set(2,0,"shop"); set(2,2,"park");
  CITY.fillGrid(g);
  CITY.state.money = 1000;
  CITY.tick(3);
  CITY.render();

  if (!moneyEl.textContent.includes("1033"))
    throw new Error(`After tick: expected 1033, found "${moneyEl.textContent}"`);
  if (!popEl.textContent.includes("40"))
    throw new Error(`After tick pop: expected 40, found "${popEl.textContent}"`);
  if (!happyEl.textContent.includes("55"))
    throw new Error(`After tick happy: expected 55, found "${happyEl.textContent}"`);

  CITY.reset();
})()
```

### Job 24 — Pause button
- **File:** index.html
- **Depends on:** 23
- **Build:** Add a `<button id="pause">Pause</button>` to the toolbar or control area. Click handler: toggles `CITY.state.paused` via `CITY.setPaused`. Updates button text to "Resume" when running, "Pause" when paused. The button must call `CITY.setPaused` so the state and internal clock logic stay in sync.
- **Test:**
```js
(() => {
  const btn = document.getElementById("pause");
  if (!btn) throw new Error("Missing #pause button");

  CITY.reset();
  if (CITY.state.paused !== true) throw new Error("Reset should be paused");

  btn.click();
  if (CITY.state.paused !== false) throw new Error("Pause click did not resume");

  btn.click();
  if (CITY.state.paused !== true) throw new Error("Second pause click did not pause");

  btn.click();
  if (CITY.state.paused !== false) throw new Error("Third pause click did not resume");

  CITY.reset();
})()
```

### Job 25 — Speed button cycling
- **File:** index.html
- **Depends on:** 24
- **Build:** Add a `<button id="speed">1x</button>` to the control area. Click handler cycles speed `1→2→4→1` by calling `CITY.setSpeed(nextValue)` and updates button text to show current speed ("1x", "2x", "4x").
- **Test:**
```js
(() => {
  const btn = document.getElementById("speed");
  if (!btn) throw new Error("Missing #speed button");

  CITY.reset();
  if (CITY.state.speed !== 1) throw new Error(`Initial speed: expected 1, got ${CITY.state.speed}`);

  btn.click();
  if (CITY.state.speed !== 2) throw new Error(`After 1 click: expected 2, got ${CITY.state.speed}`);

  btn.click();
  if (CITY.state.speed !== 4) throw new Error(`After 2 clicks: expected 4, got ${CITY.state.speed}`);

  btn.click();
  if (CITY.state.speed !== 1) throw new Error(`After 3 clicks (cycle): expected 1, got ${CITY.state.speed}`);

  btn.click();
  if (CITY.state.speed !== 2) throw new Error(`After 4 clicks: expected 2, got ${CITY.state.speed}`);

  CITY.reset();
})()
```

### Job 26 — Reset button
- **File:** index.html
- **Depends on:** 25
- **Build:** Add a `<button id="reset">Reset</button>` to the control area. Click handler calls `CITY.reset()` followed by `CITY.render()`. This restores grid to all empty, money 2000, day 1, paused true, speed 1, tool select, and renders the clean map.
- **Test:**
```js
(() => {
  const btn = document.getElementById("reset");
  if (!btn) throw new Error("Missing #reset button");

  // Dirty state
  CITY.reset();
  CITY.setCell(0, 0, "shop");
  CITY.setCell(1, 1, "road");
  CITY.state.money = 500;
  CITY.state.day = 42;
  CITY.setPaused(false);
  CITY.setSpeed(4);
  CITY.setTool("park");
  CITY.render();

  btn.click();

  if (!CITY.state.grid.every(c => c === "empty"))
    throw new Error("Reset did not clear grid");
  if (CITY.state.money !== 2000) throw new Error(`Reset money: expected 2000, got ${CITY.state.money}`);
  if (CITY.state.day !== 1) throw new Error(`Reset day: expected 1, got ${CITY.state.day}`);
  if (CITY.state.paused !== true) throw new Error("Reset should be paused");
  if (CITY.state.speed !== 1) throw new Error(`Reset speed: expected 1, got ${CITY.state.speed}`);
  if (CITY.state.tool !== "select") throw new Error(`Reset tool: expected select, got ${CITY.state.tool}`);

  // Verify DOM reflects reset
  const t = document.querySelector('.tile[data-x="0"][data-y="0"]');
  if (!t.classList.contains("empty")) throw new Error("Reset did not re-render tiles");

  CITY.reset();
})()
```

### Job 27 — Select inspect mode (#info)
- **File:** index.html
- **Depends on:** 26
- **Build:** Add a `<div id="info">` below the map or in the stats area. When tool is `"select"` and user clicks a tile: show the cell type in `#info`. Occupied tile: show type name capitalized (e.g. "Road", "House", "Park", "Shop"). Empty tile: show "Empty". Clicking with a build tool or remove does NOT change `#info`. The text must contain the lowercase type name for script matching (e.g. "road", "empty").
- **Test:**
```js
(() => {
  const info = document.getElementById("info");
  if (!info) throw new Error("Missing #info element");

  CITY.reset();
  CITY.setTool("select");
  CITY.setCell(0, 0, "road");
  CITY.render();

  CITY.clickCell(0, 0);
  const t1 = info.textContent.toLowerCase();
  if (!t1.includes("road")) throw new Error(`Inspect road: expected "road" in info, got "${info.textContent}"`);

  CITY.reset();
  CITY.setTool("select");
  CITY.render();
  CITY.clickCell(15, 11);
  const t2 = info.textContent.toLowerCase();
  if (!t2.includes("empty")) throw new Error(`Inspect empty: expected "empty" in info, got "${info.textContent}"`);

  CITY.reset();
  CITY.setTool("select");
  CITY.setCell(3, 3, "house");
  CITY.render();
  CITY.clickCell(3, 3);
  if (!info.textContent.toLowerCase().includes("house"))
    throw new Error(`Inspect house: expected "house" in info, got "${info.textContent}"`);

  // Select should not modify state
  CITY.reset();
  CITY.setTool("select");
  CITY.setCell(2, 2, "shop");
  CITY.render();
  const moneyBefore = CITY.state.money;
  CITY.clickCell(2, 2);
  if (CITY.getCell(2, 2) !== "shop") throw new Error("Select changed tile");
  if (CITY.state.money !== moneyBefore) throw new Error("Select changed money");

  CITY.reset();
})()
```

### Job 28 — Hover outlines per tool
- **File:** index.html
- **Depends on:** 27
- **Build:** Add CSS hover rules: `#map.tool-build .tile:hover` gets `outline: 2px solid #f4c95d` (yellow). `#map.tool-remove .tile:hover` gets `outline: 2px solid #d95454` (red). `#map.tool-select .tile:hover` gets `outline: 1px solid #f2f4ef` (neutral white). In `CITY.setTool`, set a class on `#map`: `"tool-build"` for road/house/park/shop, `"tool-remove"` for remove, `"tool-select"` for select. This keeps cursor rules from Job 10 and adds hover outlines.
- **Test:**
```js
(() => {
  const map = document.getElementById("map");

  CITY.reset();
  if (!map.classList.contains("tool-select"))
    throw new Error(`Select tool: map should have tool-select class, has "${map.className}"`);

  CITY.setTool("road");
  if (!map.classList.contains("tool-build"))
    throw new Error(`Build tool: map should have tool-build class, has "${map.className}"`);

  CITY.setTool("remove");
  if (!map.classList.contains("tool-remove"))
    throw new Error(`Remove tool: map should have tool-remove class, has "${map.className}"`);

  // Verify hover outline CSS exists (check computed style with a hover simulation is not possible,
  // but we can check the stylesheet contains the rule).
  const sheets = [...document.styleSheets];
  const css = sheets.flatMap(s => { try { return [...s.cssRules].map(r => r.cssText); } catch(e) { return []; } });
  const allCSS = css.join(" ");

  if (!allCSS.includes("tool-build") || !(allCSS.includes("f4c95d") || allCSS.includes("rgb(244, 201, 93)")))
    throw new Error("Missing yellow hover outline CSS for build tools");
  if (!allCSS.includes("tool-remove") || !(allCSS.includes("d95454") || allCSS.includes("rgb(217, 84, 84)")))
    throw new Error("Missing red hover outline CSS for remove tool");

  CITY.reset();
})()
```

### Job 29 — Integration: full scripted city and final state
- **File:** index.html
- **Depends on:** 28
- **Build:** No new code needed. Verify the entire system works end-to-end. Ensure `CITY.fillGrid` followed by `CITY.render()` draws a full city correctly. Ensure `CITY.tick(3)` on the spec's custom grid produces income 11, pop 40, money +33 over 3 ticks, happiness 55, no NaN. Ensure Reset restores all defaults. Ensure the page has exactly 192 tiles, correct colors, and all control buttons.
- **Test:**
```js
(async () => {
  CITY.reset();

  const g = Array(192).fill("empty");
  const set = (x, y, type) => { g[y * 16 + x] = type; };
  set(1,1,"road"); set(2,1,"road"); set(3,1,"road");
  set(1,0,"house"); set(3,0,"house"); set(2,0,"shop"); set(2,2,"park");
  CITY.fillGrid(g);
  CITY.state.money = 1000;
  CITY.render();

  CITY.tick(3);

  if (CITY.state.income !== 11)
    throw new Error(`Integration income: expected 11, got ${CITY.state.income}`);
  if (CITY.state.population !== 40)
    throw new Error(`Integration pop: expected 40, got ${CITY.state.population}`);
  if (CITY.state.money !== 1033)
    throw new Error(`Integration money: expected 1033, got ${CITY.state.money}`);
  if (CITY.state.happiness !== 55)
    throw new Error(`Integration happy: expected 55, got ${CITY.state.happiness}`);
  if (Number.isNaN(CITY.state.money) || Number.isNaN(CITY.state.happiness) ||
      Number.isNaN(CITY.state.income) || Number.isNaN(CITY.state.population))
    throw new Error("NaN detected in integration test");

  // Tiles render correctly
  const road = document.querySelector('.tile[data-x="1"][data-y="1"]');
  const house = document.querySelector('.tile[data-x="1"][data-y="0"]');
  const shop = document.querySelector('.tile[data-x="2"][data-y="0"]');
  const park = document.querySelector('.tile[data-x="2"][data-y="2"]');
  if (!road.classList.contains("road")) throw new Error("Road not rendered");
  if (!house.classList.contains("house")) throw new Error("House not rendered");
  if (!shop.classList.contains("shop")) throw new Error("Shop not rendered");
  if (!park.classList.contains("park")) throw new Error("Park not rendered");

  // Final reset
  CITY.reset();
  if (!CITY.state.grid.every(c => c === "empty")) throw new Error("Final reset: grid not clear");
  if (CITY.state.money !== 2000) throw new Error("Final reset: money wrong");
  if (CITY.state.day !== 1) throw new Error("Final reset: day wrong");
  if (!CITY.state.paused) throw new Error("Final reset: not paused");
  if (CITY.state.speed !== 1) throw new Error("Final reset: speed wrong");
  if (CITY.state.tool !== "select") throw new Error("Final reset: tool wrong");

  // Page integrity
  if (document.querySelectorAll(".tile").length !== 192)
    throw new Error("Final: tile count not 192");

  const ext = [...performance.getEntriesByType("resource")]
    .filter(e => !/^(file:|data:)/i.test(e.name));
  if (ext.length) throw new Error("External resources found in final state");
})()
```
