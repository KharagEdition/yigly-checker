/**
 * The real Harper in a real Node process, loaded the way the server loads it (harper-node.ts: an ES
 * module from CommonJS through a real dynamic import). Jest cannot load ES modules itself, so the
 * check runs in a child `node` with ts-node. No network: the WebAssembly is read from node_modules.
 */

import { execFileSync } from 'child_process';
import { resolve } from 'path';

const backend = resolve(__dirname, '../..');

const SCRIPT = `
require('ts-node').register({ transpileOnly: true });
const { harperLinter } = require('./src/utils/basic-check/harper-node');
const { spellingIssues, toCorrections } = require('./src/utils/basic-check/harper-lints');
(async () => {
  const t0 = Date.now();
  const linter = await harperLinter()();
  const loadMs = Date.now() - t0;
  const text = 'This is a example of it. I like it very much.';
  const t1 = Date.now();
  const fixes = toCorrections(text, await linter.lint(text));
  const lintMs = Date.now() - t1;
  const names = toCorrections('I met Tenzin in Dharamsala.', await linter.lint('I met Tenzin in Dharamsala.'));
  const emojiText = '😀😀 He is more better.';
  const emoji = toCorrections(emojiText, await linter.lint(emojiText));
  const capsText = 'i think so.';
  const caps = toCorrections(capsText, await linter.lint(capsText));
  const spellText = 'I realy like it.';
  const spelling = spellingIssues(spellText, await linter.lint(spellText));
  process.stdout.write(JSON.stringify({ loadMs, lintMs, fixes, names, emoji, caps, spelling, rssMb: Math.round(process.memoryUsage().rss / 1e6), heapMb: Math.round(process.memoryUsage().heapUsed / 1e6) }));
})().catch((e) => { process.stderr.write(String(e && e.stack || e)); process.exit(1); });
`;

// The server's way since 2026-12-04: Harper in a worker thread (harper-pool.ts). Same answers as the
// direct path, and the main thread stays free while it lints: a burst of slow texts (5000 characters
// of junk words, the slowest kind measured) must not hold up a timer on the main thread.
const POOL_SCRIPT = `
require('ts-node').register({ transpileOnly: true });
const { HarperPool } = require('./src/utils/basic-check/harper-pool');
const { toCorrections } = require('./src/utils/basic-check/harper-lints');
(async () => {
  const pool = new HarperPool({ workers: 1, maxWaitMs: 60000, queueMax: 200, lintTimeoutMs: 30000 });
  const linter = pool.linter('high');
  const t0 = Date.now();
  const text = 'This is a example of it. I like it very much.';
  const fixes = toCorrections(text, await linter.lint(text));
  const loadMs = Date.now() - t0;
  const emojiText = '😀😀 He is more better.';
  const emoji = toCorrections(emojiText, await linter.lint(emojiText));
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const junk = () => { let s = ''; while (s.length < 5000) { let w = ''; const n = 3 + Math.floor(rnd() * 8); for (let i = 0; i < n; i++) w += 'abcdefghijklmnopqrstuvwxyz'[Math.floor(rnd() * 26)]; s += w + ' '; } return s.slice(0, 5000); };
  let maxGap = 0;
  let last = Date.now();
  const tick = setInterval(() => { const now = Date.now(); maxGap = Math.max(maxGap, now - last); last = now; }, 10);
  const t1 = Date.now();
  await Promise.all(Array.from({ length: 4 }, () => linter.lint(junk())));
  const burstMs = Date.now() - t1;
  clearInterval(tick);
  const busy = new HarperPool({ workers: 1, maxWaitMs: 60000, queueMax: 2, lintTimeoutMs: 30000 });
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => busy.lint('He go home.')));
  const refused = results.filter((r) => r.status === 'rejected' && r.reason.name === 'HarperBusyError').length;
  pool.close();
  busy.close();
  process.stdout.write(JSON.stringify({ loadMs, fixes, emoji, burstMs, maxGap, refused, mainRssMb: Math.round(process.memoryUsage().rss / 1e6) }));
})().catch((e) => { process.stderr.write(String(e && e.stack || e)); process.exit(1); });
`;

describe('Harper in a worker thread (harper-pool.ts, the server since 2026-12-04)', () => {
  it('gives the same fixes, keeps the main thread free during a slow burst, and refuses past the queue cap', () => {
    const out = execFileSync(process.execPath, ['-e', POOL_SCRIPT], {
      cwd: backend,
      encoding: 'utf8',
      timeout: 120_000,
      // harper-pool.ts logs through utils/logger, which reads config/env (Jest's process.env is its own copy).
      env: { ...process.env },
    });
    const r = JSON.parse(out) as {
      fixes: { original: string; start_index: number; end_index: number }[];
      emoji: { original: string }[];
      burstMs: number;
      maxGap: number;
      refused: number;
    };
    process.stdout.write(`worker pool: burst ${r.burstMs} ms, longest main-thread gap ${r.maxGap} ms
`);
    const text = 'This is a example of it. I like it very much.';
    expect(r.fixes.length).toBeGreaterThan(0);
    for (const f of r.fixes) expect(text.slice(f.start_index, f.end_index)).toBe(f.original);
    expect(r.emoji.map((f) => f.original)).toContain('more better');
    // On the main thread these 4 texts blocked it for the whole burst (1-7 s); in the worker a
    // 10 ms timer keeps firing. The bound is loose for slow CI machines (GC pauses).
    expect(r.maxGap).toBeLessThan(Math.min(500, r.burstMs / 2));
    // queueMax 2, sent while Harper is still loading: two wait, the other three are refused at once.
    expect(r.refused).toBe(3);
  }, 150_000);
});

describe('Harper in Node (the quick check and the AI-down fallback)', () => {
  it('loads from CommonJS, finds a grammar fix with valid offsets, and leaves names alone', () => {
    const out = execFileSync(process.execPath, ['-e', SCRIPT], { cwd: backend, encoding: 'utf8', timeout: 60_000 });
    const r = JSON.parse(out) as {
      loadMs: number;
      lintMs: number;
      rssMb: number;
      heapMb: number;
      fixes: { original: string; start_index: number; end_index: number }[];
      names: unknown[];
      emoji: { original: string; start_index: number; end_index: number }[];
      caps: { original: string; replacement: string }[];
      spelling: { original: string; options: string[]; rule_id: string }[];
    };
    const text = 'This is a example of it. I like it very much.';
    expect(r.fixes.length).toBeGreaterThan(0);
    for (const f of r.fixes) expect(text.slice(f.start_index, f.end_index)).toBe(f.original);
    // Harper's spans are UTF-16: an emoji before the fix must not shift it ("more better", not "re better.").
    expect(r.emoji.map((f) => f.original)).toContain('more better');
    for (const f of r.emoji) expect('😀😀 He is more better.'.slice(f.start_index, f.end_index)).toBe(f.original);
    // Spelling is never a fix (the clients show it as a possible issue), so names are never "corrected".
    expect(r.names).toEqual([]);
    // Capitals are fixes since 2026-11-30 (the shared rule groups, harper-lints.ts BASIC_KINDS).
    expect(r.caps.map((c) => `${c.original}→${c.replacement}`)).toEqual(['i→I']);
    // Spelling is a pick-from-up-to-3 possible issue (the server's quick check uses it since 2026-12-02).
    expect(r.spelling).toEqual([expect.objectContaining({ rule_id: 'harper:spelling', original: 'realy' })]);
    expect(r.spelling[0]!.options.length).toBeGreaterThan(0);
    expect(r.spelling[0]!.options.length).toBeLessThanOrEqual(3);
    expect(r.spelling[0]!.options).toContain('really');
    // Loose bound, to catch a real regression only (measured: about 1 s).
    expect(r.lintMs).toBeLessThan(2_000);
    // Memory (harper-node.ts wasmBlobUrl, 2026-12-03). The V8 heap is the steady signal: about 25 MB
    // with the wasm bytes from a blob URL, about 135 MB when the 27 MB base64 harper.js/binaryInlined
    // is loaded (its source and string stay on the heap). RSS of this whole process (ts-node, 5 lints):
    // Ubuntu 24.04 + Node 22 as in CI 467-565 MB over 152 runs (662-1009 MB with the inlined binary),
    // Alpine as in production 383 MB (536 MB before).
    expect(r.heapMb).toBeLessThan(80);
    expect(r.rssMb).toBeLessThan(700);
  }, 90_000);
});
