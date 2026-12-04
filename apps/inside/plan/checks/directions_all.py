from _c import *
j = json.load(open(D / "directions.json"))
missing = [i["id"] for i in IDEAS if i["id"] not in j["ideas"]]
if missing: fail("no directions for: " + ", ".join(missing))
print("idea".ljust(14), *(f"v{v}".rjust(6) for v in (6, 36, 42, 45)))
for i in IDEAS: print(i["id"].ljust(14), *(f"{j['ideas'][i['id']][str(v)]['accuracy']:.2f}".rjust(6) for v in (6, 36, 42, 45)))
print("MEAN".ljust(14), *(f"{j['visits'][str(v)]['mean_accuracy']:.2f}".rjust(6) for v in (6, 36, 42, 45)))
print("norm".ljust(14), *(f"{j['visits'][str(v)]['mean_norm']:.0f}".rjust(6) for v in (6, 36, 42, 45)))
ok()
