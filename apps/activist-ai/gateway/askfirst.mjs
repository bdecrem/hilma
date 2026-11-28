// "Ask me first" (OLA-325). Bart's check, Nov 21: "make a page for the block party, but ask me two
// things first". In a cloud project on the website, with Ola on the Mac and in a cloud project in the
// Mac app, Ola asked its two questions as words in its answer about 2 times in 3 (website 1 of 3, Mac
// cloud 1 of 3, Mac local 4 of 6), so the person got no card to answer, and their next message
// ("publish it on ola") was taken as not answering. With the card, the same request went on.
//
// Every model request of every runtime comes through this gateway (a cloud project's VM, the Mac's
// engine), so the cue lives here, once: when the person's last message asks to be asked something
// before Ola starts, the request offers the question tool, and Ola has not called it since that
// message, the request carries a note to ask with the question tool. After the card is answered the
// note goes (the tool call is in the messages), and a person who answers in words sends a new message
// that no longer asks to be asked.

export const ASK_FIRST = 'Note from Ola’s gateway: the person asked you to ask them something before you start. Ask now with the question tool: every question they asked for in one call, and wait for their answer. Each question needs all three: question (the whole question), header (two or three words) and options (two to four choices, each with a label and a one-line description). Never write the questions in your reply instead: only the question tool shows the person a card they can answer.'

const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((p) => p?.type === 'text' && typeof p.text === 'string').map((p) => p.text).join('\n') : '')

// "ask me two things first", "ask me a few questions", "ask us 3 questions before you start",
// "before you start, ask me", "questions for me first". Not "ask me if anything is unclear".
const HOW_MANY = '(?:a |one |two |three |four |five |\\d+ |a few |a couple(?: of)? |some )?(?:more |quick |short )?'
const ASKS = [
  new RegExp(`\\bask (?:me|us) ${HOW_MANY}(?:things?|questions?)\\b`, 'i'),
  /\bask (?:me|us)\b[^.!?\n]{0,40}\b(?:first|before (?:you|we) (?:start|begin|build|make|write|do))\b/i,
  /\b(?:before (?:you|we) (?:start|begin|build|make|write|do)\b|first\b)[^.!?\n]{0,30}\bask (?:me|us)\b/i,
  /\bquestions? (?:for (?:me|us) )?(?:first|before (?:you|we) (?:start|begin))\b/i,
]

/** Does this text ask Ola to ask the person something before it starts? */
export const asksToBeAsked = (text) => ASKS.some((re) => re.test(String(text)))

/** The note for this request, or null. `offered`: the names of the tools the request offers. */
export function askFirstNote(messages, offered) {
  if (!Array.isArray(messages) || !offered?.has?.('question')) return null
  let last = -1
  messages.forEach((m, i) => m?.role === 'user' && (last = i))
  if (last < 0 || !asksToBeAsked(textOf(messages[last].content))) return null
  for (let i = last + 1; i < messages.length; i++) {
    const m = messages[i]
    if (m?.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.some((c) => c?.function?.name === 'question')) return null
  }
  return ASK_FIRST
}

/** The notes for one request, any may be null. */
export const bothNotes = (...notes) => notes.filter(Boolean).join('\n\n') || null

// ---------------------------------------------------------------- questions in words, as the card
//
// OLA-367. The note above made the card more likely, not certain: a model can still write its
// questions in its answer. When the note was on this request and the reply is words only (no tool
// call) holding questions, the gateway turns the reply into the question tool call itself, so the
// person gets the same card in every place (website, Mac, iPhone; cloud and the Mac). Choices the
// model listed under a question, or wrote in brackets after "e.g.", become the card's choices; a
// question without any is answered in the person's own words (every card takes typed words).

const MARK = /^\s*(?:[-*•‣◦]|\d{1,2}[.)]|[a-z][.)])\s+/i
const plain = (s) => String(s).replace(/\*\*|__|`/g, '').replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim()
const isQuestion = (line) => /\?\s*(?:\*\*|__)?\s*$/.test(line) || /\?\s+\(/.test(line)

/** Choices written after a question: "(e.g. Saturday, Sunday or both)". */
function inlineChoices(q) {
  const m = q.match(/\((?:e\.g\.,?|for example,?|like|such as)\s*([^)]+)\)/i)
  if (!m) return []
  return m[1].split(/,\s*|\s+or\s+|\s*\/\s*/).map((s) => s.replace(/^(?:or|and)\s+/i, '').replace(/[.?]$/, '').trim()).filter(Boolean)
}

const option = (text) => {
  const t = plain(text).replace(/[.;]$/, '')
  const m = t.match(/^(.{1,40}?)\s*(?::|\s[–—-]\s)\s*(.+)$/)
  const label = (m ? m[1] : t).trim()
  const words = label.split(' ')
  return { label: words.length > 5 || label.length > 30 ? words.slice(0, 5).join(' ').slice(0, 30).trim() : label, description: (m ? m[2] : t).trim() }
}

/** The questions written in a reply, each with the choices listed for it. [] when there are none. */
export function questionsInWords(text) {
  const lines = String(text ?? '').split('\n')
  const out = []
  let open = false // the lines right after a question, while they are list items, are its choices
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    const marked = MARK.test(line)
    const body = plain(line.replace(MARK, ''))
    if (isQuestion(body)) {
      // From the first sentence that asks: "Sure. What is the date?" is asked as "What is the date?".
      const q = body.replace(/^question\s*\d+\s*[:.]\s*/i, '').replace(/^(?:[^?]*?[.!:]\s+)+(?=[^.!:?]*\?)/, '')
      out.push({ question: q.charAt(0).toUpperCase() + q.slice(1), options: inlineChoices(q).map(option), listed: [] })
      open = true
    } else if (marked && open && body) {
      out.at(-1).listed.push(option(body))
    } else {
      open = false
    }
  }
  return out
    .map((q) => {
      const options = (q.listed.length >= 2 ? q.listed : q.options).slice(0, 4)
      return { question: q.question.replace(/\s*\((?:e\.g\.|for example|like|such as)[^)]*\)/i, '').trim(), options: options.length >= 2 ? options : [] }
    })
    .filter((q) => q.question.length > 3)
    .slice(0, 6)
}

/**
 * The reply as the question tool's call, or null to leave it as it is.
 * `message`: the model's reply (no tool calls).
 */
export function asCard(message) {
  if (!message || (message.tool_calls || []).length || typeof message.content !== 'string') return null
  const qs = questionsInWords(message.content)
  if (!qs.length) return null
  const questions = qs.map((q, i) => ({
    question: q.question,
    header: qs.length > 1 ? `Question ${i + 1}` : 'Your answer',
    options: q.options,
    multiple: false,
  }))
  return { id: `call_ola_ask_${Math.random().toString(36).slice(2, 12)}`, type: 'function', function: { name: 'question', arguments: JSON.stringify({ questions }) } }
}
