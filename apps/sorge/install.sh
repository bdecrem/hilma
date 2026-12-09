#!/bin/bash
# On the mini, once: the launchd job for the Sorge server (port 3930) and its tunn3l tunnel (sorge.tunn3l.sh).
# Secrets live in ~/.sorge.env (chmod 600): SORGE_USERS ("Bart:…,Jim:…"), SORGE_SECRET (a long random string that
# signs the sign-in cookie), CLAUDE_CODE_OAUTH_TOKEN (Bart's Max login, the same token the Almanac uses).
# The data lives in ~/sorge (SORGE_DATA): library.db, app.db, docs/. The server creates library.db on first start.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LOGS="$HOME/Library/Logs/sorge"
mkdir -p "$LOGS" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs/tunn3l"
test -f "$HOME/.sorge.env" || { echo "missing ~/.sorge.env"; exit 1; }
export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH
(cd "$HERE" && npm install --silent --no-audit --no-fund)

cat > "$HOME/Library/LaunchAgents/sh.sorge.server.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>sh.sorge.server</string>
  <key>ProgramArguments</key><array>
    <string>/bin/bash</string><string>-lc</string>
    <string>set -a; . \$HOME/.sorge.env; set +a; unset ANTHROPIC_API_KEY; exec /opt/homebrew/bin/node --no-warnings $HERE/server.mjs</string>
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
    <key>SORGE_PORT</key><string>3930</string>
  </dict>
</dict></plist>
PLIST

cat > "$HOME/Library/LaunchAgents/sh.tunn3l.sorge.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>sh.tunn3l.sorge</string>
  <key>ProgramArguments</key><array>
    <string>$HOME/.tunn3l/bin/tunn3l</string><string>http</string><string>3930</string><string>--subdomain</string><string>sorge</string>
  </array>
  <key>WorkingDirectory</key><string>$HOME</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/tunn3l/tunnel-sorge.out.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/tunn3l/tunnel-sorge.err.log</string>
  <key>EnvironmentVariables</key><dict>
    <key>HOME</key><string>$HOME</string>
    <key>PATH</key><string>/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string>
  </dict>
</dict></plist>
PLIST

for job in sh.sorge.server sh.tunn3l.sorge; do
  launchctl bootout "gui/$(id -u)/$job" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/$job.plist"
done
sleep 4
curl -s -m 5 http://localhost:3930/hannelore/health; echo
