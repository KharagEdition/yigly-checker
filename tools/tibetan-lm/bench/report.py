"""Markdown tables from cache/bench/results.json (python -m bench.report).

Adds a non-word breakdown of the correction results: a typo is "non-word"
when the eroux standard-syllable rules reject the typed text (a neutral
definition, independent of any model's vocabulary). Real-word typos (the typo
is itself a valid syllable) are left alone by design: autocorrect never
replaces a valid syllable.
"""
from __future__ import annotations

import json

from bench.run import load_runs
from ylm import typos
from ylm.paths import BENCH
from ylm.syllables import standard_syllables

SYSTEMS = ["yigly", "monlam-ngram", "monlam-neural", "monlam-hybrid", "monlam-dictionary"]


def pct(x: float) -> str:
    return f"{100 * x:.1f}%"


def nonword_recall(name: str, family: str) -> tuple[int, float, float]:
    std = standard_syllables()
    items = typos.make(load_runs(name), seed=17, family=family)
    path = BENCH / f"{name}.{family}.correct.answers.tsv"
    answers = path.read_text(encoding="utf-8").split("\n")[: len(items)]
    n = fixed = wrong = 0
    for (_, typed, gold, _), line in zip(items, answers):
        if typed in std:
            continue
        fix = line.split("\t")[0]
        n += 1
        fixed += fix == gold
        wrong += bool(fix) and fix != gold
    return n, fixed / max(n, 1), wrong / max(n, 1)


def main() -> None:
    r = json.loads((BENCH / "results.json").read_text())
    out = []
    out.append("| Test set | System | Top-1 | Top-3 | Keystroke savings |")
    out.append("|---|---|---|---|---|")
    for name, s in r["sets"].items():
        for sys in SYSTEMS:
            m = s["prediction"].get(sys)
            if m:
                out.append(f"| {name} ({s['syllables']:,} syl.) | {sys} | {pct(m['top1'])} | {pct(m['top3'])} | {pct(m['keystroke_savings'])} |")
    out.append("")
    out.append("| Test set | Typos | System | Autocorrect recall | Wrong fixes | Non-word recall (n) | In bar top-3 | False autocorrect (clean) |")
    out.append("|---|---|---|---|---|---|---|---|")
    for name, s in r["sets"].items():
        for family in ("keyboard", "tispell"):
            for sys in ("yigly", "monlam-ngram", "monlam-dictionary"):
                m = s["correction"].get(f"{sys}/{family}")
                if not m:
                    continue
                if sys == "yigly":
                    n, nw, _ = nonword_recall(name, family)
                    nonword = f"{pct(nw)} ({n})"
                else:
                    nonword = "0% (no autocorrect)"
                out.append(f"| {name} | {family} ({m['typos']}) | {sys} | {pct(m['recall'])} | {pct(m['wrong_fix'])} | "
                           f"{nonword} | {pct(m['bar_recall3'])} | {pct(m['false_autocorrect'])} of {m['clean']} |")
    out.append("")
    out.append("By error kind (Yigly, all test sets pooled): autocorrect recall / in bar top-3")
    out.append("")
    pooled: dict = {}
    for s in r["sets"].values():
        for family in ("keyboard", "tispell"):
            for kind, v in s["correction"][f"yigly/{family}"]["by_kind"].items():
                p = pooled.setdefault(f"{family}: {kind}", [0, 0.0, 0.0])
                p[0] += v["n"]; p[1] += v["recall"] * v["n"]; p[2] += v["bar_recall3"] * v["n"]
    out.append("| Kind | n | Autocorrect | Bar top-3 |")
    out.append("|---|---|---|---|")
    for k, (n, a, b) in sorted(pooled.items()):
        out.append(f"| {k} | {n} | {pct(a / n)} | {pct(b / n)} |")
    out.append("")
    lat = r["latency"]
    ks = max(x["p95_ms"] for x in lat["yigly_keystroke"])
    cm = max(x["p95_ms"] for x in lat["yigly_commit"])
    out.append(f"Yigly latency (worst set): keystroke p95 {ks:.2f} ms, commit (autocorrect) p95 {cm:.2f} ms; "
               f"peak RSS {max(x['peak_rss_kb'] for x in lat['yigly_keystroke']) / 1024:.0f} MB "
               f"(process baseline {lat['yigly_keystroke'][0]['rss_kb_before_load'] / 1024:.0f} MB).")
    out.append("")
    out.append("Sizes: " + ", ".join(f"{k} {v / 1e6:.1f} MB" for k, v in r["sizes"].items()))
    text = "\n".join(out)
    (BENCH / "results.md").write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
