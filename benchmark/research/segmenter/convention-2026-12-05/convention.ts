/**
 * Step 3b of the segmenter accuracy plan: how much F1 is lost because Nanhai writes the same pair both
 * ways (ནང་དུ as one word in one file, ནང དུ as two in another), and which pairs a written convention
 * must decide.
 *
 * Run from backend/ (the corpus and botok-data are not in the repo; see tools/tibetan-segmenter/README.md):
 *
 *   node --max-old-space-size=6144 -r ts-node/register/transpile-only \
 *     ../benchmark/research/segmenter/convention-2026-12-05/convention.ts \
 *     --nanhai <Corpora>/Nanhai/CORPUS_TEXT_UTF8SIG --botok-data <botok-data> --botok-data-2019 <botok-data-2019> \
 *     --work <folder outside the repo> --out ../benchmark/research/segmenter/convention-2026-12-05/results
 *
 * Pairs and their majority writing come from train + dev only; test is rewritten with them, never read
 * to choose them. The rewritten corpus goes to --work (it is corpus text, so never into the repo).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { addScore, type GoldSentence, loadSplit, newScore, normaliseParticles, prf, type Span, tibetanSpans } from '../../../../tools/tibetan-segmenter/corpus';
import { buildModel, encodeModel, loadDictionarySources } from '../../../../tools/tibetan-segmenter/build-dictionary';
import { loadModel, segment, segmentWith, type Model } from '../../../../backend/src/utils/tibetan/segmenter';

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || !process.argv[i + 1]) throw new Error(`--${name} is required`);
  return process.argv[i + 1];
}

export type Kind =
  | 'la-don / ablative'
  | 'genitive / ergative'
  | 'connective / topic'
  | 'verb + auxiliary'
  | 'nominaliser'
  | 'negation + verb'
  | 'plural ཚོ / རྣམས'
  | 'other compound';

const GEN_ERG = new Set(['གི', 'ཀྱི', 'གྱི', 'ཡི', 'གིས', 'ཀྱིས', 'གྱིས', 'ཡིས']);
const LADON = new Set(['སུ', 'རུ', 'ཏུ', 'དུ', 'ན', 'ལ', 'ནས', 'ལས']);
const CONNECT = new Set(['ཀྱང', 'ཡང', 'འང', 'ནི', 'དང', 'ཏེ', 'སྟེ', 'དེ', 'ཞིང', 'ཅིང', 'ཤིང']);
const NOMINAL = new Set(['པ', 'བ', 'པོ', 'བོ', 'མ', 'མོ']);
const AUX = new Set(['ཡོད', 'ཡིན', 'རེད', 'འདུག', 'སོང', 'བྱུང', 'དགོས', 'ཐུབ', 'རྒྱུ']);

/** What kind of pair "A་B" is, by its last syllable (or a first syllable that negates). A heuristic for grouping only. */
export function kindOf(pair: string): Kind {
  const p = pair.split('་');
  const b = p[p.length - 1];
  // particles first: མི་ལ is "to a person", not a negation
  if (b === 'ཚོ' || b === 'རྣམས') return 'plural ཚོ / རྣམས';
  if (GEN_ERG.has(b)) return 'genitive / ergative';
  if (LADON.has(b)) return 'la-don / ablative';
  if (CONNECT.has(b)) return 'connective / topic';
  if (NOMINAL.has(b)) return 'nominaliser';
  if (AUX.has(b)) return 'verb + auxiliary';
  // མི / མ / མེད + one syllable: usually a negated verb (heuristic: མི "person" + noun lands here too)
  if (p.length === 2 && /^(མི|མ|མེད)$/.test(p[0])) return 'negation + verb';
  return 'other compound';
}

export interface PairRow {
  pair: string;
  joined: number;
  apart: number;
  minority: number;
  majority: 'joined' | 'apart';
  kind: Kind;
}

/** Pairs written both ways: "A་B" as one gold word, and A then B as two (tsheg between). */
export function pairsWrittenBothWays(sents: GoldSentence[], minTotal = 8): PairRow[] {
  const joined = new Map<string, number>();
  const apart = new Map<string, number>();
  for (const s of sents) {
    const w = s.words;
    for (let i = 0; i < w.length; i++) {
      const t = s.text.slice(w[i].s, w[i].e);
      if (t.includes('་')) joined.set(t, (joined.get(t) ?? 0) + 1);
      if (i + 1 < w.length && w[i + 1].s === w[i].e + 1 && s.text[w[i].e] === '་') {
        const k = `${t}་${s.text.slice(w[i + 1].s, w[i + 1].e)}`;
        apart.set(k, (apart.get(k) ?? 0) + 1);
      }
    }
  }
  const rows: PairRow[] = [];
  for (const [pair, a] of apart) {
    const j = joined.get(pair) ?? 0;
    if (!j || j + a < minTotal) continue;
    rows.push({ pair, joined: j, apart: a, minority: Math.min(j, a), majority: j >= a ? 'joined' : 'apart', kind: kindOf(pair) });
  }
  return rows.sort((x, y) => y.minority - x.minority || x.pair.localeCompare(y.pair));
}

const SHAD = /^[།༎༏༐༑༔]+$/;

/** One gold file (Nanhai format) with every listed pair written its chosen way. */
export function rewriteGold(raw: string, choice: Map<string, 'joined' | 'apart'>): { text: string; joins: number; splits: number } {
  const toks = raw.replace(/﻿/g, '').split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let joins = 0;
  let splits = 0;
  const base = (t: string): string => t.split('-')[0];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (SHAD.test(t)) {
      out.push(t);
      continue;
    }
    const nxt = toks[i + 1];
    if (nxt && !SHAD.test(nxt) && !t.includes('-') && choice.get(`${t}་${base(nxt)}`) === 'joined') {
      out.push(`${t}་${nxt}`);
      i++;
      joins++;
      continue;
    }
    const b = base(t);
    if (b.includes('་') && choice.get(b) === 'apart') {
      const c = b.lastIndexOf('་');
      out.push(b.slice(0, c), b.slice(c + 1) + t.slice(b.length));
      splits++;
      continue;
    }
    out.push(t);
  }
  return { text: out.join(' '), joins, splits };
}

function predicted(model: Model | null, text: string): Span[] {
  const out: Span[] = [];
  for (const t of model ? segmentWith(model, text) : segment(text)) {
    if (t.kind === 'word' || t.kind === 'particle' || t.kind === 'unknown') tibetanSpans(text, t.start, t.end, out);
  }
  return out;
}

function evaluate(model: Model | null, test: GoldSentence[]): { f1: number; sentencesRight: number; f1ParticlesNormalised: number } {
  const sc = newScore();
  const nsc = newScore();
  for (const s of test) {
    const pred = predicted(model, s.text);
    addScore(sc, s.words, pred);
    addScore(nsc, normaliseParticles(s.text, s.words), normaliseParticles(s.text, pred));
  }
  const r = (x: number): number => Math.round(x * 10000) / 100;
  return { f1: r(prf(sc).f1), sentencesRight: r(prf(sc).sent), f1ParticlesNormalised: r(prf(nsc).f1) };
}

if (require.main === module) {
  const nanhai = arg('nanhai');
  const work = arg('work');
  const outDir = arg('out');
  const trainDev = [...loadSplit(nanhai, 'train'), ...loadSplit(nanhai, 'dev')];
  const rows = pairsWrittenBothWays(trainDev);
  const words = trainDev.reduce((n, s) => n + s.words.length, 0);
  const minority = rows.reduce((n, r) => n + r.minority, 0);

  // the majority writing of every pair, applied to every file (train, dev and test)
  const choice = new Map(rows.map((r) => [r.pair, r.majority] as const));
  fs.mkdirSync(work, { recursive: true });
  let joins = 0;
  let splits = 0;
  for (const f of fs.readdirSync(nanhai).filter((x) => x.endsWith('.txt'))) {
    const r = rewriteGold(fs.readFileSync(path.join(nanhai, f), 'utf8'), choice);
    joins += r.joins;
    splits += r.splits;
    fs.writeFileSync(path.join(work, f), r.text);
  }
  const { words: dict } = loadDictionarySources(arg('botok-data'), arg('botok-data-2019'));
  const rebuilt = (dir: string): Model => loadModel(encodeModel(buildModel(loadSplit(dir, 'train'), dict)));
  const test = loadSplit(nanhai, 'test');
  const testMajority = loadSplit(work, 'test');
  const runs = {
    'A: today (committed model, original test)': evaluate(null, test),
    'A2: rebuilt from original train (sanity: equals A)': evaluate(rebuilt(nanhai), test),
    'B: committed model, test written consistently': evaluate(null, testMajority),
    'C: rebuilt from consistent train, consistent test': evaluate(rebuilt(work), testMajority),
  };

  const byKind: Record<string, { pairs: number; minority: number }> = {};
  for (const r of rows) {
    const k = (byKind[r.kind] ??= { pairs: 0, minority: 0 });
    k.pairs++;
    k.minority += r.minority;
  }
  const coverage: Record<string, number> = {};
  let c = 0;
  rows.forEach((r, i) => {
    c += r.minority;
    if ([50, 100, 200, 300, 500, 1000].includes(i + 1)) coverage[`top ${i + 1}`] = Math.round((1000 * c) / minority) / 10;
  });
  fs.mkdirSync(outDir, { recursive: true });
  const summary = { trainDevWords: words, pairsWrittenBothWays: rows.length, minorityWords: minority, minorityShare: Math.round((10000 * minority) / words) / 100, rewrites: { joins, splits }, byKind, coveragePercentOfMinority: coverage, runs };
  fs.writeFileSync(path.join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 1)}\n`);
  // the sheet for the reviewer: the 200 pairs that matter most (word pairs and counts only, no corpus text)
  const csv = ['kind,pair,written_together,written_apart,majority,your_choice,note', ...rows.slice(0, 200).map((r) => `${r.kind},${r.pair},${r.joined},${r.apart},${r.majority},,`)];
  fs.writeFileSync(path.join(outDir, 'convention-pairs-top200.csv'), `﻿${csv.join('\r\n')}\r\n`);
  console.log(JSON.stringify(summary, null, 1));
}
