#!/usr/bin/env python3
"""Grade Inkmini as second reader (ink.py verify) against Opus's second-reader verdicts of Nov 17. Reads the database, writes none.

    python3 ink/grade_verify.py [costa_rica]

A verdict passes when the reader confirms the protection answer and confirms the implementation rating (or it does not apply):
audit.verifier_ok. Opus's verdicts are in the dossier's check rows (`verifier`). Writes ink/REPORT-verify.md.
"""
import collections, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
sys.path.insert(0, D)
import compile as C          # noqa: E402
import audit as A            # noqa: E402

slug = sys.argv[1] if len(sys.argv) > 1 else "costa_rica"
R = A.rows(C.COUNTRIES[slug])
lines = []


def p(s=""):
    print(s); lines.append(s)


def pct(a, b):
    return f"{a} of {b} ({round(100 * a / b)}%)" if b else "0 of 0"


n = collections.Counter(); secs = 0; failed = []; rows = []
for ch in C.CODEBOOK["chunks"]:
    f = os.path.join(HERE, "results", f"verify-{slug}-{ch['key']}.json")
    if not os.path.exists(f):
        continue
    d = json.load(open(f, encoding="utf-8"))
    secs += d["meta"].get("seconds") or 0
    n["searches"] += d["meta"].get("searches") or 0; n["reads"] += d["meta"].get("reads") or 0
    if d["output"] is None:
        failed.append(ch["key"]); continue
    for mine in d["output"]["reviews"]:
        r = R.get(mine["question_id"]); ref = r and r.get("verifier")
        if not ref:
            continue
        ref = dict(ref); mine_ok, ref_ok = A.verifier_ok(mine), A.verifier_ok(ref)
        n["n"] += 1; n["same"] += mine_ok == ref_ok
        n["ref_fail"] += not ref_ok; n["caught"] += (not ref_ok) and (not mine_ok)
        n["ref_pass"] += ref_ok; n["alarm"] += ref_ok and not mine_ok
        n["prot_same"] += mine["protection_verdict"] == ref.get("protection_verdict")
        n["prot_answer_same"] += mine["protection_answer"] == ref.get("protection_answer")
        n["impl_same"] += mine["implementation_verdict"] == ref.get("implementation_verdict")
        if mine_ok != ref_ok:
            rows.append(f"q{mine['question_id']} ({ch['key']}): Opus {'pass' if ref_ok else 'FAIL'} ({ref.get('protection_verdict')} / {ref.get('implementation_verdict')}) · "
                        f"Inkmini {'pass' if mine_ok else 'FAIL'} ({mine['protection_verdict']} / {mine['implementation_verdict']})")

p(f"# Second reader: Inkmini against Opus 5.5 (Nov 17), {C.COUNTRIES[slug]['name']}")
p()
if not n["n"]:
    p("No results yet."); sys.exit()
p(f"- Answers reviewed by both: {n['n']}" + (f"; no result for {', '.join(failed)}" if failed else "") + ".")
p(f"- Same pass or fail as Opus: **{pct(n['same'], n['n'])}**.")
p(f"- Of the {n['ref_fail']} answers Opus failed, Inkmini also failed **{n['caught']}**; it missed {n['ref_fail'] - n['caught']}.")
p(f"- Of the {n['ref_pass']} answers Opus passed, Inkmini failed **{n['alarm']}** (false alarms, each one a paid escalation).")
p(f"- Same protection verdict {pct(n['prot_same'], n['n'])}; same protection answer {pct(n['prot_answer_same'], n['n'])}; same implementation verdict {pct(n['impl_same'], n['n'])}.")
p(f"- Time {round(secs / 60)} min, $0; {n['searches']} searches, {n['reads']} pages read. Opus as second reader: about $1.20 an answer.")
if rows:
    p()
    p("Where they differ:")
    for r in rows:
        p(f"- {r}")
open(os.path.join(HERE, "REPORT-verify.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
