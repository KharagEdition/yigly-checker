/**
 * AI Model Registry
 *
 * Central configuration for:
 * - Available models per provider
 * - Model capabilities (tasks they support)
 * - Default model per task (task-based routing)
 *
 * Task-based routing allows different features to use optimal models:
 * - Fast/cheap models for simple tasks (translation)
 * - Capable models for complex tasks (grammar analysis)
 */

/** Supported AI tasks/features */
export type AiTask = 'grammar' | 'tone' | 'humanize' | 'translation' | 'content' | 'general';

/** Available AI providers */
export type AiProviderName = 'gemini' | 'openai' | 'anthropic' | 'openrouter';

/**
 * How a model is reached through OpenRouter. Pinning one host matters for two reasons:
 * prompt caching is per host (a request only hits the cache if it lands on the host that
 * saw the prompt before), and a model's quality and price can differ between hosts.
 */
export interface OpenRouterRouting {
  /** Host slugs, tried in this order (first = preferred, the rest only if it fails). */
  providerOrder: string[];
}

/** Model metadata */
export interface ModelInfo {
  /** Model identifier used by the provider API */
  id: string;
  /** Provider this model belongs to */
  provider: AiProviderName;
  /** Tasks this model supports */
  tasks: AiTask[];
  /** Relative capability score (1-10, higher = more capable) */
  capability: number;
  /** Relative speed score (1-10, higher = faster) */
  speed: number;
  /** Relative cost score (1-10, higher = cheaper) */
  costEfficiency: number;
  /** OpenRouter models only: which host(s) to use. */
  openrouter?: OpenRouterRouting;
}

/** Registry of all available models */
export const MODEL_REGISTRY: Record<string, ModelInfo> = {
  'gpt-4o-mini': {
    id: 'gpt-4o-mini',
    provider: 'openai',
    tasks: ['grammar', 'tone', 'humanize', 'translation', 'content', 'general'],
    capability: 8,
    speed: 10,
    costEfficiency: 9,
  },
  'gpt-4o': {
    id: 'gpt-4o',
    provider: 'openai',
    tasks: ['grammar', 'tone', 'humanize', 'translation', 'content', 'general'],
    capability: 9,
    speed: 8,
    costEfficiency: 6,
  },
  'gpt-5-nano': {
    id: 'gpt-5-nano',
    provider: 'openai',
    tasks: ['grammar', 'tone', 'humanize', 'translation', 'content', 'general'],
    capability: 7,
    speed: 5,
    costEfficiency: 8,
  },
  'gemini-2.5-flash-lite': {
    id: 'gemini-2.5-flash-lite',
    provider: 'gemini',
    tasks: ['grammar', 'tone', 'humanize', 'translation', 'content', 'general'],
    capability: 6,
    speed: 10,
    costEfficiency: 10,
  },
  'claude-opus-4-6': {
    id: 'claude-opus-4-6',
    provider: 'anthropic',
    tasks: ['grammar', 'tone', 'humanize', 'translation', 'content', 'general'],
    capability: 10,
    speed: 6,
    costEfficiency: 3,
  },

  // ── English model chain (docs/ai-models/ENGLISH-MODEL-ROUTING.md) ────────────
  // Only grammar, tone and humanize are listed: those are the tasks the English
  // benchmark measured. Scores below come from that benchmark (en-fast-2026-10-23).

  /** Primary. Same quality as the old default at about 8x lower cost (cheapest model tested). */
  'inclusionai/ling-3.0-flash': {
    id: 'inclusionai/ling-3.0-flash',
    provider: 'openrouter',
    tasks: ['grammar', 'tone', 'humanize'],
    capability: 7,
    speed: 7,
    costEfficiency: 10,
    // Ant Digital (fp8) only. Novita stopped serving Ling (gone from OpenRouter by 2026-11-25).
    // DeepInfra (fp4) also answers now, but is slower and was not benchmarked; one host keeps the
    // prompt cache warm, and deepseek-v4-flash covers failures. Grammar benchmark 2026-11-25 ran here.
    openrouter: { providerOrder: ['antdigital/fp8'] },
  },
  /** First fallback. Fastest good model (0.38 s median) at a similar price. */
  'deepseek/deepseek-v4-flash': {
    id: 'deepseek/deepseek-v4-flash',
    provider: 'openrouter',
    tasks: ['grammar', 'tone', 'humanize'],
    capability: 7,
    speed: 10,
    costEfficiency: 9,
    openrouter: { providerOrder: ['deepinfra/fp8', 'siliconflow/fp8'] },
  },
  /** Final fallback. Best English quality in the benchmark (first in grammar, tone and humanize). */
  'deepseek/deepseek-v4.1-flash': {
    id: 'deepseek/deepseek-v4.1-flash',
    provider: 'openrouter',
    // translation: second step of the Tibetan chain only
    tasks: ['grammar', 'tone', 'humanize', 'translation'],
    capability: 8,
    speed: 9,
    costEfficiency: 9,
    // Several fp8 hosts: this is the last line of defence, so availability beats cache hits.
    // Novita was dropped 2026-12-10: it no longer serves this model, so its turn only cost time
    // (docs/ai-models/LATENCY-AND-TRANSLATION-2026-12.md §3.3).
    openrouter: { providerOrder: ['deepinfra/fp8', 'siliconflow/fp8'] },
  },

  // ── Tibetan model chain (benchmark tib-2026-10-27, docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md) ──
  // Every Tibetan task the app runs through the chain: grammar, tone, humanize and translation.

  /** Primary. Best value for Tibetan grammar: 82.6 combined, 61.7% fully correct with the rules. */
  'deepseek/deepseek-v4.1-flash-1017': {
    id: 'deepseek/deepseek-v4.1-flash-1017',
    provider: 'openrouter',
    tasks: ['grammar', 'tone', 'humanize', 'translation'],
    capability: 8,
    speed: 9,
    costEfficiency: 9,
    // DeepInfra only: Novita no longer serves this model (dropped 2026-12-10, latency doc §3.3).
    openrouter: { providerOrder: ['deepinfra/fp8'] },
  },
  /** Tibetan fallback after the DeepSeek models. Cheap, slower; 76.4 combined, never failed on grammar. */
  'tencent/hy3': {
    id: 'tencent/hy3',
    provider: 'openrouter',
    tasks: ['grammar', 'tone', 'humanize', 'translation'],
    capability: 7,
    speed: 7,
    costEfficiency: 9,
    // Tencent's own host is the only one the benchmark used.
    openrouter: { providerOrder: ['tencent/fp8'] },
  },

  // ── Tibetan translation candidates (AI_TIBETAN_TRANSLATION_MODEL, off by default) ──────────────
  // Translation only, reached through OpenRouter so thinking is off as in the benchmark (the app's direct Gemini
  // client cannot switch it off). Scores and prices: docs/ai-models/LATENCY-AND-TRANSLATION-2026-12.md.

  /** Candidate for Tibetan translation in both directions (benchmarks in the doc above). */
  'google/gemini-3.1-flash-lite': {
    id: 'google/gemini-3.1-flash-lite',
    provider: 'openrouter',
    tasks: ['translation'],
    capability: 8,
    speed: 8,
    costEfficiency: 7,
    // Google's own hosts only (standard tier, not flex: flex can queue).
    openrouter: { providerOrder: ['google-ai-studio', 'google-vertex/global'] },
  },
  // Not gemini-3.5-flash-lite: it refuses requests with reasoning off ("Reasoning is mandatory", 2026-12-09),
  // and the app always sends reasoning off.
};

/** Default model for each task (task-based routing).
 *  All routed to gemini-2.5-flash-lite for lowest latency + cost. */
export const TASK_MODEL_DEFAULTS: Record<AiTask, string> = {
  grammar: 'gemini-2.5-flash-lite',
  tone: 'gemini-2.5-flash-lite',
  humanize: 'gemini-2.5-flash-lite',
  translation: 'gemini-2.5-flash-lite',
  content: 'gemini-2.5-flash-lite',
  general: 'gemini-2.5-flash-lite',
};

// ── English model chain ──────────────────────────────────────────────────────

/** One step of a model chain: a model and how many times to try it before moving on. */
export interface ChainStep {
  model: string;
  /** Attempts on this model (1 = no retry). */
  attempts: number;
}

/**
 * Models tried, in order, for English grammar, tone and humanize. Same chain for free
 * and premium users: the tier changes quotas, never the model.
 *
 *   1. ling-3.0-flash        1 attempt   cheapest; same quality as the old default
 *   2. deepseek-v4-flash     2 attempts  similar price, very fast, covers failures
 *   3. deepseek-v4.1-flash   1 attempt   best quality, final fallback
 *
 * Change the attempts or the order here only; nothing else needs to know.
 */
export const ENGLISH_MODEL_CHAIN: readonly ChainStep[] = [
  { model: 'inclusionai/ling-3.0-flash', attempts: 1 },
  { model: 'deepseek/deepseek-v4-flash', attempts: 2 },
  { model: 'deepseek/deepseek-v4.1-flash', attempts: 1 },
];

/** Tasks the English chain applies to (the ones the English benchmark measured). */
export const ENGLISH_CHAIN_TASKS: readonly AiTask[] = ['grammar', 'tone', 'humanize'];

// ── Tibetan model chain ──────────────────────────────────────────────────────

/**
 * Models tried, in order, for Tibetan grammar, tone, humanize and translation (Tibetan source text).
 * Chosen on grammar (benchmark tib-2026-10-27, 734 cases); scores below are grammar. For
 * Tibetan-to-English translation DeepSeek 1017 matched Gemini at about half the price. Tone and
 * humanize were not benchmarked in Tibetan: they share the chain for cost and one set of models.
 * Same chain for free and premium users.
 *
 *   1. deepseek-v4.1-flash-1017  1 attempt   best value: 82.6 combined, $0.16 per 1,000 checks, 0.7 s
 *   2. deepseek-v4.1-flash       1 attempt   same family on more hosts: 80.1, $0.23, 0.7 s
 *   3. hy3                       1 attempt   other maker and host: 76.4, $0.24, 1.5 s
 *   4. gemini-2.5-flash-lite     1 attempt   the old default (74.5, $0.23), when OpenRouter is down
 *
 * Gemini is skipped when no Gemini key is configured (see config/model-routing.ts).
 */
export const TIBETAN_MODEL_CHAIN: readonly ChainStep[] = [
  { model: 'deepseek/deepseek-v4.1-flash-1017', attempts: 1 },
  { model: 'deepseek/deepseek-v4.1-flash', attempts: 1 },
  { model: 'tencent/hy3', attempts: 1 },
  { model: 'gemini-2.5-flash-lite', attempts: 1 },
];

/** Tasks the Tibetan chain applies to. */
export const TIBETAN_CHAIN_TASKS: readonly AiTask[] = ['grammar', 'tone', 'humanize', 'translation'];

/**
 * Get the optimal model for a specific task.
 * Returns the default model for the task, which can be overridden via environment.
 *
 * @param task - The AI task being performed
 * @returns Model ID to use for the task
 */
export function getModelForTask(task: AiTask): string {
  return TASK_MODEL_DEFAULTS[task];
}

/**
 * Get model info by ID.
 * Returns undefined if model is not registered.
 */
export function getModelInfo(modelId: string): ModelInfo | undefined {
  return MODEL_REGISTRY[modelId];
}

/**
 * Get all models that support a specific task.
 */
export function getModelsForTask(task: AiTask): ModelInfo[] {
  return Object.values(MODEL_REGISTRY).filter(model => model.tasks.includes(task));
}

/**
 * Get provider for a given model ID.
 * Returns undefined if model is not registered.
 */
export function getProviderForModel(modelId: string): AiProviderName | undefined {
  return MODEL_REGISTRY[modelId]?.provider;
}
