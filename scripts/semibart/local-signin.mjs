// Sign a browser on this machine in to the local dev server as one account, without its passcode:
//   node scripts/semibart/local-signin.mjs demobart [port of next dev, default 3277] [path, default /semibart/demo.html]
// It signs a session cookie with this machine's own SEMIBART_SESSION_SECRET (made here and added to
// .env.local the first time; it is not the live site's, so the cookie opens nothing but localhost),
// serves it once from http://localhost:3299/ and opens that address, which lands on the game signed in.
// Cookies for "localhost" are shared by every port, which is why a second port can hand it over.
import { createClient } from '@supabase/supabase-js';
import { createHmac, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';

const who = (process.argv[2] || '').toLowerCase(), port = process.argv[3] || '3277', path = process.argv[4] || '/semibart/demo.html';
if (!who) { console.error('usage: local-signin.mjs <character> [port] [path]'); process.exit(1); }
let env = fs.readFileSync('.env.local', 'utf8');
const get = k => (env.match(new RegExp(`^${k}=(.*)$`, 'm')) || [])[1]?.replace(/^"|"$/g, '');
if (!get('SEMIBART_SESSION_SECRET')) {
  fs.appendFileSync('.env.local', `${env.endsWith('\n') ? '' : '\n'}# local only, made by scripts/semibart/local-signin.mjs\nSEMIBART_SESSION_SECRET=${randomBytes(32).toString('hex')}\n`);
  env = fs.readFileSync('.env.local', 'utf8');
  console.log('added a local SEMIBART_SESSION_SECRET to .env.local (next dev reloads it by itself)');
}
const db = createClient(get('SUPABASE_URL'), get('SUPABASE_SERVICE_KEY'), { auth: { persistSession: false } });
const { data: u, error } = await db.from('semibart_users').select('id, character, session_version').eq('character', who).maybeSingle();
if (error || !u) { console.error(error ? error.message : `no account "${who}"`); process.exit(1); }
const AGE = 60 * 60 * 24 * 120, payload = `${u.id}.${u.session_version}.${Date.now() + AGE * 1000}`;
const token = `${payload}.${createHmac('sha256', get('SEMIBART_SESSION_SECRET')).update(`semibart.${payload}`).digest('hex')}`;
const srv = http.createServer((req, res) => {
  if (req.url !== '/') { res.writeHead(404).end(); return; }
  res.writeHead(302, { 'Set-Cookie': `semibart_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${AGE}`, Location: `http://localhost:${port}${path}` }).end();
});
srv.listen(3299, '127.0.0.1', () => {
  console.log(`signing in as ${u.character}: http://localhost:3299/`);
  if (!process.argv.includes('--no-open')) execFileSync('open', ['http://localhost:3299/']);
  setTimeout(() => process.exit(0), 120000);   // the address works for two minutes
});
