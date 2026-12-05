/* CASBS Quest accounts, in the browser (2026-11-12). Rides on the game through window.quest:
   - the title card asks for your first name and passcode before Start (your first passcode is
     your study number); once you're in, you start at your own door
   - quest.me is { character, name, study, role, passcodeIsDefault } or null, and a
     'semibart:user' event fires on window whenever it changes (it starts undefined: wait for it)
   - your own square in the dock at the bottom left (ticker.js) opens your menu, drawn here:
     sound, full screen, your passcode (a dot on the square until you've set your own four
     digits), sign out, and for admins the roster
   Server: src/lib/semibart (auth.ts, handlers.ts) behind /api/semibart/*. */
(function () {
  'use strict';
  const Q = window.quest;
  if (!Q) return;
  const API = '/api/semibart';
  const stage = document.getElementById('stage'), card = document.querySelector('#title .card'), startBtn = document.getElementById('startBtn');
  const css = document.createElement('style');
  css.textContent = `
  #title .card [hidden] { display: none !important; }
  .sb-form { display: grid; grid-template-columns: 1fr 0.7fr auto; gap: 1cqw; margin: 0 0 0.6cqw; }
  .sb-form input, .sb-pane input { font: inherit; font-size: max(16px, 2.6cqw); padding: 0.6cqw 1cqw; background: #000; color: #fff7e6; border: 0.3cqw solid #4a4436; outline: none; min-width: 0; }
  .sb-form input:focus, .sb-pane input:focus { border-color: var(--hot); }
  .sb-btn { background: var(--hot); color: #000; font-size: 2.6cqw; padding: 0.6cqw 2cqw; box-shadow: 0.4cqw 0.4cqw 0 #8a7a1e; letter-spacing: 0.06em; }
  .sb-btn:hover { background: #fff; }
  .sb-btn[disabled] { opacity: 0.5; cursor: default; }
  .sb-quiet { color: var(--cyan); font-size: 2.2cqw; }
  .sb-quiet:hover { color: var(--hot); }
  .sb-hint { margin: 0.4cqw 0 0; font-size: 2.1cqw; color: #c9c3b4; }
  .sb-err { margin: 0.4cqw 0 0; font-size: 2.2cqw; color: #ff7a5c; min-height: 2.6cqw; }
  .sb-who { margin: 0 0 0.4cqw; font-size: 2.6cqw; color: #fff7e6; }
  .sb-who b { color: var(--hot); font-weight: 400; }
  #sbMenu[hidden], .sb-veil[hidden] { display: none; }
  /* your menu opens upward from the dock at the bottom left (ticker.js) */
  #sbMenu { position: absolute; left: 0.8cqw; bottom: calc(max(32px, 3.6cqw) + 0.8cqw); z-index: 5; background: #0a0907; border: 0.3cqw solid var(--hot); display: flex; flex-direction: column; min-width: 24cqw; }
  #sbMenu .sb-me { margin: 0; padding: 0.7cqw 1.4cqw 0.6cqw; font-size: 2.1cqw; color: #c9c3b4; border-bottom: 0.2cqw solid #3a352a; }
  #sbMenu .sb-me b { color: var(--hot); font-weight: 400; }
  #sbMenu button { text-align: left; padding: 0.8cqw 1.4cqw; font-size: 2.4cqw; color: #fff7e6; }
  #sbMenu button:hover, #sbMenu button:focus-visible { background: #2a2620; color: var(--hot); outline: none; }
  .sb-veil { position: absolute; inset: 0; z-index: 6; display: grid; place-items: center; background: rgba(0, 0, 0, 0.45); }
  .sb-pane { width: 52cqw; max-height: 50cqw; overflow-y: auto; background: #12100c; color: #fff7e6; border: 0.5cqw solid var(--hot); box-shadow: 0 0 0 0.5cqw #000, 1.2cqw 1.2cqw 0 0.5cqw #000; padding: 2cqw 3cqw 2.2cqw; }
  .sb-pane h2 { margin: 0 0 1.2cqw; color: var(--hot); font-size: 4.4cqw; font-weight: 400; line-height: 1; }
  .sb-help p { margin: 0 0 0.9cqw; font-size: 2.1cqw; line-height: 1.2; }
  .sb-help p b { display: block; color: var(--hot); font-weight: 400; font-size: 2.5cqw; letter-spacing: 0.04em; }
  .sb-help + .sb-row { margin-top: 1.2cqw; }
  .sb-pane label { display: block; margin: 0.8cqw 0 0.3cqw; font-size: 2.2cqw; color: var(--choice); }
  .sb-pane input { width: 100%; letter-spacing: 0.3em; }
  .sb-pane input[type=email] { letter-spacing: 0.02em; }
  .sb-switch { display: inline-block; min-width: 9cqw; padding: 0.5cqw 1.4cqw; font-size: 2.4cqw; color: #8a826f; border: 0.3cqw solid #4a4436; background: #000; }
  .sb-switch[aria-pressed=true] { color: #000; background: var(--hot); border-color: var(--hot); }
  .sb-row { display: flex; gap: 1.6cqw; align-items: center; margin-top: 1.6cqw; }
  .sb-table { width: 100%; border-collapse: collapse; font-size: 2.1cqw; }
  .sb-table td { padding: 0.25cqw 0.6cqw; border-bottom: 0.15cqw solid #2c2820; }
  .sb-table td:last-child { text-align: right; }
  .sb-table .dim { color: #8a826f; }`;
  document.head.appendChild(css);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  async function call(path, opts) {
    const r = await fetch(API + path, Object.assign({ credentials: 'same-origin', headers: { 'content-type': 'application/json' } }, opts || {}));
    let body = {}; try { body = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(body.error || ('HTTP ' + r.status));
    return body;
  }
  function setUser(u) {
    Q.me = u;
    window.dispatchEvent(new CustomEvent('semibart:user', { detail: u }));
    paintCard();
  }
  window.SEMIBART_GATE = () => { if (Q.me) return true; const n = document.getElementById('sbName'); if (n) n.focus(); return false; };

  /* ---------- the title card: sign in, then Start ---------- */
  const dl = card.querySelector('dl'), box = document.createElement('div');
  box.id = 'sbSign'; card.insertBefore(box, startBtn);
  function paintCard() {
    const u = Q.me;
    if (u === undefined) { box.innerHTML = '<p class="sb-hint">One moment.</p>'; startBtn.hidden = true; return; }
    if (!u) {
      if (dl) dl.hidden = true; startBtn.hidden = true;
      box.innerHTML = `<form class="sb-form" autocomplete="on">
          <input id="sbName" name="username" autocomplete="username" placeholder="First name" aria-label="First name" spellcheck="false" autocapitalize="off">
          <input id="sbCode" name="password" type="password" inputmode="numeric" autocomplete="current-password" placeholder="Passcode" aria-label="Passcode">
          <button class="sb-btn" type="submit">Sign in</button>
        </form>
        <p class="sb-err" role="alert"></p>`;
      const f = box.querySelector('form'), err = box.querySelector('.sb-err');
      f.addEventListener('submit', async e => {
        e.preventDefault(); e.stopPropagation();
        const btn = f.querySelector('button'); btn.disabled = true; err.textContent = '';
        try {
          const r = await call('/login', { method: 'POST', body: JSON.stringify({ name: f.sbName.value, passcode: f.sbCode.value }) });
          atYourDoor(r.user); setUser(r.user); startBtn.focus({ preventScroll: true });
        } catch (x) { err.textContent = x.message; btn.disabled = false; f.sbCode.select(); }
      });
      box.querySelectorAll('input').forEach(i => i.addEventListener('click', e => e.stopPropagation()));
      setTimeout(() => { const n = document.getElementById('sbName'); if (n && !Q.S.started) n.focus({ preventScroll: true }); }, 50);
      return;
    }
    if (dl) dl.hidden = false; startBtn.hidden = false;
    box.innerHTML = `<p class="sb-who">Signed in as <b>${esc(u.name)}</b> · ${esc(Q.PlaceOf(u.study))} <button class="sb-quiet" type="button">Not you?</button></p>`;
    box.querySelector('button').addEventListener('click', e => { e.stopPropagation(); signOut(); });
  }
  // you start the afternoon at your own door
  function atYourDoor(u) {
    if (!u || Q.S.started) return;
    const h = Q.MAP.find(h => h.study && h.n === u.study);
    if (!h) return;
    const S = Q.S, MH = Q.world.height, FH = Q.gfx.FH;
    S.x = h.walk.x; S.y = h.walk.y; S.cam = Math.max(0, Math.min(MH - FH, S.y - 90)); S.camFree = false;
  }
  async function signOut() {
    try { await call('/logout', { method: 'POST' }); } catch (e) {}
    location.reload();
  }

  /* ---------- your menu: who you are, sound, full screen, passcode, sign out ----------
     Opened by the dock's own button (ticker.js); there is no other account control on screen. */
  const menu = document.createElement('div'); menu.id = 'sbMenu'; menu.hidden = true;
  stage.appendChild(menu);
  ['pointerdown', 'pointerup', 'click', 'contextmenu'].forEach(ev => menu.addEventListener(ev, e => e.stopPropagation()));
  function paintMenu() {
    const u = Q.me; menu.innerHTML = '';
    if (!u) return;
    const who = document.createElement('p'); who.className = 'sb-me';
    const b = document.createElement('b'); b.textContent = u.name; who.appendChild(b); who.appendChild(document.createTextNode(' · ' + Q.PlaceOf(u.study)));
    menu.appendChild(who);
    const item = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', e => { e.stopPropagation(); closeMenu(); fn(); }); menu.appendChild(b); };
    item(Q.isMuted() ? 'Sound: off' : 'Sound: on', () => Q.setMute(!Q.isMuted()));
    if (document.documentElement.requestFullscreen) item(document.fullscreenElement ? 'Leave full screen' : 'Full screen', () => Q.fullscreen());   // an iPhone has none
    item('Help', openHelp);
    item(u.passcodeIsDefault ? 'Set your own passcode' : 'Change passcode', openPasscode);
    item(u.notify && u.notify.on ? 'Notifications: on' : 'Notifications', openNotify);
    if (u.role === 'admin') item('Everyone (admin)', openAdmin);
    item('Sign out', signOut);
  }
  function closeMenu() { if (menu.hidden) return; menu.hidden = true; const cv = document.getElementById('cv'); cv.focus && cv.focus(); }
  function toggleMenu() { if (!menu.hidden) { closeMenu(); return; } paintMenu(); menu.hidden = !Q.me; const first = menu.querySelector('button'); if (first) first.focus({ preventScroll: true }); }
  document.addEventListener('click', closeMenu);
  Q.hooks.keyBlock.push(e => { if (menu.hidden) return false; if (e.key === 'Escape') closeMenu(); return e.key === 'Escape'; });

  /* ---------- panes: passcode, admin ---------- */
  let pane = null;
  function openPane(html, wire) {
    closePane();
    pane = document.createElement('div'); pane.className = 'sb-veil';
    pane.innerHTML = `<div class="sb-pane" role="dialog" aria-modal="true">${html}</div>`;
    pane.addEventListener('click', e => { e.stopPropagation(); if (e.target === pane) closePane(); });
    stage.appendChild(pane); wire(pane.firstChild);
  }
  function closePane() { if (pane) { pane.remove(); pane = null; } }
  Q.hooks.keyBlock.push(e => { if (!pane) return false; if (e.key === 'Escape') closePane(); return true; });

  // The one place the game explains itself, and only when asked (VOICE.md).
  function openHelp() {
    const finger = window.matchMedia('(pointer: coarse)').matches;
    openPane(`<h2>Things to do</h2>
      <div class="sb-help">
        <p><b>Talk to your ghosts</b>The card on your door lists everyone who had your study. Pick five and really talk with each. They write your book. Spend the rest of the year on Candy Crush.</p>
        <p><b>Leave notes</b>Every desk has a pad and a pen. ${finger ? 'Tap' : 'Click'} it in someone's study.</p>
        <p><b>Start a flame war</b>Grab the question mic at the seminar. Say anything. It needs very little help.</p>
        <p><b>Redecorate</b>The spark on your door frame is Claude. Ask it to change your study, or what you say.</p>
        ${finger ? '<p><b>Look around</b>Drag to see the rest of the room. Pinch for all of it at once. Press and hold a thing to look at it.</p>' : ''}
      </div>
      <div class="sb-row"><button class="sb-btn" type="button">Back to work</button></div>`, el => {
      el.style.width = '62cqw'; const b = el.querySelector('button'); b.addEventListener('click', closePane); b.focus({ preventScroll: true });
    });
  }

  function openPasscode() {
    const u = Q.me; if (!u) return;
    // a live ghost that came in by its link has no passcode yet: no current one, and its sign-in name shown
    const fresh = u.kind === 'ghost' && u.passcodeIsDefault;
    openPane(`<h2>Your passcode</h2>
      <form>
        ${fresh ? `<p class="sb-hint">You are the ghost of ${esc(u.name)} now. Next time, sign in as <b style="color: var(--hot); font-weight: 400">${esc(u.character)}</b> with four digits of your choosing.</p><input id="sbCur" type="hidden" value="">` : `<label for="sbCur">${u.passcodeIsDefault ? (/^\d+$/.test(u.study) ? 'Current passcode (your study number)' : 'Current passcode (000)') : 'Current passcode'}</label>
        <input id="sbCur" type="password" inputmode="numeric" autocomplete="current-password">`}
        <label for="sbNew">New passcode, four digits</label>
        <input id="sbNew" type="password" inputmode="numeric" autocomplete="new-password" maxlength="4" pattern="[0-9]{4}">
        <label for="sbNew2">Again</label>
        <input id="sbNew2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="4">
        <p class="sb-err" role="alert"></p>
        <div class="sb-row"><button class="sb-btn" type="submit">Save</button><button class="sb-quiet" type="button">Cancel</button></div>
      </form>`, el => {
      const f = el.querySelector('form'), err = el.querySelector('.sb-err');
      el.querySelector('.sb-quiet').addEventListener('click', closePane);
      setTimeout(() => (fresh ? f.sbNew : f.sbCur).focus(), 30);
      f.addEventListener('submit', async e => {
        e.preventDefault();
        if (!/^\d{4}$/.test(f.sbNew.value)) { err.textContent = 'Four digits, please.'; return; }
        if (f.sbNew.value !== f.sbNew2.value) { err.textContent = "Those two don't match."; return; }
        try {
          const r = await call('/passcode', { method: 'POST', body: JSON.stringify({ current: f.sbCur.value, next: f.sbNew.value }) });
          closePane(); Q.me = r.user; window.dispatchEvent(new CustomEvent('semibart:user', { detail: r.user }));
          if (Q.S.started) Q.say('you', 'New passcode. Better not write it on a sticky note.');
        } catch (x) { err.textContent = x.message; }
      });
    });
  }
  // An email when someone leaves you a note (for an admin, also one for everything anyone does).
  // Off until there is an address; saving an address turns it on. src/lib/semibart/notify.ts.
  function openNotify() {
    const u = Q.me; if (!u) return;
    const n = u.notify || { email: null, on: false };
    openPane(`<h2>Notifications</h2>
      <p class="sb-hint">An email when someone leaves a note on your desk.${u.role === 'admin' ? ' And one for every sign-in and everything anyone does.' : ''} And, if you like, news of what is new in the game. Nobody else sees the address.</p>
      <form>
        <label for="sbMail">Email</label>
        <input id="sbMail" type="email" autocomplete="email" spellcheck="false" autocapitalize="off" value="${esc(n.email || '')}">
        <div class="sb-row"><button class="sb-switch" data-sw="on" type="button" aria-pressed="${n.on ? 'true' : 'false'}" aria-label="Notes on my desk, on or off">${n.on ? 'On' : 'Off'}</button><span class="sb-hint">Notes on my desk</span></div>
        <div class="sb-row"><button class="sb-switch" data-sw="news" type="button" aria-pressed="${n.news ? 'true' : 'false'}" aria-label="News about new features, on or off">${n.news ? 'On' : 'Off'}</button><span class="sb-hint">News about new features, now and then</span></div>
        <p class="sb-err" role="alert"></p>
        <div class="sb-row"><button class="sb-btn" type="submit">Save</button><button class="sb-quiet" type="button" data-close>Cancel</button></div>
      </form>`, el => {
      const f = el.querySelector('form'), err = el.querySelector('.sb-err'), sw = el.querySelector('[data-sw="on"]'), sw2 = el.querySelector('[data-sw="news"]');
      let on = !!n.on, touched = false, news = !!n.news;
      const paint = () => { sw.setAttribute('aria-pressed', on ? 'true' : 'false'); sw.textContent = on ? 'On' : 'Off'; sw2.setAttribute('aria-pressed', news ? 'true' : 'false'); sw2.textContent = news ? 'On' : 'Off'; };
      sw.addEventListener('click', () => { on = !on; touched = true; paint(); });
      sw2.addEventListener('click', () => { news = !news; paint(); });
      el.querySelector('[data-close]').addEventListener('click', closePane);
      setTimeout(() => f.sbMail.focus(), 30);
      f.addEventListener('submit', async e => {
        e.preventDefault(); err.textContent = '';
        const email = f.sbMail.value.trim();
        if (!email && ((on && touched) || news)) { err.textContent = 'An address first.'; return; }
        // a new address turns it on, unless the switch was just put to off
        const body = { email, on: email && email !== (n.email || '') && !touched ? true : on, news };
        try {
          const r = await call('/notify', { method: 'POST', body: JSON.stringify(body) });
          closePane(); Q.me = Object.assign({}, u, { notify: r.notify }); window.dispatchEvent(new CustomEvent('semibart:user', { detail: Q.me }));
          if (Q.S.started) Q.say('you', r.notify.on ? 'Notes will find me now. Even at lunch.' : 'No emails. Peace and quiet.');
        } catch (x) { err.textContent = x.message; }
      });
    });
  }
  async function openAdmin() {
    let users = [];
    try { users = (await call('/admin/users')).users; } catch (x) { return; }
    const rows = users.map(u => `<tr><td>${esc(u.name)}</td><td class="dim">${esc(u.study)}</td><td class="dim">${u.lastSeen ? new Date(u.lastSeen).toLocaleDateString() : 'never'}</td><td class="dim">${u.passcodeIsDefault ? 'study no.' : 'own code'}${u.locked ? ' · locked' : ''}</td><td>${u.passcodeIsDefault && !u.locked ? '' : `<button class="sb-quiet" data-c="${esc(u.character)}" type="button">reset</button>`}</td></tr>`).join('');
    openPane(`<h2>Everyone</h2><p class="sb-hint">${users.filter(u => u.lastSeen).length} of ${users.length} have signed in. Reset puts a passcode back to the study number.</p>
      <table class="sb-table">${rows}</table><div class="sb-row"><button class="sb-quiet" type="button" data-close>Close</button></div>`, el => {
      el.querySelector('[data-close]').addEventListener('click', closePane);
      el.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', async () => {
        b.disabled = true;
        try { await call('/admin/reset', { method: 'POST', body: JSON.stringify({ character: b.dataset.c }) }); b.textContent = 'done'; } catch (x) { b.textContent = x.message; }
      }));
    });
  }

  /* ---------- go ---------- */
  paintCard();
  // An invite link for a live ghost (https://casbs.quest/?ghost=<token>, live-ghosts.ts): sign in as the
  // ghost at once, start in its old study beside its board, and ask for a passcode while it has none.
  const inviteToken = new URLSearchParams(location.search).get('ghost');
  if (inviteToken) {
    history.replaceState(null, '', location.pathname + location.hash);
    call('/invite', { method: 'POST', body: JSON.stringify({ token: inviteToken }) })
      .then(r => { setUser(r.user); inGhostStudy(r.user); if (r.user.passcodeIsDefault) setTimeout(openPasscode, 900); })
      .catch(x => call('/me').then(r => { setUser(r.user); const e = document.createElement('p'); e.className = 'sb-err'; e.textContent = x.message; box.appendChild(e); }).catch(() => setUser(null)));
  } else call('/me').then(r => { atYourDoor(r.user); setUser(r.user); if (r.user) startBtn.focus({ preventScroll: true }); })
    .catch(() => { setUser(null); });
  function inGhostStudy(u) {
    const room = u.study === '16' ? 'bart' : Object.keys(Q.PEOPLE).find(k => String(Q.PEOPLE[k].n) === u.study);
    atYourDoor(u);
    if (!Q.S.started) startBtn.click();
    if (!room) return;
    setTimeout(() => { const S = Q.S; S.scene = 'room'; S.room = room; S.x = 150; S.y = 134; S.face = -1; S.path = []; }, 400);
  }
  window.semibartAccounts = { call, openHelp, openPasscode, signOut, toggleMenu, closeMenu, menuOpen: () => !menu.hidden };
})();
