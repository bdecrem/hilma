#!/bin/bash
# The six-version test, in the checklist's order, until the plan's limit. Restartable: finished jobs are skipped.
#   nohup test6/go.sh > test6/logs/go.log 2>&1 &
cd "$(dirname "$0")/.."
REPO=$(cd ../../.. && pwd)
W=${W:-3}

publish() {   # the checklist and the results, committed and pushed
  python3 test6/test6.py grade --md > test6/logs/grade.txt 2>&1
  (cd "$REPO" && git add apps/mrd/TEST-STEPS-2026-12-15.md apps/mrd/dossiers/test6 && \
    git commit -q -m "MRD test: $1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git pull -q --rebase && git push -q) || echo "publish: nothing to commit or push failed"
}

stage() {     # $1 country, $2 job, $3.. checks to run side by side for both research sets
  local c=$1 j=$2; shift 2
  local pids=()
  for ck in "$@"; do for r in ink claude; do
    node cc/test6.mjs "$c" "$j" "$r" "$ck" --workers "$W" >> "test6/logs/$c-$j-$r-$ck.log" 2>&1 &
    pids+=($!)
  done; done
  local hit=0
  for p in "${pids[@]}"; do wait "$p"; [ $? -eq 3 ] && hit=1; done
  publish "$c $j: $* done"
  [ $hit -eq 1 ] && { echo "$(date +%T) plan limit hit: stopping"; exit 3; }
}

for cj in "chile dossier" "chile update" "chile backcheck" "argentina update" "argentina backcheck"; do
  set -- $cj
  echo "$(date +%T) == $1 $2"
  stage "$1" "$2" quotes readerA
  stage "$1" "$2" readerB redo
done
echo "$(date +%T) all stages done (Argentina's dossier needs its research first)"
