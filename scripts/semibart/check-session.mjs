// How a headless check signs in (2026-12-03). On localhost: a cookie signed with this machine's own
// SEMIBART_SESSION_SECRET. On the live site, whose secret is not on this machine: through the real
// sign-in, as check2 and check3 (never `check`, whose passcode other machines hold, and never a
// fellow). Their passcodes are made here the first time and kept in .env.local and the ops vault
// (SEMIBART_CHECK2_PASS, SEMIBART_CHECK3_PASS). A value is never printed.
import { createHmac, randomBytes, scryptSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
const { SUPABASE_URL: SU, SUPABASE_SERVICE_KEY: SK, SEMIBART_SESSION_SECRET: SECRET } = process.env;
const ENV = '.env.local', VAULT = `${os.homedir()}/.config/ops/vault.env`;
const rest = async (path, opts = {}) => { const r = await fetch(`${SU}/rest/v1/${path}`, { ...opts, headers: { apikey: SK, authorization: `Bearer ${SK}`, 'content-type': 'application/json', prefer: 'return=representation', ...(opts.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`${path}: ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
const hashOf = pass => { const salt = randomBytes(16); return `scrypt$${salt.toString('hex')}$${scryptSync(pass, salt, 32).toString('hex')}`; };
const NAMES = { check2: 'Check Two (headless checks)', check3: 'Check Three (headless checks)' };

export const isLocal = base => /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(base);
/** Who plays the first and the second person of a check against this site. */
export const cast = base => (isLocal(base) ? ['check', 'check2'] : ['check2', 'check3']);

async function ensure(character) {
  if (!NAMES[character]) return;
  if ((await rest(`semibart_users?select=id&character=eq.${character}`)).length) return;
  await rest('semibart_users', { method: 'POST', body: JSON.stringify({ character, login: character, aliases: [], name: NAMES[character], study: '0', role: 'user', passcode_hash: hashOf(randomBytes(18).toString('hex')), passcode_set_at: new Date().toISOString() }) });
  console.log('made ' + character);
}

/** The value of the semibart_session cookie for this check account on this site. */
export async function sessionToken(character, base) {
  await ensure(character);
  if (isLocal(base)) {
    const [u] = await rest(`semibart_users?select=id,session_version&character=eq.${character}`);
    if (!u) throw new Error(`no ${character} account: node scripts/semibart/make-check-account.mjs`);
    const p = `${u.id}.${u.session_version}.${Date.now() + 3600e3}`;
    return `${p}.${createHmac('sha256', SECRET).update(`semibart.${p}`).digest('hex')}`;
  }
  if (!NAMES[character]) throw new Error(`${character} does not sign in on a live site`);
  const NAME = `SEMIBART_${character.toUpperCase()}_PASS`;
  let pass = process.env[NAME];
  if (!pass) {
    pass = randomBytes(18).toString('hex');
    await rest(`semibart_users?character=eq.${character}`, { method: 'PATCH', body: JSON.stringify({ passcode_hash: hashOf(pass), passcode_set_at: new Date().toISOString(), failed_attempts: 0, locked_until: null }) });
    fs.appendFileSync(ENV, `\n${NAME}=${pass}\n`);
    try { fs.appendFileSync(VAULT, `${NAME}=${pass}\n`); } catch (e) { console.log('no ops vault on this machine: the passcode is in .env.local only'); }
    process.env[NAME] = pass;
    console.log(`a passcode for ${character} was made and kept (${NAME})`);
  }
  const r = await fetch(base + '/api/semibart/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ name: character, passcode: pass }) });
  if (!r.ok) throw new Error(`sign-in as ${character} on ${base}: ${r.status}`);
  const m = /semibart_session=([^;]+)/.exec(r.headers.get('set-cookie') || '');
  if (!m) throw new Error(`sign-in as ${character}: no session cookie came back`);
  return m[1];
}
