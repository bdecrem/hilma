#!/bin/bash
# On the mini: pull hilma, install deps, rebuild the extension's download, restart the check server. From anywhere:
#   ssh admin@171.66.240.175 'bash ~/hilma-deploy/apps/calm-filter/server/update.sh'
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH
cd "$(dirname "$0")"
git -C "$(git rev-parse --show-toplevel)" pull -q --ff-only
npm install --silent --no-audit --no-fund
(set -a; . "$HOME/.calm-filter.env"; set +a; node --no-warnings release.mjs)
launchctl kickstart -k "gui/$(id -u)/sh.calm.server" 2>/dev/null || echo "not installed yet: run install.sh"
sleep 3
curl -s -m 5 http://localhost:3950/health || echo "(no answer on 3950 yet)"
echo
