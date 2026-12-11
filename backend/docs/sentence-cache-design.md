> **Status 2026-12-10:** the owner's draft, copied unchanged below this note. Parts are out of date: the cache key is now an HMAC (not md5), values are encrypted, only answers confirmed by 3 users are stored, the TTL is 24 h, and production storage is off. Not built; see LONG-TEXT-CHUNKING.md §5 for the current decision.

# Sentence-level grammar cache — investigation and design

Status: **design only, nothing implemented** (2026-11-02). Written for the "cache task" chat to execute.

## 1. What happens today

**Clients re-send the whole text after every pause.** Both the Android assistant
(`assistant/CheckSession.kt`, `autoCheck`, 1.5 s debounce) and the web editor
(`components/editor/useReview.ts`, `autoCheck` default on) call
`POST /v1/grammar/check-v2` with the **entire field/document** 1.5 s after typing stops.
A user writing a 10-sentence paragraph triggers a check every time they pause, and every
check carries all 10 sentences.

**The backend cache is whole-text, exact-match.** `grammar.service.ts` wraps the model call in
`withCache('grammar', { text: sanitizedText, language })` (`utils/cache.ts`). The key is
`grammar:md5(json)`; value is the parsed model answer; TTL 6 h; Redis (Upstash, `REDIS_URL` is
synced to Heroku). It also de-duplicates identical in-flight requests.

Consequences:
- Changing **one character anywhere** is a full miss: all sentences go to the model again.
- The cache is already **shared across users** (no uid in the key) — the "reuse what another
  user already sent" idea is already true for exact-duplicate texts, which in real prose is rare.
- The exact-match cache mostly helps the SEO tool pages and repeated demo texts, not the editor.

**Per-request token shape** (from the benchmark notes): roughly 370 input tokens and 30 output
tokens per check at typical text lengths, of which the system prompt (`grammar.prompt.ts`,
~5.4 KB ≈ 1.3 k tokens when the Tibetan hints template is used) is the largest fixed part.

**Tibetan path.** After the model answers, `utils/tibetan/rule-fixes.ts` repairs the answer and
`utils/grammar-diff.ts` (`computeCorrections`) diffs original vs fixed to produce offsets. Both
operate on the whole text and do not care how the fixed text was produced — this is what makes
a sentence cache cheap to add: we only change how `fixedText` is assembled.

## 2. How Grammarly / LanguageTool avoid re-checking everything

(General knowledge, not verified against their internals.) Editors of this kind do not re-send a
document; they work on the **sentence** (or paragraph) as the unit, re-check only sentences that
changed around the edit, and pass neighbouring sentences along as context. LanguageTool's server
has a per-sentence result cache for exactly this reason. The pattern is: split → hash each
sentence → reuse known results → send only unknown sentences **with their neighbours** → stitch
the results back into whole-document offsets.

## 3. Design

### 3.1 Unit: the sentence

Split `sanitizedText` into sentences, keeping each sentence's trailing separator so the text can
be re-joined byte-for-byte.

- English: split after `.`, `!`, `?` (plus closing quotes/brackets) followed by whitespace.
  Guard common abbreviations (`Dr.`, `e.g.`, `U.S.`), decimals (`3.5`) and ellipses.
- Tibetan: split after shad `།`, double shad `༎`, `༑` and newline. Tibetan has no spaces, so the
  shad is the only reliable boundary; a run with no shad is one sentence.
- Fallback: a single sentence longer than ~600 chars is split on newline, else kept whole.

Normalise for hashing only (never for the text we send or return): NFC, trim, collapse internal
whitespace. Punctuation stays — a missing tsheg or full stop *is* the error.

### 3.2 Cache key and value

```
key   = gsent:<lang>:<promptVersion>:<chainVersion>:sha1(normalisedSentence)
value = { fixed: string, honorific?: string }   // fixed == original means "already correct"
```

- `promptVersion` / `chainVersion` are constants bumped when the prompt or the model chain
  changes, so old answers are invalidated without flushing Redis.
- No uid in the key → shared across users (requested). The text is only in the value, as today.
- TTL: 30 days (sentence fixes do not go stale; versions handle invalidation). Keep the existing
  whole-text 6 h entry too — cheap and it still catches re-sends of identical texts.
- Lookup with one `MGET` for all sentence keys (one round trip, not N).

### 3.3 What goes to the model: misses plus context

1. Mark each sentence `hit` or `miss`.
2. Build **windows**: each maximal run of misses, extended by `CONTEXT_BEFORE = 1` and
   `CONTEXT_AFTER = 1` neighbouring sentences (configurable 1–2). Merge windows that touch.
3. If misses cover ≥ ~70 % of sentences, skip the machinery and send the whole text as today
   (first check of a pasted document — nothing to gain).
4. Send each window as one model request (windows are usually 1, occasionally 2) using the same
   prompt as today. The prompt gains one line: *"Sentences marked as context are given for
   understanding only; return them unchanged."* Mark context with light brackets such as
   `⟦ … ⟧` and strip them from the answer; if the model mangles the markers, fall back to the
   whole-text path for that request.
5. Run `computeCorrections(windowText, windowFixedText)` on the window, then **attribute each
   correction to a sentence by offset**:
   - correction fully inside a *target* sentence → apply it, cache that sentence's fixed form;
   - correction inside a *context* sentence → **discard** (context sentences keep their cached
     or original text);
   - correction crossing a sentence boundary (the model merged/split sentences) → apply it to
     the output but do **not** cache the sentences involved.
   This is what keeps the stitching correct even when the model changes sentence count.
6. Assemble `fixedText` = sentences in original order, each as `fixed` (hit) / fixed-from-window
   (miss) / original (not cacheable), joined with the original separators.
7. Continue exactly as today: `applyTibetanRuleFixes` (Tibetan), `computeCorrections(sanitizedText,
   fixedText)` for global offsets, `createCorrectionGroups`, `meta`. **The API response does not
   change.** `honorific_register`: take it from the window answer if any, else from the most
   recent cached value for one of the sentences, else `unknown`.

### 3.4 Why context sentences are needed and why 1–2 is enough

Within-sentence errors (spelling, tsheg, particles, agreement) dominate both languages and need
no context. Cross-sentence signals the model does use — tense consistency, pronoun reference,
honorific register continuity in Tibetan, the sentence a fragment belongs to — are almost always
within one sentence either side. Two neighbours cover list items and dialogue. More than two
rarely changes the answer and costs tokens linearly.

Trade-off, stated plainly: a fix that *should* touch a context sentence (the model decides the
previous sentence's tense must change too) is dropped. That sentence will be fixed the next time
it is itself a target. This is the same trade-off Grammarly-style tools make.

### 3.5 Expected effect

While editing, the user usually changes one sentence between pauses. For an N-sentence text the
model request shrinks from N sentences to ~3 (target + 2 neighbours):

| Sentences in field | Input sentences sent today | After | Saving (text part) |
|---|---|---|---|
| 3 | 3 | 3 | 0 % |
| 10 | 10 | 3 | ~70 % |
| 30 (long doc) | 30 | 3 | ~90 % |

Output tokens shrink the same way (the model returns only the window). Latency drops with
output size. The fixed system-prompt cost is unchanged by this design — see §5 for that.
Cross-user hits add on top; for ordinary prose expect them to be small, for the Tibetan tool
pages and common phrases noticeable.

### 3.6 Privacy

Nothing new leaves the server. Redis already holds user text for 6 h; this holds sentences for
30 days, keyed by hash. If that is not acceptable under the "no production logs" policy
(PR #72), shorten the TTL or encrypt values with a server key — the design does not depend on
the TTL. Never put text in the key or in logs (log counts and hit ratios only).

## 4. Implementation plan (for the cache chat)

Branch `feat/sentence-cache` from `main`. Feature flag `SENTENCE_CACHE_ENABLED` (default off in
prod until measured).

1. `backend/src/utils/sentences.ts` — `splitSentences(text, lang): Sentence[]` with
   `{ text, sep, start, end }`, `joinSentences`, `normaliseForKey`. Unit tests with English
   abbreviations/decimals and Tibetan shad/double-shad/no-shad cases, round-trip
   `join(split(x)) === x`.
2. `backend/src/utils/sentence-cache.ts` — `getMany(keys)` (MGET), `setMany(entries)` (pipeline),
   key builder with `PROMPT_VERSION` / `CHAIN_VERSION` constants exported from
   `grammar.prompt.ts` and `config/models.ts`. Metrics: `sentences_total`, `sentences_hit`,
   `windows_sent`, `tokens_saved_est` — exposed via `getCacheMetrics()` and the admin route.
3. `grammar.service.ts` — new `checkWithSentenceCache()` used when the flag is on and the text
   has ≥ 3 sentences; otherwise the current path. Window building, marker handling, correction
   attribution (§3.3 step 5), fallback to whole-text on any marker/alignment failure.
4. Tests: `grammar.service` tests with a mocked model proving (a) a one-sentence edit sends a
   3-sentence window, (b) context edits are discarded, (c) a merged-sentence answer still yields
   correct global offsets, (d) API response shape unchanged, (e) Redis down → identical to today.
5. Eval: run `npm run eval` (grammar) with the flag on vs off on the English and Tibetan sets and
   compare exact-match / found-rate; accept if within ~1 point. Report tokens per check before
   and after on a simulated "type one sentence at a time" session.
6. Roll out with the flag on Heroku; watch hit ratio and tokens for a week, then default on.

Out of scope for the first PR: tone and translation (they need the whole text as one unit),
client-side cursor hints (a later improvement: the client can send `editedRange` so the server
builds the window without hashing every sentence).

## 5. Cheaper wins that need no logic change (do first or alongside)

1. **Provider prompt caching.** The system prompt is byte-identical on every call and comes
   first. Gemini, OpenAI and DeepSeek (via OpenRouter) apply automatic prefix caching when the
   prefix is identical and above their minimum size; Anthropic needs `cache_control` on the
   system block. Confirm in `providers/ai/*.provider.ts` that the system prompt is a separate,
   stable first message and that the usage metadata reports cached tokens (`cached_tokens` /
   `cache_read_input_tokens`); if it reports 0, fix the message layout. This can cut the fixed
   ~1.3 k input tokens by 50–90 % per call for the same output.
2. **Client: skip unchanged text.** Already done (`checkedText == text`), keep.
3. **Client: trim the debounce re-check to the edited paragraph** is the client-side version
   of this design; do the server version first because it benefits every client at once.

## 6. Open questions for the user

- Is a 30-day Redis retention of sentence text acceptable, or should it be shorter/encrypted?
- Context size 1 or 2 neighbours by default? (Recommend 1 before, 1 after; measure 2.)
- Should the Tibetan tool pages (free-try API) use the same sentence cache? (Recommend yes —
  highest cross-user hit rate.)
