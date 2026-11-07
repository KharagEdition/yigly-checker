/**
 * "3 more" in the apps: `fresh` skips the cache both ways, so new versions are written and nothing
 * is stored that no request would ever read (audit LLM-9).
 */

const cacheCalls: { params: Record<string, unknown>; bypass?: boolean }[] = [];

jest.mock('../../src/utils/cache', () => ({
  withCache: async (
    _service: string,
    params: Record<string, unknown>,
    fn: () => Promise<unknown>,
    options: { bypass?: boolean } = {},
  ) => {
    cacheCalls.push({ params, bypass: options.bypass });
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

  it('uses the same cache key normally and bypasses the cache when fresh', async () => {
    const { toneService } = await import('../../src/modules/tone/tone.service');
    const dto = { text: 'This report is okay I guess.', tone: 'simple' as const, language: 'auto', variations: 3 };
    await toneService.adjust(dto).catch(() => undefined);
    await toneService.adjust(dto).catch(() => undefined);
    await toneService.adjust({ ...dto, fresh: true }).catch(() => undefined);
    await toneService.adjust({ ...dto, fresh: true }).catch(() => undefined);

    expect(cacheCalls).toHaveLength(4);
    expect(cacheCalls[0].params).toEqual(cacheCalls[1].params);
    expect(cacheCalls[0].bypass).toBeFalsy();
    expect(cacheCalls[2].bypass).toBe(true);
    expect(cacheCalls[3].bypass).toBe(true);
    // No one-off key material any more: nothing per-request goes into a key.
    cacheCalls.forEach((c) => expect(c.params).not.toHaveProperty('fresh'));
  });
});
