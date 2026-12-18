// Where posts are sent to be read (the scorer) and where news claims are checked (the check
// server). key.local.js (not in the repo, written by scripts/calm-filter/setup.mjs) holds the
// key and can point either one somewhere else for a test.
var CALM_BACKEND = 'https://ola.cx';
var CALM_CHECK = 'https://calm-mini.tunn3l.sh';
var CALM_KEY = '';
