"""Run botok on sentences dumped by nanhai-eval.ts (--dump) and save token spans.

usage: python run_botok_nanhai.py <sentences.json> <botok_out.json>
Needs `pip install botok psutil` (botok 1.1.7 was used). Output per sentence:
[[text, start, end, is_fused_particle, is_word_like], ...]
"""
import json, sys, time, warnings
warnings.filterwarnings("ignore")
sys.stdout.reconfigure(encoding="utf-8")
import psutil
proc = psutil.Process()
sents = json.load(open(sys.argv[1], encoding="utf-8"))
m0 = proc.memory_info().rss
t = time.time()
from botok import WordTokenizer
wt = WordTokenizer()
wt.tokenize("བཀྲ་ཤིས་བདེ་ལེགས།", split_affixes=True)
print(f"botok load {time.time() - t:.1f}s rss {m0 / 1e6:.0f}MB -> {proc.memory_info().rss / 1e6:.0f}MB")
out = []
chars = 0
bad = 0
t = time.time()
for s in sents:
    toks = wt.tokenize(s, split_affixes=True)
    row = [[k.text, k.start, k.start + k.len, bool(k.affix), k.chunk_type == "TEXT"] for k in toks]
    if "".join(x[0] for x in row) != s:
        bad += 1
    out.append(row)
    chars += len(s)
el = time.time() - t
print(f"{len(sents)} sentences, {chars} chars in {el:.1f}s => {el / chars * 1e6:.1f} ms per 1,000 chars; rss {proc.memory_info().rss / 1e6:.0f}MB")
print("sentences whose tokens do not re-join to the input:", bad)
json.dump(out, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False)
