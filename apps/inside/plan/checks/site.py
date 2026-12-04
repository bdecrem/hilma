from _c import *
s = json.load(open(D / "steer_summary.json"))
if s["site"] not in (6, 36, 42, 45): fail(f'site is {s["site"]}')
print("site:", s["site"], "| ideas that work, by visit:", {v: x["ideas_working"] for v, x in s["visits"].items()})
for i in IDEAS: print(i["id"].ljust(14), s["ideas"].get(i["id"]))
ok()
