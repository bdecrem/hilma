#!/bin/bash
# One screenshot of the Mac build: scripts/shot.sh <name> [launch args…]  →  build/shots/<name>.png
# A second copy of the app is launched silent and in the background, given six seconds, captured
# by its own window id, and quit. A copy Bart has open is never touched (it used to be killed).
set -euo pipefail
cd "$(dirname "$0")/.."
name=$1; shift
app="build/dd/Build/Products/Debug-maccatalyst/Wrong Note.app"
mkdir -p build/shots
before=$(pgrep -x "Wrong Note" | sort | tr '\n' ' ' || true)
# OFFSCREEN=1: the app draws the screen itself (`-OffscreenShot`, -Route stage or covers only)
# and quits; a window capture fails while the screen is locked, this does not. FULL=1 keeps the
# picture at 2x (the cover sheet); otherwise it is cut down to 1400 px on its long side.
if [ -n "${OFFSCREEN:-}" ]; then
  # The sandbox writes only in the app's container: the picture lands in its tmp and moves here.
  drawn="$HOME/Library/Containers/com.bartdecrem.WrongNote/Data/tmp/$name.png"
  out="build/shots/$name.png"
  rm -f "$drawn"
  open -n -g "$app" --args -Silent 1 -Offline 1 -ProgressFile "${PROGRESS:-/tmp/wrongnote-shot-progress.json}" -OffscreenShot "$name.png" "$@"
  for _ in $(seq 1 40); do [ -f "$drawn" ] && break; sleep 0.5; done
  [ -f "$drawn" ] || { echo "no picture"; exit 1; }
  sleep 0.5
  mv "$drawn" "$out"
  [ -n "${FULL:-}" ] || sips -Z 1400 "$out" >/dev/null
  echo "build/shots/$name.png"
  exit 0
fi
[ -x build/winid ] || swiftc -O -o build/winid ../takt/scripts/winid.swift
open -n -g "$app" --args -Silent 1 -Offline 1 -ProgressFile "${PROGRESS:-/tmp/wrongnote-shot-progress.json}" "$@"
pid=""
for _ in $(seq 1 20); do
  for p in $(pgrep -x "Wrong Note" || true); do
    # Only a copy started from this folder's build: another checkout's screenshot copy is not ours.
    case " $before " in *" $p "*) ;; *) ps -o args= -p "$p" | grep -qF "$PWD/$app" && pid=$p ;; esac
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
