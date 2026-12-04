#!/bin/sh
# After the high-thinking run: redo any chunk that came back empty (ink.py skips finished ones).
cd "$(dirname "$0")/.."
while pgrep -f "ink/run-all.sh" >/dev/null || pgrep -f "ink/run-high.sh" >/dev/null; do sleep 30; done
python3 ink/ink.py code argentina
python3 ink/ink.py sources costa_rica
echo "FIX DONE"
