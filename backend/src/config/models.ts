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
export type AiProviderName = 'gemini' | 'openai' | 'anthropic';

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
