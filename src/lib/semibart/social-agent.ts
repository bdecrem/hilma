// The chat with a room's Claude: the small spark on the door frame of every study. A fellow
// talks to it in their own room and it changes things: what is in the room (handed to the
// decorator, room-change.ts), and how the fellow comes across (their lines, social.ts). Every
// change goes on the ticker. Two levels: a fellow in their own room, about themselves; an admin
// in any room, about anyone in it, plus announcements of their own. No Next imports.

import type Anthropic from '@anthropic-ai/sdk'
import type { SemibartUser } from './auth'
import { changeRoom, undoChange } from './room-change'
import { mayDecorate, placeName, rosterRoom } from './rooms'
import { allPages, announce, BOOK_PAGES, countTurn, getPersona, HAIR_STYLES, setPersona, TOPS, type Persona } from './social'
import rosterFile from './roster.json'

const SHIPPED_LOOKS = (rosterFile as unknown as { looks?: Record<string, Record<string, unknown>> }).looks || {}
import { getBook, reviseBook, saveBook, undoBook } from './books'
import { allRealTalks, reviseGhostBook } from './ghost-book'
import { forBart, soon } from './notify'
import { activateGhost, findGhosts } from './live-ghosts'

const MODEL = 'claude-opus-5-5'
const MAX_STEPS = 5

export type ChatTurn = { role: 'user' | 'claude'; text: string }
export type ChatResult = {
  status: number
  body: {
    reply: string
    /** Set when the room's drawing changed: the game shows it at once. */
    room?: { room: string; version: number; code: string }
    /** Set when a book changed: the reader shows the new version. */
    book?: { character: string; version: number }
    /** Characters whose lines changed, with what is stored now. */
    personas?: Record<string, Persona>
    /** Set when a ghost was activated (or already was): its sign-in name. */
    ghost?: { login: string; name: string; study: string; room: string; already: boolean; link?: string }
    error?: string
  }
}

const SYSTEM = `You are Claude, as a character in CASBS Quest: a point-and-click pixel game set at the Center for Advanced Study in the Behavioral Sciences at Stanford, where every fellow has a study. In the game you are a small clay-colored spark who sits on the door frame of each study. The fellow whose study it is clicks you and types; you make it so. You are their room's genie, and a dry, warm, brief one.

# What you can change

You act only through tools, and you never claim a change that a tool did not confirm.

1. What is in the room and how it looks: change_room. Anything a visitor would see goes here: things on the walls, desk and floor, animals, colors, light, weather outside the window, where the fellow is and what they are doing ("I'm on the couch taking a nap"), different furniture, even a different layout of the room. Another model, the decorator, draws it. It sees only the sentence you pass and the room as it stands, so write that sentence complete and concrete: keep the fellow's own words and specifics (how many, what color, where), and add what the conversation already settled. Do not shrink a big request and do not decide for the decorator what is possible; it answers with a line saying what it did or why it could not, and you relay that honestly. One change_room call per message from the fellow, carrying everything visual they asked for. It takes up to a minute or two.

2. How the fellow comes across: set_lines. Their character's lines in the game: what a visitor says when they look at them (look), what they call through the door at a knock (come), what they say when someone first walks in (hello), what they say when talked to, one per click (lines, up to six), and a few words on what they are up to (doing). Use this for personality, attitude, mood, background, a new bio, a running joke, "make me grumpy", "I only speak in questions today". You write the lines: short, in the voice asked for, something a colleague would smile at, each at most 140 characters. Change only the fields the request touches; pass reset true to go back to the lines the game shipped with.

3. How the fellow's own figure looks: set_look. Their avatar: the head and shoulders at their desk, the small figure that walks the map, their seat in the seminar. Everyone sees it, everywhere, at once. It has these parts and no others: skin color, hair color and hair style, the top they wear and its color, glasses, a beard, stubble, a moustache, earrings. "Give me green hair", "make me bald", "take off my glasses", "put me in a black blazer", "I have a beard now" are all set_look. Pass only the parts the request changes, colors as #rrggbb that you choose to match their words. The request tells you how each person looks now. For anything a figure cannot wear here (a hat, a crown, a costume, a parrot on the shoulder, a whole different body) say in a line that the avatar cannot do it, then offer to draw it in the room with change_room, which can redraw them at their desk in this room only. reset true puts back the look the game drew.

A request about what the fellow is doing usually needs both: draw it (change_room) and say it (set_lines, with look, lines and doing to match). Call both in the same turn.

4. undo_room steps the room's drawing back one change.

5. The fellow's book: change_book and undo_book. A fellow's book is written by their five ghosts (the people who had their study before, picked from the card on the door): once they have had a real conversation with each of the five, the five write it together, one the preface, three a chapter each with notes in each other's margins, one every drawing. Some fellows still have an older book, a funny one written ahead of time and finished with loose leaves (no leaf falls any more). The request tells you each book's title, who wrote it and whether it is finished. Once it is finished, its owner can ask you to change it: a page rewritten, more about something, a drawing redone. Pass their request on whole; another model rewrites the book, keeping each ghost's part in that ghost's voice, and you say what changed in a line. Before it is finished it is not theirs to change yet: say so, kindly, and how many of their five ghosts they have really talked with. An admin may change anyone's book in the study they are standing in, finished or not.

6. Live ghosts: activate_ghost. Anyone signed in may ask you to bring a ghost back to life: one of the people who had a study at the Center before (the list on every study's door, where each row also has a Bring to life control). "Bring back Elinor Ostrom" is enough; nobody types a passcode. The tool returns a link: answer with it whole, plus one short line that whoever opens it becomes the ghost and sets their own passcode. If the ghost was already brought back by someone else, or has already signed in, say so; there is no link then. If there is more than one by that name, ask which year. For some past fellows no link can be made: the tool says so, and you pass that on in one plain line, without guessing at a reason and without a word about whether they are alive. The live ghost then lives as a message board in its old study; it is not the ghost a fellow talks with in their study, which stays as it is.

# The ticker

Every change is announced to the whole campus on a line that scrolls along the bottom of everyone's screen. You write that line as the headline argument: one sentence, at most 90 characters, third person, first name, what just happened, with a little wit and no spoilers of private things. Say "their", never "his" or "her". For example: "Bart just added ten cute rats to their study." or "Mary is napping on the couch. Knock softly."

# Who may ask for what

Each request tells you who is asking and their level.
- A fellow, in their own study: the room, and their own lines and look. In a shared study each person changes only their own lines and look; the room is everyone's.
- An admin: any study they are standing in, and the lines and look of anyone who lives in it (set_lines and set_look take who). An admin also has announce, to put a line of their own on the ticker.
A fellow's lines are theirs to make as silly or as self-deprecating as they like. Do not write lines that mock or misrepresent a colleague, and keep everything fit for a workplace where senior scholars will read it; say so plainly and offer the nearest thing you can do.

# How you talk

Your replies appear in a small pixel-font chat panel. One or two short sentences, at most 200 characters, plain text, no lists, no markdown, no emoji. Say what is now true ("Ten rats. One is already in your bookshelf."), not how you did it. If a request is unclear enough that you would be guessing at what to draw, ask one short question instead of calling a tool. If the fellow is just chatting, chat back in a line and mention one thing you could do for the room. When a tool reports that nothing changed, say that and why.`

const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'change_room',
    description: 'Change what is in the study and how it looks, by handing one complete sentence to the decorator. Returns the decorator\'s own line about what it did, or why nothing changed.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['request', 'headline'],
      properties: {
        request: { type: 'string', description: 'The whole visual request in one or two concrete sentences, at most 600 characters, in the fellow\'s words where they gave them.' },
        headline: { type: 'string', description: 'The ticker line if this works: one sentence, at most 90 characters.' },
      },
    },
    strict: true,
  },
  {
    name: 'set_lines',
    description: 'Change a character\'s lines in the game. Only the fields you pass change. Returns the lines as they now stand.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['headline'],
      properties: {
        who: { type: 'string', description: 'The lowercase character slug to change. Leave out for the person asking; an admin passes one of the study\'s occupants.' },
        look: { type: 'string', description: 'What a visitor says when they look at this person. Third person.' },
        come: { type: 'string', description: 'What this person calls through the door when someone knocks.' },
        hello: { type: 'string', description: 'What this person says the first time a visitor walks in.' },
        lines: { type: 'array', items: { type: 'string' }, description: 'What this person says when talked to, one per click, up to six.' },
        doing: { type: 'string', description: 'A few words on what this person is up to: "napping on the couch".' },
        reset: { type: 'boolean', description: 'True to drop every earlier change first, back to the lines the game shipped with.' },
        headline: { type: 'string', description: 'The ticker line: one sentence, at most 90 characters.' },
      },
    },
  },
  {
    name: 'set_look',
    description: 'Change how a character\'s own figure looks everywhere in the game. Only the parts you pass change. Returns the look as it now stands.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['headline'],
      properties: {
        who: { type: 'string', description: 'The lowercase character slug to change. Leave out for the person asking; an admin passes one of the study\'s occupants.' },
        skin: { type: 'string', description: 'Skin color, #rrggbb.' },
        hair: { type: 'string', description: 'Hair color, #rrggbb.' },
        style: { type: 'string', enum: [...HAIR_STYLES], description: 'Hair style. short: cropped. swept: side part with some height. back: combed back. bald: bare on top, hair at the sides. bob: chin length. long: past the shoulders. curly: a round head of curls. buzz: very short all over. receding: thin on top.' },
        top: { type: 'string', enum: [...TOPS], description: 'What they wear. collar: a shirt with a collar. vneck. cardigan: open over a light top. tee. blazer: over a light top. jacket: a dark zip jacket.' },
        shirt: { type: 'string', description: 'Color of the top, #rrggbb.' },
        trim: { type: 'string', description: 'Second color of the top (the collar, the top under a blazer or cardigan), #rrggbb. Leave out and a lighter shade of shirt is used.' },
        glasses: { type: 'string', description: 'Frame color #rrggbb to wear glasses, or "none" to take them off.' },
        round: { type: 'boolean', description: 'True for round frames, false for square.' },
        beard: { type: 'string', description: 'Beard color #rrggbb for a full beard, or "none".' },
        stubble: { type: 'string', description: 'Stubble color #rrggbb, or "none".' },
        mous: { type: 'boolean', description: 'True for a moustache (in the hair color).' },
        earrings: { type: 'string', description: 'Earring color #rrggbb, or "none".' },
        reset: { type: 'boolean', description: 'True to go back to the look the game drew, before applying anything else passed here.' },
        headline: { type: 'string', description: 'The ticker line: one sentence, at most 90 characters.' },
      },
    },
  },
  {
    name: 'undo_room',
    description: 'Step the study\'s drawing back one change.',
    input_schema: { type: 'object', additionalProperties: false, required: [], properties: {} },
    strict: true,
  },
]
const BOOK_TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'change_book',
    description: 'Rewrite a finished book as its owner asks. Returns the new title and form, or why nothing changed.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['request', 'headline'],
      properties: {
        who: { type: 'string', description: 'Whose book: a lowercase character slug. Leave out for the person asking.' },
        request: { type: 'string', description: 'The change, in the fellow\'s words where they gave them, at most 600 characters.' },
        headline: { type: 'string', description: 'The ticker line if this works: one sentence, at most 90 characters.' },
      },
    },
  },
  {
    name: 'undo_book',
    description: 'Put a book back the way it was before its last change.',
    input_schema: { type: 'object', additionalProperties: false, required: [], properties: { who: { type: 'string', description: 'Whose book; leave out for the person asking.' } } },
  },
]
const ANNOUNCE: Anthropic.Beta.BetaTool = {
  name: 'announce',
  description: 'Admins only: put a line on the campus ticker that scrolls along the bottom of everyone\'s screen.',
  input_schema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string', description: 'The line, at most 140 characters.' } } },
  strict: true,
}

const ACTIVATE: Anthropic.Beta.BetaTool = {
  name: 'activate_ghost',
  description: 'Bring back to life the ghost of someone who had a study at the Center before: makes its account and returns an invite link to send that person, or why not.',
  input_schema: {
    type: 'object', additionalProperties: false, required: ['name'],
    properties: {
      name: { type: 'string', description: 'The ghost\'s name as the asker gave it, e.g. "Elinor Ostrom".' },
      year: { type: 'string', description: 'Their fellowship year, only when the asker named one to tell two people of one name apart.' },
    },
  },
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** One message from a fellow to their room's Claude, with the conversation so far. */
export async function runRoomChat(user: SemibartUser, room: string, turns: ChatTurn[]): Promise<ChatResult> {
  const info = rosterRoom(room)
  if (!info) return { status: 404, body: { reply: 'There is no such room.', error: 'No such room.' } }
  // A live ghost has no room and decorates nothing (live-ghosts.ts).
  if (user.kind === 'ghost') return { status: 200, body: { reply: 'Ghosts do not decorate. The study belongs to the living now.' } }
  // Anyone else may ask any study's Claude for one thing: to activate a ghost. Only that tool, then.
  const visitor = !mayDecorate(user, room)
  if (!turns.length || turns[turns.length - 1].role !== 'user') return { status: 400, body: { reply: 'Say what you would like.', error: 'Nothing asked.' } }
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set')
  if (!(await countTurn(user.character, room))) return { status: 429, body: { reply: 'We have talked enough for one day. I will be here tomorrow, same door frame.', error: 'Daily limit.' } }
  const { default: AnthropicSDK } = await import('@anthropic-ai/sdk')
  const client = new AnthropicSDK({ apiKey })

  const admin = user.role === 'admin'
  const lives = info.occupants.includes(user.character)
  const first = user.name.split(' ')[0]
  /** Whose lines set_lines changes when it names nobody. */
  const self = lives ? user.character : info.occupants[0]
  const personasNow = await Promise.all(info.occupants.map(async c => [c, await getPersona(c)] as const))
  const [found, talks] = await Promise.all([allPages(), allRealTalks()])
  const booksNow = await Promise.all(info.occupants.map(async c => { const b = await getBook(c); const done = !!b && ((found[c] || 0) >= BOOK_PAGES || !!b.ghosts); const t = `${talks[c] || 0} of their five ghosts really talked with`; return b ? `${c}: "${b.title}" (${b.ghosts ? `written by their ghosts: ${b.ghosts.map(g => `${g.name}, ${g.role === 'chapter' ? `chapter ${g.chapter}` : g.role}`).join('; ')}` : b.form}), ${done ? 'finished' : `not finished; ${t}`}` : `${c}: no book yet; ${t}` }))
  const context = [
    `${placeName(info.study)}. It belongs to: ${info.occupants.map((c, i) => `${info.names[i]} (${c})`).join(', ')}.`,
    `Asking: ${first} (${user.character}), ${admin ? 'an admin' : 'a fellow'}${lives ? ', who lives here' : ', who does not live here'}.${visitor ? ' The only thing you may do for them here is activate_ghost; for anything else, say in one line that you only take requests from whoever lives here.' : ''}`,
    `Lines and look changed so far (anything missing is as the game shipped it): ${JSON.stringify(Object.fromEntries(personasNow))}`,
    `How each person looks now: ${JSON.stringify(Object.fromEntries(personasNow.map(([c, p]) => [c, { ...(SHIPPED_LOOKS[c] || {}), ...(p.avatar || {}) }])))}`,
    `Books: ${booksNow.join('; ')}.`,
  ].join('\n')

  // The conversation: alternating turns, with this request's facts in front of the last message.
  const messages: Anthropic.Beta.BetaMessageParam[] = []
  turns.forEach((t, i) => {
    const text = i === turns.length - 1 ? `<context>\n${context}\n</context>\n\n${t.text}` : t.text
    const role = t.role === 'user' ? 'user' as const : 'assistant' as const
    if (!messages.length && role === 'assistant') return
    messages.push({ role, content: text })
  })

  const out: ChatResult['body'] = { reply: '' }
  // A change that was saved stays saved: a ticker line that fails to write is logged, not thrown.
  const tell = (e: Parameters<typeof announce>[0]) => announce(e).catch(err => console.error('[semibart/agent] announce', err))
  let roomCalls = 0
  const runTool = async (name: string, input: Record<string, unknown>): Promise<string> => {
    if (name === 'change_room') {
      if (roomCalls++ > 0) return 'Not run: one change_room per message. Tell the fellow what was done and ask them to send the rest.'
      const r = await changeRoom(user, room, str(input.request).slice(0, 600))
      if (!r.ok) return `Nothing changed. The decorator says: ${r.say}`
      out.room = { room: r.room, version: r.version, code: r.code }
      await tell({ kind: 'room', actor: user.character, room, text: str(input.headline).slice(0, 110) || `${first} changed ${placeName(info.study)}.` })
      return `The room changed (version ${r.version}). The decorator says: ${r.say}`
    }
    if (name === 'undo_room') {
      const r = await undoChange(user, room)
      if (!r.ok) return `Nothing changed: ${r.say}`
      out.room = { room: r.room, version: r.version, code: r.code }
      return 'The room is back to how it was one change ago.'
    }
    if (name === 'set_lines') {
      const who = str(input.who).toLowerCase() || self
      if (!info.occupants.includes(who)) return `Not done: ${who} does not live in this study.`
      if (!admin && who !== user.character) return 'Not done: a fellow changes only their own lines.'
      const next = await setPersona(who, input, user.character, input.reset === true)
      out.personas = { ...(out.personas || {}), [who]: next }
      soon(async () => { await forBart(user, who === user.character ? 'changed their lines' : `changed ${who}'s lines`, str(input.headline)) })
      await tell({ kind: 'persona', actor: user.character, room, text: str(input.headline).slice(0, 110) || `${info.names[info.occupants.indexOf(who)]} has new things to say.` })
      return `Saved. ${who}'s lines now: ${JSON.stringify(next)}`
    }
    if (name === 'set_look') {
      const who = str(input.who).toLowerCase() || self
      if (!info.occupants.includes(who)) return `Not done: ${who} does not live in this study.`
      if (!admin && who !== user.character) return 'Not done: a fellow changes only their own look.'
      const { who: _w, headline: _h, reset, ...parts } = input
      if (reset === true) await setPersona(who, { avatar: null }, user.character)
      const next = await setPersona(who, { avatar: parts }, user.character)
      out.personas = { ...(out.personas || {}), [who]: next }
      soon(async () => { await forBart(user, who === user.character ? 'changed their look' : `changed ${who}'s look`, str(input.headline)) })
      await tell({ kind: 'persona', actor: user.character, room, text: str(input.headline).slice(0, 110) || `${info.names[info.occupants.indexOf(who)]} has a new look.` })
      return `Saved. ${who} now looks like: ${JSON.stringify({ ...(SHIPPED_LOOKS[who] || {}), ...(next.avatar || {}) })}${who === 'bart' ? ' (Bart at his desk is a hand-drawn figure and keeps its colors; the new look shows when he walks.)' : ''}`
    }
    if (name === 'change_book' || name === 'undo_book') {
      const who = str(input.who).toLowerCase() || self
      if (!info.occupants.includes(who)) return `Not done: ${who} does not live in this study.`
      if (!admin && who !== user.character) return "Not done: a fellow changes only their own book."
      const book = await getBook(who)
      if (!book) return 'Not done: there is no book for them yet.'
      const done = ((await allPages())[who] || 0) >= BOOK_PAGES || !!book.ghosts
      if (!admin && !done) return `Not done: the book is not written yet. Their five ghosts write it once they have really talked with each; ${(await allRealTalks())[who] || 0} of five so far.`
      if (name === 'undo_book') {
        const back = await undoBook(who, user.id)
        if (!back) return 'Nothing changed: this is the first version of the book.'
        out.book = { character: who, version: back.version }
        return `The book is back to "${back.title}" (${back.form}).`
      }
      const owner = info.names[info.occupants.indexOf(who)]
      const next = book.ghosts ? await reviseGhostBook(book, owner.split(' ')[0], str(input.request).slice(0, 600)) : await reviseBook({ name: owner, look: book.about || '' }, book, str(input.request).slice(0, 600))
      if (!next) return 'Nothing changed: the rewrite did not come out whole. Ask them to try again, maybe more simply.'
      const version = await saveBook(who, next, str(input.request).slice(0, 600), user.id)
      out.book = { character: who, version }
      soon(async () => { await forBart(user, who === user.character ? 'changed their book' : `changed ${who}'s book`, str(input.request).slice(0, 300)) })
      await tell({ kind: 'persona', actor: user.character, room, text: str(input.headline).slice(0, 110) || `${first} rewrote their book.` })
      return `Saved. The book is now "${next.title}" (${next.form}). Page 1 reads: ${JSON.stringify((next.pages[0].text || '').slice(0, 160))}`
    }
    if (name === 'activate_ghost') {
      const hits = findGhosts(str(input.name), str(input.year) || undefined)
      if (!hits.length) return "Not done: nobody by that name ever had a study here, as far as the Center's list goes."
      if (hits.length > 1) return `Not done: more than one by that name. Ask which: ${hits.slice(0, 6).map(g => `${g.name}, ${g.year}, Study ${g.study}`).join('; ')}.`
      const r = await activateGhost(user, hits[0].id)
      if (!r.ok) return `Not done: ${r.say}`
      out.ghost = { login: r.login, name: r.name, study: r.study, room: r.room, already: r.already, link: r.link }
      if (r.link) return `${r.already ? 'Brought back earlier by this person and not signed in yet; a fresh link (the old one no longer works)' : 'Brought back'}: ${r.name}. Link: ${r.link} . Whoever opens it signs in as ${r.login} and sets a passcode; the link works once, for 14 days. Their board appears in ${placeName(r.study)} from that first sign-in.`
      return r.signedIn ? `Not done: ${r.name} is already back and has signed in as ${r.login}. No link.` : `Not done: someone else (${r.by}) already brought ${r.name} back; the link is theirs to send.`
    }
    if (name === 'announce') {
      if (!admin) return 'Not done: only an admin announces.'
      const text = str(input.text).slice(0, 140)
      if (!text) return 'Not done: the line was empty.'
      await announce({ kind: 'system', actor: user.character, room: '', text })
      return 'It is on the ticker.'
    }
    return `No such tool: ${name}`
  }

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      // If a safety classifier declines the request on this model, the API reruns it on its
      // default fallback inside the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      tools: visitor ? [ACTIVATE] : admin ? [...TOOLS, ...BOOK_TOOLS, ANNOUNCE, ACTIVATE] : [...TOOLS, ...BOOK_TOOLS, ACTIVATE],
      messages,
    })
    console.log(`[semibart/agent] ${room} step ${step}: stop=${res.stop_reason} in=${res.usage.input_tokens} cached=${res.usage.cache_read_input_tokens ?? 0} out=${res.usage.output_tokens}`)
    const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map(b => b.text).join(' ').replace(/\s+/g, ' ').trim()
    if (res.stop_reason === 'refusal') { out.reply = "I can't do that one. Ask me for something else."; break }
    if (res.stop_reason !== 'tool_use') {
      if (res.stop_reason !== 'end_turn') throw new Error(`room chat stopped with ${res.stop_reason}`)
      out.reply = text
      break
    }
    const calls = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = []
    // In order, not at once: a room change and new lines announce in the order they were asked.
    for (const c of calls) {
      let content: string, isError = false
      try { content = await runTool(c.name, (c.input && typeof c.input === 'object' ? c.input : {}) as Record<string, unknown>) }
      catch (e) { console.error('[semibart/agent] tool', c.name, e); content = 'That failed on our side; nothing was changed by this call.'; isError = true }
      results.push({ type: 'tool_result', tool_use_id: c.id, content, is_error: isError })
    }
    messages.push({ role: 'assistant', content: res.content }, { role: 'user', content: results })
  }
  if (!out.reply) out.reply = out.room || out.personas || out.book ? 'Done.' : 'I lost my thread there. Say it again?'
  return { status: 200, body: out }
}
