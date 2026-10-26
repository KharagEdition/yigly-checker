/**
 * Which models answer a request: the decision, in one place.
 *
 *   English grammar, tone and humanize -> the English model chain (OpenRouter):
 *       inclusionai/ling-3.0-flash -> deepseek/deepseek-v4-flash -> deepseek/deepseek-v4.1-flash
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

/**
 * The chain of models for a request, or null when the request uses the default model.
 * Only English text on the tasks the English benchmark measured gets a chain: Tibetan and
 * the other tasks wait for their own benchmark.
 */
export function getModelChain(task?: AiTask, language?: string): ChainStep[] | null {
  if (!task || language !== 'en') return null;
  if (!ENGLISH_CHAIN_TASKS.includes(task)) return null;
  if (!isEnglishChainActive()) return null;
  return ENGLISH_MODEL_CHAIN.map(step => ({ ...step }));
}

/** The model a request is expected to use first (shown in logs and response meta). */
export function getPrimaryModel(task: AiTask, language?: string): string {
  return getModelChain(task, language)?.[0]?.model ?? getModelForTask(task);
}
