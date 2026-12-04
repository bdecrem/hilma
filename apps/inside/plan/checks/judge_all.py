from _c import *
n = len(lines(D / "judged.jsonl")); want = sum(len(lines(D / "steer" / f"{i['id']}.jsonl")) for i in IDEAS)
if n < want: fail(f"{n} of {want} pushed answers judged")
ok(f"{n} judged")
