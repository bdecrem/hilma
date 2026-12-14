# inkling-art

Teach Inkling 2 Mini to make "paper charms" (watercolor fruit, a crayon line, a short poem in a typewriter
face, a red seal) as SVG, by reinforcement: the model makes several tries per prompt, a headless browser
renders them, code checks and the untouched model itself (reading the picture) score them, and a LoRA
add-on is trained on the best tries. Then again with the tuned model. Inspired by Carrie Chen's post of
Dec 13, 2026. Bart, Dec 14: "Just cuz I'm curious. Don't replace our inkling 2 mini install".

## Status: not run (Dec 14, 2026)

The code is written but no GPU has run it, so nothing here is tested on a card. Renting failed:

- Together's GPU clusters (the path smallgpt step 13 used) rent only in whole nodes: "Number of GPUs
  must be at least 8 and a multiple of 8". On demand that is 8 x $3.99 = $31.92 an hour, billed by the hour.
- A preemptible-only 8 x H100 cluster ($2.00 a GPU-hour, so $16 an hour, billed every 1 to 2 minutes)
  would fit $20 for about 70 minutes, which is what this code is laid out for. Together refused it:
  "Insufficient credits for cluster creation (minimum 1h required)". A cluster also needs a shared volume
  (created and deleted again within a minute).
- Together cannot fine-tune Inkling 2 Mini as a managed job ("not available for fine-tuning") and does not
  serve it serverless. Its single-GPU containers (`tg beta jig`) need sales enablement and Docker.
- `.env.local` holds no key for another GPU rental (no RunPod, Lambda, Vast, Modal).

Second try, Dec 14 (balance about $39): refused the same way. Together's billing page says why: to create a
cluster the account must hold credit for four hours of the preemptible target (8 x $2 x 4 = $64) plus storage
for the same time, even though the run itself would be stopped at about 70 minutes ($16 to $19). The error
text's "1h" is misleading. Together has no API for the balance (console only).

To run it: the account needs about $70 of credit for the check (only about $19 gets spent),
or a one-GPU rental account elsewhere (an 80 GB card; then start one vLLM server instead of six and
train after generating, about 2 hours at $2 to $4 an hour).

## Files

- `prompts.json`: 50 prompts (fruit, mood, form: haiku, tanka or double haiku); 8 marked `held_out`, never trained on.
- `common.py`: the prompt the model gets, the judge's rubric, the hard checks (parses, renders, not blank,
  has text, washes, paper grain, poem length roughly right).
- `generate.py`: tries from vLLM's OpenAI endpoint, round robin over several servers, reasoning effort none.
- `score.py`: renders with Playwright Chromium at 600 x 800, hard checks, then the untouched model scores the
  PNG 1 to 10 with one line of reason. Score = judge minus check penalties, 0 when a hard check fails.
- `select_best.py`: top 2 per prompt with score 6 or more, as chat examples.
- `train.py`: Unsloth QLoRA (4-bit base, rank 16, attention q/k/v/o only, because NVIDIA's notes say that is
  the adapter vLLM can serve for the released Mini checkpoint). Stays loaded across rounds.
- `sheets.py`: `before-after.png`, `best-of-training.png`, `summary.json`.
- `pod/pod.yaml`, `pod/setup.sh`, `pod/run.sh`: one pod with eight H100s: six vLLM servers
  (three with runtime LoRA loading), the trainer on GPU 7. Rounds: 0 (untouched, 6 tries x 42 prompts),
  train lora1, 1 (lora1), train lora2 on the best of both, held-out (untouched vs final, one try each,
  seed 1234), 2 if time is left (scored only).
- `watchdog.sh`: runs detached on the Mac and deletes the cluster at the deadline, whatever state it is in, then the volume if given.

## Running it (Together, once there is credit)

```bash
cd apps/inkling-art
( set -a; . ../../.env.local; set +a
  tg clusters storage create --project <project> --region us-central-8 --size-tib 1 --volume-name inkling-art-vol --no-is-lifecycle-independent --non-interactive
  tg clusters create --non-interactive --project <project> --name inkling-art --cluster-type KUBERNETES --gpu-type H100_SXM \
    --region us-central-8 --num-gpus 0 --num-preemptible-gpus 8 --billing-type ON_DEMAND \
    --nvidia-version-id 019ca533-289f-7219-a3d5-8d67d224f785 --volume <volume id> )
nohup ./watchdog.sh <cluster id> $(( $(date +%s) + 70*60 )) ../../.env.local <volume id> > /dev/null 2>&1 & disown
# kubeconfig as in apps/smallgpt/13-scale/README.md, then:
kubectl apply -f pod/pod.yaml
tar cf - *.py prompts.json pod | kubectl exec -i inkling-art -- bash -c 'mkdir -p /work/code && tar xf - -C /work/code'
kubectl exec inkling-art -- bash /work/code/pod/setup.sh
kubectl exec inkling-art -- bash -c 'cd /work/code && DEADLINE=<unix time> nohup bash pod/run.sh > /work/logs/run.log 2>&1 &'
# afterwards: sheets.py in the pod, copy /work/runs, /work/sheets and /work/adapters/lora2 back,
# then delete the cluster AND the volume.
```

## Loading the add-on later

It is a PEFT LoRA adapter over `unsloth/Inkling-2-Mini` (same weights as `thinkingmachines/Inkling-2-Mini`).
vLLM: `vllm serve unsloth/Inkling-2-Mini --enable-lora --lora-modules charms=<adapter dir>` and ask for
model `charms`. Unsloth: `FastModel.from_pretrained(<adapter dir>)`. Whether MTPLX on the Studio can load
an adapter is untested. Nothing is installed anywhere.
