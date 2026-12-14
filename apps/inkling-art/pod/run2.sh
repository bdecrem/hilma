#!/bin/bash
# Second layout after the first GPU run (Dec 14): one round. vLLM generates and judges; the adapter is
# trained and then sampled in Unsloth on GPU 7, because vLLM will not load it.
set -u
cd /work/code
TRIES=${TRIES:-4}
log() { echo "[$(date +%H:%M:%S)] $*"; }
ALL=8000,8001,8002,8003,8004,8005
rm -rf /work/runs/r0 /work/runs/held-base /work/runs/held-tuned /work/adapters/lora1 /work/data/train_r0.jsonl*
log "round 0: untouched model, $TRIES tries per training prompt"
python3 generate.py --model base --set train --tries $TRIES --out /work/runs/r0 --ports $ALL
python3 score.py --dir /work/runs/r0 --ports $ALL
python3 select_best.py --dirs /work/runs/r0 --out /work/data/train_r0.jsonl && touch /work/data/train_r0.jsonl.ready
( . /work/ut/bin/activate; CUDA_VISIBLE_DEVICES=7 python train.py --rounds 0 --data /work/data --adapters /work/adapters > /work/logs/train2.log 2>&1
  CUDA_VISIBLE_DEVICES=7 python tuned_generate.py --adapter /work/adapters/lora1 --out /work/runs/held-tuned > /work/logs/tuned_gen.log 2>&1 ) &
log "held-out, untouched model"
python3 generate.py --model base --set held --tries 1 --seed 1234 --out /work/runs/held-base --ports $ALL
python3 score.py --dir /work/runs/held-base --ports $ALL
log "waiting for training and tuned tries"
wait
log "$(tail -1 /work/logs/train2.log)"; log "$(tail -1 /work/logs/tuned_gen.log)"
python3 score.py --dir /work/runs/held-tuned --ports $ALL
echo lora1 > /work/runs/FINAL
log "ALL DONE"
