import time
t=time.time()
from botok import WordTokenizer
wt=WordTokenizer()
print("load",time.time()-t)
toks=wt.tokenize("དཔེ་མཛོད་ཀྱི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད།")
for k in toks: print(k.text, k.pos)
