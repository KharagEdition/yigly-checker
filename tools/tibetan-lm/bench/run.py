"""Benchmark: Yigly's Tibetan engine vs MonlamAI's keyboard models.

    MONLAM_ASSETS=/path/to/monlam-keyboard-android/app/src/main/assets \
        python -m bench.run [--skip-swift]

Same test runs, same metrics for every system:
- next-syllable top-1 / top-3 accuracy (suggestion bar right after a tsheg),
- keystroke savings: a user types a run letter by letter and taps a
  suggestion as soon as one equals the next syllable(s),
- correction recall vs false-autocorrect rate on synthetic typos,
- latency and memory.

Our numbers come from the Swift engine itself (swift-bench, run in Docker);
Monlam's from bench/monlam.py, our loader for their published model files.
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import subprocess
import time
from collections import defaultdict
from pathlib import Path

from ylm.paths import BENCH, CORPUS, MODEL, REPO
from ylm import typos

SETS = {  # name: (file, take every Nth run, syllable budget)
    "web": ("test_web", 20, 40_000),
    "speech": ("test_speech", 6, 20_000),
    "lit": ("test_lit", 4, 15_000),
    "dev": ("dev", 40, 20_000),  # for tuning only; never reported as a result
}
MAX_RUN = 64
TSHEG = "་"


def load_runs(name: str) -> list[list[str]]:
    path = BENCH / f"{name}.runs.txt"
    if not path.exists():
        file, every, budget = SETS[name]
        runs, n = [], 0
        with gzip.open(CORPUS / f"{file}.txt.gz", "rt", encoding="utf-8") as f:
            for i, line in enumerate(f):
                syl = line.split()
                if i % every or len(syl) < 2:
                    continue
                syl = syl[:MAX_RUN]
                runs.append(syl)
                n += len(syl)
                if n >= budget:
                    break
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("\n".join(" ".join(r) for r in runs) + "\n", encoding="utf-8")
    return [l.split() for l in path.read_text(encoding="utf-8").splitlines() if l]


def ks_queries(runs):
    """Every (run, position, typed letters) state the typing simulation can reach."""
    for r, run in enumerate(runs):
        for t, syl in enumerate(run):
            for k in range(len(syl)):
                yield r, t, k, run[max(0, t - 3):t], syl[:k]


# --- systems -------------------------------------------------------------------

def swift(mode: str, queries: list[tuple[list[str], str]], tag: str) -> tuple[list[list[str]], dict]:
    q = BENCH / f"{tag}.{mode}.queries.tsv"
    a = BENCH / f"{tag}.{mode}.answers.tsv"
    s = BENCH / f"{tag}.{mode}.stats.json"
    q.write_bytes(("\n".join(" ".join(h) + "\t" + p for h, p in queries) + "\n").encode())  # LF on Windows too
    rel = lambda p: "/repo/" + p.resolve().relative_to(REPO.resolve()).as_posix()
    cmd = ["docker", "run", "--rm", "-e", f"YIGLY_TUNING={os.environ.get('YIGLY_TUNING', '')}", "-v", f"{REPO.resolve()}:/repo", "-v", "yigly-bench-build:/build",
           "-w", "/repo/tools/tibetan-lm/swift-bench", "swift:6.0", "bash", "-c",
           "swift build -c release --scratch-path /build -q && "
           f"/build/release/yigly-bench {mode} {rel(MODEL / 'tibetan.ylm')} {rel(q)} {rel(a)} {rel(s)}"]
    subprocess.run(cmd, check=True, env={**os.environ, "MSYS_NO_PATHCONV": "1"}, stdout=subprocess.DEVNULL)
    answers = [l.split("\t") if l else [] for l in a.read_text(encoding="utf-8").split("\n")[: len(queries)]]
    return answers, json.loads(s.read_text())


def monlam_answers(runs, states):
    """Top-3 for every KS state, for each Monlam model."""
    from bench.monlam import MonlamDictionary, MonlamHybrid, MonlamNeural, MonlamNgram

    ng, ne = MonlamNgram(), MonlamNeural()
    hy, dic = MonlamHybrid(ng, ne), MonlamDictionary()
    by_pos = defaultdict(list)
    for i, (r, t, k, _, prefix) in enumerate(states):
        by_pos[(r, t)].append((i, prefix))
    out = {m: [None] * len(states) for m in ("monlam-ngram", "monlam-neural", "monlam-hybrid", "monlam-dictionary")}
    timing = defaultdict(float)
    for r, run in enumerate(runs):
        t0 = time.perf_counter()
        neural = list(ne.run_distributions(run))
        timing["neural"] += time.perf_counter() - t0
        for t in range(len(run)):
            t0 = time.perf_counter()
            p_ng = ng.distribution(run[:t])
            timing["ngram"] += time.perf_counter() - t0
            p_hy = hy.combine(p_ng, neural[t])
            for i, prefix in by_pos[(r, t)]:
                top = ng.index.top(p_ng, prefix) or ng.index.top(p_ng, "")
                out["monlam-ngram"][i] = [ng.vocab[j] for j in top]
                out["monlam-neural"][i] = ne.predict_from(neural[t], prefix)
                out["monlam-hybrid"][i] = hy.predict_from(p_hy, prefix)
                out["monlam-dictionary"][i] = [w.rstrip(TSHEG) for w in dic.predict(prefix)]
    sizes = {"monlam-ngram": ng.size_bytes, "monlam-neural": ne.size_bytes,
             "monlam-hybrid": ng.size_bytes + ne.size_bytes, "monlam-dictionary": dic.size_bytes}
    return out, sizes, (ng, dic)


# --- metrics ---------------------------------------------------------------------

def first_syllables(suggestions: list[str]) -> list[str]:
    seen = []
    for s in suggestions:
        f = s.split(TSHEG)[0]
        if f and f not in seen:
            seen.append(f)
    return seen


def prediction_metrics(runs, states, answers) -> dict:
    index = {(r, t, k): i for i, (r, t, k, _, _) in enumerate(states)}
    n = top1 = top3 = 0
    typed = full = 0
    for r, run in enumerate(runs):
        for t in range(len(run)):
            first = first_syllables(answers[index[(r, t, 0)]] or [])[:3]
            n += 1
            top1 += bool(first) and first[0] == run[t]
            top3 += run[t] in first
        t = 0
        while t < len(run):
            syl = run[t]
            full_cost = len(syl) + 1
            accepted = False
            for k in range(len(syl)):
                for s in (answers[index[(r, t, k)]] or [])[:3]:
                    parts = [p for p in s.split(TSHEG) if p]
                    if parts and parts == run[t:t + len(parts)]:
                        typed += k + 1
                        full += sum(len(p) + 1 for p in parts)
                        t += len(parts)
                        accepted = True
                        break
                if accepted:
                    break
            if not accepted:
                typed += full_cost
                full += full_cost
                t += 1
    return {"syllables": n, "top1": top1 / n, "top3": top3 / n, "keystroke_savings": 1 - typed / full}


def correction_metrics(items, answers, clean_answers) -> dict:
    by_kind = defaultdict(lambda: [0, 0, 0, 0])  # n, fixed, wrong, in_top3
    for (h, typed, gold, kind), ans in zip(items, answers):
        fix = ans[0] if ans else ""
        st = by_kind[kind]
        st[0] += 1
        st[1] += fix == gold
        st[2] += bool(fix) and fix != gold
        st[3] += gold in ans[1:4]
    total = [sum(v[i] for v in by_kind.values()) for i in range(4)]
    fa = sum(1 for a in clean_answers if a and a[0]) / max(1, len(clean_answers))
    return {
        "typos": total[0], "recall": total[1] / total[0], "wrong_fix": total[2] / total[0],
        "bar_recall3": total[3] / total[0], "false_autocorrect": fa, "clean": len(clean_answers),
        "by_kind": {k: {"n": v[0], "recall": v[1] / v[0], "bar_recall3": v[3] / v[0]} for k, v in sorted(by_kind.items())},
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sets", default="web,speech,lit")
    ap.add_argument("--ours-only", action="store_true", help="skip Monlam (tuning sweeps on dev)")
    args = ap.parse_args()
    results = {"sets": {}, "latency": {}, "sizes": {}}
    for name in args.sets.split(","):
        runs = load_runs(name)
        states = list(ks_queries(runs))
        print(f"[{name}] {len(runs)} runs, {sum(map(len, runs))} syllables, {len(states)} typing states", flush=True)
        ours, pstats = swift("predict", [(h, p) for *_, h, p in states], name)
        systems = {"yigly": ours}
        sizes, ng, dic = {}, None, None
        if not args.ours_only:
            mon, sizes, (ng, dic) = monlam_answers(runs, states)
            systems.update(mon)
        res = {sys: prediction_metrics(runs, states, ans) for sys, ans in systems.items()}

        # correction
        corr = {}
        for family in ("keyboard", "tispell"):
            items = typos.make(runs, seed=17, family=family)
            clean = []
            for r, run in enumerate(runs):
                t = (r * 7919) % len(run)
                clean.append((run[max(0, t - 3):t], run[t]))
            ans, cstats = swift("correct", [(h, t) for h, t, _, _ in items] + clean, f"{name}.{family}")
            corr[f"yigly/{family}"] = correction_metrics(items, ans[: len(items)], ans[len(items):])
            results["latency"].setdefault("yigly_commit", []).append(cstats)
            if args.ours_only:
                continue
            # Monlam has no autocorrect; what its bar shows for the typed text:
            ng_ans = [[""] + ng.predict(h, t) for h, t, _, _ in items]
            dic_ans = [[""] + [w.rstrip(TSHEG) for w in dic.predict(t)] for h, t, _, _ in items]
            corr[f"monlam-ngram/{family}"] = correction_metrics(items, ng_ans, [[""]] * len(clean))
            corr[f"monlam-dictionary/{family}"] = correction_metrics(items, dic_ans, [[""]] * len(clean))
        results["sets"][name] = {"prediction": res, "correction": corr,
                                 "runs": len(runs), "syllables": sum(map(len, runs))}
        results["latency"].setdefault("yigly_keystroke", []).append(pstats)
        results["sizes"] = {"yigly": pstats["model_bytes"], **sizes}
        out = "results.dev.json" if args.ours_only else "results.json"
        (BENCH / out).write_text(json.dumps(results, indent=2))
        for sys, m in res.items():
            print(f"  {sys:18s} top1 {m['top1']:.3f} top3 {m['top3']:.3f} KS {m['keystroke_savings']:.3f}")
        for sys, m in corr.items():
            print(f"  {sys:28s} recall {m['recall']:.3f} wrong {m['wrong_fix']:.3f} bar@3 {m['bar_recall3']:.3f} FA {m['false_autocorrect']:.4f}")


if __name__ == "__main__":
    main()
