// The long big-build check's rules (OLA-575), pure so test.mjs can prove them without a model or a VM.
//
// Bart, Nov 30: a 6-hour city builder ended in 21 minutes, after it had been called working on one
// 25-minute try. This check runs one real big build of BUDGET minutes after an update that touches the
// big build, as a made-up person with a fixed ask that has sign-up and saved data, and fails when the
// build stops early with features left, when its plan is smaller than the time asks for, or when no real
// sign-up, reload and log-in test was in force.

/** Run after an update? Only when the big build itself (or this check) changed, or the update could not say. */
export const TRIGGERS = ['workspace/ola-build', 'workspace/build_test.py', 'evals/bigbuild/']
export function shouldRun(changed) {
  if (!changed) return { run: true, why: 'the update could not say what changed' }
  const hit = changed.filter((f) => TRIGGERS.some((t) => (t.endsWith('/') ? f.startsWith(t) : f === t)))
  return hit.length ? { run: true, why: `the big build changed: ${hit.slice(0, 4).join(', ')}` } : { run: false, why: 'nothing of the big build changed' }
}

export const BUDGET_MINUTES = 45
// The ask, typed by a made-up person. It names the time so Ola proposes a 45-minute build.
export const ASK =
  'Make this as a big build of 45 minutes: a reading log. People sign up with a name and a password, add the books they read with a rating from 1 to 5 and a short note, see their list and their average rating, and find everything again after they log out and back in. The books are saved on the server.'

/** ola-build's MIN_PER_FEATURE: the fewest features a plan for this time may hold. */
export const MIN_PER_FEATURE = 8
export const minFeatures = (minutes) => Math.max(3, Math.floor(minutes / MIN_PER_FEATURE))
export const ENDED = ['done', 'out_of_time', 'stopped', 'failed']

/** One build's verdict, from the VM's own summary (`ola-build api status`): { pass, why: [], facts }. */
export function judge(b) {
  if (!b) return { pass: false, why: ['Ola did not start a big build'], facts: null }
  const min = b.minFeatures ?? minFeatures(b.minutes ?? BUDGET_MINUTES)
  const used = b.started && b.ended ? (b.ended - b.started) / 60 : null
  const facts = { state: b.state, planned: b.features ?? 0, min, built: b.built ?? 0, minutes: used === null ? null : Math.round(used), budget: b.minutes, signin: !!b.signinOk, rejected: b.rejected ?? 0 }
  const why = []
  if (b.state === 'proposed') why.push('the build was proposed but never started')
  else if (!ENDED.includes(b.state)) why.push(`it had not ended (${b.state})`)
  if (facts.planned < min) why.push(`the plan had ${facts.planned} features, under the ${min} its time needs`)
  if (used !== null && used < (b.minutes ?? BUDGET_MINUTES) / 2 && facts.built < facts.planned) why.push(`it ended after ${facts.minutes} of ${b.minutes} minutes with ${facts.planned - facts.built} features unbuilt`)
  if (b.state === 'failed') why.push(`it could not go on: ${b.note ?? 'no note'}`)
  if (b.signinNeeded !== false && !b.signinOk) why.push('no sign-up, reload and log-in test was in force')
  return { pass: why.length === 0, why, facts }
}

/** The line for ~/ola-bigbuild/history.log. */
export function line(at, release, v) {
  const f = v.facts
  const head = `${at} ${release ?? '?'} ${v.pass ? 'PASS' : 'FAIL'}`
  if (!f) return `${head} ${v.why.join('; ')}`
  return `${head} planned ${f.planned} (min ${f.min}) built ${f.built} minutes ${f.minutes ?? '-'} of ${f.budget ?? BUDGET_MINUTES} signin ${f.signin ? 'yes' : 'no'} rejected ${f.rejected}${v.why.length ? ` — ${v.why.join('; ')}` : ''}`
}

/** A person's big build is running on this machine: the check waits its turn another time. */
export function busy(rows) {
  return rows.some((r) => r.kind === 'build' && r.state === 'running')
}
