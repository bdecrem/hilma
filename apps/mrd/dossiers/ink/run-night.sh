#!/bin/bash
# The night of Dec 7, after ink/run-hist.sh (INKMINI-PLAN.md). One request at a time on the Studio. Restartable.
#   1. Inkmini makes Chile's acts list itself (free), to compare with Opus's list in ink/results-acts/.
#   2. Chile forward again on Inkmini with Opus's acts list as leads (ink/results-leads/); Opus decides three chunks from the new packets.
#   3. Colombia, forward then back2000 (day 3): with an acts list as leads, Opus's when ink/results-acts/ has one for Colombia,
#      else one Inkmini makes; Opus decides from the packets while the paid total stays under $48 (stop at $50 and tell Bart).
cd "$(dirname "$0")/.."
log() { echo "[$(date +%H:%M:%S)] $*" >> ink/logs/run-hist.log; }
has() { python3 -c "import json,sys; sys.exit(0 if json.load(open(sys.argv[1]))['output'] else 1)" "$1" 2>/dev/null; }
until grep -q "CHAIN DONE" ink/logs/run-hist.log 2>/dev/null; do sleep 60; done

python3 ink/ink.py acts chile --step forward --tag acts-ink >> ink/logs/run-acts-ink.log 2>&1
log "acts-ink chile finished"

python3 ink/ink.py forward chile --tag leads --leads acts >> ink/logs/run-forward-chile-leads.log 2>&1
log "forward chile leads finished"
if python3 ink/spent.py --room 3 --cap 48; then
  node cc/ink-opus.mjs chile --mode packet --step forward --tag leads-packet --from leads --leads acts --only life,liberty_a,expulsion_a >> ink/logs/run-opus-forward-chile-leads.log 2>&1
  echo "[$(date +%H:%M:%S)] forward chile leads (3 chunks) decided by Opus, $(python3 ink/spent.py) spent so far" >> ink/logs/run-opus.log
fi

for job in "forward fwd-packet" "back2000 back-packet"; do
  set -- $job
  L=acts
  if ! has ink/results-acts/acts-$1-colombia.json; then
    python3 ink/ink.py acts colombia --step $1 --tag acts-ink >> ink/logs/run-acts-ink.log 2>&1
    L=acts-ink
  fi
  if has ink/results-$L/acts-$1-colombia.json; then LEADS="--leads $L"; else LEADS=""; fi
  python3 ink/ink.py $1 colombia $LEADS >> ink/logs/run-$1-colombia.log 2>&1
  log "$1 colombia finished (leads: ${LEADS:-none})"
  if python3 ink/spent.py --room 12 --cap 48; then
    node cc/ink-opus.mjs colombia --mode packet --step $1 --tag $2 $LEADS >> ink/logs/run-opus-$1-colombia.log 2>&1
    echo "[$(date +%H:%M:%S)] $1 colombia decided by Opus, $(python3 ink/spent.py) spent so far" >> ink/logs/run-opus.log
  else
    echo "[$(date +%H:%M:%S)] NOT RUN, Opus on $1 colombia: $(python3 ink/spent.py) spent" >> ink/logs/run-opus.log
  fi
done
log "NIGHT DONE"
