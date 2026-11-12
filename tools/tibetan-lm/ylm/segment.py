"""Step 3: word segmentation with botok + the modern-botok dictionary.

Tokenizes a deterministic sample of the training runs (every Nth line) and
counts multi-syllable words. Only the counts of words seen in our corpus are
used downstream; no dictionary entries are copied into the model.

    python -m ylm.segment [--every N]

Output: cache/corpus/words.tsv  (syllables joined by "་" <TAB> count)
        cache/corpus/train_words_sample.txt.gz  (words separated by spaces)
"""
from __future__ import annotations

import argparse
import gzip
import shutil
from collections import Counter
from multiprocessing import Pool
from pathlib import Path

from .corpus import TRAIN_FILES
from .paths import CORPUS, RAW

PACKS = RAW / "botok-dialect-packs"
_tokenizer = None


def ensure_modern_pack() -> None:
    """botok's `general` pack with its tsikchen word list swapped for modern-botok's
    (that project's documented integration)."""
    modern = PACKS / "modern"
    if modern.exists():
        return
    from botok import WordTokenizer
    from botok.config import Config

    WordTokenizer(config=Config(base_path=str(PACKS)))  # downloads `general` on first use
    shutil.copytree(PACKS / "general", modern)
    shutil.copy(RAW / "modern-botok/dictionary/tsikchen.tsv", modern / "dictionary/words/tsikchen.tsv")


def _init() -> None:
    global _tokenizer
    from botok import WordTokenizer
    from botok.config import Config

    _tokenizer = WordTokenizer(config=Config(dialect_name="modern", base_path=str(PACKS)))


def tokenize(lines: list[str]) -> list[list[str]]:
    out = []
    for line in lines:
        text = "་".join(line.split()) + "་"
        words = []
        for token in _tokenizer.tokenize(text, split_affixes=False):
            syllables = [s for s in token.text.replace(" ", "").split("་") if s]
            if syllables:
                words.append("་".join(syllables))
        out.append(words)
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--every", type=int, default=25, help="tokenize every Nth training run")
    args = parser.parse_args()
    ensure_modern_pack()

    def batches():
        batch = []
        for name in TRAIN_FILES:
            with gzip.open(CORPUS / f"{name}.txt.gz", "rt", encoding="utf-8") as f:
                for i, line in enumerate(f):
                    if i % args.every == 0 and line.count(" ") >= 1:
                        batch.append(line)
                        if len(batch) == 2000:
                            yield batch
                            batch = []
        if batch:
            yield batch

    counts: Counter[str] = Counter()
    with Pool(initializer=_init) as pool, \
            gzip.open(CORPUS / "train_words_sample.txt.gz", "wt", encoding="utf-8") as sample:
        for result in pool.imap(tokenize, batches()):
            for words in result:
                sample.write(" ".join(words) + "\n")
                counts.update(w for w in words if "་" in w)
    with open(CORPUS / "words.tsv", "w", encoding="utf-8") as f:
        for word, n in counts.most_common():
            f.write(f"{word}\t{n}\n")
    print(f"{len(counts)} multi-syllable word types")


if __name__ == "__main__":
    main()
