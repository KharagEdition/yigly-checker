/**
 * Unit tests for AI model registry and task-based routing.
 * Tests the centralized model configuration system.
 */

import {
  MODEL_REGISTRY,
  TASK_MODEL_DEFAULTS,
  getModelForTask,
  getModelInfo,
  getModelsForTask,
  getProviderForModel,
  type ModelInfo,
  type AiTask,
  type AiProviderName,
  ENGLISH_MODEL_CHAIN,
  ENGLISH_CHAIN_TASKS,
} from '../../src/config/models';

// ── MODEL_REGISTRY ────────────────────────────────────────────────────────────

describe('MODEL_REGISTRY', () => {
  it('contains all expected models', () => {
    const expectedModels = ['gpt-4o-mini', 'gpt-4o', 'gpt-5-nano', 'gemini-2.5-flash-lite', 'claude-opus-4-6'];
    expectedModels.forEach(modelId => {
      expect(MODEL_REGISTRY[modelId]).toBeDefined();
    });
  });

  it('each model has valid ModelInfo structure', () => {
    Object.entries(MODEL_REGISTRY).forEach(([modelId, info]) => {
      expect(info.id).toBe(modelId);
      expect(info.provider).toBeDefined();
      expect(['gemini', 'openai', 'anthropic', 'openrouter']).toContain(info.provider);
      expect(Array.isArray(info.tasks)).toBe(true);
      expect(info.capability).toBeGreaterThanOrEqual(1);
      expect(info.capability).toBeLessThanOrEqual(10);
      expect(info.speed).toBeGreaterThanOrEqual(1);
      expect(info.speed).toBeLessThanOrEqual(10);
      expect(info.costEfficiency).toBeGreaterThanOrEqual(1);
      expect(info.costEfficiency).toBeLessThanOrEqual(10);
    });
  });

  it('gpt-4o-mini is configured with OpenAI provider', () => {
    const gpt4oMini = MODEL_REGISTRY['gpt-4o-mini'];
    expect(gpt4oMini.provider).toBe('openai');
    expect(gpt4oMini.tasks).toContain('grammar');
    expect(gpt4oMini.tasks).toContain('tone');
    expect(gpt4oMini.tasks).toContain('translation');
    expect(gpt4oMini.speed).toBe(10); // Fast
    expect(gpt4oMini.costEfficiency).toBe(9); // High cost efficiency
  });

  it('gemini-2.5-flash-lite is configured with Gemini provider', () => {
    const geminiLite = MODEL_REGISTRY['gemini-2.5-flash-lite'];
    expect(geminiLite.provider).toBe('gemini');
    expect(geminiLite.tasks).toContain('tone');
    expect(geminiLite.tasks).toContain('translation');
    expect(geminiLite.speed).toBe(10); // Fastest
    expect(geminiLite.costEfficiency).toBe(10); // Highest cost efficiency
  });
});

// ── TASK_MODEL_DEFAULTS ───────────────────────────────────────────────────────

describe('TASK_MODEL_DEFAULTS', () => {
  it('has defaults for all supported tasks', () => {
    const expectedTasks: AiTask[] = ['grammar', 'tone', 'humanize', 'translation', 'content', 'general'];
    expectedTasks.forEach(task => {
      expect(TASK_MODEL_DEFAULTS[task]).toBeDefined();
      // Ensure the default model exists in the registry
      expect(MODEL_REGISTRY[TASK_MODEL_DEFAULTS[task]]).toBeDefined();
    });
  });

  it('routes all tasks to gemini-2.5-flash-lite for lowest latency and cost', () => {
    expect(TASK_MODEL_DEFAULTS.grammar).toBe('gemini-2.5-flash-lite');
    expect(TASK_MODEL_DEFAULTS.translation).toBe('gemini-2.5-flash-lite');
    expect(TASK_MODEL_DEFAULTS.tone).toBe('gemini-2.5-flash-lite');
    expect(TASK_MODEL_DEFAULTS.content).toBe('gemini-2.5-flash-lite');
    expect(TASK_MODEL_DEFAULTS.general).toBe('gemini-2.5-flash-lite');
  });
});

// ── getModelForTask() ──────────────────────────────────────────────────────────

describe('getModelForTask()', () => {
  it('returns correct model for each task', () => {
    expect(getModelForTask('grammar')).toBe('gemini-2.5-flash-lite');
    expect(getModelForTask('tone')).toBe('gemini-2.5-flash-lite');
    expect(getModelForTask('translation')).toBe('gemini-2.5-flash-lite');
    expect(getModelForTask('content')).toBe('gemini-2.5-flash-lite');
    expect(getModelForTask('general')).toBe('gemini-2.5-flash-lite');
  });

  it('returns a valid model ID that exists in registry', () => {
    const tasks: AiTask[] = ['grammar', 'tone', 'translation', 'content', 'general'];
    tasks.forEach(task => {
      const modelId = getModelForTask(task);
      expect(MODEL_REGISTRY[modelId]).toBeDefined();
    });
  });
});

// ── getModelInfo() ────────────────────────────────────────────────────────────

describe('getModelInfo()', () => {
  it('returns correct info for gpt-4o-mini', () => {
    const info = getModelInfo('gpt-4o-mini');
    expect(info).toBeDefined();
    expect(info?.id).toBe('gpt-4o-mini');
    expect(info?.provider).toBe('openai');
    expect(info?.speed).toBe(10); // Fast
    expect(info?.capability).toBe(8); // High capability
  });

  it('returns correct info for gpt-5-nano', () => {
    const info = getModelInfo('gpt-5-nano');
    expect(info).toBeDefined();
    expect(info?.id).toBe('gpt-5-nano');
    expect(info?.provider).toBe('openai');
    expect(info?.speed).toBe(5); // Slower due to reasoning
    expect(info?.costEfficiency).toBe(8); // Updated cost efficiency
  });

  it('returns correct info for gpt-4o', () => {
    const info = getModelInfo('gpt-4o');
    expect(info).toBeDefined();
    expect(info?.id).toBe('gpt-4o');
    expect(info?.provider).toBe('openai');
  });

  it('returns correct info for gemini-2.5-flash-lite', () => {
    const info = getModelInfo('gemini-2.5-flash-lite');
    expect(info).toBeDefined();
    expect(info?.id).toBe('gemini-2.5-flash-lite');
    expect(info?.provider).toBe('gemini');
  });

  it('returns correct info for claude-opus-4-6', () => {
    const info = getModelInfo('claude-opus-4-6');
    expect(info).toBeDefined();
    expect(info?.id).toBe('claude-opus-4-6');
    expect(info?.provider).toBe('anthropic');
  });

  it('returns undefined for unknown model', () => {
    expect(getModelInfo('unknown-model')).toBeUndefined();
    expect(getModelInfo('')).toBeUndefined();
  });
});

// ── getModelsForTask() ─────────────────────────────────────────────────────────

describe('getModelsForTask()', () => {
  it('returns all models that support grammar task', () => {
    const models = getModelsForTask('grammar');
    expect(models.length).toBeGreaterThan(0);
    models.forEach(model => {
      expect(model.tasks).toContain('grammar');
    });
  });

  it('returns all models that support translation task', () => {
    const models = getModelsForTask('translation');
    expect(models.length).toBeGreaterThan(0);
    models.forEach(model => {
      expect(model.tasks).toContain('translation');
    });
  });

  it('gpt-5-nano supports all tasks', () => {
    const gpt5Nano = getModelInfo('gpt-5-nano');
    expect(gpt5Nano).toBeDefined();
    const allTasks: AiTask[] = ['grammar', 'tone', 'translation', 'general'];
    allTasks.forEach(task => {
      expect(gpt5Nano?.tasks).toContain(task);
    });
  });
});

// ── getProviderForModel() ───────────────────────────────────────────────────────

describe('getProviderForModel()', () => {
  it('returns openai for gpt-4o-mini', () => {
    expect(getProviderForModel('gpt-4o-mini')).toBe('openai');
  });

  it('returns openai for gpt-5-nano', () => {
    expect(getProviderForModel('gpt-5-nano')).toBe('openai');
  });

  it('returns openai for gpt-4o', () => {
    expect(getProviderForModel('gpt-4o')).toBe('openai');
  });

  it('returns gemini for gemini-2.5-flash-lite', () => {
    expect(getProviderForModel('gemini-2.5-flash-lite')).toBe('gemini');
  });

  it('returns anthropic for claude-opus-4-6', () => {
    expect(getProviderForModel('claude-opus-4-6')).toBe('anthropic');
  });

  it('returns undefined for unknown model', () => {
    expect(getProviderForModel('unknown-model')).toBeUndefined();
    expect(getProviderForModel('')).toBeUndefined();
  });
});

// ── Type Safety ─────────────────────────────────────────────────────────────────

describe('Type Safety', () => {
  it('AiTask type includes all expected tasks', () => {
    const tasks: AiTask[] = ['grammar', 'tone', 'translation', 'general'];
    expect(tasks).toHaveLength(4);
  });

  it('AiProviderName type includes all expected providers', () => {
    const providers: AiProviderName[] = ['gemini', 'openai', 'anthropic'];
    expect(providers).toHaveLength(3);
  });

  it('ModelInfo interface is properly typed', () => {
    const info: ModelInfo = {
      id: 'test-model',
      provider: 'openai',
      tasks: ['grammar', 'translation'],
      capability: 8,
      speed: 7,
      costEfficiency: 9,
    };
    expect(info.id).toBe('test-model');
  });
});


// ── English model chain ───────────────────────────────────────────────────────

describe('English model chain', () => {
  it('is ling-3.0-flash (1 attempt) -> deepseek-v4-flash (2 attempts) -> deepseek-v4.1-flash (1 attempt)', () => {
    expect(ENGLISH_MODEL_CHAIN).toEqual([
      { model: 'inclusionai/ling-3.0-flash', attempts: 1 },
      { model: 'deepseek/deepseek-v4-flash', attempts: 2 },
      { model: 'deepseek/deepseek-v4.1-flash', attempts: 1 },
    ]);
  });

  it('only contains registered OpenRouter models that support the chain tasks', () => {
    ENGLISH_MODEL_CHAIN.forEach(step => {
      const info = MODEL_REGISTRY[step.model];
      expect(info).toBeDefined();
      expect(info.provider).toBe('openrouter');
      expect(step.attempts).toBeGreaterThanOrEqual(1);
      ENGLISH_CHAIN_TASKS.forEach(task => expect(info.tasks).toContain(task));
    });
  });

  it('applies to grammar, tone and humanize only', () => {
    expect([...ENGLISH_CHAIN_TASKS].sort()).toEqual(['grammar', 'humanize', 'tone']);
  });

  it('pins every OpenRouter model to at least one host', () => {
    Object.values(MODEL_REGISTRY)
      .filter(m => m.provider === 'openrouter')
      .forEach(m => {
        expect(m.openrouter?.providerOrder.length).toBeGreaterThanOrEqual(1);
      });
  });

  it('pins ling-3.0-flash to Ant Digital fp8 only (Novita no longer serves it; one host keeps the cache)', () => {
    expect(MODEL_REGISTRY['inclusionai/ling-3.0-flash'].openrouter?.providerOrder).toEqual(['antdigital/fp8']);
    expect(MODEL_REGISTRY['inclusionai/ling-3.0-flash'].openrouter?.providerOrder).not.toContain('novita');
  });

  it('leaves the default model for every task on Gemini', () => {
    Object.values(TASK_MODEL_DEFAULTS).forEach(m => expect(m).toBe('gemini-2.5-flash-lite'));
  });
});

describe('dead hosts (timeout plan Step 1, 2026-12-10)', () => {
  it('no model is pinned to Novita, which no longer serves them', () => {
    for (const model of Object.values(MODEL_REGISTRY)) {
      expect(model.openrouter?.providerOrder ?? []).not.toContainEqual(expect.stringMatching(/^novita/));
    }
  });
});
