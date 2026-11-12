# Free-Tier LLM Key Pool — Multi-Provider Rotation & Failover

Status: **research + design only — nothing implemented.** This document proposes a *legitimate*
way to get more combined free-tier throughput for English-model evaluation, using the same
random-distribution + failover pattern already proven in production for SignalHire, adapted to
providers and constraints that are different from that case.

## 1. What this document deliberately does NOT do, and why

The original ask was: register 10+ accounts *per provider* and rotate across them to multiply free
quota. That approach is not included here, on evidence, not just caution:

> **OpenRouter Terms of Service:** *"You may not... create a false identity, misrepresent your
> identity, or create multiple accounts as a single user, for purposes of bypassing or
> circumventing use limits on the Site or Service **or for any other reason**."*
> Source: https://openrouter.ai/terms

This is not an OpenRouter-specific quirk — the same clause (one account per person/entity,
multi-accounting to dodge limits is grounds for a permanent, no-notice, no-refund ban) is standard
across virtually every metered API vendor checked during this research (Quicknode, WhoisJSON,
GeocodeFarm terms all carry the identical restriction). Detection is typically automated via IP,
device fingerprint, and payment-method correlation, and a ban is usually **account-wide** — it can
take out a legitimately-used primary key at the same time as the farmed ones.

It's also technically unlikely to work on OpenRouter specifically: their own rate-limit docs state
*"making additional accounts or API keys will not affect your rate limits, as we govern capacity
globally"* (https://openrouter.ai/docs/api_reference/limits) — i.e. they already collapse
sock-puppet accounts into one capacity pool.

**This is different from the SignalHire example you gave.** Two SignalHire accounts under one
company is two *paid, legitimately purchased* seats — buying more capacity, not duplicating free
trials under one identity to exceed what a single free account is meant to provide. The
random-distribution + failover *pattern* from that example is genuinely reusable here — just
applied across **different providers**, each used within its own real limits, one account per
provider.

## 2. The legitimate pool — one real account per provider

All of these are the accounts you (or your team) actually sign up for and keep — no automation of
account creation, no duplicate identities.

| Provider | Signup | Steps | Free limit (verify live before relying on it) | Good for |
|---|---|---|---|---|
| **OpenRouter** | https://openrouter.ai | 1. Sign up (Google/GitHub/email) → 2. Dashboard → **Keys** → **Create Key** → 3. (optional) add $10 credit once to raise the daily cap | 50 req/day, 20 RPM on `:free` models — **1,000/day after a one-time $10 top-up** (never expires, still a single legit account) | Model variety — DeepSeek, Llama, Qwen `:free` variants for eval work |
| **Groq** | https://console.groq.com | 1. Sign up (email/Google, no card) → 2. **API Keys** → **Create API Key** | ~30 RPM, ~1,000 req/day on `llama-3.3-70b-versatile` (varies by model) | Fast iteration during manual testing |
| **Cerebras** | https://cloud.cerebras.ai | 1. Sign up (no card) → 2. **API Keys** → **Create Key** | ~1,000,000 tokens/day, ~30 RPM, ~8K context cap on free models | High-volume batch eval runs |
| **Google AI Studio** | https://aistudio.google.com | Already in use — this is your existing `GEMINI_API_KEY` | ~15–30 RPM, ~1,000–1,500 RPD on `gemini-2.5-flash-lite` | Current production baseline |
| **Mistral** | https://console.mistral.ai | 1. Sign up → 2. Select the **Experiment** plan → 3. **API Keys** → **Create new key** | ~1B tokens/month (no card) on the Experiment tier | EU-hosted alternative, longer-running eval batches |
| **Cloudflare Workers AI** | https://dash.cloudflare.com | 1. Sign up → 2. **Workers & Pages** → **AI** → **Use REST API** → 3. create an API token | ~10,000 "neurons"/day | Edge use cases, not a priority for this app |
| **Hugging Face Inference** | https://huggingface.co/settings/tokens | 1. Sign up → 2. **Settings** → **Access Tokens** → **New token** | Free serverless tier, per-model limits vary widely | Niche/open models not on the others |

All limits above are **as reported by each provider as of 2026-08-30** and are explicitly stated
by every one of these vendors to change without notice — re-check each provider's own dashboard
before sizing anything real against these numbers (this is the same caveat already in
`english-models-benchmark.md`).

## 3. Rotation & failover design (adapted from the SignalHire pattern)

The SignalHire pattern (2 accounts, ~50/50 random split, failover on 402/429, 1-hour cooldown on
402, no cooldown on 429, no rotation on 401/403) doesn't translate 1:1 here, because the pool
above is **not symmetric** — Groq's ~1,000 req/day and Cerebras's ~1,000,000 tokens/day dwarf
OpenRouter's 50–1,000 req/day. A flat 50/50-style split across N providers would drain OpenRouter
in minutes and leave Cerebras mostly idle — the opposite of the goal ("not emptying one account
first"). So the split needs to be **weighted by remaining budget**, not fixed-odds.

### Selection

```
weight(provider) = remainingBudgetToday(provider) / sum(remainingBudgetToday for all non-cooling-down providers)
pick a provider via weighted random using the weights above
```

This keeps the *spirit* of the SignalHire design (spread load, don't starve idle capacity, don't
drain one account first) while accounting for the fact that these providers' quotas differ by
orders of magnitude.

### Failover rules (mirroring your SignalHire error handling, adapted per error type)

| Response | Action | Why (vs. SignalHire's rule) |
|---|---|---|
| Success | Decrement that provider's remaining budget, return result | same |
| `429` (per-minute rate limit) | Retry immediately on a different randomly-weighted provider. **No cooldown** — this budget recovers within the same minute | same as SignalHire's 429 handling |
| Daily/quota-exhausted equivalent (e.g. OpenRouter free-model daily cap, Groq daily cap) | Mark that provider "exhausted," skip it until its **own** reset time | different from SignalHire's flat 1-hour skip — these reset once a day (mostly midnight UTC or midnight Pacific, verify per provider), not hourly, so the cooldown must be provider-specific, not a constant |
| `401` / `403` (bad/revoked key) or `5xx` | Do **not** rotate away. Log loudly and alert. | same principle as SignalHire: silently routing around a broken key hides the problem indefinitely instead of surfacing it |
| All providers exhausted or cooling down | Fail the request with a clear error | grammar-check output silently degrading (e.g. returning unfixed text) is worse for users than a visible "service busy" error |

## 4. Where this would plug into the existing codebase (design only)

- Current abstraction: every model call goes through an `AiProvider` interface
  (`src/providers/ai/*.provider.ts`), selected per task by `getAiProviderForTask` in
  `src/providers/ai/ai.factory.ts`.
- Proposed addition: `src/providers/ai/free-tier-pool.provider.ts` implementing the same
  `AiProvider` interface. Internally it holds one entry per configured provider —
  `{ name, apiKey, baseUrl, remainingBudget, resetAt, cooldownUntil }` — and runs the
  weighted-random-then-failover logic from §3 before delegating the actual call.
- Groq, Cerebras, and OpenRouter are all OpenAI-compatible endpoints, so they can likely share a
  single thin `OpenAiCompatibleProvider` class parameterized by `baseUrl` + `apiKey`, rather than
  writing three near-identical provider classes — this mirrors the reuse opportunity already
  flagged in `english-models-benchmark.md` §5.
- New optional env vars (only providers with a key set join the pool):
  `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `CEREBRAS_API_KEY`, `MISTRAL_API_KEY`,
  `FREE_TIER_POOL_ENABLED`.
- Nothing here has been written yet — this is a design pending your go/no-go, per the "planning
  only" convention already used in `tibetan-models.md`.

## 5. Realistic combined daily capacity (estimate — verify live)

| Provider | Est. daily free capacity |
|---|---|
| Groq | ~1,000 requests |
| Cerebras | ~1,000,000 tokens (≈ thousands of grammar-check requests, given ~370 input + ~30 output tokens per request measured in this repo) |
| OpenRouter | 50–1,000 requests (`:free` models only) |
| Google AI Studio (already in use) | ~1,000–1,500 requests |
| Mistral | ~33M tokens/day average (1B/month ÷ 30) |

Pooled, this is a meaningfully larger free daily ceiling than any single provider alone — reached
with zero ToS risk, versus a multi-account scheme that risks losing every account involved
(including your legitimate production key, if correlated) for a gain that may not even
materialize on at least one of these providers.

## 6. Recommendation

1. **Do not** create multiple accounts on any single provider to farm free quota — ToS-prohibited
   everywhere checked, ban risk is account-wide, and at least one provider (OpenRouter) states
   plainly it won't increase your effective limit anyway.
2. **Do** register one real account each on Groq, Cerebras, and Mistral (OpenRouter and Google are
   already covered) — legitimate, free, and gives a larger combined pool than any one of them.
3. Use this pool for **evaluation/benchmarking traffic** — e.g., running `npm run eval` against
   the DeepSeek/Llama/Qwen candidates from `english-models-benchmark.md` at $0 cost — not as a
   production reliability strategy. Free tiers carry no SLA and have already been cut sharply
   without notice at least twice in the past year (documented in the Gemini free-tier research
   from this same investigation), so production traffic should sit on a paid tier regardless of
   which model wins the eval.
4. The same weighted-random + failover *architecture* in §3 is legitimately reusable for
   **production**, just backed by paid keys instead of free daily caps — multi-provider failover
   for uptime is normal and ToS-safe; multi-account-per-provider for quota evasion is the only
   part that isn't.

## 7. Status

**Design only.** Needs a decision on: which providers to actually register for, whether to
implement the pool provider class described in §4, and where per-provider reset windows should be
verified (marked "verify per provider" in §3) before any cooldown timers are hardcoded.
