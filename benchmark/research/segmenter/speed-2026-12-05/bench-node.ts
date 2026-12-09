/**
 * Warm latency and memory in one Node process: the TypeScript segmenter, or the Rust port as WebAssembly.
 *
 * Per text length (texts-<L>.txt, 1,000 snippets): 100 warm-up calls, then 1,000 timed calls, one at a time.
 * Memory: RSS and heap after loading (after a GC), and the highest RSS / heap seen after each call of the
 * 20,000-character batch (sampled outside the timed part), plus the process peak RSS (resourceUsage().maxRSS).
 *
 * Run from `backend/`:
 *   node --expose-gc -r ts-node/register/transpile-only ../benchmark/research/segmenter/speed-2026-12-05/bench-node.ts \
 *     --system ts|wasm|wasm-raw --work <dir> --out results/<name>.json
 *   wasm      = Rust in WebAssembly, returning the same Token objects as TypeScript (what the backend would use)
 *   wasm-raw  = Rust in WebAssembly, numbers only (no Token objects): the floor for the wasm path
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

const argv = process.argv.slice(2);
const opt = (n: string): string => {
  const i = argv.indexOf('--' + n);
  if (i < 0) throw new Error(`--${n} is required`);
  return argv[i + 1];
};
const system = opt('system');
const work = opt('work');
const gc = (): void => (globalThis as { gc?: () => void }).gc?.();
const MB = (n: number): number => +(n / 1e6).toFixed(1);

gc();
const rss0 = process.memoryUsage().rss;
const heap0 = process.memoryUsage().heapUsed;
const t0 = performance.now();
let run: (t: string) => unknown;
if (system === 'ts') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const seg = require('../../../../backend/src/utils/tibetan/segmenter') as typeof import('../../../../backend/src/utils/tibetan/segmenter');
  seg.getDefaultModel();
  run = (t) => seg.segment(t);
} else {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { loadWasmSegmenter } = require('./wasm-seg') as typeof import('./wasm-seg');
  const w = loadWasmSegmenter();
  run = system === 'wasm-raw' ? (t) => w.segmentRaw(t) : (t) => w.segment(t);
}
run('བཀྲ་ཤིས་བདེ་ལེགས།');
const loadMs = performance.now() - t0;
gc();
const idle = process.memoryUsage();

const pct = (sorted: number[], p: number): number => sorted[Math.max(1, Math.ceil((p / 100) * sorted.length)) - 1];
const lengths: Record<string, unknown>[] = [];
let peakRss = 0;
let peakHeap = 0;
for (const L of [50, 200, 1000, 5000, 20000]) {
  const texts = fs.readFileSync(path.join(work, `texts-${L}.txt`), 'utf8').split('\n');
  texts.pop();
  for (let i = 0; i < 100; i++) run(texts[i]);
  const lat: number[] = [];
  let chars = 0;
  for (const t of texts) {
    const s = performance.now();
    run(t);
    lat.push(performance.now() - s);
    chars += t.length;
    if (L === 20000) {
      const m = process.memoryUsage();
      if (m.rss > peakRss) peakRss = m.rss;
      if (m.heapUsed > peakHeap) peakHeap = m.heapUsed;
    }
  }
  const total = lat.reduce((a, b) => a + b, 0);
  const sorted = [...lat].sort((a, b) => a - b);
  const row: Record<string, unknown> = {
    len: L, requests: texts.length, chars,
    p50: +pct(sorted, 50).toFixed(4), p95: +pct(sorted, 95).toFixed(4), p99: +pct(sorted, 99).toFixed(4),
    totalMs: +total.toFixed(2), charsPerSec: Math.round(chars / (total / 1000)),
  };
  if (L === 20000) Object.assign(row, { peakRssSampledMB: MB(peakRss), peakHeapSampledMB: MB(peakHeap) });
  lengths.push(row);
  console.log(JSON.stringify(row));
}
const result = {
  system: system === 'ts' ? 'ts-node' : system === 'wasm' ? 'rust-wasm-node' : 'rust-wasm-node-raw',
  node: process.version,
  loadMs: +loadMs.toFixed(2),
  rssBeforeLoadMB: MB(rss0), heapBeforeLoadMB: MB(heap0),
  rssIdleMB: MB(idle.rss), heapIdleMB: MB(idle.heapUsed), externalIdleMB: MB(idle.external + idle.arrayBuffers),
  lengths,
  peakRssProcessMB: MB(process.resourceUsage().maxRSS * 1024),
};
console.log(JSON.stringify({ ...result, lengths: undefined }));
fs.writeFileSync(opt('out'), JSON.stringify(result, null, 1) + '\n');
