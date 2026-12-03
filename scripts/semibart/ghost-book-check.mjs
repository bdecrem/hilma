// The book the ghosts write, once, for real (2026-12-03; replaces leaves-check.mjs, leaves no longer
// fall). As the check-only account against a dev server: pick five ghosts in a study (default 36),
// wait for their notes, have three exchanges with each through the API (a real talk), wait for the
// book to be written in the background, then open it in the game and shoot the cover, the preface, a
// chapter page with margin notes, a drawing, the plate and the credits, plus a shelf with grey spines.
// Prints the book's text, how long it took and its tokens. Never a real fellow's account.
//   set -a; source ./.env.local; set +a
//   node scripts/semibart/ghost-book-check.mjs <dir> [url] [--look] [--clean]
//   --look: skip the talking, only open the check account's book; --clean: take the check account's
//   picks, turns, book and job out again at the end (the notes stay: they are for everyone).
import { chromium } from 'playwright';
import { createHmac } from 'node:crypto';
const args = process.argv.slice(2), flags = new Set(args.filter(a => a.startsWith('--'))), pos = args.filter(a => !a.startsWith('--'));
const out = pos[0], url = pos[1] || 'http://localhost:3277/semibart', base = new URL(url).origin;
const STUDY = '36', FIVE = ['gordon-deborah-2001', 'parsons-talcott-1957', 'riker-william-1960', 'koopmans-tjalling-1968', 'foot-philippa-1981'];
const LINES = [
  'I study how small towns decide where the new school goes. What would you look at first?',
  'In my towns the meetings are loud, but the decision is usually made before anyone arrives. Is that a problem?',
  'What do you think I am missing?',
];
const { SUPABASE_URL: SU, SUPABASE_SERVICE_KEY: SK, SEMIBART_SESSION_SECRET: SECRET } = process.env;
if (!out || !SU || !SK || !SECRET) { console.error('need <dir> and SUPABASE_URL, SUPABASE_SERVICE_KEY, SEMIBART_SESSION_SECRET in the environment'); process.exit(1); }
const rest = async (path, opts = {}) => { const r = await fetch(`${SU}/rest/v1/${path}`, { ...opts, headers: { apikey: SK, authorization: `Bearer ${SK}`, 'content-type': 'application/json', prefer: 'return=representation', ...(opts.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`${path}: ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
const [me] = await rest('semibart_users?select=id,character,session_version&character=eq.check');
if (!me) { console.error('no check account: run node scripts/semibart/make-check-account.mjs'); process.exit(1); }
const payload = `${me.id}.${me.session_version}.${Date.now() + 3600e3}`;
const cookie = `semibart_session=${payload}.${createHmac('sha256', SECRET).update(`semibart.${payload}`).digest('hex')}`;
const api = async (path, body) => { const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, d: await r.json().catch(() => ({})) }; };
let failed = 0; const ok = (name, cond, extra) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra !== undefined ? '  ' + JSON.stringify(extra) : ''}`); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

if (!flags.has('--look')) {
  const p = await api('/api/semibart/ghosts', { study: STUDY, picks: FIVE });
  ok('five picked', p.status === 200 && p.d.mine.length === 5, p.d.error);
  const n0 = Date.now(); let ready = 0;
  while (Date.now() - n0 < 300000) { const g = await api(`/api/semibart/ghosts?study=${STUDY}`); ready = FIVE.filter(id => g.d.ready && g.d.ready[id]).length; if (ready === 5) break; await sleep(6000); }
  ok('their notes are ready', ready === 5, { ready, s: Math.round((Date.now() - n0) / 1000) });
  for (const id of FIVE) {
    const { d: g } = await api(`/api/semibart/ghosts?study=${STUDY}`);
    let opener = g.ready[id].openers[0], last;
    console.log(`\n  ${id}\n    ghost: ${opener}`);
    for (const line of LINES) {
      last = await api('/api/semibart/ghost', { ghost: id, text: line, opener });
      opener = undefined;
      console.log(`    > ${line}\n    ghost: ${last.d.reply}  (${last.d.reply?.length} chars)`);
    }
    ok(`a real talk with ${id}`, last.status === 200, { talked: last.d.talked, of: last.d.of, real: last.d.real });
  }
  const t0 = Date.now(); let job = null;
  while (Date.now() - t0 < 900000) { [job] = await rest('semibart_ghost_books?select=status,work,error,started_at,updated_at&character=eq.check'); if (job && job.status !== 'writing') break; await sleep(10000); process.stdout.write(`  writing... ${job ? Object.keys(job.work).join(',') : 'not started'}\n`); }
  ok('the book is written', job && job.status === 'ready', job && job.error);
  if (job) console.log('  took', Math.round((Date.parse(job.updated_at) - Date.parse(job.started_at)) / 1000), 's; usage', JSON.stringify(job.work.usage));
}

const [book] = await rest('semibart_books?select=title,subtitle,form,pages,ghosts&character=eq.check');
ok('the check account has a book by its ghosts', !!(book && book.ghosts));
if (book) {
  console.log(`\n${book.form}\n${book.title}\n${book.subtitle}\n`);
  book.pages.forEach((p, i) => console.log(`[${i + 1}] ${p.head || ''}${p.art ? ` [drawing ${p.art.rows[0].length}x${p.art.rows.length}]` : ''}\n${p.text || ''}${(p.notes || []).map(n => `\n  margin (${n.ink}) on "${n.on}": ${n.text}`).join('')}${(p.lines || []).map(l => '\n  ' + l.text).join('')}\n`));
}

if (book) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addCookies([{ name: 'semibart_session', value: cookie.split('=').slice(1).join('='), url: base }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForFunction(() => window.quest && window.quest.me && window.questBooks, null, { timeout: 60000 });
  ok('the title card says what is now true', /Talk to your ghosts/.test(await p.textContent('#title')));
  await p.click('#startBtn'); await p.waitForFunction(() => window.quest.S.started, null, { timeout: 20000 });
  await p.evaluate(() => window.questBooks.openBook('check')); await p.waitForSelector('.bk-veil', { timeout: 20000 });
  const shots = { 0: 'cover', 1: 'preface', 2: 'chapter-1-drawing', 3: 'chapter-1-margin', 5: 'chapter-2-margin', [book.pages.length - 1]: 'plate', [book.pages.length]: 'credits' };
  for (let i = 0; i <= book.pages.length; i++) {
    if (shots[i]) { await p.waitForTimeout(150); await p.screenshot({ path: `${out}/book-${String(i).padStart(2, '0')}-${shots[i]}.png` }); }
    const fits = await p.evaluate(() => { const pg = document.querySelector('.bk-page'); return [...pg.querySelectorAll('.bk-main, .bk-margin, .bk-text')].every(e => e.scrollHeight <= e.clientHeight + 2 && e.getBoundingClientRect().bottom <= pg.getBoundingClientRect().bottom + 1); });
    if (!fits) ok(`page ${i} fits`, false);
    await p.keyboard.press('ArrowRight');
  }
  await p.keyboard.press('Escape');
  // the shelf: grey spines for real talks (shown in Alison's study, with the count set in this browser only)
  await p.evaluate(() => { window.questBooks.talks.alison = 3; const S = window.quest.S; S.scene = 'room'; S.room = 'alison'; S.x = 120; S.y = 134; S.path = []; S.line = null; });
  await p.waitForTimeout(1200); await p.screenshot({ path: `${out}/shelf-three-ghosts.png` });
  ok('no page errors', !errs.length, errs);
  await b.close();
}

if (flags.has('--clean')) {
  await rest('semibart_ghost_picks?character=eq.check', { method: 'DELETE' });
  await rest('semibart_ghost_turns?character=eq.check', { method: 'DELETE' });
  await rest('semibart_ghost_books?character=eq.check', { method: 'DELETE' });
  await rest('semibart_book_versions?character=eq.check', { method: 'DELETE' });
  await rest('semibart_books?character=eq.check', { method: 'DELETE' });
  console.log('cleaned: the check account has no picks, turns or book');
}
console.log(failed ? `\n${failed} failed` : '\nall ok'); process.exit(failed ? 1 : 0);
