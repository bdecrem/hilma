// Clicks one of a room's things a number of times and shoots the room after each click (and once
// mid-way), for room code that answers clicks through looked(name, t). Nothing is saved.
// Usage: node scripts/semibart/room-click-shots.mjs <out-dir> <room> <code.js> <clicks> <names> [base]
//        names: comma-separated spot names; each click goes to the last of them the room shows now
//        (for Bryn's dolls, Putin,...,Stalin: the innermost doll)
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const [out, room, file, clicks = '3', names = '', base = 'http://localhost:3277'] = process.argv.slice(2);
const code = readFileSync(file, 'utf8');
const json = body => ({ contentType: 'application/json', body: JSON.stringify(body) });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.text().includes('[rooms]')) errs.push(m.text()); });
await p.route('**/api/semibart/me', r => r.fulfill(json({ user: { character: 'check', name: 'check', study: '0', role: 'user', passcodeIsDefault: false } })));
await p.route('**/api/semibart/notes**', r => r.fulfill(json({ notes: [] })));
await p.route('**/api/semibart/rooms', r => r.fulfill(json({ rooms: { [room]: 1 } })));
await p.route('**/api/semibart/rooms/*', r => r.fulfill(json({ room, version: 1, code })));
await p.goto(base + '/semibart'); await p.waitForTimeout(1500);
await p.evaluate(() => window.quest.start());
await p.evaluate(() => { const S = window.quest.S; setInterval(() => { if (S.line && S.line.t > 0.15) S.line.t = S.line.dur; }, 30); });
await p.waitForTimeout(1500);
await p.evaluate(k => { const S = window.quest.S; S.scene = 'room'; S.room = k; S.x = 200; S.y = 134; S.face = 1; S.path = []; }, room);
await p.waitForTimeout(1200);
await p.screenshot({ path: `${out}/click-0.png` });
const lines = [];
for (let i = 1; i <= Number(clicks); i++) {
  const said = await p.evaluate(names => {
    const want = names.split(',');
    const hs = window.quest.hot().filter(h => want.includes(h.name)).sort((a, b) => want.indexOf(a.name) - want.indexOf(b.name));
    const h = hs[hs.length - 1];
    window.quest.doAction('look', h);
    return h.name;
  }, names);
  await p.waitForTimeout(1900);
  if (i === 1) await p.screenshot({ path: `${out}/click-mid.png` });
  await p.waitForTimeout(700);
  lines.push(said);
  await p.screenshot({ path: `${out}/click-${i}.png` });
}
await b.close();
console.log(JSON.stringify({ clicked: lines, errors: errs }));
