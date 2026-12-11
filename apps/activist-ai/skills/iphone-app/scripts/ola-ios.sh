#!/bin/bash
# ola-ios: make, build and run a small SwiftUI iPhone app on this Mac, for Ola's iphone-app skill.
#
#   bash ola-ios.sh check              is this Mac ready (Xcode, an iPhone simulator, disk space)
#   bash ola-ios.sh new  "Name"        a new app from the template, in the folder ./Name
#   bash ola-ios.sh build Name         build it for the iPhone simulator; on failure the first errors, file:line
#   bash ola-ios.sh run   Name         build, start a simulator if none is on, install, open, take a screenshot
#   bash ola-ios.sh open  Name         show the simulator on screen, with the app open, for the person
#   bash ola-ios.sh phone Name [TEAM]  put it on the person's own iPhone (signing with their Apple team)
#
# Output is short on purpose: a small model reads it. Exit 0 when it worked, 1 when the app's code
# needs a fix (the errors are printed), 2 when this Mac is missing something (one plain sentence).
# Build files go to $TMPDIR/ola-ios/<app>, never into the project, and are wiped before each build.
# It never downloads a simulator or anything else, and never quits or restarts anything.

set -u
CMD="${1:-}"
ARG="${2:-}"
STATE="${TMPDIR:-/tmp}"
STATE="${STATE%/}/ola-ios"
NEED_KB=$((3 * 1024 * 1024))   # 3 GB free before a build

say() { printf '%s\n' "$*"; }
stop() { say "$*"; exit 2; }

ready() {
  [ "$(uname -s)" = "Darwin" ] || stop "iPhone apps are made in the Ola Mac app, with the project on that Mac; this computer cannot build them."
  local dev
  dev="$(xcode-select -p 2>/dev/null)" || stop "Xcode is not installed on this Mac. Install Xcode from the App Store, open it once, then ask me again."
  case "$dev" in *CommandLineTools*) stop "Only Apple's command-line tools are installed, not Xcode. Install Xcode from the App Store, open it once, then ask me again." ;; esac
  xcodebuild -version >/dev/null 2>&1 || stop "Xcode is installed but not set up yet. Open Xcode once and agree to its license, then ask me again."
  xcrun simctl list runtimes available 2>/dev/null | grep -q '^iOS' || stop "Xcode has no iPhone simulator yet. In Xcode, open Settings, then Components, and get the iOS simulator, then ask me again."
  xcrun simctl list devices available 2>/dev/null | grep -q 'iPhone' || stop "Xcode has no iPhone simulator device. In Xcode, open Window, then Devices and Simulators, and add an iPhone, then ask me again."
  local free
  free="$(df -k "$HOME" | awk 'NR==2 {print $4}')"
  if [ -n "$free" ] && [ "$free" -lt "$NEED_KB" ]; then
    stop "This Mac has only $((free / 1024 / 1024)) GB of free disk space; building an iPhone app needs about 3 GB. Free up some space, then ask me again."
  fi
}

# The app's folder: the argument, or the only folder here with App.xcodeproj in it.
appdir() {
  local d="$ARG"
  if [ -z "$d" ]; then
    [ -d App.xcodeproj ] && d="." || d="$(ls -d */App.xcodeproj 2>/dev/null | head -2)"
    [ "$(printf '%s\n' "$d" | grep -c .)" = "1" ] || { say "Say which app: bash ola-ios.sh $CMD <folder>"; exit 1; }
    d="${d%/App.xcodeproj}"
  fi
  [ -d "$d/App.xcodeproj" ] || { say "No app in $d (no App.xcodeproj there). Make one first: bash ola-ios.sh new \"Name\""; exit 1; }
  APP="$(cd "$d" && pwd)"
  NAME="$(basename "$APP")"
  BUNDLE="$(grep -m1 'PRODUCT_BUNDLE_IDENTIFIER' "$APP/App.xcodeproj/project.pbxproj" | sed -E 's/.*= "?([^";]+)"?;.*/\1/')"
  KEY="$(printf '%s' "$APP" | shasum | cut -c1-10)"
  DD="$STATE/$KEY"
  LOG="$STATE/$KEY.log"
}

cmd_new() {
  [ -n "$ARG" ] || { say "Give the app a name: bash ola-ios.sh new \"Repair Requests\""; exit 1; }
  local here src folder slug
  here="$(cd "$(dirname "$0")/.." && pwd)"
  src="$here/assets/template"
  folder="$(printf '%s' "$ARG" | tr -cd 'A-Za-z0-9 ' | awk '{for (i = 1; i <= NF; i++) printf "%s", toupper(substr($i, 1, 1)) substr($i, 2)}')"
  [ -n "$folder" ] || folder="MyApp"
  [ ! -e "$folder" ] || { say "$folder already exists here. Change that app, or pick another name."; exit 1; }
  slug="$(printf '%s' "$folder" | tr 'A-Z' 'a-z')"
  cp -R "$src" "$folder" && chmod -R u+w "$folder" || { say "Could not copy the template into $folder."; exit 1; }
  local f esc
  esc="$(printf '%s' "$ARG" | sed 's/[\/&"]/\\&/g')"
  for f in "$folder/App.xcodeproj/project.pbxproj" "$folder/Sources/ContentView.swift"; do
    sed -e "s/__NAME__/$esc/g" -e "s/__BUNDLE__/cx.ola.myapps.$slug/g" "$f" > "$f.tmp" && mv "$f.tmp" "$f"
  done
  say "Made $folder/ from the template. Write the app's Swift files in $folder/Sources/ (every .swift file there is built; ContentView is the first screen). Then: bash ola-ios.sh run $folder"
}

cmd_build() {
  ready
  appdir
  mkdir -p "$STATE"
  rm -rf "$DD"
  # The first errors only, as file:line: message, with the line of code under each.
  if xcodebuild -project "$APP/App.xcodeproj" -scheme App -configuration Debug \
      -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DD" \
      ARCHS=arm64 ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO \
      -quiet build > "$LOG" 2>&1; then
    rm -rf "$DD/Build/Intermediates.noindex" "$DD/Index.noindex" "$DD/Logs"
    [ -n "${QUIET:-}" ] || say "Built $NAME."
    return 0
  fi
  local errs
  errs="$(grep -E '^/.+:[0-9]+:[0-9]+: error: ' "$LOG" | awk '!seen[$0]++' | head -5)"
  say "It does not build yet. Fix these in the code, then run the same command again:"
  if [ -n "$errs" ]; then
    printf '%s\n' "$errs" | while IFS= read -r l; do
      local file line msg code
      file="$(printf '%s' "$l" | cut -d: -f1)"
      line="$(printf '%s' "$l" | cut -d: -f2)"
      msg="$(printf '%s' "$l" | sed -E 's/^[^:]+:[0-9]+:[0-9]+: error: //')"
      code="$(sed -n "${line}p" "$file" 2>/dev/null | sed -E 's/^[[:space:]]+//' | cut -c1-120)"
      say "- ${file#*/$NAME/}:$line: $msg"
      [ -n "$code" ] && say "    $code"
    done
  else
    grep -E 'error:|error -|failed' "$LOG" | grep -v '^\*\*' | awk '!seen[$0]++' | head -5 | sed -E "s#$APP/##g; s/^/- /"
  fi
  rm -rf "$DD"
  exit 1
}

# The simulator to use: one already on (an iPhone), else the one used last, else an iPhone of the newest iOS.
device() {
  UDID="$(xcrun simctl list devices booted 2>/dev/null | grep 'iPhone' | grep -oE '[0-9A-F]{8}-[0-9A-F-]{27}' | head -1)"
  [ -n "$UDID" ] && return 0
  local last
  last="$(cat "$STATE/device" 2>/dev/null)"
  if [ -n "$last" ] && xcrun simctl list devices available | grep -q "$last"; then
    UDID="$last"
  else
    local lines
    lines="$(xcrun simctl list devices available | awk '/^-- iOS/ {sec = $0} /iPhone/ && sec != "" {print sec "|" $0}')"
    lines="$(printf '%s\n' "$lines" | grep -F -e "$(printf '%s\n' "$lines" | tail -1 | cut -d'|' -f1)")"
    UDID="$( (printf '%s\n' "$lines" | grep -E 'iPhone [0-9]+ Pro \(' ; printf '%s\n' "$lines") | grep -oE '[0-9A-F]{8}-[0-9A-F-]{27}' | head -1)"
  fi
  [ -n "$UDID" ] || stop "Xcode has no iPhone simulator device. In Xcode, open Window, then Devices and Simulators, and add an iPhone, then ask me again."
  printf '%s' "$UDID" > "$STATE/device"
  xcrun simctl boot "$UDID" >/dev/null 2>&1
  xcrun simctl bootstatus "$UDID" -b >/dev/null 2>&1 || stop "The iPhone simulator did not start. Try again in a minute."
}

cmd_run() {
  QUIET=1 cmd_build || exit $?
  local product="$DD/Build/Products/Debug-iphonesimulator/App.app"
  [ -d "$product" ] || { say "The build made no app (see $LOG)."; exit 1; }
  device
  xcrun simctl status_bar "$UDID" override --time 9:41 >/dev/null 2>&1
  xcrun simctl install "$UDID" "$product" >>"$LOG" 2>&1 || { say "The app could not be put on the simulator: $(tail -2 "$LOG" | tr '\n' ' ')"; exit 1; }
  xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE" >>"$LOG" 2>&1 || { say "The app did not open on the simulator: $(tail -2 "$LOG" | tr '\n' ' ')"; exit 1; }
  sleep 4
  if ! xcrun simctl spawn "$UDID" launchctl list 2>/dev/null | grep -q "UIKitApplication:$BUNDLE"; then
    say "It builds, but the app closed by itself right after it opened (it crashed). Look in Sources/ for a force unwrap (!), an index past the end of an array, or fatalError, fix it, and run again."
    exit 1
  fi
  mkdir -p "$APP/screenshots"
  local n=1
  while [ -e "$APP/screenshots/screen-$n.png" ]; do n=$((n + 1)); done
  local shot="$APP/screenshots/screen-$n.png"
  xcrun simctl io "$UDID" screenshot --type=png "$shot" >/dev/null 2>&1 || { say "It runs, but the screenshot failed."; exit 1; }
  rm -rf "$DD/Build/Intermediates.noindex"
  say "It builds and runs. Screenshot of the first screen: ${shot#$PWD/}"
}

cmd_open() {
  appdir
  mkdir -p "$STATE"
  device
  xcrun simctl launch "$UDID" "$BUNDLE" >/dev/null 2>&1 || { say "The app is not on the simulator yet. Run it first: bash ola-ios.sh run $NAME"; exit 1; }
  # Xcode 26 and earlier show a simulator in Simulator.app; Xcode 27 shows it in Device Hub.
  local apps viewer=""
  apps="$(dirname "$(xcode-select -p)")/Applications"
  for v in Simulator DeviceHub; do [ -d "$apps/$v.app" ] && { viewer="$apps/$v.app"; break; }; done
  [ -n "$viewer" ] || stop "Xcode's simulator window was not found. Open Xcode, then Window, then Devices and Simulators, to see it."
  open "$viewer" --args -CurrentDeviceUDID "$UDID" || stop "The simulator window did not open."
  say "The simulator is open on screen with $NAME in it: click through it as on a phone."
}

# Putting the app on the person's own iPhone: signed with their Apple team (Xcode, Settings, Accounts).
cmd_phone() {
  ready
  appdir
  local team="${3:-}"
  if [ -z "$team" ]; then
    team="$(defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier 2>/dev/null | grep -oE 'teamID = "?[A-Z0-9]{10}' | grep -oE '[A-Z0-9]{10}$' | awk '!seen[$0]++')"
    [ -n "$team" ] || team="$(defaults read com.apple.dt.Xcode IDEProvisioningTeams 2>/dev/null | grep -oE 'teamID = "?[A-Z0-9]{10}' | grep -oE '[A-Z0-9]{10}$' | awk '!seen[$0]++')"
    if [ -z "$team" ]; then
      stop "To put the app on your iPhone, Xcode needs your Apple account: open Xcode, Settings, Accounts, and sign in with your Apple ID; then ask me again."
    fi
    if [ "$(printf '%s\n' "$team" | grep -c .)" != "1" ]; then
      say "Your Mac has more than one Apple team: $(printf '%s' "$team" | tr '\n' ' ')"
      say "Ask the person which one to use, in one plain question, then run: bash ola-ios.sh phone $NAME <TEAM>"
      exit 2
    fi
  fi
  local phone
  phone="$(xcrun devicectl list devices 2>/dev/null | grep -i 'iphone' | grep -i 'physical' | grep -vi 'unavailable' | grep -iE 'available|connected' | grep -oE '[0-9A-F]{8}-[0-9A-F-]{27}|[0-9a-f-]{36}' | head -1)"
  [ -n "$phone" ] || stop "This Mac cannot reach your iPhone right now. Unlock it, plug it into this Mac with a cable (tap Trust if it asks), then ask me again."
  local dd="$STATE/$KEY-phone" bundle
  bundle="$BUNDLE.$(printf '%s' "$team" | tr 'A-Z' 'a-z')"
  rm -rf "$dd"
  mkdir -p "$STATE"
  # A Mac whose Xcode has no Apple account signed in can still sign with an installed profile that
  # covers every app made here (app ID <team>.cx.ola.myapps.*); with none, Xcode signs by itself.
  local sign=(-allowProvisioningUpdates) f prof=""
  for f in "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"/*.mobileprovision; do
    [ -f "$f" ] || continue
    if security cms -D -i "$f" 2>/dev/null | grep -q ">$team\.cx\.ola\.myapps\.\*<"; then
      prof="$(security cms -D -i "$f" 2>/dev/null | plutil -extract Name raw - 2>/dev/null)"; break
    fi
  done
  [ -n "$prof" ] && sign=(CODE_SIGN_STYLE=Manual "PROVISIONING_PROFILE_SPECIFIER=$prof" "CODE_SIGN_IDENTITY=Apple Development")
  if ! xcodebuild -project "$APP/App.xcodeproj" -scheme App -configuration Debug -destination 'generic/platform=iOS' \
      -derivedDataPath "$dd" "${sign[@]}" DEVELOPMENT_TEAM="$team" PRODUCT_BUNDLE_IDENTIFIER="$bundle" \
      -quiet build > "$LOG" 2>&1; then
    say "It did not build for the iPhone: $(grep -E 'error' "$LOG" | head -3 | tr '\n' ' ')"
    exit 1
  fi
  xcrun devicectl device install app --device "$phone" "$dd/Build/Products/Debug-iphoneos/App.app" >>"$LOG" 2>&1 || stop "The iPhone did not take the app. Unlock it and try again; the first time, on the iPhone open Settings, General, VPN and Device Management, and trust your Apple account."
  xcrun devicectl device process launch --device "$phone" "$bundle" >>"$LOG" 2>&1 || { grep -q 'Locked' "$LOG" && { say "The app is on your iPhone. The phone is locked, so it could not be opened for you: unlock it and tap $NAME."; exit 0; }; } || stop "The app is on your iPhone, but it did not open. On the iPhone, open Settings, General, VPN and Device Management, trust your Apple account, then open the app."
  say "The app is on your iPhone and open."
}

case "$CMD" in
  check) ready; say "This Mac is ready to build iPhone apps." ;;
  new) cmd_new ;;
  build) cmd_build ;;
  run) cmd_run ;;
  open) cmd_open ;;
  phone) cmd_phone "$@" ;;
  *) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
