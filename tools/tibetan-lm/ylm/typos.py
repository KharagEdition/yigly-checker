"""Synthetic Tibetan typos for the correction benchmark.

Two families, reported separately:

- "keyboard": slips the Yigly layout and Tibetan spelling make likely —
  neighbouring key, stacking (full form <-> subjoined), silent letter left
  out, sound-alike letter, missing tsheg (two syllables run together).
  These match the kinds of error our corrector models, so they are the
  optimistic case for us.
- "tispell": the corruption recipe of TiSpell (Lyric0620/TiSpell, MIT),
  reimplemented: random character delete / insert, tall<->short (base <->
  subjoined), visually similar letter, swap inside a syllable. Random
  insert/delete are errors our model only covers at "other edit" cost.

Every typo is a pure function of (seed, position), so sets are reproducible.
"""
from __future__ import annotations

import random

CONSONANTS = [chr(c) for c in range(0x0F40, 0x0F6B) if c not in (0x0F43, 0x0F48, 0x0F4D, 0x0F52, 0x0F57, 0x0F5C, 0x0F69)]
SUBJOINED = [chr(ord(c) + 0x50) for c in CONSONANTS]
VOWELS = ["ི", "ུ", "ེ", "ོ"]
SILENT = set("གདབམའརལས") | {"ྱ", "ྲ", "ླ", "ྭ"}

# Same key grid as YiglyCore TibetanKeyGrid (the letter pages of TibetanLayout, the Monlam
# keyboard's arrangement).
ROWS = [
    ([None, "ཉ", "ེ", "ར", "ཏ", "ཡ", "ུ", "ི", "ོ", "པ"], 1.0, 0.0),
    (["འ", "ས", "ད", "ང", "ག", "ཧ", "ཇ", "ཀ", "ལ"], 1.0, 0.5),
    (["ཟ", "ཛ", "ཅ", "ཙ", "བ", "ན", "མ"], 1.03, 1.395),
]
# The Shift page's letters on the same keys (None: a vowel, a mark or the same letter).
SHIFTED = [
    [None, "ཝ", None, None, "ཐ", None, None, None, None, "ཕ"],
    ["ཨ", "ཤ", "ཌ", "ཋ", "ཊ", None, None, "ཁ", None],
    ["ཞ", "ཥ", "ཆ", "ཚ", None, "ཎ", None],
]


def _page(names):
    return {k: (x0 + (i + 0.5) * w, y) for y, (_, w, x0) in enumerate(ROWS) for i, k in enumerate(names[y]) if k}


def _neighbours():
    """Keys around a letter on its own page, and the letter on the same key of the other page."""
    letters, upper = _page([r[0] for r in ROWS]), _page(SHIFTED)
    near = {}
    for page in (letters, upper):
        for a, (ax, ay) in page.items():
            found = near.setdefault(a, [])
            found += [b for b, (bx, by) in page.items() if b != a and b not in found and (ax - bx) ** 2 + (ay - by) ** 2 <= 1.69]
    for a, pa in letters.items():
        for b, pb in upper.items():
            if pa == pb:
                near[a].append(b)
                near[b].append(a)
    return near


NEIGHBOURS = _neighbours()
SOUND = [["ཁ", "ག"], ["ཆ", "ཇ"], ["ཐ", "ད"], ["ཕ", "བ"], ["ཚ", "ཛ"], ["ཤ", "ཞ"], ["ས", "ཟ"],
         ["ཀ", "ག"], ["ཅ", "ཇ"], ["ཏ", "ད"], ["པ", "བ"], ["ཙ", "ཛ"], ["ི", "ེ"], ["ུ", "ོ"]]
SOUND_STACKS = [["ཀྱ", "ཅ"], ["ཁྱ", "ཆ"], ["གྱ", "ཇ"], ["བྱ", "ཇ"], ["ཕྱ", "ཆ"], ["གྲ", "ད"], ["དྲ", "ད"],
                ["བྲ", "ད"], ["ཀྲ", "ཏ"], ["ཁྲ", "ཐ"], ["མྱ", "ཉ"], ["ཟླ", "ད"]]
# Visually similar letters (TiSpell's homomorphic table, abridged).
LOOK = {"ཀ": "གཁ", "ཁ": "ཀག", "ག": "ཀཁ", "ང": "དཏར", "ཅ": "ཙ", "ཆ": "ཚ", "ཇ": "ཛཟ", "ཏ": "ངད", "ཐ": "ཟ",
        "ད": "ངཏ", "པ": "བཕ", "ཕ": "པབ", "བ": "པཕ", "ཙ": "ཅ", "ཚ": "ཆ", "ཛ": "ཇཟ", "ཟ": "ཐཇཛ", "ར": "ང"}


def full(c: str) -> str | None:
    return chr(ord(c) - 0x50) if "ྐ" <= c <= "ྼ" else None


def sub(c: str) -> str | None:
    return chr(ord(c) + 0x50) if "ཀ" <= c <= "ཬ" else None


def keyboard_typo(s: str, nxt: str | None, rng: random.Random) -> tuple[str, str] | None:
    """(kind, typed) or None when this syllable offers no such slip."""
    kinds = ["proximity", "stacking", "silent", "sound"] + (["tsheg"] if nxt else [])
    rng.shuffle(kinds)
    for kind in kinds:
        idx = list(range(len(s)))
        rng.shuffle(idx)
        if kind == "tsheg":
            return kind, s + nxt
        if kind == "sound":
            for a, b in rng.sample(SOUND_STACKS, len(SOUND_STACKS)):
                for x, y in ((a, b), (b, a)):
                    if x in s:
                        return kind, s.replace(x, y, 1)
        for i in idx:
            c = s[i]
            if kind == "proximity":
                base = full(c) or c
                options = NEIGHBOURS.get(base, [])
                if full(c):
                    options = [sub(o) for o in options if sub(o)]
                if options:
                    return kind, s[:i] + rng.choice(options) + s[i + 1:]
            elif kind == "stacking" and i > 0 and full(c):
                return kind, s[:i] + full(c) + s[i + 1:]
            elif kind == "silent" and (c in SILENT or full(c) in SILENT) and len(s) > 1:
                return kind, s[:i] + s[i + 1:]
            elif kind == "sound":
                for group in SOUND:
                    if c in group:
                        return kind, s[:i] + rng.choice([g for g in group if g != c]) + s[i + 1:]
    return None


def tispell_typo(s: str, rng: random.Random) -> tuple[str, str] | None:
    ops = ["delete", "insert", "tall_short", "homomorphic", "swap"]
    rng.shuffle(ops)
    for op in ops:
        i = rng.randrange(len(s))
        if op == "delete" and len(s) > 1:
            return op, s[:i] + s[i + 1:]
        if op == "insert":
            j = rng.randrange(len(s) + 1)
            return op, s[:j] + rng.choice(CONSONANTS + VOWELS) + s[j:]
        if op == "tall_short":
            cands = [k for k, c in enumerate(s) if full(c) or (k > 0 and sub(c))]
            if cands:
                k = rng.choice(cands)
                c = s[k]
                return op, s[:k] + (full(c) or sub(c)) + s[k + 1:]
        if op == "homomorphic":
            cands = [k for k, c in enumerate(s) if c in LOOK]
            if cands:
                k = rng.choice(cands)
                return op, s[:k] + rng.choice(LOOK[s[k]]) + s[k + 1:]
        if op == "swap" and len(s) > 2:
            a, b = rng.sample(range(len(s)), 2)
            t = list(s)
            t[a], t[b] = t[b], t[a]
            if "".join(t) != s:
                return op, "".join(t)
    return None


def make(runs: list[list[str]], seed: int, family: str, per_run: int = 1):
    """[(history, typed, gold, kind)] — gold may span two syllables for a missing tsheg."""
    out = []
    for r, run in enumerate(runs):
        rng = random.Random(f"{seed}:{family}:{r}")
        if len(run) < 2:
            continue
        for _ in range(per_run):
            t = rng.randrange(len(run))
            s, nxt = run[t], run[t + 1] if t + 1 < len(run) else None
            res = keyboard_typo(s, nxt, rng) if family == "keyboard" else tispell_typo(s, rng)
            if not res or res[1] == s:
                continue
            kind, typed = res
            gold = s + "་" + nxt if kind == "tsheg" else s
            out.append((run[max(0, t - 3):t], typed, gold, kind))
    return out
