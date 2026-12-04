from _c import *
P = ["p1", "p2", "p3"]
def rows(idea, visit, strength, more, readable=(True, True, True)): return [{"idea": idea, "visit": visit, "strength": strength, "prompt": p, "more": m, "readable": r} for p, m, r in zip(P, more, readable)]
J = rows("x", 36, 1, (True, False, False)) + rows("x", 36, 2, (True, True, True)) + rows("x", 36, 4, (True, True, True)) + rows("x", 42, 2, (True, True, False))
J += rows("y", 36, 1, (True, True, False)) + rows("y", 36, 4, (True, True, True), (False, False, True)) + rows("y", 42, 1, (False, False, False))
J += rows("z", 36, 2, (False, False, True)) + rows("z", 42, 4, (False, False, False)) + rows("w", 6, 2, (True, True, True)) + rows("w", 36, 2, (False, False, False))
write_lines(D / "judged.jsonl", J)
run("src/pick_site.py")
s = json.load(open(D / "steer_summary.json")) if (D / "steer_summary.json").exists() else fail("steer_summary.json was not written")
try:
    if s["site"] != 36: fail(f'site should be 36 (two ideas work there, one at 42, one at 6); got {s["site"]}')
    if s["visits"]["36"]["ideas_working"] != 2 or s["visits"]["42"]["ideas_working"] != 1 or s["visits"]["6"]["ideas_working"] != 1: fail(f'ideas_working should be 2 at 36, 1 at 42, 1 at 6; got {s["visits"]}')
    x, y = s["ideas"]["x"], s["ideas"]["y"]
    if not (x["works"] and x["visit"] == 36 and float(x["strength"]) == 2 and x["wins"] == 3): fail(f'idea x: strengths 2 and 4 both win 3 of 3 at the site, so the smaller, 2, is taken; got {x}')
    if not (y["works"] and float(y["strength"]) == 1 and y["wins"] == 2): fail(f'idea y: strength 4 has two unreadable answers so it does not work; strength 1 (2 wins) does; got {y}')
    if s["ideas"]["z"]["works"] or s["ideas"]["w"]["works"]: fail("ideas z and w do not work at the site (w works only at visit 6)")
except (KeyError, TypeError) as e: fail(f"steer_summary.json is not shaped as asked: missing {e}")
ok()
