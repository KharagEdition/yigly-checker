"""Per error type: which share of the gold errors each system fixes; and which rules cause false alarms."""
import json, sys, collections, re
SP = sys.argv[1]
cases = {c["id"]: c for c in map(json.loads, open(f"{SP}/en.jsonl", encoding="utf-8"))}
rules = {r["case"]: r for r in json.load(open(f"{SP}/rule-results.json", encoding="utf-8"))["results"]}
mapping = json.load(open(f"{SP}/mapping.json", encoding="utf-8"))
ling = {}
for row in map(json.loads, open(f"{SP}/judge-grammar.jsonl", encoding="utf-8")):
    for cand in row["candidates"]:
        if "ling-3.0" in mapping[row["case"]][cand["label"]]:
            ling[row["case"]] = cand["text"]
norm = lambda s: " ".join(s.split())

def fixed(err, inp, out):
    """An error counts as fixed when its right form is in the output and its wrong form is gone
    (or, when one contains the other, the output contains the right form in its place)."""
    w, r = err["wrong"], err["right"]
    if r and r in out and (w not in out or w in r):
        return True
    return False

systems = {"harper": lambda c: rules[c]["harper"], "languagetool": lambda c: rules[c]["languagetool"], "ling-3.0-flash": lambda c: ling.get(c)}
# Local models and on-device APIs (llm-*.json), when present.
import glob, os
for f in sorted(glob.glob(f"{SP}/llm-*.json")):
    out = {r["case"]: r["text"] for r in json.load(open(f, encoding="utf-8"))["results"]}
    systems[os.path.basename(f)[4:-5]] = (lambda o: lambda c: o.get(c))(out)
tot = collections.Counter()
hit = collections.defaultdict(collections.Counter)
sub = collections.defaultdict(collections.Counter)
subtot = collections.Counter()
for cid, c in cases.items():
    for e in c.get("errors", []):
        tot[e["type"]] += 1
        subtot[e.get("subtype", "?")] += 1
        for name, f in systems.items():
            out = f(cid)
            if out is not None and fixed(e, c["input"], out):
                hit[name][e["type"]] += 1
                sub[name][e.get("subtype", "?")] += 1
print("share of gold errors fixed, by type")
print(f"{'type':14} {'n':>4} " + " ".join(f"{n:>15}" for n in systems))
for t in tot:
    print(f"{t:14} {tot[t]:>4} " + " ".join(f"{round(100*hit[n][t]/tot[t]):>14}%" for n in systems))
print("\nsubtypes the rule engines handle best (n >= 8)")
for s, n in subtot.most_common():
    if n < 8: continue
    print(f"  {s:32} n={n:3}  harper {round(100*sub['harper'][s]/n):3}%  LT {round(100*sub['languagetool'][s]/n):3}%  ling {round(100*sub['ling-3.0-flash'][s]/n):3}%")

# False alarms: rules that fire on texts that need no change.
lt_fp = collections.Counter(); h_fp = collections.Counter()
for cid, c in cases.items():
    if norm(c["input"]) == norm(c["expected"]):
        lt_fp.update(rules[cid]["lt_rules"]); h_fp.update(rules[cid]["harper_kinds"])
print("\nLanguageTool rules firing on clean texts:", lt_fp.most_common(12))
print("Harper lint kinds firing on clean texts:", h_fp.most_common(12))
# Examples of rule-engine changes on clean texts
ex = [(cid, c["input"], rules[cid]["languagetool"], rules[cid]["harper"]) for cid, c in cases.items() if norm(c["input"]) == norm(c["expected"])]
for cid, i, l, h in ex[:6]:
    print("\n", cid, "\n  in :", i[:200], "\n  LT :", l[:200], "\n  HAR:", h[:200])
