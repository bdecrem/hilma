// Now and then an email about what is new in CASBS Quest, sent from the desk (2026-12-04). Bart, of the
// checkbox on the board by the cafeteria: "it's to be emailed periodic updates on new features". Everyone
// who ticked it (news_mail, schema 032; the same switch is under Notifications in the menu) gets one
// plain-text email from CASBS Quest <quest@kochitolabs.com>, with a last line on how to stop. The check
// accounts and demobart never get one. Each send is recorded in semibart_updates; a subject already sent
// is refused unless --again.
// Usage: set -a; . ./.env.local; set +a
//        node scripts/semibart/send-update.mjs --subject "CASBS Quest: what is new" --file update.txt [--dry] [--again]
import fs from 'node:fs';
const args = process.argv.slice(2), flag = k => args.includes(k), val = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const subject = val('--subject'), file = val('--file'), dry = flag('--dry'), again = flag('--again');
if (!subject || !file) { console.log('usage: send-update.mjs --subject "…" --file update.txt [--dry] [--again]'); process.exit(2); }
const { SUPABASE_URL: SU, SUPABASE_SERVICE_KEY: SK, SENDGRID_API_KEY: KEY } = process.env;
if (!SU || !SK) { console.log('SUPABASE_URL / SUPABASE_SERVICE_KEY are not set (set -a; . ./.env.local; set +a)'); process.exit(2); }
const rest = async (path, opts = {}) => { const r = await fetch(`${SU}/rest/v1/${path}`, { ...opts, headers: { apikey: SK, authorization: `Bearer ${SK}`, 'content-type': 'application/json', prefer: 'return=representation', ...(opts.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`${path}: ${r.status} ${t}`); return t ? JSON.parse(t) : null; };
const quiet = c => /^check\d*$/.test(c) || c === 'demobart';

const text = fs.readFileSync(file, 'utf8').trim();
if (!text) { console.log('the file is empty'); process.exit(2); }
const body = `${text}\n\nhttps://casbs.quest\n\nTo stop these: untick the card on the board by the cafeteria, or the switch under your picture (Notifications).`;
const sent = await rest(`semibart_updates?select=sent_at,recipients&subject=eq.${encodeURIComponent(subject)}`);
if (sent.length && !again) { console.log(`refused: "${subject}" was already sent ${sent[0].sent_at.slice(0, 10)} to ${sent[0].recipients}. Use --again to send it anyway.`); process.exit(1); }
const users = (await rest('semibart_users?select=character,name,email,activated_by&news_mail=eq.true&email=not.is.null'))
  .filter(u => u.email && !quiet(u.character) && !quiet(u.activated_by));
console.log(`${users.length} ${users.length === 1 ? 'person' : 'people'}: ${users.map(u => u.name.split(' ')[0]).join(', ') || 'nobody'}`);
if (dry) { console.log(`\n--- dry run, nothing sent ---\nFrom: CASBS Quest <quest@kochitolabs.com>\nSubject: ${subject}\n\n${body}\n`); process.exit(0); }
if (!KEY) { console.log('SENDGRID_API_KEY is not set; nothing sent'); process.exit(1); }
let n = 0;
for (const u of users) {
  const r = await fetch('https://api.sendgrid.com/v3/mail/send', {
    method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ personalizations: [{ to: [{ email: u.email }] }], from: { email: 'quest@kochitolabs.com', name: 'CASBS Quest' }, subject, content: [{ type: 'text/plain', value: body }] }),
  });
  console.log(`${u.name.split(' ')[0]}: ${r.status}${r.status === 202 ? '' : ' ' + (await r.text()).slice(0, 160)}`);
  if (r.status === 202) n++;
}
await rest('semibart_updates', { method: 'POST', body: JSON.stringify({ subject, body, recipients: n }) });
console.log(`sent to ${n} of ${users.length}; recorded`);
