from _c import *
import numpy as np
rng = np.random.default_rng(1); (D / "contrast_acts").mkdir(parents=True, exist_ok=True)
for idea, k in (("aa", 5), ("bb", 9)):
    has = np.array([i % 2 == 0 for i in range(40)]); z = {"has": has}
    for v, push in ((6, 4.0), (36, 4.0), (42, 4.0), (45, 0.005)):   # at visit 45 the idea is nearly invisible
        x = rng.normal(0, 0.05, (40, 2304)).astype(np.float32); x[has, k] += push
        z[f"v{v}"] = x; z[f"n{v}"] = np.full(40, 100.0 + v, np.float32)
    np.savez(D / "contrast_acts" / f"{idea}.npz", **z)
run("src/directions.py")
if not (D / "directions.npz").exists(): fail("directions.npz was not written")
d = np.load(D / "directions.npz")
for idea, k in (("aa", 5), ("bb", 9)):
    for v in (6, 36, 42, 45):
        key = f"{idea}_v{v}"
        if key not in d: fail(f'directions.npz has no "{key}"')
        if d[key].shape != (2304,): fail(f'"{key}" has shape {d[key].shape}, wanted (2304,)')
        if abs(float(np.linalg.norm(d[key])) - 1) > 1e-3: fail(f'"{key}" must have length 1')
    if d[f"{idea}_v36"][k] < 0.9: fail(f'"{idea}_v36" does not point from the passages without the idea to the passages with it')
j = json.load(open(D / "directions.json")) if (D / "directions.json").exists() else fail("directions.json was not written")
try:
    if j["ideas"]["aa"]["36"]["accuracy"] < 0.95: fail('accuracy for "aa" at visit 36 should be near 1.0 on this easy data')
    if j["visits"]["36"]["mean_accuracy"] < 0.95: fail("mean_accuracy at visit 36 should be near 1.0")
    if j["visits"]["45"]["mean_accuracy"] > 0.9: fail("mean_accuracy at visit 45 should be near 0.5: there the test rows cannot be told apart. Is accuracy measured on the test rows only?")
    if abs(j["visits"]["42"]["mean_norm"] - 142) > 0.5: fail(f'mean_norm at visit 42 should be 142, the mean of "n42"; got {j["visits"]["42"]["mean_norm"]}')
except (KeyError, TypeError) as e: fail(f"directions.json is not shaped as asked: missing {e}")
ok()
