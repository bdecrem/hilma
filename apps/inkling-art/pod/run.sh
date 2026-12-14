#!/bin/bash
# The rounds. Runs inside the pod after setup.sh. DEADLINE = unix time by which everything must be done.
set -u
cd /work/code
DEADLINE=${DEADLINE:?}
TRIES=${TRIES:-6}
SEED=1234
log() { echo "[$(date +%H:%M:%S)] $*"; }
left() { echo $(( DEADLINE - $(date +%s) )); }

up_ports() {  # ports whose server answers; $1 = all | lora
  local out=""
  for g in 0 1 2 3 4 5; do
    [ "$1" = lora ] && [ $g -lt 3 ] && continue
    p=$((8000 + g))
    curl -sf localhost:$p/v1/models > /dev/null && out="$out,$p"
  done
  echo "${out#,}"
}
load_lora() {  # $1 = name; loads /work/adapters/$1 into every LoRA server; prints the ports that took it
  local ok=""
  for p in $(up_ports lora | tr , ' '); do
    code=$(curl -s -o /work/logs/load_$1_$p.txt -w '%{http_code}' -X POST localhost:$p/v1/load_lora_adapter \
      -H 'Content-Type: application/json' -d "{\"lora_name\":\"$1\",\"lora_path\":\"/work/adapters/$1\"}")
    [ "$code" = 200 ] && ok="$ok,$p"
  done
  echo "${ok#,}"
}

log "waiting for vLLM"
while [ -z "$(up_ports all)" ]; do sleep 10; [ $(left) -lt 0 ] && { log "deadline before vLLM came up"; exit 1; }; done
sleep 60   # let the other servers finish starting
ALL=$(up_ports all); log "servers up: $ALL"
while [ ! -f /usr/local/lib/python3*/dist-packages/playwright/__init__.py ] && ! python3 -c "import playwright" 2>/dev/null; do sleep 5; done
sleep 20

log "round 0: untouched model, $TRIES tries per training prompt"
python3 generate.py --model base --set train --tries $TRIES --out /work/runs/r0 --ports $ALL
python3 score.py --dir /work/runs/r0 --ports $ALL
python3 select_best.py --dirs /work/runs/r0 --out /work/data/train_r0.jsonl && touch /work/data/train_r0.jsonl.ready

log "held-out, untouched model"
python3 generate.py --model base --set held --tries 1 --seed $SEED --out /work/runs/held-base --ports $ALL
python3 score.py --dir /work/runs/held-base --ports $ALL

log "waiting for lora1"
while [ ! -f /work/adapters/lora1/DONE ]; do sleep 10; [ $(left) -lt 600 ] && { log "no lora1 before deadline"; exit 1; }; done
LP=$(load_lora lora1); log "lora1 loaded on: $LP"
if [ -z "$LP" ]; then log "vLLM would not take the adapter; see /work/logs/load_lora1_*.txt"; exit 1; fi

# the before/after comes first: held-out with lora1 right away, round 1 only if time is left
log "held-out, tuned model (lora1)"
python3 generate.py --model lora1 --set held --tries 1 --seed $SEED --out /work/runs/held-tuned --ports $LP
python3 score.py --dir /work/runs/held-tuned --ports $(up_ports all)
echo lora1 > /work/runs/FINAL
log "before/after done, $(left)s left"

if [ $(left) -gt 1200 ]; then
  log "round 1: lora1"
  python3 generate.py --model lora1 --set train --tries $TRIES --out /work/runs/r1 --ports $LP
  python3 score.py --dir /work/runs/r1 --ports $(up_ports all)
  python3 select_best.py --dirs /work/runs/r0,/work/runs/r1 --out /work/data/train_r1.jsonl && touch /work/data/train_r1.jsonl.ready
  log "waiting for lora2"
  while [ ! -f /work/adapters/lora2/DONE ]; do sleep 10; [ $(left) -lt 420 ] && break; done
  if [ -f /work/adapters/lora2/DONE ]; then
    LP2=$(load_lora lora2); log "lora2 loaded on: $LP2"
    if [ -n "$LP2" ]; then
      python3 generate.py --model lora2 --set held --tries 1 --seed $SEED --out /work/runs/held-tuned2 --ports $LP2
      python3 score.py --dir /work/runs/held-tuned2 --ports $(up_ports all)
    fi
  fi
fi
log "ALL DONE"
