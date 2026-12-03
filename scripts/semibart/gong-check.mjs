// The gong, once, for real (2026-12-03): two games side by side as the two check-only accounts,
// `check` (rings) and `check2` (gets the message on the wire and clicks through). Both type a line,
// one is addressed to a ghost, the ringer leaves and the gong ends. Shoots the room during the gong and
// the message as the second player sees it, and checks no line is left on the server afterwards.
// Check accounts ring on their own channel (gong.ts), so no real player's game hears this.
//   set -a; source ./.env.local; set +a
//   node scripts/semibart/gong-check.mjs <dir> [url, default http://localhost:3277/semibart]
// Creates check2 (role user, study 0, a random passcode nobody knows) the first time. It picks five
// ghosts for `check` in Study 36 and takes them out again at the end.
import { chromium } from 'playwright';
import { cast, sessionToken } from './check-session.mjs';
const [out, url = 'http://localhost:3277/semibart'] = process.argv.slice(2), base = new URL(url).origin;
const { SUPABASE_URL: SU, SUPABASE_SERVICE_KEY: SK, SEMIBART_SESSION_SECRET: SECRET } = process.env;
if (!out || !SU || !SK || !SECRET) { console.error('need <dir> and SUPABASE_URL, SUPABASE_SERVICE_KEY, SEMIBART_SESSION_SECRET'); process.exit(1); }
const FIVE = ['gordon-deborah-2001', 'parsons-talcott-1957', 'riker-william-1960', 'koopmans-tjalling-1968', 'foot-philippa-1981'];
const rest = async (path, opts = {}) => { const r = await fetch(`${SU}/rest/v1/${path}`, { ...opts, headers: { apikey: SK, authorization: `Bearer ${SK}`, 'content-type': 'application/json', prefer: 'return=representation', ...(opts.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`${path}: ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
let failed = 0; const ok = (name, cond, extra) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra !== undefined ? '  ' + JSON.stringify(extra) : ''}`); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// who plays: check and check2 on localhost, check2 and check3 on a live site (check-session.mjs)
const [tA, tB] = [await sessionToken(cast(base)[0], base), await sessionToken(cast(base)[1], base)];
// a fresh start: the check channel's old gongs (they only hold the cooldown) and check's picks
await rest('semibart_gongs?channel=eq.check', { method: 'DELETE' });
const pick = await fetch(base + '/api/semibart/ghosts', { method: 'POST', headers: { cookie: `semibart_session=${tA}`, 'content-type': 'application/json' }, body: JSON.stringify({ study: '36', picks: FIVE }) });
ok('check picked five in Study 36', pick.ok);

const b = await chromium.launch();
const open = async (token) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addCookies([{ name: 'semibart_session', value: token, url: base }]);
  const p = await ctx.newPage(); p.on('pageerror', e => console.log('  page error:', e.message));
  await p.goto(url); await p.waitForFunction(() => window.quest && window.quest.me && window.questGong, null, { timeout: 60000 });
  await p.evaluate(() => { const S = window.quest.S; setInterval(() => { if (S.line && S.line.t > 0.6) S.line.t = S.line.dur; }, 30); });
  await p.click('#startBtn'); await p.waitForFunction(() => window.quest.S.started, null, { timeout: 20000 });
  return p;
};
const A = await open(tA), B = await open(tB);
const at = (p, x, y) => p.evaluate(([x, y]) => { const c = document.getElementById('cv').getBoundingClientRect(); return { x: c.left + x / 320 * c.width, y: c.top + (y + 18) / 180 * c.height }; }, [x, y]);

// A walks into the seminar and bangs the gong (a real click on it, while the seminar is going)
await A.evaluate(() => window.quest.run(window.quest.enterSeminar));
await A.waitForFunction(() => window.quest.S.room === 'seminar' && window.quest.S.scene === 'room', null, { timeout: 20000 });
await A.waitForTimeout(2500);
const g = await at(A, 309, 101); await A.mouse.click(g.x, g.y);
await A.waitForFunction(() => window.questGong.st.in, null, { timeout: 30000 });
const rang = Date.now();
ok('A rang the gong', true);
// B, on the map, gets the message
await B.waitForSelector('#tk .tk-gong:not([hidden])', { timeout: 40000 });
const after = (Date.now() - rang) / 1000;
ok('B got the message', true, { seconds: after, text: await B.textContent('#tk .tk-gong span') });
await B.screenshot({ path: `${out}/gong-message.png` });
await B.click('#tk .tk-gong button');
await B.waitForFunction(() => window.questGong.st.in, null, { timeout: 30000 });
ok('B is in the room', true);
await sleep(4000);
// both type a line; B's is to a ghost
await A.fill('.gg-panel input', 'Thank you all for coming. I wanted to start with the ghosts.'); await A.press('.gg-panel input', 'Enter');
await sleep(2500);
await B.fill('.gg-panel input', 'Professor Parsons, in one sentence, what is a social system?'); await B.press('.gg-panel input', 'Enter');
let ghostLine = null; const g0 = Date.now();
while (!ghostLine && Date.now() - g0 < 40000) { await sleep(1000); ghostLine = await A.evaluate(() => { const f = [...document.querySelectorAll('.gg-say')].find(e => e.style.color === 'rgb(214, 218, 226)'); return f ? f.textContent : null; }); }
ok('a ghost answered', !!ghostLine, { line: ghostLine, seconds: (Date.now() - g0) / 1000 });
await A.screenshot({ path: `${out}/gong-room-A.png` });
await B.screenshot({ path: `${out}/gong-room-B.png` });
const [gong] = await rest('semibart_gongs?select=id,ghosts,ended_at&channel=eq.check&order=id.desc&limit=1');
ok('the gong holds five ghosts', gong && gong.ghosts.length === 5, gong && gong.ghosts.length);
// a ghost's line on the server after `id`, within 40 s (lines live 30 s there)
const lastId = async () => ((await rest(`semibart_gong_lines?select=id&gong_id=eq.${gong.id}&order=id.desc&limit=1`))[0] || { id: 0 }).id;
const ghostAfter = async id => { const t0 = Date.now(); while (Date.now() - t0 < 40000) { await sleep(1000); const [l] = await rest(`semibart_gong_lines?select=id,who,text&gong_id=eq.${gong.id}&kind=eq.ghost&id=gt.${id}&order=id&limit=1`); if (l) return { ...l, seconds: (Date.now() - t0) / 1000 }; } return null; };
// a question to nobody in particular, far from all five: a ghost still answers
let mark = await lastId();
await A.fill('.gg-panel input', 'What should I have for lunch today?'); await A.press('.gg-panel input', 'Enter');
let l = await ghostAfter(mark);
ok('a question to nobody still gets a ghost', !!l, l);
// A clicks the fourth ghost in the back row and says something that is not a question: that ghost answers
const names = await A.evaluate(() => window.questGong.st.names);
ok('the game knows the ghosts by name', names.length === 5 && names.every(n => n && n !== 'a ghost'), names);
const seat = await A.evaluate(() => window.questGong.st.ghosts[3].x);
const gp = await at(A, seat + 8, 46); await A.mouse.click(gp.x, gp.y);
await A.waitForFunction(() => window.questGong.st.to === 3, null, { timeout: 15000 });
ok('the line is to the ghost that was clicked', true, { gt: await A.textContent('.gg-panel .cl-gt'), hint: await A.getAttribute('.gg-panel input', 'placeholder') });
await sleep(8000); mark = await lastId();
await A.fill('.gg-panel input', 'I brought sandwiches for everyone.'); await A.press('.gg-panel input', 'Enter');
l = await ghostAfter(mark);
ok('the clicked ghost answers', !!l && l.who === 'g3', l);
await sleep(1500); await A.screenshot({ path: `${out}/gong-one-ghost.png` });
// the ringer leaves through the door: it ends for everyone
const door = await at(A, 18, 60); await A.mouse.click(door.x, door.y);
await A.waitForFunction(() => window.quest.S.scene === 'map', null, { timeout: 20000 });
await B.waitForFunction(() => !window.questGong.st.in, null, { timeout: 20000 });
ok('B saw it end', true);
const [g2] = await rest(`semibart_gongs?select=ended_at,end_reason&id=eq.${gong.id}`);
const lines = await rest(`semibart_gong_lines?select=id&gong_id=eq.${gong.id}`), ppl = await rest(`semibart_gong_people?select=character&gong_id=eq.${gong.id}`);
ok('ended, nothing kept', g2.ended_at && !lines.length && !ppl.length, { reason: g2.end_reason, lines: lines.length, people: ppl.length });
const wire = await rest(`semibart_events?select=text&text=ilike.*gong*&created_at=gte.${encodeURIComponent(new Date(rang - 60000).toISOString())}`);
ok('nothing on the real wire', !wire.length, wire);
await b.close();
// take check's picks out again
await fetch(base + '/api/semibart/ghosts', { method: 'POST', headers: { cookie: `semibart_session=${tA}`, 'content-type': 'application/json' }, body: JSON.stringify({ study: '36', picks: [] }) });
console.log(failed ? `${failed} failed` : 'all ok');
process.exit(failed ? 1 : 0);
