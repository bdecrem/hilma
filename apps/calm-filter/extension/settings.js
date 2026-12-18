// The toolbar popup: two switches, how muted posts appear, the reader's topics and people,
// today's count, and the switch that shows the model's work on every post.
var SITES = ['x', 'bluesky'];
var DEFAULTS = { checkClaims: true, muteInflammatory: true, appear: 'line', topics: [], trusted: [], showWork: false };
var settings = Object.assign({}, DEFAULTS);
var adding = { topics: false, trusted: false };

var X_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';
var PLUS_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

function save(key, value) {
  var data = {};
  data[key] = value;
  chrome.storage.local.set(data);
}

function el(tag, cls, html) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

function addInput(list, cls, placeholder) {
  var input = el('input', cls);
  input.type = 'text';
  input.maxLength = 60;
  input.placeholder = placeholder;
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { adding[list] = false; render(); }
    if (e.key !== 'Enter') return;
    var value = input.value.trim();
    if (list === 'trusted') value = value.replace(/^@/, '').toLowerCase();
    adding[list] = false;
    if (value && settings[list].indexOf(value) === -1) save(list, settings[list].concat([value]));
    else render();
  });
  input.addEventListener('blur', function () {
    if (!adding[list]) return;
    adding[list] = false;
    render();
  });
  setTimeout(function () { input.focus(); }, 0);
  return input;
}

function remover(list, value) {
  var b = el('button', '', X_ICON);
  b.type = 'button';
  b.setAttribute('aria-label', 'Remove ' + value);
  b.addEventListener('click', function () {
    save(list, settings[list].filter(function (v) { return v !== value; }));
  });
  return b;
}

function render() {
  document.querySelectorAll('[data-switch]').forEach(function (row) {
    row.querySelector('.sw').setAttribute('aria-checked', String(!!settings[row.dataset.switch]));
  });
  document.querySelectorAll('[data-appear]').forEach(function (b) {
    b.setAttribute('aria-checked', String(settings.appear === b.dataset.appear));
  });

  var topics = document.getElementById('topics');
  topics.textContent = '';
  settings.topics.forEach(function (t) {
    var chip = el('span', 'chip');
    chip.append(document.createTextNode(t), remover('topics', t));
    topics.appendChild(chip);
  });
  if (adding.topics) {
    topics.appendChild(addInput('topics', 'chip-input', 'Topic'));
  } else {
    var add = el('button', 'chip chip-add', PLUS_ICON + 'Add');
    add.type = 'button';
    add.addEventListener('click', function () { adding.topics = true; render(); });
    topics.appendChild(add);
  }

  var people = document.getElementById('trusted');
  people.textContent = '';
  settings.trusted.forEach(function (h) {
    var li = el('li');
    var name = el('span');
    name.textContent = '@' + h;
    li.append(name, remover('trusted', h));
    people.appendChild(li);
  });
  var last = el('li');
  if (adding.trusted) {
    last.appendChild(addInput('trusted', '', '@handle'));
  } else {
    var b = el('button', 'add', PLUS_ICON + 'Add someone');
    b.type = 'button';
    b.addEventListener('click', function () { adding.trusted = true; render(); });
    last.appendChild(b);
  }
  people.appendChild(last);
}

document.querySelectorAll('[data-switch]').forEach(function (row) {
  var flip = function () { save(row.dataset.switch, !settings[row.dataset.switch]); };
  row.addEventListener('click', flip);
  row.querySelector('.sw').addEventListener('keydown', function (e) {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
  });
});
document.querySelectorAll('[data-appear]').forEach(function (b) {
  b.addEventListener('click', function () { save('appear', b.dataset.appear); });
});

// Today's count, over X and Bluesky together, and one line when something is not working.
function dayKey() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
var checkDown = false;
function showStatus(all) {
  var muted = 0, flagged = 0, scorer = '', checker = '';
  SITES.forEach(function (s) {
    var t = all['today:' + s];
    if (t && t.d === dayKey()) {
      muted += Object.keys(t.m || {}).length;
      flagged += Object.keys(t.f || {}).length;
    }
    var st = all['status:' + s];
    if (st && Date.now() - st.at < 10 * 60 * 1000) {
      scorer = scorer || st.scorer;
      checker = checker || st.checker;
    }
  });
  document.getElementById('today').textContent = muted + ' muted, ' + flagged + ' flagged today';
  var broken = document.getElementById('broken');
  var text = scorer ? 'Not working right now: posts are not being read'
           : settings.checkClaims && (checker || checkDown) ? 'Not working right now: news claims are not being checked'
           : '';
  broken.textContent = text;
  broken.hidden = !text;
}

function load() {
  chrome.storage.local.get(null, function (all) {
    Object.keys(DEFAULTS).forEach(function (k) { if (all[k] !== undefined) settings[k] = all[k]; });
    render();
    showStatus(all);
  });
}
load();
chrome.storage.onChanged.addListener(function (changes, area) { if (area === 'local') load(); });
chrome.runtime.sendMessage({ type: 'health' }, function (res) {
  void chrome.runtime.lastError;
  checkDown = !res || !res.ok || !res.check;
  load();
});
