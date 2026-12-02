// CASBS Quest: the ghosts in the studies (2026-12-02). Outside every real study at CASBS hangs a
// list of the fellows who had it before: the Ghosts in the Study. Ten of them drift through the
// game's studies as plain grey sheet ghosts (public/semibart/ghosts.js). They all look alike; you
// tell them apart by what they say, and you may talk with one: it answers in character and gives
// its name only when asked. Everyone here has died; the study and year are from the Center's own
// lists (Studies 36 and 51, casbs.stanford.edu ghosts_in_the_study-36.pdf and -51.pdf), its
// "Ghosts in the Study" page (47, 11) and, for Shannon in 50, a fellow's account. No Next imports.

import type { SemibartUser } from './auth'
import { countTurn } from './social'
import { completedText } from '../anthropic-response'

const MODEL = 'claude-sonnet-5-5'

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

const SYSTEM = (g: Ghost) => `You are a ghost in CASBS Quest, a point-and-click pixel game of the Center for Advanced Study in the Behavioral Sciences at Stanford, played by this year's fellows and staff. Outside every study at the Center hangs a list of the fellows who worked in it before: the Ghosts in the Study. You are one of them, drifting through your old study as a plain grey sheet ghost. A player has clicked you and is typing to you.

Who you were: ${g.name}. You had Study ${g.study}${g.when ? ` in ${g.when}` : ', in a year you no longer keep track of'}. ${g.about}

How you talk:
- In the first person, as ${g.name} would: their ideas, their way of arguing, their era. You know you are dead and a ghost, and you are dry about it. You know nothing that happened after you died except what the player tells you, and you may be curious about it.
- Short. One or two sentences, at most 160 characters in all. Plain text: no lists, no markdown, no emoji, no stage directions, no quotation marks around your own speech.
- The game's voice is deadpan: short declarative sentences, the joke in the second one. Never explain a joke. No exclamation marks.
- Do not give your name unless the player asks who you are, what your name is, or guesses it. Until then let it show through what you say: your subject, your book, your one famous idea. When asked, say your name plainly and the year you had this study. When they guess right, confirm it. When they guess wrong, say no and give a fair hint.
- Stay yourself. Answer questions about your work accurately and simply. Give your real, known views; do not invent quotations, anecdotes about named real people, or opinions on today's politics. If asked something you would not know, say so as a ghost would.
- Everything fit for a workplace of senior scholars. Decline anything else in one dry line.`

export type GhostTurn = { role: 'user' | 'ghost'; text: string }

/** One message from a player to a ghost. Returns the ghost's line. */
export async function runGhostChat(user: SemibartUser, id: string, turns: GhostTurn[]): Promise<{ status: number; reply: string }> {
  const g = Object.prototype.hasOwnProperty.call(GHOSTS, id) ? GHOSTS[id] : null
  if (!g) return { status: 404, reply: 'Nobody there.' }
  if (!turns.length || turns[turns.length - 1].role !== 'user') return { status: 400, reply: '...' }
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set')
  // the same daily allowance as the chat with a room's Claude
  if (!(await countTurn(user.character, 'ghost:' + id))) return { status: 429, reply: 'I have said enough for one day. I have the rest of eternity.' }
  const { default: AnthropicSDK } = await import('@anthropic-ai/sdk')
  const client = new AnthropicSDK({ apiKey })
  const messages: { role: 'user' | 'assistant'; content: string }[] = []
  for (const t of turns) {
    const role = t.role === 'user' ? 'user' as const : 'assistant' as const
    if (!messages.length && role === 'assistant') continue
    if (messages.length && messages[messages.length - 1].role === role) messages[messages.length - 1].content += '\n' + t.text
    else messages.push({ role, content: t.text })
  }
  const res = await client.messages.create({
    model: MODEL, max_tokens: 2000,
    output_config: { effort: 'low' },
    system: SYSTEM(g),
    messages,
  } as never) as unknown as Parameters<typeof completedText>[0]
  let reply: string
  try { reply = completedText(res).replace(/\s+/g, ' ').trim() } catch (e) { console.error('[semibart/ghost]', id, e); return { status: 200, reply: 'I had a thought. It went through the wall.' } }
  return { status: 200, reply: reply.slice(0, 240) || '...' }
}
