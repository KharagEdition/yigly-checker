"""Write expected values for the Swift reader's parity test.

    python -m ylm.parity <model.ylm> <out.json>

For contexts taken from the dev set: ln P of a few ids and the exact top-3
syllables (by full sort) for an empty and a one-letter prefix.
"""
from __future__ import annotations

import gzip
import itertools
import json
import sys
from pathlib import Path

import numpy as np

from .model import Model
from .paths import CORPUS


def main(model_path: Path, out: Path) -> None:
    m = Model(model_path)
    cases = []
    runs = [l.split() for l in itertools.islice(gzip.open(CORPUS / "dev.txt.gz", "rt", encoding="utf-8"), 0, 20000, 500)]
    for run in runs:
        for t in range(0, min(len(run), 4)):
            history = run[max(0, t - 2):t]
            ids = m.ids(history)
            lp = m.logprobs(ids)
            probe = sorted({*np.argsort(-lp)[:3].tolist(), *(i for i in m.ids(run[t:t + 1]) if i >= 2), 2, m.V - 1})
            prefix = run[t][:1]
            cases.append({
                "history": history,
                "logprobs": {m.vocab[i]: round(float(lp[i]), 5) for i in probe},
                "top3": m.top(ids, ""),
                "prefix": prefix,
                "top3_prefix": m.top(ids, prefix),
            })
    out.write_text(json.dumps(cases, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(cases)} cases -> {out}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
