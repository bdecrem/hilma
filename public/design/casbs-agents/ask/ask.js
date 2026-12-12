// Three example questions. Each answer quotes a made-up book; the same words are marked on its page.
const EXAMPLES = [
  {
    answer: 'About twice as much in the shipping season.',
    quote: 'a docker in the season took home in one week what a farm hand earned in two',
    source: 'Lindqvist, Harbour Towns, p. 142', head: 'Harbour Towns', page: '142',
    before: 'The wage books of the Neufahrwasser quays survive for eleven of the years between 1891 and 1908. They show how sharply pay followed the ships. In the busy months',
    after: ', while in January many of the same men stood idle for weeks and borrowed against the spring.',
  },
  {
    answer: 'As lonely, but closer to the patients than the day staff ever got.',
    quote: 'after midnight you learn to read a patient by the way the room is quiet',
    source: 'Okafor, The Night Ward, p. 57', head: 'The Night Ward', page: '57',
    before: 'Of the thirty-one nurses interviewed in 1978, twenty-two had worked nights for more than a year. Most described the hours after the last round as the loneliest of the shift, and also the most exact. One put it this way:',
    after: '. Several said they missed that knowledge when they moved to days.',
  },
  {
    answer: 'To keep its budget fights out of the local paper.',
    quote: 'a quarrel printed on Thursday was a quarrel for the rest of the year',
    source: 'Halvorsen, County Government in Practice, p. 211', head: 'County Government in Practice', page: '211',
    before: 'The board had printed its minutes in the Courier since 1931. In the spring of 1952, after a winter of open dispute over the road budget, the members agreed among themselves that',
    after: '. From that April the minutes were kept at the courthouse, open to anyone who came to read them, and nowhere else.',
  },
]

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }

function render(ex) {
  const answer = document.getElementById('answer'), page = document.getElementById('page')
  const q = el('blockquote'); q.append(el('mark', null, ex.quote))
  answer.replaceChildren(el('p', 'a', ex.answer), q, el('p', 'src', ex.source))
  const head = el('p', 'head'); head.append(el('span', null, ex.head), el('span', null, ex.page))
  const body = el('p'); body.append(ex.before + ' ', el('mark', null, ex.quote), ex.after)
  const lines = el('p', 'lines'); for (let i = 0; i < 5; i++) lines.append(el('span'))
  page.replaceChildren(head, body, lines)
}

addEventListener('DOMContentLoaded', () => {
  const buttons = [...document.querySelectorAll('#questions button')]
  const panes = [document.getElementById('answer'), document.getElementById('page')]
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  buttons.forEach(b => b.addEventListener('click', () => {
    if (b.getAttribute('aria-pressed') === 'true') return
    buttons.forEach(o => o.setAttribute('aria-pressed', String(o === b)))
    const ex = EXAMPLES[Number(b.dataset.i)]
    if (still) return render(ex)
    panes.forEach(p => p.classList.add('out'))
    setTimeout(() => { render(ex); panes.forEach(p => p.classList.remove('out')) }, 180)
  }))
})
