/**
 * Segmenter step 3c, second try: do Wikidata's Tibetan names (CC0) help as extra dictionary words?
 *
 * Input files are SPARQL results (TSV) from query.wikidata.org, not in the repo:
 *  - bowiki.tsv: every item with a Tibetan Wikipedia article: ?item ?name ?classes (P31, "|"-joined)
 *  - place-*.tsv: items with a Tibetan label located (P131+) in a Tibetan-speaking region: ?item ?l
 * The queries are in RESULTS.md.
 *
 * Run from backend/:
 *   node --max-old-space-size=4096 -r ts-node/register/transpile-only \
 *     ../benchmark/research/segmenter/names-2026-12-05/wikidata.ts --nanhai <Nanhai/CORPUS_TEXT_UTF8SIG> \
 *     <dir>/bowiki.tsv <dir>/place-*.tsv
 */
import * as fs from 'node:fs';
import { addScore, type GoldSentence, loadSplit, newScore, prf, type Span, tibetanSpans } from '../../../../tools/tibetan-segmenter/corpus';
import { getDefaultModel, segmentWith, withWords, wordKey, type Model } from '../../../../backend/src/utils/tibetan/segmenter';

const args = process.argv.slice(2);
const at = args.indexOf('--nanhai');
if (at < 0 || !args[at + 1]) throw new Error('--nanhai <folder> is required');
const nanhai = args[at + 1];
const files = args.filter((_, k) => k !== at && k !== at + 1);

const HUMAN = 'Q5';
// Classes that are not names: calendar items, Wikimedia pages, general concepts.
const NOT_NAME = new Set(['Q47018901', 'Q4167836', 'Q4167410', 'Q13406463', 'Q11266439', 'Q17633526', 'Q151885', 'Q16521']);
const label = (cell: string): string => cell.replace(/^"/, '').replace(/"@bo$/, '');

type Kind = 'person' | 'place' | 'other';
const names = new Map<string, Kind>();
const add = (raw: string, kind: Kind) => {
  // Titles like "X (Y)" or "X, Y": keep the part before the bracket or comma.
  const text = raw.split(/[(（,，]/)[0].replace(/[།༎\s]+$/u, '').trim();
  if (!/^[ༀ-࿿\s]+$/.test(text) || /\s/.test(text)) return;
  const k = wordKey(text);
  if (!k || !k.includes('་')) return; // one-syllable names are already single syllables
  if (!names.has(k) || kind !== 'other') names.set(k, kind);
};
for (const f of files) {
  const rows = fs.readFileSync(f, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split('\t'));
  if (f.endsWith('bowiki.tsv')) {
    for (const [, name, classes = ''] of rows) {
      const cls = classes.replace(/"/g, '').split('|').map((u) => u.split('/').pop() ?? '');
      if (cls.some((c) => NOT_NAME.has(c))) continue;
      add(label(name), cls.includes(HUMAN) ? 'person' : 'other');
    }
  } else {
    for (const [, l] of rows) add(label(l), 'place');
  }
}

const base = getDefaultModel();
const missing = (pick: (k: Kind) => boolean) => [...names].filter(([n, k]) => pick(k) && !base.cost.has(n)).map(([n]) => n);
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

// How often do the added names appear as a whole gold word in the test text?
const goldWordCount = (set: Set<string>, sents: GoldSentence[]): number => {
  let n = 0;
  for (const s of sents) for (const w of s.words) if (set.has(wordKey(s.text.slice(w.s, w.e)) ?? '')) n++;
  return n;
};

const groups: Record<string, (k: Kind) => boolean> = {
  'people + places': (k) => k !== 'other',
  'all titles': () => true,
};
const runs: Record<string, { added: number; testGoldHits: number; dev: number; test: number }> = {
  'no names': { added: 0, testGoldHits: 0, dev: f1(base, dev), test: f1(base, test) },
};
for (const [g, pick] of Object.entries(groups)) {
  const add2 = missing(pick);
  const hits = goldWordCount(new Set(add2), test);
  for (const cost of [8, 10, 12, 14]) {
    const m = withWords(base, add2.map((n) => [n, cost] as const));
    runs[`${g}, cost ${cost}`] = { added: add2.length, testGoldHits: hits, dev: f1(m, dev), test: f1(m, test) };
  }
}
const byKind = { person: 0, place: 0, other: 0 };
for (const k of names.values()) byKind[k]++;
const known = [...names.keys()].filter((n) => base.cost.has(n)).length;
console.log(JSON.stringify({ names: names.size, byKind, alreadyInDictionary: known, testGoldWords: test.reduce((a, s) => a + s.words.length, 0), runs }, null, 1));
