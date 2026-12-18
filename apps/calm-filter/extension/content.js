// Calm Filter 2 on the page: folds away posts written to make the reader angry (or about a topic
// that upsets them), and puts one quiet line under a news claim that does not hold up.
// The look is the approved design, src/app/design/calm-filter/ (calm.css): every size and
// spacing below is taken from there, in the site's own type and colors, light or dark.
//
// Site-specific parts (how to find a post, what to read from it, where the claim line goes)
// come from CalmFilterSite, defined by the sites/*.js script loaded before this one.
var Site = CalmFilterSite;

var KEYS = {
  verdicts: 'verdicts3:' + Site.key,          // 3: verdicts now carry the post's claim
  verdictsTopics: 'verdictsTopics3:' + Site.key,
  checks: 'checks:' + Site.key,
  today: 'today:' + Site.key,
  status: 'status:' + Site.key
};

// checkClaims: ask the check server about posts that make a news claim.
// muteInflammatory: fold away posts written to make you angry.
// appear: how a muted post looks: 'line' (one quiet line), 'dim' or 'gone'.
// topics: subjects that upset the reader; a post about one is muted whatever its tone.
// trusted: handles (no @, lower case) whose OWN posts are never muted. Replies and quote posts
// about them are written by someone else and get no special treatment.
// showWork: the colored borders and the reason on every scored post (off by default; Bart used
// them to see the model's logic).
var settings = { checkClaims: true, muteInflammatory: true, appear: 'line', topics: [], trusted: [], showWork: false };

var ready = false;
var runTimer = null;
var observer = new MutationObserver(function () {
  if (runTimer) return;
  runTimer = setTimeout(function () { runTimer = null; runCALM(); }, 60);
});

chrome.storage.local.get(Object.keys(settings).concat([KEYS.verdicts, KEYS.verdictsTopics, KEYS.checks, KEYS.today]), function (res) {
  Object.keys(settings).forEach(function (key) {
    if (res[key] !== undefined) settings[key] = res[key];
  });
  // verdicts made for another topic list do not say which posts are about the current topics
  if (res[KEYS.verdictsTopics] === topicsKey()) loadVerdicts(res[KEYS.verdicts]);
  loadChecks(res[KEYS.checks]);
  loadToday(res[KEYS.today]);
  addStyles();
  ready = true;
  observer.observe(document, { subtree: true, childList: true });
  runCALM();
});

chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== 'local') return;
  var touched = false;
  for (var key in changes) if (key in settings) { settings[key] = changes[key].newValue; touched = true; }
  if (changes.topics) {
    // read everything on screen again against the new list
    verdicts = {}; waiting = {}; declined = {}; queue = [];
    scheduleSave();
  }
  if (touched) runCALM();
});

//////////////// Verdicts: what the scorer said about each post ////////////////
var verdicts = {};      // post id -> { affect, inflammatory, reason, about: [], claim }
var waiting = {};       // post id -> true while queued or sent
var declined = {};      // post id -> true when the scorer would not judge it: left alone
var queue = [];
var flushTimer = null;
var scorerError = '';
var retryAt = 0;
var BATCH = 20;
var MAX_VERDICTS = 4000;

function topicsKey() { return (settings.topics || []).join('\n'); }

function loadVerdicts(raw) {
  if (!raw || typeof raw !== 'object') return;
  Object.keys(raw).forEach(function (id) {
    var v = raw[id];
    if (!v || typeof v.a !== 'string') return;
    verdicts[id] = { affect: v.a, inflammatory: v.f === 1, reason: v.r || '',
                     about: Array.isArray(v.t) ? v.t : [], claim: typeof v.c === 'string' ? v.c : null };
  });
}
function packVerdicts() {
  var ids = Object.keys(verdicts);
  if (ids.length > MAX_VERDICTS) {
    ids.slice(0, ids.length - MAX_VERDICTS).forEach(function (id) { delete verdicts[id]; });
    ids = ids.slice(ids.length - MAX_VERDICTS);
  }
  var out = {};
  ids.forEach(function (id) {
    var v = verdicts[id];
    out[id] = { a: v.affect, f: v.inflammatory ? 1 : 0, r: v.reason, t: v.about, c: v.claim };
  });
  return out;
}

function scheduleFlush() {
  if (flushTimer || !queue.length) return;
  flushTimer = setTimeout(function () { flushTimer = null; flush(); }, 150);
}

function flush() {
  if (!queue.length || Date.now() < retryAt) return;
  var batch = queue.splice(0, BATCH);
  var done = function (res) {
    if (!res || !res.ok) {
      // nothing goes back in the queue: the posts are found again on the next look at the page
      batch.forEach(function (p) { delete waiting[p.id]; });
      scorerError = (res && res.error) || 'no answer';
      retryAt = Date.now() + 30000;
      setTimeout(runCALM, 30500);
      saveStatus();
      return;
    }
    if (scorerError) { scorerError = ''; saveStatus(); }
    res.verdicts.forEach(function (v) {
      verdicts[v.id] = { affect: v.affect, inflammatory: v.inflammatory === true, reason: v.reason || '',
                         about: Array.isArray(v.about) ? v.about : [],
                         claim: typeof v.claim === 'string' && v.claim.trim() ? v.claim.trim() : null };
    });
    batch.forEach(function (p) {
      delete waiting[p.id];
      if (!verdicts[p.id]) declined[p.id] = true;
    });
    scheduleSave();
    runCALM();
  };
  try {
    chrome.runtime.sendMessage({ type: 'score', posts: batch, topics: settings.topics || [] }, function (res) {
      done(chrome.runtime.lastError ? { ok: false, error: chrome.runtime.lastError.message } : res);
    });
  } catch (e) {
    done({ ok: false, error: 'the extension was reloaded: refresh this page' });
  }
  if (queue.length) scheduleFlush();
}

//////////////// Checks: what the check server said about a post's claim ////////////////
// Saved per post, so a post is checked once. An unconfirmed claim is asked again when the post
// is seen more than 10 minutes after its check: breaking news gets confirmed.
var checks = {};        // post id -> { id, verdict, claim, summary, short, sources, at (ms), seen (ms) }
var checking = {};      // post id -> 'asking' or 'polling' while a check is in flight
var failed = {};        // post id -> time it failed: not asked again for 5 minutes
var visible = {};       // post id -> true while the post is on screen or about to be
var checkerError = '';
var MAX_CHECKS = 2000;
var MAX_IN_FLIGHT = 4;
var POLL_MS = 3000;
var GIVE_UP_MS = 90000;
var STALE_MS = 10 * 60 * 1000;
var LABELS = { contradicted: 'Contradicted', unconfirmed: 'Unconfirmed', missing_context: 'Missing context' };

function loadChecks(raw) {
  if (!raw || typeof raw !== 'object') return;
  Object.keys(raw).forEach(function (id) {
    var c = raw[id];
    if (c && typeof c.verdict === 'string') checks[id] = c;
  });
}
function packChecks() {
  var ids = Object.keys(checks);
  if (ids.length > MAX_CHECKS) {
    ids.sort(function (a, b) { return (checks[a].seen || 0) - (checks[b].seen || 0); });
    ids.slice(0, ids.length - MAX_CHECKS).forEach(function (id) { delete checks[id]; });
  }
  return checks;
}

function inFlight() { return Object.keys(checking).length; }

function needsCheck(id) {
  var c = checks[id];
  if (!c) return true;
  return c.verdict === 'unconfirmed' && Date.now() - (c.at || 0) > STALE_MS;
}

function send(msg, cb) {
  try {
    chrome.runtime.sendMessage(msg, function (res) {
      cb(chrome.runtime.lastError ? { ok: false, error: chrome.runtime.lastError.message } : res);
    });
  } catch (e) {
    cb({ ok: false, error: 'the extension was reloaded: refresh this page' });
  }
}

function keepCheck(postId, rec) {
  var t = Date.parse(rec.checked_at || '');
  checks[postId] = {
    id: rec.id, verdict: rec.verdict, claim: rec.claim || (verdicts[postId] || {}).claim || '',
    summary: rec.summary || '', short: rec.short || '',
    sources: Array.isArray(rec.sources) ? rec.sources.slice(0, 6).map(function (s) {
      return { outlet: String(s.outlet || ''), title: String(s.title || ''), url: String(s.url || ''), published: String(s.published || '') };
    }) : [],
    at: isNaN(t) ? Date.now() : t, seen: Date.now()
  };
  if (LABELS[rec.verdict]) countToday('f', postId);
  scheduleSave();
}

function startCheck(postId, item) {
  var v = verdicts[postId];
  if (!v || !v.claim) return;
  checking[postId] = 'asking';   // the spinner shows only once the server has taken the claim
  var began = Date.now();
  var end = function (rec, error) {
    delete checking[postId];
    if (rec && rec.status === 'done') {
      keepCheck(postId, rec);
    } else {
      failed[postId] = Date.now();
    }
    if (error !== undefined && error !== checkerError) { checkerError = error; saveStatus(); }
    runCALM();
  };
  var poll = function (id) {
    if (Date.now() - began > GIVE_UP_MS) return end(null);
    setTimeout(function () {
      send({ type: 'checkGet', id: id }, function (res) {
        if (!res || !res.ok) return end(null, (res && res.error) || 'no answer');
        if (res.rec.status === 'checking') return poll(id);
        end(res.rec, '');
      });
    }, POLL_MS);
  };
  send({ type: 'check', claim: v.claim, post: Site.describe(item) }, function (res) {
    if (!res || !res.ok) return end(null, (res && res.error) || 'no answer');
    if (res.rec && res.rec.status === 'checking' && res.rec.id) {
      if (checkerError) { checkerError = ''; saveStatus(); }
      checking[postId] = 'polling';
      runCALM();   // shows "Checking this claim…"
      return poll(res.rec.id);
    }
    end(res.rec, '');
  });
}

// Only posts on screen, or within a screen of it, are sent for a check: a fast scroll past
// a hundred posts does not queue a hundred checks.
var seenItems = new WeakSet();
var io = new IntersectionObserver(function (entries) {
  entries.forEach(function (e) {
    var id = Site.getId(e.target);
    if (!id) return;
    if (e.isIntersecting) visible[id] = e.target; else delete visible[id];
  });
  runCALM();
}, { rootMargin: '400px 0px' });

function checkVisible() {
  if (!settings.checkClaims) return;
  Object.keys(visible).forEach(function (id) {
    if (inFlight() >= MAX_IN_FLIGHT) return;
    var item = visible[id];
    if (!item.isConnected || checking[id]) return;
    if (!verdicts[id] || !verdicts[id].claim || !needsCheck(id)) return;
    if (failed[id] && Date.now() - failed[id] < 5 * 60 * 1000) return;
    startCheck(id, item);
  });
}

//////////////// Today's count, and whether things work, for the popup ////////////////
var today = { d: '', m: {}, f: {} };
function dayKey() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function loadToday(raw) {
  today = raw && raw.d === dayKey() ? { d: raw.d, m: raw.m || {}, f: raw.f || {} } : { d: dayKey(), m: {}, f: {} };
}
function countToday(kind, id) {
  if (today.d !== dayKey()) today = { d: dayKey(), m: {}, f: {} };
  if (today[kind][id]) return;
  today[kind][id] = 1;
  scheduleSave();
}
function saveStatus() {
  try {
    var data = {};
    data[KEYS.status] = { scorer: scorerError, checker: checkerError, at: Date.now() };
    chrome.storage.local.set(data, function () { void chrome.runtime.lastError; });
  } catch (e) {}
}

var saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 1500);
}
function save() {
  try {
    if (!chrome.runtime.id) return;   // the extension was reloaded: this page's script is orphaned
    var data = {};
    data[KEYS.verdicts] = packVerdicts();
    data[KEYS.verdictsTopics] = topicsKey();
    data[KEYS.checks] = packChecks();
    data[KEYS.today] = today;
    chrome.storage.local.set(data, function () { void chrome.runtime.lastError; });
  } catch (e) {}
}
window.addEventListener('pagehide', save);

//////////////// The look ////////////////
// One icon set (the design's Icons.tsx): 24 grid, 1.75 stroke, round joins, no fill.
var ICONS = {
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 6.1A9.6 9.6 0 0 1 12 6c5 0 8.5 4.5 9.5 6a15 15 0 0 1-2.9 3.4M6.3 7.6C4.4 8.9 3.1 10.7 2.5 12c1 1.5 4.5 6 9.5 6a9 9 0 0 0 4-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  eye: '<path d="M2.5 12c1-1.5 4.5-6 9.5-6s8.5 4.5 9.5 6c-1 1.5-4.5 6-9.5 6s-8.5-4.5-9.5-6z"/><circle cx="12" cy="12" r="3"/>',
  userCheck: '<circle cx="9.5" cy="8" r="3.5"/><path d="M3 20a6.5 6.5 0 0 1 13 0"/><path d="m16 11 2 2 4-4"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  cross: '<circle cx="12" cy="12" r="8.5"/><path d="m9 9 6 6M15 9l-6 6"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>'
};
function icon(name, size) {
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
         'stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// Measurements from calm.css. Colors come from the site itself (its text and background),
// so the lines sit right in X's light, dim and dark themes and in Bluesky's.
function addStyles() {
  var css = [
    '.calm-ui{font-family:var(--calm-font);color:var(--calm-ink);font-size:15px;line-height:20px;text-align:left;box-sizing:border-box;-webkit-font-smoothing:antialiased}',
    '.calm-ui *{box-sizing:border-box}',
    '.calm-ui p,.calm-ui ul,.calm-ui li{margin:0;padding:0;list-style:none}',
    '.calm-ui b{font-weight:700}',
    '.calm-ui svg{flex-shrink:0;display:block}',
    '.calm-link{color:var(--calm-ink);font-weight:700;cursor:pointer;white-space:nowrap;background:none;border:0;padding:0;font:inherit;font-weight:700}',
    '.calm-link:hover{text-decoration:underline}',
    '.calm-ui :focus-visible{outline:2px solid var(--calm-blue);outline-offset:2px;border-radius:4px}',

    // the folded post: X's own "This post is unavailable" shape, 44 tall = 12 + 20 + 12
    '.calm-row{padding:var(--calm-row-pad)}',
    '.calm-muted{display:flex;align-items:center;gap:8px;background:var(--calm-soft);border-radius:12px;padding:12px 16px;color:var(--calm-sub);font-size:14px;line-height:20px}',
    '.calm-muted-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.calm-muted-text b{font-weight:600;color:var(--calm-sub-strong)}',

    // a muted post, opened
    '.calm-opened-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid var(--calm-line);color:var(--calm-sub);font-size:14px;line-height:20px}',
    '.calm-opened-bar>span:first-child{display:inline-flex;align-items:center;gap:8px;min-width:0}',
    '.calm-opened-bar>span:first-child>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.calm-opened-bar b{color:var(--calm-sub-strong);font-weight:600}',
    '.calm-choices{border-top:1px solid var(--calm-line)}',
    '.calm-choice{display:grid;grid-template-columns:20px 1fr;gap:12px;padding:12px 16px;border-bottom:1px solid var(--calm-line);cursor:pointer}',
    '.calm-choice:hover{background:var(--calm-hover)}',
    '.calm-choice svg{width:20px;height:20px}',
    '.calm-choice>div{display:grid}',
    '.calm-choice b{font-weight:700}',
    '.calm-choice span{color:var(--calm-sub);font-size:13px;line-height:18px}',
    '.calm-topic-input{margin-top:8px;width:100%;height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--calm-thumb-line);background:var(--calm-bg);color:var(--calm-ink);font:inherit;font-size:14px}',
    '.calm-appear-wrap{padding:16px;border-bottom:1px solid var(--calm-line)}',
    '.calm-appear-wrap>p{margin:0 0 12px;font-weight:700}',
    '.calm-appear{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}',
    '.calm-appear-opt{display:grid;gap:8px;justify-items:center;font-size:13px;line-height:16px;color:var(--calm-sub);cursor:pointer}',
    '.calm-appear-opt.on{color:var(--calm-ink);font-weight:700}',
    // three-row sketch of a timeline: 14 + 6 + 8 + 6 + 14 = 48 <= 72 - 16
    '.calm-thumb{width:100%;height:72px;border:1px solid var(--calm-thumb-line);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;background:var(--calm-bg)}',
    '.calm-appear-opt.on .calm-thumb{border:2px solid var(--calm-ink);padding:7px}',
    '.calm-thumb i{display:block;border-radius:3px}',
    '.calm-t-post{height:14px;background:linear-gradient(var(--calm-sketch-a),var(--calm-sketch-a)) 0 0/70% 4px no-repeat,linear-gradient(var(--calm-sketch-b),var(--calm-sketch-b)) 0 8px/100% 4px no-repeat}',
    '.calm-t-faint{opacity:.35}',
    '.calm-t-line{height:8px;background:var(--calm-soft);border:1px solid var(--calm-sketch-b)}',

    // a claim: one line in the post, between its content and the actions, 12 above
    '.calm-claim{margin-top:12px}',
    '.calm-flag{display:flex;align-items:center;gap:6px;font-size:14px;line-height:20px;cursor:pointer;min-width:0}',
    '.calm-flag>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.calm-flag>svg:last-child{margin-left:auto;color:var(--calm-sub)}',
    '.calm-flag-rest{color:var(--calm-sub);font-weight:400}',
    '.calm-no{color:var(--calm-no)}.calm-wait{color:var(--calm-wait)}.calm-ctx{color:var(--calm-ctx)}',
    '.calm-checking{display:flex;align-items:center;gap:8px;font-size:14px;line-height:20px;color:var(--calm-sub)}',
    '.calm-spin{width:12px;height:12px;margin:0 2px;border-radius:50%;border:1.75px solid var(--calm-thumb-line);border-top-color:var(--calm-sub);animation:calm-spin .9s linear infinite;flex-shrink:0}',
    '@keyframes calm-spin{to{transform:rotate(360deg)}}',
    '@media (prefers-reduced-motion:reduce){.calm-spin{animation:none}}',
    '.calm-check{margin-top:12px;background:var(--calm-soft);border-radius:16px;padding:16px;cursor:default}',
    '.calm-check .calm-claim-text{margin:0 0 4px;font-size:14px;line-height:20px;color:var(--calm-sub)}',
    '.calm-sources{margin:16px 0 0 !important}',
    '.calm-sources li{display:grid;padding:12px 0;border-top:1px solid var(--calm-panel-line);font-size:14px;line-height:20px}',
    '.calm-sources a{color:var(--calm-ink);text-decoration:none}',
    '.calm-sources a:hover{text-decoration:underline}',
    '.calm-src-t{color:var(--calm-sub);font-size:13px;line-height:18px}',
    '.calm-check-foot{display:flex;justify-content:space-between;gap:12px;padding-top:12px;border-top:1px solid var(--calm-panel-line);font-size:13px;line-height:18px;color:var(--calm-sub)}',
    '.calm-check-foot .calm-link{font-size:13px}',
    '.calm-tell{display:grid;gap:8px;padding-top:12px}',
    '.calm-tell textarea{width:100%;min-height:64px;resize:vertical;padding:8px 12px;border-radius:8px;border:1px solid var(--calm-thumb-line);background:var(--calm-bg);color:var(--calm-ink);font:inherit;font-size:14px;line-height:20px}',
    '.calm-tell textarea:focus,.calm-topic-input:focus{outline:none;border-color:var(--calm-ink)}',
    '.calm-tell div{display:flex;justify-content:flex-end;gap:16px;font-size:13px;line-height:18px}',

    // what happens to the post itself
    "[data-calm-mute='line'],[data-calm-mute='gone']{display:none !important}",
    "[data-calm-mute='dim']{opacity:.35;transition:opacity .15s}",
    "[data-calm-mute='dim']:hover{opacity:1}",

    // the model's work, when the reader asks to see it: a border in the post's affect color
    // and the reason in its top right corner
    "[data-calm-affect='HAN']{outline:3px solid #e0245e !important;outline-offset:-3px}",
    "[data-calm-affect='LAN']{outline:3px solid #3b6fd8 !important;outline-offset:-3px}",
    "[data-calm-affect='NEU']{outline:3px solid #9aa4ab !important;outline-offset:-3px}",
    "[data-calm-affect='LAP']{outline:3px solid #2f9e5b !important;outline-offset:-3px}",
    "[data-calm-affect='HAP']{outline:3px solid #e0b100 !important;outline-offset:-3px}",
    '[data-calm-why]{position:relative}',
    '[data-calm-why]::after{content:attr(data-calm-why);position:absolute;top:0;right:0;z-index:2;max-width:70%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;background:rgba(0,0,0,.72);color:#fff;font:12px/18px system-ui,sans-serif;padding:0 7px;pointer-events:none}',
    "[data-calm-flagged]::after{background:#c4320a;font-weight:700}"
  ].join('\n');
  var style = document.createElement('style');
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);
}

// The site's own colors: background, text, and secondary text (the time under a name).
var themeKey = '';
function parseColor(s) {
  var m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(s || '');
  return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
}
function pageBackground(el) {
  for (var e = el; e; e = e.parentElement) {
    var c = parseColor(getComputedStyle(e).backgroundColor);
    if (c && c.a > 0.5) return c;
  }
  var b = parseColor(getComputedStyle(document.body || document.documentElement).backgroundColor);
  return b && b.a > 0.5 ? b : { r: 255, g: 255, b: 255, a: 1 };
}
function rgb(c) { return 'rgb(' + Math.round(c.r) + ',' + Math.round(c.g) + ',' + Math.round(c.b) + ')'; }
function mix(a, b, t) { return { r: a.r * t + b.r * (1 - t), g: a.g * t + b.g * (1 - t), b: a.b * t + b.b * (1 - t) }; }

function updateTheme(item) {
  var textEl = Site.textEl(item) || item;
  var ts = getComputedStyle(textEl);
  var bg = pageBackground(item);
  var ink = parseColor(ts.color) || { r: 15, g: 20, b: 25 };
  var subEl = Site.subEl(item);
  var sub = subEl && parseColor(getComputedStyle(subEl).color);
  var key = rgb(bg) + rgb(ink) + (sub ? rgb(sub) : '') + ts.fontFamily;
  if (key === themeKey) return;
  themeKey = key;
  var dark = (0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b) / 255 < 0.5;
  if (!sub || (sub.r === ink.r && sub.g === ink.g && sub.b === ink.b)) sub = mix(ink, bg, dark ? 0.5 : 0.62);
  // light: X's own greys from the design (#eff3f4 rules, #f7f9f9 fills, #dfe4e8 sketch borders);
  // dark: the same steps as blends of the text into the background, which is how X's
  // dim and lights-out themes are built (#2f3336 rules, #16181c fills on black)
  var v = {
    '--calm-font': ts.fontFamily,
    '--calm-bg': rgb(bg),
    '--calm-ink': rgb(ink),
    '--calm-sub': rgb(sub),
    '--calm-sub-strong': rgb(mix(ink, sub, dark ? 0.55 : 0.45)),
    '--calm-line': rgb(mix(ink, bg, dark ? 0.2 : 0.07)),
    '--calm-panel-line': rgb(mix(ink, bg, dark ? 0.2 : 0.11)),
    '--calm-soft': rgb(mix(ink, bg, dark ? 0.09 : 0.032)),
    '--calm-hover': rgb(mix(ink, bg, dark ? 0.05 : 0.03)),
    '--calm-thumb-line': rgb(mix(ink, bg, dark ? 0.3 : 0.13)),
    '--calm-sketch-a': rgb(mix(ink, bg, dark ? 0.35 : 0.2)),
    '--calm-sketch-b': rgb(mix(ink, bg, dark ? 0.22 : 0.12)),
    '--calm-blue': '#1d9bf0',
    '--calm-no': dark ? '#f4876a' : '#c4320a',
    '--calm-wait': dark ? '#e3a245' : '#a15c00',
    '--calm-ctx': dark ? '#79acd2' : '#2e5d7d',
    '--calm-row-pad': Site.rowPad
  };
  var root = document.documentElement.style;
  Object.keys(v).forEach(function (k) { root.setProperty(k, v[k]); });
}

//////////////// What happens to each post ////////////////
var opened = {};       // post id -> true: a muted post the reader opened with Show
var openClaim = {};    // post id -> true: the check panel is open
var askTopic = {};     // post id -> true: the "mute a topic" box is showing
var telling = {};      // post id -> 'open' | 'sent'

function setMark(item, name, value) {
  if ((item.dataset[name] || '') === value) return;
  if (value) item.dataset[name] = value; else delete item.dataset[name];
}

var TONE = { HAN: 'angry', LAN: 'sad', NEU: 'neutral', LAP: 'calm', HAP: 'excited' };

// Whether a post is muted, and why in a few words.
function decide(item, v) {
  var handle = Site.handle(item);
  var trusted = !!handle && (settings.trusted || []).indexOf(handle) !== -1;
  var byTopic = v.about.length > 0;
  var byTone = v.inflammatory && settings.muteInflammatory;
  var why = byTopic ? v.about.join(', ') : (v.reason || 'written to make you angry');
  var parts = [];
  if (trusted) parts.push('Trusted @' + handle);
  if (v.about.length) parts.push(v.about.join(', '));
  if (v.inflammatory) parts.push('Inflammatory');
  if (!v.about.length && !v.inflammatory) parts.push(TONE[v.affect] || '');
  return {
    handle: handle, muted: (byTopic || byTone) && !trusted, byTopic: byTopic, why: why,
    work: parts.join(' · ') + (v.reason ? ': ' + v.reason : ''), flagged: byTopic || v.inflammatory
  };
}

// The extension's own elements around a post are found by the post id they are for.
function companion(item, where, id) {
  var el = where === 'before' ? item.previousElementSibling : item.nextElementSibling;
  if (el && el.dataset.calmFor === id && el.dataset.calmWhere === where) return el;
  return null;
}
function place(item, where, id, html) {
  var el = companion(item, where, id);
  if (!html) { if (el) el.remove(); return null; }
  if (!el) {
    el = document.createElement('div');
    el.className = 'calm-ui';
    el.dataset.calmFor = id;
    el.dataset.calmWhere = where;
    item.parentElement.insertBefore(el, where === 'before' ? item : item.nextSibling);
  }
  if (el.dataset.key !== html) { el.dataset.key = html; el.innerHTML = html; }
  return el;
}
// Elements left behind when the site moved or re-rendered a post.
function sweep() {
  document.querySelectorAll('.calm-ui[data-calm-where]').forEach(function (el) {
    var item = el.dataset.calmWhere === 'before' ? el.nextElementSibling : el.previousElementSibling;
    if (!item || !item.matches(Site.postSelector) || Site.getId(item) !== el.dataset.calmFor) el.remove();
  });
}

function mutedLine(d) {
  return '<div class="calm-row"><div class="calm-muted">' + icon('eyeOff', 16) +
    '<span class="calm-muted-text">Muted <b>@' + esc(d.handle) + '</b> · ' + esc(d.why) + '</span>' +
    '<button type="button" class="calm-link" data-calm-act="show">Show</button></div></div>';
}

function openedBar(d) {
  return '<div class="calm-opened-bar"><span>' + icon('eyeOff', 16) + '<span>Muted for <b>' + esc(d.why) + '</b></span></span>' +
    '<button type="button" class="calm-link" data-calm-act="hide">Hide again</button></div>';
}

function choices(id, v, d) {
  var out = '<div class="calm-choices">';
  if (d.byTopic) {
    out += '<div class="calm-choice" role="button" tabindex="0" data-calm-act="unmute-topic">' + icon('eye', 20) +
      '<div><b>Show posts about ' + esc(v.about.join(', ')) + '</b><span>Takes it off Topics that upset me</span></div></div>';
  } else {
    out += '<div class="calm-choice" role="button" tabindex="0" data-calm-act="unmute-tone">' + icon('eye', 20) +
      '<div><b>Show posts like this</b><span>Stop muting inflammatory posts</span></div></div>';
  }
  if (d.handle) {
    out += '<div class="calm-choice" role="button" tabindex="0" data-calm-act="trust">' + icon('userCheck', 20) +
      '<div><b>Always show @' + esc(d.handle) + '</b><span>Adds them to People I trust</span></div></div>';
  }
  if (!d.byTopic) {
    out += '<div class="calm-choice" role="button" tabindex="0" data-calm-act="ask-topic">' + icon('mute', 20) +
      '<div><b>Mute posts about a topic</b><span>Adds it to Topics that upset me</span>' +
      (askTopic[id] ? '<input class="calm-topic-input" type="text" maxlength="60" placeholder="Topic" data-calm-input="topic">' : '') +
      '</div></div>';
  }
  out += '</div>';
  var opts = [['line', 'One line'], ['dim', 'Dimmed'], ['gone', 'Gone']];
  out += '<div class="calm-appear-wrap"><p>Muted posts appear as</p><div class="calm-appear" role="radiogroup" aria-label="Muted posts appear as">';
  opts.forEach(function (o) {
    var on = settings.appear === o[0];
    out += '<div class="calm-appear-opt' + (on ? ' on' : '') + '" role="radio" tabindex="0" aria-checked="' + on + '" data-calm-act="appear" data-calm-value="' + o[0] + '">' +
      '<div class="calm-thumb"><i class="calm-t-post"></i>' +
      (o[0] === 'line' ? '<i class="calm-t-line"></i>' : '') +
      (o[0] === 'dim' ? '<i class="calm-t-post calm-t-faint"></i>' : '') +
      '<i class="calm-t-post"></i>' +
      (o[0] === 'gone' ? '<i class="calm-t-post"></i>' : '') +
      '</div><span>' + o[1] + '</span></div>';
  });
  return out + '</div></div>';
}

function ago(ms) {
  var m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return m + (m === 1 ? ' minute' : ' minutes') + ' ago';
  var h = Math.round(m / 60);
  if (h < 24) return h + (h === 1 ? ' hour' : ' hours') + ' ago';
  var d = Math.round(h / 24);
  return d + (d === 1 ? ' day' : ' days') + ' ago';
}
function shortAgo(iso) {
  var t = Date.parse(iso || '');
  if (isNaN(t)) return '';
  var m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 60) return (m || 1) + 'm';
  if (m < 60 * 24) return Math.round(m / 60) + 'h';
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
// The few words after the label: the server's short phrase, or the summary's first clause.
function fewWords(c) {
  if (c.short) return c.short;
  var s = (c.summary || '').split(/(?<=[.;:])\s/)[0].replace(/[.;:]$/, '');
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function claimHtml(id) {
  if (checking[id] === 'polling' && !checks[id]) {
    return '<div class="calm-checking"><span class="calm-spin" aria-hidden="true"></span><span>Checking this claim…</span></div>';
  }
  var c = checks[id];
  if (!c || !LABELS[c.verdict]) return '';   // supported, or nothing to show
  var kind = c.verdict === 'contradicted' ? 'no' : c.verdict === 'unconfirmed' ? 'wait' : 'ctx';
  var ic = kind === 'no' ? 'cross' : kind === 'wait' ? 'clock' : 'info';
  var open = !!openClaim[id];
  var out = '<div class="calm-flag calm-' + kind + '" role="button" tabindex="0" aria-expanded="' + open + '" data-calm-act="claim">' +
    icon(ic, 16) + '<span><b>' + LABELS[c.verdict] + '</b> · <span class="calm-flag-rest">' + esc(fewWords(c)) + '</span></span>' +
    icon(open ? 'chevronUp' : 'chevron', 16) + '</div>';
  if (!open) return out;
  out += '<div class="calm-check"><p class="calm-claim-text">The claim: ' + esc(c.claim) + '</p><p>' + esc(c.summary) + '</p>';
  if (c.sources.length) {
    out += '<ul class="calm-sources">';
    c.sources.forEach(function (s) {
      var safe = /^https?:\/\//.test(s.url) ? s.url : '';
      var when = shortAgo(s.published);
      out += '<li><b>' + esc(s.outlet) + '</b>' +
        (safe ? '<a href="' + esc(safe) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + '</a>' : '<span>' + esc(s.title) + '</span>') +
        (when ? '<span class="calm-src-t">' + esc(when) + '</span>' : '') + '</li>';
    });
    out += '</ul>';
  }
  out += '<div class="calm-check-foot"><span data-calm-ago="' + c.at + '">Checked ' + ago(c.at) + '</span>';
  if (telling[id] === 'sent') out += '<span>Thanks, sent</span>';
  else if (telling[id] !== 'open') out += '<button type="button" class="calm-link" data-calm-act="tell">Wrong? Tell us</button>';
  out += '</div>';
  if (telling[id] === 'open') {
    out += '<div class="calm-tell"><textarea maxlength="1000" placeholder="What is wrong?" data-calm-input="tell"></textarea>' +
      '<div><button type="button" class="calm-link" data-calm-act="tell-cancel" style="font-weight:400;color:var(--calm-sub)">Cancel</button>' +
      '<button type="button" class="calm-link" data-calm-act="tell-send">Send</button></div></div>';
  }
  return out + '</div>';
}

// The claim block goes inside the post, just above its row of actions.
function claimBlock(item, id) {
  var html = settings.checkClaims ? claimHtml(id) : '';
  var el = item.querySelector('.calm-claim[data-calm-for]');
  if (el && el.dataset.calmFor !== id) { el.remove(); el = null; }
  if (!html) { if (el) el.remove(); return; }
  if (!el) {
    var actions = Site.actionsEl(item);
    var text = Site.textEl(item) || Site.subEl(item);   // a post with no text: its time link
    if (!actions) return;
    // the child of the actions' and text's nearest shared container that holds the actions
    var row = actions;
    while (row.parentElement && row.parentElement !== item && !(text && row.parentElement.contains(text))) row = row.parentElement;
    if (!row.parentElement) return;
    el = document.createElement('div');
    el.className = 'calm-ui calm-claim';
    el.dataset.calmFor = id;
    row.parentElement.insertBefore(el, row);
  }
  // the minutes in "Checked N minutes ago" change without rebuilding (a typed note survives)
  var key = html.replace(/Checked [^<]*/, '');
  if (el.dataset.key !== key) { el.dataset.key = key; el.innerHTML = html; }
  else {
    var span = el.querySelector('[data-calm-ago]');
    if (span) span.textContent = 'Checked ' + ago(+span.dataset.calmAgo);
  }
}

function applyVerdict(item, id, v) {
  var d = decide(item, v);
  var mode = d.muted ? (settings.appear === 'line' && opened[id] ? 'open' : settings.appear) : '';
  setMark(item, 'calmMute', mode === 'open' ? '' : mode);
  place(item, 'before', id, mode === 'line' ? mutedLine(d) : mode === 'open' ? openedBar(d) : '');
  place(item, 'after', id, mode === 'open' ? choices(id, v, d) : '');
  if (d.muted) countToday('m', id);
  setMark(item, 'calmAffect', settings.showWork ? v.affect : '');
  setMark(item, 'calmWhy', settings.showWork ? d.work : '');
  setMark(item, 'calmFlagged', settings.showWork && d.flagged ? '1' : '');
  if (v.claim && settings.checkClaims && !seenItems.has(item)) { seenItems.add(item); io.observe(item); }
  claimBlock(item, id);
}

function clearPost(item) {
  ['calmMute', 'calmAffect', 'calmWhy', 'calmFlagged'].forEach(function (k) { setMark(item, k, ''); });
}

var lastTheme = 0;
function runCALM() {
  if (!ready) return;
  var items = document.querySelectorAll(Site.postSelector);
  var mayQueue = Date.now() >= retryAt;
  if (items.length && Date.now() - lastTheme > 2000) { lastTheme = Date.now(); updateTheme(items[0]); }
  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    var id = Site.getId(item);
    if (!id) continue;
    var v = verdicts[id];
    if (v) {
      // every time: the site can re-render the post
      applyVerdict(item, id, v);
      continue;
    }
    clearPost(item);
    if (waiting[id] || declined[id] || !mayQueue) continue;
    var post = Site.extract(item);
    if (!post.text && !post.quoted && !post.images && !post.link) continue;   // nothing to read
    post.id = id;
    waiting[id] = true;
    queue.push(post);
  }
  sweep();
  scheduleFlush();
  checkVisible();
}

//////////////// The reader's clicks ////////////////
// The extension's elements sit inside the site's posts. Their clicks and keys are kept from the
// site (which would open the post or take a key as a shortcut) and handled here.
function postFor(el) {
  var holder = el.closest('[data-calm-for]');
  if (!holder) return null;
  var id = holder.dataset.calmFor;
  var item = holder.classList.contains('calm-claim') ? holder.closest(Site.postSelector)
    : holder.dataset.calmWhere === 'before' ? holder.nextElementSibling : holder.previousElementSibling;
  return { id: id, item: item };
}
function addTo(list, value) {
  var cur = (settings[list] || []).slice();
  if (cur.indexOf(value) === -1) cur.push(value);
  var data = {}; data[list] = cur;
  chrome.storage.local.set(data);
}

function act(target, e) {
  var el = target.closest('[data-calm-act]');
  if (!el) return;
  var p = postFor(el);
  if (!p) return;
  var id = p.id, v = verdicts[id];
  switch (el.dataset.calmAct) {
    case 'show': opened[id] = true; break;
    case 'hide': delete opened[id]; delete askTopic[id]; break;
    case 'unmute-tone': chrome.storage.local.set({ muteInflammatory: false }); delete opened[id]; break;
    case 'unmute-topic':
      if (v) chrome.storage.local.set({ topics: (settings.topics || []).filter(function (t) { return v.about.indexOf(t) === -1; }) });
      delete opened[id];
      break;
    case 'trust': if (p.item) addTo('trusted', Site.handle(p.item)); delete opened[id]; break;
    case 'ask-topic':
      if (e.target.closest('input')) return;
      askTopic[id] = !askTopic[id];
      runCALM();
      var input = document.querySelector('[data-calm-for="' + CSS.escape(id) + '"] [data-calm-input="topic"]');
      if (input) input.focus();
      return;
    case 'appear': chrome.storage.local.set({ appear: el.dataset.calmValue }); break;
    case 'claim': if (openClaim[id]) delete openClaim[id]; else openClaim[id] = true; break;
    case 'tell': telling[id] = 'open'; runCALM(); focusIn(id, 'tell'); return;
    case 'tell-cancel': delete telling[id]; break;
    case 'tell-send':
      var box = el.closest('.calm-claim').querySelector('[data-calm-input="tell"]');
      var note = box ? box.value.trim() : '';
      if (!note || !checks[id]) return;
      send({ type: 'feedback', id: checks[id].id, note: note }, function () {});
      telling[id] = 'sent';
      break;
    default: return;
  }
  runCALM();
}
function focusIn(id, name) {
  var input = document.querySelector('[data-calm-for="' + CSS.escape(id) + '"] [data-calm-input="' + name + '"]');
  if (input) input.focus();
}

['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'auxclick', 'dblclick'].forEach(function (type) {
  document.addEventListener(type, function (e) {
    var t = e.target;
    if (!(t instanceof Element) || !t.closest('.calm-ui')) return;
    e.stopPropagation();
    if (type === 'click') {
      var link = t.closest('a[href]');
      if (!link) e.preventDefault();
      act(t, e);
    }
  }, true);
});
['keydown', 'keyup', 'keypress', 'input', 'beforeinput', 'paste'].forEach(function (type) {
  document.addEventListener(type, function (e) {
    var t = e.target;
    if (!(t instanceof Element) || !t.closest('.calm-ui')) return;
    e.stopPropagation();
    if (type !== 'keydown') return;
    var field = t.dataset && t.dataset.calmInput;
    if (field === 'topic' && e.key === 'Enter') {
      var value = t.value.trim();
      if (value) {
        var p = postFor(t);
        addTo('topics', value);
        if (p) { delete askTopic[p.id]; delete opened[p.id]; }
      }
      e.preventDefault();
    } else if (field === 'topic' && e.key === 'Escape') {
      var q = postFor(t);
      if (q) delete askTopic[q.id];
      runCALM();
    } else if (!field && (e.key === 'Enter' || e.key === ' ') && t.closest('[data-calm-act]')) {
      e.preventDefault();
      act(t, e);
    }
  }, true);
});

// "Checked N minutes ago" keeps up while the panel is open
setInterval(function () { if (Object.keys(openClaim).length) runCALM(); }, 30000);
