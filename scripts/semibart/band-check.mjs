// The ghost band, once, for real (2026-12-05; public/semibart/band.js, SOCIAL.md "A ghost's band"). As the
// first check account bring back Franklin Zimring and come in by his link; the ghost walks into the seminar
// room, bangs the gong and picks Sax and Jazz through the real choices; the band shows and plays. The second
// check account gets the wire's one line, follows its control and sees and hears the same band. The ghost
// leaves by the door: it ends for both, the theme comes back. Then the same ghost starts a Heavy Metal band
// on guitar while the second account stands in the room. A ghost a check account brought back rings on the
// check channel (gong.ts): no real game sees it, nothing reaches the wire, no email.
// The sound without ears: each genre rendered offline for 8 s through the game's levels (peak, RMS), with
// each of the five instruments in front; and the theme against the band, measured live on the game's master.
// Shots: the wire's line, the band from the ringer's game and the visitor's for both genres.
// At the end the gongs of the check channel and the ghost account are deleted.
// Usage: set -a; . ./.env.local; set +a; node scripts/semibart/band-check.mjs <out-dir> [base] [--sound]
//        base: http://localhost:3277 (default). --sound: only the offline render, nobody signs in or rings.
//        --look: a made-up band drawn in the check account's game, two frames a genre; nothing rings.
import { chromium } from 'playwright';
import { cast, isLocal, sessionToken } from './check-session.mjs';
const args = process.argv.slice(2), SOUND_ONLY = args.includes('--sound'), LOOK_ONLY = args.includes('--look');
const [OUT, BASE = 'http://localhost:3277'] = args.filter(a => !a.startsWith('--'));
if (!OUT) { console.log('usage: band-check.mjs <out-dir> [base] [--sound]'); process.exit(2); }
const { SUPABASE_URL: SU, SUPABASE_SERVICE_KEY: SK } = process.env;
const GHOST_ID = 'zimring-franklin-1979', STUDY = '1', FULL = 'Franklin E. Zimring';
const HOST = new URL(BASE).hostname, PAGE = BASE + (isLocal(BASE) ? '/semibart' : '/');
const rest = async (path, opts = {}) => { const r = await fetch(`${SU}/rest/v1/${path}`, { ...opts, headers: { apikey: SK, authorization: `Bearer ${SK}`, 'content-type': 'application/json', prefer: 'return=representation' } }); const t = await r.text(); return t ? JSON.parse(t) : []; };
const api = async (path, cookie, body) => {
  const r = await fetch(BASE + '/api/semibart' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', origin: BASE, ...(cookie ? { cookie: `semibart_session=${cookie}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j, cookie: (/semibart_session=([^;]+)/.exec(r.headers.get('set-cookie') || '') || [])[1] };
};
let failed = false, login = null;
const ok = (cond, what) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${what}`); if (!cond) failed = true; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const [a, b2] = cast(BASE);
let browser;

// a game, signed in with a session cookie, lines skipped as soon as they can be read
async function open(cookie) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  await ctx.addCookies([{ name: 'semibart_session', value: cookie, domain: HOST, path: '/' }]);
  const p = await ctx.newPage();
  p.on('pageerror', e => { console.log('PAGE ERROR', e.message); failed = true; });
  await p.goto(PAGE, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => window.quest && window.quest.me && window.questGong && window.questBand, null, { timeout: 60000 });
  if (await p.locator('.sb-pane .sb-quiet').count()) await p.click('.sb-pane .sb-quiet');   // the passcode pane: not now
  await p.click('#startBtn'); await p.waitForFunction(() => window.quest.S.started, null, { timeout: 20000 });
  await p.evaluate(() => { const S = window.quest.S; setInterval(() => { if (S.line && S.line.t > 0.6) S.line.t = S.line.dur; }, 30); });
  return p;
}
const at = (p, x, y) => p.evaluate(([x, y]) => { const c = document.getElementById('cv').getBoundingClientRect(); return { x: c.left + x / 320 * c.width, y: c.top + (y + 18) / 180 * c.height }; }, [x, y]);
// what comes out of the game's master, for `sec` seconds: RMS and peak (an analyser beside the speakers)
const listen = (p, sec) => p.evaluate(async sec => {
  const { ac, master } = window.quest.sound(), an = ac.createAnalyser(); an.fftSize = 2048; master.connect(an);
  const buf = new Float32Array(an.fftSize); let sum = 0, n = 0, peak = 0;
  const t0 = performance.now(); while (performance.now() - t0 < sec * 1000) { an.getFloatTimeDomainData(buf); for (const v of buf) { sum += v * v; n++; peak = Math.max(peak, Math.abs(v)); } await new Promise(r => setTimeout(r, 45)); }
  master.disconnect(an);
  return { rms: +Math.sqrt(sum / n).toFixed(4), peak: +peak.toFixed(3), running: ac.state };
}, sec);
async function ring(G, instrument, genre) {
  await G.evaluate(() => window.quest.run(window.quest.enterSeminar));
  await G.waitForFunction(() => window.quest.S.room === 'seminar' && window.quest.S.scene === 'room' && !window.quest.S.path.length, null, { timeout: 20000 });
  await G.waitForTimeout(1500);
  const g = await at(G, 309, 101); await G.mouse.click(g.x, g.y);
  await G.waitForSelector('#choices button', { timeout: 30000 });
  const first = await G.locator('#choices button').allTextContents();
  await G.locator('#choices button', { hasText: new RegExp(`^${instrument}$`) }).click();
  await G.waitForFunction(() => document.querySelectorAll('#choices button').length === 4, null, { timeout: 20000 });
  const second = await G.locator('#choices button').allTextContents();
  await G.locator('#choices button', { hasText: new RegExp(`^${genre}$`) }).click();
  ok(first.join(',') === 'Guitar,Bass,Drums,Keys,Sax' && second.join(',') === 'Jazz,Blues,Rock,Heavy Metal', `the ghost was asked: ${first.join(' / ')}; then ${second.join(' / ')}`);
  await G.waitForFunction(() => window.questGong.st.in && window.questBand.state().on, null, { timeout: 30000 });
}

try {
  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  if (SOUND_ONLY) {
    const ctx = await browser.newContext(), p = await ctx.newPage();
    await p.goto(PAGE, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.questBand, null, { timeout: 60000 });
    for (const genre of ['jazz', 'blues', 'rock', 'metal']) {
      const rows = []; for (const lead of ['guitar', 'bass', 'drums', 'keys', 'sax']) rows.push(await p.evaluate(([g, l]) => window.questBand.render(g, l, 8), [genre, lead]));
      console.log(`${genre.padEnd(6)} ` + rows.map(r => `${r.lead} peak ${r.peak} rms ${r.rms}`).join(' | '));
    }
    await p.evaluate(() => { window.quest.sound(); window.questMusic.play(); }); await p.waitForTimeout(2000);
    console.log('theme, live:', JSON.stringify(await listen(p, 8)));
    process.exit(0);
  }
  if (LOOK_ONLY) {
    // the band drawn in one game from a made-up gong: no ring, nothing on the server. Two frames a genre.
    const p = await open(await sessionToken(a, BASE));
    await p.evaluate(() => { const q = window.quest, S = q.S; S.scene = 'room'; S.room = 'seminar'; S.x = 60; S.y = 136; S.face = 1; S.path = []; for (const k of q.seminar.cast()) S.sem.gone.add(k); });
    for (const [genre, lead] of [['jazz', 'sax'], ['blues', 'guitar'], ['rock', 'drums'], ['metal', 'guitar']]) {
      const rest4 = ['keys', 'bass', 'drums', 'guitar', 'sax'].filter(i => i !== lead);
      const players = [{ instrument: lead, character: 'lookghost', name: 'Franklin Zimring', style: '1000' }].concat(rest4.map((instrument, i) => (i === 1 ? { instrument, character: 'lookghost2', name: 'Talcott Parsons', style: '2001' } : { instrument })));
      await p.evaluate(([genre, players]) => window.questBand.start({ ringer: 'lookghost', at: new Date(Date.now() - 4000).toISOString(), band: { genre, full: 'Franklin Zimring', players } }, false), [genre, players]);
      for (const k of [0, 1]) { await p.waitForFunction(b => window.questBand.state().beat > b, 8 + k * 1.5); await p.locator('#cv').screenshot({ path: `${OUT}/look-${genre}-${k}.png` }); }
      console.log(`${genre}: drawn`);
    }
    await p.evaluate(() => window.questBand.stop());
    process.exit(0);
  }
  // a fresh start: the check channel's old gongs (they also hold the ten-minute rule)
  await rest('semibart_gongs?channel=eq.check', { method: 'DELETE' });
  const tA = await sessionToken(a, BASE), tB = await sessionToken(b2, BASE);
  const made = await api('/ghosts', tA, { study: STUDY, revive: GHOST_ID });
  const link = (JSON.stringify(made.body).match(/https:[^"]*ghost=[A-Za-z0-9_-]+/) || [])[0];
  ok(!!link, `the check account brought the ghost back (${made.status})`);
  const inv = await api('/invite', null, { token: link.split('ghost=')[1] });
  login = inv.body.user && inv.body.user.character;
  ok(inv.status === 200 && inv.cookie && login, `came in by the link as ${login}`);
  const G = await open(inv.cookie), B = await open(tB);
  ok(await G.evaluate(() => window.quest.me.kind === 'ghost' && window.quest.me.quiet === true), 'the ghost is a ghost, and quiet (brought back by a check account)');

  // the sound without ears, in the ghost's own page
  for (const genre of ['jazz', 'blues', 'rock', 'metal']) {
    const rows = []; for (const lead of ['guitar', 'bass', 'drums', 'keys', 'sax']) rows.push(await G.evaluate(([g, l]) => window.questBand.render(g, l, 8), [genre, lead]));
    const peak = Math.max(...rows.map(r => r.peak)), lo = Math.min(...rows.map(r => r.rms)), hi = Math.max(...rows.map(r => r.rms));
    ok(peak < 1, `${genre}: offline 8 s, highest peak ${peak} (of five leads), RMS ${lo} to ${hi}`);
  }
  const theme = await listen(B, 4);
  ok(await B.evaluate(() => window.questMusic && window.questMusic.playing()), `the theme plays on the map before (live RMS ${theme.rms}, peak ${theme.peak}, audio ${theme.running})`);

  // 1. Sax and Jazz
  await ring(G, 'Sax', 'Jazz');
  const [row] = await rest(`semibart_gongs?select=id,channel,ringer,band,ended_at&ringer=eq.${login}&ended_at=is.null`);
  ok(row && row.channel === 'check' && row.band && row.band.genre === 'jazz' && row.band.players.length === 5 && row.band.players[0].instrument === 'sax' && row.band.players[0].character === login && row.band.full === FULL,
    `the server holds the band: ${row && row.channel} channel, ${row && row.band && row.band.genre}, ${row && row.band && row.band.players.map(p => p.instrument + (p.character ? ':' + p.character : '')).join(' ')}`);
  ok(await G.evaluate(() => !document.querySelector('.gg-panel')), 'no line to type on in the ringer\'s game');
  // the second account, on the map, gets the line and follows it
  await B.waitForFunction(t => { const e = document.querySelector('#tk .tk-gong:not([hidden]) span'); return e && e.textContent === t; }, `Gong. The ghost of ${FULL} is starting a band.`, { timeout: 45000 });
  ok(true, `the second account's wire says: "${await B.textContent('#tk .tk-gong span')}"`);
  await B.screenshot({ path: `${OUT}/band-0-message.png` });
  await B.click('#tk .tk-gong button');
  await B.waitForFunction(() => window.questGong.st.in && window.questBand.state().on, null, { timeout: 30000 });
  const [sg, sb] = await Promise.all([G.evaluate(() => window.questBand.state()), B.evaluate(() => window.questBand.state())]);
  ok(sb.genre === 'jazz' && JSON.stringify(sb.players) === JSON.stringify(sg.players) && !sb.mine && sg.mine, `the visitor sees the same band (${sb.players.map(p => p.instrument).join(' ')})`);
  ok(Math.abs(sg.beat - sb.beat) < 0.25, `in step: the ringer's game at beat ${sg.beat.toFixed(2)}, the visitor's at ${sb.beat.toFixed(2)}`);
  ok(await B.evaluate(() => !document.querySelector('.gg-panel')), 'no line to type on in the visitor\'s game');
  await G.waitForFunction(() => window.questBand.state().beat > 6, null, { timeout: 20000 });
  await G.locator('#cv').screenshot({ path: `${OUT}/band-1-jazz-ringer.png` });
  await B.locator('#cv').screenshot({ path: `${OUT}/band-2-jazz-visitor.png` });
  const band = await listen(B, 4);
  ok(await B.evaluate(() => !window.questMusic.playing() && window.questBand.state().audio), `the theme is off and the band plays (live RMS ${band.rms} against the theme's ${theme.rms}, peak ${band.peak})`);
  // the ringer leaves by the door: it ends for both
  const door = await at(G, 18, 60); await G.mouse.click(door.x, door.y);
  await G.waitForFunction(() => window.quest.S.scene === 'map', null, { timeout: 20000 });
  await B.waitForFunction(() => !window.questGong.st.in && !window.questBand.state().on, null, { timeout: 20000 });
  await B.waitForTimeout(1500);
  ok(await B.evaluate(() => window.questMusic.playing()), 'it ended for the visitor too, and the theme is back');
  await B.locator('#cv').screenshot({ path: `${OUT}/band-3-after.png` });
  const [ended] = await rest(`semibart_gongs?select=ended_at,end_reason&id=eq.${row.id}`);
  ok(ended && ended.ended_at, `the server ended it (${ended && ended.end_reason})`);

  // 2. Guitar and Heavy Metal, the second account standing in the room when it starts
  await rest('semibart_gongs?channel=eq.check', { method: 'DELETE' });
  await ring(G, 'Guitar', 'Heavy Metal');
  await B.waitForFunction(() => window.questBand.state().on && window.questBand.state().genre === 'metal', null, { timeout: 45000 });
  ok(true, 'a band that starts while the visitor stands in the seminar room plays there too');
  await G.waitForFunction(() => window.questBand.state().beat > 6, null, { timeout: 20000 });
  await G.locator('#cv').screenshot({ path: `${OUT}/band-4-metal-ringer.png` });
  await B.locator('#cv').screenshot({ path: `${OUT}/band-5-metal-visitor.png` });
  const [row2] = await rest(`semibart_gongs?select=id,band&ringer=eq.${login}&ended_at=is.null`);
  ok(row2 && row2.band.genre === 'metal' && row2.band.players[0].instrument === 'guitar', `the server holds it: ${row2 && row2.band.genre}, ${row2 && row2.band.players.map(p => p.instrument).join(' ')}`);
  await G.evaluate(() => { window.quest.S.scene = 'map'; });   // the ringer goes (gong.js tells the server)
  await B.waitForFunction(() => !window.questBand.state().on, null, { timeout: 20000 });
  ok(true, 'the second band ended when the ringer left');
  const wire = await rest(`semibart_events?select=text&text=ilike.*started%20a%20band*&created_at=gte.${encodeURIComponent(new Date(Date.now() - 10 * 60000).toISOString())}`);
  ok(!wire.length, `nothing on the real wire (${wire.length} event(s) about a band)`);
} catch (e) { console.log('FAIL', e.message); failed = true; }
finally {
  if (browser) await browser.close();
  if (!SOUND_ONLY && !LOOK_ONLY) {
    const g = await rest('semibart_gongs?channel=eq.check', { method: 'DELETE' });
    console.log(`cleaned up: ${g.length} gong(s) on the check channel`);
    const gone = await rest(`semibart_users?ghost_id=eq.${GHOST_ID}&activated_by=eq.${a}`, { method: 'DELETE' });
    console.log(`cleaned up: ${gone.length} ghost account(s)`);
  }
}
process.exit(failed ? 1 : 0);
