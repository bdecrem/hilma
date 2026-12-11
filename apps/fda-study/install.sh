#!/bin/bash
# On the mini, once: the launchd job for the FDA study's site (port 3940) and its tunn3l tunnel (fda-study.tunn3l.sh).
# Secrets live in ~/.fda-study.env (chmod 600): FDA_STUDY_USERS ("Bart:code,Robert:"; an empty code means that person
# picks one at first sign-in) and FDA_STUDY_SECRET (a long random string that signs the sign-in cookie).
# The data lives in ~/fda-study (FDA_STUDY_DATA): study.db, built by the loaders in ingest/, and app.db.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LOGS="$HOME/Library/Logs/fda-study"
mkdir -p "$LOGS" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs/tunn3l"
test -f "$HOME/.fda-study.env" || { echo "missing ~/.fda-study.env"; exit 1; }
test -f "$HOME/fda-study/study.db" || { echo "missing ~/fda-study/study.db: run the loaders in ingest/ first"; exit 1; }

cat > "$HOME/Library/LaunchAgents/sh.fda-study.server.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>sh.fda-study.server</string>
  <key>ProgramArguments</key><array>
    <string>/bin/bash</string><string>-lc</string>
    <string>set -a; . \$HOME/.fda-study.env; set +a; exec /opt/homebrew/bin/node --no-warnings $HERE/server.mjs</string>
  </array>
  <key>WorkingDirectory</key><string>$HERE</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$LOGS/server.out.log</string>
  <key>StandardErrorPath</key><string>$LOGS/server.err.log</string>
  <key>EnvironmentVariables</key><dict>
    <key>HOME</key><string>$HOME</string>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>FDA_STUDY_PORT</key><string>3940</string>
  </dict>
</dict></plist>
PLIST

cat > "$HOME/Library/LaunchAgents/sh.tunn3l.fda-study.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>sh.tunn3l.fda-study</string>
  <key>ProgramArguments</key><array>
    <string>$HOME/.tunn3l/bin/tunn3l</string><string>http</string><string>3940</string><string>--subdomain</string><string>fda-study</string>
  </array>
  <key>WorkingDirectory</key><string>$HOME</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/tunn3l/tunnel-fda-study.out.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/tunn3l/tunnel-fda-study.err.log</string>
  <key>EnvironmentVariables</key><dict>
    <key>HOME</key><string>$HOME</string>
    <key>PATH</key><string>/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string>
  </dict>
</dict></plist>
PLIST

for job in sh.fda-study.server sh.tunn3l.fda-study; do
  launchctl bootout "gui/$(id -u)/$job" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/$job.plist"
done
sleep 4
curl -s -m 5 http://localhost:3940/fda-study/health; echo
