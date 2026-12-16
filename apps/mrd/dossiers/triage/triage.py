#!/usr/bin/env python3
"""Cheap triage on Chile, 64 questions, 2023: two cheap models and free tripwires decide which answers Opus is paid for.

    python3 triage/triage.py fetch     # pages the passages need that are not in the cache on this machine
    python3 triage/triage.py run       # model B (Together.ai) answers the 18 chunks from A's passages -> triage/results-b/
    python3 triage/triage.py grade     # flags, scores, the hybrid -> triage/answers.csv and triage/numbers.json

A = Inkling 2 Mini alone, the existing run in ink/results/ (its own research). B = DeepSeek on Together, given the passages A
found (ink.py's packet, A's answers withheld), with A's coding brief, options and answer schema; B cannot search.
Opus = the existing run in ink/results-opus/. The key = data/answers.csv, Chile 2023. No database, no Claude calls.
TOGETHER_API_KEY comes from the repo's .env.local (lib.py loads it).
"""
import collections, concurrent.futures as cf, csv, difflib, json, os, re, sys, time, urllib.error, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.dirname(HERE)
sys.path.insert(0, D); sys.path.insert(0, os.path.join(D, "ink"))
os.environ.setdefault("MRD_SUPABASE_URL", "http://unused.invalid"); os.environ.setdefault("MRD_SUPABASE_SERVICE_KEY", "unused")   # lib.py wants them; nothing here calls it
import compile as C, ink as I, grade as G          # noqa: E402

MODEL = os.environ.get("TRIAGE_B", "deepseek-ai/DeepSeek-V4.1-Flash-1214")
PRICE = {"deepseek-ai/DeepSeek-V4.1-Flash-1214": (0.24, 0.96)}[MODEL]      # $ per million tokens in / out, Together /v1/models, 2026-12-16
STOP_AT = 5.0                                                              # dollars; Bart is asked before $20
OUT = os.path.join(HERE, "results-b"); os.makedirs(OUT, exist_ok=True)
CHUNKS = C.CODEBOOK["chunks"]; Q = C.Q
spent = [0.0]


def a_run(key):
    return json.load(open(os.path.join(D, "ink", "results", f"code-chile-{key}.json"), encoding="utf-8"))


def replay(slug, key, prefix="code"):
    """The transcripts are on another machine; the same read calls are replayed from the page cache instead."""
    out = {}
    for o in a_run(key)["opened"]:
        if I._page_text(o["url"]):
            out.setdefault(o["url"], []).append(C.tool_read({"url": o["url"], "find": o.get("find"), "max_chars": 8000}, key))
    return out


I._reads = replay
_fetch = C.cached_fetch
def cache_only(u):
    t = I._page_text(u)
    if not t:
        raise RuntimeError("not in the cache")
    return {"text": t, "fmt": "html", "final": u, "via": "cache"}


def fetch():
    urls = {u for ch in CHUNKS for d in [a_run(ch["key"])] for u in
            [o["url"] for o in d["opened"]] + [s.get("url") for a in d["output"].values() for s in a["sources"]] if u and u.startswith("http") and not I._page_text(u) and not I.blocked(u)}
    print(len(urls), "pages to fetch")
    ok = 0
    def one(u):
        try:
            final, fmt, data, text = C.plain_fetch(u)
            if len(text) < 800: return False
            json.dump({"final": final, "fmt": fmt, "text": re.sub(r"\n{3,}", "\n\n", text), "via": "plain"}, open(os.path.join(C.CACHE, I.hashlib.sha1(u.encode()).hexdigest() + ".json"), "w", encoding="utf-8"), ensure_ascii=False)
            return True
        except Exception as e:
            print("  no:", u[:110], type(e).__name__); return False
    with cf.ThreadPoolExecutor(6) as ex:
        ok = sum(ex.map(one, sorted(urls)))
    print(ok, "fetched")


TASK = """Tools and process
A researcher has already searched and read for this chunk; what it found is above, with its own answers withheld. You have no web access: code each indicator from those passages. The passages marked as the page's own text were cut from the page by a script and can be trusted as the text of the law; the researcher's summaries and its choice of what to look at cannot. Where the passages do not settle an answer, still give your best answer, set confidence low and say in `notes` what is missing. Cite only sources listed above, with their URLs. For each legal source give the quote in English and `quote_original`: the same words copied exactly from the page's own text.
- submit: your final answers, once, for every indicator above."""


def prompt(c, ch, lawmap):
    text, index = I.packet("chile", ch)
    system = "\n\n".join([I.method(c), C.country_text(c, lawmap), I.indicators(c, ch["questions"]), text, TASK])
    return system, f"Code the {len(ch['questions'])} indicators listed for {c['name']} (q{', q'.join(map(str, ch['questions']))}) and submit them.", index


def together(body):
    req = lambda: urllib.request.Request("https://api.together.xyz/v1/chat/completions", data=json.dumps(body).encode(),
                                         headers={"Authorization": "Bearer " + os.environ["TOGETHER_API_KEY"], "Content-Type": "application/json", "User-Agent": "python-client"})
    for n in range(5):
        try:
            with urllib.request.urlopen(req(), timeout=900) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            msg = e.read().decode()[:300]
            if e.code not in (429, 500, 502, 503, 504): raise RuntimeError(f"{e.code} {msg}")
        except Exception as e:
            msg = repr(e)
        time.sleep(8 * (n + 1))
    raise RuntimeError("no answer: " + msg)


def run_chunk(c, ch, lawmap):
    f = os.path.join(OUT, f"code-chile-{ch['key']}.json")
    if os.path.exists(f) and json.load(open(f, encoding="utf-8")).get("output"):
        return
    system, user, index = prompt(c, ch, lawmap)
    valid = I.validate_chunk(ch["questions"])
    tools = [I.fn("submit", "Your final answer, once, when the work is done.", I.chunk_schema(ch["questions"]))]
    msgs = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    meta = dict(model=MODEL, turns=0, rejected=0, in_tokens=0, cached_tokens=0, out_tokens=0, cost_usd=0.0, error=None)
    out, t0 = None, time.time()
    try:
        while out is None and meta["turns"] < 6:
            if spent[0] > STOP_AT: raise RuntimeError("stopped: over the spending limit")
            meta["turns"] += 1
            j = together({"model": MODEL, "messages": msgs, "tools": tools, "tool_choice": "auto", "max_tokens": 48000})
            u = j.get("usage") or {}
            cost = ((u.get("prompt_tokens") or 0) * PRICE[0] + (u.get("completion_tokens") or 0) * PRICE[1]) / 1e6
            meta["in_tokens"] += u.get("prompt_tokens") or 0; meta["out_tokens"] += u.get("completion_tokens") or 0
            meta["cached_tokens"] += (u.get("prompt_tokens_details") or {}).get("cached_tokens") or 0
            meta["cost_usd"] += cost; spent[0] += cost
            m = j["choices"][0]["message"]; calls = m.get("tool_calls") or []
            if not calls:
                msgs += [{"role": "assistant", "content": m.get("content") or ""}, {"role": "user", "content": "Call `submit` with the final answer. Text alone is not an answer."}]
                continue
            msgs.append({"role": "assistant", "content": m.get("content") or "", "tool_calls": calls})
            for tc in calls:
                try:
                    ok, err = valid(json.loads(tc["function"]["arguments"]))
                except Exception as e:
                    ok, err = None, f"The arguments were not valid: {type(e).__name__} {e}. Call it again."
                if err: meta["rejected"] += 1
                else: out = ok
                msgs.append({"role": "tool", "tool_call_id": tc["id"], "content": err or "Accepted."})
    except Exception as e:
        meta["error"] = f"{type(e).__name__}: {str(e)[:300]}"
    meta["seconds"] = round(time.time() - t0); meta["cost_usd"] = round(meta["cost_usd"], 5)
    json.dump({"name": f"code-chile-{ch['key']}", "output": out, "meta": meta, "passages": {str(k): v["found"] for k, v in index.items()}}, open(f, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(ch["key"], "done" if out else "NO OUTPUT", meta, flush=True)


def run(only=None):
    C.cached_fetch = cache_only
    c = I.country("chile"); lawmap = a_run("map")["output"]
    with cf.ThreadPoolExecutor(6) as ex:
        list(ex.map(lambda ch: run_chunk(c, ch, lawmap), [ch for ch in CHUNKS if not only or ch["key"] in only]))
    print(f"spent this time: ${spent[0]:.3f}")


def quotes(a, pages):
    """grade.py's check: (quotes given, found in full on a page the research opened or the page cited)."""
    n = y = 0; bad = []
    for s in a.get("sources") or []:
        if not s.get("quote_original"): continue
        n += 1
        if any(G.quote_on_page(s["quote_original"], t) == "yes" for t in [I._page_text(s.get("url") or "")] + pages if t): y += 1
        else: bad.append(s["quote_original"][:80])
    return n, y, bad


def grade():
    # answers.csv keeps the MRD's stored ids, which from 73 on hold another question's answer; the codebook's shift puts them right
    shift = {int(k): v for k, v in C.CODEBOOK["shift"].items()}
    raw = {int(r["question_id"]): r["answer_text_en"] for r in csv.DictReader(open(os.path.join(D, "..", "data", "answers.csv"), encoding="utf-8"))
           if r["country_iso"] == "CHL" and r["year"] == "2023" and r["question_type"] == "Protection"}
    raw = {shift.get(k, k): v for k, v in raw.items()}
    old = {int(r["qid"]): r for r in csv.DictReader(open(os.path.join(D, "ink", "REPORT.csv"), encoding="utf-8")) if r["country"] == "chile"}
    key = {q: r["human"] for q, r in old.items()}                              # the same answers in the codebook's option wording
    sq = lambda t: re.sub(r"[^a-z0-9]", "", (t or "").lower())
    near = lambda x, y: bool(x and y) and (x.startswith(y) or y.startswith(x) or difflib.SequenceMatcher(None, x, y).ratio() > 0.95)     # "Migrant worker have ..."
    off = [(q, raw.get(q), key[q]) for q in key if not near(sq(raw.get(q)), sq(key[q]))]
    if off: raise SystemExit(f"the key does not match answers.csv: {off}")
    rows, cost = [], collections.Counter()
    for ch in CHUNKS:
        A = a_run(ch["key"]); B = json.load(open(os.path.join(OUT, f"code-chile-{ch['key']}.json"), encoding="utf-8"))
        O = json.load(open(os.path.join(D, "ink", "results-opus", f"code-chile-{ch['key']}.json"), encoding="utf-8"))
        for k in ("in_tokens", "cached_tokens", "out_tokens", "cost_usd", "seconds"): cost[k] += B["meta"][k]
        cost["opus_usd"] += O["meta"].get("cost_usd") or 0
        pages = [I._page_text(o["url"]) for o in A["opened"]]
        for q in ch["questions"]:
            a, o = A["output"][f"q{q}"], O["output"][f"q{q}"]; b = (B["output"] or {}).get(f"q{q}")
            na, ya = int(old[q]["quotes"]), int(old[q]["quote_found"])          # A's check: the one already made, with every page at hand
            nb, yb, badb = quotes(b, pages) if b else (0, 0, [])
            why = []
            if not b or a["answer"] != b["answer"]: why.append("disagree")
            if na == 0 or ya < na: why.append("A quote")
            if nb == 0 or yb < nb: why.append("B quote")
            if not any(B["passages"][str(q)]): why.append("no passage")
            src = o if why else a
            h = key[q]; hy = src["answer"]
            rows.append(dict(qid=q, chunk=ch["key"], indicator=Q[str(q)]["text"], cornell=h, A=a["answer"], B=b["answer"] if b else "", opus=o["answer"], flag="IFFY" if why else "EASY", why="; ".join(why),
                             hybrid=hy, hybrid_from="Opus" if why else "A/B", A_ok=a["answer"] == h, B_ok=bool(b) and b["answer"] == h, opus_ok=o["answer"] == h, hybrid_ok=hy == h,
                             A_conf=a["confidence"], B_conf=b["confidence"] if b else "", A_quotes=f"{ya}/{na}", B_quotes=f"{yb}/{nb}", B_bad=" | ".join(badb)))
    with open(os.path.join(HERE, "answers.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
    E = [r for r in rows if r["flag"] == "EASY"]; F = [r for r in rows if r["flag"] == "IFFY"]; s = lambda k, R=rows: sum(r[k] for r in R)
    N = dict(n=len(rows), A=s("A_ok"), B=s("B_ok"), opus=s("opus_ok"), hybrid=s("hybrid_ok"), easy=len(E), easy_right=s("A_ok", E), slipped=len(E) - s("A_ok", E), slipped_opus_right=sum(r["opus_ok"] and not r["A_ok"] for r in E),
             iffy=len(F), iffy_opus_right=s("opus_ok", F), iffy_A_right=s("A_ok", F), why=collections.Counter(w for r in F for w in r["why"].split("; ")), why_sets=collections.Counter(r["why"] for r in F),
             agree=sum(r["A"] == r["B"] for r in rows), agree_right=sum(r["A"] == r["B"] and r["A_ok"] for r in rows), cost={k: round(v, 4) for k, v in cost.items()})
    json.dump(N, open(os.path.join(HERE, "numbers.json"), "w"), indent=1); print(json.dumps(N, indent=1))


if __name__ == "__main__":
    what = sys.argv[1]
    run(set(sys.argv[2].split(",")) if len(sys.argv) > 2 else None) if what == "run" else {"fetch": fetch, "grade": grade}[what]()
