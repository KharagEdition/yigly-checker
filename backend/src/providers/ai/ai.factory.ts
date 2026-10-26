import type { AiProvider } from './ai.provider';
import { UsageTrackingAiProvider, type UsageTrackingOptions } from './usage-tracking.provider';
import { aiUsageRepository } from '../../repositories/ai-usage.repository';
import { env } from '../../config/env';
import { getModelForTask, getProviderForModel, MODEL_REGISTRY, type AiTask } from '../../config/models';
import logger from '../../utils/logger';

/**
 * Minimal constructor shape for lazily-required providers. Typing the require()
 * results this way (instead of `typeof import(...)`) stops ts-jest from deeply
 * instantiating LangChain's generics (TS2589) when the full app is imported.
 */
type ProviderCtor = new (modelId?: string) => AiProvider;

let _defaultInstance: AiProvider | null = null;
let _initialized = false;

/** Cache for task-based providers to allow different models per task */
const _taskProviderCache = new Map<string, AiProvider>();

/**
 * Create a provider instance for a specific model ID.
 * Handles provider instantiation based on the model's provider type.
 *
 * @param modelId - The model identifier (e.g., 'gpt-5-nano', 'gemini-2.5-flash-lite')
 * @param options - Optional usage tracking options for user-level quota
 * @returns An AiProvider instance
 * @throws Error if the model is not registered or API key is missing
 */
function createProviderForModel(
  modelId: string,
  options?: UsageTrackingOptions & { task?: AiTask },
): AiProvider {
  const providerName = getProviderForModel(modelId);

  if (!providerName) {
    const error = new Error(`Model '${modelId}' is not registered in MODEL_REGISTRY. Add it to src/config/models.ts`);
    logger.error('Model not found in registry', {
      modelId,
      availableModels: Object.keys(MODEL_REGISTRY),
    });
    throw error;
  }

  // Check for API key presence (without logging the actual key)
  const hasApiKey = providerName === 'gemini' ? !!env.GEMINI_API_KEY
                  : providerName === 'openai' ? !!env.OPENAI_API_KEY
                  : providerName === 'anthropic' ? !!env.ANTHROPIC_API_KEY
                  : providerName === 'openrouter' ? !!env.OPENROUTER_API_KEY
                  : false;

  logger.info(`Creating AI provider for model: ${modelId}`, {
    model: modelId,
    provider: providerName,
    has_api_key: hasApiKey,
  });

  try {
    let inner: AiProvider;

    switch (providerName) {
      case 'gemini': {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy-load only the configured provider SDK
        const { GeminiProvider } = require('./gemini.provider') as { GeminiProvider: ProviderCtor };
        inner = new GeminiProvider(modelId);
        break;
      }
      case 'openai': {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy-load only the configured provider SDK
        const { OpenAiProvider } = require('./openai.provider') as { OpenAiProvider: ProviderCtor };
        inner = new OpenAiProvider(modelId);
        break;
      }
      case 'anthropic': {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy-load only the configured provider SDK
        const { AnthropicProvider } = require('./anthropic.provider') as { AnthropicProvider: ProviderCtor };
        inner = new AnthropicProvider(modelId);
        break;
      }
      case 'openrouter': {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy-load only the configured provider SDK
        const { OpenRouterProvider } = require('./openrouter.provider') as { OpenRouterProvider: ProviderCtor };
        inner = new OpenRouterProvider(modelId);
        break;
      }
      default:
        throw new Error(`Unsupported provider: ${providerName as string}`);
    }

    // Pass task to UsageTrackingAiProvider for system prompt estimation
    return new UsageTrackingAiProvider(inner, providerName, modelId, options);
  } catch (providerError) {
    logger.error('Failed to create AI provider', {
      modelId,
      providerName,
      error: (providerError as Error).message,
      errorName: (providerError as Error).name,
      stack: (providerError as Error).stack,
    });
    throw providerError;
  }
}

/**
 * Returns a singleton AI provider based on AI_PROVIDER env var.
 * This is the legacy method for backwards compatibility.
 * Every provider is wrapped with UsageTrackingAiProvider which enforces
 * the AI_BUDGET_LIMIT_USD cap and records token usage to Firestore.
 */
export function getAiProvider(): AiProvider {
  if (_defaultInstance) {
    logger.debug('Returning cached default AI provider', {
      provider: env.AI_PROVIDER,
    });
    return _defaultInstance;
  }

  logger.info('Initializing default AI provider', {
    provider: env.AI_PROVIDER,
    model: env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL :
           env.AI_PROVIDER === 'openai' ? env.OPENAI_MODEL :
           env.ANTHROPIC_MODEL,
  });

  let inner: AiProvider;
  let modelName: string;

  switch (env.AI_PROVIDER) {
    case 'gemini': {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy-load only the configured provider SDK
      const { GeminiProvider } = require('./gemini.provider') as { GeminiProvider: ProviderCtor };
      inner = new GeminiProvider();
      modelName = env.GEMINI_MODEL;
      break;
    }
    case 'openai': {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy-load only the configured provider SDK
      const { OpenAiProvider } = require('./openai.provider') as { OpenAiProvider: ProviderCtor };
      inner = new OpenAiProvider();
      modelName = env.OPENAI_MODEL;
      break;
    }
    case 'anthropic': {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy-load only the configured provider SDK
      const { AnthropicProvider } = require('./anthropic.provider') as { AnthropicProvider: ProviderCtor };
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
      .then(() => {
        logger.info('AI budget initialized', {
          provider: env.AI_PROVIDER,
          model: modelName,
        });
      })
      .catch(err => logger.error('Failed to initialize AI budget', {
        provider: env.AI_PROVIDER,
        error: (err as Error).message,
        stack: env.NODE_ENV === 'development' ? (err as Error).stack : undefined,
      }));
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
 * @param options - Optional usage tracking options for user-level quota
 * @returns An AiProvider instance optimized for the task
 */
export function getAiProviderForTask(task: AiTask, options?: UsageTrackingOptions): AiProvider {
  // Don't cache when options are provided (per-request tracking)
  if (options) {
    const modelId = getModelForTask(task);
    const providerName = getProviderForModel(modelId);

    if (!providerName) {
      throw new Error(`No provider found for model '${modelId}' used by task '${task}'`);
    }

    logger.debug('Creating non-cached task-based AI provider with options', {
      task,
      model: modelId,
      provider: providerName,
      uid: options.uid,
    });

    // Pass task to provider for system prompt estimation
    return createProviderForModel(modelId, { ...options, task });
  }

  const cacheKey = `task:${task}`;

  // Return cached instance if available
  const cached = _taskProviderCache.get(cacheKey);
  if (cached) {
    logger.debug('Returning cached task-based AI provider', {
      task,
      cache_key: cacheKey,
    });
    return cached;
  }

  // Get the optimal model for this task
  const modelId = getModelForTask(task);
  const providerName = getProviderForModel(modelId);

  if (!providerName) {
    throw new Error(`No provider found for model '${modelId}' used by task '${task}'`);
  }

  logger.info('Creating task-based AI provider', {
    task,
    model: modelId,
    provider: providerName,
  });

  // Pass task to provider for system prompt estimation
  const wrapped = createProviderForModel(modelId, { task });

  // Cache the provider instance
  _taskProviderCache.set(cacheKey, wrapped);

  // Initialize budget for this provider (fire-and-forget)
  aiUsageRepository
    .initializeBudget(providerName)
    .then(() => {
      logger.info('AI budget initialized for task', {
        task,
        provider: providerName,
        model: modelId,
      });
    })
    .catch(err => logger.error('Failed to initialize AI budget for task', {
      task,
      provider: providerName,
      model: modelId,
      error: (err as Error).message,
      stack: env.NODE_ENV === 'development' ? (err as Error).stack : undefined,
    }));

  return wrapped;
}

/**
 * Returns an AI provider for a specific model ID.
 * Useful for directly specifying which model to use, bypassing task-based routing.
 *
 * @param modelId - The model identifier to use
 * @param options - Optional usage tracking options for user-level quota
 * @returns An AiProvider instance for the specified model
 */
export function getAiProviderForModel(modelId: string, options?: UsageTrackingOptions): AiProvider {
  // Don't cache when options are provided (per-request tracking)
  if (options) {
    const providerName = getProviderForModel(modelId);

    if (!providerName) {
      throw new Error(`No provider found for model '${modelId}'`);
    }

    logger.debug('Creating non-cached model-based AI provider with options', {
      model: modelId,
      provider: providerName,
      uid: options.uid,
    });

    return createProviderForModel(modelId, options);
  }

  const cacheKey = `model:${modelId}`;

  // Return cached instance if available
  const cached = _taskProviderCache.get(cacheKey);
  if (cached) {
    logger.debug('Returning cached model-based AI provider', {
      model: modelId,
    });
    return cached;
  }

  const providerName = getProviderForModel(modelId);

  if (!providerName) {
    throw new Error(`No provider found for model '${modelId}'`);
  }

  logger.info('Creating model-based AI provider', {
    model: modelId,
    provider: providerName,
  });

  const wrapped = createProviderForModel(modelId);

  // Cache the provider instance
  _taskProviderCache.set(cacheKey, wrapped);

  // Initialize budget for this provider (fire-and-forget)
  aiUsageRepository
    .initializeBudget(providerName)
    .then(() => {
      logger.info('AI budget initialized for model', {
        provider: providerName,
        model: modelId,
      });
    })
    .catch(err => logger.error('Failed to initialize AI budget for model', {
      provider: providerName,
      model: modelId,
      error: (err as Error).message,
      stack: env.NODE_ENV === 'development' ? (err as Error).stack : undefined,
    }));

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
    logger.error('Failed to initialize AI budget', {
      provider: env.AI_PROVIDER,
      error: (err as Error).message,
      stack: env.NODE_ENV === 'development' ? (err as Error).stack : undefined,
    });
    // Don't throw - allow server to start
  }
}

/** Reset all cached providers — useful in tests */
export function resetAiProvider(): void {
  logger.info('Resetting all cached AI providers');
  _defaultInstance = null;
  _initialized = false;
  _taskProviderCache.clear();
}
