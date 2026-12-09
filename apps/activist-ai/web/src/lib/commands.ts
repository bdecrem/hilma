// Slash commands and reactions: the rules are in apps/activist-ai/README.md, "Slash commands and
// reactions (all surfaces)". The Mac and iPhone apps follow the same text
// (apple/OlaKit/Sources/OlaKit/Commands.swift); keep the two in step. Pure functions, so the
// tests (test/commands.test.ts) run them as they are.
import type { Turn } from './types.ts'

export type CommandName = 'claude' | 'ola' | 'hosted' | 'stop' | 'files' | 'help'

/** The commands, in the menu's order, each with its one line. */
export const COMMANDS: { name: CommandName; summary: string }[] = [
  { name: 'claude', summary: 'Hand this request to Claude Code' },
  { name: 'ola', summary: 'Use Ola’s own model for this request' },
  { name: 'hosted', summary: 'Hand this request to the hosted open model' },
  { name: 'stop', summary: 'Stop the run' },
  { name: 'files', summary: 'Show the project’s files' },
  { name: 'help', summary: 'List the commands' },
]

/**
 * Ola's skills, each a "/" word too: "/design make a page" sends "Use Ola's designer skill. make a page"
 * (skillRequest), the sentence the workspace plugin ola-skillcue recognizes for designer, app-designer
 * and sound. In the "+" menu under the composer and in the "/" list, after the commands.
 */
export const SKILLS: { word: string; skill: string; label: string; command?: true }[] = [
  // Not a skill: a request in a sentence of its own (requestFor), listed with the commands in the "+" menu.
  { word: 'search', skill: 'web-search', label: 'Search the web', command: true },
  { word: 'design', skill: 'designer', label: 'Design a page' },
  { word: 'app', skill: 'app-designer', label: 'Design app screens' },
  { word: 'sound', skill: 'sound', label: 'Sound' },
  { word: 'chart', skill: 'chart', label: 'Chart' },
  { word: 'excel', skill: 'workbook', label: 'Excel file' },
  { word: 'report', skill: 'report', label: 'Report' },
  { word: 'quotes', skill: 'batch-quotes', label: 'Quotes from many documents' },
  { word: 'publish', skill: 'publish', label: 'Publish' },
  { word: 'ai', skill: 'ai', label: 'AI in a page' },
]

/** The request a skill word sends: the skill named in the sentence the workspace recognizes, then the person's words. */
export const skillRequest = (skill: string, rest: string) => `Use Ola's ${skill} skill. ${rest}`

/** The request a "/" word sends (Apple: SkillCommand.request): /search asks for a web search with ola-search and an answer with its sources as links. */
export const requestFor = (word: string, rest: string): string => {
  if (word === 'search') return `Search the web with ola-search for: ${rest}\nAnswer from what you find, and give each source you use as a link.`
  const k = SKILLS.find((x) => x.word === word)!
  return skillRequest(k.skill, rest)
}

/** What was typed: no command, a command and the request after it, a skill and its request, or an unknown command. */
export type Parsed =
  | { kind: 'none' }
  | { kind: 'command'; name: CommandName; rest: string }
  | { kind: 'skill'; word: string; skill: string; rest: string }
  | { kind: 'unknown'; word: string }

/** A command only at the very start: "/" and a word, then a space, a line break or the end. */
export function parseCommand(text: string): Parsed {
  if (!text.startsWith('/')) return { kind: 'none' }
  const word = /^\/(\S*)/.exec(text)![1]
  if (!word) return { kind: 'unknown', word: '' }
  const rest = text.slice(1 + word.length).trim()
  const c = COMMANDS.find((x) => x.name === word.toLowerCase())
  if (c) return { kind: 'command', name: c.name, rest }
  const k = SKILLS.find((x) => x.word === word.toLowerCase())
  return k ? { kind: 'skill', word: k.word, skill: k.skill, rest } : { kind: 'unknown', word }
}

/** The commands the menu shows for what is typed so far ("/" alone shows them all). */
export function commandMatches(text: string): CommandName[] {
  if (!text.startsWith('/') || /\s/.test(text)) return []
  const typed = text.slice(1).toLowerCase()
  return COMMANDS.filter((c) => c.name.startsWith(typed)).map((c) => c.name)
}

/** The "/" list: the commands that match, then the skills that match, each with its line. */
export function slashMatches(text: string): { word: string; label: string; skill: boolean }[] {
  if (!text.startsWith('/') || /\s/.test(text)) return []
  const typed = text.slice(1).toLowerCase()
  return [
    ...COMMANDS.filter((c) => c.name.startsWith(typed)).map((c) => ({ word: c.name, label: c.summary, skill: false })),
    ...SKILLS.filter((k) => k.word.startsWith(typed)).map((k) => ({ word: k.word, label: k.label, skill: true })),
  ]
}

/** The draft with a skill word put at its start: an existing "/word" is replaced, the rest kept. */
export function withSkillWord(draft: string, word: string): string {
  const rest = (draft.startsWith('/') ? draft.replace(/^\/\S*/, '') : draft).replace(/^\s+/, '')
  return `/${word} ${rest}`
}

// ---------------------------------------------------------------- reactions

export type ReactionName = 'eyes' | 'thanks' | 'ok' | 'done' | 'party' | 'think' | 'oops'

export const REACTIONS: Record<ReactionName, { emoji: string; meaning: string }> = {
  eyes: { emoji: '\u{1F440}', meaning: 'on it' },
  thanks: { emoji: '\u{1F64F}', meaning: 'thanks' },
  ok: { emoji: '\u{1F44D}', meaning: 'noted' },
  done: { emoji: '\u{1F44D}', meaning: 'done' }, // a thumbs up, not the green checkmark (Bart, 2026-11-18)
  party: { emoji: '\u{1F389}', meaning: 'a win' },
  think: { emoji: '\u{1F914}', meaning: 'a question first' },
  oops: { emoji: '\u{1F605}', meaning: 'my mistake' },
}

/** The standing instruction, word for word (README; workspace/AGENTS.md; frontdesk/claude.mjs). */
export const REACTION_INSTRUCTION = `Reactions. You may react to the person's message with one emoji, like a reaction in a chat app.
To react, make the very first line of your reply exactly [[ola:react NAME]], with NAME one of:
eyes (you are on it), thanks (they thanked or complimented you), ok (noted: an instruction or
preference that needs no work), done (you finished what they asked), party (they share a win),
think (you need something from them first), oops (they caught your mistake).
Use at most one reaction, only on that first line, and never explain it or mention it.
If the message is only thanks or a compliment, reply with the marker line alone and nothing else.

Drawings. When asked for a drawing, diagram or illustration, draw it in code as an SVG file (clean shapes, a viewBox, no outside fonts or images) and save it in the project; say its file name. Use a chart library only for charts of data.`

// Any marker of ours is taken out of what is shown (OLA-322: the open model also writes the short
// form, [[ola:done]] and [[ola:thanks]], and a lone [[ola:react thanks]] showed in the Mac app).
const MARKER = /\[\[ola:[^\]\n]*\]\]/g
// The reaction on the first line: [[ola:react NAME]], or the short form [[ola:NAME]].
const WHOLE = /^\[\[ola:(?:react\s+)?([A-Za-z]+)\s*\]\]$/
const isName = (s: string): s is ReactionName => Object.prototype.hasOwnProperty.call(REACTIONS, s)

/**
 * A reply's reaction and the text to show. The marker counts only as the whole first line (blank
 * lines before it do not count); every marker anywhere is removed from what is shown. While the
 * reply is still streaming (`streaming`), a first line that may yet become a marker ("[[ola:re")
 * is held back, so the raw marker never shows, not even for a moment.
 */
export function splitReaction(reply: string, streaming = false): { reaction: ReactionName | null; text: string } {
  const lines = reply.split('\n')
  while (lines.length > 1 && !lines[0].trim()) lines.shift()
  let reaction: ReactionName | null = null
  const first = lines[0].trim()
  const m = WHOLE.exec(first)
  if (m) {
    const name = m[1].toLowerCase()
    if (isName(name)) reaction = name
    lines.shift()
  } else if (streaming && lines.length === 1 && first && ('[[ola:'.startsWith(first) || /^\[\[ola:[A-Za-z ]*\]?$/.test(first))) {
    return { reaction: null, text: '' }
  }
  let text = lines.join('\n').replace(MARKER, '')
  // A marker still arriving at the very end of a streaming reply ("… [[ola:rea") is held back too.
  if (streaming) text = text.replace(/\[(\[(o(l(a(:[^\]\n]*\]?)?)?)?)?)?$/, '')
  return { reaction, text: text.trim() }
}

/** The texts of a turn in order (its notes, then the answer). */
const textsOf = (t: Turn) => [...t.notes, t.answer].filter((s) => s.trim())
const running = (t: Turn) => t.status === 'working' || t.status === 'sending'

/** The reply's own reaction: on the first line of the turn's first text. */
export function ownReaction(t: Turn): ReactionName | null {
  const first = textsOf(t)[0]
  return first ? splitReaction(first, running(t)).reaction : null
}

/** A text of the turn as shown (no marker). */
export const shown = (text: string, streaming = false) => splitReaction(text, streaming).text

/**
 * The reaction on the person's message: the reply's own; else 👀 while the run works, ✅ when it
 * ended well, none while it is only being sent or when it failed or was stopped.
 */
export function turnReaction(t: Turn): ReactionName | null {
  const own = ownReaction(t)
  if (own) return own
  if (t.status === 'working') return 'eyes'
  if (t.status === 'done') return 'done'
  return null
}

/** Only a reaction, nothing to show under it (a thank-you): no reply, no run line. */
export function reactionOnly(t: Turn): boolean {
  return t.status === 'done' && !t.error && !t.steps.length && !!ownReaction(t) && textsOf(t).every((s) => !shown(s))
}
