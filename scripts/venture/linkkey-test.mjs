// OLA-177: node scripts/venture/linkkey-test.mjs — scrubKey/holdsKey on a made-up key (never the real one)
import { createHash } from 'node:crypto'
import { holdsKey, scrubKey } from './_linkkey.mjs'

const key = 'TestKey_abc123-XYZ789'
const hash = createHash('sha256').update(key).digest('hex')
let pass = 0
let fail = 0
const eq = (name, got, want) => {
  if (got === want) pass++
  else { fail++; console.log(`FAIL ${name}\n  got:  ${got}\n  want: ${want}`) }
}
const s = (t) => scrubKey(t, hash).text

eq('doc link → board', s(`see https://ola.cx/venture/doc/yearly-plan-2026-11-14?k=${key} today`), 'see https://app.kochitolabs.com/notes/yearly-plan-2026-11-14 today')
eq('doc link in markdown', s(`[plan](https://ola.cx/venture/doc/a-b?k=${key})`), '[plan](https://app.kochitolabs.com/notes/a-b)')
eq('relative doc link', s(`/venture/doc/x?k=${key}`), 'https://app.kochitolabs.com/notes/x')
eq('voice link loses key', s(`https://ola.cx/venture/talk?k=${key}`), 'https://ola.cx/venture/talk')
eq('key first of two params', s(`https://ola.cx/venture/call/x?k=${key}&t=1`), 'https://ola.cx/venture/call/x?t=1')
eq('key second param', s(`https://ola.cx/venture/call/x?t=1&k=${key}`), 'https://ola.cx/venture/call/x?t=1')
eq('key middle param', s(`https://x.y/z?a=1&k=${key}&b=2`), 'https://x.y/z?a=1&b=2')
eq('url-encoded key', s(`https://ola.cx/venture/memo?k=${encodeURIComponent(key)}`), 'https://ola.cx/venture/memo')
eq('other k= left alone', s('https://kochitolabs.com/kit?k=anything'), 'https://kochitolabs.com/kit?k=anything')
eq('counts', JSON.stringify((({ doc, other }) => ({ doc, other }))(scrubKey(`/venture/doc/a?k=${key} /venture/talk?k=${key}`, hash))), '{"doc":1,"other":1}')
eq('holdsKey bare', holdsKey(`the key is ${key}.`, hash), true)
eq('holdsKey clean', holdsKey(s(`https://ola.cx/venture/talk?k=${key}`), hash), false)
eq('holdsKey other', holdsKey('k=anything-at-all-here', hash), false)

console.log(`linkkey: ${pass} of ${pass + fail}`)
process.exit(fail ? 1 : 0)
