#!/bin/bash
# The record engine's check: a Stage song whose band is a real recording (`BandData.record`).
# Makes a synthetic record (clicks on uneven beats, 110 → 125 → 105 bpm, 2 s of lead-in), puts it
# in the app as song-synctest, builds the Mac app into apps/takt/build/dd, renders it offline and
# measures:
#   sync      the piano scheduled on every beat against the record's click, every beat (≤ 2 ms, no
#             trend), after a count-in
#   pause     the same across a pause and resume
#   seek      a seek to bar 9 lands on that bar's click (beat 32 of the file)
#   pitch     cents: 50 raises your keys by 50 cents
#   identity  at the file's rate the record's samples come out as the file's
# then takes the synctest files out of the tree and out of the built app again (regenerates the
# project, re-signs the app ad hoc with its own entitlements so it still launches sandboxed).
#
#   scripts/takt/record-synctest.sh            # from the repo root; ~30 s after an up-to-date build
#   scripts/takt/record-synctest.sh --keep     # leave the synctest song in the app
#
# Never touches /Applications/Takt.app: it launches the build-dir app in the background (the Mac
# build is sandboxed, so the renders go to its container's tmp/).
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT=$PWD
TAKT=$ROOT/apps/takt
KEEP=${1:-}
WORK=$(mktemp -d "${TMPDIR:-/tmp}/record-synctest.XXXX")
TOOL=$WORK/record-synctest
C=$HOME/Library/Containers/com.bartdecrem.Takt/Data/tmp
APP=$TAKT/build/dd/Build/Products/Debug-maccatalyst/Takt.app
mkdir -p "$C"

cleanup() {
  if [ "$KEEP" != "--keep" ]; then
    rm -f "$TAKT/Takt/Sounds/rec-synctest.caf" "$TAKT/Takt/Content/song-synctest.json" "$TAKT/Takt/Content/song-synctest-sharp.json"
    (cd "$TAKT" && xcodegen generate >/dev/null)
    # An incremental build never takes a deleted resource out of the product.
    if ls "$APP"/Contents/Resources/*synctest* >/dev/null 2>&1; then
      rm -f "$APP"/Contents/Resources/*synctest*
      codesign --force --sign - --preserve-metadata=entitlements,requirements,flags,runtime "$APP" 2>/dev/null
    fi
    echo "synctest files removed from the tree and the built app"
  fi
}
trap cleanup EXIT

swiftc -O "$ROOT/scripts/takt/record-synctest.swift" -o "$TOOL"
"$TOOL" make "$TAKT" "$WORK/rec-synctest.wav"
afconvert -f caff -d alac "$WORK/rec-synctest.wav" "$TAKT/Takt/Sounds/rec-synctest.caf"
(cd "$TAKT" && xcodegen generate >/dev/null && xcodebuild -project Takt.xcodeproj -scheme Takt \
  -destination 'platform=macOS,variant=Mac Catalyst' -derivedDataPath build/dd CODE_SIGN_STYLE=Manual \
  CODE_SIGN_IDENTITY="-" AD_HOC_CODE_SIGNING_ALLOWED=YES PROVISIONING_PROFILE_SPECIFIER="" build \
  | grep -E "error:|BUILD (SUCCEEDED|FAILED)")

render() {  # name seconds rate script
  rm -f "$C/$1.wav"
  open -W -g -n --stdout "$C/$1.log" --stderr "$C/$1.log" "$APP" --args -Silent 1 -SampleRate "$3" \
    -RenderTo "$C/$1.wav" -RenderSeconds "$2" -RenderScript "$4"
  [ -s "$C/$1.wav" ] || { echo "render $1 failed:"; cat "$C/$1.log"; exit 1; }
}

SONG="0:song=song-synctest/chords"
FILLS=$("$TOOL" fills 0 71 | sed 's/^0:/0.002:/; s/,0:/,0.002:/g')
SEEK_FILLS=$("$TOOL" fills 32 71 | sed 's/^0:/14.002:/; s/,0:/,14.002:/g')

# The piano note alone, starting on a known frame: play at 0.5 s applies on the chunk at 24576
# frames (0.512 s), and the note on tick 0 sounds from that frame. `sync` places every note of the
# runs below by matching this one's attack.
render sc-note 2 48000 "$SONG,0.001:mute=drums,0.002:fill=60@0.8@0@3,0.5:play"
NOTE="$C/sc-note.wav 0.512"

# The run from a count-in, with and without the record (the record rides the drums fader).
render sc-a 42 48000 "$SONG,0.001:countin=4,$FILLS,0.01:play"
render sc-b 42 48000 "$SONG,0.0015:mute=drums,0.001:countin=4,$FILLS,0.01:play"
echo "== sync, from a count-in, every beat"
"$TOOL" sync "$C/sc-a.wav" "$C/sc-b.wav" $NOTE

# A pause and a resume, then a seek to bar 9 (tick 384) with a count-in.
SCRIPT="$SONG,0.001:countin=4,$FILLS,0.01:play,8:pause,9:play,14:seek=384,14.001:countin=4,$SEEK_FILLS,14.01:play"
render sc-c 34 48000 "$SCRIPT"
render sc-d 34 48000 "$SONG,0.0015:mute=drums,${SCRIPT#$SONG,}"
echo "== pause at 8 s, resume at 9 s"
"$TOOL" sync "$C/sc-c.wav" "$C/sc-d.wav" $NOTE 0 14
echo "== seek to bar 9 at 14 s (the piano starts on bar 9's first beat, the record's beat 32)"
"$TOOL" sync "$C/sc-c.wav" "$C/sc-d.wav" $NOTE 14 -v | awk 'NR<=6 || /PASS|FAIL/'

echo "== pitch"
render sc-e 2 48000 "$SONG,0.001:mute=drums,0.1:on=69@0.8"
render sc-f 2 48000 "0:song=song-synctest-sharp/chords,0.001:mute=drums,0.1:on=69@0.8"
"$TOOL" pitch "$C/sc-e.wav" "$C/sc-f.wav"

echo "== identity (render at the file's 44.1 kHz)"
render sc-g 30 44100 "$SONG,0.01:play"
"$TOOL" identity "$C/sc-g.wav" "$WORK/rec-synctest.wav" -6

rm -f "$C"/sc-*.wav "$C"/sc-*.log
rm -rf "$WORK"
