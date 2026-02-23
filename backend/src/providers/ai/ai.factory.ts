import type { AiProvider } from './ai.provider';
import { UsageTrackingAiProvider } from './usage-tracking.provider';
import { aiUsageRepository } from '../../repositories/ai-usage.repository';
import { env } from '../../config/env';
import logger from '../../utils/logger';

let _instance: AiProvider | null = null;
let _initialized = false;

/**
 * Returns a singleton AI provider based on AI_PROVIDER env var.
 * Every provider is wrapped with UsageTrackingAiProvider which enforces
 * the AI_BUDGET_LIMIT_USD cap and records token usage to Firestore.
 * To swap models: change AI_PROVIDER + corresponding API key in .env and restart.
 */
export function getAiProvider(): AiProvider {
  if (_instance) return _instance;

  logger.info(`Initializing AI provider: ${env.AI_PROVIDER}`);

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

  _instance = new UsageTrackingAiProvider(inner, env.AI_PROVIDER, modelName);

  // Initialize budget only once on first access
  if (!_initialized) {
    _initialized = true;
    // Fire-and-forget: any error is logged but never blocks the provider creation
    aiUsageRepository
      .initializeBudget(env.AI_PROVIDER)
      .catch(err => logger.error('Failed to initialize AI budget', { err }));
  }

  return _instance;
}

/**
 * Initialize the AI provider (called on server startup).
 * Ensures provider is ready and budget is initialized before accepting requests.
 */
export async function initAiProvider(): Promise<void> {
  if (_instance) return;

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

/** Reset singleton — useful in tests */
export function resetAiProvider(): void {
  _instance = null;
  _initialized = false;
}
