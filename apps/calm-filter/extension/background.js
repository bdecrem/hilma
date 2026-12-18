// Talks to the scorer and the check server for the page and the popup.
// A page script cannot make these requests itself: the browser would block them.
importScripts('config.js');
try { importScripts('key.local.js'); } catch (e) {}

function call(base, path, method, body) {
  return fetch(base + path, {
    method: method,
    headers: { 'content-type': 'application/json', 'x-calm-key': CALM_KEY },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000)
  }).then(function (res) {
    if (!res.ok) {
      return res.text().then(function (text) {
        console.warn('[calm]', base + path, 'answered', res.status, text.slice(0, 300));
        throw new Error('answered ' + res.status);
      });
    }
    return res.json();
  });
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || !msg.type) return;
  if (!CALM_KEY) {
    sendResponse({ ok: false, error: 'no key: run scripts/calm-filter/setup.mjs' });
    return;
  }
  var job;
  if (msg.type === 'score') {
    job = call(CALM_BACKEND, '/api/calm/score', 'POST', { posts: msg.posts, topics: msg.topics || [] })
      .then(function (data) { return { verdicts: data.verdicts || [] }; });
  } else if (msg.type === 'check') {
    job = call(CALM_CHECK, '/check', 'POST', { claim: msg.claim, post: msg.post })
      .then(function (rec) { return { rec: rec }; });
  } else if (msg.type === 'checkGet') {
    job = call(CALM_CHECK, '/check/' + encodeURIComponent(msg.id), 'GET')
      .then(function (rec) { return { rec: rec }; });
  } else if (msg.type === 'feedback') {
    job = call(CALM_CHECK, '/feedback', 'POST', { id: msg.id, note: msg.note })
      .then(function () { return {}; });
  } else if (msg.type === 'health') {
    job = call(CALM_CHECK, '/health', 'GET')
      .then(function (data) { return { check: !!(data && data.ok) }; });
  } else {
    return;
  }
  job.then(function (out) {
    out.ok = true;
    sendResponse(out);
  }).catch(function (err) {
    sendResponse({ ok: false, error: String(err && err.message || err) });
  });
  return true;   // the answer comes later
});
