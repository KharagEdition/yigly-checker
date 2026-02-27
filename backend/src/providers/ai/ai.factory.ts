import type { AiProvider } from './ai.provider';
import { UsageTrackingAiProvider } from './usage-tracking.provider';
import { aiUsageRepository } from '../../repositories/ai-usage.repository';
import { env } from '../../config/env';
import { getModelForTask, getProviderForModel, FALLBACK_MODEL, type AiTask, type AiProviderName } from '../../config/models';
import logger from '../../utils/logger';

let _defaultInstance: AiProvider | null = null;
let _initialized = false;

/** Cache for task-based providers to allow different models per task */
const _taskProviderCache = new Map<string, AiProvider>();

/** Track which provider has a valid API key */
const _availableProviders = new Set<string>();

/**
 * Check if a provider has its required API key configured.
 * Exported for use in health checks.
 */
export function isProviderAvailable(providerName: string): boolean {
  switch (providerName) {
    case 'gemini':
      return !!env.GEMINI_API_KEY && env.GEMINI_API_KEY.length > 0;
    case 'openai':
      if (env.OPENAI_API_KEY) {
        logger.info('OpenAI API Key check', {
          exists: true,
          length: env.OPENAI_API_KEY.length,
          startsWith: env.OPENAI_API_KEY.substring(0, 10),
          hasNewline: env.OPENAI_API_KEY.includes('\n'),
          hasCarriageReturn: env.OPENAI_API_KEY.includes('\r'),
          hasSpaces: env.OPENAI_API_KEY.includes(' '),
        });
      }
      return !!env.OPENAI_API_KEY && env.OPENAI_API_KEY.length > 0;
    case 'anthropic':
      return !!env.ANTHROPIC_API_KEY && env.ANTHROPIC_API_KEY.length > 0;
    default:
      return false;
  }
}

/**
 * Initialize available providers cache based on environment.
 */
function initializeAvailableProviders(): void {
  if (_availableProviders.size > 0) return; // Already initialized

  const providers: AiProviderName[] = ['gemini', 'openai', 'anthropic'];
  let available: string[] = [];

  for (const provider of providers) {
    if (isProviderAvailable(provider)) {
      _availableProviders.add(provider);
      available.push(provider);
    }
  }

  logger.info('AI Provider availability check', {
    gemini: isProviderAvailable('gemini'),
    openai: isProviderAvailable('openai'),
    anthropic: isProviderAvailable('anthropic'),
    available,
    notAvailable: providers.filter(p => !available.includes(p)),
  });

  if (available.length === 0) {
    logger.error('No AI provider API keys configured! Please set at least one of: GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY');
  }
}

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

  // Check if provider has API key
  if (!isProviderAvailable(providerName)) {
    throw new Error(
      `${providerName.toUpperCase()}_API_KEY is not configured for model '${modelId}'. ` +
      `Please add it to your GitHub Secrets and redeploy. ` +
      `Available providers: ${Array.from(_availableProviders).join(', ') || 'none'}`
    );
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

  // Initialize provider availability check
  initializeAvailableProviders();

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
 * If the configured model for a task is unavailable (missing API key),
 * it will fall back to the FALLBACK_MODEL.
 *
 * @param task - The AI task being performed (e.g., 'grammar', 'tone', 'translation')
 * @returns An AiProvider instance optimized for the task
 */
export function getAiProviderForTask(task: AiTask): AiProvider {
  const cacheKey = `task:${task}`;

  // Return cached instance if available
  const cached = _taskProviderCache.get(cacheKey);
  if (cached) return cached;

  // Initialize provider availability check
  initializeAvailableProviders();

  // Get the optimal model for this task
  let modelId = getModelForTask(task);
  let providerName = getProviderForModel(modelId);
  let usedFallback = false;

  // Check if the provider for the configured model is available
  if (!providerName || !isProviderAvailable(providerName)) {
    logger.warn(`Primary model '${modelId}' not available (missing API key for ${providerName}), falling back to '${FALLBACK_MODEL}'`, {
      task,
      primaryModel: modelId,
      primaryProvider: providerName,
      fallbackModel: FALLBACK_MODEL,
    });
    modelId = FALLBACK_MODEL;
    providerName = getProviderForModel(modelId);
    usedFallback = true;
  }

  if (!providerName) {
    throw new Error(`No provider found for model '${modelId}'`);
  }

  if (!isProviderAvailable(providerName)) {
    throw new Error(
      `No AI provider API keys configured! ` +
      `Please set at least one of: GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY ` +
      `in your GitHub Secrets and redeploy.`
    );
  }

  if (usedFallback) {
    logger.info(`Using fallback model '${modelId}' for task '${task}'`);
  } else {
    logger.debug(`Creating AI provider for task '${task}' using model '${modelId}'`);
  }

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

  // Initialize provider availability check
  initializeAvailableProviders();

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

  // Initialize provider availability check
  initializeAvailableProviders();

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
  _availableProviders.clear();
}
