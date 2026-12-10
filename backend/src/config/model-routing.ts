/**
 * Which models answer a request: the decision, in one place.
 *
 *   English grammar, tone and humanize -> the English model chain (OpenRouter):
 *       inclusionai/ling-3.0-flash -> deepseek/deepseek-v4-flash -> deepseek/deepseek-v4.1-flash
 *       -> the task default (Gemini), once, as the last resort if OpenRouter itself is failing
 *   Tibetan grammar, tone, humanize and translation (Tibetan source) -> the Tibetan model chain:
 *       deepseek/deepseek-v4.1-flash-1017 -> deepseek/deepseek-v4.1-flash -> tencent/hy3
 *       -> gemini-2.5-flash-lite (the old default, as the last resort)
 *   everything else (other translation, content, other languages) -> the task default (Gemini)
 *   With AI_TIBETAN_TRANSLATION_MODEL set (off by default): translations to or from Tibetan start with that
 *       model, then the Tibetan chain (the translation service routes Tibetan targets as Tibetan too)
 *
 * One request makes at most 3 of these calls, the last one kept for the chain's last step
 * (MAX_CALLS_PER_REQUEST in utils/ai-executor.ts, security audit 2026-11-04 BE-8).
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
  getModelInfo,
  getProviderForModel,
  type AiTask,
  type ChainStep,
  type OpenRouterRouting,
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
 * The model AI_TIBETAN_TRANSLATION_MODEL names, or null when it is off (empty) or names a model that cannot
 * translate here: not in MODEL_REGISTRY, not a translation model, or its provider has no key.
 */
export function tibetanTranslationModel(): string | null {
  const id = (env.AI_TIBETAN_TRANSLATION_MODEL ?? '').trim();
  if (!id) return null;
  const info = getModelInfo(id);
  if (!info || !info.tasks.includes('translation') || !hasKeyFor(info.provider)) return null;
  return id;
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
    const first = task === 'translation' ? tibetanTranslationModel() : null;
    if (!first) return tibetanChain();
    // The chosen translation model first, the Tibetan chain behind it.
    return [{ model: first, attempts: 1 }, ...tibetanChain().filter(step => step.model !== first)];
  }
  if (language !== 'en') return null;
  if (!ENGLISH_CHAIN_TASKS.includes(task)) return null;
  if (!isEnglishChainActive()) return null;
  const lastResort = lastResortStep(task);
  return [...ENGLISH_MODEL_CHAIN.map(step => ({ ...step })), ...(lastResort ? [lastResort] : [])];
}

/** An OpenRouter host slug: "cohere/fp8", "sail-research/fp4", "deepinfra/fp8/flex". */
const HOST_SLUG = /^[a-z0-9][a-z0-9.-]*(\/[a-z0-9][a-z0-9.-]*){0,2}$/;

/** The hosts named in AI_TIBETAN_PRIMARY_HOSTS, in order; slugs that are not host slugs are left out. */
export function tibetanPrimaryHosts(): string[] {
  return env.AI_TIBETAN_PRIMARY_HOSTS.split(',')
    .map(s => s.trim().toLowerCase())
    .filter(s => HOST_SLUG.test(s));
}

/**
 * How a model is reached through OpenRouter: its pinned hosts from MODEL_REGISTRY, except that the first model
 * of the Tibetan chain takes the hosts in AI_TIBETAN_PRIMARY_HOSTS when that is set. Off (empty) by default.
 */
export function getOpenRouterRouting(modelId: string): OpenRouterRouting | undefined {
  const pinned = getModelInfo(modelId)?.openrouter;
  if (modelId !== TIBETAN_MODEL_CHAIN[0]?.model) return pinned;
  const hosts = tibetanPrimaryHosts();
  return hosts.length ? { providerOrder: hosts } : pinned;
}

/** The model a request is expected to use first (shown in logs and response meta). */
export function getPrimaryModel(task: AiTask, language?: string): string {
  return getModelChain(task, language)?.[0]?.model ?? getModelForTask(task);
}
