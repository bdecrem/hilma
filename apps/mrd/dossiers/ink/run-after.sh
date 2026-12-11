#!/bin/bash
# After ink/run-night.sh: the one chunk of Chile's back2000 that never started on Dec 7 (the database connection dropped while its
# job was being written, 17:46), on Inkmini and then decided by Opus while the paid total stays under $48.
cd "$(dirname "$0")/.."
until grep -q "NIGHT DONE" ink/logs/run-hist.log 2>/dev/null; do sleep 60; done
python3 ink/ink.py back2000 chile --only expulsion_b >> ink/logs/run-back2000-chile.log 2>&1
echo "[$(date +%H:%M:%S)] back2000 chile expulsion_b finished" >> ink/logs/run-hist.log
if python3 ink/spent.py --room 1.5 --cap 48; then
  node cc/ink-opus.mjs chile --mode packet --step back2000 --tag back-packet --only expulsion_b >> ink/logs/run-opus-back2000-chile.log 2>&1
  echo "[$(date +%H:%M:%S)] back2000 chile expulsion_b decided by Opus, $(python3 ink/spent.py) spent so far" >> ink/logs/run-opus.log
fi
python3 ink/grade_hist.py back2000 > /dev/null 2>&1; python3 ink/grade_hist.py back2000 --tag back-packet > /dev/null 2>&1
echo "[$(date +%H:%M:%S)] AFTER DONE" >> ink/logs/run-hist.log
