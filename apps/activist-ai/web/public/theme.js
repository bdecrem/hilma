// Light or Dark before the first paint (OLA-570): the person's Appearance from Your account
// (localStorage "ola.appearance": light, dark, blue, or device, the default), set as data-theme on <html>.
// A file of its own because the page's CSP allows no inline script. src/lib/appearance.ts changes it.
;(function () {
  var choice = 'device'
  try {
    choice = localStorage.getItem('ola.appearance') || 'device'
  } catch (e) {}
  var dark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
  var apply = function () {
    var mode = choice === 'light' || choice === 'dark' || choice === 'blue' ? choice : dark && dark.matches ? 'dark' : 'light'
    document.documentElement.setAttribute('data-theme', mode)
    var meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', mode === 'dark' ? '#111113' : mode === 'blue' ? '#25407a' : '#fafaf9')
  }
  apply()
  if (dark && dark.addEventListener)
    dark.addEventListener('change', function () {
      try {
        choice = localStorage.getItem('ola.appearance') || 'device'
      } catch (e) {}
      apply()
    })
})()
