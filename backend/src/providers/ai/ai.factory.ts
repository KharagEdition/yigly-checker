import type { AiProvider } from './ai.provider';
import { UsageTrackingAiProvider } from './usage-tracking.provider';
import { aiUsageRepository } from '../../repositories/ai-usage.repository';
import { env } from '../../config/env';
import { getModelForTask, getProviderForModel, type AiTask } from '../../config/models';
import logger from '../../utils/logger';

let _defaultInstance: AiProvider | null = null;
let _initialized = false;

/** Cache for task-based providers to allow different models per task */
const _taskProviderCache = new Map<string, AiProvider>();

/**
 * Create a provider instance for a specific model ID.
 * Handles provider instantiation based on the model's provider type.
 *
 * @param modelId - The model identifier (e.g., 'gpt-5-nano', 'gemini-2.5-flash-lite')
 * @returns An AiProvider instance
 * @throws Error if the model is not registered or API key is missing
 */
function createProviderForModel(modelId: string): AiProvider {
  const providerName = getProviderForModel(modelId);

  if (!providerName) {
    throw new Error(`Model '${modelId}' is not registered in MODEL_REGISTRY. Add it to src/config/models.ts`);
  }

  logger.debug(`Creating AI provider for model: ${modelId} (provider: ${providerName})`);

  switch (providerName) {
    case 'gemini': {
      const { GeminiProvider } = require('./gemini.provider') as typeof import('./gemini.provider');
      return new GeminiProvider(modelId);
    }
    case 'openai': {
      const { OpenAiProvider } = require('./openai.provider') as typeof import('./openai.provider');
      return new OpenAiProvider(modelId);
    }
    case 'anthropic': {
      const { AnthropicProvider } = require('./anthropic.provider') as typeof import('./anthropic.provider');
      return new AnthropicProvider(modelId);
    }
    default:
      throw new Error(`Unsupported provider: ${providerName as string}`);
  }
}

/**
 * Returns a singleton AI provider based on AI_PROVIDER env var.
 * This is the legacy method for backwards compatibility.
 * Every provider is wrapped with UsageTrackingAiProvider which enforces
 * the AI_BUDGET_LIMIT_USD cap and records token usage to Firestore.
 */
export function getAiProvider(): AiProvider {
  if (_defaultInstance) return _defaultInstance;

  logger.info(`Initializing default AI provider: ${env.AI_PROVIDER}`);

  let inner: AiProvider;
  let modelName: string;

  switch (env.AI_PROVIDER) {
    case 'gemini': {
      const { GeminiProvider } = require('./gemini.provider') as typeof import('./gemini.provider');
      inner = new GeminiProvider();
      modelName = env.GEMINI_MODEL;
      break;
    }
    case 'openai': {
      const { OpenAiProvider } = require('./openai.provider') as typeof import('./openai.provider');
      inner = new OpenAiProvider();
      modelName = env.OPENAI_MODEL;
      break;
    }
    case 'anthropic': {
      const { AnthropicProvider } = require('./anthropic.provider') as typeof import('./anthropic.provider');
      inner = new AnthropicProvider();
      modelName = env.ANTHROPIC_MODEL;
      break;
    }
    default:
      throw new Error(`Unsupported AI_PROVIDER: ${env.AI_PROVIDER as string}`);
  }

  _defaultInstance = new UsageTrackingAiProvider(inner, env.AI_PROVIDER, modelName);

  // Initialize budget only once on first access
  if (!_initialized) {
    _initialized = true;
    // Fire-and-forget: any error is logged but never blocks the provider creation
    aiUsageRepository
      .initializeBudget(env.AI_PROVIDER)
      .catch(err => logger.error('Failed to initialize AI budget', { err }));
  }

  return _defaultInstance;
}

/**
 * Returns an AI provider optimized for a specific task.
 * Uses task-based routing to select the best model for the task.
 *
 * The provider is cached per task to avoid recreating instances.
 * Each provider instance is wrapped with UsageTrackingAiProvider for
 * budget enforcement and usage tracking.
 *
 * @param task - The AI task being performed (e.g., 'grammar', 'tone', 'translation')
 * @returns An AiProvider instance optimized for the task
 */
export function getAiProviderForTask(task: AiTask): AiProvider {
  const cacheKey = `task:${task}`;

  // Return cached instance if available
  const cached = _taskProviderCache.get(cacheKey);
  if (cached) return cached;

  // Get the optimal model for this task
  const modelId = getModelForTask(task);
  const providerName = getProviderForModel(modelId);

  if (!providerName) {
    throw new Error(`No provider found for model '${modelId}' used by task '${task}'`);
  }

  logger.debug(`Creating AI provider for task '${task}' using model '${modelId}'`);

  const inner = createProviderForModel(modelId);
  const wrapped = new UsageTrackingAiProvider(inner, providerName, modelId);

  // Cache the provider instance
  _taskProviderCache.set(cacheKey, wrapped);

  // Initialize budget for this provider (fire-and-forget)
  aiUsageRepository
    .initializeBudget(providerName)
    .catch(err => logger.error('Failed to initialize AI budget', { err }));

  return wrapped;
}

/**
 * Returns an AI provider for a specific model ID.
 * Useful for directly specifying which model to use, bypassing task-based routing.
 *
 * @param modelId - The model identifier to use
 * @returns An AiProvider instance for the specified model
 */
export function getAiProviderForModel(modelId: string): AiProvider {
  const cacheKey = `model:${modelId}`;

  // Return cached instance if available
  const cached = _taskProviderCache.get(cacheKey);
  if (cached) return cached;

  const providerName = getProviderForModel(modelId);

  if (!providerName) {
    throw new Error(`No provider found for model '${modelId}'`);
  }

  logger.debug(`Creating AI provider for model '${modelId}'`);

  const inner = createProviderForModel(modelId);
  const wrapped = new UsageTrackingAiProvider(inner, providerName, modelId);

  // Cache the provider instance
  _taskProviderCache.set(cacheKey, wrapped);

  // Initialize budget for this provider (fire-and-forget)
  aiUsageRepository
    .initializeBudget(providerName)
    .catch(err => logger.error('Failed to initialize AI budget', { err }));

  return wrapped;
}

/**
 * Initialize the AI provider (called on server startup).
 * Ensures provider is ready and budget is initialized before accepting requests.
 */
export async function initAiProvider(): Promise<void> {
  if (_defaultInstance) return;

  getAiProvider();

  // Wait for budget initialization
  try {
    await aiUsageRepository.initializeBudget(env.AI_PROVIDER);
    logger.info('AI provider and budget initialized', {
      provider: env.AI_PROVIDER,
      model: env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL :
             env.AI_PROVIDER === 'openai' ? env.OPENAI_MODEL :
             env.ANTHROPIC_MODEL,
    });
  } catch (err) {
    logger.error('Failed to initialize AI budget', { error: (err as Error).message });
    // Don't throw - allow server to start
  }
}

/** Reset all cached providers — useful in tests */
export function resetAiProvider(): void {
  _defaultInstance = null;
  _initialized = false;
  _taskProviderCache.clear();
}
