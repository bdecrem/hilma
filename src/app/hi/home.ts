// bartin16.xyz — "Small wonders". One sans voice (Inter Tight) on warm paper, the three
// photo objects linking straight out to the projects. Styles live in `_alts/styles.ts`
// under `.edition-three`, shared with the /hi/alt4 draft.
const FLOW = `<main class="three-main">
  <h1 class="three-title">Hey, I’m Bart.</h1>
  <div class="three-letter" aria-label="I like to play with tech, tinker with the latest, and put it to work on things that matter.">
    <div class="letter-line"><span>I like to <em>play</em></span><span class="inline-object inline-shot shot-quest"><img src="/hi/alts/assets/quest-map.jpg" alt="The campus map in CASBS Quest"><span class="object-caption">The CASBS campus as a pixel world, every fellow in their study. They decorate it, leave each other notes, or convene their Council of Ghosts to, you know, ghost-write their book.</span></span><span>with tech,</span></div>
    <div class="letter-line"><span><em>tinker</em></span><a class="inline-object inline-shot shot-ola" href="https://ola.cx" target="_blank" rel="noopener" aria-label="Ola — ola.cx"><img src="/hi/alts/assets/ola-desk.jpg" alt="Ola’s datacenter: one small machine on a desk under a lamp"><span class="object-index mono">ola.cx ↗</span></a><span>with the latest,</span></div>
    <div class="letter-line"><span>and put it to <em>work</em></span><span class="inline-object inline-shot shot-work"><img src="/hi/alts/assets/almanac-card.png" alt="A chart card from the Adaptation Almanac: studies per year by GAMI response type"><span class="object-caption">Working with other CASBS fellows to integrate AI deeper into their work, and see what becomes possible when it’s woven all the way through.</span></span></div>
    <div class="letter-line last-letter"><span>on things that matter.</span></div>
  </div>
  @@BIO@@
</main>
<footer class="three-footer">@@LINKS@@<span class="foot-sep" aria-hidden="true">|</span> <a href="https://aixus.substack.com" target="_blank" rel="noopener">Substack</a><span class="foot-sep" aria-hidden="true">|</span> <a href="https://linkedin.com/in/bartdecrem" target="_blank" rel="noopener">LinkedIn</a><span class="foot-sep" aria-hidden="true">|</span> <a href="https://x.com/bartdecrem" target="_blank" rel="noopener">X</a></footer>`

// Both hosts carry the CASBS line; bartin16.xyz follows it with a link to the seminar
// (since 2026-11-24, in place of the email and phone number), decremental.com puts the
// message form behind “talk to you” (posts to /api/contact).
export const body = FLOW
  .replace('@@LINKS@@', `<a href="/hi/about">About me</a><span class="foot-sep" aria-hidden="true">|</span> <a href="https://decremental.com/projects" target="_blank" rel="noopener">decremental.com</a>`)
  .replace('@@BIO@@', `<div class="three-bottom"><div class="three-bio"><p>This year I’m at <a href="https://casbs.stanford.edu/" target="_blank" rel="noopener">CASBS</a>, spending my tokens on AI × human flourishing, and learning to play keys (or at least <a href="https://wrongnote.xyz" target="_blank" rel="noopener">building the app for that</a>).</p><p>Fellows: <a href="/seminar">12/2 seminar ~handout</a>.</p></div></div>`)

// decremental.com: one line, and the message form lives behind "talk to you" in a dialog.
export const bodyWithForm = FLOW
  .replace('@@LINKS@@', `<a href="/hi/about">More about me</a><span class="foot-sep" aria-hidden="true">|</span> <a href="https://decremental.com/projects">All my AI projects</a>`)
  .replace('@@BIO@@', `<div class="three-bottom"><div class="three-bio"><p>This year I’m at <a href="https://casbs.stanford.edu/" target="_blank" rel="noopener">CASBS</a>, spending my tokens on AI × human flourishing, and learning to play keys (or at least <a href="https://wrongnote.xyz" target="_blank" rel="noopener">building the app for that</a>). Would love to <button type="button" class="talk-link" data-note>talk to you</button> if you’re into that.</p></div></div>`)
  + `
<dialog class="note-dialog">
  <button type="button" class="note-close" data-note-close aria-label="Close">×</button>
  <form class="three-form" novalidate>
    <p class="form-label">Shoot me a message</p>
    <textarea class="form-field" name="message" rows="3" placeholder="what’s on your mind" required></textarea>
    <div class="form-foot"><a class="form-send" href="mailto:bdecrem@gmail.com?subject=Hello%20from%20decremental.com">Send</a><span class="form-hint">opens your mail app</span></div>
  </form>
</dialog>`

// A landscape poster of the same sentence, rendered at /hi/card and screenshotted into
// the LinkedIn image. The three photo objects are lifted straight out of FLOW so they can
// never drift from the page; only the line breaks change, because a 16:9 frame wants three
// wide lines where the page wants five narrow ones.
// The card keeps the old sentence's three objects (draft of Dec 6 changed the page's sentence).
const OBJECTS = ['<a class="inline-object inline-dodo" href="https://dodo.foo" target="_blank" rel="noopener" aria-label="Dodo — dodo.foo"><img class="inline-front" src="/hi/alts/assets/dodo-peck.png" alt="Dodo’s playful Peck learning path"><img class="inline-back" src="/hi/alts/assets/dodo-topics.png" alt="Dodo’s topics library"><span class="object-index mono">dodo.foo ↗</span></a>',
  '<a class="inline-object inline-jam" href="https://jambot.to" target="_blank" rel="noopener" aria-label="Jambot — jambot.to"><img class="inline-front" src="/hi/alts/assets/jambot-controls.png" alt="Jambot synth controls"><img class="inline-back" src="/hi/alts/assets/jambot-tracks.png" alt="Jambot track sequencers"><span class="object-index mono">jambot.to ↗</span></a>',
  '<a class="inline-object inline-mac" href="https://github.com/bdecrem/Macinclaude/blob/main/README.md" target="_blank" rel="noopener" aria-label="Macinclaude on GitHub"><img src="/hi/alts/assets/mac-plus.jpg" alt="The Macintosh Plus on Bart’s desk"><span class="object-index mono">macinclaude ↗</span></a>'] as string[]
const [DODO, JAM, MAC] = OBJECTS

export const cardBody = `<main class="three-main">
  <div class="three-letter" aria-label="I like making tools that learn, toys that jam, and old things new again.">
    <div class="letter-line"><span>I like making <em>tools</em></span>${DODO}<span>that learn,</span></div>
    <div class="letter-line"><span><em>toys</em></span>${JAM}<span>that jam, and old</span></div>
    <div class="letter-line last-letter"><span><em>things</em></span>${MAC}<span>new again.</span></div>
  </div>
</main>`

// Touch only: the first tap on a photo lifts it to the middle of the screen at ~3x with
// its address showing, over a scrim. Tapping the open photo again follows the link; the
// scrim, Escape, a scroll or a resize put it back. Devices with a real pointer keep the
// hover behaviour and never run any of this.
export const objectsScript = `
const touchOnly = window.matchMedia('(hover: none)').matches
const objects = [...document.querySelectorAll('.inline-object')].filter(el => touchOnly || el.tagName === 'SPAN')
if (objects.length) {
  const scrim = document.createElement('div')
  scrim.className = 'obj-scrim'
  document.body.appendChild(scrim)
  let open = null

  // The lift is a scale, and a real browser keeps the small drawing and stretches it: the
  // picture comes out soft (Bart, Dec 6: "almost illegible"). So once the lift has landed,
  // the same picture is laid out at its real size with no scale on it at all.
  const PROPS = ['left', 'top', 'width', 'height', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']
  const VARS = ['--ok', '--otag', '--cl', '--ct', '--cw', '--cp']
  let sharpTimer = 0
  const sharpen = el => {
    if (open !== el || el.sharp) return
    const k = parseFloat(el.style.getPropertyValue('--ok')) || 1
    const cx = el.offsetWidth / 2, cy = el.offsetHeight / 2
    const num = v => parseFloat(el.style.getPropertyValue(v)) || 0
    el.sharp = {}
    VARS.forEach(v => { el.sharp[v] = el.style.getPropertyValue(v) })
    el.classList.add('is-sharp')
    el.querySelectorAll('img').forEach(img => {
      const cs = getComputedStyle(img), v = {}
      PROPS.forEach(p => { v[p] = parseFloat(cs[p]) || 0 })
      PROPS.forEach(p => { img.style[p] = (p === 'left' ? cx + (v.left - cx) * k : p === 'top' ? cy + (v.top - cy) * k : v[p] * k) + 'px' })
    })
    el.style.setProperty('--otag', (cy + (num('--otag') - cy) * k) + 'px')
    el.style.setProperty('--cl', (cx + (num('--cl') - cx) * k) + 'px')
    el.style.setProperty('--ct', (cy + (num('--ct') - cy) * k) + 'px')
    el.style.setProperty('--cw', (num('--cw') * k) + 'px')
    el.style.setProperty('--cp', (num('--cp') * k) + 'px')
    el.style.setProperty('--ok', '1')
  }
  const unsharpen = el => {
    if (!el.sharp) return
    el.querySelectorAll('img').forEach(img => PROPS.forEach(p => { img.style[p] = '' }))
    VARS.forEach(v => el.style.setProperty(v, el.sharp[v]))
    el.sharp = null
    void el.offsetWidth
    el.classList.remove('is-sharp')
    void el.offsetWidth
  }

  const close = () => {
    if (!open) return
    clearTimeout(sharpTimer)
    unsharpen(open)
    VARS.forEach(v => open.style.removeProperty(v))
    open.classList.remove('is-open')
    open.removeAttribute('aria-expanded')
    open.style.removeProperty('--ox')
    open.style.removeProperty('--oy')
    open.style.removeProperty('--ok')
    open = null
    scrim.classList.remove('on')
  }

  const openIt = el => {
    close()
    const r = el.getBoundingClientRect()
    const vw = document.documentElement.clientWidth
    const vh = document.documentElement.clientHeight
    // as big as fits, capped at 3.2x, then drift to the middle of the screen
    const cap = el.querySelector('.object-caption')
    // a picture with a caption opens to a set width, so the words have room on a phone too
    const k = cap ? Math.min(vw * 0.84, 440) / r.width : Math.min(3.2, (vw * 0.82) / r.width, (vh * 0.56) / r.height)
    // Each object's photos sit differently inside its box, and they shift again when the
    // open state fans them out, so read the open arrangement first (unscaled) and hang the
    // address off the photos' real bottom edge.
    el.classList.add('is-measuring')
    const photoBottom = Math.max(...[...el.querySelectorAll('img')].map(i => i.getBoundingClientRect().bottom))
    if (cap) {
      // the caption starts where the photo ends and covers the white bottom edge
      const img = el.querySelector('img'), ir = img.getBoundingClientRect()
      const bb = parseFloat(getComputedStyle(img).borderBottomWidth) || 0
      el.style.setProperty('--cl', (ir.left - r.left).toFixed(1) + 'px')
      el.style.setProperty('--ct', (ir.bottom - bb - r.top).toFixed(1) + 'px')
      el.style.setProperty('--cw', ir.width.toFixed(1) + 'px')
      el.style.setProperty('--cp', getComputedStyle(img).borderLeftWidth)
    }
    el.classList.remove('is-measuring')
    el.style.setProperty('--otag', (photoBottom - r.top).toFixed(1) + 'px')
    el.style.setProperty('--ok', k.toFixed(3))
    el.style.setProperty('--ox', Math.round(vw / 2 - (r.left + r.width / 2)) + 'px')
    el.style.setProperty('--oy', Math.round(vh * 0.44 - (r.top + r.height / 2)) + 'px')
    el.classList.add('is-open')
    el.setAttribute('aria-expanded', 'true')
    scrim.classList.add('on')
    open = el
    sharpTimer = setTimeout(() => sharpen(el), 620)
  }

  objects.forEach(el => el.addEventListener('click', e => {
    if (open === el) return          // second tap follows the link
    e.preventDefault()
    openIt(el)
  }))

  scrim.addEventListener('click', close)
  document.addEventListener('click', e => {
    if (open && !open.contains(e.target)) close()
  }, true)
  window.addEventListener('scroll', close, { passive: true })
  window.addEventListener('resize', close)
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close() })
}
`

export const formScript = `
const dialog = document.querySelector('.note-dialog')
const form = dialog && dialog.querySelector('.three-form')
if (form) {
  const box = form.querySelector('textarea')
  const send = form.querySelector('.form-send')
  const base = 'mailto:bdecrem@gmail.com?subject=' + encodeURIComponent('Hello from decremental.com')
  const sync = () => {
    box.style.height = 'auto'
    box.style.height = box.scrollHeight + 'px'
    const message = box.value.trim()
    send.href = message ? base + '&body=' + encodeURIComponent(message) : base
  }
  box.addEventListener('input', sync)
  form.addEventListener('submit', e => { e.preventDefault(); send.click() })
  document.querySelectorAll('[data-note]').forEach(el => el.addEventListener('click', () => {
    dialog.showModal()
    box.focus()
  }))
  dialog.querySelector('[data-note-close]').addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close() })
}
`
