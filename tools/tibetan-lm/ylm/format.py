"""The `.ylm` model file: our own compact, mmap-friendly binary format.

All integers little-endian. Every section starts on a 4-byte boundary.

    header   magic "YGLM", u32 version (1), then u32 counts and section offsets
             (see HEADER_FIELDS)
    codebooks 5 x 256 f32: natural-log values for uni_p, uni_bo, bi_p, bi_bo, tri_p
    vocab    u32 offsets[V+1] into a UTF-8 blob. id 0 = <unk>, 1 = <s> (empty
             strings); ids 2.. are sorted by UTF-8 bytes, so a typed prefix maps
             to one contiguous id range.
    unigram  u8 p[V], u8 bo[V] (backoff when used as a context), u8 flags[V]
             (bit 0: standard syllable per the eroux rules)
    bigram   u32 ctx_offsets[V+1]; then per entry, sorted by (context, word):
             u16 word[nB], u8 p[nB], u8 bo[nB], u8 tri_count[nB];
             u32 checkpoints[nB/64 + 1] = index of the first trigram of entry 64k
    trigram  per entry, grouped by context bigram entry, sorted by word:
             u16 word[nT], u8 p[nT]
    words    u32 offsets[V+1] by first syllable into a blob of entries
             [u8 length, u8 score, u16 ids[length-1]] (rest of the word),
             each group sorted by score descending. score = round(8 * ln count).

Lookup of trigram successors of (u, v): find v in u's bigram range -> entry j;
start = checkpoints[j / 64] + sum(tri_count[64*(j/64) ..< j]); count = tri_count[j].
"""
from __future__ import annotations

import struct
from pathlib import Path

import numpy as np

MAGIC = b"YGLM"
VERSION = 1
CHECKPOINT = 64
HEADER_FIELDS = ["V", "nBigram", "nTrigram", "wordBlobBytes",
                 "codebooks", "vocabOffsets", "vocabBlob", "unigram", "bigramCtx", "bigramEntries",
                 "checkpoints", "trigram", "wordOffsets", "wordBlob", "fileSize"]
HEADER_SIZE = 8 + 4 * len(HEADER_FIELDS)


def _pad(buf: bytearray) -> None:
    buf.extend(b"\0" * (-len(buf) % 4))


def write_model(path: Path, *, vocab, q, flags, bigram_ctx, bigram_w, trigram_ctx_index, trigram_w, words) -> dict:
    V = len(vocab)
    nB, nT = len(bigram_w), len(trigram_w)
    body = bytearray(HEADER_SIZE)
    offs: dict[str, int] = {}

    def section(name: str) -> None:
        _pad(body)
        offs[name] = len(body)

    section("codebooks")
    for key in ("uni_p", "uni_bo", "bi_p", "bi_bo", "tri_p"):
        body += q[key][1].astype("<f4").tobytes()

    blobs = [s.encode() for s in vocab]
    section("vocabOffsets")
    body += np.cumsum([0] + [len(b) for b in blobs], dtype=np.uint32).astype("<u4").tobytes()
    section("vocabBlob")
    body += b"".join(blobs)

    section("unigram")
    uni_p = np.zeros(V, np.uint8); uni_p[2:] = q["uni_p"][0]
    uni_bo = q["uni_bo"][0]
    body += uni_p.tobytes() + uni_bo.tobytes() + flags.astype(np.uint8).tobytes()

    section("bigramCtx")
    ctx_offsets = np.searchsorted(bigram_ctx, np.arange(V + 1)).astype("<u4")
    body += ctx_offsets.tobytes()
    section("bigramEntries")
    tri_count = np.bincount(trigram_ctx_index, minlength=nB)
    assert tri_count.max() <= 255
    body += bigram_w.astype("<u2").tobytes()
    body += q["bi_p"][0].tobytes() + q["bi_bo"][0].tobytes() + tri_count.astype(np.uint8).tobytes()
    section("checkpoints")
    first = np.r_[0, np.cumsum(tri_count)]
    body += first[::CHECKPOINT].astype("<u4").tobytes()

    section("trigram")
    body += trigram_w.astype("<u2").tobytes() + q["tri_p"][0].tobytes()

    groups: dict[int, list] = {}
    for ids, n in words:
        groups.setdefault(ids[0], []).append((min(255, round(8 * np.log(n))), ids[1:]))
    blob = bytearray()
    word_offsets = np.zeros(V + 1, np.uint32)
    for first_id in range(V):
        word_offsets[first_id] = len(blob)
        for score, rest in sorted(groups.get(first_id, []), key=lambda e: -e[0]):
            blob += struct.pack("<BB", len(rest) + 1, score) + np.array(rest, "<u2").tobytes()
    word_offsets[V] = len(blob)
    section("wordOffsets")
    body += word_offsets.astype("<u4").tobytes()
    section("wordBlob")
    body += blob
    _pad(body)
    offs["fileSize"] = len(body)

    counts = dict(V=V, nBigram=nB, nTrigram=nT, wordBlobBytes=len(blob))
    header = MAGIC + struct.pack("<I", VERSION) + struct.pack(
        f"<{len(HEADER_FIELDS)}I", *[counts.get(k, offs.get(k, 0)) for k in HEADER_FIELDS])
    body[:HEADER_SIZE] = header
    path.write_bytes(body)
    return dict(bytes=len(body), sections={k: offs[k] for k in offs})
