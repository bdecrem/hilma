#!/bin/bash
# Day 3 (INKMINI-PLAN.md): Colombia, forward then back2000, with the recipe of days 1 and 2: Inkmini researches, Opus decides from
# its packets. Starts when ink/run-hist.sh is done (one request at a time on the Studio). The Opus step is skipped when it could take
# the paid total past $48 (stop at $50 and tell Bart); it can be run later, the packets are built from Inkmini's files. Restartable.
cd "$(dirname "$0")/.."
until grep -q "CHAIN DONE" ink/logs/run-hist.log 2>/dev/null; do sleep 60; done
for job in "forward fwd-packet" "back2000 back-packet"; do
  set -- $job
  python3 ink/ink.py $1 colombia >> ink/logs/run-$1-colombia.log 2>&1
  echo "[$(date +%H:%M:%S)] $1 colombia finished" >> ink/logs/run-hist.log
  if python3 ink/spent.py --room 12 --cap 48; then
    node cc/ink-opus.mjs colombia --mode packet --step $1 --tag $2 >> ink/logs/run-opus-$1-colombia.log 2>&1
    echo "[$(date +%H:%M:%S)] $1 colombia decided by Opus, $(python3 ink/spent.py) spent so far" >> ink/logs/run-opus.log
  else
    echo "[$(date +%H:%M:%S)] NOT RUN, Opus on $1 colombia: $(python3 ink/spent.py) spent" >> ink/logs/run-opus.log
  fi
done
echo "[$(date +%H:%M:%S)] COLOMBIA DONE" >> ink/logs/run-hist.log
