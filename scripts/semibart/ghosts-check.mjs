// The picked ghosts, once, in a real browser against a dev server (2026-12-03): sign in as the
// check-only account, walk into a study (default Alison's, Study 36), open the Ghosts in the Study
// card, tick one ghost, wait for its note (written by a web search after the pick is saved), walk in
// again, let the ghost drift through, and talk with it for three exchanges. Shots of the card and the
// ghost go to <dir>. The check account picks under its own name (it may pick in any study); its picks,
// its conversation and its allowance rows are taken out again at the end. The note stays: it is for everyone.
//   set -a; source ./.env.local; set +a; node scripts/semibart/ghosts-check.mjs <dir> [url] [room] [ghost id]
import { chromium } from 'playwright';
import { createHmac } from 'node:crypto';
const out = process.argv[2], url = process.argv[3] || 'http://localhost:3277/semibart', room = process.argv[4] || 'alison', pick = process.argv[5] || 'gordon-deborah-2001';
const { SUPABASE_URL: SU, SUPABASE_SERVICE_KEY: SK, SEMIBART_SESSION_SECRET: SECRET } = process.env;
if (!out || !SU || !SK || !SECRET) { console.error('need <dir> and SUPABASE_URL, SUPABASE_SERVICE_KEY, SEMIBART_SESSION_SECRET in the environment'); process.exit(1); }
const rest = async (path, opts = {}) => { const r = await fetch(`${SU}/rest/v1/${path}`, { ...opts, headers: { apikey: SK, authorization: `Bearer ${SK}`, 'content-type': 'application/json', prefer: 'return=representation', ...(opts.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`${path}: ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
const [me] = await rest('semibart_users?select=id,character,session_version&character=eq.check');
if (!me) { console.error('no check account: run node scripts/semibart/make-check-account.mjs'); process.exit(1); }
const payload = `${me.id}.${me.session_version}.${Date.now() + 3600e3}`;
const token = `${payload}.${createHmac('sha256', SECRET).update(`semibart.${payload}`).digest('hex')}`;
const started = new Date().toISOString();
let failed = 0; const ok = (name, cond, extra) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra !== undefined ? '  ' + JSON.stringify(extra) : ''}`); if (!cond) failed++; };

const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addCookies([{ name: 'semibart_session', value: token, url: new URL(url).origin }]);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
const shot = n => p.screenshot({ path: `${out}/ghosts-${n}.png` });
const spotXY = name => p.evaluate(n => { const h = window.quest.hot().find(x => x.name.startsWith(n)), c = document.getElementById('cv').getBoundingClientRect(); return h ? { x: c.left + (h.r[0] + h.r[2] / 2) / 320 * c.width, y: c.top + (h.r[1] + h.r[3] / 2 + 18) / 180 * c.height } : null; }, name);
const enter = async k => { await p.evaluate(k => { const S = window.quest.S; S.scene = 'room'; S.room = k; S.x = 120; S.y = 134; S.path = []; S.line = null; }, k); await p.waitForTimeout(1500); };
try {
  await p.goto(url); await p.waitForFunction(() => window.quest && window.quest.me && window.questGhosts, null, { timeout: 60000 });
  await p.evaluate(() => { const S = window.quest.S; setInterval(() => { if (S.line && S.line.t > 0.6) S.line.t = S.line.dur; }, 30); });
  await p.click('#startBtn'); await p.waitForFunction(() => window.quest.S.started, null, { timeout: 20000 });
  await p.waitForFunction(() => !window.quest.S.busy && !window.quest.S.line, null, { timeout: 60000 });
  await enter(room); await p.waitForTimeout(1500);
  const cardAt = await spotXY('Ghosts in the Study'); ok('the card is on the wall', !!cardAt, cardAt);
  await shot('1-room');
  await p.mouse.click(cardAt.x, cardAt.y); await p.waitForSelector('.gc-card', { timeout: 20000 }); await p.waitForTimeout(300);
  ok('the card lists the study', (await p.locator('.gc-list li').count()) > 20);
  await p.locator(`.gc-tick[data-id="${pick}"]`).scrollIntoViewIfNeeded();
  const t0 = Date.now();
  await p.click(`.gc-tick[data-id="${pick}"]`);
  await p.waitForFunction(id => { const s = Object.values(window.questGhosts.studies).find(c => c.d && c.d.mine && c.d.mine.includes(id)); return !!s; }, pick, { timeout: 20000 });
  ok('the pick saved', true, { ms: Date.now() - t0 });
  await p.waitForTimeout(300); await shot('2-card');
  await p.keyboard.press('Escape'); ok('Esc closes the card', !(await p.$('.gc-card')));
  // the note is written in the background
  const n0 = Date.now(); let ready = false;
  while (!ready && Date.now() - n0 < 180000) { await p.waitForTimeout(4000); ready = await p.evaluate(async ({ room, id }) => { const st = room === 'bart' ? '16' : String(window.quest.PEOPLE[room].n); const d = await window.questGhosts.loadStudy(st, true); return !!(d && d.ready && d.ready[id]); }, { room, id: pick }); }
  ok('the note is ready', ready, { s: Math.round((Date.now() - n0) / 1000) });
  // walk out and in again: one of your five drifts through after four to seven seconds
  await p.evaluate(() => { window.quest.S.scene = 'map'; }); await p.waitForTimeout(800); await enter(room);
  await p.waitForFunction(() => window.questGhosts.H.id && window.questGhosts.H.a > 0.6, null, { timeout: 15000 });
  ok('the ghost drifted in', await p.evaluate(() => window.questGhosts.H.id) === pick, await p.evaluate(() => window.questGhosts.H.mode));
  const gh = await spotXY('ghost'); await p.mouse.click(gh.x, gh.y);
  await p.waitForSelector('.gh-panel input', { timeout: 20000 }); await p.waitForTimeout(400);
  console.log('    opener:', await p.textContent('.gh-say'));
  for (const line of ['What are you working on this year?', 'How do you study that without a leader to ask?', 'Who are you?']) {
    await p.fill('.gh-panel input', line); await p.keyboard.press('Enter');
    await p.waitForFunction(() => !window.questGhosts.chat.busy && !document.querySelector('.gh-say.wait'), null, { timeout: 60000 });
    console.log(`    > ${line}\n      ${await p.textContent('.gh-say')}`);
  }
  await shot('3-ghost');
  const talk = await rest(`semibart_ghost_turns?select=role,text&character=eq.check&ghost_id=eq.${pick}&order=id`);
  ok('the conversation is kept', talk.filter(t => t.role === 'user').length === 3, talk.length);
  const st = await p.evaluate(({ room }) => window.questGhosts.studies[String(window.quest.PEOPLE[room].n)].d, { room });
  await p.waitForTimeout(1500); await shot('4-counted');
  ok('page errors', !errs.length, errs);
} finally {
  await rest(`semibart_ghost_picks?character=eq.check`, { method: 'DELETE' });
  await rest(`semibart_ghost_turns?character=eq.check&created_at=gte.${encodeURIComponent(started)}`, { method: 'DELETE' });
  await rest(`semibart_agent_turns?character=eq.check&created_at=gte.${encodeURIComponent(started)}`, { method: 'DELETE' });
  await b.close();
}
console.log(failed ? `${failed} failed` : 'all ok'); process.exit(failed ? 1 : 0);
