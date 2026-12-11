/**
 * Hedging building blocks (timeout plan Step 2, utils/ai-hedge.ts): the "slow" threshold, the budget,
 * the race and the stream. Fake timers and fake attempts; no network.
 */

jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

import {
  hedgeBudget,
  hedgedStream,
  hedgeLengthBucket,
  latencyKey,
  latencyStats,
  LATENCY_WINDOW,
  percentile,
  raceHedged,
  type HedgeConfig,
} from '../../src/utils/ai-hedge';

const cfg = (over: Partial<HedgeConfig> = {}): HedgeConfig => ({
  enabled: true,
  floorMs: 2_500,
  defaultMs: 6_000, // not the shipped default (4,000): the numbers below read easier
  minSamples: 20,
  budgetRatio: 0.1,
  budgetBurst: 3,
  minRemainingMs: 3_000,
  ...over,
});

/** An attempt that answers `value` (or fails with `error`) after `ms`, and rejects at once on abort. */
function fakeAttempt(ms: number, value: string | Error, seen?: { aborted: boolean }) {
  return (ctl: AbortController): Promise<string> =>
    new Promise((resolve, reject) => {
      const t = setTimeout(() => (value instanceof Error ? reject(value) : resolve(value)), ms);
      ctl.signal.addEventListener('abort', () => {
        clearTimeout(t);
        if (seen) seen.aborted = true;
        reject(new Error('aborted'));
      });
    });
}

beforeEach(() => {
  latencyStats._clearForTests();
  hedgeBudget._resetForTests();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('threshold: rolling p90 with a floor and a default', () => {
  it('percentile by nearest rank', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100
    expect(percentile(values, 0.9)).toBe(90);
    expect(percentile([5], 0.9)).toBe(5);
    expect(percentile([], 0.9)).toBe(0);
  });

  it('uses the default until enough answers were seen, then the p90', () => {
    const key = latencyKey('grammar', 'm', 40);
    for (let i = 0; i < 19; i++) latencyStats.record(key, 3_000 + i * 100);
    expect(latencyStats.threshold(key, cfg())).toBe(6_000);
    latencyStats.record(key, 4_900); // 20th answer: 3000..4800 + 4900
    expect(latencyStats.threshold(key, cfg())).toBe(4_700);
  });

  it('never goes below the floor', () => {
    const key = latencyKey('grammar', 'fast', 40);
    for (let i = 0; i < 50; i++) latencyStats.record(key, 400);
    expect(latencyStats.threshold(key, cfg())).toBe(2_500);
    expect(latencyStats.threshold(key, cfg({ floorMs: 1_000 }))).toBe(1_000);
  });

  it('the default is also floored', () => {
    expect(latencyStats.threshold('nothing-yet', cfg({ defaultMs: 1_000 }))).toBe(2_500);
  });

  it('keeps a bounded window: old answers roll out', () => {
    const key = latencyKey('tone', 'm', 40);
    for (let i = 0; i < LATENCY_WINDOW; i++) latencyStats.record(key, 10_000);
    expect(latencyStats.threshold(key, cfg())).toBe(10_000);
    for (let i = 0; i < LATENCY_WINDOW; i++) latencyStats.record(key, 3_000);
    expect(latencyStats._samplesForTests(key)).toHaveLength(LATENCY_WINDOW);
    expect(latencyStats.threshold(key, cfg())).toBe(3_000);
  });

  it('is capped at 60% of the first attempt\'s time limit, but not below the floor', () => {
    const key = latencyKey('grammar', 'slow', 1_000);
    for (let i = 0; i < 30; i++) latencyStats.record(key, 9_000);
    expect(latencyStats.thresholdFor(key, 7_200, cfg())).toBe(4_320); // long text: 18 s budget x 0.4
    expect(latencyStats.thresholdFor(key, 4_000, cfg())).toBe(2_500); // 2,400 is under the floor
    expect(latencyStats.thresholdFor('fresh', 10_000, cfg())).toBe(6_000); // the default, under the cap
  });

  it('ignores impossible durations', () => {
    latencyStats.record('k', -1);
    latencyStats.record('k', Number.NaN);
    expect(latencyStats._samplesForTests('k')).toEqual([]);
  });

  it('keys by task, model and length bucket', () => {
    expect(hedgeLengthBucket(100)).toBe('short');
    expect(hedgeLengthBucket(101)).toBe('medium');
    expect(hedgeLengthBucket(1_500)).toBe('long');
    expect(hedgeLengthBucket(1_501)).toBe('xlong');
    expect(latencyKey('grammar', 'a/b', 2_000)).toBe('grammar|a/b|xlong');
    expect(latencyKey(undefined, 'a/b', 10)).toBe('default|a/b|short');
  });
});

describe('budget: at most ratio x requests (+ a small burst)', () => {
  it('starts with the burst, then refills by the ratio per request', () => {
    const c = cfg({ budgetRatio: 0.1, budgetBurst: 3 });
    expect([hedgeBudget.tryTake(c), hedgeBudget.tryTake(c), hedgeBudget.tryTake(c)]).toEqual([true, true, true]);
    expect(hedgeBudget.tryTake(c)).toBe(false);
    for (let i = 0; i < 9; i++) hedgeBudget.noteRequest(c);
    expect(hedgeBudget.tryTake(c)).toBe(false); // 0.9 of a token
    hedgeBudget.noteRequest(c);
    expect(hedgeBudget.tryTake(c)).toBe(true);
  });

  it('in an outage, 1,000 slow requests start at most burst + 10% hedges', () => {
    const c = cfg({ budgetRatio: 0.1, budgetBurst: 3 });
    let hedges = 0;
    for (let i = 0; i < 1_000; i++) {
      hedgeBudget.noteRequest(c);
      if (hedgeBudget.tryTake(c)) hedges++;
    }
    expect(hedges).toBeLessThanOrEqual(3 + 100);
    expect(hedges).toBeGreaterThanOrEqual(100);
  });

  it('ratio 0 and burst 0 never hedge', () => {
    const c = cfg({ budgetRatio: 0, budgetBurst: 0 });
    for (let i = 0; i < 100; i++) hedgeBudget.noteRequest(c);
    expect(hedgeBudget.tryTake(c)).toBe(false);
  });

  it('the bucket never holds more than the burst', () => {
    const c = cfg({ budgetRatio: 1, budgetBurst: 2 });
    for (let i = 0; i < 50; i++) hedgeBudget.noteRequest(c);
    expect(hedgeBudget._tokensForTests()).toBe(2);
  });
});

describe('raceHedged', () => {
  beforeEach(() => jest.useFakeTimers());

  it('a first attempt that answers before the threshold: no hedge', async () => {
    const second = jest.fn(fakeAttempt(100, 'second'));
    const mayHedge = jest.fn(() => true);
    const p = raceHedged({ first: fakeAttempt(1_000, 'first'), second, thresholdMs: 2_500, mayHedge });
    await jest.advanceTimersByTimeAsync(1_000);
    const r = await p;
    expect(r).toMatchObject({ winner: 'first', value: 'first', hedgeFired: false, first: { ok: true, ms: 1_000 } });
    expect(r.second).toBeUndefined();
    await jest.advanceTimersByTimeAsync(5_000);
    expect(second).not.toHaveBeenCalled();
    expect(mayHedge).not.toHaveBeenCalled();
  });

  it('fires only after the threshold, and the hedge that answers first wins; the first is aborted', async () => {
    const firstSeen = { aborted: false };
    const second = jest.fn(fakeAttempt(500, 'second'));
    const p = raceHedged({ first: fakeAttempt(10_000, 'first', firstSeen), second, thresholdMs: 2_500, mayHedge: () => true });
    await jest.advanceTimersByTimeAsync(2_499);
    expect(second).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(second).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(500);
    const r = await p;
    expect(r).toMatchObject({ winner: 'second', value: 'second', hedgeFired: true, second: { ok: true, ms: 500 } });
    expect(r.first).toMatchObject({ ok: false, aborted: true, ms: 3_000 });
    expect(firstSeen.aborted).toBe(true);
  });

  it('the first attempt still wins if it answers before the hedge; the hedge is aborted', async () => {
    const secondSeen = { aborted: false };
    const p = raceHedged({ first: fakeAttempt(3_000, 'first'), second: fakeAttempt(5_000, 'second', secondSeen), thresholdMs: 2_500, mayHedge: () => true });
    await jest.advanceTimersByTimeAsync(3_000);
    const r = await p;
    expect(r).toMatchObject({ winner: 'first', value: 'first', hedgeFired: true, second: { ok: false, aborted: true } });
    expect(secondSeen.aborted).toBe(true);
  });

  it('no hedge when mayHedge says no (budget, time left)', async () => {
    const second = jest.fn(fakeAttempt(100, 'second'));
    const p = raceHedged({ first: fakeAttempt(4_000, 'first'), second, thresholdMs: 2_500, mayHedge: () => false });
    await jest.advanceTimersByTimeAsync(4_000);
    expect(await p).toMatchObject({ winner: 'first', hedgeFired: false });
    expect(second).not.toHaveBeenCalled();
  });

  it('a first attempt that fails before the threshold ends the race at once (the chain falls back as before)', async () => {
    const second = jest.fn(fakeAttempt(100, 'second'));
    const p = raceHedged({ first: fakeAttempt(500, new Error('503')), second, thresholdMs: 2_500, mayHedge: () => true });
    await jest.advanceTimersByTimeAsync(500);
    const r = await p;
    expect(r).toMatchObject({ winner: null, hedgeFired: false, first: { ok: false, aborted: false } });
    await jest.advanceTimersByTimeAsync(5_000);
    expect(second).not.toHaveBeenCalled();
  });

  it('one failure after the hedge started: the other attempt still answers', async () => {
    const p = raceHedged({ first: fakeAttempt(3_000, new Error('502')), second: fakeAttempt(2_000, 'second'), thresholdMs: 2_500, mayHedge: () => true });
    await jest.advanceTimersByTimeAsync(4_500);
    const r = await p;
    expect(r).toMatchObject({ winner: 'second', value: 'second', first: { ok: false, aborted: false } });
  });

  it('both fail: winner null with both errors', async () => {
    const p = raceHedged({ first: fakeAttempt(3_000, new Error('a')), second: fakeAttempt(1_000, new Error('b')), thresholdMs: 2_500, mayHedge: () => true });
    await jest.advanceTimersByTimeAsync(3_500);
    const r = await p;
    expect(r.winner).toBeNull();
    expect(r.hedgeFired).toBe(true);
    expect((r.first as { error: Error }).error.message).toBe('a');
    expect((r.second as { error: Error }).error.message).toBe('b');
  });
});

describe('hedgedStream: decided before the first chunk, never two streams to the client', () => {
  beforeEach(() => jest.useFakeTimers());

  /** A stream that waits `firstMs` for its first chunk, then yields the rest at once; stops on abort. */
  function fakeStream(name: string, firstMs: number, chunks: string[], seen: { started: boolean; aborted: boolean }) {
    return (signal: AbortSignal): AsyncIterable<string> => {
      seen.started = true;
      signal.addEventListener('abort', () => { seen.aborted = true; });
      return (async function* () {
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, firstMs);
          signal.addEventListener('abort', () => { clearTimeout(t); reject(new Error(`${name} aborted`)); });
        });
        for (const c of chunks) yield c;
      })();
    };
  }

  async function collect(it: AsyncIterable<string>): Promise<string[]> {
    const out: string[] = [];
    for await (const c of it) out.push(c);
    return out;
  }

  it('a first chunk before the threshold: the first stream runs alone to the end, no hedge ever', async () => {
    const a = { started: false, aborted: false };
    const b = { started: false, aborted: false };
    const mayHedge = jest.fn(() => true);
    const decided = jest.fn();
    const p = collect(hedgedStream({
      first: fakeStream('a', 1_000, ['a1', 'a2', 'a3'], a),
      second: fakeStream('b', 10, ['b1'], b),
      thresholdMs: 2_500,
      mayHedge,
      onDecided: decided,
    }));
    await jest.advanceTimersByTimeAsync(10_000);
    expect(await p).toEqual(['a1', 'a2', 'a3']);
    expect(b.started).toBe(false);
    expect(mayHedge).not.toHaveBeenCalled();
    expect(decided).toHaveBeenCalledWith({ winner: 'first', hedgeFired: false, firstChunkMs: 1_000 });
  });

  it('no first chunk by the threshold: the hedge starts; the first to send a chunk is passed on, the other aborted', async () => {
    const a = { started: false, aborted: false };
    const b = { started: false, aborted: false };
    const decided = jest.fn();
    const p = collect(hedgedStream({
      first: fakeStream('a', 10_000, ['a1'], a),
      second: fakeStream('b', 500, ['b1', 'b2'], b),
      thresholdMs: 2_500,
      mayHedge: () => true,
      onDecided: decided,
    }));
    await jest.advanceTimersByTimeAsync(3_000);
    expect(await p).toEqual(['b1', 'b2']);
    expect(a.aborted).toBe(true);
    expect(decided).toHaveBeenCalledWith(expect.objectContaining({ winner: 'second', hedgeFired: true }));
  });

  it('budget says no: one stream only', async () => {
    const a = { started: false, aborted: false };
    const b = { started: false, aborted: false };
    const p = collect(hedgedStream({
      first: fakeStream('a', 4_000, ['a1'], a),
      second: fakeStream('b', 10, ['b1'], b),
      thresholdMs: 2_500,
      mayHedge: () => false,
    }));
    await jest.advanceTimersByTimeAsync(5_000);
    expect(await p).toEqual(['a1']);
    expect(b.started).toBe(false);
  });

  it('a consumer that stops early aborts the chosen stream (no provider stream left running)', async () => {
    const a = { started: false, aborted: false };
    const b = { started: false, aborted: false };
    const gen = hedgedStream({
      first: fakeStream('a', 100, ['a1', 'a2', 'a3'], a),
      second: fakeStream('b', 10, ['b1'], b),
      thresholdMs: 2_500,
      mayHedge: () => true,
    });
    const p = (async () => {
      for await (const c of gen) {
        expect(c).toBe('a1');
        break;
      }
    })();
    await jest.advanceTimersByTimeAsync(200);
    await p;
    expect(a.aborted).toBe(true);
    expect(b.started).toBe(false);
  });

  it('a stream read to the end is not aborted', async () => {
    const a = { started: false, aborted: false };
    const p = collect(hedgedStream({
      first: fakeStream('a', 100, ['a1', 'a2'], a),
      second: fakeStream('b', 10, ['b1'], { started: false, aborted: false }),
      thresholdMs: 2_500,
      mayHedge: () => true,
    }));
    await jest.advanceTimersByTimeAsync(200);
    expect(await p).toEqual(['a1', 'a2']);
    expect(a.aborted).toBe(false);
  });
});
