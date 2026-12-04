from _c import *
short = []
for i in IDEAS:
    f = D / "contrast" / f"{i['id']}.jsonl"
    rows = lines(f) if f.exists() else []
    a, b = sum(r["has"] is True for r in rows), sum(r["has"] is False for r in rows)
    if min(a, b) < 40: short.append(f"{i['id']} {a}/{b}")
if short: fail("ideas with under 40 passages a side: " + ", ".join(short))
ok(f"{len(IDEAS)} ideas, all with 40 or more a side")
