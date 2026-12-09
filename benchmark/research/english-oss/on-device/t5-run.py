"""Runs a T5 grammar-correction model (ONNX, onnxruntime on the CPU) over the English cases.

The model was trained on single sentences (C4_200M), so each text is split into sentences, each
sentence is corrected on its own (greedy decoding), and the text is put back together with its
original spacing. Writes llm-<name>.json in the same shape as llm-run.mjs.
Usage: python -I t5-run.py <model-dir> <name> <out.json> [encoder.onnx] [decoder.onnx] [threads]
"""
import json, re, sys, time
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

mdir, name, out = sys.argv[1:4]
enc_file = sys.argv[4] if len(sys.argv) > 4 else "encoder_model.onnx"
dec_file = sys.argv[5] if len(sys.argv) > 5 else "init_decoder_model.onnx"
threads = int(sys.argv[6]) if len(sys.argv) > 6 else 4
opts = ort.SessionOptions()
opts.intra_op_num_threads = threads
enc = ort.InferenceSession(f"{mdir}/{enc_file}", opts, providers=["CPUExecutionProvider"])
dec = ort.InferenceSession(f"{mdir}/{dec_file}", opts, providers=["CPUExecutionProvider"])
tok = Tokenizer.from_file(f"{mdir}/tokenizer.json")
EOS, START = 1, 0

def correct_sentence(s: str) -> str:
    ids = tok.encode(s).ids
    if not ids or ids[-1] != EOS:
        ids = ids + [EOS]
    x = np.array([ids], dtype=np.int64)
    mask = np.ones_like(x)
    hidden = enc.run(None, {"input_ids": x, "attention_mask": mask})[0]
    outp = [START]
    for _ in range(int(len(ids) * 1.5) + 10):
        logits = dec.run(["logits"], {"input_ids": np.array([outp], dtype=np.int64), "encoder_attention_mask": mask, "encoder_hidden_states": hidden})[0]
        nxt = int(logits[0, -1].argmax())
        if nxt == EOS:
            break
        outp.append(nxt)
    return tok.decode(outp[1:], skip_special_tokens=True).strip()

# Sentence pieces with the whitespace that follows them, so the text can be rebuilt exactly.
SPLIT = re.compile(r"(.+?(?:[.!?]+[\"”’)]*|$))(\s+|$)", re.S)

def correct_text(t: str) -> str:
    parts = []
    for m in SPLIT.finditer(t):
        sent, space = m.group(1), m.group(2)
        if not sent:
            continue
        lead = len(sent) - len(sent.lstrip())
        core = sent.strip()
        parts.append(sent[:lead] + (correct_sentence(core) if re.search(r"[A-Za-z]", core) else core) + space)
    return "".join(parts)

cases = [json.loads(l) for l in open("en.jsonl", encoding="utf-8")]
results = []
for i, c in enumerate(cases):
    t0 = time.perf_counter()
    try:
        text = correct_text(c["input"])
        raw = None
    except Exception as e:  # keep going; a failed case counts as "no change"
        text, raw = None, str(e)[:300]
    results.append({"case": c["id"], "text": text, "raw": raw, "ms": (time.perf_counter() - t0) * 1000})
    if (i + 1) % 50 == 0:
        print(f"{name}: {i + 1}/{len(cases)}", flush=True)
ms = sorted(r["ms"] for r in results)
doc = {"results": results, "msPerCase": sum(ms) / len(ms), "medianMs": ms[len(ms) // 2], "unparsed": sum(r["text"] is None for r in results), "threads": threads}
json.dump(doc, open(out, "w", encoding="utf-8"))
print(f"{name} done: mean {doc['msPerCase']:.0f} ms, median {doc['medianMs']:.0f} ms, unparsed {doc['unparsed']}")
