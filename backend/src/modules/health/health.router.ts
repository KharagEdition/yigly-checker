/**
 * Health check routes - provides AI provider status and diagnostics
 */
import { Router } from 'express';
import { env } from '../../config/env';
import { getModelForTask, getProviderForModel, FALLBACK_MODEL } from '../../config/models';
import { isProviderAvailable } from '../../providers/ai/ai.factory';

const router = Router();

/**
 * GET /health/ai
 * Returns AI provider configuration status (without exposing actual keys)
 */
router.get('/ai', (_req, res) => {
  const geminiAvailable = isProviderAvailable('gemini');
  const openaiAvailable = isProviderAvailable('openai');
  const anthropicAvailable = isProviderAvailable('anthropic');

  const taskModels: Record<string, string> = {};
  const tasks: Array<'grammar' | 'tone' | 'translation' | 'general'> = ['grammar', 'tone', 'translation', 'general'];

  for (const task of tasks) {
    const modelId = getModelForTask(task);
    const provider = getProviderForModel(modelId);
    const providerAvailable = provider ? isProviderAvailable(provider) : false;

    taskModels[task] = providerAvailable ? modelId : `${modelId} (UNAVAILABLE - will use ${FALLBACK_MODEL})`;
  }

  const diagnostics = {
    timestamp: new Date().toISOString(),
    environment: env.NODE_ENV,
    defaultProvider: env.AI_PROVIDER,
    providers: {
      gemini: {
        configured: geminiAvailable,
        hasKey: !!env.GEMINI_API_KEY,
        keyPrefix: env.GEMINI_API_KEY ? env.GEMINI_API_KEY.substring(0, 3) + '...' : 'none',
        defaultModel: env.GEMINI_MODEL,
      },
      openai: {
        configured: openaiAvailable,
        hasKey: !!env.OPENAI_API_KEY,
        keyPrefix: env.OPENAI_API_KEY ? env.OPENAI_API_KEY.substring(0, 3) + '...' : 'none',
        keyFormat: env.OPENAI_API_KEY ? (env.OPENAI_API_KEY.startsWith('sk-') ? 'valid (sk-...)' : 'INVALID - must start with sk-') : 'none',
        defaultModel: env.OPENAI_MODEL,
        keyLength: env.OPENAI_API_KEY ? env.OPENAI_API_KEY.length : 0,
      },
      anthropic: {
        configured: anthropicAvailable,
        hasKey: !!env.ANTHROPIC_API_KEY,
        keyPrefix: env.ANTHROPIC_API_KEY ? env.ANTHROPIC_API_KEY.substring(0, 3) + '...' : 'none',
        defaultModel: env.ANTHROPIC_MODEL,
      },
    },
    taskRouting: taskModels,
    fallbackModel: FALLBACK_MODEL,
  };

  res.status(200).json(diagnostics);
});

export default router;
