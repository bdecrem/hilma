#!/bin/bash
# One screenshot of the Mac build: scripts/shot.sh <name> [launch args…]  →  build/shots/<name>.png
# A second copy of the app is launched silent and in the background, given six seconds, captured
# by its own window id, and quit. A copy Bart has open is never touched (it used to be killed).
set -euo pipefail
cd "$(dirname "$0")/.."
name=$1; shift
app="build/dd/Build/Products/Debug-maccatalyst/Wrong Note.app"
mkdir -p build/shots
[ -x build/winid ] || swiftc -O -o build/winid ../takt/scripts/winid.swift
before=$(pgrep -x "Wrong Note" | sort | tr '\n' ' ' || true)
open -n -g "$app" --args -Silent 1 -Offline 1 -ProgressFile "${PROGRESS:-/tmp/wrongnote-shot-progress.json}" "$@"
pid=""
for _ in $(seq 1 20); do
  for p in $(pgrep -x "Wrong Note" || true); do
    case " $before " in *" $p "*) ;; *) pid=$p ;; esac
  done
  [ -n "$pid" ] && break
  sleep 0.5
done
[ -n "$pid" ] || { echo "the app did not start"; exit 1; }
sleep "${WAIT:-6}"
win=$(build/winid "Wrong Note" "$pid" | awk '{split($2,a,"x"); print a[1]*a[2], $1}' | sort -n | tail -1 | cut -d' ' -f2)
screencapture -x -o -l "$win" "build/shots/$name.png"
sips -Z 1400 "build/shots/$name.png" >/dev/null
kill "$pid" 2>/dev/null || true
echo "build/shots/$name.png"
