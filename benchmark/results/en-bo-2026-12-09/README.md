# English → Tibetan run en-bo-2026-12-09

All 270 cases of `data/translation/en-bo.jsonl` (references not yet reviewed by a native speaker), the app's
translation prompt, 7 models, 1,890 answers, $1.77. Auto-scored only (T3 chrF, T4 facts kept, T5 language and
script); not judged yet. Write-up: `docs/ai-models/LATENCY-AND-TRANSLATION-2026-12.md` §5.2.

Run with (keys from `backend/.env`):

```
node benchmark/scripts/run.mjs --run en-bo-2026-12-09 --datasets translation-en-bo --workers 8 \
  --models gemini-2.5-flash-lite,deepseek/deepseek-v4.1-flash-1017,gemini-3.1-flash-lite,gemini-3.5-flash-lite,gemini-3.8-flash,z-ai/glm-5.2,monlam-translate
node benchmark/scripts/score.mjs --run en-bo-2026-12-09
```

Timing caveat: this run predates the fix in `scripts/lib/providers.mjs`, so `ms` of the OpenRouter models
(DeepSeek 1017, GLM-5.2) is the time to the response headers, capped near 3 s on long answers. Gemini times are
complete.

Not committed: `judge-queue/` (rebuilt by `score.mjs`). To judge: `node benchmark/scripts/judge-prep.mjs --run en-bo-2026-12-09`.
