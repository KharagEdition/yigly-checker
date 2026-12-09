/**
 * Harper off the main thread, with a short queue (2026-12-04).
 *
 * Why: Harper's lint is synchronous WebAssembly. On the main thread every check blocked the whole
 * server: in a burst of 1000 checks (Alpine, Node 22) the last one waited 9.7 s, and 100 texts of
 * 5000 junk words took 53 s, during which no other request (AI checks, sign-in, health) was answered.
 *
 * Now each lint runs in a worker thread (harper-worker.ts; HARPER_WORKERS of them, each with its own
 * copy of Harper, about 250-300 MB on Alpine, so 1 on a 1 GB dyno) and the main thread stays free. A
 * text waits in the queue at most HARPER_MAX_WAIT_MS (default 1000) and at most HARPER_QUEUE_MAX texts
 * wait; past either it is refused at once with HarperBusyError, so the caller can say "try again"
 * instead of making the user wait. A lint running longer than HARPER_LINT_TIMEOUT_MS (default 5000;
 * the worst measured is about 0.5 s) stops its worker, which is started again.
 *
 * Two priorities: 'high' (a user waits: /v1/grammar/quick, the rules answer when the AI is down or
 * over fair use) runs before 'low' (the rules-vs-AI comparison, analytics only).
 *
 * The first worker starts on the first lint, or at server start (warm(), while QUICK_ENGLISH_ENABLED);
 * texts that arrive while it loads wait for it (the wait limit starts once a worker is ready). If
 * Harper cannot load, every waiting text fails and lints fail at once for RETRY_LOAD_MS, then a load
 * is tried again.
 */
import { Worker } from 'worker_threads';
import path from 'path';
import logger from '../logger';
import type { LintLike, Linter } from './harper-lints';

/** One Harper lint as plain data (the worker cannot send harper.js objects). */
export interface PlainLint {
  kind: string;
  start: number;
  end: number;
  message: string;
  suggestions: { kind: number; text: string }[];
}

/** The queue is full or the text waited too long: nothing was read. Ask again later. */
export class HarperBusyError extends Error {
  constructor(message = 'Harper is busy') {
    super(message);
    this.name = 'HarperBusyError';
  }
}

export type HarperPriority = 'high' | 'low';

/** What the pool needs of a worker (worker_threads.Worker; tests pass a fake). */
export interface WorkerLike {
  postMessage(msg: unknown): void;
  on(event: 'message', fn: (msg: WorkerMessage) => void): unknown;
  on(event: 'error', fn: (err: Error) => void): unknown;
  on(event: 'exit', fn: (code: number) => void): unknown;
  terminate(): unknown;
  unref?(): void;
}

export type WorkerMessage =
  | { ready: true }
  | { loadError: string }
  | { id: number; lints: PlainLint[] }
  | { id: number; error: string };

export interface HarperPoolOptions {
  workers: number;
  maxWaitMs: number;
  queueMax: number;
  lintTimeoutMs: number;
  /** How long lints fail at once after Harper could not load. */
  retryLoadMs?: number;
  /** Longest a worker may take to load Harper. */
  loadTimeoutMs?: number;
  spawn?: () => WorkerLike;
}

interface Job {
  id: number;
  text: string;
  resolve: (lints: PlainLint[]) => void;
  reject: (err: Error) => void;
  timer?: NodeJS.Timeout;
}

interface Slot {
  worker: WorkerLike;
  ready: boolean;
  job: Job | null;
  timer?: NodeJS.Timeout;
  dead: boolean;
}

const SHED_LOG_EVERY_MS = 30_000;

/** The worker file next to this one: compiled .js in production, .ts through ts-node in tests and dev. */
export function spawnHarperWorker(): WorkerLike {
  const file = path.join(__dirname, `harper-worker${path.extname(__filename)}`);
  if (file.endsWith('.ts')) {
    const tsNode = require.resolve('ts-node');
    return new Worker(`require(${JSON.stringify(tsNode)}).register({ transpileOnly: true }); require(${JSON.stringify(file)});`, { eval: true });
  }
  return new Worker(file);
}

/** A plain lint read through harper-lints.ts's LintLike (toCorrections, spellingIssues). */
export function toLintLike(p: PlainLint): LintLike {
  return {
    lint_kind: () => p.kind,
    span: () => ({ start: p.start, end: p.end }),
    message: () => p.message,
    suggestions: () => p.suggestions.map((s) => ({ kind: () => s.kind, get_replacement_text: () => s.text })),
  };
}

export class HarperPool {
  private readonly slots: Slot[] = [];
  private readonly high: Job[] = [];
  private readonly low: Job[] = [];
  private nextId = 1;
  private loadFailedUntil = 0;
  private shed = 0;
  private lastShedLog = 0;
  private readonly spawn: () => WorkerLike;

  constructor(private readonly opts: HarperPoolOptions) {
    this.spawn = opts.spawn ?? spawnHarperWorker;
  }

  /** A Linter (harper-lints.ts) whose lints run in this pool at `priority`. */
  linter(priority: HarperPriority = 'high'): Linter {
    return { lint: async (text: string) => (await this.lint(text, priority)).map(toLintLike) };
  }

  /** Starts the workers now, so the first check does not wait for Harper to load. */
  warm(): void {
    this.fill();
  }

  /** Counts for logs and tests (never text). */
  stats(): { workers: number; ready: number; running: number; queued: number; shed: number } {
    return {
      workers: this.slots.length,
      ready: this.slots.filter((s) => s.ready).length,
      running: this.slots.filter((s) => s.job).length,
      queued: this.high.length + this.low.length,
      shed: this.shed,
    };
  }

  lint(text: string, priority: HarperPriority = 'high'): Promise<PlainLint[]> {
    if (Date.now() < this.loadFailedUntil) return Promise.reject(new Error('Harper could not load'));
    if (this.high.length + this.low.length >= this.opts.queueMax) return Promise.reject(this.busy('queue full'));
    return new Promise<PlainLint[]>((resolve, reject) => {
      const job: Job = { id: this.nextId++, text, resolve, reject };
      (priority === 'high' ? this.high : this.low).push(job);
      if (this.slots.some((s) => s.ready)) this.arm(job);
      this.fill();
      this.pump();
    });
  }

  /** Stops every worker; waiting texts fail. */
  close(): void {
    for (const s of [...this.slots]) this.drop(s, new Error('Harper pool closed'));
    for (const j of this.takeAll()) j.reject(new Error('Harper pool closed'));
  }

  private busy(why: string): HarperBusyError {
    this.shed++;
    const now = Date.now();
    if (now - this.lastShedLog >= SHED_LOG_EVERY_MS) {
      this.lastShedLog = now;
      logger.warn('Harper busy: texts refused', { why, shed_total: this.shed, ...this.stats() });
    }
    return new HarperBusyError(`Harper is busy (${why})`);
  }

  /** The wait limit of a queued text, from now. */
  private arm(job: Job): void {
    if (job.timer) return;
    job.timer = setTimeout(() => {
      for (const q of [this.high, this.low]) {
        const i = q.indexOf(job);
        if (i >= 0) {
          q.splice(i, 1);
          job.reject(this.busy('waited too long'));
        }
      }
    }, this.opts.maxWaitMs);
    job.timer.unref?.();
  }

  private takeAll(): Job[] {
    const all = [...this.high.splice(0), ...this.low.splice(0)];
    for (const j of all) clearTimeout(j.timer);
    return all;
  }

  /** Starts workers up to HARPER_WORKERS (none while a failed load is cooling down). */
  private fill(): void {
    if (Date.now() < this.loadFailedUntil) return;
    while (this.slots.length < Math.max(1, this.opts.workers)) this.start();
  }

  private start(): void {
    const worker = this.spawn();
    worker.unref?.();
    const slot: Slot = { worker, ready: false, job: null, dead: false };
    this.slots.push(slot);
    slot.timer = setTimeout(() => this.loadFailed(slot, 'load timed out'), this.opts.loadTimeoutMs ?? 60_000);
    slot.timer.unref?.();
    worker.on('message', (msg) => this.onMessage(slot, msg));
    worker.on('error', (err) => this.onGone(slot, err));
    worker.on('exit', (code) => this.onGone(slot, new Error(`Harper worker exited (${code})`)));
  }

  private onMessage(slot: Slot, msg: WorkerMessage): void {
    if (slot.dead) return;
    if ('ready' in msg) {
      clearTimeout(slot.timer);
      slot.ready = true;
      for (const j of [...this.high, ...this.low]) this.arm(j);
      this.pump();
      return;
    }
    if ('loadError' in msg) return this.loadFailed(slot, msg.loadError);
    const job = slot.job;
    if (!job || job.id !== msg.id) return;
    clearTimeout(slot.timer);
    slot.job = null;
    if ('lints' in msg) job.resolve(msg.lints);
    else job.reject(new Error(msg.error));
    this.pump();
  }

  private loadFailed(slot: Slot, why: string): void {
    if (slot.dead) return;
    logger.warn('Harper could not load in its worker', { err: why });
    this.drop(slot, new Error(`Harper could not load: ${why}`));
    if (this.slots.some((s) => s.ready)) return; // the other workers carry on
    this.loadFailedUntil = Date.now() + (this.opts.retryLoadMs ?? 30_000);
    for (const s of [...this.slots]) this.drop(s, new Error(`Harper could not load: ${why}`));
    for (const j of this.takeAll()) j.reject(new Error(`Harper could not load: ${why}`));
  }

  /** A worker crashed or exited: its text fails, and a new worker starts if texts are waiting. */
  private onGone(slot: Slot, err: Error): void {
    if (slot.dead) return;
    // Gone before it was ready: a load failure (cool down), never a restart loop.
    if (!slot.ready) return this.loadFailed(slot, err.message);
    logger.warn('Harper worker stopped', { err: err.message });
    this.drop(slot, err);
    if (this.high.length + this.low.length) this.fill();
  }

  private drop(slot: Slot, err: Error): void {
    slot.dead = true;
    clearTimeout(slot.timer);
    const i = this.slots.indexOf(slot);
    if (i >= 0) this.slots.splice(i, 1);
    if (slot.job) slot.job.reject(err);
    slot.job = null;
    try {
      void slot.worker.terminate();
    } catch {
      /* already gone */
    }
  }

  /** Gives each free, ready worker the next text: 'high' first. */
  private pump(): void {
    for (const slot of this.slots) {
      if (!slot.ready || slot.job || slot.dead) continue;
      const job = this.high.shift() ?? this.low.shift();
      if (!job) return;
      clearTimeout(job.timer);
      slot.job = job;
      slot.timer = setTimeout(() => {
        logger.warn('Harper lint timed out: restarting its worker', { chars: job.text.length });
        this.drop(slot, new Error('Harper lint timed out'));
        this.fill();
      }, this.opts.lintTimeoutMs);
      slot.timer.unref?.();
      slot.worker.postMessage({ id: job.id, text: job.text });
    }
  }
}

function int(value: string | undefined, fallback: number): number {
  const n = parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** The pool's settings from the environment (env.ts HARPER_*). */
export function poolOptionsFromEnv(e: {
  HARPER_WORKERS?: string;
  HARPER_MAX_WAIT_MS?: string;
  HARPER_QUEUE_MAX?: string;
  HARPER_LINT_TIMEOUT_MS?: string;
}): HarperPoolOptions {
  return {
    workers: int(e.HARPER_WORKERS, 1),
    maxWaitMs: int(e.HARPER_MAX_WAIT_MS, 1000),
    queueMax: int(e.HARPER_QUEUE_MAX, 200),
    lintTimeoutMs: int(e.HARPER_LINT_TIMEOUT_MS, 5000),
  };
}
