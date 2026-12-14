"""Ask the model for paper charms. Servers are vLLM OpenAI endpoints (--ports), used round robin.

python generate.py --model base --set train --tries 6 --out /work/runs/r0 --ports 8000,8001
python generate.py --model lora1 --set held --tries 1 --seed 1234 --out /work/runs/held-tuned
"""
import argparse, asyncio, json, os, time
from openai import AsyncOpenAI
from common import load_prompts, messages, extract_svg

ap = argparse.ArgumentParser()
ap.add_argument("--model", required=True)
ap.add_argument("--set", choices=["train", "held"], required=True)
ap.add_argument("--tries", type=int, default=6)
ap.add_argument("--out", required=True)
ap.add_argument("--ports", default="8000")
ap.add_argument("--seed", type=int, default=None)
ap.add_argument("--temperature", type=float, default=1.0)
ap.add_argument("--max-tokens", type=int, default=3500)
ap.add_argument("--concurrency", type=int, default=48)
a = ap.parse_args()

os.makedirs(a.out, exist_ok=True)
clients = [AsyncOpenAI(base_url=f"http://127.0.0.1:{p}/v1", api_key="x", timeout=900) for p in a.ports.split(",")]
prompts = [p for p in load_prompts() if p["held_out"] == (a.set == "held")]
sem = asyncio.Semaphore(a.concurrency * len(clients))
jobs = [(p, k) for p in prompts for k in range(a.tries)]

async def one(i, p, k):
    async with sem:
        c = clients[i % len(clients)]
        extra = {"chat_template_kwargs": {"reasoning_effort": "none"}}
        kw = dict(model=a.model, messages=messages(p), temperature=a.temperature,
                  max_tokens=a.max_tokens, extra_body=extra)
        if a.seed is not None:
            kw["seed"] = a.seed
        t = time.time()
        try:
            r = await c.chat.completions.create(**kw)
            msg = r.choices[0].message
            text = msg.content or ""
            reasoning = getattr(msg, "reasoning_content", None) or getattr(msg, "reasoning", None) or ""
            finish = r.choices[0].finish_reason
            toks = r.usage.completion_tokens if r.usage else None
        except Exception as e:
            text, reasoning, finish, toks = "", "", f"error: {e}"[:200], None
        svg = extract_svg(text) or extract_svg(reasoning)
        name = f"{p['id']}_{k}"
        if svg:
            open(os.path.join(a.out, name + ".svg"), "w").write(svg)
        return {"name": name, "id": p["id"], "k": k, "model": a.model, "finish": finish, "tokens": toks,
                "secs": round(time.time() - t, 1), "has_svg": bool(svg), "raw_head": text[:300],
                "reasoning_len": len(reasoning)}

async def main():
    t0 = time.time()
    recs = await asyncio.gather(*[one(i, p, k) for i, (p, k) in enumerate(jobs)])
    with open(os.path.join(a.out, "gen.jsonl"), "w") as f:
        for r in recs:
            f.write(json.dumps(r) + "\n")
    ok = sum(r["has_svg"] for r in recs)
    toks = sum(r["tokens"] or 0 for r in recs)
    print(f"generated {ok}/{len(recs)} svgs, {toks} tokens, {time.time()-t0:.0f}s", flush=True)

asyncio.run(main())
