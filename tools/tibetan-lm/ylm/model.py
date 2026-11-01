"""Python reader for `.ylm` files (see format.py).

Used to tune the build and as a reference the Swift engine is checked
against (bench/parity). The keyboard itself uses YiglyCore's Swift reader.
"""
from __future__ import annotations

import bisect
import struct
from pathlib import Path

import numpy as np

from .format import CHECKPOINT, HEADER_FIELDS, MAGIC

UNK, BOS = 0, 1


class Model:
    def __init__(self, path: Path):
        buf = path.read_bytes()
        assert buf[:4] == MAGIC
        h = dict(zip(HEADER_FIELDS, struct.unpack_from(f"<{len(HEADER_FIELDS)}I", buf, 8)))
        V, nB, nT = h["V"], h["nBigram"], h["nTrigram"]
        self.V = V
        cb = np.frombuffer(buf, "<f4", 5 * 256, h["codebooks"]).reshape(5, 256).astype(np.float64)
        offs = np.frombuffer(buf, "<u4", V + 1, h["vocabOffsets"])
        blob = buf[h["vocabBlob"]:h["vocabBlob"] + int(offs[-1])]
        self.vocab = [blob[offs[i]:offs[i + 1]].decode() for i in range(V)]
        self.index = {s: i for i, s in enumerate(self.vocab) if i >= 2}
        u = h["unigram"]
        self.lp1 = cb[0][np.frombuffer(buf, np.uint8, V, u)]
        self.lbo2 = cb[1][np.frombuffer(buf, np.uint8, V, u + V)]
        self.flags = np.frombuffer(buf, np.uint8, V, u + 2 * V)
        self.lp1[:2] = -np.inf
        self.ctx_off = np.frombuffer(buf, "<u4", V + 1, h["bigramCtx"]).astype(np.int64)
        e = h["bigramEntries"]
        self.b_w = np.frombuffer(buf, "<u2", nB, e).astype(np.int64)
        self.b_lp = cb[2][np.frombuffer(buf, np.uint8, nB, e + 2 * nB)]
        self.b_lbo = cb[3][np.frombuffer(buf, np.uint8, nB, e + 3 * nB)]
        tri_count = np.frombuffer(buf, np.uint8, nB, e + 4 * nB).astype(np.int64)
        self.t_start = np.r_[0, np.cumsum(tri_count)]
        cp = np.frombuffer(buf, "<u4", nB // CHECKPOINT + 1, h["checkpoints"])
        assert np.array_equal(cp, self.t_start[::CHECKPOINT][: len(cp)])
        t = h["trigram"]
        self.t_w = np.frombuffer(buf, "<u2", nT, t).astype(np.int64)
        self.t_lp = cb[4][np.frombuffer(buf, np.uint8, nT, t + 2 * nT)]
        self.sorted_keys = self.vocab[2:]  # ids 2.. are in UTF-8 order == code point order
        self.size_bytes = len(buf)

    def ids(self, syllables: list[str]) -> list[int]:
        return [self.index.get(s, UNK) for s in syllables]

    def _bigram(self, v: int, w: int) -> int:
        lo, hi = self.ctx_off[v], self.ctx_off[v + 1]
        j = lo + np.searchsorted(self.b_w[lo:hi], w)
        return int(j) if j < hi and self.b_w[j] == w else -1

    def logprobs(self, history: list[int]) -> np.ndarray:
        """ln P(w | last two ids of [<s>] + history) for every id."""
        h = [BOS] + history
        v = h[-1]
        u = h[-2] if len(h) >= 2 else None
        lp = self.lp1.copy()
        if v != UNK:
            lp += self.lbo2[v]
            lo, hi = self.ctx_off[v], self.ctx_off[v + 1]
            lp[self.b_w[lo:hi]] = self.b_lp[lo:hi]
        if u is not None and u != UNK and v != UNK:
            j = self._bigram(u, v)
            if j >= 0:
                lp += self.b_lbo[j]
                s, e = self.t_start[j], self.t_start[j + 1]
                lp[self.t_w[s:e]] = self.t_lp[s:e]
        lp[:2] = -np.inf
        return lp

    def prefix_range(self, prefix: str) -> tuple[int, int]:
        lo = bisect.bisect_left(self.sorted_keys, prefix)
        hi = bisect.bisect_left(self.sorted_keys, prefix + "\U0010FFFF")
        return lo + 2, hi + 2

    def top(self, history: list[int], prefix: str = "", k: int = 3) -> list[str]:
        lp = self.logprobs(history)
        lo, hi = self.prefix_range(prefix) if prefix else (2, self.V)
        if lo >= hi:
            return []
        seg = lp[lo:hi]
        best = np.argsort(-seg, kind="stable")[:k]
        return [self.vocab[lo + i] for i in best]
