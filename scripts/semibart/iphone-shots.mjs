// The game at iPhone size, signed in as a check account. Sends nothing.
//   ( set -a; . ./.env.local; set +a; node scripts/semibart/iphone-shots.mjs <dir> [base] [--files] )
// base: http://localhost:3277 (the default) or https://ola.cx. With --files the page and its scripts come from
// this checkout's public/semibart while everything else (sign-in, rooms, notes) is the base's: a change can be
// looked at on the live site's data before it is pushed, with no dev server.
// Part 1, pictures (WebKit, Safari's engine): upright (phone.js: close up, the panels' tall layouts, the whole
// room, the stage as short as it is with the keyboard up) and sideways.
// Part 2, fingers (Chromium, which can be sent real touches): drag to look, pinch in and out, press and hold.
//
// Sideways is NOT Playwright's 'iPhone 15 landscape' (734 x 343): on Bart's iPhone (screenshot, Dec 3) Safari's
// address bar and tab bar leave the page 271 points of height, so the game is 481 x 271.
// No headless browser has Safari's bars or its keyboard: the keyboard here is only a shorter window.
import fs from 'node:fs';
import { webkit, chromium, devices } from 'playwright';
import { sessionToken, cast } from './check-session.mjs';
const args = process.argv.slice(2), files = args.includes('--files'), [out, base = 'http://localhost:3277'] = args.filter(a => a !== '--files');
if (!out) { console.error('need <dir>'); process.exit(1); }
const who = cast(base)[0], token = await sessionToken(who, base);
const sideways = { ...devices['iPhone 15 landscape'], viewport: { width: 852, height: 271 } };
const bad = [];
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', md: 'text/markdown; charset=utf-8', png: 'image/png', json: 'application/json' };
const open = async (b, dev) => {
  const ctx = await b.newContext({ ...dev });
  await ctx.addCookies([{ name: 'semibart_session', value: token, url: base }]);
  if (files) await ctx.route(u => u.origin === new URL(base).origin && /^\/semibart(\/[\w.-]+\.(js|md|png|json|html))?$/.test(u.pathname), r => {
    const name = new URL(r.request().url()).pathname.replace(/^\/semibart\/?/, '') || 'index.html', f = 'public/semibart/' + name;
    return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: TYPES[name.split('.').pop()] }) : r.continue();
  });
  const p = await ctx.newPage(); p.on('pageerror', e => bad.push('page error: ' + e.message));
  await p.goto(base + '/semibart?v=' + Date.now()); await p.waitForFunction(() => window.quest && window.quest.me && window.questView, null, { timeout: 60000 });
  return { ctx, p };
};
const idle = p => p.waitForFunction(() => !window.quest.S.busy && !window.quest.S.line, null, { timeout: 60000 });
const intoStudy = async p => {
  await p.evaluate(() => { const q = window.quest, h = q.hot().find(x => x.name.startsWith('Study 16')); q.run(() => q.doAction(h.def, h)); });
  await p.waitForFunction(() => window.quest.S.scene === 'room', null, { timeout: 30000 });
  await p.evaluate(() => { window.fastLines = setInterval(() => { const S = window.quest.S; if (S.line && S.line.t > 0.2) S.line.t = S.line.dur; }, 30); });
  await idle(p); await p.evaluate(() => clearInterval(window.fastLines)); await p.waitForTimeout(700);
};
const view = p => p.evaluate(() => { const V = window.questView; return { tall: V.tall, zoom: V.zoom, pan: Math.round(V.pan), W: V.W, H: V.H, wh: Math.round(V.wh), sw: Math.round(V.sw) }; });

/* ---------- part 1: pictures ---------- */
const wk = await webkit.launch();
for (const [tag, dev] of [['upright', devices['iPhone 15']], ['sideways', sideways]]) {
  const { ctx, p } = await open(wk, dev);
  const shot = n => p.screenshot({ path: `${out}/${tag}-${n}.png` });
  const font = sel => p.evaluate(s => { const e = document.querySelector(s); return e ? Math.round(parseFloat(getComputedStyle(e).fontSize) * 10) / 10 : null; }, sel);
  console.log(tag, JSON.stringify(await view(p)));
  await shot('01-title');
  await p.tap('#startBtn'); await p.waitForFunction(() => window.quest.S.started); await p.waitForTimeout(2500); await shot('02-map');
  await p.evaluate(() => window.quest.openWho()); await p.waitForTimeout(400); await shot('03-who');
  console.log(tag, 'who row', await font('#whoList button'), 'search', await font('#whoQ'));
  await p.evaluate(() => document.getElementById('whoClose').click());
  await intoStudy(p); await shot('04-room'); console.log(tag, 'in the room', JSON.stringify(await view(p)));
  // someone across the room says a line: the view goes to them and the line is on screen
  await p.evaluate(() => { const q = window.quest; q.run(() => q.say('bart', 'Fifty-three more studies. Go knock. And mind the synthesizer on your way out.')); });
  await p.waitForTimeout(1300); await shot('05-line');
  const line = await p.evaluate(() => { const r = document.getElementById('line').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), font: parseFloat(getComputedStyle(document.getElementById('line')).fontSize) }; });
  console.log(tag, 'spoken line', JSON.stringify(line));
  if (line.left < 0 || line.right > dev.viewport.width || line.top < 0) bad.push(`${tag}: the spoken line is off the screen`);
  await p.evaluate(() => window.quest.skipLine()); await idle(p);
  await p.evaluate(() => { window.questNotes.openDesk(window.quest.S.room); }); await p.waitForTimeout(1200); await shot('06-board');
  console.log(tag, 'note', await font('.nb-note'));
  await p.evaluate(() => { const c = document.querySelector('.nb-veil [data-write]'); if (c) c.click(); }); await p.waitForTimeout(800); await shot('07-pad');
  console.log(tag, 'pad textarea', await font('.nb-pad textarea'));
  await p.evaluate(() => { const c = document.querySelector('.nb-veil [data-close]'); if (c) c.click(); }); await p.waitForTimeout(400);
  await p.evaluate(() => { window.questGhosts.openCard(window.quest.S.room); }); await p.waitForTimeout(1500); await shot('08-ghost-card');
  console.log(tag, 'ghost row', await font('.gc-list li'));
  const card = await p.evaluate(() => { const c = document.querySelector('.gc-card'); if (!c) return null; const r = c.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight, scrolled: document.getElementById('stage').scrollTop }; });
  if (!card || card.top < 0 || card.bottom > card.h || card.scrolled) bad.push(`${tag}: the ghosts' card is not on the screen ` + JSON.stringify(card));
  await p.evaluate(() => { const c = document.querySelector('.gc-veil [data-close]'); if (c) c.click(); }); await p.waitForTimeout(300);
  await p.evaluate(() => { const G = window.questGhosts, id = Object.keys(G.GHOSTS)[0]; G.H.room = window.quest.S.room; G.H.id = id; G.H.a = 1; G.openChat(id); }); await p.waitForTimeout(800); await shot('09-ghost-chat');
  const chat = await p.evaluate(() => { const i = document.querySelector('.cl-panel input').getBoundingClientRect(), x = document.querySelector('.cl-x').getBoundingClientRect(); return { lineTop: Math.round(i.top), lineBottom: Math.round(i.bottom), close: [Math.round(x.width), Math.round(x.height)] }; });
  console.log(tag, 'chat line', JSON.stringify(chat));
  if (tag === 'upright') {
    // the keyboard up: all a headless browser can do is make the window as short as what is left above one
    await p.setViewportSize({ width: 393, height: 400 }); await p.waitForTimeout(500); await shot('10-chat-keyboard-up');
    const k = await p.evaluate(() => { const i = document.querySelector('.cl-panel input').getBoundingClientRect(); return { lineBottom: Math.round(i.bottom), h: innerHeight }; });
    console.log(tag, 'with 400 points of height', JSON.stringify(k), JSON.stringify(await view(p)));
    if (k.lineBottom > k.h) bad.push('upright: the line you type on is under the keyboard');
    await p.setViewportSize(dev.viewport); await p.waitForTimeout(400);
  }
  await p.evaluate(() => { window.questGhosts.closeChat(); const G = window.questGhosts; G.H.id = null; G.H.a = 0; window.semibartAccounts.toggleMenu(); }); await p.waitForTimeout(400); await shot('11-menu');
  await p.evaluate(() => { window.semibartAccounts.closeMenu(); window.semibartAccounts.openHelp(); }); await p.waitForTimeout(400); await shot('12-help');
  await p.evaluate(() => { const b = document.querySelector('.sb-pane .sb-btn'); if (b) b.click(); });
  if (tag === 'upright') { await p.evaluate(() => window.questView.setZoom(false)); await p.waitForTimeout(500); await shot('13-whole-room'); console.log(tag, 'whole room', JSON.stringify(await view(p))); await p.evaluate(() => window.questView.setZoom(true)); }
  // a finished book, if anyone has one: its second page
  const book = await p.evaluate(async () => { const B = window.questBooks; try { await B.load(); } catch (e) {} const who = [...B.done][0]; if (!who) return null; B.openBook(who); await new Promise(z => setTimeout(z, 1500)); const pg = document.querySelector('.bk-page'); if (pg) pg.click(); await new Promise(z => setTimeout(z, 300)); const pg2 = document.querySelector('.bk-page'); if (pg2) pg2.click(); await new Promise(z => setTimeout(z, 300)); const t = document.querySelector('.bk-text'); return { who, font: t ? parseFloat(getComputedStyle(t).fontSize) : null, page: JSON.stringify(document.querySelector('.bk-page') && document.querySelector('.bk-page').getBoundingClientRect()) }; });
  console.log(tag, 'book', JSON.stringify(book)); if (book) { await shot('14-book'); await p.evaluate(() => window.questBooks.closeBook()); }
  const dock = await p.evaluate(() => [...document.querySelectorAll('#tk .tk-b')].filter(e => e.offsetWidth).map(e => { const r = e.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height) + '@' + Math.round(r.top); }));
  console.log(tag, 'dock buttons', dock.join(' '));
  await ctx.close();
}
{ // signed out: the sign-in form on the title card
  const ctx = await wk.newContext({ ...devices['iPhone 15'] });
  if (files) await ctx.route(u => u.origin === new URL(base).origin && /^\/semibart(\/[\w.-]+\.(js|md|png|json|html))?$/.test(u.pathname), r => { const name = new URL(r.request().url()).pathname.replace(/^\/semibart\/?/, '') || 'index.html', f = 'public/semibart/' + name; return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: TYPES[name.split('.').pop()] }) : r.continue(); });
  const p = await ctx.newPage(); await p.goto(base + '/semibart'); await p.waitForSelector('#sbName', { timeout: 60000 }); await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/upright-00-sign-in.png` });
  const f = await p.evaluate(() => { const i = document.getElementById('sbName'), r = i.getBoundingClientRect(), c = document.querySelector('.card').getBoundingClientRect(); return { font: getComputedStyle(i).fontSize, h: Math.round(r.height), card: [Math.round(c.left), Math.round(c.right)] }; });
  console.log('sign-in field', JSON.stringify(f)); if (parseFloat(f.font) < 16) bad.push('the sign-in field is under 16 points: Safari will zoom the page');
  await ctx.close();
}
await wk.close();

/* ---------- part 2: fingers ---------- */
const cr = await chromium.launch();
{
  const { ctx, p } = await open(cr, { ...devices['iPhone 15'], defaultBrowserType: 'chromium' });
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q[0], y: q[1], id: i })) });
  await p.tap('#startBtn'); await p.waitForFunction(() => window.quest.S.started); await p.waitForTimeout(1500);
  await intoStudy(p);
  const v0 = await view(p);
  // drag right to left: the room slides, and stays where it was put
  await touch('touchStart', [[300, 250]]); for (let x = 300; x >= 120; x -= 20) { await touch('touchMove', [[x, 250]]); await p.waitForTimeout(16); } await touch('touchEnd', []);
  await p.waitForTimeout(500); const v1 = await view(p);
  console.log('drag', v0.pan, '->', v1.pan); if (Math.abs(v1.pan - v0.pan) < 100) bad.push('a drag did not move the room');
  const walked = await p.evaluate(() => window.quest.S.path.length); if (walked) bad.push('a drag was taken as a tap (the character walked)');
  // pinch in: the whole room; pinch out: close up
  const pinch = async (a, b) => { await touch('touchStart', [[196 - a, 120], [196 + a, 120]]); for (let i = 1; i <= 8; i++) { const d = a + (b - a) * i / 8; await touch('touchMove', [[196 - d, 120], [196 + d, 120]]); await p.waitForTimeout(16); } await touch('touchEnd', []); await p.waitForTimeout(400); };
  await pinch(120, 40); const v2 = await view(p); console.log('pinch in', JSON.stringify(v2)); if (v2.zoom) bad.push('a pinch in did not show the whole room');
  await p.screenshot({ path: `${out}/fingers-whole.png` });
  await pinch(40, 120); const v3 = await view(p); console.log('pinch out', JSON.stringify(v3)); if (!v3.zoom) bad.push('a pinch out did not go back to close up');
  // press and hold a thing that has a name: its name shows by the finger, then the character looks at it
  await p.evaluate(() => { const V = window.questView; V.pan = 0; V.free = true; window.dispatchEvent(new Event('resize')); }); await p.waitForTimeout(600);
  const at = await p.evaluate(() => { const q = window.quest, V = window.questView, h = q.hot().find(x => x.name === 'door'); return { x: V.sx(h.r[0] + h.r[2] / 2), y: V.sy(h.r[1] + 18 + h.r[3] / 2) }; });
  await touch('touchStart', [[at.x, at.y]]); await p.waitForTimeout(200);
  const label = await p.evaluate(() => { const l = document.getElementById('label'); return l.hidden ? null : l.textContent; });
  await p.waitForTimeout(500); await touch('touchEnd', []); await p.waitForTimeout(2500);
  const said = await p.evaluate(() => { const S = window.quest.S; return { line: S.line && S.line.text, scene: S.scene }; });
  console.log('hold on the door: name', JSON.stringify(label), 'then', JSON.stringify(said));
  if (label !== 'door') bad.push('no name by the finger'); if (!said.line || said.scene !== 'room') bad.push('press and hold did not look (or it walked out of the door)');
  await p.screenshot({ path: `${out}/fingers-hold.png` });
  await ctx.close();
}
await cr.close();
console.log(bad.length ? 'FAILED\n  ' + bad.join('\n  ') : 'ok');
process.exit(bad.length ? 1 : 0);
