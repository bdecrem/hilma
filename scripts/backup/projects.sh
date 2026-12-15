#!/bin/bash
# Nightly encrypted copies of Bart's own projects (the list he gave on 2026-12-15) onto the backup drive on
# the Mac Studio. Runs on the iMac M4 (launchd sh.hilma.project-backups, 2:15 AM), which can reach the Mac
# mini, the Studio and the MRD's online database.
#
#   scripts/backup/projects.sh [gami] [hannelore] [fda-study] [mrd] [settings-studio] [settings-mini] [settings-imac]
#   (no names: all of them)
#
# The settings-* copies are the passwords and keys the sites run on, and their launchd jobs: without them a
# new computer has the data but cannot start the sites. They go from machine to machine only as a stream into
# age, never onto a disk unencrypted and never into a log. How to bring everything back: docs/recovery.md.
#
# To add a project: one line in the case at the bottom, and its name in ALL.
# Each database is copied with SQLite's own .backup (safe while the app runs), checked, and packed as
# _databases/<its path>.backup beside the rest of the folder. Everything is one file, encrypted with age to the
# same key as Ola's backups (~/.ola/backup/key on the Studio; the printed recovery sheet). A copy gets its final
# name only after it has been decrypted to the end and holds every database. Restore, on the Studio:
#   age -d -i ~/.ola/backup/key <file> | tar -xf - -C <empty folder>
# then move each _databases/<path>.db.backup to <path>.db.
# Left out: caches, Python environments, a browser profile with sign-ins, old local copies.
# Kept: the last 7 days, and Sunday's copies for 5 weeks.
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MINI=(ssh -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=30 -o HostKeyAlias=171.66.240.175 admin@100.95.51.98)
STUDIO=(ssh -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=30 ola@100.100.60.59)
DRIVE=/Volumes/OlaBackup1
DEST="$DRIVE/project-backups"
MIRROR="$HOME/.backups/mrd-mirror"
STAMP="$(date -u +%Y-%m-%dT%H%M%SZ)"
ALL="gami hannelore fda-study mrd settings-studio settings-mini settings-imac"

pack_mini() { # folders in the mini's home folder -> a tar on stdout
  "${MINI[@]}" "bash -s -- $*" <<'REMOTE'
set -euo pipefail
cd ~
stage="$(mktemp -d "$HOME/.project-backup.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/_databases"
n=0
for dir in "$@"; do
  while IFS= read -r db; do
    to="$stage/_databases/$db.backup"
    mkdir -p "$(dirname "$to")"
    sqlite3 "$db" ".backup '$to'" </dev/null
    [ "$(sqlite3 "$to" 'PRAGMA quick_check' </dev/null)" = ok ] || { echo "damaged copy of $db" >&2; exit 1; }
    n=$((n + 1))
  done < <(find "$dir" \( -name .chrome-profile -o -name venv -o -name cache -o -name backups -o -name node_modules \) -prune -o -name '*.db' ! -name '*.before-*' -size +0 -print)
done
echo "$n" > "$stage/_databases/COUNT"
tar -cf - --exclude '*/.chrome-profile' --exclude '*/venv' --exclude '*/cache' --exclude '*/backups' \
  --exclude '*/node_modules' --exclude '*.db' --exclude '*.db-wal' --exclude '*.db-shm' "$@" -C "$stage" _databases
REMOTE
}
pack_mrd() { # the online database and its files, and this machine's working files that are not in GitHub
  python3 "$ROOT/scripts/backup/mrd.py" "$MIRROR" >&2 || return 1
  tar -cf - --exclude '*/.venv' --exclude '*/node_modules' --exclude '*/.env*' -C "$MIRROR" tables files -C "$ROOT" apps/mrd
}

# Not copied: the Claude login (sign in again) and the backup key itself (it is on the printed sheet).
pack_settings_studio() {
  "${STUDIO[@]}" "cd ~ && tar -cf - --exclude .ola/backup/key --exclude .ola/claude-oauth-token --exclude .ola/compare --exclude '*.before-*' --exclude '*.sock' .ola .casbs-agents.env .kit-voice-secret .tunn3l Library/LaunchAgents"
}
pack_settings_mini() {
  "${MINI[@]}" "cd ~ && tar -cf - --exclude .tunn3l/daemon .sorge.env .almanac.env .fda-study.env .tunn3l Library/LaunchAgents"
}
pack_settings_imac() {
  tar -cf - -C "$ROOT" .env.local apps/mrd/.env
}

store() { # name, the command that packs it
  local name="$1" out="$DEST/$1/$1-$STAMP.tar.age"; shift
  "${STUDIO[@]}" "mount | grep -q ' on $DRIVE ' && mkdir -p '$DEST/$name'" || { echo "the backup drive is not plugged into the Studio"; return 1; }
  "$@" | "${STUDIO[@]}" "/opt/homebrew/bin/age -r \"\$(cat ~/.ola/backup/key.pub)\" -o '$out.part'" || return 1
  "${STUDIO[@]}" "bash -s -- '$name' '$out'" <<'REMOTE' || return 1
set -euo pipefail
name="$1" out="$2"
list="$(mktemp)"; trap 'rm -f "$list"' EXIT
/opt/homebrew/bin/age -d -i ~/.ola/backup/key "$out.part" | tar -tf - > "$list"
case "$name" in
  settings-studio) need='.ola/gateway.env .ola/frontdesk.env .ola/tunnel.env .ola/tls.env .casbs-agents.env' ;;
  settings-mini) need='.sorge.env .almanac.env .fda-study.env' ;;
  settings-imac) need='.env.local apps/mrd/.env' ;;
  *) need='' ;;
esac
if [ -n "$need" ]; then
  have=0 want=0
  for f in $need; do want=$((want + 1)); ! grep -qx "$f" "$list" || have=$((have + 1)); done
elif [ "$name" = mrd ]; then
  have=$(grep -c '^tables/.*\.jsonl$' "$list" || true) want=19
else
  have=$(grep -c '^_databases/.*\.db\.backup$' "$list" || true)
  want=$(/opt/homebrew/bin/age -d -i ~/.ola/backup/key "$out.part" | tar -xOf - _databases/COUNT)
fi
[ "$have" -ge "$want" ] && [ "$have" -gt 0 ] || { echo "$name: the copy holds $have of $want databases, tables or settings files: not kept"; exit 1; }
mv "$out.part" "$out"
# the last 7 days, and Sundays for 5 weeks
find "$(dirname "$out")" -name "$name-*.part" -mtime +1 -delete
find "$(dirname "$out")" -name "$name-*.tar.age" -mtime +35 -delete
find "$(dirname "$out")" -name "$name-*.tar.age" -mtime +7 | while IFS= read -r f; do
  [ "$(stat -f %Sm -t %u "$f")" = 7 ] || rm -f "$f"
done
echo "$name: $(du -h "$out" | cut -f1 | tr -d ' '), $(wc -l < "$list" | tr -d ' ') files, $have databases, tables or settings files, read back"
REMOTE
}

[ $# -gt 0 ] || set -- $ALL
failed=""
for p in "$@"; do
  case "$p" in
    gami) store gami pack_mini GAMI almanac ;; # the Almanac is the app over GAMI
    hannelore) store hannelore pack_mini sorge ;;
    fda-study) store fda-study pack_mini fda-study ;;
    mrd) store mrd pack_mrd ;;
    settings-studio) store settings-studio pack_settings_studio ;;
    settings-mini) store settings-mini pack_settings_mini ;;
    settings-imac) store settings-imac pack_settings_imac ;;
    *) echo "unknown project: $p"; false ;;
  esac || failed="$failed $p"
done
# the drive explains itself: the instructions and the script that opens the copies (no secrets in either)
for f in docs/recovery.md scripts/backup/open-copies.sh; do
  "${STUDIO[@]}" "cat > '$DRIVE/$(basename "$f")'" < "$ROOT/$f" || failed="$failed $(basename "$f")"
done
echo "$STAMP $([ -z "$failed" ] && echo "all copied: $*" || echo "FAILED:$failed")"
[ -z "$failed" ]
