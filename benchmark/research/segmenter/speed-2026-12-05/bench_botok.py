"""Warm latency and memory of botok in one Python process (WordTokenizer built once).

usage: python -I bench_botok.py <work dir with texts-<L>.txt> <out.json> [requests per length]
Same method as bench-node.ts: per length 10 warm-up calls (botok is slow; 100 would take minutes),
then the timed calls one at a time, tokenize(text, split_affixes=True) as in run_botok_nanhai.py.
Memory: RSS after load, highest RSS after each call of the 20,000-character batch, process peak (Windows
peak working set). Needs botok 1.1.7 and psutil.
"""
import json, os, platform, sys, time, warnings
warnings.filterwarnings("ignore")
import psutil

proc = psutil.Process()
work, out_path = sys.argv[1], sys.argv[2]
per_len = int(sys.argv[3]) if len(sys.argv) > 3 else 1000
MB = lambda n: round(n / 1e6, 1)

rss0 = proc.memory_info().rss
t0 = time.perf_counter()
from botok import WordTokenizer, __version__ as botok_version
wt = WordTokenizer()
wt.tokenize("བཀྲ་ཤིས་བདེ་ལེགས།", split_affixes=True)
load_ms = (time.perf_counter() - t0) * 1000
rss_idle = proc.memory_info().rss

def pct(s, p):
    import math
    return s[max(1, math.ceil(p / 100 * len(s))) - 1]

lengths = []
peak = 0
for L in [50, 200, 1000, 5000, 20000]:
    with open(os.path.join(work, f"texts-{L}.txt"), encoding="utf-8") as f:
        texts = f.read().split("\n")[:-1][:per_len]
    for t in texts[:10]:
        wt.tokenize(t, split_affixes=True)
    lat = []
    chars = 0
    for t in texts:
        s = time.perf_counter()
        wt.tokenize(t, split_affixes=True)
        lat.append((time.perf_counter() - s) * 1000)
        chars += len(t)
        if L == 20000:
            peak = max(peak, proc.memory_info().rss)
    total = sum(lat)
    s = sorted(lat)
    row = {"len": L, "requests": len(texts), "chars": chars, "p50": round(pct(s, 50), 4), "p95": round(pct(s, 95), 4),
           "p99": round(pct(s, 99), 4), "totalMs": round(total, 2), "charsPerSec": round(chars / (total / 1000))}
    if L == 20000:
        row["peakRssSampledMB"] = MB(peak)
    lengths.append(row)
    print(json.dumps(row), flush=True)

mi = proc.memory_info()
result = {"system": "botok-python", "python": platform.python_version(), "botok": botok_version, "loadMs": round(load_ms, 1),
          "rssBeforeLoadMB": MB(rss0), "rssIdleMB": MB(rss_idle), "lengths": lengths,
          "peakRssProcessMB": MB(getattr(mi, "peak_wset", 0))}
json.dump(result, open(out_path, "w", encoding="utf-8"), indent=1)
print(json.dumps({k: v for k, v in result.items() if k != "lengths"}))
