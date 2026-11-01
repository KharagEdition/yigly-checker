"""Tibetan text normalization and syllable segmentation.

The keyboard engine (YiglyCore `TibetanText`) applies the same rules to what
the user has typed, so training text and live input look alike.
"""
from __future__ import annotations

import re
import unicodedata

TSHEG = "་"
SHAD = "།"

# Characters dropped outright: zero-width joiners/spaces, BOM, soft hyphen.
_INVISIBLE = dict.fromkeys(map(ord, "​‌‍⁠﻿­"), None)

# Discouraged or deprecated code points -> their recommended spellings
# (Unicode core spec §13.4, Table 13-6), applied after NFC.
_REPLACE = {
    "༌": TSHEG,              # non-breaking tsheg
    "ཱི": "ཱི",     # ཱི
    "ཱུ": "ཱུ",     # ཱུ
    "ཱྀ": "ཱྀ",     # ཱྀ
    "ཷ": "ྲཱྀ",
    "ཹ": "ླཱྀ",
    "ༀ": "ཨོཾ",  # ༀ -> ཨོཾ
}
_REPLACE_RE = re.compile("|".join(map(re.escape, _REPLACE)))

# A syllable: consonants, subjoined letters, vowel signs and in-syllable marks.
SYLLABLE_CHARS = "ཀ-ཬཱ-྄྆྇ྐ-ྼ༹༵༷"
_SYLLABLE_RE = re.compile(f"[{SYLLABLE_CHARS}]+")
# Anything that is neither a syllable character, a tsheg nor an inline space ends a context run.
_RUN_RE = re.compile(f"[{SYLLABLE_CHARS}་ \t]+")
_NOT_TIBETAN_RE = re.compile(f"[^{SYLLABLE_CHARS}]")


def normalize(text: str) -> str:
    """NFC, discouraged-code-point fixes, and tsheg/shad cleanup."""
    text = unicodedata.normalize("NFC", text.translate(_INVISIBLE))
    text = _REPLACE_RE.sub(lambda m: _REPLACE[m.group()], text)
    text = unicodedata.normalize("NFC", text)
    text = re.sub(f"{TSHEG}+", TSHEG, text)                       # ་་་ -> ་
    text = re.sub(f"{TSHEG}\\s*(?={SHAD})", lambda m: "", text)    # ཀ་། -> ཀ།
    text = re.sub(f"ང(?={SHAD})", "ང" + TSHEG, text)    # ང། -> ང་།
    text = re.sub(f"[ \t]*{TSHEG}[ \t]*", TSHEG, text)             # stray spaces around tsheg
    return text


def runs(text: str) -> list[list[str]]:
    """Split normalized text into context runs, each a list of syllables.

    A run is what the keyboard can use as left context: it ends at a shad,
    a digit, Latin text or a newline. Inside a run syllables are separated by
    tsheg or space.
    """
    out = []
    for run in _RUN_RE.findall(text):
        syllables = _SYLLABLE_RE.findall(run)
        if syllables:
            out.append(syllables)
    return out


def is_clean_syllable(s: str) -> bool:
    return bool(s) and not _NOT_TIBETAN_RE.search(s) and len(s) <= 12


def tibetan_ratio(text: str) -> float:
    letters = [c for c in text if not c.isspace()]
    if not letters:
        return 0.0
    return sum("ༀ" <= c <= "࿿" for c in letters) / len(letters)
