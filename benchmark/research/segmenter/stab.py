import json, sys, difflib, collections
sys.stdout.reconfigure(encoding="utf-8")
rows=[json.loads(l) for l in open("../../data/grammar/bo.jsonl",encoding="utf-8")]
b=json.load(open("botok_out.json",encoding="utf-8"))
print(collections.Counter(e["subtype"] for r in rows for e in r["errors"]).most_common(25))
print("lens", sum(len(r["input"]) for r in rows)/len(rows))
def seg(toks): return [t[0] for t in toks]
# examples
import random
random.seed(1)
idx=sorted(random.sample(range(len(rows)),8))
for i in idx:
    r=rows[i]
    print("\n##",r["id"],[ (e["subtype"],e["wrong"],e["right"]) for e in r["errors"]])
    print("IN :"," | ".join(seg(b["gi"][i])))
    print("EXP:"," | ".join(seg(b["ge"][i])))
# stability: word-level diff size vs syllable-level diff size
tot=0;wd=0;sd=0;single=0;ones=0;n=0;dist=collections.Counter()
for i,r in enumerate(rows):
    a=seg(b["gi"][i]); e=seg(b["ge"][i])
    # nonspace non-shad tokens
    sm=difflib.SequenceMatcher(None,a,e,autojunk=False)
    ch=[op for op in sm.get_opcodes() if op[0]!="equal"]
    nwordsdiff=sum(max(o[2]-o[1],o[4]-o[3]) for o in ch)
    sa=r["input"].split("་"); se=r["expected"].split("་")
    sm2=difflib.SequenceMatcher(None,sa,se,autojunk=False)
    ch2=sum(max(o[2]-o[1],o[4]-o[3]) for o in sm2.get_opcodes() if o[0]!="equal")
    dist[(min(nwordsdiff,5),min(ch2,5))]+=1
    wd+=nwordsdiff; sd+=ch2; n+=1
print("\nmean changed word-tokens per item",wd/n,"mean changed syllables",sd/n)
print("(wordsChanged,sylChanged) hist:",sorted(dist.items()))
print("items where word-diff > syllable-diff:",sum(v for (w,s),v in dist.items() if w>s), "equal",sum(v for (w,s),v in dist.items() if w==s),"less",sum(v for (w,s),v in dist.items() if w<s))
