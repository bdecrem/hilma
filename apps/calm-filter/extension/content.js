//////////////// Handle infinite scrolling ///////////////////////////////////
MutationObserver = window.MutationObserver || window.WebKitMutationObserver;

// The page changes constantly while scrolling: look at it at most once every 60 ms.
var runTimer = null;
var observer = new MutationObserver(function() {
    if (runTimer) return;
    runTimer = setTimeout(function() { runTimer = null; runCALM(); }, 60);
});

// Site-specific parts (post selector, what to read from a post, post id, and the button the
// chart goes under) come from CalmFilterSite, defined by the sites/*.js script
// loaded before this one.
var Site = CalmFilterSite;

// This site's saved distributions. Each site (X, Bluesky) has its own, kept apart from the others.
var KEYS = {
  counters: 'counters:' + Site.key,
  active: 'activeCounter:' + Site.key,
  writer: 'countersWriter:' + Site.key,
  verdicts: 'verdicts2:' + Site.key,
  verdictsTopics: 'verdictsTopics:' + Site.key
};

// inflammatory: what happens to a post written to make you angry: 'hide', 'dim' or 'show'.
// showColors: every scored post gets a border in its category's color, and an inflammatory
// one a red "inflammatory" tag in its corner.
// topics: subjects that upset the reader; a post about one is flagged whatever its tone.
// trusted: handles (no @, lower case) whose OWN posts are never hidden or dimmed. Replies and
// quote posts about them are written by someone else and get no special treatment.
var settings = { inflammatory: 'hide', showColors: true, showChart: true, topics: [], trusted: [] };

// Up to MAX_COUNTERS named counters. Every running counter counts every post the user sees,
// wherever they browse; pausing a counter stops it adding more. The "active" counter is only
// the one whose chart is showing.
// They are saved to chrome.storage.local (with the ids of the posts already counted,
// so a reload does not count them again) until the user deletes them.
var MAX_COUNTERS = 3;
// The first distribution is the one that follows the user through every feed they visit;
// the others are for looking at particular feeds. Each keeps its slot even when renamed.
var DEFAULT_NAMES = ['My Browsing Affect Distribution', 'Affect Distribution 2', 'Affect Distribution 3'];
var counters = [];   // may be empty: the user can delete every distribution
var activeId = null;
var countersLoaded = false;
var writerId = Math.random().toString(36).slice(2);   // tells this tab's own saves from another tab's

chrome.storage.local.get(['inflammatory', 'showColors', 'showChart', 'topics', 'trusted', KEYS.counters, KEYS.active, KEYS.verdicts, KEYS.verdictsTopics], function(res) {
  Object.keys(settings).forEach(function(key) {
    if (res[key] !== undefined) settings[key] = res[key];
  });
  loadCounters(res[KEYS.counters], res[KEYS.active]);
  // verdicts made for another topic list do not say which posts are about the current topics
  if (res[KEYS.verdictsTopics] === topicsKey()) loadVerdicts(res[KEYS.verdicts]);
  addStyles();
  observer.observe(document, {
    subtree: true,
    childList: true
  });
});
chrome.storage.onChanged.addListener(function(changes, area) {
  if (area !== 'local') return;
  if (changes[KEYS.counters] && !(changes[KEYS.writer] && changes[KEYS.writer].newValue === writerId)) {
    // another tab of this site changed the counters: adopt them
    loadCounters(changes[KEYS.counters].newValue, changes[KEYS.active] ? changes[KEYS.active].newValue : activeId);
  }
  for (var key in changes) if (key in settings) settings[key] = changes[key].newValue;
  if (changes.topics) {
    // score everything on screen again against the new list
    verdicts = {}; waiting = {}; declined = {}; queue = [];
    scheduleSave();
    runCALM();
  }
  refreshAllTweets();
  var box = document.getElementById('box_chart_id');
  if (settings.showChart) {
    if (box) box.style.display = '';
    renderChart();
  } else if (box) {
    box.style.display = 'none';
  }
});
window.addEventListener('resize', function() {
  var box = document.getElementById('box_chart_id');
  if (box) mountChart(box);
});
//////////////////////////////////////////////////////////////////////////////

//////////////// Verdicts ////////////////////////////////////////////////////
// A verdict is what the scorer said about one post: its affect category and whether it is
// inflammatory. Posts are sent in batches; until the answer comes a post is left as it is.
// Verdicts are saved (the newest MAX_VERDICTS) so a post is only ever scored once.
var verdicts = {};      // post id -> { affect: 'HAN', inflammatory: true }
var waiting = {};       // post id -> true while queued or sent
var declined = {};      // post id -> true when the scorer would not judge it: left alone
var queue = [];         // posts not sent yet
var flushTimer = null;
var scorerError = '';   // set while the scorer cannot be reached
var retryAt = 0;
var BATCH = 20;
var MAX_VERDICTS = 4000;

function topicsKey() {
  return (settings.topics || []).join('\n');
}

function loadVerdicts(raw) {
  if (!raw || typeof raw !== 'object') return;
  Object.keys(raw).forEach(function(id) {
    var v = raw[id];
    if (!v || typeof v.a !== 'string') return;
    verdicts[id] = { affect: v.a, inflammatory: v.f === 1, reason: v.r || '', about: Array.isArray(v.t) ? v.t : [] };
  });
}
function packVerdicts() {
  var ids = Object.keys(verdicts);
  if (ids.length > MAX_VERDICTS) {
    ids.slice(0, ids.length - MAX_VERDICTS).forEach(function(id) { delete verdicts[id]; });
    ids = ids.slice(ids.length - MAX_VERDICTS);
  }
  var out = {};
  ids.forEach(function(id) {
    var v = verdicts[id];
    out[id] = { a: v.affect, f: v.inflammatory ? 1 : 0, r: v.reason, t: v.about };
  });
  return out;
}

function scheduleFlush() {
  if (flushTimer || !queue.length) return;
  flushTimer = setTimeout(function() { flushTimer = null; flush(); }, 150);
}

function flush() {
  if (!queue.length || Date.now() < retryAt) return;
  var batch = queue.splice(0, BATCH);
  var done = function(res) {
    if (!res || !res.ok) {
      // put nothing back in the queue: the posts are found again on the next look at the page
      batch.forEach(function(p) { delete waiting[p.id]; });
      scorerError = (res && res.error) || 'no answer';
      retryAt = Date.now() + 30000;
      setTimeout(runCALM, 30500);
      renderChart();
      return;
    }
    scorerError = '';
    res.verdicts.forEach(function(v) {
      verdicts[v.id] = { affect: v.affect, inflammatory: v.inflammatory === true,
                         reason: v.reason || '', about: Array.isArray(v.about) ? v.about : [] };
    });
    batch.forEach(function(p) {
      delete waiting[p.id];
      if (!verdicts[p.id]) declined[p.id] = true;
    });
    scheduleSave();
    runCALM();
  };
  try {
    chrome.runtime.sendMessage({ type: 'score', posts: batch, topics: settings.topics || [] }, function(res) {
      done(chrome.runtime.lastError ? { ok: false, error: chrome.runtime.lastError.message } : res);
    });
  } catch (e) {
    done({ ok: false, error: 'the extension was reloaded: refresh this page' });
  }
  if (queue.length) scheduleFlush();
}

//////////////// Counters ////////////////////////////////////////////////////
function makeCounter() {
  var taken = counters.map(function(c) { return c.slot; });
  var slot = 1;
  while (taken.indexOf(slot) !== -1) slot++;
  var counts = {};
  CALM_CATEGORIES.forEach(function(cat) { counts[cat.key] = 0; });
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: DEFAULT_NAMES[slot - 1] || 'Affect Distribution ' + slot,
    slot: slot,
    startedOn: location.origin + location.pathname,   // page where it was started, no query string
    n: 0,
    running: true,
    counts: counts,
    flagged: 0,   // how many of the n posts were inflammatory
    ids: {}
  };
}

// Stored data can be missing or malformed: keep only well-formed counters.
function cleanCounter(c) {
  if (!c || typeof c.id !== 'string' || typeof c.name !== 'string' || !c.counts) return null;
  var clean = makeCounter();
  clean.id = c.id;
  clean.name = c.name.slice(0, 40) || clean.name;
  clean.slot = c.slot >= 1 && c.slot <= MAX_COUNTERS ? c.slot : 0;
  if (!clean.slot && c.name === 'Affect Distribution 1') {
    clean.slot = 1;
    clean.name = DEFAULT_NAMES[0];
  }
  clean.startedOn = typeof c.startedOn === 'string' ? c.startedOn : '';
  clean.n = Number(c.n) || 0;
  clean.running = c.running !== false;
  CALM_CATEGORIES.forEach(function(cat) { clean.counts[cat.key] = Number(c.counts[cat.key]) || 0; });
  clean.flagged = Number(c.flagged) || 0;
  clean.ids = c.ids && typeof c.ids === 'object' ? c.ids : {};
  return clean;
}

// raw is what was saved: nothing saved yet (first run) starts with one counter, while a
// saved empty list stays empty.
function loadCounters(raw, active) {
  counters = [];
  if (Array.isArray(raw)) {
    raw.slice(0, MAX_COUNTERS).forEach(function(c) {
      var clean = cleanCounter(c);
      if (clean) counters.push(clean);
    });
  } else {
    counters.push(makeCounter());
  }
  var current = counters.filter(function(c) { return c.id === active; })[0] || counters[counters.length - 1];
  activeId = current ? current.id : null;
  countersLoaded = true;
}

function activeCounter() {
  return counters.filter(function(c) { return c.id === activeId; })[0];
}

// Counts the post into every running counter that has not seen it yet.
// Returns true when at least one counter changed.
function countPost(itemId, verdict) {
  var changed = false;
  counters.forEach(function(c) {
    if (!c.running || c.ids[itemId]) return;
    c.ids[itemId] = 1;
    c.n += 1;
    if (verdict.affect in c.counts) c.counts[verdict.affect] += 1;
    if (verdict.inflammatory || verdict.about.length) c.flagged += 1;
    changed = true;
  });
  return changed;
}

var saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveCounters, 2000);
}
function saveCounters() {
  try {
    if (!chrome.runtime.id) return;   // the extension was reloaded: this page's script is orphaned
    var data = {};
    data[KEYS.counters] = counters;
    data[KEYS.active] = activeId;
    data[KEYS.writer] = writerId;
    data[KEYS.verdicts] = packVerdicts();
    data[KEYS.verdictsTopics] = topicsKey();
    chrome.storage.local.set(data, function() { void chrome.runtime.lastError; });
  } catch (e) {}
}
window.addEventListener('pagehide', saveCounters);

function addCounter() {
  if (counters.length >= MAX_COUNTERS) return;
  var c = makeCounter();
  counters.push(c);
  switchTo(c.id);
}

function switchTo(id) {
  activeId = id;
  scheduleSave();
  renderChart();
  runCALM();   // a counter that was just added picks up what is on screen
}

// Pause or resume the counter that is showing. A resumed counter picks up what is on screen.
function toggleRunning() {
  var c = activeCounter();
  if (!c) return;
  c.running = !c.running;
  scheduleSave();
  renderChart();
  if (c.running) runCALM();
}

// Deletes the counter that is showing. Deleting the last one leaves only the Add button.
function deleteCounter() {
  counters = counters.filter(function(c) { return c.id !== activeId; });
  if (counters.length) {
    switchTo(counters[counters.length - 1].id);
  } else {
    activeId = null;
    scheduleSave();
    renderChart();
  }
}

// Double-click the name to rename it. Enter or clicking away saves, Escape cancels,
// an empty name keeps the old one.
function renameCounter(nameSpan) {
  var id = activeId;
  var input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 40;
  input.value = nameSpan.textContent;
  input.style.cssText = 'display:block;width:100%;font:inherit;color:inherit;background:transparent;' +
                        'border:1px solid currentColor;border-radius:3px;box-sizing:border-box;';
  var cancelled = false;
  // keep X's and Bluesky's keyboard shortcuts from reacting to typing
  ['keydown', 'keyup', 'keypress'].forEach(function(type) {
    input.addEventListener(type, function(e) {
      e.stopPropagation();
      if (type !== 'keydown') return;
      if (e.key === 'Escape') { cancelled = true; input.blur(); }
      if (e.key === 'Enter') input.blur();
    });
  });
  input.addEventListener('blur', function() {
    if (!input.isConnected) return;
    var value = input.value.trim();
    var target = counters.filter(function(c) { return c.id === id; })[0];
    if (!cancelled && value && target) {
      target.name = value;
      scheduleSave();
    }
    input.remove();
    nameSpan.style.display = '';
    ui.n.style.display = '';
    renderChart();
  });
  nameSpan.style.display = 'none';
  ui.n.style.display = 'none';
  nameSpan.parentNode.insertBefore(input, nameSpan);
  input.focus();
  input.select();
}
//////////////////////////////////////////////////////////////////////////////

//////////////// Function to do the task /////////////////////////////////////
// Inflammatory posts are hidden or dimmed with a style, not removed, so changing the
// setting brings them back. A dimmed post shows fully while the pointer is on it.
function addStyles() {
  var style = document.createElement('style');
  style.textContent =
    "[data-calm='hide']{display:none !important}" +
    "[data-calm='dim']{opacity:.28;transition:opacity .15s}" +
    "[data-calm='dim']:hover{opacity:1}" +
    // the same colors as the bar in the box
    "[data-calm-affect='HAN']{border:thick solid red !important}" +
    "[data-calm-affect='LAN']{border:thick solid blue !important}" +
    "[data-calm-affect='NEU']{border:thick solid gray !important}" +
    "[data-calm-affect='LAP']{border:thick solid green !important}" +
    "[data-calm-affect='HAP']{border:thick solid yellow !important}" +
    // why: one line in the post's top right corner saying what decided it
    "[data-calm-why]{position:relative}" +
    "[data-calm-why]::after{content:attr(data-calm-why);position:absolute;top:0;right:0;z-index:2;" +
      "max-width:70%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;" +
      "background:rgba(0,0,0,.72);color:#fff;font:12px/18px arial,sans-serif;padding:0 7px;pointer-events:none}" +
    "[data-calm-flag]::after{background:#d00;font-weight:bold}";
  (document.head || document.documentElement).appendChild(style);
}

function setMark(item, name, value) {
  if ((item.dataset[name] || '') === value) return;
  if (value) item.dataset[name] = value; else delete item.dataset[name];
}

var TONE = { HAN: 'angry', LAN: 'sad', NEU: 'neutral', LAP: 'calm', HAP: 'excited' };

// What the extension does with a post, and the line that says why.
function decide(item, verdict) {
  var handle = Site.handle(item);
  var trusted = handle && (settings.trusted || []).indexOf(handle) !== -1;
  var flagged = verdict.inflammatory || verdict.about.length > 0;
  var parts = [];
  if (trusted) parts.push('Trusted @' + handle);
  if (verdict.about.length) parts.push(verdict.about.join(', '));
  if (verdict.inflammatory) parts.push('Inflammatory');
  if (!flagged) parts.push(TONE[verdict.affect] || '');
  var why = parts.join(' · ') + (verdict.reason ? ': ' + verdict.reason : '');
  return { flagged: flagged, hidden: flagged && !trusted, why: why };
}

function applyVerdict(item, verdict) {
  var d = decide(item, verdict);
  setMark(item, 'calm', d.hidden && settings.inflammatory !== 'show' ? settings.inflammatory : '');
  setMark(item, 'calmAffect', settings.showColors ? verdict.affect : '');
  setMark(item, 'calmFlag', settings.showColors && d.flagged ? '1' : '');
  setMark(item, 'calmWhy', settings.showColors ? d.why : '');
}

function refreshAllTweets() {
  var items = document.querySelectorAll(Site.postSelector);
  for (var i = 0; i < items.length; i++) {
    var itemId = Site.getId(items[i]);
    if (itemId && verdicts[itemId]) applyVerdict(items[i], verdicts[itemId]);
  }
}

function runCALM() {
    var items = document.querySelectorAll(Site.postSelector);
    var changed = false;
    var mayQueue = Date.now() >= retryAt;

    for (var i = 0; i < items.length; i++) {   // for each item box
        var item = items[i];
        var itemId = Site.getId(item);
        if (!itemId) continue;

        var verdict = verdicts[itemId];
        if (verdict) {
          // mark it every time (React can re-render the node)
          applyVerdict(item, verdict);
          if (countPost(itemId, verdict)) changed = true;
          continue;
        }
        if (waiting[itemId] || declined[itemId] || !mayQueue) continue;

        var post = Site.extract(item);
        if (!post.text && !post.quoted && !post.images && !post.link) continue;   // nothing to read
        post.id = itemId;
        waiting[itemId] = true;
        queue.push(post);
    }

    scheduleFlush();
    if (changed) scheduleSave();
    // draw once posts are on the page (the chart is anchored to the nav), then on every change
    if (changed || (items.length && !document.getElementById('box_chart_id'))) renderChart();
}
//////////////////////////////////////////////////////////////////////////////

var NAV_MIN_WIDTH = 160;   // narrower left columns (icon-only menus) cannot hold the bar

// Under the Post / New post button when the left navigation is wide enough,
// otherwise in the bottom-right corner. Safe to call again after a resize.
function mountChart(box) {
  if (!document.body) return false;
  var s = box.style;
  ['position', 'right', 'bottom', 'padding', 'zIndex', 'background', 'borderRadius',
   'width', 'maxWidth', 'marginTop'].forEach(function(p) { s[p] = ''; });
  var anchor = Site.chartAnchor();
  var column = anchor && anchor.parentElement;
  if (column && column.getBoundingClientRect().width >= NAV_MIN_WIDTH &&
      getComputedStyle(anchor).position !== 'fixed') {
    s.width = '100%';
    s.maxWidth = '225px';
    s.marginTop = '12px';
    column.appendChild(box);
  } else {
    s.position = 'fixed';
    s.right = '16px';
    s.bottom = '16px';
    s.padding = '4px 8px 8px';
    s.zIndex = '9999';
    s.background = 'rgba(128, 128, 128, 0.2)';
    s.borderRadius = '8px';
    document.body.appendChild(box);
  }
  return true;
}

// Same look on every site: the page's own text color (follows light or dark
// theme), and the canvas kept inside its column.
function styleChart(box) {
  var sample = document.querySelector(Site.textSelector);
  box.style.color = sample ? getComputedStyle(sample).color : '';
  var canvas = box.querySelector('canvas');
  if (canvas) {
    canvas.style.maxWidth = '100%';
    canvas.style.height = 'auto';
  }
}

function makeButton(text, title, onClick) {
  var button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.title = title;
  button.style.cssText = 'background:transparent;color:inherit;border:1px solid currentColor;' +
                         'border-radius:4px;cursor:pointer;font:12px arial,sans-serif;padding:1px 6px;';
  button.addEventListener('click', onClick);
  return button;
}

// Small 12px icons drawn as SVG so they look the same on every platform (font glyphs do not).
var ICON_SHAPES = {
  pause: '<rect x="2.5" y="1" width="2.6" height="10" rx=".6"/><rect x="6.9" y="1" width="2.6" height="10" rx=".6"/>',
  play: '<path d="M3 1.2v9.6L10.8 6z"/>',
  close: '<path d="M2.2 2.2l7.6 7.6M9.8 2.2l-7.6 7.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" fill="none"/>'
};
function setIcon(button, icon) {
  if (button.dataset.icon === icon) return;
  button.dataset.icon = icon;
  button.textContent = '';
  var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('fill', 'currentColor');
  svg.innerHTML = ICON_SHAPES[icon];
  button.appendChild(svg);
}

// The pause and delete buttons share one look: the same round box, muted until hovered.
function makeIconButton(icon, title, onClick) {
  var button = makeButton('', title, onClick);
  setIcon(button, icon);
  button.style.cssText += 'border:none;border-radius:50%;width:22px;height:22px;padding:0;flex-shrink:0;' +
                          'display:inline-flex;align-items:center;justify-content:center;' +
                          'font-size:12px;line-height:1;opacity:.6;';
  button.addEventListener('mouseenter', function() {
    button.style.opacity = '1';
    button.style.background = 'rgba(128, 128, 128, 0.25)';
  });
  button.addEventListener('mouseleave', function() {
    button.style.opacity = '.6';
    button.style.background = 'transparent';
  });
  return button;
}

// text-style glyphs (the \uFE0E stops them turning into color emoji)
var PAUSE = '\u23F8\uFE0E';   // only used to mark paused ones in the switcher text

// The chart box: name (n=...) and delete on top, then the counter dropdown and +, then the bar.
// Built once, then updated by renderChart().
var ui = {};
function ensureBox() {
  var box = document.getElementById('box_chart_id');
  if (box) return box;

  box = document.createElement('div');
  box.id = 'box_chart_id';
  box.style.fontFamily = 'arial, sans-serif';
  box.style.textAlign = 'left';

  // the counter switcher sits above the name, as small muted text with a chevron that
  // brightens on hover; it is hidden while there is only one counter
  ui.switcher = document.createElement('div');
  ui.switcher.style.margin = '0 0 4px';
  var pick = document.createElement('span');
  pick.style.cssText = 'position:relative;display:inline-block;max-width:100%;opacity:.6;';
  pick.addEventListener('mouseenter', function() { pick.style.opacity = '1'; });
  pick.addEventListener('mouseleave', function() { pick.style.opacity = '.6'; });
  ui.select = document.createElement('select');
  ui.select.title = 'Switch distribution';
  ui.select.style.cssText = 'display:block;max-width:100%;margin:0;padding:0 12px 0 0;' +
                            'font:11px arial,sans-serif;color:inherit;background:transparent;border:none;' +
                            'appearance:none;-webkit-appearance:none;cursor:pointer;text-overflow:ellipsis;';
  ui.select.addEventListener('change', function() { switchTo(ui.select.value); });
  var chevron = document.createElement('span');
  chevron.textContent = '▾';
  chevron.style.cssText = 'position:absolute;right:0;top:50%;transform:translateY(-50%);' +
                          'font-size:10px;pointer-events:none;';
  pick.appendChild(ui.select);
  pick.appendChild(chevron);
  ui.switcher.appendChild(pick);
  box.appendChild(ui.switcher);

  var head = document.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;gap:6px;margin:0 0 6px;';
  ui.head = head;
  var title = document.createElement('h3');
  title.id = 'box_chart_title';
  title.style.cssText = 'margin:0;font-size:14px;line-height:1.25;flex:1;min-width:0;overflow-wrap:anywhere;';
  ui.title = title;
  ui.name = document.createElement('span');
  ui.name.title = 'Double-click to rename';
  ui.name.addEventListener('dblclick', function() { renameCounter(ui.name); });
  ui.n = document.createElement('span');
  ui.n.style.cssText = 'white-space:nowrap;margin-left:4px;';   // long names wrap with the count after them
  title.appendChild(ui.name);
  title.appendChild(ui.n);
  ui.pause = makeIconButton('pause', 'Pause counting', toggleRunning);
  ui.remove = makeIconButton('close', 'Delete this distribution', deleteCounter);
  head.appendChild(title);
  head.appendChild(ui.pause);
  head.appendChild(ui.remove);
  box.appendChild(head);

  var chartCanvas = document.createElement("canvas");
  chartCanvas.height = 62;   // the bar and its labels end near 58px; a taller canvas left a gap above the +
  chartCanvas.style.width = "225px";
  chartCanvas.style.display = 'block';
  chartCanvas.setAttribute("id", "pieChartId");
  ui.canvas = chartCanvas;
  box.appendChild(chartCanvas);

  // under the bar: how many of the posts were inflammatory, or why nothing is being scored
  ui.note = document.createElement('div');
  ui.note.style.cssText = 'font-size:12px;line-height:1.3;margin-top:4px;';
  box.appendChild(ui.note);

  // a small text button at the bottom right: muted until hovered
  ui.add = makeButton('Add', 'Start a new affect distribution', addCounter);
  ui.add.style.cssText += 'display:block;padding:2px 9px;border-radius:10px;font-size:11px;' +
                          'line-height:1.3;opacity:.55;';
  ui.add.addEventListener('mouseenter', function() { ui.add.style.opacity = '1'; });
  ui.add.addEventListener('mouseleave', function() { ui.add.style.opacity = '.55'; });
  box.appendChild(ui.add);

  if (!mountChart(box)) return null;   // page not ready yet: try again on the next update
  return box;
}

function renderChart() {
  if (!settings.showChart || !countersLoaded) return;
  var box = ensureBox();
  if (!box) return;
  var counter = activeCounter();
  styleChart(box);   // the page's text color, also for the Add button

  // with no distribution only the Add button shows; otherwise the full chart
  ui.head.style.display = counter ? 'flex' : 'none';
  ui.canvas.style.display = counter ? 'block' : 'none';
  ui.note.style.display = counter || scorerError ? 'block' : 'none';
  ui.note.textContent = scorerError ? 'Posts are not being scored: ' + scorerError
                      : counter ? counter.flagged + ' of ' + counter.n + ' flagged' : '';
  ui.switcher.style.display = counters.length > 1 ? 'block' : 'none';
  ui.add.style.display = counters.length < MAX_COUNTERS ? 'block' : 'none';
  ui.add.textContent = counter ? 'Add' : 'Add affect distribution';
  ui.add.style.margin = counter ? '3px 0 0 auto' : '0';
  if (!counter) return;

  ui.name.textContent = counter.name;
  ui.n.textContent = '(n=' + counter.n + (counter.running ? '' : ', paused') + ')';
  setIcon(ui.pause, counter.running ? 'pause' : 'play');
  ui.pause.title = counter.running ? 'Pause counting' : 'Resume counting';
  ui.name.style.opacity = counter.running ? '' : '.55';

  // rebuild the dropdown only when it changed, so a list the user has open is not closed
  var key = counters.map(function(c) { return c.id + '|' + c.name; }).join('\n');
  if (ui.select.dataset.key !== key) {
    ui.select.dataset.key = key;
    ui.select.textContent = '';
    counters.forEach(function(c) {
      var option = document.createElement('option');
      option.value = c.id;
      option.style.color = '#000';
      option.style.background = '#fff';
      ui.select.appendChild(option);
    });
  }
  // names come with their current n, refreshed on every render without rebuilding the list
  for (var i = 0; i < counters.length; i++) {
    ui.select.options[i].textContent = (counters[i].running ? '' : PAUSE + ' ') +
                                       counters[i].name + ' (n=' + counters[i].n + ')';
  }
  ui.select.value = counter.id;

  var canvas = document.getElementById("pieChartId");
  var context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  drawAffectBars(context, 0, 0, canvas.width, counter.counts, getComputedStyle(ui.title).color);
}
//////////////////////////////////////////////////////////////////////////////
