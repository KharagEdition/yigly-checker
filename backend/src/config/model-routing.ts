/**
 * Which models answer a request: the decision, in one place.
 *
 *   English grammar, tone and humanize -> the English model chain (OpenRouter):
 *       inclusionai/ling-3.0-flash -> deepseek/deepseek-v4-flash -> deepseek/deepseek-v4.1-flash
 *   Tibetan grammar, tone, humanize and translation (Tibetan source) -> the Tibetan model chain:
 *       deepseek/deepseek-v4.1-flash-1017 -> deepseek/deepseek-v4.1-flash -> tencent/hy3
 *       -> gemini-2.5-flash-lite (the old default, as the last resort)
 *   everything else (other translation, content, other languages) -> the task default (Gemini)
 *
 * Why these models, with the benchmark numbers: docs/ai-models/ENGLISH-MODEL-ROUTING.md and
 * docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md
 *
 * Free and premium users get the same models: nothing here looks at the user's tier.
 */

import { env } from './env';
import {
  ENGLISH_CHAIN_TASKS,
  ENGLISH_MODEL_CHAIN,
  TIBETAN_CHAIN_TASKS,
  TIBETAN_MODEL_CHAIN,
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

/** Same rule for the Tibetan chain (AI_TIBETAN_CHAIN_ENABLED, default on). */
export function isTibetanChainActive(): boolean {
  return env.AI_TIBETAN_CHAIN_ENABLED && !!env.OPENROUTER_API_KEY;
}

/** Is there an API key for this provider? (A step whose provider has no key cannot work.) */
function hasKeyFor(provider: string): boolean {
  if (provider === 'gemini') return !!env.GEMINI_API_KEY;
  if (provider === 'openai') return !!env.OPENAI_API_KEY;
  if (provider === 'anthropic') return !!env.ANTHROPIC_API_KEY;
  if (provider === 'openrouter') return !!env.OPENROUTER_API_KEY;
  return false;
}

/** The Tibetan chain, without steps whose provider has no key (so the real error is not hidden). */
function tibetanChain(): ChainStep[] {
  return TIBETAN_MODEL_CHAIN
    .filter(step => hasKeyFor(getProviderForModel(step.model) ?? ''))
    .map(step => ({ ...step }));
}

/**
 * The chain of models for a request, or null when the request uses the default model.
 * English grammar, tone and humanize, and Tibetan grammar, tone, humanize and translation get a
 * chain. The rest keeps the default model.
 */
export function getModelChain(task?: AiTask, language?: string): ChainStep[] | null {
  if (!task) return null;
  if (language === 'bo') {
    if (!TIBETAN_CHAIN_TASKS.includes(task) || !isTibetanChainActive()) return null;
    return tibetanChain();
  }
  if (language !== 'en') return null;
  if (!ENGLISH_CHAIN_TASKS.includes(task)) return null;
  if (!isEnglishChainActive()) return null;
  return ENGLISH_MODEL_CHAIN.map(step => ({ ...step }));
}

/** The model a request is expected to use first (shown in logs and response meta). */
export function getPrimaryModel(task: AiTask, language?: string): string {
  return getModelChain(task, language)?.[0]?.model ?? getModelForTask(task);
}
