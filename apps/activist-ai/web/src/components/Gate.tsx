// The way in: who is signed in decides what this tab shows.
//   - signed out: the sign-in screen (look A, after the mock in 7-letter-and-desk/b2: the room,
//     the brushed "Ola," greeting, the study at night): a name and a password, nothing else
//     (2026-11-17: "normal login with an optional passkey"); a quiet "Use a passkey instead" only
//     in a browser that has used a passkey for Ola before. From an invitation link
//     (#/invite/<token>), the same screen choosing a password; from the admin's link
//     (#/reset/<token>), choosing a new password. Passkeys are added in Your account only.
//   - #/device?…: the Ola app on a Mac asks to sign in; signed in, the person says yes or not now.
//   - #/account: the person's own account (password, passkeys, the switch, their Macs).
//   - signed in, no workspace in the address: the person's projects (one opens directly, unless the
//     address is #/projects: "Your projects" in a project always shows the list; admins make one there).
//   - signed in, a workspace in the address that is theirs: the app.
// WebAuthn options are fetched before the link is pressed, so the browser's passkey prompt runs
// straight from the click (Safari requires that); the passkey after a right password is its own click.
// Nothing asks the browser for a passkey on page load.
import { createResource, createSignal, For, Match, onCleanup, Show, Switch } from 'solid-js'
import { account, desk, DeskError, passkeys, passkeyUsedHere, projectsApi, setCsrf, setMaxUpload, workspace, type AccountInfo, type Prepared } from '../lib/api.ts'
import type { Me, Problem } from '../lib/types.ts'
import { App } from '../App.tsx'
import { AdminBody } from './Admin.tsx'
import { Icon, Wordmark } from './Icon.tsx'
import { appearance, setAppearance, type Appearance } from '../lib/appearance.ts'

const LOOKS: [Appearance, string][] = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['device', 'Match this device'],
]
import { DeviceSignIn, deviceRequestOf, YourDevices } from './Device.tsx'

const inviteOf = () => /^#\/invite\/([A-Za-z0-9_-]{20,100})$/.exec(location.hash)?.[1] ?? null
const resetOf = () => /^#\/reset\/([A-Za-z0-9_-]{20,100})$/.exec(location.hash)?.[1] ?? null
const accountOf = () => location.hash === '#/account'
const day = (iso: string) => {
  const d = new Date(iso)
  return d.toLocaleDateString('en-US', d.getFullYear() === new Date().getFullYear() ? { month: 'long', day: 'numeric' } : { month: 'long', day: 'numeric', year: 'numeric' })
}
const problemOf = (e: unknown, fallback: string): Problem => (e instanceof DeskError ? e.problem : { text: fallback, detail: String(e) })

export function Gate() {
  const [hash, setHash] = createSignal(location.hash)
  const onHash = () => setHash(location.hash)
  window.addEventListener('hashchange', onHash)
  onCleanup(() => window.removeEventListener('hashchange', onHash))
  const [me, { refetch }] = createResource(async (): Promise<Me | null> => {
    try {
      const m = await desk.me()
      setCsrf(m.csrf)
      setMaxUpload(m.policy?.maxUpload)
      // One project and none named in the address: open it, in place (no reload).
      if (!workspace() && m.workspaces.length === 1 && !deviceRequestOf(location.hash) && !accountOf() && location.hash !== '#/projects') history.replaceState(null, '', `?w=${encodeURIComponent(m.workspaces[0].slug)}${location.hash || '#/'}`)
      return m
    } catch (e) {
      if (e instanceof DeskError && e.status === 401) return null
      throw e
    }
  })
  const signedIn = async () => {
    // A fresh session: drop the invitation or link from the address, then load who we are.
    if (inviteOf() || resetOf()) history.replaceState(null, '', `${location.pathname}${location.search}#/`)
    setHash(location.hash)
    await refetch()
  }
  const signOut = async () => {
    try {
      await desk.signOut()
    } finally {
      location.replace('/')
    }
  }
  const onSignedOut = () => me() && void refetch()
  window.addEventListener('ola:signed-out', onSignedOut)
  onCleanup(() => window.removeEventListener('ola:signed-out', onSignedOut))
  const current = () => me()?.workspaces.find((w) => w.slug === workspace())
  // An app on another computer asking to sign in (#/device?…): after the person's own sign-in (Device.tsx).
  const deviceAsk = () => (hash(), deviceRequestOf(location.hash))

  return (
    <Switch fallback={<Room><p class="gate-lede">Opening…</p></Room>}>
      <Match when={(hash(), resetOf())}>
        <ResetPassword token={resetOf()!} onSignedIn={signedIn} />
      </Match>
      <Match when={me.error}>
        <Room>
          <GateProblem problem={me.error instanceof DeskError ? me.error.problem : { text: 'Ola’s computer did not answer. Check your connection and reload.', detail: String(me.error) }} />
        </Room>
      </Match>
      <Match when={me() === null}>
        <SignIn invite={inviteOf()} device={deviceAsk()} onSignedIn={signedIn} />
      </Match>
      <Match when={me() && deviceAsk()}>
        <Room>
          <DeviceSignIn request={deviceAsk()!} me={me()!} onDone={() => (location.hash = '#/')} />
        </Room>
      </Match>
      <Match when={me() && hash() === '#/admin' && me()!.person.admin}>
        <Room
          light
          wide
          bar={
            <a class="ghost-button quiet" href="/#/projects">
              Your projects
            </a>
          }
        >
          <AdminBody />
        </Room>
      </Match>
      <Match when={me() && hash() === '#/account'}>
        <AccountView me={me()!} onSignOut={signOut} />
      </Match>
      <Match when={me() && current()}>
        <Notices notices={me()!.notices} />
        <App me={me()!} role={current()!.role} onSignOut={signOut} />
      </Match>
      <Match when={me()}>
        <Notices notices={me()!.notices} />
        <Projects
          me={me()!}
          unknown={!!workspace()}
          onSignOut={signOut}
          onChanged={() => {
            // The list stays on screen after a rename or a delete: with one project left, reading who
            // we are again would open that project by itself (first live try of OLA-597).
            if (location.hash !== '#/projects') history.replaceState(null, '', `${location.pathname}${location.search}#/projects`)
            void refetch()
          }}
        />
      </Match>
    </Switch>
  )
}

/** What the front desk says the person must hear once (a passkey added for another device). */
function Notices(props: { notices?: Me['notices'] }) {
  const [shown, setShown] = createSignal(props.notices ?? [])
  return (
    <Show when={shown().length}>
      <div class="notice-bar" role="alert">
        <For each={shown()}>{(n) => <p>{n.text}</p>}</For>
        <button type="button" class="ghost-button" onClick={() => setShown([])}>
          I have read this
        </button>
      </div>
    </Show>
  )
}

// The sign-in and setup pages are the door: the blue room, as on ola.cx. The pages after it (your
// projects, your account) are the desk in daylight, like the app (light).
// A light page has the app's top bar (the wordmark, then its quiet buttons) and no footer.
function Room(props: { children: any; wide?: boolean; light?: boolean; bar?: any }) {
  return (
    <div class="gate" classList={{ daylight: props.light }}>
      <Show when={props.light}>
        <header class="topbar">
          <a class="brand" href="/#/projects" aria-label="Ola, your projects">
            <Wordmark />
          </a>
          <div class="topbar-right">{props.bar}</div>
        </header>
      </Show>
      <main class="gate-main" classList={{ wide: props.wide }} id="main">
        {props.children}
      </main>
      <Show when={!props.light}>
        <footer class="gate-foot">
          <img src="/favicon.svg" alt="" width="28" height="28" />
          <span>A private AI agent for activists and academics.</span>
        </footer>
      </Show>
    </div>
  )
}

function GateProblem(props: { problem: Problem }) {
  return (
    <div class="gate-problem" role="alert">
      <span class="mark-dot" aria-hidden="true" />
      <p>{props.problem.text}</p>
    </div>
  )
}

/** The letter on the left and the study on the right: every screen before the app. */
function Letter(props: { name?: string; children: any }) {
  return (
    <Room wide>
      <div class="gate-grid">
        <section class="gate-letter" aria-labelledby="gate-title">
          <h1 id="gate-title" class="gate-hello">
            <img class="gate-word" src="/wordmark.svg" alt="Ola," width="215" height="125" />
            <Show when={props.name}>
              <span class="gate-name">{props.name}.</span>
            </Show>
          </h1>
          {props.children}
        </section>
        <figure class="gate-art">
          <img src="/desk.svg" alt="The study at night: a desk with Ola’s computer under a lamp, a plant, books, and a window over the rooftops." />
          <figcaption>Our datacenter.</figcaption>
        </figure>
      </div>
    </Room>
  )
}

/** A password field with a Show button (no "type it twice": the person can look instead). */
function PasswordField(props: { label: string; value: string; onInput: (v: string) => void; autocomplete: 'current-password' | 'new-password'; id: string; hint?: string; paper?: boolean }) {
  const [shown, setShown] = createSignal(false)
  return (
    <div class="gate-field" classList={{ 'on-paper': props.paper }}>
      <label for={props.id}>{props.label}</label>
      <div class="gate-input-row">
        <input id={props.id} type={shown() ? 'text' : 'password'} autocomplete={props.autocomplete} autocapitalize="none" spellcheck={false} value={props.value} onInput={(e) => props.onInput(e.currentTarget.value)} aria-describedby={props.hint ? `${props.id}-hint` : undefined} />
        <button type="button" class="gate-show" aria-pressed={shown()} aria-controls={props.id} onClick={() => setShown(!shown())}>
          {shown() ? 'Hide' : 'Show'}
        </button>
      </div>
      <Show when={props.hint}>
        <p id={`${props.id}-hint`} class="gate-hint">
          {props.hint}
        </p>
      </Show>
    </div>
  )
}

/** Checks that the browser kept the session cookie; says so plainly if it did not. */
async function cookieKept(setProblem: (p: Problem) => void): Promise<boolean> {
  try {
    await desk.me()
    return true
  } catch (e) {
    if (e instanceof DeskError && e.status === 401) {
      setProblem({ text: 'Ola let you in, but this browser did not keep the sign-in: the next page arrived signed out. Private windows and blocked cookies do this. Try again in a normal window, or tell Bart.', detail: 'signed in, then 401 from /api/me: the session cookie was not stored or not sent' })
      return false
    }
    return true
  }
}

function SignIn(props: { invite: string | null; device?: ReturnType<typeof deviceRequestOf>; onSignedIn: () => void }) {
  const [problem, setProblem] = createSignal<Problem | null>(null)
  const [busy, setBusy] = createSignal(false)
  const [handle, setHandle] = createSignal('')
  const [password, setPassword] = createSignal('')
  // After a right password, for a person who asks for their passkey too: their passkey, by a click.
  const [step, setStep] = createSignal<Prepared | null>(null)
  // An invitation: whose it is (the greeting, the rule, the name to sign in with) and its kind. A
  // first invitation is answered with a password only; a `device` one (one more passkey, made only
  // by an explicit admin action) is the one page that makes a passkey.
  const [invite] = createResource(
    () => props.invite,
    async (t) => {
      try {
        return await account.inviteInfo(t)
      } catch (e) {
        setProblem(problemOf(e, 'Ola’s computer did not answer. Reload to try again.'))
        return null
      }
    },
  )
  const forDevice = () => invite()?.kind === 'device'
  // "Use a passkey instead" exists only for a browser that has used a passkey for Ola before, and
  // only as a quiet link: never a button, never a prompt on load (no conditional WebAuthn UI). Its
  // ceremony is fetched ahead, so the passkey prompt runs straight from the click (Safari requires it).
  const quiet = !props.invite && passkeyUsedHere()
  const [prepared, { refetch }] = createResource(
    () => (quiet ? 'login' : forDevice() ? props.invite : null),
    async (k) => {
      try {
        return k === 'login' ? await passkeys.prepareSignIn() : await passkeys.prepareRegister(k)
      } catch (e) {
        if (k !== 'login') setProblem(problemOf(e, 'Ola’s computer did not answer. Reload to try again.'))
        return null
      }
    },
  )
  const timer = setInterval(() => !busy() && (quiet || forDevice()) && void refetch(), 4 * 60_000)
  onCleanup(() => clearInterval(timer))

  const finish = async () => {
    if (!(await cookieKept(setProblem))) return
    props.onSignedIn()
  }
  const withPasskey = async (p: Prepared | null | undefined, register: boolean) => {
    if (!p || busy()) return
    setProblem(null)
    setBusy(true)
    try {
      await (register ? passkeys.finishRegister(p) : passkeys.finishSignIn(p))
      setStep(null)
      await finish()
    } catch (e) {
      setProblem(problemOf(e, 'Your passkey could not be used just now.'))
      if (p === prepared()) void refetch() // a ceremony is good once, right or wrong
      setStep(null)
    } finally {
      setBusy(false)
    }
  }
  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy()) return
    setProblem(null)
    if (!props.invite && !handle().trim()) return setProblem({ text: 'Type your name.', detail: null })
    if (!password()) return setProblem({ text: props.invite ? 'Choose a password.' : 'Type your password.', detail: null })
    setBusy(true)
    try {
      if (props.invite) {
        await account.invitePassword(props.invite, password())
        await finish()
      } else {
        const next = await account.signIn(handle().trim(), password())
        if (next) setStep(next)
        else await finish()
      }
    } catch (e) {
      setProblem(problemOf(e, 'Ola’s computer did not answer. Check your connection and try again.'))
    } finally {
      setBusy(false)
    }
  }
  // "Ola, Maria.": the greeting ends the sentence, so a name that ends in a period keeps just one.
  const name = () => invite()?.name?.replace(/\.+$/, '')
  const inviteHandle = () => invite()?.handle

  return (
    <Letter name={props.invite ? name() : undefined}>
      <p class="gate-lede">
        {props.invite
          ? forDevice()
            ? 'This link adds a passkey for this device to your account.'
            : 'Bart invited you to Ola. Choose a password, and you are in.'
          : props.device && props.device !== 'bad'
            ? `Sign in here first. Then you can let Ola on ${props.device.name} in.`
            : 'Sign in to Ola'}
      </p>
      <Show when={problem()}>{(p) => <GateProblem problem={p()} />}</Show>
      <Switch>
        <Match when={step()}>
          <div class="gate-step">
            <p class="gate-how">Your account asks for your passkey too. Use it now to finish signing in.</p>
            <button type="button" class="paper-button" onClick={() => withPasskey(step(), false)} disabled={busy()}>
              {busy() ? 'Waiting for your passkey…' : 'Use my passkey'}
            </button>
          </div>
        </Match>
        <Match when={props.invite && forDevice()}>
          <div class="gate-step">
            <button type="button" class="paper-button" onClick={() => withPasskey(prepared(), true)} disabled={busy() || !prepared()}>
              {busy() ? 'Waiting for your passkey…' : 'Make my passkey'}
            </button>
            <p class="gate-how">This link works once.</p>
          </div>
        </Match>
        <Match when={props.invite && !invite()}>{null}</Match>
        <Match when={true}>
          <form class="gate-form" onSubmit={submit} novalidate>
            <Show
              when={!props.invite}
              fallback={
                // For password managers: the name this password goes with.
                <input type="text" name="username" autocomplete="username" value={inviteHandle() ?? ''} hidden readOnly />
              }
            >
              <div class="gate-field">
                <label for="gate-handle">Your name for Ola</label>
                <input id="gate-handle" name="username" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck={false} value={handle()} onInput={(e) => setHandle(e.currentTarget.value)} />
              </div>
            </Show>
            <PasswordField
              id="gate-password"
              label={props.invite ? 'Choose a password' : 'Password'}
              autocomplete={props.invite ? 'new-password' : 'current-password'}
              value={password()}
              onInput={setPassword}
              hint={props.invite ? `At least ${invite()?.min ?? 8} characters.${inviteHandle() ? ` You sign in as ${inviteHandle()}.` : ''}` : undefined}
            />
            <button type="submit" class="paper-button" disabled={busy()}>
              {busy() ? (props.invite ? 'Making your account…' : 'Signing in…') : props.invite ? 'Make my account' : 'Sign in'}
            </button>
            <Show when={!props.invite}>
              <Show when={quiet}>
                <button type="button" class="gate-link" onClick={() => withPasskey(prepared(), false)} disabled={busy() || !prepared()}>
                  Use a passkey instead
                </button>
              </Show>
              <p class="gate-how">Forgot your password? Ask Bart for a link to choose a new one.</p>
            </Show>
          </form>
        </Match>
      </Switch>
    </Letter>
  )
}

/** The admin's one-time link: choose a (new) password, and you are in. */
function ResetPassword(props: { token: string; onSignedIn: () => void }) {
  const [problem, setProblem] = createSignal<Problem | null>(null)
  const [busy, setBusy] = createSignal(false)
  const [password, setPassword] = createSignal('')
  const [info] = createResource(async () => {
    try {
      return await account.resetInfo(props.token)
    } catch (e) {
      setProblem(problemOf(e, 'Ola’s computer did not answer. Reload to try again.'))
      return null
    }
  })
  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy() || !info()) return
    setProblem(null)
    if (!password()) return setProblem({ text: 'Choose a password.', detail: null })
    setBusy(true)
    try {
      await account.reset(props.token, password())
      if (await cookieKept(setProblem)) props.onSignedIn()
    } catch (err) {
      setProblem(problemOf(err, 'Ola’s computer did not answer. Check your connection and try again.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Letter name={info()?.name.replace(/\.+$/, '')}>
      <p class="gate-lede">{info()?.hasPassword ? 'Choose a new password for Ola.' : 'Choose a password for Ola.'}</p>
      <Show when={problem()}>{(p) => <GateProblem problem={p()} />}</Show>
      <Show when={info()}>
        {(i) => (
          <form class="gate-form" onSubmit={submit} novalidate>
            <input type="text" name="username" autocomplete="username" value={i().handle} hidden readOnly />
            <PasswordField id="reset-password" label={i().hasPassword ? 'New password' : 'Choose a password'} autocomplete="new-password" value={password()} onInput={setPassword} hint={`At least ${i().min} characters. You sign in as ${i().handle}.`} />
            <button type="submit" class="paper-button" disabled={busy()}>
              {busy() ? 'Saving…' : 'Save my password'}
            </button>
            <Show when={i().hasPassword}>
              <p class="gate-how">Saving signs you out everywhere else, the Ola app on your Macs too.</p>
            </Show>
          </form>
        )}
      </Show>
    </Letter>
  )
}

/** The person's own account: password, passkeys, the switch, their Macs, sign out everywhere. */
function AccountView(props: { me: Me; onSignOut: () => void }) {
  const [look, setLook] = createSignal<Appearance>(appearance())
  const [info, { refetch }] = createResource(() => account.get())
  const [said, setSaid] = createSignal<{ text: string; bad?: boolean } | null>(null)
  const [busy, setBusy] = createSignal(false)
  const [current, setCurrent] = createSignal('')
  const [next, setNext] = createSignal('')
  const back = () => `${location.pathname}${location.search}#/`
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    if (busy()) return false
    setBusy(true)
    setSaid(null)
    try {
      await fn()
      setSaid({ text: ok })
      await refetch()
      return true
    } catch (e) {
      setSaid({ text: problemOf(e, 'Ola’s computer could not do that just now. Nothing was changed.').text, bad: true })
      return false
    } finally {
      setBusy(false)
    }
  }
  const savePassword = async (e: Event, a: AccountInfo) => {
    e.preventDefault()
    if ((await act(() => account.setPassword(current(), next()), a.hasPassword ? 'Your password is changed. Every other sign-in was ended, the Ola app on your Macs too.' : 'Your password is saved.')) === true) {
      setCurrent('')
      setNext('')
    }
  }
  return (
    <Room
      light
      bar={
        <>
          <a class="ghost-button quiet" href={back()}>
            Back to your projects
          </a>
        </>
      }
    >
      <div class="gate-head">
        <h1 class="gate-title">Your account</h1>
      </div>
      <p class="gate-lede account-who">
        You sign in as <strong>{props.me.person.handle}</strong>.
      </p>
      <Show when={said()}>{(s) => (s().bad ? <GateProblem problem={{ text: s().text, detail: null }} /> : <p class="account-said" role="status">{s().text}</p>)}</Show>
      <Show when={info()} fallback={<p class="gate-lede">{info.error ? 'Ola’s computer did not answer. Reload to try again.' : 'Opening…'}</p>}>
        {(a) => (
          <div class="account-cards">
            <section class="account-card" aria-labelledby="acct-password">
              <h2 id="acct-password">Password</h2>
              <p class="account-note">{a().hasPassword ? `Set on ${day(a().passwordSetAt!)}.` : 'You have no password yet. Choose one.'}</p>
              <Show when={!a().hasPassword && !a().fresh}>
                <p class="account-note">For your safety, sign out and sign in again, then choose a password within 15 minutes.</p>
              </Show>
              <form class="account-form" onSubmit={(e) => savePassword(e, a())} novalidate>
                <input type="text" name="username" autocomplete="username" value={props.me.person.handle} hidden readOnly />
                <Show when={a().hasPassword}>
                  <PasswordField paper id="acct-current" label="Current password" autocomplete="current-password" value={current()} onInput={setCurrent} />
                </Show>
                <PasswordField paper id="acct-new" label={a().hasPassword ? 'New password' : 'Choose a password'} autocomplete="new-password" value={next()} onInput={setNext} hint={`At least ${a().minLength} characters.`} />
                <div>
                  <button type="submit" class="primary-button ghost-button" disabled={busy() || !next()}>
                    {a().hasPassword ? 'Change my password' : 'Save my password'}
                  </button>
                </div>
              </form>
            </section>

            <section class="account-card" aria-labelledby="acct-passkeys">
              <h2 id="acct-passkeys">Passkeys</h2>
              <p class="account-note">Optional. A passkey lets this device sign you in with Face ID, Touch ID or its PIN instead of your password.</p>
              <Show when={a().passkeys.length}>
                <ul class="account-list">
                  <For each={a().passkeys}>{(k) => <li>A passkey added {day(k.added)}{k.lastUsed ? `, last used ${day(k.lastUsed)}` : ''}</li>}</For>
                </ul>
              </Show>
              <div class="account-row">
                <button type="button" class="ghost-button on-paper" disabled={busy() || (a().hasPassword && !current())} onClick={() => act(() => account.addPasskey(current()), 'Your passkey is added. Your other devices will be told once.')}>
                  Add a passkey
                </button>
                <Show when={a().hasPassword}>
                  <span class="account-note">Type your current password above first.</span>
                </Show>
              </div>
              <label class="account-switch">
                <input
                  type="checkbox"
                  checked={a().requirePasskey}
                  disabled={busy() || (!a().passkeys.length && !a().requirePasskey)}
                  onChange={(e) => {
                    const box = e.currentTarget
                    const on = box.checked
                    void act(() => account.requirePasskey(on, current()), on ? 'From now on, your password is followed by your passkey.' : 'Your password alone signs you in again.').then((done) => !done && (box.checked = !on))
                  }}
                />
                <span>
                  <strong>Ask for my passkey too</strong>
                  <span class="account-note">After your password, Ola also asks for your passkey. Turning this off needs your current password, typed above.</span>
                </span>
              </label>
            </section>

            <section class="account-card account-devices" aria-label="Your computers">
              <YourDevices tone="paper" />
            </section>

            <section class="account-card" aria-labelledby="acct-everywhere">
              <h2 id="acct-everywhere">Sign out everywhere</h2>
              <p class="account-note">Ends every sign-in: this browser, your other browsers and Ola on your other computers. Use it if you think someone else knows your password.</p>
              <div>
                <button type="button" class="ghost-button on-paper danger" disabled={busy()} onClick={() => act(() => account.signOutEverywhere(), '').then((ok) => ok && location.replace('/'))}>
                  Sign out everywhere
                </button>
              </div>
            </section>
          </div>
        )}
      </Show>
      {/* This browser's choice, kept here only (OLA-570): it needs nothing from Ola's computer. */}
      <section class="account-card" aria-labelledby="acct-appearance">
        <h2 id="acct-appearance">Appearance</h2>
        <div class="segmented" role="radiogroup" aria-labelledby="acct-appearance">
          <For each={LOOKS}>
            {([v, label]) => (
              <label class="segment" classList={{ on: look() === v }}>
                <input type="radio" name="appearance" value={v} checked={look() === v} onChange={() => (setLook(v), setAppearance(v))} />
                {label}
              </label>
            )}
          </For>
        </div>
      </section>
    </Room>
  )
}

/** "New project" (admins only; the front desk answers anyone else 404): a name, then it opens. */
function NewProject() {
  const [name, setName] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [problem, setProblem] = createSignal<Problem | null>(null)
  const make = async (e: Event) => {
    e.preventDefault()
    if (!name().trim() || busy()) return
    setBusy(true)
    setProblem(null)
    try {
      const r = await desk.newProject(name().trim())
      location.assign(`/?w=${encodeURIComponent(r.slug)}#/`)
    } catch (err) {
      setProblem(problemOf(err, 'The project could not be made. Nothing was added.'))
      setBusy(false)
    }
  }
  return (
    <form class="new-project" onSubmit={make} aria-labelledby="new-project-title">
      <h2 id="new-project-title" class="new-project-title">
        New project
      </h2>
      <p class="gate-lede">A new project starts empty, with its own files and its own sealed computer. You are its owner.</p>
      <div class="new-project-row">
        <label class="sr-only" for="new-project-name">
          The project's name
        </label>
        <input id="new-project-name" type="text" maxlength={80} autocomplete="off" placeholder="The project's name" value={name()} disabled={busy()} onInput={(e) => setName(e.currentTarget.value)} />
        <button type="submit" class="primary-button" disabled={busy() || !name().trim()}>
          {busy() ? 'Making it…' : 'Make the project'}
        </button>
      </div>
      <Show when={busy()}>
        <p class="gate-lede" role="status">
          Making the project. This takes up to a minute.
        </p>
      </Show>
      <Show when={problem()}>{(p) => <GateProblem problem={p()} />}</Show>
    </form>
  )
}

function Projects(props: { me: Me; unknown: boolean; onSignOut: () => void; onChanged: () => void }) {
  const roleWords = { owner: 'You run this project', member: 'You work in this project', viewer: 'You can read this project' }
  // OLA-589: which of these projects have their computer on (asked every 4 seconds while this page
  // shows), and a "…" on each row that opens "Turn off".
  const [state, { refetch: again }] = createResource(() => projectsApi.on().catch(() => null))
  const timer = setInterval(() => document.visibilityState === 'visible' && void again(), 4000)
  onCleanup(() => clearInterval(timer))
  const onOf = (slug: string) => state.latest?.on.find((x) => x.slug === slug)
  const [more, setMore] = createSignal<string | null>(null)
  const [turning, setTurning] = createSignal<string | null>(null)
  const [offProblem, setOffProblem] = createSignal<Problem | null>(null)
  // OLA-597: the same "…" renames a project or deletes it, for its owner.
  const [newName, setNewName] = createSignal('')
  const [sure, setSure] = createSignal(false)
  const [busy, setBusy] = createSignal<'rename' | 'delete' | null>(null)
  const openMore = (w: { slug: string; name: string }) => {
    setOffProblem(null)
    setSure(false)
    setNewName(w.name)
    setMore(more() === w.slug ? null : w.slug)
  }
  const rename = async (e: Event, slug: string) => {
    e.preventDefault()
    if (!newName().trim() || busy()) return
    setBusy('rename')
    setOffProblem(null)
    try {
      await projectsApi.rename(slug, newName().trim())
      setMore(null)
      props.onChanged()
    } catch (err) {
      setOffProblem(problemOf(err, 'The name could not be changed. Try again in a moment.'))
    } finally {
      setBusy(null)
    }
  }
  const remove = async (slug: string) => {
    setBusy('delete')
    setOffProblem(null)
    try {
      await projectsApi.remove(slug)
      setMore(null)
      props.onChanged()
    } catch (err) {
      setOffProblem(problemOf(err, 'The project could not be deleted. It is still here.'))
    } finally {
      setBusy(null)
      setSure(false)
    }
  }
  const turnOff = async (slug: string) => {
    setTurning(slug)
    setOffProblem(null)
    try {
      await projectsApi.off(slug)
      setMore(null)
    } catch (e) {
      setOffProblem(e instanceof DeskError ? e.problem : { text: 'Ola’s computer did not answer. Try again in a moment.', detail: String(e) })
    } finally {
      await again()
      setTurning(null)
    }
  }
  return (
    <Room
      light
      bar={
        <>
          <Show when={props.me.person.admin}>
            <a class="ghost-button quiet" href="#/admin">
              Admin
            </a>
          </Show>
          <a class="ghost-button quiet icon-button" href="#/account" aria-label="Your account" title="Your account">
            <Icon name="gear" size={18} />
          </a>
          <button type="button" class="ghost-button quiet" onClick={props.onSignOut}>
            Sign out
          </button>
        </>
      }
    >
      <div class="gate-head">
        <h1 class="gate-title">Your projects, {props.me.person.name}</h1>
      </div>
      <Show when={props.unknown}>
        {/* With no project left, "Here are the ones you can open" pointed at nothing (first-user pass:
            a member removed mid-visit read it above "no project is shared with you yet"). */}
        <GateProblem problem={{ text: props.me.workspaces.length ? 'That project is not one of yours, or it is closed. Here are the ones you can open.' : 'That project is not one of yours, or it is closed.', detail: null }} />
      </Show>
      <Show when={props.me.workspaces.length} fallback={<p class="gate-lede">You are signed in, but no project is shared with you yet. Bart will add you to one.</p>}>
        <Show when={state.latest?.on.length}>
          <p class="gate-on-count">
            <span class="on-dot" aria-hidden="true" /> {state.latest!.on.length === 1 ? '1 project is on' : `${state.latest!.on.length} projects are on`}. Ola runs up to {state.latest!.capacity} at a time, for everyone together.
          </p>
        </Show>
        <ul class="gate-projects">
          <For each={props.me.workspaces}>
            {(w) => (
              <li class="gate-row" classList={{ on: !!onOf(w.slug) }}>
                <div class="gate-row-line">
                  <a class="gate-project" href={`?w=${encodeURIComponent(w.slug)}#/`}>
                    <span class="gate-project-name">
                      <Show when={onOf(w.slug)}>
                        <span class="on-dot" classList={{ working: onOf(w.slug)!.working }} aria-hidden="true" />
                      </Show>
                      {w.name}
                    </span>
                    <span class="gate-project-meta">
                      {w.team} · {roleWords[w.role]}
                      <Show when={onOf(w.slug)}>{(o) => <span class="gate-project-on"> · {o().working ? 'On, Ola is working' : 'On'}</span>}</Show>
                    </span>
                  </a>
                  <button
                    type="button"
                    class="ghost-button quiet icon-button gate-more"
                    aria-label={`More for ${w.name}`}
                    title="More"
                    aria-expanded={more() === w.slug}
                    onClick={() => openMore(w)}
                  >
                    <Icon name="more" size={20} />
                  </button>
                </div>
                <Show when={more() === w.slug}>
                  <div class="gate-more-panel">
                    <Show
                      when={onOf(w.slug)}
                      fallback={<p class="gate-more-words">This project is off. It turns on when you open it.</p>}
                    >
                      {(o) => (
                        <>
                          <p class="gate-more-words">
                            {o().working ? 'Ola is working in this project. Turning it off stops that work. ' : ''}
                            Your files stay. The project turns on again when you open it.
                          </p>
                          <Show
                            when={w.role !== 'viewer'}
                            fallback={<p class="gate-more-words">You can read this project, so only its owner can turn it off.</p>}
                          >
                            <button type="button" class="ghost-button" disabled={turning() === w.slug} onClick={() => void turnOff(w.slug)}>
                              {turning() === w.slug ? 'Turning off…' : 'Turn off'}
                            </button>
                          </Show>
                        </>
                      )}
                    </Show>
                    <Show when={w.role === 'owner'}>
                      <form class="gate-more-row" onSubmit={(e) => void rename(e, w.slug)}>
                        <label class="sr-only" for={`rename-${w.slug}`}>
                          The project's name
                        </label>
                        <input id={`rename-${w.slug}`} type="text" maxlength={80} autocomplete="off" value={newName()} disabled={!!busy()} onInput={(e) => setNewName(e.currentTarget.value)} />
                        <button type="submit" class="ghost-button" disabled={!!busy() || !newName().trim() || newName().trim() === w.name}>
                          {busy() === 'rename' ? 'Renaming…' : 'Rename'}
                        </button>
                      </form>
                      <div class="gate-more-row">
                        <Show
                          when={sure()}
                          fallback={
                            <button type="button" class="ghost-button gate-delete" disabled={!!busy()} onClick={() => setSure(true)}>
                              Delete project…
                            </button>
                          }
                        >
                          <p class="gate-more-words">
                            Delete “{w.name}”? Its files, its conversations and any pages it published are removed, for everyone in the project. This cannot be undone.
                          </p>
                          <button type="button" class="ghost-button gate-delete" disabled={!!busy()} onClick={() => void remove(w.slug)}>
                            {busy() === 'delete' ? 'Deleting…' : 'Delete it for good'}
                          </button>
                          <button type="button" class="ghost-button" disabled={!!busy()} onClick={() => setSure(false)}>
                            Keep it
                          </button>
                        </Show>
                      </div>
                    </Show>
                    <Show when={offProblem()}>{(p) => <GateProblem problem={p()} />}</Show>
                  </div>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={props.me.person.admin}>
        <NewProject />
      </Show>
    </Room>
  )
}
