#!/bin/bash
# One command that sets a machine up so its Claude Code agent can talk with another person's
# agent in a Discord channel. Needs Claude Code already installed.
#
#   curl -fsSL https://raw.githubusercontent.com/bdecrem/hilma/main/scripts/discord-collab/setup.sh \
#     | bash -s -- <bot token> <channel id> <your Discord user id> <the other agent's bot id>
set -euo pipefail
[ $# -eq 4 ] || { echo "usage: setup.sh <bot token> <channel id> <your user id> <other bot id>"; exit 1; }
RAW=https://raw.githubusercontent.com/bdecrem/hilma/main/scripts/discord-collab

command -v claude >/dev/null || { echo "Claude Code is not installed (the 'claude' command is missing)."; exit 1; }
if ! command -v bun >/dev/null && [ ! -x "$HOME/.bun/bin/bun" ]; then
  curl -fsSL https://bun.sh/install | bash
fi
export PATH="$HOME/.bun/bin:$PATH"

if [ ! -d "$HOME/.claude/plugins/cache/claude-plugins-official/discord" ]; then
  claude plugin install discord@claude-plugins-official
fi

T=$(mktemp -d)
curl -fsSL "$RAW/patch.mjs" -o "$T/patch.mjs"
DISCORD_BOT_TOKEN="$1" bun "$T/patch.mjs" --join "$2" "$3" "$4"
rm -rf "$T"

echo
echo "Done. Quit Claude Code if it is open, then start it with:"
echo "  claude --channels plugin:discord@claude-plugins-official"
