/**
 * "3 more" in the apps: `fresh` gives the request a one-off cache key, so new versions are written.
 */

const cacheKeys: Record<string, unknown>[] = [];

jest.mock('../../src/utils/cache', () => ({
  withCache: async (_service: string, params: Record<string, unknown>, fn: () => Promise<unknown>) => {
    cacheKeys.push(params);
    return fn();
  },
}));
jest.mock('../../src/providers/ai/ai.factory', () => {
  const provider = {
    invoke: async () => ({
      content: JSON.stringify({ variations: ['a', 'b', 'c'] }),
      usage: { inputTokens: 1, outputTokens: 1 },
    }),
  };
  return { createAiProvider: () => provider, getAiProvider: () => provider, aiProvider: provider };
});
jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

import { toneAdjustSchema } from '../../src/modules/tone/tone.schema';

describe('tone fresh flag', () => {
  it('defaults to false and accepts true', () => {
    expect(toneAdjustSchema.parse({ text: 'hi', tone: 'simple' }).fresh).toBe(false);
    expect(toneAdjustSchema.parse({ text: 'hi', tone: 'simple', fresh: true }).fresh).toBe(true);
  });

  it('uses the same cache key normally and a one-off key when fresh', async () => {
    const { toneService } = await import('../../src/modules/tone/tone.service');
    const dto = { text: 'This report is okay I guess.', tone: 'simple' as const, language: 'auto', variations: 3 };
    await toneService.adjust(dto).catch(() => undefined);
    await toneService.adjust(dto).catch(() => undefined);
    await toneService.adjust({ ...dto, fresh: true }).catch(() => undefined);
    await toneService.adjust({ ...dto, fresh: true }).catch(() => undefined);

    expect(cacheKeys).toHaveLength(4);
    expect(cacheKeys[0]).toEqual(cacheKeys[1]);
    expect(cacheKeys[0]).not.toHaveProperty('fresh');
    expect(cacheKeys[2]).toHaveProperty('fresh');
    expect(cacheKeys[2].fresh).not.toEqual(cacheKeys[3].fresh);
  });
});
