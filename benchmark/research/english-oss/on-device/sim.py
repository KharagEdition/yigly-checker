"""What happens if a free on-device check decides whether a text needs the hosted AI at all.

Policy "gate": the local engine checks the text. If it changes nothing, we show "no issues" and do
not call the AI. If it changes something, the AI (ling-3.0-flash) checks the text and its answer is
shown. Final quality is scored like every other system; the AI-call share is what we pay.
Policy "local only": the local answer is final (offline / private mode).
Usage: python -I sim.py <dir> <safe-results.json>
"""
import contextlib, io, json, runpy, sys

SP, rules_file = sys.argv[1], sys.argv[2]
with contextlib.redirect_stdout(io.StringIO()):
    g = runpy.run_path(f"{SP}/score.py", run_name="score")  # reuses its scorer and loaded answers
score, systems, cases = g["score"], g["systems"], g["cases"]
ling = systems[next(k for k in systems if "ling-3.0" in k)]
clean = {k for k, c in cases.items() if c["input"] == c["expected"]}
errs = set(cases) - clean

rows = []
for name, out in systems.items():
    if not (name.startswith("LOCAL") or name in ("harper", "languagetool", "LT + Harper (safe rules)")):
        continue
    flagged = {k for k in cases if out.get(k) is not None and out[k] != cases[k]["input"]}
    gated = {k: (ling.get(k) if k in flagged else cases[k]["input"]) for k in cases if ling.get(k) is not None}
    s = score(gated)
    rows.append((name, s["F05"], s["P"], s["R"], s["false_alarm"],
                 round(100 * len(flagged & errs) / len(errs)), round(100 * len(flagged & clean) / len(clean))))
base = score(ling)
print(f"AI on every check (ling-3.0-flash): F0.5 {base['F05']}, false alarms {base['false_alarm']}, AI calls 100%")
print(f"{'local engine decides if the AI is called':44} {'F0.5':>5} {'P':>5} {'R':>5} {'false al.':>9} {'AI calls: texts with errors':>28} {'AI calls: correct texts':>24}")
for r in sorted(rows, key=lambda r: -r[1]):
    print(f"{r[0][:44]:44} {r[1]:>5} {r[2]:>5} {r[3]:>5} {r[4]:>9} {str(r[5]) + '%':>28} {str(r[6]) + '%':>24}")
json.dump([dict(zip(["engine", "F05", "P", "R", "false_alarm", "ai_calls_on_error_texts_pct", "ai_calls_on_clean_texts_pct"], r)) for r in rows], open(f"{SP}/gate-sim.json", "w"), indent=1)
