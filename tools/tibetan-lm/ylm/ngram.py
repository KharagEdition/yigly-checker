"""Step 4: syllable 3-gram with interpolated modified Kneser-Ney, pruned and
8-bit quantized, written in our own binary format (see format.py).

No KenLM: counting, smoothing and pruning are done here with numpy, so the
build has no LGPL dependency at all.

    python -m ylm.ngram [--bigrams N] [--trigrams N] [--weight train_speech=2]

Source weights repeat a training file's counts (the keyboard is used for
everyday writing, which sits between web prose and transcribed speech).
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import pickle
from collections import Counter
from pathlib import Path

import numpy as np

from .corpus import TRAIN_FILES
from .format import write_model
from .paths import CORPUS, MODEL
from .syllables import is_plausible, standard_syllables

UNK, BOS = 0, 1
MIN_STANDARD = 3        # occurrences for a standard syllable to enter the vocabulary
MIN_OTHER = 100         # ... and for a structurally plausible non-standard one
MAX_SUCCESSORS = 255    # trigram successors kept per context (fits a u8 count)


DEFAULT_WEIGHTS = {"train_web": 1, "train_speech": 2, "train_lit": 2}


def syllable_counts(name: str) -> Counter:
    cache = MODEL / "work" / f"{name}.counts.pkl"
    if cache.exists():
        return pickle.loads(cache.read_bytes())
    counts: Counter = Counter()
    with gzip.open(CORPUS / f"{name}.txt.gz", "rt", encoding="utf-8") as f:
        for line in f:
            counts.update(line.split())
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(pickle.dumps(counts))
    return counts


def build_vocab(counts: Counter, max_vocab: int | None = None) -> list[str]:
    standard = standard_syllables()
    keep = [s for s, n in counts.items()
            if (s in standard and n >= MIN_STANDARD) or (n >= MIN_OTHER and is_plausible(s))]
    if max_vocab:
        keep = sorted(keep, key=lambda s: (-counts[s], s))[:max_vocab]
    keep.sort(key=lambda s: s.encode())  # id order == UTF-8 order, so a prefix is an id range
    assert len(keep) + 2 < 65536
    return ["", ""] + keep  # 0 <unk>, 1 <s>


def encode(name: str, vocab: list[str]) -> np.ndarray:
    key = hashlib.sha1("|".join(vocab).encode()).hexdigest()[:12]
    cache = MODEL / "work" / f"{name}.{key}.ids.npy"
    if cache.exists():
        return np.load(cache)
    index = {s: i for i, s in enumerate(vocab) if i >= 2}
    chunks, buf = [], []
    with gzip.open(CORPUS / f"{name}.txt.gz", "rt", encoding="utf-8") as f:
        for line in f:
            buf.append(BOS)
            buf.extend(index.get(s, UNK) for s in line.split())
            if len(buf) > 10_000_000:
                chunks.append(np.array(buf, dtype=np.uint16))
                buf = []
    chunks.append(np.array(buf, dtype=np.uint16))
    ids = np.concatenate(chunks)
    cache.parent.mkdir(parents=True, exist_ok=True)
    np.save(cache, ids)
    return ids


def discounts(counts: np.ndarray) -> np.ndarray:
    """Modified KN discounts D1, D2, D3+ (Chen & Goodman) from counts-of-counts."""
    n = np.bincount(np.minimum(counts, 5).astype(np.int64), minlength=6)
    y = n[1] / (n[1] + 2 * n[2])
    d = np.array([0.0, 1 - 2 * y * n[2] / n[1], 2 - 3 * y * n[3] / n[2], 3 - 4 * y * n[4] / n[3]])
    # Source weighting repeats counts, which can push estimates past the count itself.
    return np.clip(d, 0.0, [0.0, 0.95, 1.9, 2.85])


def group_sums(ctx: np.ndarray, values: np.ndarray):
    """For keys sorted by context: unique contexts, start index, and per-group sums."""
    uniq, start = np.unique(ctx, return_index=True)
    return uniq, start, np.add.reduceat(values, start)


def kn_level(ctx, counts, lower_p, d):
    """Interpolated KN for one order. Returns (p, gamma per row, ctx uniq, starts)."""
    disc = d[np.minimum(counts, 3)]
    uniq, start, total = group_sums(ctx, counts.astype(np.float64))
    n_by = [group_sums(ctx, (np.minimum(counts, 3) == k).astype(np.float64))[2] for k in (1, 2, 3)]
    gamma_ctx = (d[1] * n_by[0] + d[2] * n_by[1] + d[3] * n_by[2]) / total
    row_group = np.repeat(np.arange(len(uniq)), np.diff(np.append(start, len(ctx))))
    p = (counts - disc) / total[row_group] + gamma_ctx[row_group] * lower_p
    return p, gamma_ctx, uniq, start, row_group


def quantize(values: np.ndarray, levels: int = 256, iters: int = 6):
    """1-D k-means codebook; returns (codes u8, centers f32)."""
    centers = np.quantile(values, (np.arange(levels) + 0.5) / levels)
    centers = np.unique(centers)
    for _ in range(iters):
        edges = (centers[1:] + centers[:-1]) / 2
        codes = np.searchsorted(edges, values)
        sums = np.bincount(codes, weights=values, minlength=len(centers))
        cnt = np.bincount(codes, minlength=len(centers))
        centers = np.where(cnt > 0, sums / np.maximum(cnt, 1), centers)
    edges = (centers[1:] + centers[:-1]) / 2
    codes = np.searchsorted(edges, values).astype(np.uint8)
    out = np.zeros(levels, dtype=np.float32)
    out[:len(centers)] = centers
    return codes, out


def build(n_bigrams: int, n_trigrams: int, weights: dict[str, int], *,
          max_vocab: int | None = None, max_words: int | None = None, out=None) -> dict:
    counts: Counter = Counter()
    for name in TRAIN_FILES:
        for s, n in syllable_counts(name).items():
            counts[s] += n * weights[name]
    vocab = build_vocab(counts, max_vocab)
    V = len(vocab)
    print(f"vocabulary {V}, weights {weights}")
    a = np.concatenate([encode(name, vocab) for name in TRAIN_FILES for _ in range(weights[name])]).astype(np.int64)

    # --- raw counts ---------------------------------------------------------
    m2 = a[1:] != BOS
    big = (a[:-1] << 16 | a[1:])[m2]
    big_keys, big_counts = np.unique(big, return_counts=True)
    del big
    m3 = (a[2:] != BOS) & (a[1:-1] != BOS)
    tri = (a[:-2] << 32 | a[1:-1] << 16 | a[2:])[m3]
    tri_keys, tri_counts = np.unique(tri, return_counts=True)
    del tri, a, m2, m3
    print(f"bigram types {len(big_keys)}, trigram types {len(tri_keys)}")

    # --- continuation counts -------------------------------------------------
    # order 1: distinct left neighbours of w
    cc1 = np.bincount(big_keys & 0xFFFF, minlength=V).astype(np.float64)
    cc1[[UNK, BOS]] = 0
    p1 = cc1 / cc1.sum()
    # order 2: distinct left neighbours of (v, w); raw count when v is <s>
    suffix = tri_keys & 0xFFFFFFFF
    suf_keys, suf_n = np.unique(suffix, return_counts=True)
    cc2 = np.zeros(len(big_keys), dtype=np.int64)
    pos = np.searchsorted(big_keys, suf_keys)
    cc2[pos] = suf_n
    from_bos = (big_keys >> 16) == BOS
    cc2[from_bos] = big_counts[from_bos]
    keep2 = ((big_keys & 0xFFFF) != UNK) & ((big_keys >> 16) != UNK) & (cc2 > 0)
    b_keys, b_cc, b_raw = big_keys[keep2], cc2[keep2], big_counts[keep2]

    d2 = discounts(b_cc)
    d3 = discounts(tri_counts)
    print("discounts", d2.round(3), d3.round(3))

    b_ctx, b_w = b_keys >> 16, b_keys & 0xFFFF
    p2, g2_ctx, g2_uniq, _, _ = kn_level(b_ctx, b_cc, p1[b_w], d2)
    gamma2 = np.ones(V)
    gamma2[g2_uniq] = g2_ctx

    keep3 = ((tri_keys & 0xFFFF) != UNK) & (((tri_keys >> 16) & 0xFFFF) != UNK) & ((tri_keys >> 32) != UNK)
    t_keys, t_c = tri_keys[keep3], tri_counts[keep3]
    del tri_keys, tri_counts
    t_ctx, t_w = t_keys >> 16, t_keys & 0xFFFF
    t_v = t_ctx & 0xFFFF
    # P2(w|v) of the full model for every trigram (v, w)
    vw = t_v << 16 | t_w
    pos = np.searchsorted(b_keys, vw)
    found = (pos < len(b_keys)) & (b_keys[np.minimum(pos, len(b_keys) - 1)] == vw)
    p2_tri = np.where(found, p2[np.minimum(pos, len(b_keys) - 1)], gamma2[t_v] * p1[t_w])
    p3, g3_ctx, g3_uniq, _, t_group = kn_level(t_ctx, t_c, p2_tri, d3)

    # --- pruning --------------------------------------------------------------
    # Gain of storing an n-gram explicitly vs backing off, weighted by its count.
    t_gain = t_c * np.abs(np.log(p3) - np.log(g3_ctx[t_group] * p2_tri))
    t_gain[t_c < 2] = 0
    # rank within context so no context exceeds MAX_SUCCESSORS
    order = np.lexsort((-t_gain, t_ctx))
    rank = np.empty(len(order), dtype=np.int64)
    starts = np.r_[0, np.flatnonzero(np.diff(t_ctx[order])) + 1]
    run_start = np.repeat(starts, np.diff(np.r_[starts, len(order)]))
    rank[order] = np.arange(len(order)) - run_start
    t_gain[rank >= MAX_SUCCESSORS] = 0
    k3 = min(n_trigrams, int((t_gain > 0).sum()))
    t_sel = np.zeros(len(t_keys), bool)
    t_sel[np.argpartition(-t_gain, k3)[:k3]] = True

    b_gain = b_raw * np.abs(np.log(p2) - np.log(gamma2[b_ctx] * p1[b_w]))
    b_gain[b_raw < 2] = 0
    needed = np.isin(b_keys, np.unique(t_ctx[t_sel]))
    b_gain[needed] = np.inf
    k2 = min(max(n_bigrams, int(needed.sum())), int((b_gain > 0).sum()))
    b_sel = np.zeros(len(b_keys), bool)
    b_sel[np.argpartition(-b_gain, k2)[:k2]] = True
    print(f"kept bigrams {b_sel.sum()} (contexts needed {needed.sum()}), trigrams {t_sel.sum()}")

    B_keys, B_p = b_keys[b_sel], p2[b_sel]
    T_keys, T_p = t_keys[t_sel], p3[t_sel]
    B_ctx, B_w = B_keys >> 16, B_keys & 0xFFFF
    T_ctx, T_w = T_keys >> 16, T_keys & 0xFFFF

    # --- renormalized backoffs for the pruned model ---------------------------
    sum_p2 = np.bincount(B_ctx, weights=B_p, minlength=V)
    sum_p1 = np.bincount(B_ctx, weights=p1[B_w], minlength=V)
    bo2 = np.where(sum_p2 > 0, (1 - sum_p2) / np.maximum(1 - sum_p1, 1e-12), 1.0)
    bo2 = np.clip(bo2, 1e-9, None)

    def pruned_p2(v, w):
        key = v << 16 | w
        pos = np.searchsorted(B_keys, key)
        ok = (pos < len(B_keys)) & (B_keys[np.minimum(pos, len(B_keys) - 1)] == key)
        return np.where(ok, B_p[np.minimum(pos, len(B_keys) - 1)], bo2[v] * p1[w])

    lower = pruned_p2(T_ctx & 0xFFFF, T_w)
    t_idx = np.searchsorted(B_keys, T_ctx)  # context bigram entry for each trigram
    s3 = np.bincount(t_idx, weights=T_p, minlength=len(B_keys))
    s2 = np.bincount(t_idx, weights=lower, minlength=len(B_keys))
    bo3 = np.where(s3 > 0, (1 - s3) / np.maximum(1 - s2, 1e-12), 1.0)
    bo3 = np.clip(bo3, 1e-9, None)

    # --- words ----------------------------------------------------------------
    index = {s: i for i, s in enumerate(vocab) if i >= 2}
    words = []
    with open(CORPUS / "words.tsv", encoding="utf-8") as f:
        for line in f:
            w, n = line.rstrip("\n").split("\t")
            syl = w.split("་")
            if int(n) >= 5 and 2 <= len(syl) <= 4 and all(s in index for s in syl):
                words.append(([index[s] for s in syl], int(n)))
    words = words[:max_words] if max_words else words

    # --- quantize & write -------------------------------------------------------
    uni_lp, uni_bo = np.log(np.maximum(p1, 1e-12)), np.log(bo2)
    uni_bo[UNK] = 0.0  # <unk> as context: no successors, no penalty
    q = {}
    q["uni_p"] = quantize(uni_lp[2:])
    q["uni_bo"] = quantize(uni_bo)
    q["bi_p"] = quantize(np.log(B_p))
    q["bi_bo"] = quantize(np.log(bo3))
    q["tri_p"] = quantize(np.log(T_p))
    standard = standard_syllables()
    flags = np.array([1 if s in standard else 0 for s in vocab], dtype=np.uint8)
    path = out or MODEL / "tibetan.ylm"
    info = write_model(path, vocab=vocab, q=q, flags=flags,
                       bigram_ctx=B_ctx, bigram_w=B_w, trigram_ctx_index=t_idx, trigram_w=T_w,
                       words=words)
    info.update(weights=weights, vocab=V, bigrams=int(len(B_keys)), trigrams=int(len(T_keys)), words=len(words),
                discounts2=d2.tolist(), discounts3=d3.tolist())
    path.with_suffix(".json").write_text(json.dumps(info, indent=2))
    print(json.dumps(info, indent=2))
    return info


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--bigrams", type=int, default=1_200_000)
    ap.add_argument("--trigrams", type=int, default=1_500_000)
    ap.add_argument("--weight", action="append", default=[], help="file=N, e.g. train_speech=2")
    ap.add_argument("--max-vocab", type=int, help="small test fixtures only")
    ap.add_argument("--max-words", type=int)
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()
    weights = dict(DEFAULT_WEIGHTS)
    for item in args.weight:
        name, _, n = item.partition("=")
        weights[name] = int(n)
    MODEL.mkdir(parents=True, exist_ok=True)
    build(args.bigrams, args.trigrams, weights, max_vocab=args.max_vocab, max_words=args.max_words, out=args.out)
