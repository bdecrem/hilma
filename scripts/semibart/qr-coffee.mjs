// The SCAN FOR COFFEE sticker on Lana's door is a real QR code. This prints the matrix for an address
// (QR_COFFEE in public/semibart/index.html), and reads the code back off the door as the game draws it.
// The two libraries are not this repo's: mkdir /tmp/qrwork && cd /tmp/qrwork && npm i qrcode jsqr pngjs
// Serve public/ first: (cd public && python3 -m http.server 3471)
// Usage: node scripts/semibart/qr-coffee.mjs matrix [TEXT]        capitals only: a version 1 code holds 25
//        node scripts/semibart/qr-coffee.mjs read <out-dir> [base] [width,width,...]
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const tools = createRequire((process.env.QR_TOOLS || '/tmp/qrwork') + '/');
const [mode, a, b, c] = process.argv.slice(2);
if (mode === 'matrix') {
  const QRCode = tools('qrcode'), text = a || 'HTTPS://OLA.CX/COFFEE';
  const q = QRCode.create([{ data: text, mode: 'alphanumeric' }], { errorCorrectionLevel: 'L', version: 1 });
  const rows = []; for (let y = 0; y < q.modules.size; y++) { let s = ''; for (let x = 0; x < q.modules.size; x++) s += q.modules.get(y, x) ? '1' : '0'; rows.push(s); }
  console.log(text + '\n' + rows.map(r => `'${r}'`).join(', '));
} else if (mode === 'read') {
  const { chromium } = await import('playwright');
  const jsQR = tools('jsqr'), { PNG } = tools('pngjs');
  const out = a, base = b || 'http://localhost:3471', widths = (c || '1440,1200,900').split(',').map(Number);   // a module is one game pixel: too fine at a phone's width, where the sticker is a link
  const br = await chromium.launch(), res = [];
  for (const w of widths) {
    const h = w < 600 ? Math.round(w * 2.1) : Math.round(w * 0.5625);
    const p = await br.newPage({ viewport: { width: w, height: h } });
    await p.goto(base + '/semibart/index.html'); await p.waitForTimeout(1200);
    await p.evaluate(() => { window.quest.start(); const t = document.getElementById('title'); if (t) t.hidden = true; }); await p.waitForTimeout(2500);
    await p.evaluate(() => { const q = window.quest, d = q.MAP.find(h => h.name.startsWith('Study 49')); q.run(() => q.doAction('open', d)); });
    await p.waitForTimeout(14000);
    const file = `${out}/qr-door-${w}.png`; await p.screenshot({ path: file });
    const spot = await p.evaluate(() => { const h = window.quest.hot().find(h => h.name === 'SCAN FOR COFFEE'); return h && { def: h.def, href: h.href }; });
    const png = PNG.sync.read(readFileSync(file)), got = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    res.push({ width: w, reads: got ? got.data : null, spot });
    await p.close();
  }
  await br.close();
  console.log(JSON.stringify(res, null, 1));
  if (res.some(r => r.reads !== 'HTTPS://OLA.CX/COFFEE')) process.exit(1);
} else console.log('matrix [TEXT] | read <out-dir> [base] [widths]');
