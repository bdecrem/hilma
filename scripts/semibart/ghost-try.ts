// A short real conversation with one ghost, without a browser: prints each line and how long it took.
// Usage: set -a; source ./.env.local; set +a
//        npx tsx scripts/semibart/ghost-try.ts <ghost> <character> "<line>" ["<line>" ...]
//        npx tsx scripts/semibart/ghost-try.ts --note <roster id>      (write and print a picked ghost's note now)
// <ghost> is one of the ten hand-written ids (friedman) or a roster id someone has picked
// (parsons-talcott-1957). It counts against that character's daily allowance and is kept in its
// conversation like a real one, then takes its own rows out again.
import { userByCharacter } from '../../src/lib/semibart/auth'
import { runGhostChat } from '../../src/lib/semibart/ghosts'
import { writeNote } from '../../src/lib/semibart/ghost-picks'
import { db } from '../../src/lib/semibart/db'
async function main() {
  const args = process.argv.slice(2)
  if (args[0] === '--note') { const t0 = Date.now(); console.log(JSON.stringify(await writeNote(args[1]), null, 2), `\n(${((Date.now() - t0) / 1000).toFixed(0)} s)`); return }
  const [id, who, ...lines] = args
  const user = await userByCharacter(who)
  if (!user || !lines.length) { console.error('usage: ghost-try.ts <ghost> <character> "<line>" ...'); process.exit(1) }
  const since = new Date().toISOString()
  for (const text of lines) {
    const t0 = Date.now()
    const r = await runGhostChat(user, id, text)
    console.log(`> ${text}\n  ${r.reply}   (${((Date.now() - t0) / 1000).toFixed(1)} s, ${r.reply.length} chars, ${r.status})`)
  }
  await db().from('semibart_agent_turns').delete().eq('character', who).like('room', 'ghost:%').gte('created_at', since)
  await db().from('semibart_ghost_turns').delete().eq('character', who).eq('ghost_id', id).gte('created_at', since)
}
main().catch(e => { console.error(e); process.exit(1) })
