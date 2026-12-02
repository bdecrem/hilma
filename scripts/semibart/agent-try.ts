// One real message to a room's Claude, as one of the room's people, without a browser. Prints the
// reply, what changed, and how long it took. It runs against the real tables: afterwards it takes
// its ticker lines down again, and with --clean puts the person's lines and look back and undoes
// the room change it made. Use an account nobody is playing as.
// Usage: set -a; source ./.env.local; set +a
//        npx tsx scripts/semibart/agent-try.ts <character> "<message>" [--clean]
import { userByCharacter } from '../../src/lib/semibart/auth'
import { runRoomChat } from '../../src/lib/semibart/social-agent'
import { setPersona } from '../../src/lib/semibart/social'
import { undoChange } from '../../src/lib/semibart/room-change'
import { ROSTER } from '../../src/lib/semibart/rooms'
import { db } from '../../src/lib/semibart/db'

async function main() {
const [who, text] = process.argv.slice(2), clean = process.argv.includes('--clean')
const user = await userByCharacter(who)
if (!user || !text) { console.error('usage: agent-try.ts <character> "<message>" [--clean]'); process.exit(1) }
const room = Object.keys(ROSTER).find(k => ROSTER[k].occupants.includes(who))!
const since = new Date().toISOString(), t0 = Date.now()
const r = await runRoomChat(user, room, [{ role: 'user', text }])
const b = r.body
console.log(JSON.stringify({ seconds: +((Date.now() - t0) / 1000).toFixed(1), status: r.status, reply: b.reply, room: b.room ? { version: b.room.version, chars: b.room.code.length } : undefined, personas: b.personas, book: b.book }, null, 1))
await db().from('semibart_events').delete().eq('actor', who).gte('created_at', since)
await db().from('semibart_agent_turns').delete().eq('character', who).gte('created_at', since)
if (clean) {
  await setPersona(who, { avatar: null }, who, true)   // lines and look back to the game's own, whatever this run changed
  if (b.room) await undoChange(user, room)
}
}
main().catch(e => { console.error(e); process.exit(1) })
