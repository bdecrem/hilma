// How the game looks at iPhone size, upright and sideways, signed in as a check account. Sends nothing.
//   ( set -a; . .env.local; set +a; node scripts/semibart/iphone-shots.mjs <dir> [base] )
import { webkit, devices } from 'playwright';
import { sessionToken, cast } from './check-session.mjs';
const out = process.argv[2], base = process.argv[3] || 'https://ola.cx';
const who = cast(base)[0], token = await sessionToken(who, base);
const b = await webkit.launch();
// Sideways is NOT Playwright's 'iPhone 15 landscape' (734 x 343): on Bart's iPhone (screenshot, Dec 3) Safari's
// address bar and tab bar leave the page 271 points of height, so the game is 481 x 271. A sideways
// keyboard takes about 200 more. The home-screen app (no bars) is the full 852 x 393.
const sideways = { ...devices['iPhone 15 landscape'], viewport: { width: 852, height: 271 } };
const homeApp = { ...devices['iPhone 15 landscape'], viewport: { width: 734, height: 393 } };
for (const [tag, dev] of [['portrait', devices['iPhone 15']], ['landscape', sideways], ['homeapp', homeApp]]) {
  const ctx = await b.newContext({ ...dev });
  await ctx.addCookies([{ name: 'semibart_session', value: token, url: base }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '/semibart?v=' + Date.now()); await p.waitForFunction(() => window.quest && window.quest.me, null, { timeout: 60000 });
  const shot = n => p.screenshot({ path: `${out}/${tag}-${n}.png` });
  const size = await p.evaluate(() => { const s = document.getElementById('stage').getBoundingClientRect(); return { vw: innerWidth, vh: innerHeight, stage: [Math.round(s.width), Math.round(s.height)], px: +(s.width / 320).toFixed(2) }; });
  console.log(tag, JSON.stringify(size));
  await shot('1-title');
  await p.tap('#startBtn'); await p.waitForFunction(() => window.quest.S.started); await p.waitForTimeout(2500); await shot('2-map');
  await p.evaluate(() => { const q = window.quest, h = q.hot().find(x => x.name.startsWith('Study 16')); q.run(() => q.doAction(h.def, h)); });
  await p.waitForFunction(() => window.quest.S.scene === 'room', null, { timeout: 30000 });
  await p.evaluate(() => { setInterval(() => { const S = window.quest.S; if (S.line && S.line.t > 0.2) S.line.t = S.line.dur; }, 30); });
  await p.waitForFunction(() => !window.quest.S.busy && !window.quest.S.line, null, { timeout: 60000 }); await p.waitForTimeout(600); await shot('3-room');
  const spots = await p.evaluate(() => { const k = document.getElementById('cv').getBoundingClientRect().width / 320; return window.quest.hot().map(h => `${h.name} ${Math.round(h.r[2] * k)}x${Math.round(h.r[3] * k)}`); });
  console.log(tag, 'tap targets in the room, in points:', spots.join(' | '));
  await p.evaluate(() => { window.questNotes.openDesk(window.quest.S.room); }); await p.waitForTimeout(1200); await shot('4-board');
  await p.evaluate(() => { const c = document.querySelector('.nb-veil [data-write]'); if (c) c.click(); }); await p.waitForTimeout(800); await shot('5-write');
  const ta = await p.evaluate(() => { const t = document.querySelector('.nb-pad textarea'); if (!t) return null; const r = t.getBoundingClientRect(); return { font: getComputedStyle(t).fontSize, bottom: Math.round(r.bottom), vh: innerHeight }; });
  console.log(tag, 'note textarea', JSON.stringify(ta));
  await p.evaluate(() => { const c = document.querySelector('.nb-veil [data-close]'); if (c) c.click(); }); await p.waitForTimeout(400);
  await p.evaluate(() => { try { window.questGhosts.openCard(window.quest.S.room); } catch (e) {} }); await p.waitForTimeout(1500); await shot('6-ghost-card');
  await p.evaluate(() => { const c = document.querySelector('.gc-veil [data-close]'); if (c) c.click(); }); await p.waitForTimeout(300);
  await p.evaluate(() => { try { const G = window.questGhosts; const id = Object.keys(G.GHOSTS)[0]; G.H.room = window.quest.S.room; G.H.id = id; G.H.a = 1; G.openChat(id); } catch (e) { console.log(e); } }); await p.waitForTimeout(800); await shot('7-ghost-chat');
  const inp = await p.evaluate(() => { const i = document.querySelector('.cl-panel input'); if (!i) return null; const r = i.getBoundingClientRect(), x = document.querySelector('.cl-x').getBoundingClientRect(); return { font: getComputedStyle(i).fontSize, top: Math.round(r.top), vh: innerHeight, close: [Math.round(x.width), Math.round(x.height)] }; });
  console.log(tag, 'chat line', JSON.stringify(inp));
  await p.evaluate(() => { try { window.questGhosts.closeChat(); } catch (e) {} window.quest.openWho(); }); await p.waitForTimeout(500); await shot('8-who');
  await p.evaluate(() => { document.getElementById('whoClose').click(); window.semibartAccounts.toggleMenu(); }); await p.waitForTimeout(400); await shot('9-menu');
  const dock = await p.evaluate(() => [...document.querySelectorAll('#tk .tk-b')].map(e => { const r = e.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }));
  console.log(tag, 'dock buttons', dock.join(' '), 'errors', errs);
  await ctx.close();
}
await b.close();
