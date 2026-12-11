#!/usr/bin/env python3
"""Export the Inkmini tests for the web page ola.cx/mrd/inkling (src/app/mrd/inkling/data/*.json).

    python3 ink/export_web.py

One file per test and country: every question with the answer Opus gave from Inkmini's research, the answer it is
compared with (Cornell's hand coding for a new dossier, Opus alone for updates and histories), whether they agree,
Opus's reasoning, and the laws it relied on. Reads files and the database; writes nothing to the database.
"""
import glob, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
ROOT = os.path.abspath(os.path.join(D, "..", "..", ".."))
OUT = os.path.join(ROOT, "src", "app", "mrd", "inkling", "data")
sys.path.insert(0, D)
import compile as C          # noqa: E402
import history as H          # noqa: E402

Q = C.Q
CHUNKS = C.CODEBOOK["chunks"]
LABEL = {c["key"]: c["label"] for c in CHUNKS}
ALLQ = [q for ch in CHUNKS for q in ch["questions"]]

# what Claude alone cost for the same country and job (INKMINI-PLAN.md, "Jobs 2 and 3 on Opus alone"; REPORT-opus.md)
ALONE_COST = {("code", "chile"): 19.55, ("forward", "argentina"): 30.17, ("forward", "chile"): 32.48,
              ("back2000", "argentina"): 37.08, ("back2000", "chile"): 39.76}

TESTS = [
    ("dossier", "code", "packet", ["chile"]),
    ("update", "forward", "fwd-packet", ["argentina", "chile", "colombia"]),
    ("history", "back2000", "back-packet", ["argentina", "chile", "colombia"]),
]


def cornell(slug, year):
    c = H.MRD_COUNTRIES[slug]
    ans, cit, _ = H.load_rows(c, ALLQ, None)
    human, _ = H.starting_answers(c, ALLQ, ans, cit, year=year)
    return {h["question_id"]: h for h in human}


def opus_alone(slug, step):
    out = {}
    for f in sorted(glob.glob(os.path.join(D, "cost", "results", f"*-{slug}-{step}-*-opus-5-5-high.json"))):
        d = json.load(open(f, encoding="utf-8"))
        if d.get("status") == "ok" and d.get("output"):
            for a in d["output"]["answers"]:
                out[a["question_id"]] = a
    return out


def ours(step, tag, slug):
    rows, cost = {}, 0.0
    for ch in CHUNKS:
        f = os.path.join(HERE, f"results-{tag}", f"{step}-{slug}-{ch['key']}.json")
        if not os.path.exists(f):
            continue
        d = json.load(open(f, encoding="utf-8"))
        cost += d["meta"].get("cost_usd") or 0
        for k, a in (d["output"] or {}).items():
            rows[a["question_id"]] = (a, ch["key"])
    return rows, cost


def sources(a):
    out = []
    for s in a.get("sources") or []:
        name = " ".join(x for x in [s.get("instrument"), s.get("article")] if x)
        if name:
            out.append({"name": name, "url": s.get("url") or None})
    for e in a.get("events") or []:
        name = " ".join(x for x in [e.get("instrument"), e.get("article")] if x)
        if name:
            out.append({"name": f"{e.get('date', '')}: {name}".strip(": "), "url": None, "note": e.get("what_changed")})
    return out


def alone_detail(a, step):
    """Claude alone's own reasoning and laws for one answer, in the same shape as ours."""
    if step == "code":
        reason = "\n\n".join(x for x in [a.get("citation"), a.get("evidence")] if x)
        change = ""
    else:
        reason = "\n\n".join(x for x in [a.get("notes"), a.get("sourcing_note")] if x)
        change = a.get("change_2023_2026") or a.get("change_2000_2020") or ""
    src = sources(a)
    for pv in a.get("provisions") or []:
        name = " ".join(x for x in [pv.get("instrument"), pv.get("article")] if x)
        if name and not any(name == s["name"] for s in src):
            src.append({"name": name, "url": pv.get("url") or None})
    return {"alone_reason": reason, "alone_change": change, "alone_sources": src}


def dates(a):
    return [{"date": d["date"][:4], "answer": d["answer"], "implementation": d.get("implementation")} for d in a.get("answers_by_date") or []]


def main():
    os.makedirs(OUT, exist_ok=True)
    for test, step, tag, slugs in TESTS:
        for slug in slugs:
            mine, cost = ours(step, tag, slug)
            base = cornell(slug, 2023 if step != "back2000" else 2020)
            key = opus_alone(slug, step) if step != "code" else {}
            alone = {qid: a for qid, (a, _) in ours("code", "opus", slug)[0].items()} if step == "code" else {}
            qs = []
            for qid in sorted(mine):
                a, chunk = mine[qid]
                q = Q[str(qid)]
                start = base.get(qid)
                row = {
                    "id": qid, "topic": LABEL[chunk], "question": q.get("text_long") or q.get("text"),
                    "start": start["answer"] if start else None,
                    "reason": a.get("reason") or "", "change": a.get("change_2023_2026") or a.get("change_2000_2020") or "",
                    "sources": sources(a), "missing": a.get("missing") or "",
                }
                ka = alone.get(qid) if step == "code" else key.get(qid)
                if ka:
                    row.update(alone_detail(ka, step))
                if step == "code":
                    row["ours"] = a["answer"]; row["ours_impl"] = a.get("implementation")
                    row["key"] = start["answer"] if start else None; row["key_impl"] = start.get("implementation") if start else None
                    row["same"] = row["key"] is not None and row["ours"] == row["key"]
                    row["start"] = None
                    al = alone.get(qid)
                    row["alone"] = al["answer"] if al else None; row["alone_impl"] = al.get("implementation") if al else None
                elif step == "forward":
                    row["ours"] = a["answer_2026"]; row["ours_impl"] = a.get("implementation_2026")
                    k = key.get(qid)
                    row["key"] = k["answer_2026"] if k else None; row["key_impl"] = k.get("implementation_2026") if k else None
                    row["same"] = None if k is None else row["ours"] == row["key"]
                else:
                    row["ours_dates"] = dates(a)
                    k = key.get(qid)
                    row["key_dates"] = dates(k) if k else None
                    if k:
                        kd = {x["date"]: x["answer"] for x in row["key_dates"]}
                        row["same_dates"] = sum(1 for x in row["ours_dates"] if kd.get(x["date"]) == x["answer"])
                    row["same"] = None if not k else row["same_dates"] == len(row["ours_dates"])
                qs.append(row)
            data = {"test": test, "country": slug, "compared_with": "cornell" if step == "code" else ("opus" if key else None),
                    "cost": round(cost, 2), "alone_cost": ALONE_COST.get((step, slug)), "questions": qs}
            json.dump(data, open(os.path.join(OUT, f"{test}-{slug}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
            n = sum(1 for r in qs if r["same"])
            na = sum(1 for r in qs if r.get("alone") is not None and r["alone"] == r.get("key"))
            print(f"{test}-{slug}: {len(qs)} questions, same {n}, alone same {na}, ${cost:.2f}")


if __name__ == "__main__":
    main()
