import type { AiProvider } from './ai.provider';
import { env } from '../../config/env';
import logger from '../../utils/logger';

let _instance: AiProvider | null = null;

/**
 * Returns a singleton AI provider based on AI_PROVIDER env var.
 * To swap models: change AI_PROVIDER + corresponding API key in .env and restart.
 */
export function getAiProvider(): AiProvider {
  if (_instance) return _instance;

  logger.info(`Initializing AI provider: ${env.AI_PROVIDER}`);

  switch (env.AI_PROVIDER) {
    case 'gemini': {
      const { GeminiProvider } = require('./gemini.provider') as typeof import('./gemini.provider');
      _instance = new GeminiProvider();
      break;
    }
    case 'openai': {
      const { OpenAiProvider } = require('./openai.provider') as typeof import('./openai.provider');
      _instance = new OpenAiProvider();
      break;
    }
    case 'anthropic': {
      const { AnthropicProvider } = require('./anthropic.provider') as typeof import('./anthropic.provider');
      _instance = new AnthropicProvider();
      break;
    }
    default:
      throw new Error(`Unsupported AI_PROVIDER: ${env.AI_PROVIDER as string}`);
  }

  return _instance;
}

/** Reset singleton — useful in tests */
export function resetAiProvider(): void {
  _instance = null;
}
