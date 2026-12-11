#!/bin/bash
# The Dec 7 chain on Inkmini (INKMINI-PLAN.md): forward and back2000 for Argentina and Chile, then the second reader on Costa Rica.
# One request at a time on the Studio, so one after the other. Restartable: finished chunks are skipped.
cd "$(dirname "$0")/.."
for job in "forward argentina" "forward chile" "back2000 argentina" "back2000 chile" "verify costa_rica"; do
  set -- $job
  python3 ink/ink.py $1 $2 >> ink/logs/run-$1-$2.log 2>&1
  echo "[$(date +%H:%M:%S)] $1 $2 finished" >> ink/logs/run-hist.log
done
echo "[$(date +%H:%M:%S)] CHAIN DONE" >> ink/logs/run-hist.log
