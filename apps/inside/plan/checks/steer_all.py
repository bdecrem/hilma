from _c import *
want = 4 * 3 * 3; thin = []
for i in IDEAS:
    f = D / "steer" / f"{i['id']}.jsonl"; n = len(lines(f)) if f.exists() else 0
    if n < want: thin.append(f"{i['id']} {n}/{want}")
if thin: fail("not finished: " + ", ".join(thin))
ok(f"{len(IDEAS) * want} pushed answers")
