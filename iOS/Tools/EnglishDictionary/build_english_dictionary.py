#!/usr/bin/env python3
"""Builds the English keyboard dictionary (en_US.ygld) for YiglyEnglish.

Inputs (download them first; see README.md in this folder):
  * AOSP LatinIME `dictionaries/en_US_wordlist.combined.gz` (Apache-2.0):
    words, unigram frequencies (0-255, log scale), whitelist shortcuts.
  * Tatoeba `eng_sentences.tsv.bz2` (CC BY 2.0 FR): sentences, counted here
    into next-word (bigram) statistics, because the AOSP lists have none.

Usage:
  python3 build_english_dictionary.py WORDLIST.combined.gz eng_sentences.tsv.bz2 OUT.ygld

The binary layout is documented in
`Packages/YiglyCore/Sources/YiglyEnglish/Lexicon.swift`; `TrieBuilder.swift`
writes the same layout at runtime for the user dictionary.
"""
import bz2
import collections
import gzip
import math
import re
import struct
import sys
import unicodedata

VERSION = 1
HEADER_SIZE = 64
FLAG_OFFENSIVE = 1
FLAG_SHORTCUT = 2
FLAG_NOT_A_WORD = 4  # only there for its shortcut ("alot" -> "a lot")

MAX_PROBABILITY = 255
MAX_BIGRAM_ENCODED_PROBABILITY = 15
PROBABILITY_ENCODING_SCALER = 8.0  # LatinIME ProbabilityUtils

MIN_CONTEXT_COUNT = 5     # a previous word needs this many occurrences
MIN_BIGRAM_COUNT = 2      # a word pair needs this many occurrences
MAX_BIGRAMS_PER_WORD = 12

# Tatoeba's stock characters and their favourite city; they appear in a large
# share of its sentences and would otherwise dominate the predictions
# ("I" -> "Tom", "to" -> "Boston").
SKIPPED_TOKENS = {"Tom", "Mary", "Tom's", "Mary's", "Boston"}

TOKEN = re.compile(r"[A-Za-z0-9]+(?:'[A-Za-z]+)*")
SENTENCE_END = re.compile(r"[.!?;:]+")


def key_of(word):
    """LatinIME's toBaseLowerCase: strip accents, lowercase."""
    decomposed = unicodedata.normalize("NFD", word)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).lower()


def read_wordlist(path):
    words = []  # (word, prob, flags, shortcut)
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            if line.startswith(" word="):
                fields = dict(part.split("=", 1) for part in line.strip().split(","))
                flags = FLAG_OFFENSIVE if fields.get("possibly_offensive") == "true" else 0
                if fields.get("not_a_word") == "true":
                    flags |= FLAG_NOT_A_WORD
                words.append([fields["word"], int(fields["f"]), flags, None])
            elif line.startswith("  shortcut=") and words:
                target, kind = line.strip()[len("shortcut="):].rsplit(",f=", 1)
                if kind == "whitelist":
                    words[-1][3] = target
                    words[-1][2] |= FLAG_SHORTCUT
    return words


def count_bigrams(path, known, lower_index):
    def resolve(token, first):
        if token in SKIPPED_TOKENS:
            return None
        if token in known:
            return token
        lowered = token.lower()
        if lowered in known:
            return lowered
        if first:
            return lower_index.get(lowered)
        return None

    pairs = collections.Counter()
    contexts = collections.Counter()
    sentences = 0
    with bz2.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 3:
                continue
            text = parts[2].replace("’", "'")
            for sentence in SENTENCE_END.split(text):
                tokens = TOKEN.findall(sentence)
                if not tokens:
                    continue
                sentences += 1
                prev = "<s>"
                for i, token in enumerate(tokens):
                    word = resolve(token, i == 0)
                    if prev is not None and word is not None:
                        pairs[(prev, word)] += 1
                        contexts[prev] += 1
                    elif prev is not None:
                        contexts[prev] += 1
                    prev = word
    return pairs, contexts, sentences


def encode_bigram(unigram, conditional):
    """Inverse of LatinIME ProbabilityUtils::computeProbabilityForBigram."""
    raw = MAX_PROBABILITY + math.log2(conditional) * PROBABILITY_ENCODING_SCALER
    if raw <= unigram:
        return None
    step = (MAX_PROBABILITY - unigram) / (1.5 + MAX_BIGRAM_ENCODED_PROBABILITY)
    encoded = int(round((raw - unigram) / step)) - 1
    return max(0, min(MAX_BIGRAM_ENCODED_PROBABILITY, encoded))


def decode_bigram(unigram, encoded):
    step = (MAX_PROBABILITY - unigram) / (1.5 + MAX_BIGRAM_ENCODED_PROBABILITY)
    return unigram + int((encoded + 1) * step)


def main(wordlist_path, sentences_path, out_path):
    words = read_wordlist(wordlist_path)
    # Group surface forms by key; within a key, most frequent first.
    words = [w for w in words if key_of(w[0]) and len(w[0].encode("utf-8")) < 256]
    words.sort(key=lambda w: (key_of(w[0]), -w[1], w[0]))
    probability = {w[0]: w[1] for w in words if not w[2] & FLAG_NOT_A_WORD}
    lower_index = {}
    for w in sorted(words, key=lambda w: -w[1]):
        if w[2] & FLAG_NOT_A_WORD:
            continue
        lower_index.setdefault(w[0].lower(), w[0])

    pairs, contexts, sentences = count_bigrams(sentences_path, probability, lower_index)
    by_prev = collections.defaultdict(list)
    for (prev, nxt), count in pairs.items():
        if count < MIN_BIGRAM_COUNT or contexts[prev] < MIN_CONTEXT_COUNT:
            continue
        encoded = encode_bigram(probability[nxt], count / contexts[prev])
        if encoded is None:
            continue
        by_prev[prev].append((decode_bigram(probability[nxt], encoded), count, nxt, encoded))
    for prev in by_prev:
        by_prev[prev].sort(key=lambda b: (-b[0], -b[1], b[2]))
        del by_prev[prev][MAX_BIGRAMS_PER_WORD:]

    # Alphabet of key characters; index 0 is the root.
    alphabet = sorted({c for w in words for c in key_of(w[0])})
    assert len(alphabet) < 255, len(alphabet)
    char_index = {c: i + 1 for i, c in enumerate(alphabet)}

    # Word section. Bigram targets are patched once all offsets are known.
    word_offset = {}
    word_blob = bytearray()
    for word, prob, flags, shortcut in words:
        word_offset[word] = len(word_blob)
        utf8 = word.encode("utf-8")
        word_blob += struct.pack("<BBBBI", prob, flags, 0, len(utf8), 0) + utf8
        if shortcut is not None:
            target = shortcut.encode("utf-8")
            word_blob += struct.pack("<B", len(target)) + target

    bigram_blob = bytearray()
    bigram_count = 0

    def write_bigrams(entries):
        nonlocal bigram_count
        start = bigram_count
        for _, _, nxt, encoded in entries:
            bigram_blob.extend(struct.pack("<IB", word_offset[nxt], encoded))
            bigram_count += 1
        return start

    for word, offset in word_offset.items():
        entries = by_prev.get(word)
        if entries:
            start = write_bigrams(entries)
            struct.pack_into("<B", word_blob, offset + 2, len(entries))
            struct.pack_into("<I", word_blob, offset + 4, start)
    bos_entries = by_prev.get("<s>", [])
    bos_start = write_bigrams(bos_entries)

    # Trie over keys, nodes in breadth-first order so siblings are contiguous.
    root = {"children": {}, "words": [], "max": 0}
    for word, prob, flags, _ in words:
        node = root
        reachable = 0 if flags & (FLAG_OFFENSIVE | FLAG_NOT_A_WORD) else prob
        node["max"] = max(node["max"], reachable)
        for c in key_of(word):
            node = node["children"].setdefault(c, {"children": {}, "words": [], "max": 0})
            node["max"] = max(node["max"], reachable)
        node["words"].append(word)

    order = [(root, 0)]
    index = 0
    while index < len(order):
        node, _ = order[index]
        node["first_child"] = len(order)
        for c in sorted(node["children"], key=lambda ch: char_index[ch]):
            order.append((node["children"][c], char_index[c]))
        index += 1
    node_blob = bytearray()
    for node, char in order:
        first_word = word_offset[node["words"][0]] if node["words"] else 0
        assert len(node["children"]) < 256 and len(node["words"]) < 256
        node_blob += struct.pack("<BBBBII", char, node["max"], len(node["children"]),
                                 len(node["words"]), node["first_child"], first_word)

    alphabet_blob = b"".join(struct.pack("<I", ord(c)) for c in alphabet)
    alphabet_offset = HEADER_SIZE
    nodes_offset = alphabet_offset + len(alphabet_blob)
    words_offset = nodes_offset + len(node_blob)
    bigrams_offset = words_offset + len(word_blob)
    header = struct.pack("<4sHHIIIIIIIIII", b"YGLD", VERSION, len(alphabet), len(order),
                         nodes_offset, words_offset, len(word_blob), bigrams_offset,
                         bigram_count, bos_start, len(bos_entries), alphabet_offset, len(words))
    header += bytes(HEADER_SIZE - len(header))
    with open(out_path, "wb") as out:
        out.write(header + alphabet_blob + node_blob + word_blob + bigram_blob)

    total = HEADER_SIZE + len(alphabet_blob) + len(node_blob) + len(word_blob) + len(bigram_blob)
    print(f"words {len(words)}, trie nodes {len(order)}, alphabet {len(alphabet)}")
    print(f"sentences {sentences}, bigram lists {len(by_prev)}, bigrams {bigram_count}")
    print(f"bytes: nodes {len(node_blob)}, words {len(word_blob)}, "
          f"bigrams {len(bigram_blob)}, total {total}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
