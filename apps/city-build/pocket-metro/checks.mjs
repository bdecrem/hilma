// The page checks of the Pocket Metro plan, as script (OLA-555). The planner (Inkling 2 Small) wrote these
// checks in words under each job's "Test"; they are turned into code here by the lead, as close to its words
// as a script can be. Each takes a fresh page already open on index.html and throws when the job is not done.
const need = (ok, msg) => { if (!ok) throw new Error(msg) }
const text = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel)
const visible = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const c = getComputedStyle(e); return !e.hidden && c.display !== 'none' && c.visibility !== 'hidden' && e.getClientRects().length > 0 }, sel)
const cell = (x, y) => `#grid .cell[data-x="${x}"][data-y="${y}"]`
const place = async (page, tool, x, y) => { await page.click(`[data-tool="${tool}"]`); await page.click(cell(x, y)) }
const FACES = ['😞', '😐', '😊']

export const page = {
  // Job 8: "dark #141b26 background, gold-accented top bar, a two-tone green checkerboard grid area, sidebar with six buttons ... check chrome only."
  8: async (p) => {
    const m = await p.evaluate(() => { const r = (s) => document.querySelector(s)?.getBoundingClientRect(); return { bg: getComputedStyle(document.body).backgroundColor, top: r('#topbar')?.height, side: r('#sidebar')?.width, tools: document.querySelectorAll('#toolbar [data-tool]').length, over: document.documentElement.scrollWidth - document.documentElement.clientWidth } })
    need(m.bg === 'rgb(20, 27, 38)', `the page background is ${m.bg}, the spec says #141b26`)
    need(Math.abs(m.top - 56) <= 3, `the top bar is ${m.top}px tall, the spec says 56px`)
    need(Math.abs(m.side - 260) <= 3, `the sidebar is ${m.side}px wide, the spec says 260px`)
    need(m.tools === 6, `${m.tools} tool buttons in #toolbar, the spec says six`)
    need(m.over <= 1, `the page scrolls sideways by ${m.over}px at 1024x640`)
  },
  // Job 9: "after load, 192 .cell divs are visible as a green checkerboard."
  9: async (p) => {
    const m = await p.evaluate(() => { const c = [...document.querySelectorAll('#grid .cell')]; return { n: c.length, a: c.filter((e) => e.classList.contains('grass-a')).length, b: c.filter((e) => e.classList.contains('grass-b')).length, game: !!(window.game && window.game.state), w: c[0]?.getBoundingClientRect().width } })
    need(m.n === 192, `${m.n} cells in #grid, the job says 192`)
    need(m.a === 96 && m.b === 96, `grass-a ${m.a} and grass-b ${m.b} cells, a checkerboard has 96 of each`)
    need(m.game, 'window.game.state is missing')
    need(Math.abs(m.w - 40) <= 2, `a cell is ${m.w}px wide, the spec says 40px`)
  },
  // Job 10: "click [data-tool="road"] -> it has class selected; click cell (0,0) -> #funds text contains 490; click cell (0,0) again -> #toast is visible and funds still 490."
  10: async (p) => {
    need(await p.evaluate(() => document.querySelectorAll('#grid .cell').length) === 192, 'not 192 cells')
    await p.click('[data-tool="road"]')
    need(await p.evaluate(() => document.querySelector('[data-tool="road"]').classList.contains('selected')), 'the road button has no class "selected" after a click')
    await p.click(cell(0, 0))
    need(String(await text(p, '#funds')).includes('490'), `#funds reads "${await text(p, '#funds')}" after one road, expected 490`)
    await p.click(cell(0, 0)); await p.waitForTimeout(150)
    need(await visible(p, '#toast'), '#toast is not visible after a click on an occupied tile')
    need(String(await text(p, '#funds')).includes('490'), `#funds changed to "${await text(p, '#funds')}" on a refused placement`)
  },
  // Job 11: "read tick; click #pauseBtn; wait 2.2s; assert tick unchanged; click again; wait 2.2s; assert tick increased by >= 2."
  11: async (p) => {
    const tick = () => p.evaluate(() => window.game.state.tick)
    await p.click('#pauseBtn'); const t0 = await tick(); await p.waitForTimeout(2200)
    need(await tick() === t0, `paused, the tick still went from ${t0} to ${await tick()}`)
    await p.click('#pauseBtn'); await p.waitForTimeout(2500)
    need(await tick() >= t0 + 2, `resumed, the tick went from ${t0} to ${await tick()} in 2.5 s, expected 2 more`)
  },
  // Job 12: "place a plant, a house and a road next to it; wait 2.5s; #date matches; #population >= 1; #happiness has a face."
  12: async (p) => {
    await place(p, 'plant', 5, 5); await place(p, 'house', 5, 6); await place(p, 'road', 5, 7); await p.waitForTimeout(2500)
    const date = String(await text(p, '#date')).trim(), pop = String(await text(p, '#population')), happy = String(await text(p, '#happiness'))
    need(/^[A-Za-z]{3}, Year \d+$/.test(date), `#date reads "${date}"`)
    need(Number((pop.match(/\d+/) || [0])[0]) >= 1, `#population reads "${pop}" after 2.5 s with a working house`)
    need(FACES.some((f) => happy.includes(f)), `#happiness reads "${happy}", no face in it`)
  },
  // Job 13: "set window.game.state.funds = -100; wait 1.2s; #gameover is visible; click #restartBtn; #gameover hidden and #funds shows $500."
  13: async (p) => {
    need(!(await visible(p, '#gameover')), '#gameover is visible on a fresh page')
    await p.evaluate(() => { window.game.state.funds = -100 }); await p.waitForTimeout(1300)
    need(await visible(p, '#gameover'), '#gameover is not visible 1.3 s after funds were set to -100')
    await p.click('#restartBtn'); await p.waitForTimeout(150)
    need(!(await visible(p, '#gameover')), '#gameover is still visible after Restart')
    need(String(await text(p, '#funds')).includes('500'), `#funds reads "${await text(p, '#funds')}" after Restart, expected $500`)
  },
  // Job 16: "place a small starter city via scripted clicks (plant at (5,5), house at (5,6), road at (5,7), park at (6,6)), wait 3 seconds, screenshot ... no console errors."
  16: async (p) => {
    need(await p.evaluate(() => document.querySelector('[data-tool="road"]').classList.contains('selected')), 'the road tool is not the selected one on a fresh page')
    await demo(p)
    const m = await p.evaluate(() => { const at = (x, y) => document.querySelector(`#grid .cell[data-x="${x}"][data-y="${y}"]`)?.textContent || ''; return { plant: at(5, 5), house: at(5, 6), road: at(5, 7), park: at(6, 6), how: document.body.textContent.includes('How to play'), tools: document.querySelectorAll('#toolbar [data-tool]').length } })
    need(m.plant.includes('🏭') && m.house.includes('🏠') && m.road.includes('🛣') && m.park.includes('🌳'), `the four tiles read "${m.plant}" "${m.house}" "${m.road}" "${m.park}"`)
    need(m.how && m.tools === 6, 'the sidebar lacks "How to play" or its six tools')
    const date = String(await text(p, '#date')).trim()
    need(/^[A-Za-z]{3}, Year \d+$/.test(date) && date !== 'Jan, Year 1', `#date reads "${date}" after 3 s, expected later than Jan, Year 1`)
  },
}

// The little city of job 16, also used for the screenshot after each kept job (once the page can take clicks).
export async function demo(p) {
  if (!(await p.evaluate(() => !!document.querySelector('#grid .cell[data-x="5"][data-y="5"]')))) return
  await place(p, 'plant', 5, 5); await place(p, 'house', 5, 6); await place(p, 'road', 5, 7); await place(p, 'park', 6, 6); await p.waitForTimeout(3000)
}

// Job 14's test is in words in the plan ("extend test/static.test.js: assert index.html contains How to play,
// data-tool="bulldoze" with Free, and all six tool emojis ... use the broom for bulldoze"); as code:
export const tests = {
  14: { file: 'test/static.test.js', code: `test('sidebar: how to play, legend and tool labels',()=>{
  const h=fs.readFileSync('index.html','utf8');
  assert.ok(h.includes('How to play'),'missing How to play');
  assert.ok(/data-tool="bulldoze"[^>]*>[^]{0,200}?Free/.test(h),'the bulldoze button does not say Free');
  for(const e of ['🛣','🏠','🏪','🌳','🏭','🧹']) assert.ok(h.includes(e),'missing '+e);
});` },
}

// Job 15 adds tests to the suite; it may extend a test file, never change what is there.
export const addsTests = [15]
