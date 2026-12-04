/**
 * Load time and memory of the segmenter dictionary, same method as the October report
 * (heap and RSS before and after, with a forced GC).
 *
 * Run from `backend/`:
 *   node --expose-gc -r ts-node/register/transpile-only ../benchmark/research/segmenter/measure-load.ts
 * The first number includes compiling the TypeScript on the fly; `npm run build` output loads faster.
 */
const gc = (): void => {
  const g = (globalThis as { gc?: () => void }).gc;
  if (g) g();
};
const mb = (n: number): string => (n / 1e6).toFixed(1);

gc();
const h0 = process.memoryUsage().heapUsed;
const r0 = process.memoryUsage().rss;
let t = performance.now();
// eslint-disable-next-line @typescript-eslint/no-require-imports
const seg = require('../../../backend/src/utils/tibetan/segmenter') as typeof import('../../../backend/src/utils/tibetan/segmenter');
const importMs = performance.now() - t;
gc();
const h1 = process.memoryUsage().heapUsed;
t = performance.now();
const model = seg.getDefaultModel();
const loadMs = performance.now() - t;
gc();
const h2 = process.memoryUsage().heapUsed;
const r2 = process.memoryUsage().rss;
t = performance.now();
seg.loadModel((require('../../../backend/src/utils/tibetan/segmenter/data') as { DICTIONARY_DATA: string }).DICTIONARY_DATA);
const reloadMs = performance.now() - t;
console.log(`import module + data string: ${importMs.toFixed(0)} ms, heap +${mb(h1 - h0)} MB`);
console.log(`build the dictionary (first call): ${loadMs.toFixed(0)} ms; again when warm: ${reloadMs.toFixed(0)} ms`);
console.log(`dictionary in memory: heap +${mb(h2 - h1)} MB (total heap +${mb(h2 - h0)} MB), RSS ${mb(r0)} -> ${mb(r2)} MB`);
console.log(`words ${model.cost.size}, syllables ${model.syllables.size}`);
