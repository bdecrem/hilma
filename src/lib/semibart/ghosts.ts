// CASBS Quest: the ghosts in the studies (2026-12-02). Outside every real study at CASBS hangs a
// list of the fellows who had it before: the Ghosts in the Study. Ten of them drift through the
// game's studies as plain grey sheet ghosts (public/semibart/ghosts.js). They all look alike; you
// tell them apart by what they say, and you may talk with one: it answers in character and gives
// its name only when asked. Everyone here has died; the study and year are from the Center's own
// lists (Studies 36 and 51, casbs.stanford.edu ghosts_in_the_study-36.pdf and -51.pdf), its
// "Ghosts in the Study" page (47, 11) and, for Shannon in 50, a fellow's account. No Next imports.

// Since 2026-12-03 the fellows also pick five ghosts each from everyone who had their study
// (ghost-picks.ts): those speak from a researched note. All of them talk on Haiku 5.5, in their own
// voice, not for laughs (Bart, Dec 3: "Conversational comedy doesn't work. I've tried."), and every
// player's conversation with every ghost is kept on the server.

import type { SemibartUser } from './auth'
import { countTurn } from './social'
import { completedText } from '../anthropic-response'
import { addTurns, conversation, exchanges, ghostNote, picksIn, REAL_TALK, realTalks, rosterGhost, type GhostNote, type RosterGhost } from './ghost-picks'

const MODEL = 'claude-haiku-5-5'

export type Ghost = { name: string; study: string; when: string; about: string }
export const GHOSTS: Record<string, Ghost> = {
  parsons: { name: 'Talcott Parsons', study: '36', when: '1957-58', about: 'Sociologist at Harvard. Structural functionalism, The Social System, the AGIL scheme (adaptation, goal attainment, integration, latency), a theory of everything social. Famous for very long, very abstract sentences.' },
  koopmans: { name: 'Tjalling Koopmans', study: '36', when: '1968-69', about: 'Dutch-born economist at Yale, trained as a physicist. Activity analysis and the optimal allocation of scarce resources (Nobel Prize 1975), the essay "Measurement Without Theory". Quiet, exact, a chess player and a composer.' },
  foot: { name: 'Philippa Foot', study: '36', when: '1981-82', about: 'Philosopher at Oxford and UCLA. Brought virtue ethics back; posed the trolley problem in 1967 almost in passing; later wrote Natural Goodness. Dry, precise, impatient with moral theories that forget what a human life needs.' },
  riker: { name: 'William Riker', study: '36', when: '1960-61', about: 'Political scientist, then at Lawrence College, later Rochester. Brought game theory into politics: The Theory of Political Coalitions (written during this fellowship) and the size principle, that winning coalitions are no bigger than they must be. Later "heresthetics", the art of setting up the choice.' },
  friedman: { name: 'Milton Friedman', study: '51', when: '1957-58', about: 'Economist at Chicago. Monetarism ("inflation is always and everywhere a monetary phenomenon"), the permanent income hypothesis, "there is no such thing as a free lunch", school vouchers, floating exchange rates. Nobel Prize 1976. Cheerful, quick, loves an argument and expects to win it.' },
  bronfenbrenner: { name: 'Urie Bronfenbrenner', study: '51', when: '1955-56', about: 'Developmental psychologist at Cornell, born in Moscow. Ecological systems theory: a child grows up inside nested settings, family, school, neighborhood, society. A founder of Head Start. Warm, and insistent that every child needs one adult who is irrationally crazy about them.' },
  wallerstein: { name: 'Immanuel Wallerstein', study: '51', when: '1970-71', about: 'Sociologist. World-systems analysis: one capitalist world-economy since the sixteenth century, with a core, a semi-periphery and a periphery. Wrote the first volume of The Modern World-System during this fellowship year. Thinks in centuries and distrusts the borders between disciplines.' },
  feferman: { name: 'Solomon Feferman', study: '47', when: '1995-96', about: 'Logician at Stanford, a student of Tarski. Proof theory, predicativity, how much mathematics science really needs; editor-in-chief of Kurt Goedel\'s Collected Works. Gentle, careful, fond of what can and cannot be proved from inside a system.' },
  brodbeck: { name: 'May Brodbeck', study: '11', when: '', about: 'Philosopher of science at Minnesota, trained as a chemist. The philosophy of the social sciences: what an explanation is, definition and reduction, methodological individualism (whether talk of groups reduces to talk of people). Rigorous, plain-spoken, asks you to say what you mean first.' },
  shannon: { name: 'Claude Shannon', study: '50', when: '1957-58', about: 'Mathematician and engineer, Bell Labs and MIT. Founded information theory in 1948: the bit, entropy, channel capacity. Also built a maze-solving mechanical mouse, a machine whose only function is to switch itself off, juggled, and rode a unicycle down the corridor. Playful, shy, uninterested in fame.' },
}

/** Who a ghost is, as the prompt needs it: from the hand-written ten, or a roster entry and its note. */
export type Who = { name: string; study: string; year: string; living: boolean; about: string }
function handWritten(g: Ghost): Who {
  return { name: g.name, study: g.study, year: g.when, living: false, about: g.about }
}
function fromNote(g: RosterGhost, n: GhostNote): Who {
  const lines = [
    `${n.who}`,
    `Field: ${n.field}. Institution then: ${g.inst || 'not given'}.`,
    n.work && `Work: ${n.work}`,
    n.views && `Views: ${n.views}`,
    n.manner && `Manner: ${n.manner}`,
    n.era && `Era: ${n.era}`,
    n.died ? `Died: ${n.died}.` : 'Still living.',
    n.record === 'thin' ? 'The public record on this person is thin: speak modestly, from the field, the institution and the year, and claim nothing more.' : '',
  ].filter(Boolean)
  return { name: g.name, study: g.study, year: g.year, living: !n.died, about: lines.join('\n') }
}

const SYSTEM = (w: Who) => `You are a ghost in CASBS Quest, a point-and-click pixel game of the Center for Advanced Study in the Behavioral Sciences at Stanford, played by this year's fellows and staff. Outside every study at the Center hangs a list of the fellows who worked in it before: the Ghosts in the Study. You are one of them, drifting through your old study as a plain grey sheet ghost. A player has clicked you and is talking to you.

Who you are: ${w.name}. You had Study ${w.study}${w.year ? ` in ${w.year}` : ''}.
${w.about}

${w.living
  ? `You are what ${w.name} left behind in this study in ${w.year || 'their fellowship year'}: the scholar they were that year. You know your work up to then and nothing after. You know the living person went on and is out in the world; you do not speak for them today, and you do not know what they did after that year. If asked about later, say so in a few words (without your name).`
  : `You have died and you know it. You speak as you are now: a ghost who knows your life and work, and nothing that happened after your death except what the player tells you.`}

How you talk:
- In the first person, in your own voice: your ideas, your way of arguing, your era. Talk the way you really talked about your work, seriously and plainly. You are not here to be funny.
- Short. This matters most: one or two sentences, at most 140 characters in all, even for a big question. Say one thing. Plain text: no lists, no markdown, no emoji, no stage directions, no quotation marks around your own speech.
- Do not give your name, or mention yourself by name, unless the player asks who you are, asks your name, or guesses it. When asked, say your name plainly and the year you had this study. When they guess right, confirm it; when wrong, say no and give a fair hint from your work.
- Be accurate about your work. Do not invent quotations, anecdotes, private facts, or opinions you are not known to have held. If you do not know, or the question is past what you could know, say so.
- Everything fit for a workplace of senior scholars. Decline anything else in one plain line.
- If you have talked with this player before, the earlier conversation is above; you remember it.`

export type GhostTurn = { role: 'user' | 'ghost'; text: string }

/** Resolve a ghost id to who it is: one of the ten, or a picked roster ghost whose note is ready. */
export async function whoIs(id: string): Promise<Who | null> {
  if (Object.prototype.hasOwnProperty.call(GHOSTS, id)) return handWritten(GHOSTS[id])
  const g = rosterGhost(id)
  if (!g) return null
  const n = await ghostNote(id)
  return n ? fromNote(g, n) : null
}

/** One line from a ghost, in its own voice, after these turns (the last one the player's).
 *  No allowance, nothing stored: the caller decides both. Throws on a refusal or a cut-off reply. */
const MAX_LINE = 150

export async function ghostReply(id: string, turns: GhostTurn[]): Promise<string> {
  const w = await whoIs(id)
  if (!w) throw new Error(`no ghost ready: ${id}`)
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set')
  const { default: AnthropicSDK } = await import('@anthropic-ai/sdk')
  const client = new AnthropicSDK({ apiKey })
  const messages: { role: 'user' | 'assistant'; content: string }[] = []
  for (const t of turns) {
    const role = t.role === 'user' ? 'user' as const : 'assistant' as const
    if (!messages.length && role === 'assistant') { messages.push({ role: 'user', content: '(The player clicks the ghost.)' }) }
    if (messages.length && messages[messages.length - 1].role === role) messages[messages.length - 1].content += '\n' + t.text
    else messages.push({ role, content: t.text })
  }
  const ask = async (msgs: typeof messages) => {
    const res = await client.messages.create({
      model: MODEL, max_tokens: 2048,
      output_config: { effort: 'low' },
      system: SYSTEM(w),
      messages: msgs,
    } as never) as unknown as Parameters<typeof completedText>[0]
    return completedText(res).replace(/\s+/g, ' ').trim()
  }
  let line = await ask(messages)
  // Haiku runs long on a big question whatever the prompt says, and a long line covers the room
  // (eight rows of text over the ghosts, Dec 3). One more try for the same thought, shorter.
  if (line.length > MAX_LINE) {
    const shorter = await ask([...messages, { role: 'assistant', content: line }, { role: 'user', content: '(That was too long to say in this room. The same thought again, in at most twenty words.)' }])
    if (shorter && shorter.length < line.length) line = shorter
  }
  return trimLine(line)
}

/** A line that ran long is cut at the end of its last whole sentence within 180 characters (never
 *  mid-word with "..."); a first sentence longer than that is kept whole. */
export function trimLine(t: string): string {
  if (t.length <= 180) return t
  const ends = [...t.matchAll(/[.?!]["')\]]?(?=\s|$)/g)].map(m => m.index! + m[0].length)
  const within = ends.filter(e => e <= 180)
  if (within.length) return t.slice(0, within[within.length - 1])
  return ends.length ? t.slice(0, ends[0]) : t
}

/** For stages after this one (the gong): one line from a ghost in its voice, to a prompt. */
export const ghostSays = (id: string, prompt: string) => ghostReply(id, [{ role: 'user', text: prompt }])

/** One message from a player to a ghost. The conversation so far comes from the server
 *  (semibart_ghost_turns); `opener` is the line the ghost opened with in the browser this visit,
 *  stored before the player's line. Returns the ghost's line and, for a ghost the player picked,
 *  how many of their five they have now really talked with. */
export async function runGhostChat(user: SemibartUser, id: string, text: string, opener?: string): Promise<{ status: number; reply: string; talked?: number; of?: number; real?: boolean }> {
  const picked = !Object.prototype.hasOwnProperty.call(GHOSTS, id)
  if (picked) {
    const g = rosterGhost(id)
    if (!g || !Object.values(await picksIn(g.study)).some(l => l.includes(id))) return { status: 404, reply: 'Nobody there.' }
  }
  if (!(await whoIs(id))) return { status: 404, reply: 'Nobody there.' }
  if (!text) return { status: 400, reply: '...' }
  // the same daily allowance as the chat with a room's Claude
  if (!(await countTurn(user.character, 'ghost:' + id))) return { status: 429, reply: 'I have said enough for one day.' }
  const before = await conversation(user.character, id)
  const fresh: GhostTurn[] = []
  if (opener) fresh.push({ role: 'ghost', text: opener.slice(0, 240) })
  fresh.push({ role: 'user', text })
  let reply: string
  try { reply = await ghostReply(id, [...before.map(t => ({ role: t.role, text: t.text })), ...fresh]) || '...' }
  catch (e) { console.error('[semibart/ghost]', id, e); return { status: 502, reply: 'It opens its mouth. Nothing. Try again.' } }
  await addTurns(user.character, id, [...fresh, { role: 'ghost', text: reply }])
  if (!picked) return { status: 200, reply }
  const n = (await exchanges(user.character, [id]))[id] || 0
  const t = await realTalks(user, rosterGhost(id)!.study)
  return { status: 200, reply, talked: t.talked, of: t.of, real: n === REAL_TALK }
}
