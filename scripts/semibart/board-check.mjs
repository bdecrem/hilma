// The announcement board by the dining room, once, for real (2026-12-04; SOCIAL.md "The announcement
// board"). As the first check account: walk up to the board from the map, pin a notice through the pad,
// see it on the board, read it large; tick the news card with no address on file, give one on the typing
// line, see it saved, untick it. As the second check account: see the notice, fail to take it down. Then
// the author takes it down. A check account's notice puts no line on the wire and sends no email; the
// check sends nothing. Everything it made is removed and the first account's address put back.
// Usage: set -a; . ./.env.local; set +a; node scripts/semibart/board-check.mjs <out-dir> [base]
//        base: http://localhost:3295 (check + check2) or https://casbs.quest (check2 + check3).
import { chromium } from 'playwright';
import { cast, isLocal, sessionToken } from './check-session.mjs';
const [OUT, BASE = 'http://localhost:3295'] = process.argv.slice(2);
if (!OUT) { console.log('usage: board-check.mjs <out-dir> [base]'); process.exit(2); }
const { SUPABASE_URL: SU, SUPABASE_SERVICE_KEY: SK } = process.env;
const HOST = new URL(BASE).hostname, PAGE = BASE + (isLocal(BASE) ? '/semibart' : '/');
const rest = async (path, opts = {}) => { const r = await fetch(`${SU}/rest/v1/${path}`, { ...opts, headers: { apikey: SK, authorization: `Bearer ${SK}`, 'content-type': 'application/json', prefer: 'return=representation', ...(opts.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`${path}: ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
const api = async (path, cookie, body, method) => {
  const r = await fetch(BASE + '/api/semibart' + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', origin: BASE, cookie: `semibart_session=${cookie}` }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j };
};
let failed = false;
const ok = (cond, what) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${what}`); if (!cond) failed = true; };
const [a, b] = cast(BASE);
const BODY = `Board check ${Date.now() % 100000}: the seminar room has a new kettle. It whistles in A flat. Nobody asked for this.`;
const MAIL = 'bdecrem+questcheck@gmail.com';
const [ua] = await rest(`semibart_users?select=id,email,notify,news_mail&character=eq.${a}`).catch(() => [null]);
const before = new Date().toISOString();
try {
  const tA = await sessionToken(a, BASE), tB = await sessionToken(b, BASE);
  const [ua2] = await rest(`semibart_users?select=id,email,notify,news_mail&character=eq.${a}`);
  await rest(`semibart_users?id=eq.${ua2.id}`, { method: 'PATCH', body: JSON.stringify({ email: null, notify: false, news_mail: false }) });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: 'semibart_session', value: tA, domain: HOST, path: '/' }]);
  const p = await ctx.newPage();
  await p.goto(PAGE, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.quest && window.quest.me && window.questBoard);
  await p.click('#startBtn'); await p.waitForTimeout(800);
  // 1. the board on the map, by the dining room's door: a name, and a click walks you up to it
  const spot = await p.evaluate(() => { const S = window.quest.S; S.x = 196; S.y = 309; S.cam = 200; S.camFree = true; return window.quest.hot().find(h => h.name === 'Announcement board'); });
  ok(!!spot, 'the board is on the map with a name');
  await p.evaluate(() => { window.quest.run(() => window.quest.doAction('read', window.quest.hot().find(h => h.name === 'Announcement board'))); });
  await p.waitForFunction(() => window.quest.S.room === window.quest.BOARD_ROOM, null, { timeout: 15000 });
  ok(true, 'clicking it walks up to the board, close up');
  // 2. pin a notice through the pad
  await p.evaluate(() => { window.questBoard.write(); });
  await p.fill('.bd-pad textarea', BODY); await p.click('.bd-pad [type=submit]');
  await p.waitForFunction(b => window.questBoard.st.notices.some(n => n.body === b), BODY, { timeout: 10000 });
  const mine = await p.evaluate(b => window.questBoard.st.notices.find(n => n.body === b), BODY);
  ok(!!mine, `pinned, newest on the board ("${mine.from.name}")`);
  const names = await p.evaluate(() => window.quest.hot().map(h => h.name));
  ok(names.includes(`notice from ${mine.from.name}`) && names.includes('Pin a notice') && names.includes('News by email'), 'the board has the notice, "Pin a notice" and the card');
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${OUT}/board-closeup-${HOST}.png` });
  // 3. read it large
  await p.evaluate(b => { window.questBoard.read(window.questBoard.st.notices.find(n => n.body === b)); }, BODY);
  await p.waitForSelector('.bd-big');
  ok((await p.locator('.bd-big p').innerText()) === BODY, 'it reads large');
  await p.screenshot({ path: `${OUT}/board-read-${HOST}.png` });
  await p.keyboard.press('Escape');
  // 4. the card: no address yet, so it asks on the typing line; then it is on; unticking turns it off
  const asked = p.evaluate(() => window.questBoard.toggleNews());
  await p.waitForSelector('.bd-panel input', { timeout: 10000 });
  await p.fill('.bd-panel input', MAIL); await p.press('.bd-panel input', 'Enter');
  await asked;
  let [row] = await rest(`semibart_users?select=email,notify,news_mail&character=eq.${a}`);
  ok(row.email === MAIL && row.news_mail === true && row.notify === false, `ticked: the address saved, news on, notes left off (${row.news_mail}, ${row.notify})`);
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${OUT}/board-ticked-${HOST}.png` });
  await p.evaluate(() => window.questBoard.toggleNews());
  [row] = await rest(`semibart_users?select=email,news_mail&character=eq.${a}`);
  ok(row.news_mail === false && row.email === MAIL, 'unticked: news off, the address kept');
  // 5. the second check account sees it and cannot take it down
  const seen = await api('/board', tB);
  ok(seen.status === 200 && seen.body.notices.some(n => n.id === mine.id), `${b} sees the notice`);
  const nope = await api(`/board?id=${mine.id}`, tB, null, 'DELETE');
  ok(nope.status === 403, `${b} cannot take it down (${nope.status})`);
  // 6. quiet: no wire line from a check account
  const evs = await rest(`semibart_events?select=id&actor=eq.${a}&room=eq.board&created_at=gte.${before}`);
  ok(!evs.length, 'no line on the wire');
  // 7. its author takes it down from the read view
  await p.evaluate(b => { window.questBoard.read(window.questBoard.st.notices.find(n => n.body === b)); }, BODY);
  await p.click('.bd-big .nb-off');
  await p.waitForFunction(b => !window.questBoard.st.notices.some(n => n.body === b), BODY, { timeout: 10000 });
  const [gone] = await rest(`semibart_notes?select=removed_at&id=eq.${mine.id}`);
  ok(gone && gone.removed_at, 'its author took it down');
  await browser.close();
} catch (e) { failed = true; console.log('FAIL', e.message); }
finally {
  const ids = (await rest(`semibart_users?select=id&character=in.(${a},${b})`)).map(u => u.id);
  await rest(`semibart_notes?place=eq.board&from_user=in.(${ids.join(',')})&created_at=gte.${before}`, { method: 'DELETE' });
  if (ua) await rest(`semibart_users?id=eq.${ua.id}`, { method: 'PATCH', body: JSON.stringify({ email: ua.email, notify: ua.notify, news_mail: ua.news_mail }) });
  console.log('cleaned up: the notices it pinned are deleted, the address put back');
}
process.exit(failed ? 1 : 0);
