#!/bin/bash
# Opens the newest copy of everything on a backup drive into one folder, ready to be put in place: the first
# step of docs/recovery.md. Needs the key from the printed sheet in ~/.ola/backup/key.
#   open-copies.sh <drive> <empty folder> [name …]
# Names: ola casbs-agents gami hannelore fda-study mrd settings-studio settings-mini settings-imac (none: all).
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin
[ $# -ge 2 ] || { echo "usage: open-copies.sh <drive> <folder> [name …]"; exit 2; }
DRIVE="$1" TO="$2"; shift 2
KEY="${OLA_BACKUP_KEY:-$HOME/.ola/backup/key}"
test -s "$KEY" || { echo "no key at $KEY: type it from the printed sheet first"; exit 1; }
[ $# -gt 0 ] || set -- ola casbs-agents gami hannelore fda-study mrd settings-studio settings-mini settings-imac
mkdir -p "$TO"; chmod 700 "$TO"
failed=""
for name in "$@"; do
  case "$name" in
    ola) from="$DRIVE/ola-backups" ;;
    casbs-agents) from="$DRIVE/casbs-agents-backups" ;;
    *) from="$DRIVE/project-backups/$name" ;;
  esac
  copy="$(ls -t "$from"/*.tar.age 2>/dev/null | head -1 || true)"
  [ -n "$copy" ] || { echo "$name: NO COPY in $from"; failed="$failed $name"; continue; }
  [ ! -e "$TO/$name" ] || { echo "$name: $TO/$name is already there, left alone"; continue; }
  mkdir "$TO/$name"
  if ! age -d -i "$KEY" "$copy" | tar -xpf - -C "$TO/$name"; then
    echo "$name: FAILED to open $copy"; failed="$failed $name"; continue
  fi
  # the databases travel as _databases/<path>.db.backup: back to <path>.db
  n=0
  if [ -d "$TO/$name/_databases" ]; then
    while IFS= read -r b; do
      rel="${b#"$TO/$name/_databases/"}"
      mkdir -p "$TO/$name/$(dirname "$rel")"
      mv "$b" "$TO/$name/${rel%.backup}"
      n=$((n + 1))
    done < <(find "$TO/$name/_databases" -name '*.db.backup')
    rm -rf "$TO/$name/_databases"
  fi
  echo "$name: opened $(basename "$copy"), $(du -sh "$TO/$name" | cut -f1 | tr -d ' ')$([ "$n" = 0 ] || echo ", $n databases")"
done
[ -z "$failed" ] || { echo "NOT OPENED:$failed"; exit 1; }
