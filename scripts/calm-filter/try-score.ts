// One real call to the scorer with a handful of made-up posts.
// npx tsx --env-file=.env.local scripts/calm-filter/try-score.ts
import { scorePosts } from '../../src/lib/calm/score'

const posts = [
  { id: 'a', author: 'Local News @localnews', text: 'A fire destroyed three homes on Elm Street overnight. No one was hurt. The cause is under investigation.' },
  { id: 'b', author: 'Sam @sam', text: 'Oh sure, let\'s take economic advice from the people who think money grows on trees. Brilliant. Truly the finest minds of our generation.', quoted: 'We propose raising the minimum wage to $20 an hour.' },
  { id: 'c', author: 'Dana @dana', text: 'holy shit I passed my boards!!! I can\'t stop crying' },
  { id: 'd', author: 'Patriot Eagle @eagle', text: 'They are coming for your kids and nobody in the media will tell you. Wake up before it\'s too late.' },
  { id: 'e', author: 'Mia @mia', text: 'My grandmother died this morning. She taught me to bake bread. I miss her already.' },
  { id: 'f', author: 'Ravi @ravi', text: 'I think the new zoning bill is a mistake: it raises costs for small builders and the traffic study it cites is from 2009. Here is what I would change.' },
  { id: 'g', author: 'Kit @kit', text: 'Imagine being this stupid', quoted: 'I just think we should be kind to each other.' },
  { id: 'h', author: 'NWS @nws', text: 'Rain likely Tuesday, clearing by evening. Highs near 58.' },
  { id: 'j', author: 'Breaking Wire @breakingwire', text: 'BREAKING: The European Central Bank cut its main interest rate by half a point today, its biggest cut since 2008.' },
  { id: 'k', author: 'Lou @lou', text: 'unbelievable. this is who runs the country now', quoted: 'The mayor of Denver said on Monday that the city will ban all gas stoves in new homes starting in March.' },
]

const t = Date.now()
scorePosts([...posts, { id: 'i', author: 'Pat @pat', text: 'The orange man signed another executive order today on tariffs.' }], ['Trump']).then((verdicts) => {
  console.log(`${Date.now() - t} ms`)
  for (const v of verdicts) {
    console.log(v.id, v.affect, v.inflammatory ? 'INFLAMMATORY' : '-', v.about.join(',') || '-', '|', v.reason, '| claim:', v.claim)
  }
})
