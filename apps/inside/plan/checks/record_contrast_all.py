from _c import *
import numpy as np
for i in IDEAS:
    n = len(lines(D / "contrast" / f"{i['id']}.jsonl")); f = D / "contrast_acts" / f"{i['id']}.npz"
    if not f.exists(): fail(f"{f.name} is missing")
    if np.load(f)["v36"].shape != (n, 2304): fail(f"{f.name}: v36 is {np.load(f)['v36'].shape}, the passages are {n}")
ok(f"{len(IDEAS)} ideas recorded")
