// A short real conversation with one ghost, without a browser: prints each line and how long it took.
// Usage: set -a; source ./.env.local; set +a
//        npx tsx scripts/semibart/ghost-try.ts <ghost> <character> "<line>" ["<line>" ...]
// It counts against that character's daily chat allowance, then takes its own rows out again.
import { userByCharacter } from '../../src/lib/semibart/auth'
import { runGhostChat, type GhostTurn } from '../../src/lib/semibart/ghosts'
import { db } from '../../src/lib/semibart/db'
async function main() {
  const [id, who, ...lines] = process.argv.slice(2)
  const user = await userByCharacter(who)
  if (!user || !lines.length) { console.error('usage: ghost-try.ts <ghost> <character> "<line>" ...'); process.exit(1) }
  const since = new Date().toISOString(), turns: GhostTurn[] = []
  for (const text of lines) {
    turns.push({ role: 'user', text }); const t0 = Date.now()
    const r = await runGhostChat(user, id, turns)
    console.log(`> ${text}\n  ${r.reply}   (${((Date.now() - t0) / 1000).toFixed(1)} s, ${r.reply.length} chars, ${r.status})`)
    turns.push({ role: 'ghost', text: r.reply })
  }
  await db().from('semibart_agent_turns').delete().eq('character', who).like('room', 'ghost:%').gte('created_at', since)
}
main().catch(e => { console.error(e); process.exit(1) })
