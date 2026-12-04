// The way in: who is signed in decides what this tab shows.
//   - signed out: the sign-in page (Dec 4: the app's own look, the study at night as a picture
//     beside it): a name and a password, nothing else (2026-11-17: "normal login with an optional
//     passkey"); a quiet "Use a passkey instead" only in a browser that has used a passkey for Ola
//     before. From an invitation link (#/invite/<token>), the same page choosing a password; from
//     the admin's link (#/reset/<token>), choosing a new password. Passkeys are added in Your
//     account only.
//   - #/device?…: the Ola app on a Mac asks to sign in; signed in, the person says yes or not now.
//   - #/account: the person's own account (password, passkeys, the switch, their Macs).
//   - signed in, no project in the address: the project used last in this browser opens (else the
//     first). There is no page listing the projects (Dec 4): the column on the left is that list,
//     on every signed-in page (Rail.tsx); #/projects from an old link slides it in.
//   - signed in, a project in the address that is theirs: the app; turned off from its own page,
//     a page that says so and turns it on again.
// WebAuthn options are fetched before the link is pressed, so the browser's passkey prompt runs
// straight from the click (Safari requires that); the passkey after a right password is its own click.
// Nothing asks the browser for a passkey on page load.
import { createEffect, createResource, createSignal, For, Match, onCleanup, Show, Switch } from 'solid-js'
import { account, desk, DeskError, passkeys, passkeyUsedHere, projectsApi, setCsrf, setMaxUpload, workspace, type AccountInfo, type Prepared } from '../lib/api.ts'
import type { Me, Problem } from '../lib/types.ts'
import { App } from '../App.tsx'
import { AdminBody } from './Admin.tsx'
import { Wordmark } from './Icon.tsx'
import { appearance, LOOKS, setAppearance, type Appearance } from '../lib/appearance.ts'
import { DeviceSignIn, deviceRequestOf, YourDevices } from './Device.tsx'
import { openRail, Rail, type RailProps } from './Rail.tsx'

const LAST = 'ola.last'
const lastProject = () => {
  try {
    return localStorage.getItem(LAST)
  } catch {
    return null
  }
}
const rememberProject = (slug: string | null) => {
  try {
    if (slug) localStorage.setItem(LAST, slug)
    else localStorage.removeItem(LAST)
  } catch {}
}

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
  // #/projects was the page listing the projects: now it shows the column that is the list.
  const fromOldLink = () => {
    if (location.hash !== '#/projects') return
    history.replaceState(null, '', `${location.pathname}${location.search}#/`)
    openRail()
  }
  const onHash = () => (fromOldLink(), setHash(location.hash))
  window.addEventListener('hashchange', onHash)
  onCleanup(() => window.removeEventListener('hashchange', onHash))
  const [me, { refetch }] = createResource(async (): Promise<Me | null> => {
    try {
      const m = await desk.me()
      setCsrf(m.csrf)
      setMaxUpload(m.policy?.maxUpload)
      // No project named in the address: the one used last in this browser opens, in place (no reload).
      const elsewhere = deviceRequestOf(location.hash) || accountOf() || location.hash === '#/admin'
      if (!workspace() && m.workspaces.length && !elsewhere) {
        const open = m.workspaces.find((w) => w.slug === lastProject()) ?? m.workspaces[0]
        history.replaceState(null, '', `?w=${encodeURIComponent(open.slug)}${location.hash || '#/'}`)
      }
      fromOldLink()
      setHash(location.hash)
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
  createEffect(() => current() && rememberProject(current()!.slug))
  // An app on another computer asking to sign in (#/device?…): after the person's own sign-in (Device.tsx).
  const deviceAsk = () => (hash(), deviceRequestOf(location.hash))

  // Which of the person's projects have their computer on (OLA-589), asked every 4 seconds while
  // the tab shows: the dots in the column and the "On" by an open project's name.
  const [on, { refetch: askOn }] = createResource(
    () => !!me(),
    (yes) => (yes ? projectsApi.on().catch(() => null) : null),
  )
  const onTimer = setInterval(() => me() && document.visibilityState === 'visible' && void askOn(), 4000)
  onCleanup(() => clearInterval(onTimer))
  // A project turned off from its own page: the app is taken away first (every request it makes
  // would turn the project on again), then the project is turned off.
  const [off, setOff] = createSignal<string | null>(null)
  const [offProblem, setOffProblem] = createSignal<string | null>(null)
  const turnOff = async (slug: string) => {
    const here = slug === workspace()
    setOffProblem(null)
    if (here) {
      setOff(slug)
      await new Promise((r) => setTimeout(r, 400))
    }
    try {
      await projectsApi.off(slug)
    } catch (e) {
      if (here) {
        setOff(null) // it is still on: the page comes back and says so
        setOffProblem(e instanceof DeskError ? e.problem.text : 'Ola’s computer could not turn this project off just now. It is still on.')
      }
      throw e
    } finally {
      await askOn()
    }
  }
  const rail: RailProps = {
    get me() {
      return me()!
    },
    on: () => on.latest,
    onSignOut: signOut,
    onTurnOff: turnOff,
    onChanged: (what, slug) => {
      if (slug !== workspace()) return void refetch()
      // The open project: its new name is read again; deleted, another one opens.
      if (what === 'deleted') (rememberProject(null), location.replace('/'))
      else location.reload()
    },
  }

  return (
    <Switch fallback={<Door><p class="gate-lede">Opening…</p></Door>}>
      <Match when={(hash(), resetOf())}>
        <ResetPassword token={resetOf()!} onSignedIn={signedIn} />
      </Match>
      <Match when={me.error}>
        <Door>
          <GateProblem problem={me.error instanceof DeskError ? me.error.problem : { text: 'Ola’s computer did not answer. Check your connection and reload.', detail: String(me.error) }} />
        </Door>
      </Match>
      <Match when={me() === null}>
        <SignIn invite={inviteOf()} device={deviceAsk()} onSignedIn={signedIn} />
      </Match>
      <Match when={me() && deviceAsk()}>
        <Door>
          <DeviceSignIn request={deviceAsk()!} me={me()!} onDone={() => (location.hash = '#/')} />
        </Door>
      </Match>
      <Match when={me() && hash() === '#/admin' && me()!.person.admin}>
        <Shell rail={rail} route="admin" wide>
          <AdminBody />
        </Shell>
      </Match>
      <Match when={me() && hash() === '#/account'}>
        <AccountView me={me()!} rail={rail} />
      </Match>
      <Match when={me() && current() && off() === current()!.slug}>
        <Shell rail={rail} current={current()!.slug}>
          <div class="gate-head">
            <h1 class="gate-title">{current()!.name}</h1>
          </div>
          <p class="gate-lede">This project is off. Your files and the conversation are kept on Ola’s computer, and nothing in it is running.</p>
          <div>
            <button type="button" class="primary-button" onClick={() => setOff(null)}>
              Turn on
            </button>
          </div>
        </Shell>
      </Match>
      <Match when={me() && current()}>
        <Notices notices={me()!.notices} />
        <Show when={offProblem()}>
          <div class="notice-bar" role="alert">
            <p>{offProblem()}</p>
            <button type="button" class="ghost-button" onClick={() => setOffProblem(null)}>
              Close
            </button>
          </div>
        </Show>
        <App me={me()!} role={current()!.role} onSignOut={signOut} rail={rail} on={() => on.latest?.on.find((x) => x.slug === current()?.slug)} onTurnOff={() => turnOff(current()!.slug)} />
      </Match>
      <Match when={me()}>
        <Notices notices={me()!.notices} />
        <Shell rail={rail}>
          <div class="gate-head">
            <h1 class="gate-title">Hello, {me()!.person.name}</h1>
          </div>
          <Show
            when={workspace()}
            fallback={<p class="gate-lede">{me()!.person.admin ? 'You have no project yet. Make one with the + by Projects.' : 'You are signed in, but no project is shared with you yet. Bart will add you to one.'}</p>}
          >
            <GateProblem problem={{ text: me()!.workspaces.length ? 'That project is not one of yours, or it is closed. Yours are in the list.' : 'That project is not one of yours, or it is closed.', detail: null }} />
          </Show>
        </Shell>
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

// The door: sign-in, setup, a Mac asking to be let in. The app's own page and type, with the study
// at night as a picture beside the form (the page a person sees before they have chosen a look).
function Door(props: { children: any; art?: boolean }) {
  return (
    <div class="door" classList={{ 'with-art': props.art }}>
      <div class="door-side">
        <span class="door-brand">
          <Wordmark />
        </span>
        <main class="door-main" id="main">
          {props.children}
        </main>
        <p class="door-foot">A private AI agent for activists and academics.</p>
      </div>
      <Show when={props.art}>
        <figure class="door-art">
          <img src="/desk.svg" alt="The study at night: a desk with Ola’s computer under a lamp, a plant, books, and a window over the rooftops." />
          <figcaption>Our datacenter.</figcaption>
        </figure>
      </Show>
    </div>
  )
}

/** A signed-in page that is not a project: the same column of projects, and the page beside it. */
function Shell(props: { rail: RailProps; children: any; wide?: boolean; current?: string | null; route?: string }) {
  return (
    <div class="shell gate daylight">
      <a class="skip-link" href="#main">
        Skip to the content
      </a>
      <Rail {...props.rail} pinned current={props.current} route={props.route} />
      <header class="shell-bar">
        <button type="button" class="ghost-button quiet icon-button" aria-label="Your projects" onClick={openRail}>
          <span class="menu-lines" aria-hidden="true" />
        </button>
        <Wordmark />
      </header>
      <main class="gate-main" classList={{ wide: props.wide }} id="main">
        {props.children}
      </main>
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

/** The form on the left and the study on the right: every page before the app. */
function Letter(props: { name?: string; title: string; children: any }) {
  return (
    <Door art>
      <section class="gate-letter" aria-labelledby="door-title">
        <h1 id="door-title" class="door-title">
          <Show when={props.name} fallback={props.title}>
            Hello, <span class="gate-name">{props.name}.</span>
          </Show>
        </h1>
        {props.children}
      </section>
    </Door>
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
    <Letter name={props.invite ? name() : undefined} title={props.invite ? 'Welcome to Ola' : 'Sign in to Ola'}>
      <Show when={props.invite || (props.device && props.device !== 'bad')}>
        <p class="gate-lede">
          {props.invite
            ? forDevice()
              ? 'This link adds a passkey for this device to your account.'
              : 'Bart invited you to Ola. Choose a password, and you are in.'
            : `Sign in here first. Then you can let Ola on ${(props.device as { name: string }).name} in.`}
        </p>
      </Show>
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
    <Letter name={info()?.name.replace(/\.+$/, '')} title="Choose a password">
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
function AccountView(props: { me: Me; rail: RailProps }) {
  const [look, setLook] = createSignal<Appearance>(appearance())
  const [info, { refetch }] = createResource(() => account.get())
  const [said, setSaid] = createSignal<{ text: string; bad?: boolean } | null>(null)
  const [busy, setBusy] = createSignal(false)
  const [current, setCurrent] = createSignal('')
  const [next, setNext] = createSignal('')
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
    <Shell rail={props.rail} route="account">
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
    </Shell>
  )
}
