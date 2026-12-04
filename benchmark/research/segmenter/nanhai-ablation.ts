/**
 * What each part of the segmenter is worth, on the DEV split of the Nanhai corpus.
 * Rebuilds the dictionary in memory with one setting changed and scores it. Never touches the test split.
 *
 * Run from `backend/`:
 *   node -r ts-node/register/transpile-only ../benchmark/research/segmenter/nanhai-ablation.ts \
 *     --nanhai <.../Nanhai/CORPUS_TEXT_UTF8SIG> --botok-data <clone> --botok-data-2019 <folder>
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { loadModel, segmentWith } from '../../../backend/src/utils/tibetan/segmenter';
import { BuiltModel, buildModel, encodeModel, loadDictionarySources, Settings, SETTINGS } from '../../../tools/tibetan-segmenter/build-dictionary';
import { addScore, loadSplit, newScore, normaliseParticles, prf, Span, tibetanSpans } from '../../../tools/tibetan-segmenter/corpus';

const arg = (name: string): string => {
  const i = process.argv.indexOf('--' + name);
  if (i < 0 || !process.argv[i + 1]) {
    console.error(`missing --${name}`);
    process.exit(2);
  }
  return process.argv[i + 1];
};
const train = loadSplit(arg('nanhai'), 'train');
const dev = loadSplit(arg('nanhai'), 'dev');
const dict = loadDictionarySources(arg('botok-data'), arg('botok-data-2019')).words;
const pct = (x: number): string => (x * 100).toFixed(2);

function score(words: (text: string) => Span[]): string {
  const a = newScore(), c = newScore();
  for (const s of dev) {
    const p = words(s.text);
    addScore(a, s.words, p);
    addScore(c, normaliseParticles(s.text, s.words), normaliseParticles(s.text, p));
  }
  const x = prf(a), y = prf(c);
  return `${pct(x.p)} | ${pct(x.r)} | ${pct(x.f1)} | ${pct(x.sent)} | ${pct(y.f1)}`;
}

function run(name: string, change: Partial<Settings>, edit?: (m: BuiltModel) => void): void {
  const built = buildModel(train, dict, { ...SETTINGS, ...change });
  if (edit) edit(built);
  const data = encodeModel(built);
  const model = loadModel(data);
  const kb = Math.round(zlib.gzipSync(Buffer.from(data), { level: 9 }).length / 1024);
  const row = score((text) => {
    const out: Span[] = [];
    for (const t of segmentWith(model, text)) if (t.kind === 'word' || t.kind === 'particle' || t.kind === 'unknown') tibetanSpans(text, t.start, t.end, out);
    return out;
  });
  console.log(`| ${name} | ${built.cost.size} | ${kb} | ${row} |`);
}

async function main(): Promise<void> {
  console.log('| Variant (dev split) | Words | gzip KB | P | R | F1 | Sentences exact | F1 (normalised) |');
  console.log('|---|---|---|---|---|---|---|---|');
  run('Shipped settings', {});
  run('Word lists only, no corpus counts (every word costs the same, no guessing)', { guessCost: [] }, (m) => {
    m.cost.clear();
    for (const w of dict) m.cost.set(w, 8);
    for (const a of m.affixCost.keys()) m.affixCost.set(a, 4);
  });
  run('No guessed words', { guessCost: [] });
  run('Keep words that the corpus mostly writes apart', { mergeShare: 0, particleMergeShare: 0 });
  run('Neither of the two', { guessCost: [], mergeShare: 0, particleMergeShare: 0 });
  run('Corpus words only, no dictionary-only words', { maxDictOnlySyllables: 0 });
  run('Keep corpus words seen once', { minCount: 1 });
  run('Dictionary-only words of any length', { maxDictOnlySyllables: 99 });
  run('Unseen syllables may join guessed words', {}, (m) => {
    m.unseenEmit = [13, 13, 13];
  });
  run('Pronoun + case kept as one word where gold does (ངས, ཁོས)', { splitPronounCase: false });

  // the October algorithm (greedy longest match, and its DP mode) with the NEW word list
  const built = buildModel(train, dict);
  const tmp = path.join(os.tmpdir(), `segmenter-words-${process.pid}.txt.gz`);
  fs.writeFileSync(tmp, zlib.gzipSync([...built.cost.keys()].join('\n')));
  const load = new Function('p', 'return import(p)') as (p: string) => Promise<{ loadDict: (p: string) => unknown; segment: (t: string, o: { dp: boolean }) => { start: number; end: number; isWord: boolean }[] }>;
  const proto = await load('file://' + path.resolve(__dirname, 'segment.mjs').split(path.sep).join('/'));
  proto.loadDict(tmp);
  fs.unlinkSync(tmp);
  for (const dp of [false, true]) {
    const row = score((text) => {
      const out: Span[] = [];
      for (const t of proto.segment(text, { dp })) if (t.isWord) tibetanSpans(text, t.start, t.end, out);
      return out;
    });
    console.log(`| October algorithm (${dp ? 'its DP mode' : 'greedy longest match'}) with the new word list | ${built.cost.size} | – | ${row} |`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
