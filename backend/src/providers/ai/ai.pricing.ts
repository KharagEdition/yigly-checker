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
 */
const MODEL_PRICING: Record<string, { inputPerMillion: number; outputPerMillion: number }> = {
  'gemini-2.5-flash-lite': { inputPerMillion: 0.10, outputPerMillion: 0.40 },
  'gpt-4o-mini':           { inputPerMillion: 0.15, outputPerMillion: 0.60 },
  'gpt-4o':                { inputPerMillion: 2.50, outputPerMillion: 10.00 },
  'gpt-5-nano':            { inputPerMillion: 0.15, outputPerMillion: 0.60 }, // Estimated, update when official pricing available
  'claude-opus-4-6':       { inputPerMillion: 15.00, outputPerMillion: 75.00 },
};

/**
 * Returns the USD cost for a single AI call.
 * Returns 0 when the model is unrecognised so unknown models
 * never inflate the recorded cost.
 */
export function calculateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const pricing = MODEL_PRICING[model];
  if (!pricing) return 0;
  return (
    (inputTokens * pricing.inputPerMillion + outputTokens * pricing.outputPerMillion) /
    1_000_000
  );
}
