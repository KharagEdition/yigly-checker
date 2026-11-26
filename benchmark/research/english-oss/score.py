"""Scores rule engines and the 16 benchmarked LLMs on the 354 English grammar cases.

Edit-level precision / recall / F0.5 on word+punctuation tokens (an ERRANT-like approximation:
an edit is a (start, end, replacement tokens) span from difflib), plus exact match and false alarms
on the cases that need no change."""
import json, re, sys, difflib, collections

SP = sys.argv[1]
cases = {c["id"]: c for c in map(json.loads, open(f"{SP}/en.jsonl", encoding="utf-8"))}
rules = {r["case"]: r for r in json.load(open(f"{SP}/" + (sys.argv[2] if len(sys.argv) > 2 else "rule-results.json"), encoding="utf-8"))["results"]}
mapping = json.load(open(f"{SP}/mapping.json", encoding="utf-8"))
llm = collections.defaultdict(dict)
for row in map(json.loads, open(f"{SP}/judge-grammar.jsonl", encoding="utf-8")):
    for cand in row["candidates"]:
        llm[mapping[row["case"]][cand["label"]]][row["case"]] = cand["text"]

tok = lambda s: re.findall(r"\w+|[^\w\s]", s)
norm = lambda s: " ".join(s.split())

def edits(a, b):
    ta, tb = tok(a), tok(b)
    sm = difflib.SequenceMatcher(a=ta, b=tb, autojunk=False)
    return {(i1, i2, tuple(tb[j1:j2])) for op, i1, i2, j1, j2 in sm.get_opcodes() if op != "equal"}

def score(outputs):
    tp = fp = fn = exact = n = clean = false_alarm = 0
    by_type = collections.Counter()
    for cid, c in cases.items():
        out = outputs.get(cid)
        if out is None:
            continue
        n += 1
        gold, sys_ = edits(c["input"], c["expected"]), edits(c["input"], out)
        tp += len(gold & sys_); fp += len(sys_ - gold); fn += len(gold - sys_)
        exact += norm(out) == norm(c["expected"])
        if norm(c["input"]) == norm(c["expected"]):
            clean += 1
            false_alarm += norm(out) != norm(c["input"])
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    f = 1.25 * p * r / (0.25 * p + r) if p + r else 0.0
    return dict(n=n, P=round(100 * p, 1), R=round(100 * r, 1), F05=round(100 * f, 1), exact=round(100 * exact / n, 1), false_alarm=f"{false_alarm}/{clean}")

systems = {
    "harper": {k: v["harper"] for k, v in rules.items()},
    "languagetool": {k: v["languagetool"] for k, v in rules.items()},
}
if all("both" in v for v in rules.values()):
    systems["LT + Harper (safe rules)"] = {k: v["both"] for k, v in rules.items()}
ling = next(m for m in llm if "ling" in m)
# The backend's current prototype (LANGUAGETOOL_ENABLED): if LanguageTool finds anything, return it and
# skip the LLM; otherwise the LLM answers.
systems["prototype: LT first, else ling"] = {k: (v["languagetool"] if v["lt_matches"] else llm[ling].get(k)) for k, v in rules.items() if llm[ling].get(k) is not None}
systems["Harper first, else ling"] = {k: (v["harper"] if v["harper_lints"] else llm[ling].get(k)) for k, v in rules.items() if llm[ling].get(k) is not None}
for m in llm:
    systems[m] = llm[m]
import glob, os
for f in glob.glob(f"{SP}/llm-*.json"):
    d = json.load(open(f, encoding="utf-8"))
    # An answer that could not be read counts as "no change" (the app would fall back).
    systems["LOCAL " + os.path.basename(f)[4:-5]] = {r["case"]: (r["text"] if r["text"] is not None else cases[r["case"]]["input"]) for r in d["results"]}

rows = sorted(((name, score(o)) for name, o in systems.items()), key=lambda x: -x[1]["F05"])
print(f"{'system':42} {'n':>4} {'P':>6} {'R':>6} {'F0.5':>6} {'exact%':>7} {'false alarms':>13}")
for name, s in rows:
    print(f"{name[:42]:42} {s['n']:>4} {s['P']:>6} {s['R']:>6} {s['F05']:>6} {s['exact']:>7} {s['false_alarm']:>13}")

# How often each rule engine finds at least one problem, and on how many real-error cases.
for eng, key in (("harper", "harper_lints"), ("languagetool", "lt_matches")):
    flagged = sum(1 for v in rules.values() if v[key])
    print(f"{eng}: flags something in {flagged}/{len(rules)} texts")
json.dump({n: s for n, s in rows}, open(f"{SP}/scores.json", "w"), indent=1)
