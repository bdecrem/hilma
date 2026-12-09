#!/bin/bash
# On the mini: pull hilma, install deps, restart Sorge. From anywhere:
#   ssh admin@171.66.240.175 'bash ~/hilma-deploy/apps/sorge/update.sh'
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH
cd "$(dirname "$0")"
git -C "$(git rev-parse --show-toplevel)" pull -q --ff-only
npm install --silent --no-audit --no-fund
node check/fat.mjs   # refuses page text about how the library was made
launchctl kickstart -k "gui/$(id -u)/sh.sorge.server" 2>/dev/null || echo "not installed yet: run install.sh"
sleep 3
curl -s -m 5 http://localhost:3930/hannelore/health || echo "(no answer on 3930 yet)"
echo
