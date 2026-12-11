#!/bin/bash
# On the mini: pull hilma and restart the FDA study's site. From anywhere:
#   ssh admin@171.66.240.175 'bash ~/hilma-deploy/apps/fda-study/update.sh'
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH
cd "$(dirname "$0")"
git -C "$(git rev-parse --show-toplevel)" pull -q --ff-only
launchctl kickstart -k "gui/$(id -u)/sh.fda-study.server" 2>/dev/null || echo "not installed yet: run install.sh"
sleep 3
curl -s -m 5 http://localhost:3940/fda-study/health || echo "(no answer on 3940 yet)"
echo
