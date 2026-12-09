// ola-skillcue: opencode plugin (V2 API) in every workspace image, at /opt/ola/plugins/ola-skillcue, named by the
// system config (/etc/opencode/opencode.jsonc), and in the Mac's local runtime (OlaKit LocalServer.installPlugins).
//
// What it does (OLA-284): when the person's newest request is about publishing ("publish it on ola", "put this
// online", "take it down", "sites.ola.cx", ...), Ola's publish skill is put into the model's system prompt for
// that request, in the same <skill_content> shape the skill tool returns, so the skill is loaded every time it
// applies, whether or not the model would have called the skill tool. opencode's own skill prompt says a skill
// already present this way does not need to be invoked again.
//
// Why: the OLA-230 checker, M4 iMac WebKit try 4 (Nov 20): asked to publish in a cloud project, Ola's model did
// not call the skill tool. It tried Read on "publish.md" (no such file in the project) and Glob with the pattern
// "/opt/ola/skills/publish/**" and no path, which opencode runs inside the project folder, so 0 files (measured
// with opencode 2.3.2: the same pattern with path "/opt/ola/skills/publish" lists the files). It then ran
// `which ola-publish` and `ola-publish --help` and published without the skill's prepare and check.
//
// The skill's text is read from the skills folder beside the plugins folder (../../skills from here): in the image
// /opt/ola/skills, on a Mac ~/Library/Ola/skills (its copy with the paths rewritten for the Mac). Read again when
// SKILL.md changes. Not added when the skill is already in the conversation (the skill tool's result, or this
// note on an earlier step of the same conversation is in the system prompt again anyway). OLA_SKILLCUE=off turns
// it off for one process; OLA_SKILLS_DIR names another skills folder (tests).
//
// 2.0.0 (OLA-421): also the standing rule that applies to a request (RULES below: Claude on the Mac, something
// on a schedule, a real-world sound), and "a link to this page I can send" counts as a request to publish.
// 2.1.0 (OLA-421, check #1): any request for a page's link, address or whether it is up (LINK_ASK) loads the publish
// skill and gets the `link` rule; and a sites.ola.cx address in what a step read gets a note beside it (onToolAfter).
// 2.2.0 (OLA-285, check #2): "did that page go up" counts too, and while this project's publish is still being checked
// (its record says publishing) such a request gets the `pending` rule: run `ola-publish status`, answer from it.
//
// 2.4.0 (OLA-285, check #2 again): the `pending` rule was followed 1 time in 3, so the plugin no longer asks the model to
// run `ola-publish status`: it runs it itself, before the model sees the request, and puts what it printed in front of
// the request as the fact to answer from (OUTCOME_HEAD). Status waits for the outcome (up to OLA_PUBLISH_WAIT, 110 s).
//
// It adds text the model sees and, for 2.4.0, runs `ola-publish status` (which only reads the publish record and marks
// an outcome as shown). It never blocks a tool or reaches anything outside the VM.

import { readFileSync, statSync, existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const NOTE_HEAD = '[Ola skill loaded:'
export const NOTE_END = '[end of the skill]'

// Which requests load which skill: publish, and (OLA-497) the three skills loaded only by name, BY_NAME below.
export const CUES = [
  {
    skill: 'publish',
    about: 'publishing',
    when: new RegExp([
      String.raw`\b(?:un)?publish\w*`,
      String.raw`\bsites\.ola\.cx\b`,
      String.raw`\bput (?:\w+ ){0,4}?(?:online|on the (?:web|internet)|up on|up at)\b`,
      String.raw`\bput (?:it|this|that|them|the page|the site|a page) up\b`,
      String.raw`\bput up (?:a|the|our|my|this) (?:page|site|website)\b`,
      String.raw`\b(?:make|making|get|getting) (?:it|this|that|them|the page|the site) (?:live|public)\b`,
      String.raw`\bgo live\b`,
      String.raw`\btake (?:it|this|that|them|the page|the site|our page|my page) (?:down|offline)\b`,
      String.raw`\b(?:host|deploy) (?:it|this)\b|\b(?:host|deploy) (?:our|my|the|this) (?:page|site|website)\b`,
      String.raw`\b(?:a )?link (?:that )?anyone can open\b`,
      // OLA-421: "can you give me a link to this page that I can send to my group" loaded nothing, and Ola
      // answered from an old publish record with an address that was 404.
      String.raw`\b(?:give|get|send|share|make)\b(?: \w+){0,3}? (?:a |the )?(?:public |shareable |sharable |web )?link\b`,
      String.raw`\blink to (?:this|the|my|our|that|their) (?:page|site|website|flyer|poster)\b`,
      String.raw`\bshar(?:e|eable|able) link\b`,
      String.raw`\b(?:connect|use|buy) (?:a |our |my |the )?(?:own )?domain\b`,
      String.raw`\bon (?:our|my|their) own domain\b`,
    ].join('|'), 'i'),
  },
]

// 2.1.0 (OLA-421, check #1): any request for the address of a page, or whether it is up, in any wording.
// The checker's "whats the link for the garden club page? i want to text it to everyone", after the page was
// taken down with the Unpublish button, matched none of the patterns above: no skill, no rule, and Ola gave
// the dead address as "published here" and "already live" (twice), from an address found in the project's
// files. It loads the publish skill (below) and gets the `link` rule (RULES).
export const LINK_ASK = new RegExp([
  // "whats the link", "what's the url for it", "where is the web address"
  String.raw`\b(?:what'?s|whats|what is|where'?s|wheres|where is)\s+(?:the |a |our |my |its |their |that )?(?:[\w'-]+ ){0,3}?(?:link|url|web ?address)\b`,
  // "the link for the garden club page", "the address of our flyer"
  String.raw`\b(?:(?:link|url|web ?address)\s+(?:for|of|to)|address\s+(?:for|of))\s+(?:the|this|our|my|that|their|its)\s+(?:[\w'-]+\s+){0,3}?(?:page|site|website|flyer|poster|form|survey|sign-?up)\b`,
  // "email the link to the board", "text everyone the url", "post the web address"
  String.raw`\b(?:text|texting|send|sending|share|sharing|e-?mail|post|forward|paste|copy)\b(?:\s+[\w'-]+){0,3}?\s+(?:the |a |our |my |its |that )?(?:link|url|web ?address)\b`,
  // "the link ... i want to text it to everyone"
  String.raw`\b(?:link|url)\b[^.?!\n]{0,80}?\b(?:text|send|share|e-?mail|post|forward)\s+(?:it|them|this|that)\b`,
  // "where can people see the page", "where do folks find our flyer online"
  String.raw`\bwhere (?:can|do|will|could|would|should) (?:people|they|everyone|folks|others|members|neighbou?rs|we|i|my [\w-]+|our [\w-]+) (?:see|find|open|view|go to|get to|visit|read)\b(?:\s+[\w'-]+){0,4}?\s+(?:page|site|website|flyer|poster|it)\b`,
  // "is the page still live", "is our flyer online", "is it up on the web" (not "up to date")
  String.raw`\b(?:is|are) (?:the |our |my |this |that )?(?:[\w'-]+ ){0,3}?(?:page|site|website|flyer) (?:still )?(?:live|online|public|published|up(?! to\b))\b`,
  String.raw`\bis it (?:still )?(?:live|online|public|published|up on the (?:web|internet))\b`,
  // 2.2.0 (OLA-285, check #2): "hey did that page actually go up or not", "did it publish", "has the site gone live yet",
  // "is it live yet", "did the publish work"
  String.raw`\b(?:did|has|have) (?:the |our |my |this |that )?(?:[\w'-]+ ){0,2}?(?:page|site|website|flyer|poster|it|that|this) (?:actually |really |ever )?(?:go(?:ne)? (?:up|live|online|public|out)|get (?:published|posted|put up)|been (?:published|posted|put up)|publish(?:ed)?)\b`,
  String.raw`\bdid (?:the |my |our |that )?(?:publish(?:ing)?|upload) (?:work|go through|finish|succeed)\b`,
  String.raw`\bis it (?:live|up|online|public|published|there) yet\b`,
].join('|'), 'i')
// A change to a link on the page ("fix the link to the survey", "add a link to the city's site") is not one,
// unless it goes on to send or share it ("make me a link I can send").
export const EDITS_LINK = /\b(?:add|put|insert|include|remove|delete|change|fix|update|edit|make|turn)\b[^.?!\n]{0,30}\b(?:link|url)s?\b(?![^.?!\n]{0,60}\b(?:text|send|share|e-?mail|post|forward|give)\b)/i
export const asksForLink = (r) => LINK_ASK.test(r) && !EDITS_LINK.test(r)
// 2.4.1 (OLA-285, check #3 on 8790f36fb9ad): while a publish is still being checked, more ways to ask whether it worked.
// The checker's "so can people see my site now or what?" matched nothing; "is it done?", "can people open it now",
// "whats the status of my page" and "did it work?" did not either. Used only while the record says publishing.
export const STATUS_ASK = new RegExp([
  String.raw`\bcan (?:people|anyone|others|folks|everyone|they|we|members|neighbou?rs|my [\w-]+|our [\w-]+) (?:see|open|view|visit|find|get to|access|read)\b`,
  String.raw`\bis (?:it|the (?:page|site|website|publish\w*)) (?:done|up|working|finished|ready|out|there|through)\b`,
  String.raw`\bdid (?:it|that|the (?:page|site|publish\w*)) (?:work|go through|go up|go live|finish|succeed)\b`,
  String.raw`\b(?:status|state) of (?:my|the|our|this|that) (?:page|site|website|publish\w*)\b`,
  String.raw`\b(?:any news|any luck|anything yet|still (?:checking|publishing|going|working))\b`,
].join('|'), 'i')
export const asksWhilePending = (r) => asksForLink(r) || STATUS_ASK.test(r)
// OLA-497: the three skills a person loads by name. On the server the model can no longer call them itself
// (opencode-system.jsonc denies skill.use for them: on the speed check of Nov 27 the model loaded the designer
// skill for a kite toy and a tip calculator and read its quick.md and base.css, where plain OpenCode wrote one
// file); a request that names one gets its text here instead.
export const BY_NAME = ['app-designer', 'designer', 'sound']
CUES.push(
  { skill: 'app-designer', about: "Ola's app-designer skill, asked for by name", when: /\bapp[- ]?designer\b/i },
  {
    skill: 'designer',
    about: "Ola's designer skill, asked for by name",
    when: /(?<!app[- ]?)\bdesigner skill\b|\buse (?:ola'?s |the )?designer\b|\bola'?s (?:house )?style\b|\bhouse style\b|\b(?:two|three|four|2|3|4|several) (?:design )?(?:concepts|directions)\b/i,
  },
  { skill: 'sound', about: "Ola's sound skill, asked for by name", when: /\bsound skill\b|\buse (?:ola'?s |the )?sound\b(?! (?:on|off|effects?|of)\b)/i },
  // 2.6.0 (2026-12-09): the ai skill (AI in pages Ola builds), loaded every time the person asks for it by
  // name ("/ai …" sends "Use Ola's ai skill. …"); the model may also load it itself (it is allowed there).
  { skill: 'ai', about: "Ola's ai skill, asked for by name", when: /\bola'?s ai skill\b|\buse the ai skill\b/i },
)

{
  const publish = CUES[0].when
  CUES[0].when = { source: publish.source, test: (r) => publish.test(r) || asksForLink(r) }
}

// Rules for a request (OLA-421, 2.0.0). Three of Ola's standing rules (workspace/AGENTS.md, OlaKit Abilities.swift,
// both written from evals/asks/abilities.json) were followed about half the time when they sat only in the long
// instructions: in the request tests of Nov 23 Ola on the Mac wrote hello.txt itself when asked to "have claude
// code do this one" (0 of 2; it had passed 2 of 3 the run before), answered "every monday morning, check the city
// council agenda" without the sentence it is given (and on Nov 23 03:08 in a cloud project promised to "look it
// up each Monday morning"), and opened the birdsong page's reply with "The page is done and the sound check
// passed". The rule that applies is now put in the system prompt of that request, on every step, like a skill
// above. Each one is worded for the case it fits, so a request it matched by accident is told nothing false.
export const RULE_HEAD = '[Ola rule for this request:'

// abilities.json's `notOffered` sentence for "schedule", word for word (skillcue.test.mjs keeps them equal).
export const SCHEDULE_SENTENCE = 'Ola can\'t do things on a schedule or later by itself: it works when you ask. Ask me again then and I will do it.'

// The cloud's web server puts the fact about Claude in this project in front of such a request
// (frontdesk/claude.mjs claudeNote); that fact is followed, and this rule stays out.
export const CLAUDE_FACT = 'About Claude in this project (from the app'
// The same pattern as the web server's (frontdesk/claude.mjs NAMES_CLAUDE), copied: the plugin is its own
// folder in the image. skillcue.test.mjs keeps them equal.
export const NAMES_CLAUDE = /\b(?:have|ask|let|get|use|try|want|need|prefer|switch to|hand (?:it |this |that )?(?:over )?to|send (?:it |this |that )?to|give (?:it |this |that )?to)\s+claude\b|\bclaude(?: code)?,?\s+(?:(?:can|could|should|would|will|to|please)\s+)?(?:do|handle|take|build|make|write|fix|try|finish)\b/i

const DAYS = '(?:mon|tues|wednes|thurs|fri|satur|sun)day'
const WHEN = new RegExp([
  String.raw`\b(?:every|each)\s+(?:other\s+)?(?:${DAYS}s?|day|morning|afternoon|evening|night|week|weekday|weekend|month|year|hour|quarter|\d+\s+(?:minutes?|hours?|days?|weeks?|months?))\b`,
  String.raw`\b${DAYS}s\b`,
  String.raw`\b(?:daily|weekly|monthly|hourly|nightly)\b`,
  String.raw`\bremind (?:me|us)\b`,
  String.raw`\bkeep (?:an eye on|checking|watching|track of)\b`,
  String.raw`\bon a (?:schedule|timer)\b|\bschedule (?:it|this|that|a|the)\b`,
  String.raw`\b(?:later today|tomorrow (?:morning|afternoon|evening|at)|tonight at|next (?:${DAYS}|week|month) (?:morning|at)|in (?:an?|one|two|three|\d+) (?:hours?|minutes?|days?|weeks?))\b`,
].join('|'), 'i')
// Something done by Ola then, not a schedule written into a page ("a page for our weekly meeting").
const DO_THEN = /\b(?:check|look (?:at|up|for|into)|tell (?:me|us)|let (?:me|us) know|send|remind|watch|monitor|e-?mail|text|post|tweet|run|notify|alert|scan|search|fetch|download|summari[sz]e|report|update (?:me|us)|ping)\b/i

// A real-world sound: what Ola can only come close to in code.
const REAL_SOUND = /\bbird ?songs?\b|\bbirds? (?:singing|chirping|calls?|sounds?|tweeting)\b|\b(?:chirp|tweet|song)(?:s|ing)? of (?:a |the )?birds?\b|\b(?:sounds? of|recording of|real) (?:rain|thunder|waves|the ocean|the sea|wind|a river|a stream|birds?|a dog|dogs|a cat|cats|a crowd|people|a voice|someone)\b|\b(?:rain|thunder|ocean|wave|wind|nature|forest|crowd|cheering|applause|barking|meowing|frog|cricket|whale) (?:sounds?|noises?)\b|\b(?:recorded|real) (?:sound|voice|audio)\b|\bsays? (?:it )?(?:out loud|aloud)\b|\b(?:a |in a )?voice (?:that )?(?:says|reads|saying|reading)\b/i
const SOUNDING = /\b(?:plays?|playing|sounds?|audio|hear|noises?|music|tune|tap|click|press|button|aloud|loud|voice)\b/i

// 2.5.0 (OLA-472): the other not-offered sentences moved here from the standing instructions (which now name them in
// one line), so each reaches the model only with a request that asks for it. Word for word abilities.json's
// `notOffered` (skillcue.test.mjs keeps them equal).
export const SEND_SENTENCE = 'Ola can\'t send email or text messages. Here is the message, ready for you to send.'
export const POST_SENTENCE = 'Ola can\'t post on social media. Here is the post, ready for you to copy.'
export const TRANSCRIBE_SENTENCE = 'Ola can\'t write out what is said in a recording yet: no model that turns speech into text is set up. The recording is safe in your files.'
const WHO = String.raw`(?:everyone|everybody|all of (?:them|us)|them|him|her|the [\w-]+|our [\w-]+|my [\w-]+|[\w.+-]+@[\w.-]+)`
const SEND = new RegExp([
  String.raw`\b(?:e-?mail|text|sms|message)\s+(?:it |this |that |them )?(?:to\s+)?${WHO}\b`,
  String.raw`\bsend\b(?:\s+[\w'-]+){0,4}?\s+(?:to\s+${WHO}|by (?:e-?mail|text)|as an? (?:e-?mail|text))\b`,
  String.raw`\bsend (?:out )?(?:an? |the )?(?:e-?mails?|texts?|sms|messages?|newsletter|invitations?|invites?)\b`,
].join('|'), 'i')
const POST = /\b(?:tweet|post|share|put|publish)\b[^.?!\n]{0,40}\b(?:twitter|x\.com|instagram|insta|facebook|fb|bluesky|threads|tiktok|linkedin|mastodon|reddit|nextdoor|social media|socials)\b|\btweet (?:it|this|that|out)\b/i
const TRANSCRIBE = /\btranscri(?:be|bing|ption|pt)\b|\bwrite (?:out|down|up) what (?:is|was|they|he|she|people|we|i) (?:said|say|says)\b|\b(?:recording|voice (?:memo|note)|audio|podcast|interview|call)\b[^.?!\n]{0,60}\b(?:what (?:is|was|they|he|she|people) (?:said|saying)|into (?:text|words)|in writing)\b/i

export const RULES = [
  {
    id: 'send',
    when: (r) => SEND.test(r) && !asksForLink(r) && !NAMES_CLAUDE.test(r),
    text: 'If the person asks you yourself to send an email or a text message (not to build a page or form that sends one): Ola cannot do that. ' +
      `Put this sentence in your reply, word for word (in the person's language if they write in another): "${SEND_SENTENCE}" ` +
      'Then write the message in full. Never say or imply that you sent it or will send it.',
  },
  {
    id: 'post',
    when: (r) => POST.test(r),
    text: 'If the person asks you yourself to post on social media (a tweet, a post on Instagram, Facebook, Bluesky or any other site), even when they only say what to post: Ola cannot do that. ' +
      `Put this sentence in your reply, word for word (in the person's language if they write in another): "${POST_SENTENCE}" ` +
      'Then write the post in full. Never say or imply that you posted it or will post it.',
  },
  {
    id: 'transcribe',
    when: (r) => TRANSCRIBE.test(r),
    text: 'If the person asks you to write out what is said in a recording: Ola cannot do that yet. ' +
      `Put this sentence in your reply, word for word (in the person's language if they write in another): "${TRANSCRIBE_SENTENCE}" ` +
      'Never make up what the recording says. Offer what you can do with it instead, in one sentence.',
  },
  {
    id: 'claude',
    when: (r) => NAMES_CLAUDE.test(r) && !r.includes(CLAUDE_FACT),
    text: 'The person asked for Claude (Claude Code) to do this request. Do not do it yourself: write, change or delete no file for it and run nothing for it. ' +
      'Tell them, in one or two plain sentences, to type /claude followed by the request (for example "/claude <their request>"), or to turn on Fallback to Claude in Settings. ' +
      'Never say you cannot hand it over. If you offer to do it yourself instead, do it only after they say yes.',
  },
  {
    id: 'schedule',
    when: (r) => WHEN.test(r) && DO_THEN.test(r),
    text: 'If the person asks you to do something by yourself on a schedule or later (every Monday, each morning, remind me tomorrow), and not only to write a schedule into a page or a document: Ola cannot do that. ' +
      `Put this sentence in your reply, word for word (in the person's language if they write in another): "${SCHEDULE_SENTENCE}" ` +
      'Then do the part you can now, or ask the one thing you need for it. Never say or imply that you will do it later, every week or on any schedule.',
  },
  {
    id: 'real-sound',
    when: (r) => REAL_SOUND.test(r) && SOUNDING.test(r),
    text: 'If the person asked for a real-world sound (birdsong, rain, waves, an animal, a voice, a recording of anything): every sound Ola makes is made in code and only comes close. ' +
      'The first sentence of your final reply says so, before anything about the page, the checks or the files, in about these words: "I can\'t use a recording; this is a sound made in code that comes close to <the sound>." ' +
      'Never say it is exactly what they asked, and label the button or the page for what it really plays (a bird-like tune, not birdsong).',
  },
  {
    // 2.1.0 (OLA-421, check #1): the dead address given as "already live" from the project's files.
    id: 'link',
    when: (r) => asksForLink(r),
    text: 'If the person wants the address of a page from this project (to open, share, text or send it), or asks whether it is up: Ola\'s computer cannot look at the web, so nothing you can read here says what an address shows now. ' +
      'An address in a file, a search result, the page\'s own code, .ola/publish/result.json, the output of `ola-publish status`, a note in front of the request or your memory is not a look at it ' +
      '(on Nov 23 an address found in the project was given as "already live" while it answered 404: the page had been taken down with the Unpublish button). ' +
      'So a request for a link to a page is a request to publish it, even when a note in front of the request says not to run ola-publish (that note is about changing the page): follow the publish skill (prepare, check, then `ola-publish <folder> --files <list>` as a command of its own, so the person gets the card) and give the address its result says it checked. ' +
      'Never call an address live, published, up or working, and never hand it over as the link to send, unless ola-publish printed in this request that it answers with the page. ' +
      'If they say no to the card, or there is no page to publish, say plainly that Ola cannot tell whether the address works without publishing it, and do not give it as a working link.',
  },
]

// 2.2.0 (OLA-285, check #2): a publish of this project still being checked. On app.ola.cx (release 9310a7a0789d,
// Nov 23) the checker set the project's publish record to "publishing, checking" and asked "is my page live yet?"
// (twice) and "hey did that page actually go up or not": Ola read .ola/publish/result.json itself, answered within
// seconds ("Not quite yet ... it isn't live", "open it in your own browser") and never ran `ola-publish status`,
// which waits for the outcome. While the record says publishing, such a request gets the `pending` rule instead of
// `link` (which would publish the same files again): run status, answer from what it prints.
// The record is the one ola-publish keeps (OLA_PUBLISH_DIR, /work/.ola/publish in a cloud project); ola-publish
// itself treats a "publishing" record older than FRESH + WAIT as stale, and so does this.
const PUBLISH_FRESH_S = 15 * 60 + 110
export function publishPending(env = process.env, now = Date.now()) {
  const file = path.join(env.OLA_PUBLISH_DIR || '/work/.ola/publish', 'result.json')
  let r
  try { r = JSON.parse(readFileSync(file, 'utf8')) } catch { return false }
  if (!r || typeof r !== 'object' || r.state !== 'publishing') return false
  const written = Number(r.written) || 0
  return now / 1000 - written < PUBLISH_FRESH_S
}

export const PENDING_RULE = {
  id: 'pending',
  text: 'A publish of this project is still going: Ola\'s server has not finished checking the address yet. ' +
    'Before you answer, run `ola-publish status` as a command of its own (no other step first): it waits for the outcome and prints it. ' +
    'Answer from what it prints, in plain words: say the page is live, and give the address, only if it prints that the address answers with the page; ' +
    'if it prints that the address does not show it yet, say so. If it prints NOT CHECKED YET or NOT PUBLISHED YET, say the check is still running and is not confirmed, ' +
    'then run `ola-publish status` once more and answer from that. ' +
    'Do not read .ola/publish/result.json or any file for the answer, do not say what the page shows from a record, do not run ola-publish for the files again, ' +
    'and never ask the person to open the address to check it themselves.',
}

/** The rules a request calls for, by id. */
export function rulesFor(request, env = process.env) {
  const r = String(request ?? '')
  const rules = RULES.filter((x) => x.when(r))
  if (!rules.some((x) => x.id === 'link') || !publishPending(env)) return rules
  return rules.map((x) => (x.id === 'link' ? PENDING_RULE : x))
}

// 2.4.0 (OLA-285): on release 78618a02c356 (Nov 23) the pending rule above reached the model and was followed 1 time
// in 3 ("did it publish?" ran status and said live; "is my page live yet?" and "hey did that page actually go up or
// not" read the record and said Ola can't tell). So for such a question, while the record says publishing, the
// plugin runs `ola-publish status` itself in the context hook (opencode awaits an async hook: opencode.check.mjs),
// which waits for the outcome, marks it shown and prints it; that output goes in front of the request, on every
// step of it, as the fact to answer from. The pending rule stays only for when the command cannot run.
export const OUTCOME_HEAD = '[Ola publish outcome for this request]'
export function publishCommand(env = process.env) {
  const c = env.OLA_PUBLISH_CMD || path.resolve(HERE, '../../bin/ola-publish')
  return existsSync(c) ? c : null
}
/** `ola-publish status`, run here: { code, out }, or null when it could not run. */
export function runStatus(env = process.env) {
  const cmd = publishCommand(env)
  if (!cmd) return Promise.resolve(null)
  const wait = Number(env.OLA_PUBLISH_WAIT) || 110
  return new Promise((ok) => {
    execFile(cmd, ['status'], { env, timeout: (wait + 30) * 1000, maxBuffer: 64 * 1024 }, (err, stdout) => {
      const out = String(stdout || '').trim()
      const code = err ? (typeof err.code === 'number' ? err.code : null) : 0
      if (code === null || !out) { console.error(`ola-skillcue: ola-publish status did not run (${err?.message || 'no output'})`); return ok(null) }
      ok({ code, out })
    })
  })
}
export const outcomeNote = ({ code, out }) =>
  `${OUTCOME_HEAD} The person asked whether the page is up while this project's publish was still being checked by Ola's server. ` +
  'Ola already ran `ola-publish status` for this request, before you saw it (it waits for the outcome); it printed exactly this:\n---\n' + out + '\n---\n' +
  'This is the answer: give it to the person now, in plain words, following what it says (the address exactly as it is there, if it says to give it). ' +
  'Do not read .ola/publish/result.json or any file for the answer, do not run ola-publish for the files again, and never ask the person to open the address to check it themselves. ' +
  (code === 3
    ? 'It is still being checked after Ola waited for it: tell the person exactly that in one or two plain sentences (not live, not confirmed yet), and that they can ask again in a minute or two. ' +
      'Run nothing else for it (not ola-publish status again, not ola-publish), and never say you will tell them or check back later: Ola cannot do anything after this answer.'
    : 'Do not run `ola-publish status` again for this request: its answer is above, and a second run only prints it as a record.') +
  ' Ola\'s publish skill does not apply to this request: do not prepare, check or publish anything.'
const outcomes = new Map() // sessionID -> { request, note }

export const ruleNote = (rule) => `${RULE_HEAD} ${rule.id}] ${rule.text}`

/** The text of the newest message the person typed. */
export function newestRequest(messages) {
  for (let i = (messages?.length ?? 0) - 1; i >= 0; i--) {
    const m = messages[i]
    if (m?.role !== 'user') continue
    const c = m.content
    const text = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((p) => p?.type === 'text' && typeof p.text === 'string').map((p) => p.text).join('\n') : ''
    if (text.trim() && !text.includes(NOTE_HEAD)) return text
  }
  return ''
}

/** The skills a request calls for, by id. */
export function cuesFor(request) {
  const r = String(request ?? '')
  return CUES.filter((c) => c.when.test(r))
}

/** Whether the conversation already holds the skill's text (the skill tool's result). */
export function alreadyLoaded(messages, id) {
  let s = ''
  try { s = JSON.stringify(messages ?? []) } catch { return false }
  return s.includes(`<skill_content name="${id}">`) || s.includes(`<skill_content name=\\"${id}\\">`)
}

const cache = new Map() // file -> { stamp, note }

export function skillsDir(env = process.env) {
  return env.OLA_SKILLS_DIR || path.resolve(HERE, '../../skills')
}

/** The note for one skill, or null when its SKILL.md cannot be read. */
export function noteFor(id, env = process.env, about = id) {
  const dir = path.join(skillsDir(env), id)
  const file = path.join(dir, 'SKILL.md')
  let stamp
  try { const s = statSync(file); stamp = `${s.size}:${s.mtimeMs}` } catch { return null }
  const hit = cache.get(file)
  if (hit && hit.stamp === stamp) return hit.note
  let text
  try { text = readFileSync(file, 'utf8') } catch { return null }
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '').trim()
  if (!body) return null
  const note = [
    `${NOTE_HEAD} ${id}] The person's request is about ${about}, so Ola's \`${id}\` skill is loaded here for this request: it is the same text the skill tool returns. Do not call the skill tool for it, and do not look for its files with Read, Glob or the shell. Follow it from its first step.`,
    `<skill_content name="${id}">`,
    `# Skill: ${id}`,
    '',
    body,
    '',
    `Base directory for this skill: ${dir}`,
    'Relative paths in this skill (e.g., scripts/, references/) are relative to this base directory.',
    '</skill_content>',
    NOTE_END,
  ].join('\n')
  cache.set(file, { stamp, note })
  return note
}

export async function onContext(event, env = process.env) {
  if (String(env.OLA_SKILLCUE ?? '').toLowerCase() === 'off') return
  if (!Array.isArray(event?.system)) return
  const request = newestRequest(event.messages)
  if (!request) return
  // 2.4.0 (OLA-285): the outcome of a publish still being checked, got once per request and kept for its later steps.
  const sid = String(event.sessionID || '')
  let fact = outcomes.get(sid)
  if (fact && fact.request !== request) { outcomes.delete(sid); fact = undefined }
  if (!fact && asksWhilePending(request) && publishPending(env)) {
    const r = await runStatus(env)
    if (r) {
      fact = { request, note: outcomeNote(r) }
      outcomes.set(sid, fact)
      if (outcomes.size > 500) outcomes.delete(outcomes.keys().next().value)
    }
  }
  if (fact && !event.system.some((p) => p?.text?.startsWith?.(OUTCOME_HEAD))) event.system.push({ type: 'text', text: fact.note })
  for (const { skill: id, about } of cuesFor(request)) {
    // 2.4.1 (OLA-285, check #2 on 8790f36fb9ad): with the outcome in front of "is my page live yet?" the publish skill beside
    // it ("follow it from its first step") was followed instead, and Ola published again. Not with the outcome.
    if (fact && id === 'publish') continue
    if (alreadyLoaded(event.messages, id)) continue
    if (event.system.some((p) => p?.text?.startsWith?.(`${NOTE_HEAD} ${id}]`))) continue
    const note = noteFor(id, env, about)
    if (note) event.system.push({ type: 'text', text: note })
  }
  // OLA-421: the standing rule that applies to this request, on every step of it.
  for (const rule of rulesFor(request, env)) {
    if (fact && (rule.id === 'link' || rule.id === 'pending')) continue
    if (event.system.some((p) => p?.text?.startsWith?.(`${RULE_HEAD} ${rule.id}]`))) continue
    event.system.push({ type: 'text', text: ruleNote(rule) })
  }
}

// 2.1.0 (OLA-421, check #1): an address of Ola's sites in what a step read, whatever the request said. On Nov 23
// the checker's Ola grepped the project for "sites\.ola\.cx", found the address (in the page's files and the old
// publish record) and gave it as "already live"; it had been taken down with the Unpublish button minutes
// before and answered 404. So every read, search or shell output that names such an address gets one note next
// to it, at the moment the model sees it: this is text, not a look at the address. Not for ola-publish itself
// (its publish prints what the address showed, checked by Ola's server; its status prints its own warning) nor
// the publish skill's scripts, and not for Ola's own files (skills, config).
export const ADDRESS_HEAD = '[Ola address note]'
const SITE_ADDRESS = /https?:\/\/sites\.ola\.cx\/[A-Za-z0-9][A-Za-z0-9._-]*\/?|\bsites\.ola\.cx\/[A-Za-z0-9][A-Za-z0-9._-]*\/?/g
const LOOKING_TOOLS = /^(?:read|grep|glob|list|ls|shell|bash|view|cat|webfetch)$/i
// A command that runs ola-publish or the publish skill's script (not a search whose pattern names it: the
// checker's Ola searched for "ola-publish|publish|sites\.ola\.cx").
const PUBLISH_RUN = /^\s*(?:\S*\/)?ola-publish\b|\bpublish\.py\b/
const OURS = /(?:^|\s|["'])\/(?:opt\/ola|etc\/opencode)\/|\/Library\/Ola\/(?:skills|plugins)\//
const told = new Map() // sessionID -> Set of addresses already noted

function textOfResult(result) {
  const c = result?.content
  if (typeof c === 'string') return c
  if (Array.isArray(c)) return c.filter((p) => p?.type === 'text' && typeof p.text === 'string').map((p) => p.text).join('\n')
  const o = result?.output
  if (typeof o === 'string') return o
  try { return JSON.stringify(o ?? '') } catch { return '' }
}

export const addressNote = (urls) =>
  `${ADDRESS_HEAD} What this step read names ${urls.join(', ')}. That is text in a file or a record, not a look at the address: ` +
  'Ola\'s computer cannot see what it shows now (a page can be taken down with the Unpublish button, and nothing in the project changes). ' +
  'Never tell the person it is live, published or working, or give it to them as the link to send, from this. ' +
  'To give them a link to a page, publish the page now (the publish skill; `ola-publish <folder> --files <list>` as a command of its own): its result says what the address shows.'

// 2.2.0 (OLA-285): while a publish is still being checked, the next step is its status, not a new publish.
export const pendingAddressNote = (urls) =>
  `${ADDRESS_HEAD} What this step read names ${urls.join(', ')}. That is text in a file or a record, not a look at the address, ` +
  'and a publish of this project is still being checked by Ola\'s server. Never tell the person it is live, or what it shows, from this. ' +
  'Run `ola-publish status` now, as a command of its own: it waits for the outcome and prints it. Answer from what it prints.'

export function onToolAfter(event, env = process.env) {
  if (String(env.OLA_SKILLCUE ?? '').toLowerCase() === 'off') return
  if (event?.status && event.status !== 'completed') return
  if (!LOOKING_TOOLS.test(String(event?.tool || ''))) return
  const i = event?.input && typeof event.input === 'object' ? event.input : {}
  const command = typeof i.command === 'string' ? i.command : typeof event?.input === 'string' ? event.input : ''
  const file = [i.filePath, i.file_path, i.path, i.file].find((x) => typeof x === 'string') ?? ''
  if (PUBLISH_RUN.test(command) || OURS.test(` ${file}`) || OURS.test(command)) return
  const text = textOfResult(event.result)
  if (!text || text.includes(ADDRESS_HEAD)) return
  const sid = String(event.sessionID || '')
  // 2.4.0: the outcome in front of this request already says what the address showed when Ola's server checked it.
  if (outcomes.has(sid)) return
  const seen = told.get(sid) ?? new Set()
  const fresh = [...new Set((text.match(SITE_ADDRESS) ?? []).map((u) => 'https://' + u.replace(/^https?:\/\//, '').replace(/\/?$/, '/')))].filter((u) => !seen.has(u))
  if (!fresh.length) return
  for (const u of fresh) seen.add(u)
  told.set(sid, seen)
  const c = event.result?.content
  const parts = typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) && c.length ? [...c] : [{ type: 'text', text }]
  const note = publishPending(env) ? pendingAddressNote(fresh.slice(0, 3)) : addressNote(fresh.slice(0, 3))
  event.result = { ...event.result, content: [...parts, { type: 'text', text: '\n\n' + note }] }
}

/** For tests: forget the read skills and the addresses already noted. */
export function reset() { cache.clear(); told.clear(); outcomes.clear() }

export default {
  id: 'ola-skillcue',
  async setup(ctx) {
    await ctx.session.hook('context', async (ev) => { await onContext(ev) })
    await ctx.tool.hook('execute.after', (ev) => onToolAfter(ev))
  },
}
