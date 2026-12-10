/**
 * Token pricing per 1 million tokens in USD (paid tier).
 * Add a new entry here whenever a new model is onboarded.
 *
 * Sources:
 *   Gemini 2.5 Flash-Lite — https://ai.google.dev/pricing
 *   GPT-4o-mini           — https://openai.com/api/pricing
 *   GPT-4o                — https://openai.com/api/pricing
 *   GPT-5-nano            — https://openai.com/api/pricing (estimated, subject to change)
 *   Claude Opus 4.6      — https://www.anthropic.com/pricing
 *   OpenRouter models    — measured on the pinned host with benchmark/scripts/price-probe.mjs
 *                          (2026-10-26); cached-input prices measured with a repeated prompt.
 *
 * cachedInputPerMillion: what input tokens served from the host's prompt cache cost. Leave it
 * out for models whose cached price is unknown (cached tokens are then billed at the full price).
 */
const MODEL_PRICING: Record<string, { inputPerMillion: number; outputPerMillion: number; cachedInputPerMillion?: number }> = {
  'gemini-2.5-flash-lite': { inputPerMillion: 0.10, outputPerMillion: 0.40 },
  'gpt-4o-mini':           { inputPerMillion: 0.15, outputPerMillion: 0.60 },
  'gpt-4o':                { inputPerMillion: 2.50, outputPerMillion: 10.00 },
  'gpt-5-nano':            { inputPerMillion: 0.15, outputPerMillion: 0.60 }, // Estimated, update when official pricing available
  'claude-opus-4-6':       { inputPerMillion: 15.00, outputPerMillion: 75.00 },
  // English model chain (OpenRouter, pinned hosts)
  'inclusionai/ling-3.0-flash':   { inputPerMillion: 0.021, outputPerMillion: 0.063, cachedInputPerMillion: 0.0042 }, // Ant Digital fp8, after a 65% discount (2026-11-25; list 0.06/0.18/0.012)
  'deepseek/deepseek-v4-flash':   { inputPerMillion: 0.09,  outputPerMillion: 0.18,  cachedInputPerMillion: 0.018 },  // DeepInfra fp8
  'deepseek/deepseek-v4.1-flash': { inputPerMillion: 0.14,  outputPerMillion: 0.42,  cachedInputPerMillion: 0.0042 }, // DeepInfra fp8
  // Tibetan model chain: measured on the pinned host with price-probe.mjs --cache (2026-12-09), the app's
  // Tibetan prompt sent 8 times in a row (docs/ai-models/TIBETAN-COST-ACCURACY.md).
  // DeepSeek 1017: DeepInfra fp8 after a 51% discount (list 0.20 / 0.60 / 0.0059); 7 of 8 calls hit the cache.
  'deepseek/deepseek-v4.1-flash-1017': { inputPerMillion: 0.098, outputPerMillion: 0.294, cachedInputPerMillion: 0.0029 },
  // hy3: Tencent fp8. Its price went up (was 0.083 / 0.33). No hit in 8 back-to-back calls, but under steady
  // traffic (1,468 benchmark calls) 1,448 hit, billed at 0.033 (75% off).
  'tencent/hy3':                       { inputPerMillion: 0.132, outputPerMillion: 0.528, cachedInputPerMillion: 0.033 },
  // Tibetan translation candidates (AI_TIBETAN_TRANSLATION_MODEL, off by default): OpenRouter list price on
  // Google's standard hosts (2026-12-09). Cached price unknown, so cached tokens are billed in full here.
  'google/gemini-3.1-flash-lite':      { inputPerMillion: 0.25, outputPerMillion: 1.50 },
};

/**
 * Returns the USD cost for a single AI call.
 * Returns 0 when the model is unrecognised so unknown models
 * never inflate the recorded cost.
 *
 * @param inputTokens  All input tokens, cached ones included (as the API reports them).
 * @param cachedInputTokens  How many of those were served from the prompt cache.
 */
export function calculateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
  cachedInputTokens = 0,
): number {
  const pricing = MODEL_PRICING[model];
  if (!pricing) return 0;
  const cached = Math.min(Math.max(0, cachedInputTokens), inputTokens);
  const cachedPrice = pricing.cachedInputPerMillion ?? pricing.inputPerMillion;
  return (
    ((inputTokens - cached) * pricing.inputPerMillion +
      cached * cachedPrice +
      outputTokens * pricing.outputPerMillion) /
    1_000_000
  );
}
