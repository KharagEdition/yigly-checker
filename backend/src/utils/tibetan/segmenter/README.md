# Tibetan word segmenter

Cuts Tibetan text into words. Plain TypeScript, no dependencies, nothing imported from outside this folder.

```ts
import { segment } from './segmenter';
segment('བོད་ཀྱི་སྐད་ཡིག');   // བོད་ (word) · ཀྱི་ (particle) · སྐད་ཡིག (word)
```

- Lossless for any input, never throws, offsets are UTF-16 offsets in the input.
- A fused particle (འི ས ར འམ འང འོ) is reported in the `affix` field of its word;
  `segment(text, { splitAffixes: true })` gives it as its own token.
- `createSegmenter({ words })` adds your own words. It shares the built-in dictionary instead of copying it
  (about 0.1 ms and no extra memory for 100 words), so it can be built per request.

| File | What |
|---|---|
| `index.ts` | Public API |
| `segmenter.ts` | The search (Viterbi over syllables) |
| `dictionary.ts` | Reads `data.ts` into a model; adds extra words |
| `chars.ts` | Character classes and the lookup key |
| `types.ts` | `Token`, `Affix`, `SegmentOptions`, `Model` |
| `data.ts` | **Generated** by `tools/tibetan-segmenter/build-dictionary.ts`. Do not edit by hand. |
| `NOTICE.md` | Data sources, credits and licences |

Design, numbers and limits: [`docs/ai-models/TIBETAN-SEGMENTER.md`](../../../../../docs/ai-models/TIBETAN-SEGMENTER.md).
Measurement: [`benchmark/research/segmenter/RESULTS.md`](../../../../../benchmark/research/segmenter/RESULTS.md).
Tests: `backend/tests/unit/tibetan-segmenter.test.ts`.
