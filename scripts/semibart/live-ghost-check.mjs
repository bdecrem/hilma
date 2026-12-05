// Live ghosts, once, for real (2026-12-04; SOCIAL.md "Live ghosts"). As the first check account, ask a
// study's Claude to activate a ghost through the chat; sign in as that ghost on the normal sign-in; post on
// its own board; as the second check account leave it a note; read the board in the study and shoot it;
// see a room change as the ghost refused and the door-frame Claude answer it in one line. Then delete the
// ghost account and its notes. A ghost activated by a check account is quiet: no wire line, no email.
// Usage: set -a; . ./.env.local; set +a; node scripts/semibart/live-ghost-check.mjs <out-dir> [base]
//        base: http://localhost:3277 (default; check + check2) or https://casbs.quest (check2 + check3).
import { chromium } from 'playwright';
import { cast, isLocal, sessionToken } from './check-session.mjs';
const [OUT, BASE = 'http://localhost:3277'] = process.argv.slice(2);
if (!OUT) { console.log('usage: live-ghost-check.mjs <out-dir> [base]'); process.exit(2); }
const { SUPABASE_URL: SU, SUPABASE_SERVICE_KEY: SK } = process.env;
const GHOST = 'Bruce Quarrington', ROOM = 'daniel', PASS = String(1000 + Math.floor(Math.random() * 9000));
const rest = async (path, opts = {}) => { const r = await fetch(`${SU}/rest/v1/${path}`, { ...opts, headers: { apikey: SK, authorization: `Bearer ${SK}`, 'content-type': 'application/json', prefer: 'return=representation', ...(opts.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`${path}: ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
const api = async (path, cookie, body, method) => {
  const r = await fetch(BASE + '/api/semibart' + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', origin: BASE, ...(cookie ? { cookie: `semibart_session=${cookie}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j, cookie: (/semibart_session=([^;]+)/.exec(r.headers.get('set-cookie') || '') || [])[1] };
};
const ok = (cond, what) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${what}`); if (!cond) failed = true; };
let failed = false, ghostId = null;
const [a, b] = cast(BASE);
try {
  const tA = await sessionToken(a, BASE), tB = await sessionToken(b, BASE);
  // 1. activate through the chat
  const act = await api('/agent', tA, { room: ROOM, messages: [{ role: 'user', text: `Activate the ghost of ${GHOST}, passcode ${PASS}.` }] });
  console.log(`  ${a} -> Claude: "${act.body.reply}"`);
  const gh = act.body.ghost;
  ok(act.status === 200 && gh && !gh.already && gh.login && act.body.reply.includes(gh.login) && act.body.reply.includes(PASS), `activated through the chat, Claude gives the sign-in name and the passcode (${gh && gh.login})`);
  if (!gh) throw new Error('no ghost came back');
  const [row] = await rest(`semibart_users?select=id,kind,study,activated_by,last_seen_at&character=eq.${gh.login}`);
  ghostId = row && row.id;
  ok(row && row.kind === 'ghost' && row.activated_by === a && !row.last_seen_at, 'the account row: kind ghost, activated by the check account, not signed in yet');
  // asking again changes nothing
  const again = await api('/agent', tA, { room: ROOM, messages: [{ role: 'user', text: `Activate the ghost of ${GHOST}, passcode 9999.` }] });
  console.log(`  again: "${again.body.reply}"`);
  ok(again.body.ghost && again.body.ghost.already && !again.body.reply.includes('9999'), 'asked again: already activated, the passcode not changed');
  // 2. sign in as the ghost
  const li = await api('/login', null, { name: gh.login, passcode: PASS });
  ok(li.status === 200 && li.body.user && li.body.user.kind === 'ghost' && li.cookie, `signed in as ${gh.login} on the normal sign-in`);
  const tG = li.cookie;
  // 3. the ghost posts on its own board; 4. the second account leaves it a note
  const own = await api('/desk', tG, { to: gh.login, body: 'Back in Study 1. The chair is new.' });
  ok(own.status === 200, 'the ghost posted on its own board');
  const other = await api('/desk', tB, { to: gh.login, body: 'Welcome back. Lunch is at noon.' });
  ok(other.status === 200, `${b} left the ghost a note`);
  // 5. the board in the study
  const desk = await api(`/desk?room=${ROOM}`, tB);
  const board = (desk.body.ghosts || []).find(x => x.character === gh.login);
  ok(board && board.notes.length === 2, `the board is in ${ROOM}'s study with both notes (${board ? board.notes.length : 0})`);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: 'semibart_session', value: tB, domain: new URL(BASE).hostname, path: '/' }]);
  const page = await ctx.newPage();
  await page.goto(BASE + (isLocal(BASE) ? '/semibart' : '/'), { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.quest && window.quest.me);
  await page.click('#startBtn'); await page.waitForTimeout(800);
  await page.evaluate(k => { const S = window.quest.S; S.scene = 'room'; S.room = k; S.x = 60; S.y = 136; S.face = 1; S.path = []; }, ROOM);
  await page.waitForTimeout(2500);
  const spot = await page.evaluate(() => window.quest.hot().map(h => h.name).find(n => /board/.test(n) && /Quarrington/.test(n)));
  ok(!!spot, `the board has a name in the room ("${spot}")`);
  await page.screenshot({ path: `${OUT}/live-ghost-board-${new URL(BASE).hostname}.png` });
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
