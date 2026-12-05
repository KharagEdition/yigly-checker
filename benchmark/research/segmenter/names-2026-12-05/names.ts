/**
 * Segmenter step 3c, first try: do botok-data's proper nouns (PROPN) help as extra dictionary words?
 *
 * Run from backend/ (corpus and botok-data are not in the repo; see tools/tibetan-segmenter/README.md):
 *   node --max-old-space-size=4096 -r ts-node/register/transpile-only \
 *     ../benchmark/research/segmenter/names-2026-12-05/names.ts --nanhai <Nanhai/CORPUS_TEXT_UTF8SIG> \
 *     <botok-data-2019>/entry_data_TiDC_corpus.tsv <botok-data>/words/tsikchen.tsv \
 *     <botok-data>/words/exceptions.tsv <botok-data>/words/uncompound_lexicon.tsv
 */
import * as fs from 'node:fs';
import { addScore, type GoldSentence, loadSplit, newScore, prf, type Span, tibetanSpans } from '../../../../tools/tibetan-segmenter/corpus';
import { getDefaultModel, segmentWith, withWords, wordKey, type Model } from '../../../../backend/src/utils/tibetan/segmenter';

const args = process.argv.slice(2);
const at = args.indexOf('--nanhai');
if (at < 0 || !args[at + 1]) throw new Error('--nanhai <folder> is required');
const nanhai = args[at + 1];
const files = args.filter((_, k) => k !== at && k !== at + 1);
const names = new Set<string>();
for (const f of files) {
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const c = line.split('\t');
    if (c[1] !== 'PROPN') continue;
    const k = wordKey(c[0]);
    if (k && /^[\u0F00-\u0FFF]+$/.test(k)) names.add(k);
  }
}
const base = getDefaultModel();
const missing = [...names].filter((n) => !base.cost.has(n) && n.includes('་'));
const f1 = (m: Model, sents: GoldSentence[]): number => {
  const sc = newScore();
  for (const s of sents) {
    const p: Span[] = [];
    for (const t of segmentWith(m, s.text)) if (t.kind === 'word' || t.kind === 'particle' || t.kind === 'unknown') tibetanSpans(s.text, t.start, t.end, p);
    addScore(sc, s.words, p);
  }
  return Math.round(prf(sc).f1 * 10000) / 100;
};
const dev = loadSplit(nanhai, 'dev');
const test = loadSplit(nanhai, 'test');
const runs: Record<string, { dev: number; test: number }> = { 'no names': { dev: f1(base, dev), test: f1(base, test) } };
for (const cost of [8, 10, 12, 14]) {
  const m = withWords(base, missing.map((n) => [n, cost] as const));
  runs[`names added, cost ${cost}`] = { dev: f1(m, dev), test: f1(m, test) };
}
const known = [...names].filter((n) => base.cost.has(n)).length;
console.log(JSON.stringify({ properNouns: names.size, alreadyInDictionary: known, addedMultiSyllable: missing.length, runs }, null, 1));
