"""Evaluation-only loaders for MonlamAI keyboard prediction models.

Our own implementation of their published file formats, written from reading
their Android sources (prediction/ and prediction-native/). No Monlam code or
model file is part of this repository: point MONLAM_ASSETS at the
`app/src/main/assets` folder of a local checkout of monlam-keyboard-android.

Behaviour reproduced for a fair comparison:
- n-gram: 4-gram, 16-byte records (f64 context = sum id * 32768^k, i32 word,
  u32 count), absolute discounting D = 0.75 interpolated down to unigram,
  history = last 3 syllables, stops at the first unseen context.
- neural: 4-layer pre-LN transformer (d=256, 4 heads, ff=768, GELU, learned
  positions, tied output embedding), vocab 16,384 (0 <unk>, 1 <s>), context
  = last 32 tokens of [<s>] + history.
- hybrid: 0.6 * neural + 0.4 * n-gram over the union vocabulary.
- top-3: words starting with the typed prefix by probability (ties by
  lexical order); with no match, the overall top 3.
- dictionary (gen 1): top-3 by frequency among prefix matches, then
  edit-distance-1 neighbours.
"""
from __future__ import annotations

import bisect
import json
import math
import os
from pathlib import Path

import numpy as np

ASSETS = Path(os.environ.get("MONLAM_ASSETS", ""))


class _Index:
    """Lexically sorted vocabulary for prefix ranges (VocabularyIndex)."""

    def __init__(self, vocab: list[str], excluding: set[int]):
        self.ids = sorted((i for i in range(len(vocab)) if i not in excluding), key=lambda i: (vocab[i], i))
        self.keys = [vocab[i] for i in self.ids]
        self.ids_np = np.array(self.ids)
        self.rank = np.empty(len(vocab), dtype=np.int64)
        self.rank[self.ids_np] = np.arange(len(self.ids))

    def top(self, p: np.ndarray, prefix: str, k: int = 3) -> list[int]:
        if prefix:
            lo = bisect.bisect_left(self.keys, prefix)
            hi = bisect.bisect_left(self.keys, prefix + "\U0010FFFF")
            cand = self.ids_np[lo:hi]
        else:
            cand = self.ids_np
        cand = cand[p[cand] > 0]
        if len(cand) == 0:
            return []
        if len(cand) > 64:
            part = np.argpartition(-p[cand], min(k, len(cand) - 1))[: k + 32]
            cand = cand[part]
        order = np.lexsort((self.rank[cand], -p[cand]))
        return cand[order[:k]].tolist()


class MonlamNgram:
    D = 0.75

    def __init__(self, assets: Path = ASSETS):
        base = assets / "contextual/ngram"
        self.vocab = json.loads((base / "vocab.json").read_text(encoding="utf-8"))
        self.ids = {w: i for i, w in enumerate(self.vocab)}
        rec = np.dtype([("ctx", "<f8"), ("w", "<i4"), ("c", "<u4")])
        self.tables = {o: np.fromfile(base / f"order{o}-0.bin", dtype=rec) for o in (1, 2, 3, 4)}
        self.ctx = {o: t["ctx"] for o, t in self.tables.items()}
        uni = self.block(1, 0.0)
        self.unigram = np.zeros(len(self.vocab))
        self.unigram[uni["w"]] = uni["c"] / uni["c"].astype(np.float64).sum()
        self.index = _Index(self.vocab, {0})
        self.size_bytes = sum((base / f).stat().st_size for f in os.listdir(base))

    def block(self, order: int, context: float):
        c = self.ctx[order]
        lo, hi = np.searchsorted(c, context, "left"), np.searchsorted(c, context, "right")
        return self.tables[order][lo:hi]

    def distribution(self, history: list[str]) -> np.ndarray:
        p = self.unigram.copy()
        h = history[-3:]
        for order in range(2, min(4, len(h) + 1) + 1):
            terms = h[-(order - 1):]
            if any(t not in self.ids for t in terms):
                break
            context = 0.0
            for t in terms:
                context = context * 32768 + self.ids[t]
            blk = self.block(order, context)
            if len(blk) == 0:
                break
            counts = blk["c"].astype(np.float64)
            total = counts.sum()
            p *= self.D * len(blk) / total
            p[blk["w"]] += np.maximum(counts - self.D, 0) / total
        p[0] = 0
        return p

    def predict(self, history: list[str], prefix: str) -> list[str]:
        p = self.distribution(history)
        top = self.index.top(p, prefix) or self.index.top(p, "")
        return [self.vocab[i] for i in top]


class MonlamNeural:
    D, NL, NH, FF, V, MAXP, CTX = 256, 4, 4, 768, 16384, 1024, 32

    def __init__(self, assets: Path = ASSETS):
        base = assets / "contextual/neural"
        self.vocab = (base / "vocab.txt").read_text(encoding="utf-8").split("\n")[: self.V]
        assert self.vocab[0] == "<unk>" and self.vocab[1] == "<s>"
        self.ids = {w: i for i, w in enumerate(self.vocab)}
        w = np.fromfile(base / "weights.f32", dtype="<f4")
        D, FF = self.D, self.FF
        self.tok = w[: self.V * D].reshape(self.V, D)
        self.pos = w[self.V * D: (self.V + self.MAXP) * D].reshape(self.MAXP, D)
        o = (self.V + self.MAXP) * D
        self.layers = []

        def take(n, shape=None):
            nonlocal o
            a = w[o:o + n]
            o += n
            return a.reshape(shape) if shape else a

        for _ in range(self.NL):
            L = dict(n1w=take(D), n1b=take(D), inw=take(3 * D * D, (3 * D, D)), inb=take(3 * D),
                     outw=take(D * D, (D, D)), outb=take(D), n2w=take(D), n2b=take(D),
                     l1w=take(FF * D, (FF, D)), l1b=take(FF), l2w=take(D * FF, (D, FF)), l2b=take(D))
            self.layers.append(L)
        self.nfw, self.nfb = take(D), take(D)
        assert o == len(w)
        self.index = _Index(self.vocab, {0, 1})
        self.size_bytes = (base / "weights.f32").stat().st_size + (base / "vocab.txt").stat().st_size

    @staticmethod
    def _ln(x, g, b, eps=1e-5):
        m = x.mean(-1, keepdims=True)
        v = ((x - m) ** 2).mean(-1, keepdims=True)
        return (x - m) / np.sqrt(v + eps) * g + b

    def hidden(self, tokens: list[int]) -> np.ndarray:
        """Final normalized hidden state at every position of one window (T x D)."""
        T, D, H = len(tokens), self.D, self.NH
        hd = D // H
        x = self.tok[tokens] + self.pos[:T]
        mask = np.triu(np.full((T, T), -np.inf, dtype=np.float32), 1)
        erf = np.vectorize(math.erf, otypes=[np.float32])
        for L in self.layers:
            h = self._ln(x, L["n1w"], L["n1b"])
            qkv = h @ L["inw"].T + L["inb"]
            q, k, v = (qkv[:, i * D:(i + 1) * D].reshape(T, H, hd).transpose(1, 0, 2) for i in range(3))
            s = q @ k.transpose(0, 2, 1) / np.sqrt(hd) + mask
            s = np.exp(s - s.max(-1, keepdims=True))
            s /= s.sum(-1, keepdims=True)
            a = (s @ v).transpose(1, 0, 2).reshape(T, D)
            x = x + a @ L["outw"].T + L["outb"]
            h = self._ln(x, L["n2w"], L["n2b"])
            f = h @ L["l1w"].T + L["l1b"]
            f = 0.5 * f * (1 + erf(f * 0.70710678))
            x = x + f @ L["l2w"].T + L["l2b"]
        return self._ln(x, self.nfw, self.nfb)

    def probs_from_hidden(self, h: np.ndarray) -> np.ndarray:
        logits = self.tok @ h
        logits[:2] = -np.inf
        e = np.exp(logits - logits.max())
        return e / e.sum()

    def run_distributions(self, run: list[str]):
        """Distribution before each syllable of a run (history = run[:t])."""
        toks = [1] + [self.ids.get(s, 0) for s in run]
        n = len(run)
        first = self.hidden(toks[: min(n, self.CTX)])
        for t in range(n):
            if t + 1 <= self.CTX:
                yield self.probs_from_hidden(first[t])
            else:
                window = toks[: t + 1][-self.CTX:]
                yield self.probs_from_hidden(self.hidden(window)[-1])

    def predict_from(self, p: np.ndarray, prefix: str) -> list[str]:
        top = self.index.top(p, prefix) or self.index.top(p, "")
        return [self.vocab[i] for i in top]


class MonlamHybrid:
    LAMBDA = 0.60

    def __init__(self, ngram: MonlamNgram, neural: MonlamNeural):
        self.ngram, self.neural = ngram, neural
        self.vocab = sorted(set(ngram.vocab[1:]) | set(neural.vocab[2:]))
        union = {w: i for i, w in enumerate(self.vocab)}
        self.ng_map = np.array([union.get(w, -1) for w in ngram.vocab])
        self.ne_map = np.array([union.get(w, -1) for w in neural.vocab])
        self.index = _Index(self.vocab, set())

    def combine(self, p_ngram: np.ndarray, p_neural: np.ndarray) -> np.ndarray:
        p = np.zeros(len(self.vocab))
        m = self.ng_map[1:] >= 0
        np.add.at(p, self.ng_map[1:][m], (1 - self.LAMBDA) * p_ngram[1:][m])
        m = self.ne_map[2:] >= 0
        np.add.at(p, self.ne_map[2:][m], self.LAMBDA * p_neural[2:][m])
        return p / p.sum()

    def predict_from(self, p: np.ndarray, prefix: str) -> list[str]:
        # The Kotlin hybrid has no fallback when nothing matches the prefix.
        return [self.vocab[i] for i in self.index.top(p, prefix)]


class MonlamDictionary:
    """Gen-1 dictionary predictor (prefix completion + edit distance 1)."""

    def __init__(self, assets: Path = ASSETS):
        entries = []
        for line in (assets / "dictionaries/dictionary.txt").read_text(encoding="utf-8").splitlines():
            parts = line.strip().split(None, 1)
            if len(parts) == 2:
                entries.append((parts[0], int(parts[1]) if parts[1].strip().isdigit() else 0))
        entries.sort(key=lambda e: (-e[1], e[0]))
        self.terms = [t for t, _ in entries]
        self.size_bytes = (assets / "dictionaries/dictionary.txt").stat().st_size

    @staticmethod
    def _ed1(a: str, b: str) -> bool:
        if abs(len(a) - len(b)) > 1:
            return False
        if a == b:
            return True
        if len(a) == len(b):
            return sum(x != y for x, y in zip(a, b)) == 1
        s, l = (a, b) if len(a) < len(b) else (b, a)
        i = j = 0
        skipped = False
        while i < len(s) and j < len(l):
            if s[i] == l[j]:
                i += 1; j += 1
            elif not skipped:
                skipped = True; j += 1
            else:
                return False
        return True

    def predict(self, prefix: str) -> list[str]:
        if not prefix:
            return []
        out = [t for t in self.terms if t.startswith(prefix)][:3]
        if len(out) < 3:
            out += [t for t in self.terms if t not in out and self._ed1(prefix, t)][: 3 - len(out)]
        return out
