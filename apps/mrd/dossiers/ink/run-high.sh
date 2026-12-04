#!/bin/sh
# After the main run: Chile once more with thinking set to high, to see what more thinking buys.
cd "$(dirname "$0")/.."
while pgrep -f "ink/run-all.sh" >/dev/null; do sleep 30; done
python3 ink/ink.py code chile --effort high --tag high
echo "HIGH DONE $(date)"
