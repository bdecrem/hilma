#!/bin/bash
# One screenshot of the Mac build: scripts/shot.sh <name> [launch args…]  →  build/shots/<name>.png
# The app is launched silent, given six seconds, captured by window id, and quit.
set -euo pipefail
cd "$(dirname "$0")/.."
name=$1; shift
app="build/dd/Build/Products/Debug-maccatalyst/Wrong Note.app"
mkdir -p build/shots
[ -x build/winid ] || swiftc -O -o build/winid ../takt/scripts/winid.swift
pkill -f "Wrong Note.app/Contents/MacOS" 2>/dev/null || true
open -n "$app" --args -Silent 1 "$@"
sleep "${WAIT:-6}"
win=$(build/winid "Wrong Note" | awk '{split($2,a,"x"); print a[1]*a[2], $1}' | sort -n | tail -1 | cut -d' ' -f2)
screencapture -x -o -l "$win" "build/shots/$name.png"
sips -Z 1400 "build/shots/$name.png" >/dev/null
pkill -f "Wrong Note.app/Contents/MacOS" 2>/dev/null || true
echo "build/shots/$name.png"
