# If the computers are gone: how to bring everything back

You need three things:

1. **A backup drive** (the folders `ola-backups`, `casbs-agents-backups` and `project-backups`).
2. **The printed "Ola backups: the recovery key" page.** Its public half starts `age1hr3r9suc7` and ends `lu8smv83wz`.
   The same key opens every copy on the drive.
3. **Your GitHub sign-in** (`bdecrem`), for the code.

The quickest way: on the new Mac, sign in to Claude Code, plug in the drive, and say "follow recovery.md on the
backup drive". Type the key from the paper yourself (step 2); do not paste it into a chat.

## What is on the drive

| Folder on the drive | What it brings back |
|---|---|
| `ola-backups` | Ola: every project with its files and databases, the accounts and sign-ins, the published sites |
| `casbs-agents-backups` | casbs.ola.cx: accounts, conversations, projects, papers, uploads |
| `project-backups/gami` | GAMI (Frances): the database and papers, and the Almanac's accounts, chats and charts |
| `project-backups/hannelore` | Hannelore (Jim): the library, the documents, accounts and chats |
| `project-backups/fda-study` | FDA study (Robert): the database, the 2026 dossier, reports |
| `project-backups/mrd` | MRD (Ian): every table and source file of the online database, and the working files |
| `project-backups/settings-studio`, `settings-mini`, `settings-imac` | the passwords and keys the sites run on |

Copies are made every night: your projects at 2:15, Ola at 3:30, CASBS at 4:10.
Kept on each drive: the last 3 nights, one from each of the 2 weeks before, and the last one of the month before.

**Not on the drive:** the code (GitHub has it), the AI models (downloaded again, 73 GB or more), and the Claude
sign-in (you sign in again).

## 1. Prepare the new Mac

A Mac Studio with 128 GB is needed for Ola's own models. Everything else runs on any recent Mac.

Install Homebrew from https://brew.sh, then:

```bash
brew install age node git gh sqlite
```

```bash
gh auth login
```

```bash
git clone https://github.com/bdecrem/hilma ~/hilma-deploy
```

For Ola itself, follow the steps in `apps/activist-ai/ops/studio/README.md` as well; section 4 says where they change.

## 2. Put the key in place

Make the file, type the `AGE-SECRET-KEY-…` line from the paper into it, save with Control-O, Return, Control-X:

```bash
mkdir -p ~/.ola/backup && (umask 077; nano ~/.ola/backup/key)
```

This must print the public half that is on the paper:

```bash
age-keygen -y ~/.ola/backup/key
```

## 3. Open the copies

This opens the newest copy of each into `~/restore` and puts every database back under its own name. Change `DRIVE`
if the drive has another name. It needs about 30 GB. (The same script is on the drive too.)

```bash
bash ~/hilma-deploy/scripts/backup/open-copies.sh /Volumes/OlaBackup1 ~/restore
```

Settings files go into your home folder. On one new computer, take them from both:

```bash
cd ~/restore/settings-mini && cp -p .sorge.env .almanac.env .fda-study.env ~/ && cp -Rp .tunn3l ~/
```

```bash
cp -p ~/restore/settings-studio/.casbs-agents.env ~/
```

```bash
cp -p ~/restore/settings-imac/.env.local ~/hilma-deploy/.env.local
```

These files name the old home folders (`/Users/ola`, `/Users/admin`). Where the new one differs, change the path in
the file.

## 4. Bring each one back

### CASBS (casbs.ola.cx)

```bash
git clone https://github.com/bdecrem/Casbs-agents ~/casbs-agents && mv ~/restore/casbs-agents ~/casbs-agents-data
```

```bash
bash ~/casbs-agents/ops/install.sh
```

Works when http://localhost:4810/health says `ok` and you can sign in at https://casbs.ola.cx.

### GAMI and the Almanac

```bash
mv ~/restore/gami/GAMI ~/GAMI && mv ~/restore/gami/almanac ~/almanac && bash ~/hilma-deploy/apps/almanac/install.sh
```

### Hannelore

```bash
mv ~/restore/hannelore/sorge ~/sorge && bash ~/hilma-deploy/apps/sorge/install.sh
```

### FDA study

```bash
mv ~/restore/fda-study/fda-study ~/fda-study && bash ~/hilma-deploy/apps/fda-study/install.sh
```

The public addresses (ola.cx/hannelore, ola.cx/fda-study, almanac.tunn3l.sh) come back by themselves once the
install script has started the tunnel: they follow the settings in `~/.tunn3l`, not the computer. Make sure the old
computer's tunnels are not still running.

Claude inside the Almanac, Hannelore and CASBS uses a Claude sign-in. If it answers with a sign-in error, run
`claude setup-token` and put the new token in the settings file.

### MRD

The MRD's database is online (its own Supabase project) and ola.cx/mrd runs on Vercel, so losing the computers does
not take it down: only its working files need putting back, from `~/restore/mrd/apps/mrd` and
`~/restore/settings-imac/apps/mrd/.env` into `apps/mrd` of the checkout. If the online database itself is lost:

1. Make a new, empty Supabase project, and its tables with `supabase db push` (the command is in `apps/mrd/README.md`).
2. Load the copy, with the new project's address and service key:
   `MRD_RESTORE_URL=… MRD_RESTORE_KEY=… python3 scripts/backup/mrd-restore.py ~/restore/mrd`
3. Run the three lines it prints in the new project's SQL editor.
4. Put the new address and keys in `apps/mrd/.env` and in Vercel (project `hilma`, the `MRD_SUPABASE_*` settings), and redeploy.

### Ola (app.ola.cx)

1. Follow `apps/activist-ai/ops/studio/README.md`, steps 1 to 5: the `ola` account, disk encryption, the programs.
2. Signed in as `ola`, in place of step 6, put the settings back, then continue with step 8 (it downloads the models
   and starts the services):

   ```bash
   cd ~/restore/settings-studio && rm -rf .ola/ws .ola/gw .ola/launchd && cp -Rp .ola ~/ && chmod 700 ~/.ola
   ```

3. Stop the app server and put the accounts back. `platform` is `~/restore/ola/platform`:

   ```bash
   launchctl bootout gui/$(id -u)/cx.ola.frontdesk; mkdir -p ~/.ola-frontdesk && cp -Rp ~/restore/ola/platform/frontdesk/. ~/.ola-frontdesk/ && cp -p ~/restore/ola/platform/platform.db ~/.ola-frontdesk/
   ```

4. Put every project back:

   ```bash
   cd ~/ola-staging/current/apps/activist-ai && for p in ~/restore/ola/projects/*; do id=$(basename "$p"); node workspace/ws.mjs create "$id" && node workspace/ws.mjs load-snapshot "$id" "$p"; done
   ```

5. Start everything: `node ops/ola.mjs install`, then `node ops/ola.mjs status`.

The agent's own past conversations inside a project are in that project's `files.tar`, under `.ola`. They are not put
back by step 4: unpack them by hand with the project stopped.

## 5. Start the backups again on the new computers

- Plug in the drive. On its screen, macOS asks whether `node` may use a removable volume: click **Allow**. Until
  someone does, every nightly copy waits without an error.
- Your projects' nightly copy runs on the iMac: `scripts/backup/projects.sh`, launchd `sh.hilma.project-backups`. Its
  addresses for the other two computers are at the top of the script.

## What has been tried, and what has not

Tried on 2026-12-15, with only the backup drive and fresh code from GitHub, in a separate folder on the Studio:

- `open-copies.sh` opened Ola, CASBS, GAMI, Hannelore and the FDA study.
- Hannelore (1,718 documents), the Almanac, the FDA study and CASBS each started from their copy and showed their
  sign-in page. All their databases passed SQLite's own check.
- Ola's restore test: all 475 files matched, the accounts database opened, and one project was put into a new
  workspace and compared with the original. It repeats every Sunday at 5:00 with another project.
- The settings copies were opened to the end and hold the files they should.

Not tried:

- The whole of it on an empty computer, and typing the key from the paper.
- Signing in as a real person on a restored site, and the public addresses moving to another computer.
- Ola's services started from restored settings, and all 31 projects put back at once.
- Loading the MRD into a new Supabase project.
