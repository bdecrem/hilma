#!/bin/bash
# On the mini, once: the launchd jobs for the check server (port 3950, also the web pages under /calm-filter/), its
# tunn3l tunnel (calm-mini.tunn3l.sh) and the daily trending job (6:10 AM Pacific, the mini's own time zone).
# Secrets live in ~/.calm-filter.env (chmod 600): CALM_FILTER_KEY (the extension's key, the same as on Vercel),
# CLAUDE_CODE_OAUTH_TOKEN (Bart's Claude login, the same token Sorge uses), and for the web pages CALM_SESSION_SECRET,
# CALM_INVITE_CODE (both made here with openssl when missing, never printed) and CALM_ADMIN_EMAILS.
# Data: ~/calm-filter/claims.db; the extension's download in ~/calm-filter/release/.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LOGS="$HOME/Library/Logs/calm-filter"
mkdir -p "$LOGS" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs/tunn3l"
test -f "$HOME/.calm-filter.env" || { echo "missing ~/.calm-filter.env"; exit 1; }
export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH
(cd "$HERE" && npm install --silent --no-audit --no-fund)
chmod 600 "$HOME/.calm-filter.env"
grep -q '^CALM_SESSION_SECRET=' "$HOME/.calm-filter.env" || echo "CALM_SESSION_SECRET=$(openssl rand -hex 32)" >> "$HOME/.calm-filter.env"
grep -q '^CALM_INVITE_CODE=' "$HOME/.calm-filter.env" || echo "CALM_INVITE_CODE=$(openssl rand -hex 8)" >> "$HOME/.calm-filter.env"
grep -q '^CALM_ADMIN_EMAILS=' "$HOME/.calm-filter.env" || echo "CALM_ADMIN_EMAILS=bdecrem@gmail.com" >> "$HOME/.calm-filter.env"
(set -a; . "$HOME/.calm-filter.env"; set +a; /opt/homebrew/bin/node --no-warnings "$HERE/release.mjs")

cat > "$HOME/Library/LaunchAgents/sh.calm.server.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>sh.calm.server</string>
  <key>ProgramArguments</key><array>
    <string>/bin/bash</string><string>-lc</string>
    <string>set -a; . \$HOME/.calm-filter.env; set +a; unset ANTHROPIC_API_KEY; exec /opt/homebrew/bin/node --no-warnings $HERE/server.mjs</string>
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
    <key>CALM_PORT</key><string>3950</string>
  </dict>
</dict></plist>
PLIST

cat > "$HOME/Library/LaunchAgents/sh.tunn3l.calm.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>sh.tunn3l.calm</string>
  <key>ProgramArguments</key><array>
    <string>$HOME/.tunn3l/bin/tunn3l</string><string>http</string><string>3950</string><string>--subdomain</string><string>calm-mini</string>
  </array>
  <key>WorkingDirectory</key><string>$HOME</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/tunn3l/tunnel-calm.out.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/tunn3l/tunnel-calm.err.log</string>
  <key>EnvironmentVariables</key><dict>
    <key>HOME</key><string>$HOME</string>
    <key>PATH</key><string>/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string>
  </dict>
</dict></plist>
PLIST

cat > "$HOME/Library/LaunchAgents/sh.calm.trending.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>sh.calm.trending</string>
  <key>ProgramArguments</key><array>
    <string>/bin/bash</string><string>-lc</string>
    <string>set -a; . \$HOME/.calm-filter.env; set +a; unset ANTHROPIC_API_KEY; exec /opt/homebrew/bin/node --no-warnings $HERE/trending.mjs</string>
  </array>
  <key>WorkingDirectory</key><string>$HERE</string>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>6</integer><key>Minute</key><integer>10</integer></dict>
  <key>StandardOutPath</key><string>$LOGS/trending.log</string>
  <key>StandardErrorPath</key><string>$LOGS/trending.log</string>
  <key>EnvironmentVariables</key><dict>
    <key>HOME</key><string>$HOME</string>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
</dict></plist>
PLIST

for job in sh.calm.server sh.tunn3l.calm sh.calm.trending; do
  launchctl bootout "gui/$(id -u)/$job" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/$job.plist"
done
sleep 4
curl -s -m 5 http://localhost:3950/health; echo
