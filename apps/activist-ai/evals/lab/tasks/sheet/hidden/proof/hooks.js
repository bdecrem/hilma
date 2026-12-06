// Puts the sheet task's test hooks on a spreadsheet that was built without them, so the judge can be
// tried on a stranger's app: cells by their place in the biggest table, the active cell from the app's
// own "selected" class, the formula bar by its id or label. Changes nothing else.
(function () {
  function tag() {
    const table = [...document.querySelectorAll('table')].sort((a, b) => b.querySelectorAll('td').length - a.querySelectorAll('td').length)[0]
    if (!table) return
    const rows = [...table.querySelectorAll('tr')].filter((tr) => tr.querySelector('td'))
    rows.forEach((tr, r) => [...tr.querySelectorAll('td')].forEach((td, c) => {
      const ref = String.fromCharCode(65 + c) + (r + 1)
      if (td.getAttribute('data-cell') !== ref) td.setAttribute('data-cell', ref)
      const on = /(^|\s)(sel|selected|active|current|focus)(\s|$)/.test(td.className)
      if (on && !td.hasAttribute('data-active')) td.setAttribute('data-active', '')
      if (!on && td.hasAttribute('data-active')) td.removeAttribute('data-active')
    }))
    const bar = document.querySelector('#formulaBar, #formula-bar, #formula, input[aria-label*="ormula"]')
    if (bar && !bar.hasAttribute('data-formula-bar')) bar.setAttribute('data-formula-bar', '')
  }
  const start = () => { tag(); new MutationObserver(tag).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }) }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start()
})()
