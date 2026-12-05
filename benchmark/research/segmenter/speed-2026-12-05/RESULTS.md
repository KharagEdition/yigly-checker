# Tibetan segmenter: speed under load, a Rust port, and what would raise accuracy

Measured on 2026-12-05. Earlier results (F1, average speed, load time) are in
[`../RESULTS.md`](../RESULTS.md); they are not repeated here. Raw numbers: `results/*.json`.

**Machine.** Intel Core Ultra 9 275HX (24 cores), 32 GB RAM, Windows 11 Home 10.0.26300.
Node 24.18.0, Python 3.14.6 + botok 1.1.7, rustc 1.99.1. One process at a time, nothing else heavy running.

**Inputs.** 1,000 snippets per length, cut at random places (fixed seed) from the Nanhai **test** split
(sentences joined by spaces), starting and ending at syllable boundaries. Mean lengths: 48, 198, 998, 4,998
and 19,998 characters. Every system gets the same snippets. The corpus text stays outside the repository.

**Systems.**

- **TS**: our segmenter (`backend/src/utils/tibetan/segmenter/`), one warm Node process.
- **botok**: botok 1.1.7, `WordTokenizer` built once, `tokenize(text, split_affixes=True)`, one warm Python process.
- **Rust**: the port in `rust/`, native `.exe`. The time includes turning the UTF-8 input into UTF-16.
- **Rust wasm**: the same code compiled to `wasm32-unknown-unknown` (plain exports, no wasm-bindgen), called
  from Node. The time includes copying the text into wasm memory and building the same `Token` objects as TS.
  "wasm raw" skips the objects (numbers only).

## 1. Latency per request (1,000 requests per length, after a warm-up)

Milliseconds per request.

| Length | System | p50 | p95 | p99 | Total, 1,000 requests | Characters / second |
|---|---|---|---|---|---|---|
| 50 | TS | 0.009 | 0.017 | 0.026 | 10 ms | 4.7 M |
| 50 | Rust | **0.004** | **0.005** | **0.005** | **4 ms** | **12.7 M** |
| 50 | Rust wasm | 0.008 | 0.014 | 0.022 | 9 ms | 5.5 M |
| 50 | botok | 1.59 | 2.51 | 3.54 | 2.27 s | 21 k |
| 200 | TS | 0.029 | 0.041 | 0.058 | 31 ms | 6.4 M |
| 200 | Rust | **0.016** | **0.018** | **0.020** | **16 ms** | **12.5 M** |
| 200 | Rust wasm | 0.025 | 0.030 | 0.057 | 25 ms | 7.8 M |
| 200 | botok | 6.06 | 8.27 | 10.6 | 6.29 s | 32 k |
| 1,000 | TS | 0.133 | 0.150 | 0.223 | 134 ms | 7.5 M |
| 1,000 | Rust | **0.080** | **0.092** | **0.109** | **81 ms** | **12.4 M** |
| 1,000 | Rust wasm | 0.120 | 0.133 | 0.149 | 121 ms | 8.3 M |
| 1,000 | botok | 36.7 | 56.1 | 82.1 | 40.7 s | 25 k |
| 5,000 | TS | 0.645 | 0.770 | 0.862 | 651 ms | 7.7 M |
| 5,000 | Rust | **0.392** | **0.435** | **0.513** | **391 ms** | **12.8 M** |
| 5,000 | Rust wasm | 0.584 | 0.648 | 0.731 | 583 ms | 8.6 M |
| 5,000 | botok | 159 | 374 | 491 | 188 s | 27 k |
| 20,000 | TS | 2.59 | 2.96 | 3.19 | 2.60 s | 7.7 M |
| 20,000 | Rust | **1.58** | **1.71** | **1.83** | **1.57 s** | **12.7 M** |
| 20,000 | Rust wasm | 2.33 | 2.51 | 2.70 | 2.31 s | 8.6 M |
| 20,000 | botok | 585 | 832 | 896 | 620 s | 32 k |

Speed-up, total time for 1,000 requests:

| Length | Rust vs TS | Rust wasm vs TS | wasm raw vs TS | TS vs botok |
|---|---|---|---|---|
| 50 | 2.7× | 1.16× | 1.20× | 222× |
| 200 | 1.9× | 1.21× | 1.32× | 205× |
| 1,000 | 1.7× | 1.11× | 1.17× | 304× |
| 5,000 | 1.7× | 1.12× | 1.15× | 288× |
| 20,000 | 1.7× | 1.12× | 1.17× | 239× |

In short:

- **Native Rust is about 1.7 times as fast as TS** (2.7 times on very short texts, where Node's per-call cost
  shows). **In the backend, through WebAssembly, the gain is only 11–21%.** V8 already compiles the TS search
  well; most of the native advantage is lost to the copy into wasm memory and to building the JS token
  objects (wasm raw, with no objects, is only 4–11 points better).
- TS stays linear: 7.5–7.7 M characters per second from 1,000 to 20,000 characters, p99 within 1.3× of p50.
- botok is 200–300 times slower than TS at every length. Its tail is wide (p99 2–3× p50 at 1,000–5,000).

## 2. Cold start: new process to first result

Wall time from starting the process to the first line of output, a 35-character sentence, median of 10
(min in brackets). "Inside" is the time measured by the process itself, from its first line of code.

| System | To first result | Inside the process | Bare runtime start |
|---|---|---|---|
| TS (compiled JS, as the backend runs it) | 67 ms (65) | 36 ms: import + build the dictionary | Node 38 ms |
| Rust wasm in Node | 58 ms (57) | 41 ms: compile 746 KB wasm + build | Node 38 ms |
| **Rust native** | **22 ms (21)** | **14 ms** | – |
| botok | 632 ms (605) | 485 ms | Python 164 ms |

For a long-running server this happens once, so it does not matter. It would matter for a CLI or a
serverless function: there, native Rust is 3 times faster to start than Node and 29 times faster than botok.

## 3. Memory

MB. "Before" is the process before the segmenter is loaded. The peak includes the 1,000 input texts of
the 20,000-character batch, which every process holds (about 40–60 MB), and the garbage of 4.1 M tokens.
The Node runs use ts-node, which explains most of the 82 MB "before".

| System | RSS before → after load | Growth | Heap after load (growth) | Peak RSS, 20,000-char batch | Process peak RSS |
|---|---|---|---|---|---|
| TS | 82 → 108 | **+26** | 36.8 (+10.8) | 278 (heap peak 157) | 279 |
| Rust wasm | 82 → 91 | **+10** | 26.3 (+0.3; wasm memory 22 MB outside the heap) | 205 (heap peak 111) | 240 |
| Rust wasm raw | 82 → 92 | +10 | 26.3 (+0.3) | 144 (heap peak 79) | 212 |
| **Rust** | 5 → 12 | **+7** | – | 73 (≈ 60 of it is the input file) | 131 |
| botok | 21 → 229 | **+209** | – | 279 | 382 |

The dictionary costs 7–10 MB in Rust and about 26 MB RSS (11 MB heap) in Node. botok needs 20 times more.
The TS and wasm peaks are mostly token objects waiting for the garbage collector, not the segmenter.

Sizes: the wasm file is 746 KB (253 KB gzip), with the dictionary inside; the native `.exe` is 860 KB.
The TS dictionary alone is 611 KB (190 KB gzip).

## 4. Does segmenter speed matter for the product?

On the server, `runTibetanRules` runs on the model's corrected text, with the server lexicon on (as
`grammar.service.ts` sets it up). The word check (ORTH-21) calls `segment()` inside it, on short windows.
1,000 snippets of 1,000 characters (`share.ts`):

| Step | p50 | p95 | p99 | Per request |
|---|---|---|---|---|
| `segment(text)` alone | 0.32 ms | 0.43 ms | 0.51 ms | 0.33 ms |
| `runTibetanRules(text)`, whole | 7.2 ms | 12.0 ms | 14.4 ms | 7.2 ms |
| … of which inside `segment()` | | | | 0.45 ms (27.8 calls) |

- **Segmentation is 6% of the rule engine's time** (10% if the request also segments the whole text once).
  The other 94% is the rules themselves.
- **The AI model call is about 0.7 s** (median of the production model,
  `benchmark/results/monlam-grammar-2026-11-06/README.md`). So in a whole Tibetan grammar request,
  segmentation is about **0.1%** of the time, and the rule engine about 1%.
- **Burst of 1,000 requests at once on one event loop** (segment + rules each): all done after 7.3 s,
  median request waits 3.6 s. Everything is synchronous, so one Node process does about 140 such
  requests per second; the segmenter takes 0.8 ms of each 7.3 ms. Replacing it with Rust in wasm would save
  about 0.1 ms per request (1–2%).

**Verdict on speed: segmenter speed does not matter for the product now.** If the rule engine ever becomes a
bottleneck, profile the rules (94%), not the segmenter.

`segment()` on its own measured 0.13 ms per 1,000 characters in section 1, but 0.32 ms here: interleaved with
the rules it runs with colder caches. Both are far below everything else in a request.

A side finding: `createSegmenter({ words })` (personal dictionary) copied the whole dictionary each call, about
13 ms. Built per request, it would cost more than the segmentation itself. **Fixed on 2026-12-05:** the added
words now sit in their own small maps (`Model.extra`), looked up only at syllables where one of them starts.
Measured on an idle machine (texts-1000, 100 added words):

| | Before (copy) | After |
|---|---|---|
| `createSegmenter({ words })`, 100 words | 4.6 ms | 0.1 ms |
| Heap per segmenter | 2.2 MB | ~0 |
| Segment with added words, ms per 1,000 chars | 0.134 | 0.148 (+10%) |
| Default `segment()`, ms per 1,000 chars | 0.131 | 0.131 (unchanged) |

Output is identical to the copy, token for token (4,000 inputs, both affix modes, 100 and 3,400 added
words). A segmenter with added words breaks even with the copy after ~300,000 characters; a first try
that subclassed `Map` made the default path 5–13% slower and was dropped.

## 5. The Rust port: identical output

`rust/src/lib.rs` (std only, no crates) is a line-by-line port of `chars.ts`, `dictionary.ts` and
`segmenter.ts`. `rust/build.rs` reads the dictionary string straight out of `data.ts` at build time, so there
is no second copy of the data in the repository. Offsets are UTF-16, as in TS.

`equiv.ts` compares every token (start, end, kind, known, affix span), in both affix modes:

| Input | Inputs | Characters | TS tokens (default / split) | Native identical | wasm identical |
|---|---|---|---|---|---|
| Every test-split sentence | 13,085 | 760,261 | 147,248 / 159,820 | **100%** | **100%** |
| Snippets of 50 | 1,000 | 48,372 | 10,505 / 11,242 | 100% | 100% |
| Snippets of 1,000 | 1,000 | 998,422 | 206,033 / 222,309 | 100% | 100% |
| Snippets of 20,000 | 1,000 | 19,998,442 | 4,144,347 / 4,473,758 | 100% | 100% |

**Match rate: 100%, token for token, on the whole test split and on 21 M characters of snippets.**

The port has its own small NFC code for Tibetan (Rust's std has no Unicode normalisation). On 200,000 random
strings of Tibetan letters it gives exactly what TS `lookupForm` gives.

One thing found in the TS code while checking this: `lookupForm` did not treat U+0F86 and U+0F87 as
reorderable marks, so a syllable such as ྆ + ༹ kept its order and its lookup key was not full NFC. 519 of
the 200,000 random strings hit this. These two signs are almost never in real text; the effect was at most
one unknown syllable. **Fixed on 2026-12-05** (0F86, 0F87 and 0FC6 added to `isReorderable` in `chars.ts`
and in the Rust port; a unit test now checks `lookupForm` against `normalize('NFC')` for every pair).
After the fix the count is 0, and TS, Rust and wasm still match token for token.

## 6. Should it be open-sourced, and in which form?

### What the dictionary data allows (from `backend/src/utils/tibetan/segmenter/NOTICE.md`)

| Source | Licence | What a release must do |
|---|---|---|
| Nanhai corpus word counts (train files only) | CC-BY-4.0 (© Esukhia) | Credit Esukhia, link the licence, say the counts are derived. Allowed commercially. |
| botok-data word lists (`general` pack) | README: public domain, "unless indicated otherwise" | Credit Esukhia / OpenPecha. The botok **code** is Apache-2.0, but no botok code is used. |
| Monlam Grand Dictionary word list (`mgd`, via botok-data 2019) | No licence file; use approved on a call with the botok builder, 2026-12-03 | **Get this in writing before publishing.** A private product using it is one thing; redistributing it to everyone is another. Credit Monlam IT Research Centre. |
| Tshig mdzod chen mo word list (`tc`, `tsikchen`) | botok-data README holds that a bare word list is not under copyright | Credit the dictionary. Low risk, but name it. |
| Verb list, spellchecker lists | CC0 | Nothing required; credit is polite. |

The credit line in NOTICE.md ("Word frequencies from the Nanhai corpus © Esukhia, CC-BY-4.0 … Monlam Grand
Dictionary word list … བོད་རྒྱ་ཚིག་མཛོད་ཆེན་མོ།") must ship with every package. Without the Monlam list the
dictionary loses about 30 k dictionary-only words; on Nanhai that costs almost nothing (section 5 of the
earlier results: corpus words only, F1 90.23 vs 90.39), so a Monlam-free build is a safe fallback.

The **code** licence is the owner's choice. MIT or Apache-2.0 match the ecosystem (botok is Apache-2.0).
Apache-2.0 adds a patent grant.

### Packaging options

Estimates are guesses for one developer who knows the code.

| Package | Who it serves | What is needed | Effort (guess) |
|---|---|---|---|
| **npm, TypeScript as it is** | Web and Node developers | Move the folder to its own package, build CJS + ESM + types, README, NOTICE, the unit tests. No Rust. | **1–2 days** |
| Rust crate (crates.io) | Rust users, base for the two below | Clean the prototype: `&str` API with byte and UTF-16 offsets, user words, docs, tests from the shared fixtures, CI. | 3–5 days |
| npm via wasm | Same as the first row | wasm-bindgen or the plain exports used here, a JS wrapper, both builds tested. Only 11–21% faster than TS in Node. | +2–3 days on the crate |
| **Python wheel via PyO3 + maturin** | Tibetan NLP people (they use Python and botok today) | Bindings, wheels for Windows / macOS / Linux (x86 + ARM) built in CI, PyPI. 200× faster and 20× lighter than botok. | +3–5 days on the crate |

**Advice.** If the goal is to share it, start with the TS package on npm (cheap, no new language to keep in
step). The Python wheel is the one with real value for others, because Tibetan NLP work happens in Python
and botok is the slow baseline there. That is the only reason to keep the Rust port. For Yigly's own backend,
Rust is not worth it: 0.1 ms per request, and a second implementation to keep identical (the shared test
split check in `equiv.ts` would have to run in CI).

## 7. Accuracy: where it stands and what could raise it

**Where it stands.** Word F1 **90.3** on the held-out test files (90.4 on dev); 91.8 when the known particle
inconsistency is taken out; 58% of sentences fully right.

**The ceiling.** The gold standard is not consistent: different annotators write ཡིན་ན, ནང་ལ, རང་གི as one
word in some files and as two in others (earlier results, section 4). Two very different methods, our search
and a boundary classifier, both stop at 90.4–90.7 on dev. About half of the 7,682 dev disagreements are of
this kind (error kinds 1, 6, 9, 11, 12, 13 and part of 2). About 38% are words in no list (names, new
compounds, long titles). So on this gold, about +0.5 is left for any method; the rest needs better data.

Options, ranked by expected gain for the cost. **Every gain below is a guess**, unless it says "measured".

| # | What | Expected gain | What it needs | Speed cost |
|---|---|---|---|---|
| 0 | **A real-world test set first**: 1,500–2,000 sentences of the text Yigly users write (social posts, school, news), pre-segmented by us and corrected by one reviewer, with a written convention | Not a gain; it is the only way to know whether any step below helps users. Nanhai is a proxy. | 20–30 reviewer-hours (guess: 500–1,000 words an hour when correcting) | none |
| 1 | **One convention.** Write a policy for the frequent pairs that are written both ways (word + particle, negation + verb, plural ཚོ; a few hundred pairs cover most), apply it to the Nanhai train/dev/test by script, retrain the counts | On a consistent gold: **+2 to +4 F1** (half the errors are this kind; not all are fixable). For users: steadier word cuts, so rules that need words fire the same way each time. | A Tibetan linguist: 10–20 h for the policy + 10–20 h spot-checks. Compute: minutes. CC-BY-4.0 allows the derived corpus (with credit). | none |
| 2 | **Name and place list** (people, places, monasteries, organisations; transliterated foreign names) | **+0.5 to +1.5 F1** (error kinds 5, 8, 10 are 17% of errors; maybe a third to a half are names). Larger on news text. | A list from a CC0 source (e.g. Wikidata Tibetan labels) or OpenPecha; 10–20 reviewer-hours to clean. +20–60 KB gzip. | none |
| 3 | **User dictionaries** in the product (personal dictionary words fed to the segmenter) | 0 on Nanhai. For each user: their own names and terms stop being cut or flagged. | 1–2 days of engineering, with an overlay instead of `createSegmenter` copying the model (section 4: 13 ms). | none if overlaid |
| 4 | **More hand-segmented modern text** (counts, not bare lists): 50–100 k words of current writing | **+0.5 to +1.5 F1** on modern text; most of today's gain came from counts (77.8 → 86.1, measured). | 100–200 reviewer-hours (correcting our output) | none |
| 5 | **A bigger, more modern bare word list** | **0 to +0.3** on Nanhai: adding 30 k dictionary-only words or Monlam frequencies moved dev F1 by −0.02 to +0.02 (measured). May help more on new vocabulary outside Nanhai. | Cheap if a list exists (licence check). | none |
| 6 | **A small boundary model** (CRF or a small neural net over syllables) to re-score boundaries | **+0.3 to +1.0 F1** on Nanhai; a simple classifier already measured 90.7 vs 90.4 on dev (+0.3). Most of its edge would be on new compounds. | 3–10 days of engineering; train on the Nanhai train split, CPU hours (CRF) or about 1 GPU-hour (small net). | CRF: 2–5× slower (guess). Small neural net in JS / wasm: 10–100× slower (guess), so 1–15 ms per 1,000 characters: still below the rule engine's 7 ms, far below the AI call. |

**Recommendation.** Do 0 first (without it no gain can be shown for real users), then 1 and 2: together the
largest likely gain (+2.5 to +5 F1 on a consistent gold, guess) for about 50–80 reviewer-hours and no speed
cost. Do 3 when the personal dictionary is wired to the Tibetan check. Leave 6 until 1 and 2 are done: on
today's inconsistent gold, a better model has little room to show anything.

## 8. How to run

From `backend/` (after `npm ci`). `$N` is `<Esukhia/Corpora>/Nanhai/CORPUS_TEXT_UTF8SIG`; `$W` is a work
folder **outside** the repository (it receives corpus text).

```bash
R=../benchmark/research/segmenter/speed-2026-12-05
# inputs (test split only)
node -r ts-node/register/transpile-only $R/make-inputs.ts --nanhai $N --work $W
# Rust: native and wasm (rustup target add wasm32-unknown-unknown)
(cd $R/rust && cargo build --release && cargo build --release --lib --target wasm32-unknown-unknown)
# identical output, all three
node -r ts-node/register/transpile-only $R/equiv.ts --work $W --out $R/results/equiv.json
# latency + memory
node --expose-gc -r ts-node/register/transpile-only $R/bench-node.ts --system ts --work $W --out $R/results/ts.json
node --expose-gc -r ts-node/register/transpile-only $R/bench-node.ts --system wasm --work $W --out $R/results/wasm.json
node --expose-gc -r ts-node/register/transpile-only $R/bench-node.ts --system wasm-raw --work $W --out $R/results/wasm-raw.json
$R/rust/target/release/seg bench $W $R/results/rust-native.json
python -I $R/bench_botok.py $W $R/results/botok.json          # about 15 minutes
# cold start, and the share of the rule engine's time
node -r ts-node/register/transpile-only $R/cold-start.ts --work $W --out $R/results/cold-start.json
node -r ts-node/register/transpile-only $R/share.ts --work $W --out $R/results/share.json
```

The Rust port is a prototype for this measurement. It is not built, tested or shipped by any app or CI job.
