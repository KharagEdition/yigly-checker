/**
 * How much of the backend's Tibetan rule work is segmentation?
 *
 * The grammar service runs `runTibetanRules` on the model's corrected text (grammar.service.ts), with the
 * server lexicon on (enableDictionaryPairs + enableWordCheck), and the word check (ORTH-21) calls `segment()`
 * inside. Here, on 1,000 snippets of 1,000 characters:
 *   1. `segment(text)` alone, one call at a time;
 *   2. `runTibetanRules(text)` as the server runs it, with the time spent inside `segment()` counted;
 *   3. a burst: all 1,000 requests started at once on one event loop (rules path, as the server would),
 *      to show the queueing: everything is synchronous, so the event loop is busy for the sum of all calls.
 *
 * Run from `backend/`:
 *   node -r ts-node/register/transpile-only ../benchmark/research/segmenter/speed-2026-12-05/share.ts --work <dir> --out results/share.json
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const segMod = require('../../../../backend/src/utils/tibetan/segmenter') as typeof import('../../../../backend/src/utils/tibetan/segmenter');
import { runTibetanRules } from '../../../../backend/src/utils/tibetan/engine';
import { enableDictionaryPairs, enableWordCheck } from '../../../../backend/src/utils/tibetan/server-lexicon';

const argv = process.argv.slice(2);
const opt = (n: string): string => argv[argv.indexOf('--' + n) + 1];
const texts = fs.readFileSync(path.join(opt('work'), 'texts-1000.txt'), 'utf8').split('\n');
texts.pop();

enableDictionaryPairs();
enableWordCheck();

// count the time spent in segment() while the rules run (server-lexicon calls it through the module exports)
const realSegment = segMod.segment;
let inSeg = 0;
let segCalls = 0;
(segMod as { segment: typeof realSegment }).segment = (text, options) => {
  const t = performance.now();
  const r = realSegment(text, options);
  inSeg += performance.now() - t;
  segCalls++;
  return r;
};

const pct = (a: number[], p: number): number => {
  const s = [...a].sort((x, y) => x - y);
  return +s[Math.max(1, Math.ceil((p / 100) * s.length)) - 1].toFixed(3);
};
const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);

// warm-up
for (let i = 0; i < 50; i++) {
  realSegment(texts[i]);
  runTibetanRules(texts[i] + ' ');
}
inSeg = 0;
segCalls = 0;

const segAlone: number[] = [];
const rules: number[] = [];
const segInRules: number[] = [];
let segCallsInRules = 0;
for (const t of texts) {
  let s = performance.now();
  realSegment(t);
  segAlone.push(performance.now() - s);
  inSeg = 0;
  segCalls = 0;
  s = performance.now();
  runTibetanRules(t);
  rules.push(performance.now() - s);
  segInRules.push(inSeg);
  segCallsInRules += segCalls;
}

// burst: 1,000 requests at once; each request = segment once (e.g. for the client's word spans) + the rules
async function burst(): Promise<{ wallMs: number; p50: number; p99: number }> {
  const start = performance.now();
  const done: number[] = [];
  await Promise.all(texts.map(async (t) => {
    await Promise.resolve();
    realSegment(t);
    runTibetanRules(t + ' '); // a different string, so the rule engine's one-text cache cannot answer
    done.push(performance.now() - start);
  }));
  return { wallMs: +(performance.now() - start).toFixed(1), p50: pct(done, 50), p99: pct(done, 99) };
}

burst().then((b) => {
  const result = {
    node: process.version,
    requests: texts.length,
    meanChars: +(sum(texts.map((t) => t.length)) / texts.length).toFixed(1),
    segmentAlone: { p50: pct(segAlone, 50), p95: pct(segAlone, 95), p99: pct(segAlone, 99), totalMs: +sum(segAlone).toFixed(1) },
    runTibetanRules: { p50: pct(rules, 50), p95: pct(rules, 95), p99: pct(rules, 99), totalMs: +sum(rules).toFixed(1) },
    segmentInsideRules: { totalMs: +sum(segInRules).toFixed(1), callsPerRequest: +(segCallsInRules / texts.length).toFixed(2) },
    shareOfRulesTimeInsideSegment: +(sum(segInRules) / sum(rules)).toFixed(4),
    shareIfRequestAlsoSegmentsOnce: +((sum(segAlone) + sum(segInRules)) / (sum(segAlone) + sum(rules))).toFixed(4),
    burstOf1000: b,
  };
  console.log(JSON.stringify(result, null, 1));
  fs.writeFileSync(opt('out'), JSON.stringify(result, null, 1) + '\n');
});
