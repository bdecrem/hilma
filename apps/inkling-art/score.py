"""Render every SVG in a run folder to PNG, run the hard checks, then let the untouched model judge the picture.

python score.py --dir /work/runs/r0 --ports 8000,8001
Writes <dir>/<name>.png and <dir>/scores.jsonl. Score = judge (1-10) minus check penalties, 0 if a hard check fails.
"""
import argparse, asyncio, base64, io, json, os, re, time
from openai import AsyncOpenAI
from PIL import Image, ImageStat
from playwright.async_api import async_playwright
from common import load_prompts, hard_checks, poem_penalty, JUDGE

ap = argparse.ArgumentParser()
ap.add_argument("--dir", required=True)
ap.add_argument("--ports", default="8000")
ap.add_argument("--judge-model", default="base")
ap.add_argument("--concurrency", type=int, default=32)
a = ap.parse_args()

P = {p["id"]: p for p in load_prompts()}
gen = [json.loads(l) for l in open(os.path.join(a.dir, "gen.jsonl"))]
clients = [AsyncOpenAI(base_url=f"http://127.0.0.1:{p}/v1", api_key="x", timeout=600) for p in a.ports.split(",")]

async def render_all(names):
    async with async_playwright() as pw:
        br = await pw.chromium.launch()
        pages = [await br.new_page(viewport={"width": 600, "height": 800}) for _ in range(8)]
        q = asyncio.Queue()
        for n in names:
            q.put_nowait(n)

        async def worker(pg):
            while not q.empty():
                n = q.get_nowait()
                svg = open(os.path.join(a.dir, n + ".svg")).read()
                html = ("<html><body style='margin:0;background:#fff'>"
                        "<div style='width:600px;height:800px;overflow:hidden'>" + svg + "</div></body></html>")
                try:
                    await pg.set_content(html, timeout=15000)
                    await pg.wait_for_timeout(150)
                    await pg.screenshot(path=os.path.join(a.dir, n + ".png"), clip={"x": 0, "y": 0, "width": 600, "height": 800}, timeout=15000)
                except Exception as e:
                    print("render fail", n, str(e)[:100], flush=True)
        await asyncio.gather(*[worker(pg) for pg in pages])
        await br.close()

sem = asyncio.Semaphore(a.concurrency * len(clients))

async def judge(i, rec):
    p = P[rec["id"]]
    png = os.path.join(a.dir, rec["name"] + ".png")
    b64 = base64.b64encode(open(png, "rb").read()).decode()
    async with sem:
        c = clients[i % len(clients)]
        try:
            r = await c.chat.completions.create(
                model=a.judge_model, temperature=0.0, max_tokens=1200,
                extra_body={"chat_template_kwargs": {"reasoning_effort": "none"}},
                messages=[{"role": "user", "content": [
                    {"type": "image_url", "image_url": {"url": "data:image/png;base64," + b64}},
                    {"type": "text", "text": JUDGE.format(fruit=p["fruit"], form=p["form"])}]}])
            text = r.choices[0].message.content or ""
        except Exception as e:
            text = f"error: {e}"[:200]
    m = re.findall(r"SCORE:\s*(\d+)", text)
    s = int(m[-1]) if m else None
    reason = (re.findall(r"REASON:\s*(.*)", text) or [text[:120]])[-1].strip()
    return s, reason

async def main():
    t0 = time.time()
    have = [r for r in gen if r["has_svg"]]
    await render_all([r["name"] for r in have])
    t1 = time.time()
    todo = []
    out = []
    for r in gen:
        svg = open(os.path.join(a.dir, r["name"] + ".svg")).read() if r["has_svg"] else None
        png = os.path.join(a.dir, r["name"] + ".png")
        std = None
        if svg and os.path.exists(png):
            std = sum(ImageStat.Stat(Image.open(png).convert("L")).stddev)
        elif svg:
            std = 0
        ok, pen, notes = hard_checks(svg, std)
        if ok:
            pen += poem_penalty(svg, P[r["id"]]["form"])
        rec = {"name": r["name"], "id": r["id"], "k": r["k"], "model": r["model"], "ok": ok, "penalty": pen,
               "notes": notes, "tokens": r["tokens"], "finish": r["finish"]}
        out.append(rec)
        if ok:
            todo.append(rec)
    res = await asyncio.gather(*[judge(i, rec) for i, rec in enumerate(todo)])
    for rec, (s, reason) in zip(todo, res):
        rec["judge"] = s
        rec["reason"] = reason
    for rec in out:
        if not rec["ok"] or rec.get("judge") is None:
            rec["score"] = 0
        else:
            rec["score"] = max(0, rec["judge"] - rec["penalty"])
    with open(os.path.join(a.dir, "scores.jsonl"), "w") as f:
        for rec in out:
            f.write(json.dumps(rec) + "\n")
    sc = [r["score"] for r in out]
    js = [r["judge"] for r in out if r.get("judge") is not None]
    print(f"scored {len(out)}: mean score {sum(sc)/len(sc):.2f}, passed checks {len(todo)}, "
          f"mean judge {sum(js)/max(1,len(js)):.2f}; render {t1-t0:.0f}s judge {time.time()-t1:.0f}s", flush=True)

asyncio.run(main())
