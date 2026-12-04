/**
 * The Harper pool's queue (src/utils/basic-check/harper-pool.ts) with fake workers: order, priority,
 * refusing when full or after the wait limit, timeouts, crashes and load failures. The real worker
 * is tested in quick.harper.test.ts.
 */
import { HarperBusyError, HarperPool, toLintLike, type PlainLint, type WorkerLike, type WorkerMessage } from '../../src/utils/basic-check/harper-pool';

jest.mock('../../src/utils/logger', () => ({ __esModule: true, default: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() } }));

class FakeWorker implements WorkerLike {
  sent: { id: number; text: string }[] = [];
  terminated = false;
  private handlers: Record<string, ((x: never) => void)[]> = {};
  postMessage(msg: unknown): void {
    this.sent.push(msg as { id: number; text: string });
  }
  on(event: string, fn: (x: never) => void): this {
    (this.handlers[event] ??= []).push(fn);
    return this;
  }
  terminate(): void {
    this.terminated = true;
  }
  emit(event: 'message', msg: WorkerMessage): void;
  emit(event: 'error', err: Error): void;
  emit(event: 'exit', code: number): void;
  emit(event: string, x: unknown): void {
    for (const fn of this.handlers[event] ?? []) fn(x as never);
  }
  ready(): void {
    this.emit('message', { ready: true });
  }
  /** Answers the oldest unanswered text with one lint naming it. */
  answer(): void {
    const m = this.sent.shift()!;
    this.emit('message', { id: m.id, lints: [lint(m.text)] });
  }
}

function lint(text: string): PlainLint {
  return { kind: 'Grammar', start: 0, end: text.length, message: text, suggestions: [{ kind: 0, text: text.toUpperCase() }] };
}

function setup(opts: Partial<ConstructorParameters<typeof HarperPool>[0]> = {}) {
  const workers: FakeWorker[] = [];
  const pool = new HarperPool({
    workers: 1,
    maxWaitMs: 1000,
    queueMax: 10,
    lintTimeoutMs: 5000,
    retryLoadMs: 30_000,
    spawn: () => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    },
    ...opts,
  });
  return { pool, workers };
}

const flush = () => new Promise((r) => setImmediate(r));

afterEach(() => jest.useRealTimers());

describe('HarperPool', () => {
  it('starts one worker on the first lint and answers texts one at a time, in order', async () => {
    const { pool, workers } = setup();
    const a = pool.lint('a');
    const b = pool.lint('b');
    expect(workers).toHaveLength(1);
    const w = workers[0]!;
    expect(w.sent).toEqual([]); // not ready yet
    w.ready();
    expect(w.sent.map((m) => m.text)).toEqual(['a']); // one at a time
    w.answer();
    expect((await a)[0]!.message).toBe('a');
    expect(w.sent.map((m) => m.text)).toEqual(['b']);
    w.answer();
    expect((await b)[0]!.message).toBe('b');
    expect(pool.stats()).toMatchObject({ workers: 1, ready: 1, running: 0, queued: 0 });
  });

  it('runs every waiting high-priority text before a low one (rules-vs-AI waits for users)', async () => {
    const { pool, workers } = setup();
    const order: string[] = [];
    const done = [pool.lint('low1', 'low'), pool.lint('high1'), pool.lint('low2', 'low'), pool.lint('high2')].map((p) => p.then((l) => order.push(l[0]!.message)));
    const w = workers[0]!;
    w.ready();
    for (let i = 0; i < 4; i++) w.answer();
    await Promise.all(done);
    expect(order).toEqual(['high1', 'high2', 'low1', 'low2']);
  });

  it('refuses at once when the queue is full (HarperBusyError), never waits', async () => {
    const { pool, workers } = setup({ queueMax: 2 });
    const kept = [pool.lint('1'), pool.lint('2')];
    await expect(pool.lint('3')).rejects.toBeInstanceOf(HarperBusyError);
    expect(pool.stats().shed).toBe(1);
    workers[0]!.ready();
    workers[0]!.answer();
    workers[0]!.answer();
    await Promise.all(kept);
  });

  it('refuses a text that waited longer than maxWaitMs once a worker is ready', async () => {
    jest.useFakeTimers();
    const { pool, workers } = setup({ maxWaitMs: 1000 });
    expect(workers).toHaveLength(0); // nothing starts before the first lint
    const first = pool.lint('slow');
    const second = pool.lint('waits');
    const secondResult = second.catch((e) => e);
    workers[0]!.ready(); // 'slow' starts, 'waits' queues with a 1 s limit
    jest.advanceTimersByTime(999);
    expect(pool.stats().queued).toBe(1);
    jest.advanceTimersByTime(2);
    expect(await secondResult).toBeInstanceOf(HarperBusyError);
    workers[0]!.answer();
    await first;
  });

  it('does not count the load time against the wait limit', async () => {
    jest.useFakeTimers();
    const { pool, workers } = setup({ maxWaitMs: 1000 });
    const a = pool.lint('a');
    jest.advanceTimersByTime(5000); // Harper still loading
    workers[0]!.ready();
    workers[0]!.answer();
    expect((await a)[0]!.message).toBe('a');
  });

  it('a lint past lintTimeoutMs fails, its worker is stopped, and a new one takes the next text', async () => {
    jest.useFakeTimers();
    const { pool, workers } = setup({ lintTimeoutMs: 5000, maxWaitMs: 60_000 });
    const stuck = pool.lint('stuck').catch((e) => e);
    const next = pool.lint('next');
    workers[0]!.ready();
    jest.advanceTimersByTime(5001);
    expect(((await stuck) as Error).message).toMatch(/timed out/);
    expect(workers[0]!.terminated).toBe(true);
    expect(workers).toHaveLength(2);
    workers[1]!.ready();
    workers[1]!.answer();
    expect((await next)[0]!.message).toBe('next');
  });

  it('a crashed worker fails its text and is replaced when texts are waiting', async () => {
    const { pool, workers } = setup();
    const a = pool.lint('a').catch((e) => e);
    const b = pool.lint('b');
    workers[0]!.ready();
    workers[0]!.emit('exit', 1);
    expect(((await a) as Error).message).toMatch(/exited/);
    expect(workers).toHaveLength(2);
    workers[1]!.ready();
    workers[1]!.answer();
    expect((await b)[0]!.message).toBe('b');
  });

  it('if Harper cannot load: waiting texts fail, new ones fail at once until retryLoadMs, then it loads again', async () => {
    jest.useFakeTimers();
    const { pool, workers } = setup({ retryLoadMs: 30_000 });
    const a = pool.lint('a').catch((e) => e);
    workers[0]!.emit('message', { loadError: 'no wasm' });
    expect(((await a) as Error).message).toMatch(/could not load/);
    await expect(pool.lint('b')).rejects.toThrow(/could not load/);
    expect(workers).toHaveLength(1); // no new worker while cooling down
    jest.advanceTimersByTime(30_001);
    const c = pool.lint('c');
    expect(workers).toHaveLength(2);
    workers[1]!.ready();
    workers[1]!.answer();
    expect((await c)[0]!.message).toBe('c');
  });

  // Regression (2026-12-04): a worker that died while loading was started again at once, in a loop.
  it('a worker that exits before it is ready counts as a load failure, not a restart loop', async () => {
    const { pool, workers } = setup();
    const a = pool.lint('a').catch((e) => e);
    workers[0]!.emit('exit', 1);
    expect(((await a) as Error).message).toMatch(/could not load/);
    expect(workers).toHaveLength(1);
    await expect(pool.lint('b')).rejects.toThrow(/could not load/);
    expect(workers).toHaveLength(1);
  });

  it('spreads texts over several workers', async () => {
    const { pool, workers } = setup({ workers: 2 });
    const all = [pool.lint('a'), pool.lint('b'), pool.lint('c')];
    expect(workers).toHaveLength(2);
    workers[0]!.ready();
    workers[1]!.ready();
    expect(workers[0]!.sent.map((m) => m.text)).toEqual(['a']);
    expect(workers[1]!.sent.map((m) => m.text)).toEqual(['b']);
    workers[1]!.answer();
    expect(workers[1]!.sent.map((m) => m.text)).toEqual(['c']);
    workers[0]!.answer();
    workers[1]!.answer();
    expect((await Promise.all(all)).map((l) => l[0]!.message)).toEqual(['a', 'b', 'c']);
  });

  it('linter() gives harper-lints.ts LintLike objects with the same fields', async () => {
    const { pool, workers } = setup();
    const p = pool.linter('high').lint('xy');
    workers[0]!.ready();
    workers[0]!.answer();
    const [l] = await p;
    expect(l!.lint_kind()).toBe('Grammar');
    expect(l!.span()).toEqual({ start: 0, end: 2 });
    expect(l!.message()).toBe('xy');
    expect(l!.suggestions().map((s) => [s.kind(), s.get_replacement_text()])).toEqual([[0, 'XY']]);
    await flush();
  });

  it('toLintLike keeps every suggestion', () => {
    const l = toLintLike({ kind: 'Spelling', start: 1, end: 3, message: 'm', suggestions: [{ kind: 0, text: 'a' }, { kind: 1, text: '' }] });
    expect(l.suggestions().map((s) => s.kind())).toEqual([0, 1]);
  });
});
