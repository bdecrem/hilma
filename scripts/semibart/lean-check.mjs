// A ghost leans, once, for real (2026-12-05; public/semibart/lean.js, SOCIAL.md "A ghost leans"). As the
// first check account bring back Franklin Zimring (Study 1, Daniel's), come in by his link, click a thing in
// the study, press "Lean on it" under its line, and see the thing off for everyone (the rooms poll carries
// it); a second lean the same day is refused; the check account (an admin) puts it back. Shots: the study
// straight, the control, the thing off. Then the lean rows and the ghost are deleted. A ghost a check
// account brought back is quiet: no email to Bart.
// Usage: set -a; . ./.env.local; set +a; node scripts/semibart/lean-check.mjs <out-dir> [base] [thing]
//        base: http://localhost:3277 (default). `thing` picks what to lean on (default: the first that gives
//        and opens no link).
import { chromium } from 'playwright';
import { cast, isLocal, sessionToken } from './check-session.mjs';
const [OUT, BASE = 'http://localhost:3277', WANT] = process.argv.slice(2);
if (!OUT) { console.log('usage: lean-check.mjs <out-dir> [base] [thing]'); process.exit(2); }
const { SUPABASE_URL: SU, SUPABASE_SERVICE_KEY: SK } = process.env;
const GHOST_ID = 'zimring-franklin-1979', ROOM = 'daniel', STUDY = '1';
const HOST = new URL(BASE).hostname, PAGE = BASE + (isLocal(BASE) ? '/semibart' : '/');
const rest = async (path, opts = {}) => { const r = await fetch(`${SU}/rest/v1/${path}`, { ...opts, headers: { apikey: SK, authorization: `Bearer ${SK}`, 'content-type': 'application/json', prefer: 'return=representation' } }); const t = await r.text(); return t ? JSON.parse(t) : []; };
const api = async (path, cookie, body) => {
  const r = await fetch(BASE + '/api/semibart' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', origin: BASE, ...(cookie ? { cookie: `semibart_session=${cookie}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j, cookie: (/semibart_session=([^;]+)/.exec(r.headers.get('set-cookie') || '') || [])[1] };
};
let failed = false, login = null;
const ok = (cond, what) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${what}`); if (!cond) failed = true; };
const [a] = cast(BASE);
let browser;
try {
  const tA = await sessionToken(a, BASE);
  const made = await api('/ghosts', tA, { study: STUDY, revive: GHOST_ID });
  const link = (JSON.stringify(made.body).match(/https:[^"]*ghost=[A-Za-z0-9_-]+/) || [])[0];
  ok(!!link, `the check account brought the ghost back (${made.status})`);
  const inv = await api('/invite', null, { token: link.split('ghost=')[1] });
  login = inv.body.user && inv.body.user.character;
  ok(inv.status === 200 && inv.cookie && login, `came in by the link as ${login}`);

  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  await ctx.addCookies([{ name: 'semibart_session', value: inv.cookie, domain: HOST, path: '/' }]);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => { console.log('PAGE ERROR', e.message); failed = true; });
  await pg.goto(PAGE, { waitUntil: 'networkidle' });
  await pg.waitForFunction(() => window.quest && window.quest.me && window.questLean);
  if (await pg.locator('.sb-pane .sb-quiet').count()) await pg.click('.sb-pane .sb-quiet');   // the passcode pane: not now
  await pg.click('#startBtn'); await pg.waitForTimeout(900);
  await pg.evaluate(k => { const S = window.quest.S; S.scene = 'room'; S.room = k; S.x = 60; S.y = 136; S.face = 1; S.path = []; }, ROOM);
  await pg.waitForTimeout(900);
  const cvs = pg.locator('canvas').first();
  await cvs.screenshot({ path: `${OUT}/lean-0-straight.png` });
  const things = await pg.evaluate(k => { const q = window.quest; return window.questLean.gives(k).map(t => ({ ...t, href: !!(q.hot().find(h => h.name === t.name) || {}).href })); }, ROOM);
  const th = things.find(t => t.name === WANT) || things.find(t => !t.href);
  ok(!!th, `things that give in the study: ${things.map(t => t.name).join(', ')}; leaning on: ${th && th.name}`);
  const box = await cvs.boundingBox(), dims = await pg.evaluate(() => ({ W: window.quest.gfx.W, FH: window.quest.gfx.FH, OY: window.quest.gfx.OY }));
  await pg.mouse.click(box.x + (th.r[0] + th.r[2] / 2) / dims.W * box.width, box.y + (th.r[1] + th.r[3] / 2 + dims.OY) / dims.FH * box.height);
  await pg.waitForSelector('#choices button', { timeout: 20000 });
  const label = await pg.locator('#choices button').first().textContent();
  ok(label === 'Lean on it', `after the thing's own line, one control: "${label}"`);
  await pg.screenshot({ path: `${OUT}/lean-1-control.png` });
  await pg.click('#choices button');
  await pg.waitForFunction(k => !!window.questLean.state()[k], ROOM, { timeout: 15000 });
  await pg.waitForTimeout(1200);
  await cvs.screenshot({ path: `${OUT}/lean-2-off.png` });
  const idx = await api('/rooms');
  ok(idx.body.off && idx.body.off[ROOM] && idx.body.off[ROOM].thing === th.name, `every open game is told: ${JSON.stringify(idx.body.off && idx.body.off[ROOM])}`);
  const again = await api('/lean', inv.cookie, { room: ROOM, thing: th.name, r: th.r });
  ok(again.status === 429, `a second lean the same day is refused (${again.status}: ${again.body.say})`);
  const wrong = await api('/lean', tA, { room: ROOM, thing: th.name, r: th.r });
  ok(wrong.status === 403, `a fellow cannot lean (${wrong.status})`);
  const back = await api('/lean', tA, { room: ROOM, right: 1 });
  const idx2 = await api('/rooms');
  ok(back.status === 200 && !(idx2.body.off && idx2.body.off[ROOM]), `put back by an admin (${back.status}); the study is straight again`);
} catch (e) { console.log('FAIL', e.message); failed = true; }
finally {
  if (browser) await browser.close();
  if (login) { const l = await rest(`semibart_leans?by_character=eq.${login}`, { method: 'DELETE' }); console.log(`cleaned up: ${l.length} lean row(s)`); }
  const gone = await rest(`semibart_users?ghost_id=eq.${GHOST_ID}&activated_by=eq.${a}`, { method: 'DELETE' });
  console.log(`cleaned up: ${gone.length} ghost account(s)`);
}
process.exit(failed ? 1 : 0);
