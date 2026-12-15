// Picks the look: ?theme=light|dark|house, else the last one chosen, else dark.
(function () {
  var looks = ['light', 'dark', 'house'];
  var framed = window.top !== window;
  var asked = new URLSearchParams(location.search).get('theme');
  var saved = null;
  try { saved = localStorage.getItem('casbs-theme'); } catch (e) {}
  var t = asked || saved || 'dark';
  if (looks.indexOf(t) < 0) t = 'dark';
  var html = document.documentElement;
  html.setAttribute('data-theme', t);
  function keep(v) { if (!framed) try { localStorage.setItem('casbs-theme', v); } catch (e) {} }
  if (asked) keep(t);
  document.addEventListener('DOMContentLoaded', function () {
    var links = document.querySelectorAll('.look a');
    links.forEach(function (a) {
      if (a.dataset.t === t) a.setAttribute('aria-current', 'true');
      a.addEventListener('click', function (e) {
        e.preventDefault();
        html.setAttribute('data-theme', a.dataset.t);
        keep(a.dataset.t);
        links.forEach(function (b) { b.toggleAttribute('aria-current', b === a); });
      });
    });
  });
})();
