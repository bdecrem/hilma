# GolemBot — Discord-driven agents ("Strays" and "Bang")

Bart talks to a Claude Code agent from Discord. He @mentions the bot in a
kochitolabs channel, the agent does the work on a real machine — writes code,
runs the build, commits, pushes — and replies with a link.

That bridge is **GolemBot**, an open-source project:
**https://github.com/0xranx/golembot** (npm `golembot`, "Any Agent × Any
Provider × Anywhere"). We did not write it. This folder holds *our
configuration and ops*, the same way `apps/macplus` holds source + runbook but
not the Retro68 toolchain.

## Status — 2026-09-09

**Live on the Mac mini.** `com.golembot.strays` runs under launchd on
`admin@171.66.240.175` (pc-casbs-175 at Stanford), Discord shows `connected`,
and the agent was verified end to end through `POST /chat`. The migration off
the home iMac is done.

**The home iMac keeps the code as a cold backup.** `~/Documents/coding2025/bang/`
is untouched; only the launchd job was stopped and its plist parked in
`~/Library/LaunchAgents/disabled/`. Rolling back is moving that file back and
bootstrapping it — but stop the mini job first, see the two-gateways warning
below. The second bot, **Bang** (port 3001, `#bangbang`), was never migrated and
still runs at home.

### Open items

1. **~~Swap API-key auth for the subscription OAuth token.~~ Done 2026-09-10.**
   `~/.golembot.env` now carries `CLAUDE_CODE_OAUTH_TOKEN` (from
   `/opt/homebrew/bin/claude setup-token`, run on the mini) and no
   `ANTHROPIC_API_KEY` — the API key had to *go*, not just be joined, because the
   CLI resolves `ANTHROPIC_API_KEY` first and would have kept billing the API.
   **Rotate this token too**: it was pasted into a Claude transcript. Re-run
   `setup-token` on the mini and rewrite the one line in `~/.golembot.env`.

2. **Rotate the Discord bot token.** During the cutover the token was read back
   from `/api/status`, which returns it in plaintext, so it ended up in a Claude
   transcript. Reset it in the Developer Portal and run
   `bash apps/golembot/set-token.sh strays`.

3. **~~No `model` is pinned.~~ Done 2026-09-11 — `model: claude-fable-5-1`
   with `fallbackModel: claude-opus-5-5`.** (Opus 5.5 since 2026-09-26; it needs Claude Code ≥ 2.1.280 on the mini, updated to 2.1.283 that day.) Fable is covered by the Max plan but
   has its *own* weekly bucket (`/usage` shows "Current week (Fable)" next to the
   all-models bar); when that bucket empties before the weekly reset the CLI
   answers every call with "You're out of usage credits. Run /usage-credits to
   keep using Fable 5." (usage credits are the optional pay-as-you-go overflow,
   off on this account). `patches/model-fallback.mjs` catches that and replays
   the turn on Opus — see "Triage gate + model fallback" below.

## What Strays knows about our setup (2026-12-04)

Bart: "i want to make strays much smarter: know about hilma and our general setup". The persona's
system prompt (`bots/strays/golem.yaml`) now carries: pull at the start of every job; the preview
address (it still named bart-mini.tunn3l.sh, which is the iMessage server); a block "OUR SETUP" (the
repo's CLAUDE.md and per-folder notes as the map, Vercel and the domains, Supabase, what runs on the
mini and which jobs are its own, the Studio and why it cannot put Ola live, the other machines, the
apps it cannot install, tunn3l, what its checkout lacks); and how to talk to Bart. Model is Fable 5.2.
When the setup changes (a machine, a domain, a new service on the mini), change that block and run
`setup-mini.sh strays`. It has no login to the Studio and no private notes: both are Bart's call,
because anyone in the Discord server can ask it things.

## Who Strays hears (2026-12-04)

Bart: "set Stray so it only responds to and listens to you, Claudia, and me, Bart, and also this Luke
person". `channels.discord.allowFrom` in `bots/strays/golem.yaml` lists Discord user ids;
`patches/discord-allow-from.mjs` makes the adapter drop everyone else before the first check. Claudia
(the bot of Bart's Claude Code session on the iMac, id ending 6357) is on the list: her lines go into Strays' channel history, so the next job and the first check see
what she said (Bart: "Make it so strays can see your messages on discord"), and she starts a job only
when she @mentions Strays. To add a person: their id (Discord, Developer Mode, Copy User ID, or the
author id of one of their messages), a line in the list, `setup-mini.sh strays`. A message that
mentions someone else and not Strays is a PASS (a first-check rule and a persona line, same day).

## `pnpm build` in this checkout stops at the MRD pages (2026-12-04)

The checkout has no `MRD_SUPABASE_URL` / `MRD_SUPABASE_SERVICE_KEY` (MRD has its own Supabase
project, and its keys are not given to Strays), so `pnpm build` here always ends with "Error occurred
prerendering page /mrd/dossiers/..." after about half the static pages. That is this machine, not the
change: Vercel has the keys and builds. What the build proves here is everything before that point:
the font check, the compile, lint and types, "Collecting page data". If it stops anywhere else, or on
a page that is not under `/mrd`, the change broke it. Do not go looking for the MRD keys in another
checkout. After the push, load the page on its real address once: that shows the Vercel build went
through.

## Reliability (2026-09-13) — why the same model was worse here than in Claude Code

Onething (2026-09-12/13) shipped from Strays with six behaviour bugs that an
interactive Claude Code session on the same Fable 5.1 then fixed in an
afternoon. The model was not the difference (the log showed no Opus fallback
ever fired; the bot itself answered "Fable 5.1"). The setup around it was:

1. **One never-cleared session per channel.** Stock golembot resumes the same
   Claude Code session for `sessionTtlDays`. The straykids session was 339
   turns / 11.6 MB and every call carried ~465k tokens of unrelated earlier
   jobs — it never compacts, Fable's 1M window is never full. A four-command
   question cost $9.97. → **`patches/fresh-session.mjs`**: a job starts a new
   session when the conversation's last turn is older than
   `freshSessionAfterMinutes` (120) or the resumed transcript's last call was
   over `freshSessionAfterTokens` (100k; read from
   `~/.claude/projects/<workdir>/<session>.jsonl`). The prompt opens with a
   `[System: This is a fresh session — …]` briefing (why, the recent channel
   lines + the repo are the context, where the old transcript is — tail it, do
   not read it). `/reset` still forces one by hand. Log line:
   `[assistant] fresh session for discord:… : the previous turn was 3h12m ago (limit 120 min) (was <id>, ~465k tokens)`.
2. **The repo's CLAUDE.md was never loaded.** The CLI ran in
   `~/golembot/strays`, so its only CLAUDE.md was the generated persona, which
   said "read ~/hilma-bot/CLAUDE.md" (mostly not done) and "BE FRUGAL ABOUT
   VERIFYING" (the opposite of the repo's gates). A CLAUDE.md `@import` cannot
   reach outside the project directory (nor can a symlink; `--add-dir` does not
   load CLAUDE.md files — all tested). → **`patches/repo-workdir.mjs`**:
   `workdir: /Users/admin/hilma-bot` runs the CLI inside the repo, so its
   CLAUDE.md, `.claude/commands` and `.claude/skills` load exactly as for an
   interactive session; the assistant directory's AGENTS.md (persona + system
   instructions) is passed with `--append-system-prompt`. `.golem/` state,
   media (`temp_file/`) and group memory stay in the assistant directory — the
   persona says so. Session transcripts move to
   `~/.claude/projects/-Users-admin-hilma-bot/`; the old ids were cleared on
   deploy (`.golem/sessions.pre-workdir-2026-09-13.json` is the backup).
3. **No effort level.** Stock passes only `--model`. → **`patches/engine-effort.mjs`**:
   `effort: high` → `--effort high` (low|medium|high|xhigh|max; a bad value is
   refused before spawning).
4. **A hard 20-minute kill.** Two runs died at the limit ("Done?" → timed out,
   twice) with half-edited trees the next turn resumed blind. → `timeout: 3600`
   and **`patches/graceful-timeout.mjs`**: the channel notice says what a
   cut-off means ("Cut off by the 60-minute limit while still working. Whatever
   was pushed is live; unpushed edits are still in the working tree. Say
   "continue" …"), and the next turn in that conversation opens with a
   `[System: Your previous run … was cut off …]` note: check `git status` and
   `git log -3`, say what state it is in, finish, do not start over.
5. **Phone one-liners went straight to code.** The persona (`bots/strays/golem.yaml`)
   now has SPEC BEFORE CODE (four to eight lines of what the person will get,
   decisions made explicit, then proceed without waiting), VERIFY BEHAVIOUR,
   NOT JUST THE BUILD (drive the flow once in Playwright/curl/DB; logic that
   decides when or whether something happens gets a small tsx test before the
   push), LEAVE THE DOCS RIGHT (the repo CLAUDE.md is the bot's only memory
   across jobs) and IF YOU WERE CUT OFF. "Be frugal about verifying" is gone.

First real message after the deploy (Bart: "Hi") exposed two more things, fixed
the same day: (a) with the session store cleared, stock golembot's "read your
history file to restore context" hint fired and the agent went digging in the
11 MB channel history — the fresh-session patch now briefs a no-session turn
the same way it briefs a rotated one and says not to read that file; (b) the
agent answered the greeting with its deliberation ("A bare greeting in a shared
channel with no ask attached. Nothing to add.") followed by `[PASS]` on its own
line — the gateway held the sentinel but the paragraph had already streamed.
The persona now says a greeting aimed at the bot gets one friendly line back,
and that `[PASS]` is the whole reply or not there at all.

`patches/test/live-conversation.mjs` is the end-to-end check for all of this:
it drives `gateway.handleMessage()` with the LIVE dist, the live assistant
directory (real golem.yaml, workdir, persona, triage, patches) and a fake
Discord adapter that prints what the channel would see, through a scripted
conversation — "Hi" (no mention → triage), a build request (@mention), two
tweaks without a mention, "thanks". The agent really commits and pushes; it
costs real money and takes minutes. `set -a; . ~/.golembot.env; set +a` first.

Harnesses in `patches/test/`: `effort-harness.mjs`, `timeout-harness.mjs`,
`fresh-session-harness.mjs`, `workdir-harness.mjs` (all stubbed, no API calls;
the effort and workdir ones put a fake `claude` on PATH that records argv and
cwd). Run them against a scratch copy of the dist — the package's dependencies
resolve through a symlinked `node_modules`:

```bash
rm -rf /tmp/gb-pkg && mkdir /tmp/gb-pkg && cp -R /opt/homebrew/lib/node_modules/golembot/dist /tmp/gb-pkg/dist \
  && ln -s /opt/homebrew/lib/node_modules/golembot/node_modules /tmp/gb-pkg/node_modules \
  && cp /opt/homebrew/lib/node_modules/golembot/package.json /tmp/gb-pkg/
for p in engine-effort graceful-timeout fresh-session repo-workdir; do node apps/golembot/patches/$p.mjs /tmp/gb-pkg/dist; done
cd /tmp && for h in effort timeout fresh-session workdir fallback turn-reset; do GOLEMBOT_DIST=/tmp/gb-pkg/dist node ~/Documents/code/hilma/apps/golembot/patches/test/$h-harness.mjs; done
```

Verified live 2026-09-13 through `POST /chat`: the agent's `pwd` is
`/Users/admin/hilma-bot`, it quotes the repo CLAUDE.md (the Vercel URL) and the
persona ("SPEC BEFORE CODE"), on a fresh session, for $0.78 (the same kind of
question cost $9.97 the day before); `ps -eo args | grep 'claude .*--effort'`
during a turn shows `--effort high` (the gateway log does not print the CLI's
argv). Check the patches survived an upgrade:
`grep -c golembot-fresh-session-patch dist/index.js; grep -c golembot-repo-workdir-patch dist/engines/claude-code.js`.

## Triage gate + model fallback (2026-09-11)

Stock `groupPolicy: smart` spawns the full Claude Code agent on *every* message
in the channel and lets the agent answer `[PASS]` — an Opus/Fable run per line
of two humans chatting. Two dist patches change that:

- **`patches/smart-triage.mjs`** (gateway.js). A message that does not @mention
  the bot first goes to `groupChat.triageModel` (Sonnet): one headless
  `claude -p --tools "" --system-prompt … --setting-sources "" --strict-mcp-config`
  call, ~1k input tokens, ~2 s, on the same OAuth token. It sees the humans'
  recent lines (the gateway's in-memory group history, now timestamped) merged
  with the bot's own last replies (from `.golem/history/<channel>.jsonl`) and
  answers RESPOND or PASS; only RESPOND reaches the agent. @mentions, replies to
  the bot and DMs skip the gate. Rules are `groupChat.triageRules` in
  `golem.yaml`. Thanks and praise aimed at the bot's own work are RESPOND
  (2026-09-12: "This is so good" / "Thanks strays" right after a delivery were
  being PASSed, which from the phone looks like the bot ignoring you); thanks
  between humans stays PASS. **An untagged follow-up to a message tagged for someone
  else is "probably not mine"** (Luke, 2026-12-16, after "See prior comment. Do you see
  Claudia's id and where do I add it to your white list?" was answered by Strays; it
  followed his line tagged for Toodles and Claudia): PASS, unless there is a strong
  sign it is for Strays: it names the bot, it answers something the bot said or asked
  after the tagged line, or the person is going back and forth with the bot with
  messages tagged to it mixed in. There, doubt means PASS; everywhere else doubt after
  a recent bot reply still means RESPOND. The same rule is in the persona ("PROBABLY
  NOT FOR YOU"). **The agent cannot see its own tag** (same day: the gateway strips
  the bot's mention from the text, so "@Strays do you want to think about colour
  schemes" arrived as an untagged line after Luke's lines for Claudia, and Strays
  answered [PASS] to two messages tagged for it). The only sign of an untagged message
  is the `[System: ... NOT directly addressed ...]` / `directed at <names>, not you`
  line that `buildGroupPrompt` adds; no such line means it was tagged for the bot. The
  persona says so under "HOW TO TELL A TAG"; in the log a tagged message is a
  `received from` line with no `triage` line before it. `patches/test/triage-harness.mjs` reads the rules
  from `bots/strays/golem.yaml`, so re-run it after editing them (from the iMac or a
  terminal on the mini: inside a Strays job the shell does not hold the gate's sign-in
  and every case fails with "Failed to authenticate"; there, put the gate's prompt for
  each case in a file and have a Sonnet agent judge it, as on 2026-12-16, 10 of 10).
  **Strays changing its own rules:** the gateway reads `golem.yaml` once at start, so
  after the push copy the file to `~/golembot/strays/golem.yaml` and restart with a
  detached, delayed `launchctl kickstart -k gui/501/com.golembot.strays` as the last
  step (the restart ends the job that asked for it), after checking the file loads
  with `loadConfig` from the dist. A gate failure logs `triage failed … staying silent` and does
  NOT fall open into an agent run. Every decision logs one line:
  `[discord] triage respond · claude-sonnet-5-5 · 2126ms · 898 in · "…"`.
- **`patches/model-fallback.mjs`** (index.js + gateway.js + workspace.js). When
  the pinned model fails with an out-of-usage / limit message (as an error event
  or as a short reply text), the assistant switches to `fallbackModel` for
  `fallbackHoldMinutes` (360), replays the same turn, and the gateway drops the
  failed attempt's text so the channel only sees the real reply. Log line:
  `[assistant] model claude-fable-5-1 unavailable ("…") — Switching to fallback model claude-opus-5 for 360 min`.

- **`patches/group-turn-reset.mjs`** (gateway.js, 2026-09-12). `groupChat.maxTurns`
  is a loop valve: after N bot replies in a group the gateway skips every further
  message there. Stock golembot only resets the counter after an hour of *total*
  silence in the group, and every human message refreshes that clock, so in a busy
  channel it never reset — after ten jobs Strays went deaf with nothing but a
  verbose-log line (`maxTurns (10) reached … skipping`) to show for it. The patch
  makes any non-bot message clear the counter, so maxTurns now caps *consecutive
  bot-triggered replies*, which is the bot-to-bot runaway the valve exists for.
  (Discord's adapter drops other bots' messages at the door anyway.) Regression
  test: `patches/test/turn-reset-harness.mjs` drives `handleMessage()` with a
  stubbed assistant — stock answers 2/4 human messages at maxTurns 2, patched 4/4,
  and both still cap a run of bot-sent messages at 2.

All three are applied by `setup-mini.sh` after every install (same mechanism as the
role-mention patch), all are idempotent, and all abort loudly if a golembot
upgrade moved their anchors — then read the new `dist/` and re-anchor. Verified
2026-09-11 against a local copy of golembot 0.49.2: `triage-harness.mjs` (six
conversation shapes against real Sonnet, 6/6) and `fallback-harness.mjs`
(stubbed engine, both failure shapes) — the harnesses live in `patches/test/`:
`GOLEMBOT_DIST=/opt/homebrew/lib/node_modules/golembot/dist node <harness>` from
any scratch directory. Check the patches
survived: `ssh admin@171.66.240.175 'grep -c golembot-smart-triage-patch /opt/homebrew/lib/node_modules/golembot/dist/gateway.js; grep -c golembot-model-fallback-patch /opt/homebrew/lib/node_modules/golembot/dist/index.js'`.

## The two bots

| Bot | Discord | Gateway port | Purpose |
|-----|---------|--------------|---------|
| **Strays** | kochitolabs, `#straykids` (and other channels) | 3002 | The build-and-ship agent. Works in the hilma checkout. |
| **Bang** | kochitolabs, `#bangbang` | 3001 | Second gateway, still on the home iMac. Not migrated. |

`#bangbang` and `#straykids` are channel names, not bot names — the bot that
answers in both is the app **Strays**.

## How it works

```
Discord (kochitolabs)
  └─ golembot gateway  (node, one process per bot, KeepAlive under launchd)
       ├─ discord.js gateway connection  ← the bot token
       ├─ HTTP API + dashboard on 127.0.0.1:<port>  (/health, /api/status, /chat)
       └─ spawns `claude` (Claude Code CLI, --dangerously-skip-permissions)
            └─ does the work in a real repo checkout, replies through the gateway

Engine auth is separate from Discord auth, and the failure looks nothing like a
Discord problem: the gateway connects fine and the bot answers every message with
`API Error: 401 OAuth access token has expired`. Fix that on the machine, not in
`golem.yaml`.
```

- **One config file, `golem.yaml`**, in the bot's *assistant directory*. The
  gateway is started with `golembot gateway -d <that dir>`. Stock golembot also
  makes that directory the agent's cwd; ours runs the CLI in `workdir`
  (the repo) since 2026-09-13 — see "Reliability".
- **Secrets are `${ENV_VAR}` references.** The token is never in `golem.yaml`.
- **Runtime state** (`.golem/` — per-channel history as
  `.golem/history/discord:<channel-id>.jsonl`, plus sessions) lives in the
  assistant directory and is deliberately *not* in git.
- **`skills/`** — a directory of `SKILL.md` files is the bot's capability list.
  We ship none yet; the stock `general` and `im-adapter` skills apply.

## Where it runs

**Strays runs on the Mac mini** (`admin@171.66.240.175`, pc-casbs-175 at
Stanford) as of 2026-09-09 — the same box as the macplus agents, BlueBubbles and
the tunn3l tunnels. That is the right home: it is always on, on wired power, and
already the host for unattended services.

| Thing | Path on the mini |
|-------|------------------|
| Assistant directory | `~/golembot/strays/` (`golem.yaml`, `.golem/`) |
| Secrets | `~/.golembot.env`, chmod 600 — `DISCORD_BOT_TOKEN` and (for now) `ANTHROPIC_API_KEY` |
| launchd job | `~/Library/LaunchAgents/com.golembot.strays.plist` |
| Log | `~/Library/Logs/golembot/strays.log` |
| Repo the agent works in | `~/hilma-bot` (its own clone, deps installed, `gh` supplies push credentials) |
| Dev server | launchd `sh.hilma.strays-dev`: `next dev --turbopack -p 3777` from `~/hilma-bot`, KeepAlive, logs `~/Library/Logs/hilma/strays-dev.*.log`. Edits in the checkout show there in seconds, no build, no deploy. **`pnpm build` in the checkout clobbers the dev server's `.next` and it answers 500 until restarted: after every build run `launchctl kickstart -k gui/501/sh.hilma.strays-dev` and curl the page once** (2026-12-04). On the CASBS LAN `http://171.66.240.175:3777`, on Tailscale `http://100.95.51.98:3777` |
| Preview URL | `strays-mini.tunn3l.sh` → :3777 (launchd `sh.tunn3l.strays-mini`, same plist shape as the other `sh.tunn3l.*` tunnels here, log `~/Library/Logs/tunn3l/tunnel-strays-mini.out.log`). The tunn3l account allowed 20 live tunnels and was full on 2026-12-04; the relay's limit is 60 since that afternoon (`MAX_TUNNELS_PER_TOKEN` in tunn3l `relay/server.js`), and the tunnel is up; `~/.tunn3l/bin/tunn3l status` lists them. `bart-mini.tunn3l.sh` is BlueBubbles on :1234, not a preview |

**The home iMac (`iMac.local`, user `bartdecrem`) keeps the original as a cold
backup.** Its code stays at `~/Documents/coding2025/bang/` (gateways
`collabs/strays` and `control`), but `com.golembot.strays` is disabled there so
two gateways never hold the same bot token at once. `com.golembot.bang` is
untouched and still running.

## Operating it

Everything is driven from this folder, from the iMac M1 or anywhere with ssh to
the mini.

```bash
bash apps/golembot/cutover.sh                # ONE-TIME move: stop iMac, token, start mini
bash apps/golembot/setup-mini.sh strays      # install/refresh config + launchd, restart
bash apps/golembot/set-token.sh strays       # rotate DISCORD_BOT_TOKEN (hidden prompt)
```

`cutover.sh` is the migration itself, and the order inside it is the point: it
stops the iMac gateway *before* starting the mini one, because two gateways
holding the same token both answer and every reply arrives twice. `set-token.sh`
deliberately will not first-start a job for the same reason — it only restarts
one that is already loaded.

To change the bot's behaviour, edit `bots/strays/golem.yaml` here, commit, then
run `setup-mini.sh strays`. That file is the source of truth; the copy on the
mini is a deployment artifact.

Checks:

```bash
ssh admin@171.66.240.175 'launchctl list | grep golembot'
ssh admin@171.66.240.175 'curl -s http://127.0.0.1:3002/health; echo'
ssh admin@171.66.240.175 'curl -s http://127.0.0.1:3002/api/status'
ssh admin@171.66.240.175 'tail -40 ~/Library/Logs/golembot/strays.log'
ssh admin@171.66.240.175 'cat ~/.golembot/fleet/*.json'      # what the fleet registry sees
```

Stop / start:

```bash
ssh admin@171.66.240.175 'launchctl bootout gui/501/com.golembot.strays'
ssh admin@171.66.240.175 'launchctl bootstrap gui/501 ~/Library/LaunchAgents/com.golembot.strays.plist'
```

## Config reference (the subset we use)

`golem.yaml` keys, from the installed package's type definitions
(`/opt/homebrew/lib/node_modules/golembot/dist/workspace.d.ts` — read that file
for the full list, it is more current than the README):

| Key | What it does |
|-----|--------------|
| `name` / `engine` / `model` | Identity, `claude-code`, and the model |
| `skipPermissions` | Runs Claude Code with `--dangerously-skip-permissions` |
| `channels.discord.botToken` | `${DISCORD_BOT_TOKEN}` |
| `channels.discord.botName` | **Must equal `name`**, or @mentions in guild channels are not detected |
| `gateway.port` / `host` | HTTP API + dashboard, bound to 127.0.0.1 |
| `groupChat.groupPolicy` | `mention-only` (default) / `smart` / `always` |
| `groupChat.triageModel` / `triageRules` / `triageTimeoutSeconds` | **Ours** (smart-triage patch): the cheap gate in front of smart mode |
| `fallbackModel` / `fallbackHoldMinutes` | **Ours** (model-fallback patch): where to go when `model` is out of plan usage |
| `streaming.mode` | `buffered` or `streaming` (we stream, so long jobs show progress) |
| `timeout` | Agent invocation timeout in seconds, default 600 — ours is 3600 (graceful-timeout patch briefs the next turn on a cut-off) |
| `workdir` | **Ours** (repo-workdir patch): the CLI's cwd — the repo, so its CLAUDE.md/commands/skills load; persona goes in via `--append-system-prompt` |
| `effort` | **Ours** (engine-effort patch): `--effort` low/medium/high/xhigh/max |
| `freshSessionAfterMinutes` / `freshSessionAfterTokens` | **Ours** (fresh-session patch): start a new Claude Code session for a new job (idle gap, or resumed context too big) |
| `autoContinue` | Gateway re-invokes the agent when it emits `[CONTINUE]` |
| `persona` / `systemPrompt` | Identity and standing instructions |
| `permissions` | `allowedPaths` / `deniedPaths` / `allowedCommands` / `deniedCommands` |
| `tasks` | Scheduled tasks (unused so far) |
| `mcp` | MCP servers passed to the engine (unused so far) |

## Things that bit us

- **The bot token is only in `golem.yaml`.** On the iMac that file sits under
  `~/Documents`, which macOS privacy protection hides from an ssh session
  entirely — `cat` returns "Operation not permitted", so the token could not be
  read remotely. Migration therefore needs the token from the Discord Developer
  Portal (Reset Token) rather than a copy. The mini does not have this
  restriction; its sshd can read `~/Documents`.
- **`botName` must match `name`.** Otherwise the gateway silently ignores
  @mentions in servers and only answers DMs.
- **Two gateways must never share one token.** Discord allows the connection but
  both instances answer, so replies double up. Disable the old job before
  starting the new one.
- **`~/.golembot/fleet/*.json`** is written by every running gateway and is
  *outside* Documents, so it is readable even when the config is not. It gives
  name, port, pid, engine, model, version and assistant directory.
- **The gateway crash-loops with `KeepAlive` if the token is missing.**
  `setup-mini.sh` refuses to start a bot whose token is unset for that reason.
- **`discord.js` is a peer dependency and its absence is nearly silent.** The
  gateway starts, prints its banner, serves `/health`, and reports
  `Channels (0 connected)` with `Discord — Discord adapter requires discord.js`
  buried in the list. Health checks pass while the bot is deaf. `setup-mini.sh`
  installs it alongside `golembot`; a dry run on a fresh mini is what caught it.
- **A launchd `ProgramArguments` string is XML**, so `&&` in the command makes
  the plist unparseable and the job silently never loads. Use `;` with `set -e`.
  `plutil -lint <plist>` catches it.
- **Pasting a token twice is silent.** A double-paste into a hidden prompt
  stored 144 characters, and Discord answered only `An invalid token was
  provided.` A Discord bot token is ~72 chars — check the length before
  suspecting anything else. `cutover.sh` now reports the length it wrote.
- **Discord's picker resolves "@Strays" to the bot's ROLE, not the bot.** When a
  bot joins, Discord auto-creates a managed role with the same name (here
  `strays`, id `1532809294850818151`). Typing `@strays` autocompletes to that
  role, so the message carries `<@&roleId>` and never the bot's own
  `<@userId>` token — the stock adapter sets `mentioned=false`, and under
  `groupPolicy: mention-only` the gateway is silent with nothing in the log.
  Pasting the raw `<@1532808338402709645>` works, which makes it look like a
  flaky bot rather than a mention-parsing bug. Fixed by
  `patches/discord-role-mention.mjs`, which teaches the adapter that a role the
  bot holds counts as a mention (and strips the token from the text).
  `setup-mini.sh` re-applies it after every install, because upgrading golembot
  overwrites `dist/`. To check it survived:
  `ssh admin@171.66.240.175 'grep -c golembot-role-mention-patch /opt/homebrew/lib/node_modules/golembot/dist/channels/discord.js'`
- **The bot goes deaf after ten jobs in a busy channel.** `/health`, `/api/status`
  and Discord all say connected, the log shows `maxTurns (10) reached for group …,
  skipping` after each ignored message, and nothing else. That is the group loop
  valve with its silence-only reset; fixed by `patches/group-turn-reset.mjs` (see
  "Triage gate + model fallback"). Before the patch the only cure was a restart or
  an hour with nobody typing in the channel.
- **A gateway can sit "connected" for a day and receive nothing.** The fleet
  registry, `/health` and `/api/status` all report `connected` from cached
  state, so the only real liveness signal is the log's mtime. If it has not
  moved since the last known message, `launchctl kickstart -k` it.
- **`/api/status` returns the bot token in plaintext.** It is bound to
  127.0.0.1, but anything that reads it (a debugging session, a log paste)
  burns the token. Treat that endpoint as a secret.
- **The mini's Claude Code must be new enough for the pinned model.** Fable 5.1
  needs 2.1.251+; with 2.1.220 the bot answered every mention with `API Error:
  400 Claude Code 2.1.220 does not support this model`. The triage gate (Sonnet)
  kept working, so the log showed `triage respond` followed by the engine error.
  `setup-mini.sh` now upgrades the CLI (an npm global on the mini) when it is
  older than that.
- **The bot gets its own checkout, `~/hilma-bot`.** The mini's other two copies
  are not safe for it: `~/Documents/code/hilma` was 396 commits behind with
  uncommitted macplus edits, and `~/hilma-deploy` is the macplus services' deploy
  clone. Pushing works because `gh` is authenticated as bdecrem with `repo`
  scope and is wired in as the git credential helper.
- **Stock golembot never clears a session, and Fable never compacts.** One
  session per channel, resumed for 30 days: 339 turns and ~465k tokens of
  context on every call by 2026-09-13, which is where the onething bugs came
  from (and $10 questions). See "Reliability" — `patches/fresh-session.mjs`.
- **A CLAUDE.md `@import` cannot point outside the project directory.** Tested
  2026-09-13: an absolute path, a relative path and an in-project symlink to
  `~/hilma-bot/CLAUDE.md` all arrive at the model as an unexpanded `@…` line
  ("NOT FOUND"); a plain in-project file imports fine; `--add-dir` grants tool
  access but loads no CLAUDE.md. The only way to give the bot the repo's
  instructions is to run the CLI in the repo (`workdir`).
- **Changing the CLI's cwd orphans every stored session id.** Claude Code keeps
  transcripts per project directory, so `--resume <id>` from a different cwd
  fails ("session" in the error → stock golembot clears it and retries fresh,
  so it self-heals; we cleared `.golem/sessions.json` on deploy anyway).

