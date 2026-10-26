import { calculateCostUsd } from '../../src/providers/ai/ai.pricing';

describe('calculateCostUsd', () => {
  it('prices the models that existed before as before', () => {
    // 1M in + 1M out on gemini-2.5-flash-lite = 0.10 + 0.40
    expect(calculateCostUsd('gemini-2.5-flash-lite', 1_000_000, 1_000_000)).toBeCloseTo(0.5, 6);
  });

  it('returns 0 for an unknown model', () => {
    expect(calculateCostUsd('no-such-model', 1000, 1000)).toBe(0);
  });

  describe('English chain models', () => {
    it('ling-3.0-flash: 0.021 in / 0.063 out per million', () => {
      expect(calculateCostUsd('inclusionai/ling-3.0-flash', 1_000_000, 1_000_000)).toBeCloseTo(0.084, 6);
    });

    it('deepseek-v4-flash: 0.09 in / 0.18 out per million', () => {
      expect(calculateCostUsd('deepseek/deepseek-v4-flash', 1_000_000, 1_000_000)).toBeCloseTo(0.27, 6);
    });

    it('deepseek-v4.1-flash: 0.14 in / 0.42 out per million', () => {
      expect(calculateCostUsd('deepseek/deepseek-v4.1-flash', 1_000_000, 1_000_000)).toBeCloseTo(0.56, 6);
    });
  });

  describe('prompt cache', () => {
    it('bills cached input tokens at the cached price', () => {
      // 1,000 input tokens, 900 of them cached, 100 output, on ling-3.0-flash
      const cost = calculateCostUsd('inclusionai/ling-3.0-flash', 1000, 100, 900);
      const expected = (100 * 0.021 + 900 * 0.0042 + 100 * 0.063) / 1_000_000;
      expect(cost).toBeCloseTo(expected, 12);
    });

    it('is cheaper with a cache hit than without', () => {
      const miss = calculateCostUsd('inclusionai/ling-3.0-flash', 600, 80, 0);
      const hit = calculateCostUsd('inclusionai/ling-3.0-flash', 600, 80, 448);
      expect(hit).toBeLessThan(miss);
    });

    it('bills cached tokens at the full price when the model has no cached price', () => {
      expect(calculateCostUsd('gpt-4o-mini', 1000, 0, 800)).toBeCloseTo(calculateCostUsd('gpt-4o-mini', 1000, 0, 0), 12);
    });

    it('ignores impossible cache counts (more cached than sent, or negative)', () => {
      expect(calculateCostUsd('inclusionai/ling-3.0-flash', 100, 0, 500)).toBeCloseTo(calculateCostUsd('inclusionai/ling-3.0-flash', 100, 0, 100), 12);
      expect(calculateCostUsd('inclusionai/ling-3.0-flash', 100, 0, -5)).toBeCloseTo(calculateCostUsd('inclusionai/ling-3.0-flash', 100, 0, 0), 12);
    });
  });
});
