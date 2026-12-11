#!/bin/bash
# Dec 8, after Bart's yes to about $80 in all: Opus finishes what the $50 stop held back (INKMINI-PLAN.md).
#   1. Chile's last back2000 chunk decided by Opus.  2. Opus's own acts list for Colombia back to 2000.
#   3. Colombia forward, then back2000: Opus decides from Inkmini's packets with the acts list and 8 fetches of its own.
# Stops before a Colombia pass that could take the paid total past $88.
cd "$(dirname "$0")/.."
log() { echo "[$(date +%H:%M:%S)] $* ($(python3 ink/spent.py) spent)" >> ink/logs/run-day.log; }
has() { python3 -c "import json,sys; sys.exit(0 if json.load(open(sys.argv[1]))['output'] else 1)" "$1" 2>/dev/null; }

node cc/ink-opus.mjs chile --mode packet --step back2000 --tag back-packet --only expulsion_b >> ink/logs/run-opus-back2000-chile.log 2>&1
python3 ink/grade_hist.py back2000 > /dev/null 2>&1; python3 ink/grade_hist.py back2000 --tag back-packet > /dev/null 2>&1
log "chile expulsion_b decided"

has ink/results-acts/acts-back2000-colombia.json || node cc/ink-opus.mjs colombia --mode scratch --step back2000 --only acts --tag acts >> ink/logs/run-acts-opus.log 2>&1
log "acts back2000 colombia finished"

for job in "forward fwd-packet" "back2000 back-packet"; do
  set -- $job
  L=acts; has ink/results-acts/acts-$1-colombia.json || L=acts-ink
  if ! python3 ink/spent.py --room 17 --cap 88; then log "STOPPED before $1 colombia"; exit 0; fi
  node cc/ink-opus.mjs colombia --mode packet --step $1 --tag $2 --leads $L --fill 8 >> ink/logs/run-opus-$1-colombia.log 2>&1
  log "$1 colombia decided by Opus (leads: $L)"
done
log "DAY DONE"
