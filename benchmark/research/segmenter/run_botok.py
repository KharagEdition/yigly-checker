import json, time, sys, warnings, os
warnings.filterwarnings("ignore")
sys.stdout.reconfigure(encoding="utf-8")
import psutil
p=psutil.Process()
D="../../data/"
def load(f,k): return [json.loads(l)[k] for l in open(D+f,encoding="utf-8")]
gi=load("grammar/bo.jsonl","input"); ge=load("grammar/bo.jsonl","expected"); ti=load("translation/bo-en.jsonl","input")
m0=p.memory_info().rss
t=time.time()
from botok import WordTokenizer
wt=WordTokenizer()
load_s=time.time()-t
m1=p.memory_info().rss
print(f"botok load {load_s:.1f}s rss before {m0/1e6:.0f}MB after {m1/1e6:.0f}MB")
out={}
chars=0;t=time.time()
for name,arr in (("gi",gi),("ge",ge),("ti",ti)):
    res=[]
    for s in arr:
        toks=wt.tokenize(s,split_affixes=False)
        res.append([[k.text,k.start,k.start+k.len] for k in toks])
        chars+=len(s)
    out[name]=res
el=time.time()-t
print(f"tokenized {chars} chars in {el:.2f}s => {el/chars*1e6:.1f} ms/1000 chars; rss peak-ish {p.memory_info().rss/1e6:.0f}MB")
json.dump(out,open("botok_out.json","w",encoding="utf-8"),ensure_ascii=False)
# tiling check
bad=0
for name,arr in (("gi",gi),("ge",ge),("ti",ti)):
    for s,r in zip(arr,out[name]):
        if "".join(x[0] for x in r)!=s: bad+=1
print("botok tokens not re-joining exactly:",bad)
