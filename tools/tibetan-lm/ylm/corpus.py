"""Step 2: normalize, deduplicate and split the raw corpora.

Output (cache/corpus/): one gzip text file per split, one context run per
line, syllables separated by a space.

    train_web.txt.gz     FineWeb-2 train
    train_speech.txt.gz  STT train (recordings not in the validation split)
    train_lit.txt.gz     Nanhai train + children's stories
    dev.txt.gz           ~1% of FineWeb-2 and STT, by document / recording hash
    test_web.txt.gz      FineWeb-2's own test split (primary benchmark set)
    test_speech.txt.gz   STT, 2% of recordings (by recording-id hash) held out whole
    test_lit.txt.gz      10% of Nanhai files (literary / textbook prose)

Splits are a pure function of document ids, so they never change between runs.
Test sets are processed first; any paragraph of 4+ syllables that also occurs
in a test set is dropped from train/dev, as are repeated paragraphs.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import re
from collections import Counter
from multiprocessing import Pool
from pathlib import Path

import pyarrow.parquet as pq

from .paths import CORPUS, RAW
from .tibetan import is_clean_syllable, normalize, runs, tibetan_ratio

MIN_DEDUP_SYLLABLES = 4
TRAIN_FILES = ["train_web", "train_speech", "train_lit"]


def bucket(key: str) -> int:
    """Stable 0..999 bucket for a document key."""
    return int(hashlib.sha1(key.encode()).hexdigest()[:8], 16) % 1000


def stt_group(file_name: str) -> str:
    # STT_TT00124_00888.600-00892.250 -> STT_TT00124 (one recording)
    return "_".join(file_name.split("_")[:2])


# --- sources: yield (split, text) -----------------------------------------

def fineweb_docs():
    base = RAW / "fineweb2/data/bod_Tibt"
    for split_name, path in (("test_web", base / "test/000_00000.parquet"),
                             ("train", base / "train/000_00000.parquet")):
        table = pq.read_table(path, columns=["id", "text", "language_score"])
        for doc_id, text, score in zip(*(table.column(c).to_pylist() for c in ("id", "text", "language_score"))):
            if score < 0.7:
                continue
            if split_name == "train" and bucket(doc_id) < 10:
                yield "dev", text
            else:
                yield ("train_web" if split_name == "train" else split_name), text


def stt_docs():
    # Whole recordings are held out (2% test, 1% dev), drawn from the train and
    # validation parquets alike, so no test sentence shares a recording with train.
    base = RAW / "stt/data"
    for part in sorted(base.glob("*.parquet")):
        t = pq.read_table(part, columns=["file_name", "uni"])
        for name, text in zip(t.column("file_name").to_pylist(), t.column("uni").to_pylist()):
            b = bucket(stt_group(name))
            yield ("test_speech" if b < 20 else "dev" if b < 30 else "train_speech"), text


def nanhai_text(raw: str) -> str:
    # Word-segmented: words separated by spaces, affixed particles marked "-འི".
    raw = raw.replace("﻿", "").replace("-", "")
    return re.sub(r"[ \t]+", "་", raw)


def esukhia_docs():
    nanhai = sorted((RAW / "esukhia-corpora/Nanhai/CORPUS_TEXT_UTF8SIG").glob("*.txt"))
    for path in nanhai:
        split = "test_lit" if bucket(path.name) < 100 else "train_lit"
        yield split, nanhai_text(path.read_text(encoding="utf-8-sig", errors="replace"))
    for path in sorted((RAW / "esukhia-corpora/Childrens_Stories").glob("*.txt")):
        yield "train_lit", path.read_text(encoding="utf-8", errors="replace")


# --- processing --------------------------------------------------------------

def process(item):
    """(split, raw text) -> (split, [(paragraph key or None, [run, ...]), ...])"""
    split, text = item
    if not text or tibetan_ratio(text) < 0.5:
        return split, []
    paragraphs = []
    for line in normalize(text).split("\n"):
        line_runs = [[s for s in r if is_clean_syllable(s)] for r in runs(line)]
        line_runs = [r for r in line_runs if r]
        n = sum(map(len, line_runs))
        if n == 0:
            continue
        key = None
        if n >= MIN_DEDUP_SYLLABLES:
            key = hashlib.blake2b("|".join(" ".join(r) for r in line_runs).encode(), digest_size=8).digest()
        paragraphs.append((key, line_runs))
    return split, paragraphs


def main() -> None:
    CORPUS.mkdir(parents=True, exist_ok=True)
    order = ["test_web", "test_speech", "test_lit", "dev", *TRAIN_FILES]
    outs = {s: gzip.open(CORPUS / f"{s}.txt.gz", "wt", encoding="utf-8", compresslevel=3) for s in order}
    stats = {s: Counter() for s in order}
    test_keys: set[bytes] = set()
    seen: set[bytes] = set()

    def sources():
        # All test material first so train can be checked against it.
        for want_test in (True, False):
            for src in (fineweb_docs, stt_docs, esukhia_docs):
                for split, text in src():
                    if split.startswith("test") == want_test:
                        yield split, text

    with Pool() as pool:
        for split, paragraphs in pool.imap(process, sources(), chunksize=64):
            st = stats[split]
            st["docs"] += 1
            for key, line_runs in paragraphs:
                if key is not None:
                    if split.startswith("test"):
                        test_keys.add(key)
                    elif key in test_keys:
                        st["dropped_test_overlap"] += 1
                        continue
                    if key in seen:
                        st["dropped_duplicate"] += 1
                        continue
                    seen.add(key)
                for r in line_runs:
                    outs[split].write(" ".join(r) + "\n")
                    st["runs"] += 1
                    st["syllables"] += len(r)
    for f in outs.values():
        f.close()
    (CORPUS / "stats.json").write_text(json.dumps(stats, indent=2))
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
