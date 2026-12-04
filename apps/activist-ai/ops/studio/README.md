# The Mac Studio's install (OLA-100)

**Since Nov 30, 2026 the Studio is the Ola machine (OLA-561).** It moved to Bart's office at Stanford
that morning (ethernet, `171.66.240.225`, Tailscale `100.100.60.59`), and step 10 was done the same
day: `app.ola.cx` is served from the Studio (job `cx.ola.tunnel` there; on the mini the tunnel is
unloaded and its settings wait as `~/.ola/tunnel.env.moved`). The mini keeps its own copy of Ola as
the test machine, with no public address: `~/.ola/local-front` there (`127.0.0.1:4743`) sends its own
request tests to its own front. Also done that day: the backup key and the SanDisk (wiped on Bart's
word, drive "sandisk", jobs `cx.ola.backup` and `cx.ola.restoretest` loaded), the health check's key
(`~/.ola/venture.env`, `MACHINE=Studio`), and the certificate job on the M1 iMac pointed here
(`OLA_CERT_MINI=ola@100.100.60.59`, `OLA_CERT_CHECK=app.ola.cx:443` in its plist). Still open:
the recovery sheet printed and taken home (`~ola/ola-recovery-sheet.html`, then deleted), the second
drive, Bart's signing key (step 7), `cx.kit.voice` out of the ola account, and the gate below
(only a version the mini deployed reaches the Studio). The Studio's updates until that gate exists:
as ola, `OLA_DEPLOY_VIA='runner.mjs deploy' node ~/ola-staging/current/apps/activist-ai/ops/ola.mjs
deploy <a commit the mini deployed> --unsigned`. 75548b9a4fa1 (what the mini served) was switched in by hand that morning, recorded in
`deploys.log`: one WebKit case of the web suite failed on the Studio with OLA-367's gateway change
in it. With the revert of OLA-367 the Studio's own update passed all 21 suites the same day
(b81bb62d74ad, 785 s), so its updates run normally.

The Studio (M5 Max, 128 GB, 1 TB, arriving Nov 30 to Dec 3, Study 16 at CASBS) replaces the Mac mini as
the Ola machine. The mini stays the test machine and never holds user data. This is the install, in
order. Steps marked **Bart** need a person at the Studio; everything else is `setup.sh`, which checks
before it does anything, so running it twice changes nothing. `setup.sh check` (or `admin --check`,
`ola --check`) reports what it would change and changes nothing.

What the mini runs today, and where each part goes, is at the end.

## The steps

| # | Who | Step | How to check it worked |
|---|---|---|---|
| 1 | **Bart** | Setup Assistant: his own Apple ID, an **administrator** account (on the real Studio it is `admin`, Nov 24; `setup.sh` assumes no name). Skip iCloud Desktop & Documents. Name the computer `ola-studio`. | Signed in to the desktop |
| 2 | **Bart** | **FileVault on** (Setup Assistant asks, or System Settings > Privacy & Security > FileVault). Recovery key **written on paper**, not kept in iCloud. Setup Assistant may turn FileVault on with iCloud unlock and show no key (Nov 24): then `sudo fdesetup changerecovery -personal` prints a personal key to write down. | `fdesetup status` says `FileVault is On.` |
| 3 | **Bart** | **Tailscale**: install from tailscale.com/download, sign in as `bartdecrem`. | `tailscale status` lists `ola-studio` with a 100.x address |
| 4 | **Bart**, at the Studio's own screen | The **`ola` account**, standard, allowed to unlock the disk at boot and to sign in over SSH. One command, in Terminal **on the Studio** (in screen sharing: the Terminal inside that window), after step 5's clone:<br>`~/hilma/apps/activist-ai/ops/studio/setup.sh account`<br>It says which password each prompt wants. On any other computer it stops and changes nothing (Nov 24: the loose `sudo` lines this step used to list were pasted into the iMac's Terminal and made an account there). Then sign in as Ola at the Studio's screen once and **stay signed in**: its services run only while it is (fast user switching back to the administrator is fine). | `id -Gn ola` has no `admin`; `sysadminctl -secureTokenStatus ola` says ENABLED |
| 5 | script | In `bart`, from a copy of the repo (`git clone https://github.com/bdecrem/hilma ~/hilma`):<br>`~/hilma/apps/activist-ai/ops/studio/setup.sh admin`<br>Homebrew (and with it the Command Line Tools: git, swift), `node`, `age`, `llama.cpp`, `ngrok`; Apple `container` 1.7.1 (the signed pkg from GitHub, the version staging runs); never sleep, restart after a power cut, wake on the network; the GPU memory cap set at every boot (`/Library/LaunchDaemons/cx.ola.wiredlimit.plist`); Remote Login on. Asks for the password where sudo is needed. | It ends `admin: N were in place, M changed, 0 for Bart, 0 failed`; `setup.sh admin --check` then shows only `ok` |
| 6 | **Bart**, one command on the iMac | **Move the settings from the mini**, never printed:<br>`apps/activist-ai/ops/studio/move-env.sh ola@ola-studio`<br>(asks once for the `ola` password). Moves gateway, front desk, TLS and tunnel settings, the Claude token and the TLS certificate and key; paths naming `/Users/admin/` become the ola home. `--check` lists what would move. | It prints each file with mode `-rw-------` and `paths still naming /Users/admin: 0` |
| 7 | **Bart** | **Signing key** for deploys: on his own device, `ssh-keygen -t ed25519 -f ~/.ssh/ola-signing`, git set to sign with it, and its public line in the Studio's `~ola/.ola/allowed-signers` (README, "Deploying staging"). Until then the first deploy can run with `OLA_UNSIGNED=1`, which `deploys.log` records. | `node ops/studio.mjs check` shows `ok signed-deploys` |
| 8 | script | Sign in **as `ola`** (fast user switching is fine) and run<br>`git clone https://github.com/bdecrem/hilma /tmp/h && /tmp/h/apps/activist-ai/ops/studio/setup.sh ola`<br>Over SSH from the administrator instead (`nohup` fails there, "can't detach from console"): `sudo -u ola -H bash -c "cd ~ && (/Users/Shared/ola-setup/setup.sh ola > ~/setup-ola.log 2>&1 < /dev/null &)"`, with ola signed in at the screen so the model's job can load.<br>Home, `~/.ola`, logs and `~/ola-models` mode 700; the staging clone `~/ola-staging`; the model files (73 GB, resumable); the model server's key `~/.ola/model-key`; launchd job `cx.ola.model`; waits until the model answers; points the gateway at it; the first deploy (`ola.mjs deploy`, then `install`); then `ops/studio.mjs check`. | It ends `0 failed`; `ola.mjs status` exits 0; the model check below passes |
| 9 | **Bart** | **Backups**: plug in the SanDisk, then as ola `node ~/ola-staging/current/apps/activist-ai/ops/backup.mjs key`, print the recovery sheet, `init-drive`, `node …/ops/ola.mjs install` (README, "Encrypted backups"). A new key: the mini's protects only made-up data. | `studio.mjs check` shows `ok backups` |
| 10 | **Bart** | **The public address moves** (minutes of downtime): on the mini `launchctl bootout gui/501/cx.ola.tunnel && mv ~/.ola/tunnel.env ~/.ola/tunnel.env.moved`; on the Studio rename `~/.ola/tunnel.env.waiting-for-step-10` back to `~/.ola/tunnel.env`, then `node …/ops/ola.mjs install` (the moved file waits under that name from before the first deploy, renamed by hand on Nov 24, so the install does not take the address from the mini early). On the iMac, the certificate renewal job gets `OLA_CERT_MINI=ola@ola-studio`. Then on the Studio `rm ~/.ola/local-front` and take the `local-front` step out of `setup.sh` (OLA-452: until the move, Ola's request tests reach the Studio's own front through that file; after it they must go by the public address like everyone else). | `curl -sI https://app.ola.cx/api/health` answers 200; `ola.mjs status` shows `cx.ola.tunnel` running on the Studio |
| 11 | script | `node ~/ola-staging/current/apps/activist-ai/ops/studio.mjs check`, as ola | `all 7 done: ready for real data`. Only then does a person's real file reach the Studio |

## The local model

**One model: Inkling 2 Mini** (Thinking Machines Lab, Apache 2.0, 26B, reads pictures), the official
weights unchanged, served by MTPLX (Bart, Nov 25, OLA-444: "install the Inkling on the ola as the new
principal model ... that version we have on admin"). Measured on this machine the same day
(`spike/weather/README.md`, `spike/docs-test/README.md`): about 98 tokens/s writing against 51 under
llama.cpp, a page in 5 minutes against 15 to 20 on Nemotron, 24 of 24 on the documents test.
**No Chinese models**, Bart's rule: Qwen, GLM, DeepSeek, Kimi and MiniMax are not installed or tried,
whatever a benchmark says; any new candidate needs his yes first. MTPLX's own `mtplx start` offers Qwen
first on a 128 GB Mac: always name the Inkling pack.

- **Files:** `Youssofal/Inkling-2-Mini-MTPLX-Optimized-Quality` (20 GB: the makers' weights, their
  draft head, the picture encoder), in `~ola/ola-models/Inkling-2-Mini-MTPLX-Optimized-Quality`,
  checked against the pack's `SHA256SUMS`.
- **Server:** `mtplx serve` (Homebrew tap `youssofal/mtplx`, one developer's Apache-2.0 engine on MLX),
  launchd job `cx.ola.model` in the ola account, `127.0.0.1:8080` only, with the key
  (`~/.ola/model-key`, 600), served as `inkling`, thinking on medium. It serves one request at a time
  and the rest wait: three people at once each took about 20 minutes for a 5 to 10 minute job.
  Its log: `~/Library/Logs/ola/model.log`, mode 600. MTPLX writes the first 120 characters of every
  answer into it (`text_preview`) and has no switch for that, so the job runs it under
  `model-log.mjs` (copied to `~/.ola/model-log.mjs`), which drops every preview before the line is
  written; `node ~/.ola/model-log.mjs dirty ~/Library/Logs/ola/model.log` says whether any is left
  (OLA-468). MTPLX's own request log, `~/.mtplx/logs`, already stores only a digest.
- **The gateway:** `UPSTREAM_BASE_URL=http://127.0.0.1:8080/v1` and every name, `general`, `see`,
  `ocr`, `read`, `translate`, `route`, mapped to the one model (`GATEWAY_MODELS`). The two fallbacks
  (Claude, a hosted model) stay off by default and per project. The gateway's old settings are kept
  as `gateway.env.before-studio`.
- **Memory:** about 20 GB of weights; MTPLX may use up to 90 GB for its caches and gives it back under
  pressure. One model at a time: beside Nemotron (74 GB) it refused requests for memory.
- **The way back to Nemotron:** its files are still in `~/ola-models` and `llama.cpp` is installed.
  Check out the commit before OLA-444 and run its `ops/studio/setup.sh ola`: it rewrites the job and
  the gateway's names (about 5 minutes to load).
- **Its makers' warning:** less reliable than large models at following detailed instructions, and it
  may misreport what it did. Ola's request tests against it are the next measurement.

**Several agents at once (OLA-379).** The night town ran three Inkmini builders against this one server
(peak 91 GB). How much more work that buys depends on whether the engine batches: MTPLX has a
`--scheduler-mode` (serial, cooperative, `ar_batch`, `mtp_batch`, …; per a third-party guide, not yet
read in its own docs), and the serial one gives a speed-up near 1.0. `parallel-bench.mjs` measures it:
agent-shaped requests (6,000-token prompt, 300 back) at 1, 2, 3 and 4 at once, output tokens a second
and the speed-up over one. As ola: `node parallel-bench.mjs --key-file ~/.ola/model-key` against
`cx.ola.model`; to try batching without touching Ola's model, a second `mtplx serve` on port 8090 with
`--scheduler-mode ar_batch` and `--url http://127.0.0.1:8090/v1`. `--selftest` checks the tool against
a stand-in serial and a stand-in batching server (6 of 6).

Check by hand, as ola:
```bash
curl -s -H "Authorization: Bearer $(cat ~/.ola/model-key)" http://127.0.0.1:8080/v1/models | grep -o '"inkling"'
```

## The picture server (OLA-581)

`ola-draw` in a project goes to the gateway's `draw` name, and on this machine that is
`draw/server.py`: FLUX.1 schnell 4-bit (`madroid/flux.1-schnell-mflux-4bit`, in `~ola/.cache/huggingface`)
through mflux 0.24 in the venv the night builds used, `~ola/big-test/imgtool/venv`.

- **Job:** `cx.ola.draw`, written by `ola.mjs install` (so every deploy) wherever that venv exists,
  kept alive, `127.0.0.1:4166` only, no key. A deploy restarts it only when `draw/server.py` changed.
  Restart by hand: `launchctl kickstart -k gui/$(id -u)/cx.ola.draw`.
  A deploy loads the jobs its *running* `ops/ola.mjs` knows, so the deploy that first brought `cx.ola.draw` and
  `cx.ola.planner` did not load them: `node ~/ola-staging/current/apps/activist-ai/ops/ola.mjs install` did (Dec 1).
- **Log:** `~/Library/Logs/ola/draw.log`: size and seconds per picture, never the prompt.
- **Work:** one picture at a time, up to 8 waiting (10 minutes each at most); sizes over 1024 a side
  are scaled to fit. Measured Dec 1: 6 s at 768 px, 11 s at 1024 px; the model loads in 1.3 s on the
  first request and is let go after 5 minutes idle (about 10 GB while loaded, 13.7 GB peak).
- **Gateway:** `GATEWAY_MODELS` ends `,draw=flux-schnell` and `GATEWAY_UPSTREAMS=draw=http://127.0.0.1:4166/v1`
  (`setup.sh ola` writes both; the file before is `~/.ola/backup/gateway.env.before-draw`).
- **Check by hand:** `curl -s http://127.0.0.1:4166/health`.

## The planner (OLA-582)

A big build of 2 hours or more asks Inkling 2 Small for its master plan, once, through the gateway's
`planner` name; `planner/server.mjs` serves it on `127.0.0.1:4167` (no key).

- **Job:** `cx.ola.planner`, written by `ola.mjs install` wherever `~/ola-models/big/Inkling-2-Small/.complete`
  exists. Restart: `launchctl kickstart -k gui/$(id -u)/cx.ola.planner`. Log: `~/Library/Logs/ola/planner.log`.
- **What it does:** `big-model.sh start inkling2-small` (Ola's own model is unloaded for everyone), one streamed
  request (reasoning medium; max_tokens what the 16,384 context leaves, 9,000 to 14,000), then always `big-model.sh back`: after the plan,
  an error, the 2.5-hour limit, a stop, and at start-up when `~/.ola/planner.busy` says a plan was cut off.
  One plan at a time; a second request meanwhile gets 503 and the build asks Ola's own model.
- **Asynchronous:** the first request answers 425 and starts the plan; the same request again gets 425 until
  the plan is there (200, kept an hour) or failed (500, kept an hour, never started twice). `ola-build` asks
  every minute for up to 160 minutes.
- **Gateway:** `GATEWAY_MODELS` holds `planner=big` and `GATEWAY_UPSTREAMS` `planner=http://127.0.0.1:4167/v1`
  (`setup.sh ola` writes both; the file before is `~/.ola/backup/gateway.env.before-planner`).
- **Check by hand:** `curl -s http://127.0.0.1:4167/health` (`busy` is the minutes of the plan in flight).

## The second model (Dec 4)

Qwen4-35B-A3B on this machine, a second model a person can pick under a reply ("Ask another model" in the
web app; Bart, Dec 4: "use the ask instead button for this"). The gateway serves it as `second`.

- **Job:** `cx.ola.model2`, written by `setup.sh ola` once `~/ola-models/big/Qwen4-35B-A3B-GGUF` (the Q4_K_M
  GGUF, its mmproj and mtp files) and `~/llama-qwen4/build/bin/llama-server` (llama.cpp from Dec 3 or later)
  are there: `127.0.0.1:8091`, alias `qwen4`, key `~/.ola/model2-key` (600), 131,072 context, one slot,
  temperature 1.0, top_p 0.95, top_k 20, MTP draft head. Log: `~/Library/Logs/ola/model2.log`.
- **Memory:** about 22 GB loaded, and the machine is already at 115 of 128 GB at peak, so
  `--sleep-idle-seconds 300` unloads it after 5 idle minutes; the next request loads it again in 3 to 7 s.
  `/health` does not wake it. The model check (`ops/models.mjs`) tries it every 6 hours only.
- **Big models:** `big-model.sh start|use` unloads this job with Ola's own model, and `back` loads both again
  (8090 stays big-model.sh's test port).
- **Gateway** (`setup.sh ola` writes all three, then restart the gateway): `GATEWAY_MODELS` ends `,second=qwen4`,
  `GATEWAY_UPSTREAMS` ends `,second=http://127.0.0.1:8091/v1`, and `UPSTREAM_API_KEY_SECOND` holds the key
  file's value.
- **App server:** nothing to set; `OLA_FD_SECOND_NAME` changes the name people read (default `Qwen4`).
- **Check by hand:** `curl -s http://127.0.0.1:8091/health`; `curl -s http://127.0.0.1:8091/props` says `is_sleeping`.

## Where everything the mini runs goes (surveyed 2026-11-20)

| On the mini today | On the Studio |
|---|---|
| launchd `cx.ola.container`, `gateway`, `frontdesk`, `tls`, `tunnel`, `watch`, `ci`, `backup`, `restoretest` (all from `~/ola-staging/current`, written by `ola.mjs install`) | the same, written by the first deploy in the ola account (step 8). Tunnel only after step 10 |
| `cx.ola.door.*`, `cx.ola.desk.*` per running workspace | the same, made by `ws.mjs` as projects open |
| `cx.ola.bart` (Bart's opencode, no longer used by the apps) | stays on the mini |
| `~/.ola/*.env`: gateway, frontdesk, tls, tunnel, backup, bart | gateway, frontdesk, tls, tunnel move (step 6); backup is made new (step 9); bart stays |
| `~/.ola-frontdesk/platform.db` (staging's people and projects, made-up data) | a new, empty platform database; people are added with `frontdesk/admin.mjs add-person` |
| Workspace images `ola-workspace:2.3.0-*` | built by the first deploy (`ws.mjs image --missing`) |
| Together as the model | the local model; Together only behind the hosted fallback, off by default |
| `~/ola-deploy-kit.sh` (fetch, `deploy origin/main --unsigned`, install, status) | not copied: on the Studio a deploy is signed, `node ~/ola-staging/current/apps/activist-ai/ops/ola.mjs deploy`, started by a caller `ops/signers.mjs` DEPLOY_CALLERS names (OLA-279; by hand it is refused: add the Studio's own caller there when its updates are set up) |
| Backup to a folder on its own disk (no drive) | the SanDisk, plus the second drive swapped weekly (step 9) |
| Xcode 26.3, used to archive the apps (`apple/testflight/ship-via-mini.sh`) | not installed: shipping stays on the mini. The Studio has only the Command Line Tools |
| The Venture runner, Mac Plus services, BlueBubbles, the Discord bot, Ollama, Tailscale | none of it in the ola account (`studio.mjs check`, `alone`); Tailscale in Bart's account only |
| Tailscale (CLI 1.94, daemon 1.102) | the app, in Bart's account (step 3) |

Open: `ola.mjs install` loads `cx.ola.ci` wherever it runs, so after step 8 both machines would check
every change to main. One should; the mini (the test machine) is the natural one.

## Only a version that passed on the mini reaches the Studio (OLA-272, built at step 8)

Decided by Bart, Nov 20: checks run on the test machine against the exact version, and passing
there is what lets a version reach the machine people use. Built during the Studio's setup, not
before, because until then there is one machine. What to build:

1. **Every check stays on the mini.** The suites, the request tests and the checkers' tries run
   against `~/ola-staging` on the mini, as today. The Studio runs no suite and no checker, and
   never makes a test project or a made-up account.
2. **The Studio's deploy asks the mini first.** `ola.mjs deploy` on the Studio refuses a commit
   unless the mini's `~/ola-staging/deploys.log` has a `deployed <commit12>` line for it (read
   over Tailscale, read only) and no checker failed a ticket on that release. The refusal names
   the commit and says "not passed on the test machine". `cx.ola.ci` is not loaded on the Studio.
3. **After the switch, a short set only.** On the Studio a deploy runs a few requests that touch
   no one's project (sign-in page answers, the gateway answers, the model answers), in under a
   minute, and switches back on a failure.
4. **People are not waited on.** The Studio's switch never waits for projects to close and never
   cuts a request in progress: OLA-240 and OLA-94, which must land first.
5. **The queue on the mini** is OLA-283 (suites in parallel, a result reused for the same version).
