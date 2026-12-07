#!/bin/bash
# Opus decides from Inkmini's packets (cc/ink-opus.mjs --step), one stage after the other as ink/run-hist.sh finishes each.
# Stops before a stage that could take the paid total past $48 (INKMINI-PLAN.md: stop at $50 and tell Bart).
cd "$(dirname "$0")/.."
for job in "forward argentina fwd-packet" "forward chile fwd-packet" "back2000 argentina back-packet" "back2000 chile back-packet"; do
  set -- $job
  until grep -q "$1 $2 finished" ink/logs/run-hist.log 2>/dev/null; do sleep 60; done
  if ! python3 ink/spent.py --room 15 --cap 48; then
    echo "[$(date +%H:%M:%S)] STOPPED before $1 $2: $(python3 ink/spent.py) spent" >> ink/logs/run-opus.log
    exit 0
  fi
  node cc/ink-opus.mjs $2 --mode packet --step $1 --tag $3 >> ink/logs/run-opus-$1-$2.log 2>&1
  python3 ink/grade_hist.py $1 > /dev/null 2>&1
  python3 ink/grade_hist.py $1 --tag $3 > /dev/null 2>&1
  echo "[$(date +%H:%M:%S)] $1 $2 decided by Opus, $(python3 ink/spent.py) spent so far" >> ink/logs/run-opus.log
done
echo "[$(date +%H:%M:%S)] OPUS CHAIN DONE" >> ink/logs/run-opus.log
