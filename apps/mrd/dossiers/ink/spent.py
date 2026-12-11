#!/usr/bin/env python3
"""What the Dec 7 experiments have cost at API prices: the Opus packet runs in ink/results-*-packet/ and the acts lists in ink/results-acts/.

    python3 ink/spent.py                      # prints $12.34
    python3 ink/spent.py --room 15 --cap 48   # exit 1 when spent + room would pass the cap
"""
import glob, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
total = 0.0
for f in glob.glob(os.path.join(HERE, "results-*-packet", "*.json")) + glob.glob(os.path.join(HERE, "results-acts", "*.json")):
    try:
        total += (json.load(open(f, encoding="utf-8")).get("meta") or {}).get("cost_usd") or 0
    except Exception:
        pass
opt = lambda k: float(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else None
if opt("--cap") is not None:
    sys.exit(1 if total + (opt("--room") or 0) > opt("--cap") else 0)
print(f"${total:.2f}")
