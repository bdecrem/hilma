// Live ghosts, once, for real (2026-12-04; SOCIAL.md "Live ghosts"). As the first check account, open the
// Ghosts in the Study card in Daniel's study (Study 1) and press "Bring to life" on Franklin Zimring's row (a fellow the list allows a link for; a row
// the list does not allow, Bruce Quarrington's, has no control and the server refuses it)
// (shot: ghost-picker-<host>.png); open the link it gives in a fresh browser, which signs in as the ghost,
// and set a passcode in the pane it opens; sign in again with that passcode on the normal sign-in; post on
// the ghost's own board; as the second check account leave it a note; read the board in the study and shoot
// it; see the link still open within a day of its first opening, a room change as the ghost refused and the door-frame Claude say so.
// Then delete the ghost account and its notes. A ghost a check account brought back is quiet: no wire line,
// no email to Bart.
// Usage: set -a; . ./.env.local; set +a; node scripts/semibart/live-ghost-check.mjs <out-dir> [base]
//        base: http://localhost:3277 (default; check + check2) or https://casbs.quest (check2 + check3).
import { chromium } from 'playwright';
import { cast, isLocal, sessionToken } from './check-session.mjs';
const [OUT, BASE = 'http://localhost:3277'] = process.argv.slice(2);
if (!OUT) { console.log('usage: live-ghost-check.mjs <out-dir> [base]'); process.exit(2); }
const { SUPABASE_URL: SU, SUPABASE_SERVICE_KEY: SK } = process.env;
const GHOST_ID = 'zimring-franklin-1979', GHOST = 'Franklin E. Zimring', NO_LINK_ID = 'quarrington-bruce-1957', ROOM = 'daniel', PASS = String(1000 + Math.floor(Math.random() * 9000));
const HOST = new URL(BASE).hostname, PAGE = BASE + (isLocal(BASE) ? '/semibart' : '/');
const rest = async (path, opts = {}) => { const r = await fetch(`${SU}/rest/v1/${path}`, { ...opts, headers: { apikey: SK, authorization: `Bearer ${SK}`, 'content-type': 'application/json', prefer: 'return=representation', ...(opts.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`${path}: ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
const api = async (path, cookie, body, method) => {
  const r = await fetch(BASE + '/api/semibart' + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', origin: BASE, ...(cookie ? { cookie: `semibart_session=${cookie}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j, cookie: (/semibart_session=([^;]+)/.exec(r.headers.get('set-cookie') || '') || [])[1] };
};
const ok = (cond, what) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${what}`); if (!cond) failed = true; };
let failed = false, ghostId = null;
const inRoom = (page, k, x = 60) => page.evaluate(([k, x]) => { const S = window.quest.S; S.scene = 'room'; S.room = k; S.x = x; S.y = 136; S.face = 1; S.path = []; }, [k, x]);
async function signedInPage(browser, token) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (token) await ctx.addCookies([{ name: 'semibart_session', value: token, domain: HOST, path: '/' }]);
  return ctx.newPage();
}
const [a, b] = cast(BASE);
try {
  const tA = await sessionToken(a, BASE), tB = await sessionToken(b, BASE);
  const browser = await chromium.launch();
  // 1. the picker: the card in Daniel's study, "Bring to life" on one row
  const pa = await signedInPage(browser, tA);
  await pa.goto(PAGE, { waitUntil: 'networkidle' }); await pa.waitForFunction(() => window.quest && window.quest.me);
  await pa.click('#startBtn'); await pa.waitForTimeout(800);
  await inRoom(pa, ROOM); await pa.waitForTimeout(1500);
  await pa.evaluate(() => window.questGhosts.openCard());
  const btn = pa.locator(`[data-row="${GHOST_ID}"] .gc-live[data-live]`);
  await btn.waitFor({ timeout: 10000 });
  ok(await btn.getAttribute('aria-label') === 'Bring to life', 'the row has a "Bring to life" control');
  ok(await pa.locator(`[data-row="${NO_LINK_ID}"] .gc-live`).count() === 0, 'a row the list gives no link (GHOST-INVITES.md) has no control');
  const refused = await api('/ghosts', tA, { study: '1', revive: NO_LINK_ID });
  ok(refused.status === 409 && /No invite link/.test(refused.body.error || ''), `the server refuses it too: ${refused.status} "${refused.body.error}"`);
  await btn.click();
  const linkInput = pa.locator(`[data-row="${GHOST_ID}"] + .gc-linkrow input`);
  await linkInput.waitFor({ timeout: 10000 });
  await pa.locator(`[data-row="${GHOST_ID}"]`).scrollIntoViewIfNeeded();
  await pa.screenshot({ path: `${OUT}/ghost-picker-${HOST}.png` });
  const link = await linkInput.inputValue();
  console.log(`  row: "${(await pa.locator(`[data-row="${GHOST_ID}"]`).innerText()).replace(/\s+/g, ' ')}"`);
  const token = (/[?&]ghost=([A-Za-z0-9_-]+)/.exec(link) || [])[1];
  ok(/^https:\/\/casbs\.quest\/\?ghost=/.test(link) && token && token.length >= 30, 'a link https://casbs.quest/?ghost=<long token> on the row');
  const [row] = await rest(`semibart_users?select=id,login,kind,activated_by,last_seen_at,passcode_hash,invite_hash&ghost_id=eq.${GHOST_ID}`);
  ghostId = row && row.id;
  ok(row && row.kind === 'ghost' && row.activated_by === a && !row.last_seen_at && !row.passcode_hash && row.invite_hash && row.invite_hash !== token, `the account row: ${row && row.login}, no passcode, the token kept only hashed`);
  const login = row.login;
  // 2. open the link in a fresh browser: signed in as the ghost, in the study, the passcode pane open
  const pg = await signedInPage(browser, null);
  await pg.goto(PAGE + '?ghost=' + token, { waitUntil: 'networkidle' });
  await pg.waitForSelector('#sbNew', { timeout: 15000 });
  const where = await pg.evaluate(() => ({ me: window.quest.me && window.quest.me.character, scene: window.quest.S.scene, room: window.quest.S.room, hint: (document.querySelector('.sb-pane .sb-hint') || {}).textContent || '' }));
  ok(where.me === login && where.scene === 'room' && where.room === ROOM && where.hint.includes(login), `the link signed in as ${where.me}, in ${where.room}'s study, the pane shows the sign-in name`);
  await pg.fill('#sbNew', PASS); await pg.fill('#sbNew2', PASS); await pg.click('.sb-pane .sb-btn'); await pg.waitForTimeout(1000);
  ok(!(await pg.locator('.sb-pane').count()), 'a passcode set in the pane');
  const again = await api('/invite', null, { token });
  ok(again.status === 200 && again.body.user && again.body.user.character === login && again.body.user.passcodeIsDefault === false, `the link still opens within a day of its first opening, and asks for no new passcode (${again.status})`);
  const li = await api('/login', null, { name: login, passcode: PASS });
  ok(li.status === 200 && li.body.user && li.body.user.kind === 'ghost' && li.cookie, `signed in again as ${login} with that passcode`);
  const tG = li.cookie;
  // 3. the ghost posts on its own board; 4. the second account leaves it a note
  const own = await api('/desk', tG, { to: login, body: 'Back in Study 1. The chair is new.' });
  ok(own.status === 200, 'the ghost posted on its own board');
  const other = await api('/desk', tB, { to: login, body: 'Welcome back. Lunch is at noon.' });
  ok(other.status === 200, `${b} left the ghost a note`);
  // 5. the board in the study
  const desk = await api(`/desk?room=${ROOM}`, tB);
  const board = (desk.body.ghosts || []).find(x => x.character === login);
  ok(board && board.notes.length === 2, `the board is in ${ROOM}'s study with both notes (${board ? board.notes.length : 0})`);
  const page = await signedInPage(browser, tB);
  await page.goto(PAGE, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.quest && window.quest.me);
  await page.click('#startBtn'); await page.waitForTimeout(800);
  await inRoom(page, ROOM); await page.waitForTimeout(2500);
  const spot = await page.evaluate(() => window.quest.hot().map(h => h.name).find(n => /board/.test(n) && /Zimring/.test(n)));
  ok(!!spot, `the board has a name in the room ("${spot}")`);
  await page.screenshot({ path: `${OUT}/live-ghost-board-${HOST}.png` });
  await browser.close();
  // 6. a room change as the ghost is refused; the door-frame Claude says ghosts do not decorate
  const dec = await api(`/rooms/${ROOM}`, tG, { prompt: 'Add a plant.' });
  ok(dec.status === 403, `a room change as the ghost is refused (${dec.status})`);
  const chat = await api('/agent', tG, { room: ROOM, messages: [{ role: 'user', text: 'Paint the walls blue.' }] });
  ok(/do not decorate/i.test(chat.body.reply || ''), `the door-frame Claude to the ghost: "${chat.body.reply}"`);
} catch (e) { failed = true; console.log('FAIL', e.message); }
finally {
  if (ghostId) {
    await rest(`semibart_notes?or=(to_user.eq.${ghostId},from_user.eq.${ghostId})`, { method: 'DELETE' });
    await rest(`semibart_users?id=eq.${ghostId}`, { method: 'DELETE' });
    const left = await rest(`semibart_users?select=id&id=eq.${ghostId}`);
    console.log(left.length ? 'FAIL the ghost account is still there' : 'cleaned up: the ghost account and its notes are deleted');
  }
}
process.exit(failed ? 1 : 0);
