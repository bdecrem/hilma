from _c import *
import numpy as np
T = ["The printer on the second floor jammed again this morning and nobody could fix it.", "We walked along the river until the light went and the town lamps came on.",
     "Please send the signed form back before Friday so the office can file it.", "The soup needs more salt and a little lemon, then it is ready to serve.",
     "Her bicycle had a flat tyre, so she pushed it the last mile home.", "The meeting moved to room four because the heating failed in room two."]
write_lines(D / "contrast" / "demo.jsonl", [{"idea": "demo", "has": i % 2 == 0, "text": t} for i, t in enumerate(T)])
write_lines(D / "contrast" / "other.jsonl", [{"idea": "other", "has": i % 2 == 0, "text": t} for i, t in enumerate(T[:2])])
run("src/record_contrast.py")
f = D / "contrast_acts" / "demo.npz"
if not f.exists(): fail(f"{f} was not written")
z = np.load(f)
for v in (6, 36, 42, 45):
    for k, shape in ((f"v{v}", (6, 2304)), (f"n{v}", (6,))):
        if k not in z: fail(f'demo.npz has no "{k}"')
        if z[k].shape != shape: fail(f'demo.npz "{k}" has shape {z[k].shape}, wanted {shape}')
        if not np.isfinite(z[k]).all(): fail(f'demo.npz "{k}" holds values that are not numbers')
if "has" not in z or list(z["has"]) != [True, False, True, False, True, False]: fail('demo.npz "has" must be the passages\' has values in file order')
from inkmini import Inkmini
m = Inkmini(); a = m.read(m.text_ids(T[1]), (36,))[36][1:]
want, got = a.mean(0), z["v36"][1]
cos = float(want @ got / (np.linalg.norm(want) * np.linalg.norm(got)))
if cos < 0.999: fail(f"demo.npz v36 row 1 is not the mean over the passage's tokens with the first token dropped (cosine {cos:.3f} with the check's own reading)")
wn = float(np.linalg.norm(a, axis=1).mean())
if abs(float(z["n36"][1]) - wn) > 0.02 * wn: fail(f"demo.npz n36 row 1 is {float(z['n36'][1]):.1f}; the mean of the tokens' lengths (first token dropped) is {wn:.1f}")
if not (D / "contrast_acts" / "other.npz").exists(): fail("other.npz was not written: every .jsonl in contrast/ gets a file")
rerun_is_idle(D / "contrast_acts", "src/record_contrast.py")
with open(D / "contrast" / "other.jsonl", "a") as o: o.write(json.dumps({"idea": "other", "has": True, "text": T[2]}) + "\n")
run("src/record_contrast.py")
if np.load(D / "contrast_acts" / "other.npz")["v36"].shape[0] != 3: fail("other.jsonl grew to 3 lines but other.npz was not redone")
ok()
