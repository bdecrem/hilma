// Draws the yellow line from the quote in the answer to the same words on the book page, and redraws it when
// the layout changes. Wide screens: a curve from the end of the quote to the page's edge, level with the marked
// line. Phones (one column): a line down the left margin from the quote to the marked line.
document.documentElement.classList.add('js')

const NS = 'http://www.w3.org/2000/svg'
let first = true

function draw() {
  const desk = document.getElementById('desk')
  const svg = document.getElementById('thread')
  const from = document.getElementById('from')
  const to = document.getElementById('to')
  const book = to.closest('.book')
  const box = desk.getBoundingClientRect()
  const fr = from.getClientRects(), tr = to.getClientRects()
  if (!fr.length || !tr.length) return
  const fLast = fr[fr.length - 1], fFirst = fr[0], tFirst = tr[0]
  const b = book.getBoundingClientRect()
  const stacked = b.top > fLast.bottom
  let d, start, end
  if (!stacked) {
    start = { x: fLast.right - box.left + 10, y: (fLast.top + fLast.bottom) / 2 - box.top }
    end = { x: b.left - box.left, y: (tFirst.top + tFirst.bottom) / 2 - box.top }
    const k = (end.x - start.x) / 2
    d = `M${start.x},${start.y} C${start.x + k},${start.y} ${end.x - k},${end.y} ${end.x},${end.y}`
  } else {
    const x = Math.max(6, (b.left - box.left) / 2)
    start = { x, y: fFirst.top - box.top + 4 }
    end = { x: b.left - box.left + 14, y: (tFirst.top + tFirst.bottom) / 2 - box.top }
    d = `M${x},${start.y} L${x},${end.y - 12} Q${x},${end.y} ${x + 12},${end.y} L${end.x},${end.y}`
  }
  let path = svg.querySelector('path'), dot = svg.querySelector('circle')
  if (!path) {
    path = document.createElementNS(NS, 'path'); dot = document.createElementNS(NS, 'circle')
    dot.setAttribute('r', 4); svg.append(path, dot)
  }
  path.setAttribute('d', d)
  dot.setAttribute('cx', start.x); dot.setAttribute('cy', start.y)
  if (first) {
    first = false
    const len = Math.ceil(path.getTotalLength()) + 2
    path.style.strokeDasharray = len
    path.style.strokeDashoffset = len
    path.getBoundingClientRect()
    requestAnimationFrame(() => { document.documentElement.classList.add('on'); path.style.strokeDashoffset = 0 })
    path.addEventListener('transitionend', () => { path.style.strokeDasharray = 'none' }, { once: true })
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) path.style.strokeDasharray = 'none'
  }
}

function start() {
  if (start.done) return
  start.done = true
  draw()
  new ResizeObserver(() => draw()).observe(document.getElementById('desk'))
}
addEventListener('DOMContentLoaded', () => {
  if (document.fonts) document.fonts.ready.then(start)
  setTimeout(start, 1200)
})
