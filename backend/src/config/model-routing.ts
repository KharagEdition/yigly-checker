/**
 * Which models answer a request: the decision, in one place.
 *
 *   English grammar, tone and humanize -> the English model chain (OpenRouter):
 *       inclusionai/ling-3.0-flash -> deepseek/deepseek-v4-flash -> deepseek/deepseek-v4.1-flash
 *       -> the task default (Gemini), once, as the last resort if OpenRouter itself is failing
 *   everything else (Tibetan, translation, content, other languages) -> the task default (Gemini)
 *
 * Why these models, with the benchmark numbers: docs/ai-models/ENGLISH-MODEL-ROUTING.md
 *
 * Free and premium users get the same models: nothing here looks at the user's tier.
 */

import { env } from './env';
import {
  ENGLISH_CHAIN_TASKS,
  ENGLISH_MODEL_CHAIN,
  getModelForTask,
  getProviderForModel,
  type AiTask,
  type ChainStep,
} from './models';

/**
 * The English chain runs only when it is switched on (AI_ENGLISH_CHAIN_ENABLED, default on)
 * and an OpenRouter key exists. Without the key the app keeps working on the default model.
 */
export function isEnglishChainActive(): boolean {
  return env.AI_ENGLISH_CHAIN_ENABLED && !!env.OPENROUTER_API_KEY;
}

/** Is there an API key for this provider? (Used to skip a last resort that cannot work.) */
function hasKeyFor(provider: string): boolean {
  if (provider === 'gemini') return !!env.GEMINI_API_KEY;
  if (provider === 'openai') return !!env.OPENAI_API_KEY;
  if (provider === 'anthropic') return !!env.ANTHROPIC_API_KEY;
  if (provider === 'openrouter') return !!env.OPENROUTER_API_KEY;
  return false;
}

/**
 * One last attempt on the task's default model (Gemini), after every OpenRouter model has failed.
 * It matters when OpenRouter itself is down or out of credit: users keep getting answers, at the
 * old (higher) price, instead of an error. Skipped when that model's key is not configured, so a
 * missing key can never replace the real error with a confusing one.
 */
function lastResortStep(task: AiTask): ChainStep | null {
  const model = getModelForTask(task);
  const provider = getProviderForModel(model);
  if (!provider || !hasKeyFor(provider)) return null;
  if (ENGLISH_MODEL_CHAIN.some(step => step.model === model)) return null;
  return { model, attempts: 1 };
}

/**
 * The chain of models for a request, or null when the request uses the default model.
 * Only English text on the tasks the English benchmark measured gets a chain: Tibetan and
 * the other tasks wait for their own benchmark.
 */
export function getModelChain(task?: AiTask, language?: string): ChainStep[] | null {
  if (!task || language !== 'en') return null;
  if (!ENGLISH_CHAIN_TASKS.includes(task)) return null;
  if (!isEnglishChainActive()) return null;
  const lastResort = lastResortStep(task);
  return [...ENGLISH_MODEL_CHAIN.map(step => ({ ...step })), ...(lastResort ? [lastResort] : [])];
}

/** The model a request is expected to use first (shown in logs and response meta). */
export function getPrimaryModel(task: AiTask, language?: string): string {
  return getModelChain(task, language)?.[0]?.model ?? getModelForTask(task);
}
