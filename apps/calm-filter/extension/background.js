// Sends batches of posts from the page to the scorer and hands back its verdicts.
// The page cannot make this request itself: the browser would block it.
importScripts('config.js');
try { importScripts('key.local.js'); } catch (e) {}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || msg.type !== 'score') return;
  if (!CALM_KEY) {
    sendResponse({ ok: false, error: 'no key: run scripts/calm-filter/setup.mjs' });
    return;
  }
  fetch(CALM_BACKEND + '/api/calm/score', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-calm-key': CALM_KEY },
    body: JSON.stringify({ posts: msg.posts, topics: msg.topics || [] })
  }).then(function (res) {
    if (!res.ok) {
      return res.text().then(function (body) {
        console.warn('[calm] scorer answered', res.status, body.slice(0, 300), 'for', msg.posts.length, 'posts');
        throw new Error('the scorer answered ' + res.status);
      });
    }
    return res.json();
  }).then(function (data) {
    sendResponse({ ok: true, verdicts: data.verdicts || [] });
  }).catch(function (err) {
    sendResponse({ ok: false, error: String(err && err.message || err) });
  });
  return true;   // the answer comes later
});
