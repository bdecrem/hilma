"""Held-out tries from the tuned model with Unsloth itself, because vLLM will not load this adapter
(its Inkling 2 Mini attention modules are named wq_du, wk_dv, ... where Unsloth trains q_proj.linear, ...).

python tuned_generate.py --adapter /work/adapters/lora1 --out /work/runs/held-tuned
Writes <out>/<id>_0.svg and gen.jsonl in the same shape as generate.py, so score.py works on it.
"""
import argparse, json, os, time
import torch
from unsloth import FastModel
from common import load_prompts, messages, extract_svg

ap = argparse.ArgumentParser()
ap.add_argument("--adapter", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--max-new", type=int, default=6000)
ap.add_argument("--seed", type=int, default=1234)
ap.add_argument("--part", default="0/1", help="i/n: this process takes every n-th held-out prompt from i")
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)

t0 = time.time()
model, tokenizer = FastModel.from_pretrained(model_name=a.adapter, max_seq_length=8192, load_in_4bit=True)
FastModel.for_inference(model)
tok = getattr(tokenizer, "tokenizer", tokenizer)
tok.padding_side = "left"
if tok.pad_token is None:
    tok.pad_token = tok.eos_token
print(f"loaded in {time.time()-t0:.0f}s", flush=True)

pi, pn = map(int, a.part.split("/"))
prompts = [p for p in load_prompts() if p["held_out"]][pi::pn]
texts = [tokenizer.apply_chat_template(messages(p), tokenize=False, add_generation_prompt=True,
                                       reasoning_effort="none") for p in prompts]
enc = tok(texts, return_tensors="pt", padding=True, add_special_tokens=False).to("cuda")
torch.manual_seed(a.seed)
t1 = time.time()
with torch.no_grad():
    out = model.generate(**enc, max_new_tokens=a.max_new, do_sample=True, temperature=1.0)
recs = []
for i, p in enumerate(prompts):
    ids = out[i][enc["input_ids"].shape[1]:]
    text = tok.decode(ids, skip_special_tokens=True)
    n = int((ids != tok.pad_token_id).sum())
    svg = extract_svg(text)
    name = f"{p['id']}_0"
    if svg:
        open(os.path.join(a.out, name + ".svg"), "w").write(svg)
    recs.append({"name": name, "id": p["id"], "k": 0, "model": os.path.basename(a.adapter),
                 "finish": "length" if n >= a.max_new else "stop", "tokens": n, "secs": round(time.time() - t1, 1),
                 "has_svg": bool(svg), "raw_head": text[:300], "reasoning_len": 0})
with open(os.path.join(a.out, f"gen.part{pi}.jsonl"), "w") as f:
    for r in recs:
        f.write(json.dumps(r) + "\n")
print(f"generated {sum(r['has_svg'] for r in recs)}/{len(recs)} svgs in {time.time()-t1:.0f}s", flush=True)
