// The Venture link key stays out of the private notes (OLA-177, found Nov 18: a search of JOURNAL.md
// printed a doc link ending in ?k=<the key>, and the key went into that session's transcript; the
// secret guard did not stop it because the journal is not a secrets file).
// A note never needs the key: a note's link opens on the board, behind its own sign-in
// (https://app.kochitolabs.com/notes/<slug>), and the board adds the key to the voice pages for a
// signed-in reader. So `sync.mjs push` runs scrubKey over every note and text data file before it
// saves anything: a doc link becomes the board's note link, and any other `k=<the key>` loses the
// key. The key is recognised by its hash (the one in src/lib/venture/interview.ts), so this file
// never needs the key itself, and a `k=` that is not the key (an example, a test) is left alone.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const sha = (s) => createHash('sha256').update(s).digest('hex')

export function keyHash(root) {
  const src = readFileSync(new URL('src/lib/venture/interview.ts', root), 'utf8')
  const m = src.match(/KEY_SHA256 = '([0-9a-f]{64})'/)
  if (!m) throw new Error('KEY_SHA256 not found in src/lib/venture/interview.ts')
  return m[1]
}

const BOARD = 'https://app.kochitolabs.com/notes/'
const KEYED = /([?&])k=([^\s&#)"'<>\]`]+)(&?)/g

// → { text, doc, other }: the scrubbed text and how many doc links and other keyed links changed
export function scrubKey(text, hash) {
  const isKey = (v) => {
    let d = v
    try { d = decodeURIComponent(v) } catch {}
    return sha(d) === hash || sha(v) === hash
  }
  let doc = 0
  let other = 0
  // 1. a doc link with the key → the board's note link
  let out = text.replace(/(?:https?:\/\/(?:www\.)?ola\.cx)?\/venture\/doc\/([a-z0-9-]+)\?k=([^\s&#)"'<>\]`]+)/g, (all, slug, v) => {
    if (!isKey(v)) return all
    doc++
    return BOARD + slug
  })
  // 2. anything else that carries the key: drop the parameter, keep the rest of the link
  out = out.replace(KEYED, (all, lead, v, tail) => {
    if (!isKey(v)) return all
    other++
    return lead === '?' && tail ? '?' : tail && lead === '&' ? '&' : ''
  })
  return { text: out, doc, other }
}

// true when the text still holds the key anywhere (as k=<key> or bare)
export function holdsKey(text, hash) {
  for (const m of text.matchAll(/[A-Za-z0-9_\-%]{12,}/g)) {
    let d = m[0]
    try { d = decodeURIComponent(m[0]) } catch {}
    if (sha(m[0]) === hash || sha(d) === hash) return true
  }
  return false
}
