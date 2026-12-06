/**
 * Segmenter step 3d: a small learned model on top of the dictionary segmenter.
 *
 * At every syllable boundary inside a run of Tibetan letters, an averaged perceptron decides "cut" or
 * "join". Its features: the syllables around the boundary, their class (particle / not in the model),
 * whether the dictionary segmenter cut there, how long the dictionary's words on each side are, and
 * whether the joined pair (or triple) is a dictionary word. Measure only: nothing here ships.
 *
 * Run from backend/ (the corpus and botok-data are not in the repo; see tools/tibetan-segmenter/README.md):
 *
 *   node --max-old-space-size=8192 -r ts-node/register/transpile-only \
 *     ../benchmark/research/segmenter/model-2026-12-06/boundary.ts \
 *     --nanhai <Corpora>/Nanhai/CORPUS_TEXT_UTF8SIG --botok-data <botok-data> --botok-data-2019 <botok-data-2019> \
 *     --work <folder outside the repo> --out ../benchmark/research/segmenter/model-2026-12-06/results
 *
 * Train on train, choose epochs / feature set / jackknife on dev, report test once. The rewritten
 * (consistent) corpus goes to --work: it is corpus text, so never into the repo.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { addScore, type GoldSentence, loadSplit, newScore, normaliseParticles, prf, type Span, tibetanSpans } from '../../../../tools/tibetan-segmenter/corpus';
import { buildModel, encodeModel, loadDictionarySources } from '../../../../tools/tibetan-segmenter/build-dictionary';
import { getDefaultModel, loadModel, segmentWith, wordCost, type Model } from '../../../../backend/src/utils/tibetan/segmenter';
import { lookupForm } from '../../../../backend/src/utils/tibetan/segmenter/chars';
import { kindOf, pairsWrittenBothWays, rewriteGold } from './convention';

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || !process.argv[i + 1]) throw new Error(`--${name} is required`);
  return process.argv[i + 1];
}

const isLetter = (c: number): boolean => (c >= 0x0f40 && c <= 0x0fbc) || c === 0x0f00;

// ---------- one sentence, prepared once per base model ----------
interface Prepared {
  text: string;
  /** syllables: key form, start, end, run number */
  syl: { k: string; s: number; e: number; run: number }[];
  /** per syllable: did the dictionary cut after it; length (in syllables) of the dictionary word holding it */
  dictCut: Uint8Array;
  dictLen: Uint8Array;
  /** the dictionary segmenter's own spans, for the baseline score */
  base: Span[];
}

function predictedSpans(model: Model, text: string): Span[] {
  const out: Span[] = [];
  for (const t of segmentWith(model, text)) if (t.kind === 'word' || t.kind === 'particle' || t.kind === 'unknown') tibetanSpans(text, t.start, t.end, out);
  return out;
}

function prepare(model: Model, text: string): Prepared {
  const syl: Prepared['syl'] = [];
  const runs: Span[] = [];
  tibetanSpans(text, 0, text.length, runs);
  runs.forEach((r, run) => {
    let i = r.s;
    while (i < r.e) {
      while (i < r.e && !isLetter(text.charCodeAt(i))) i++;
      let j = i;
      while (j < r.e && isLetter(text.charCodeAt(j))) j++;
      if (j > i) syl.push({ k: lookupForm(text.slice(i, j)), s: i, e: j, run });
      i = j;
    }
  });
  const base = predictedSpans(model, text);
  const ends = new Set(base.map((x) => x.e));
  const dictCut = new Uint8Array(syl.length);
  const dictLen = new Uint8Array(syl.length);
  // the dictionary word holding each syllable, then that word's length in syllables
  const inSpan = new Int32Array(syl.length).fill(-1);
  const count = new Uint16Array(base.length);
  let b = 0;
  for (let i = 0; i < syl.length; i++) {
    dictCut[i] = ends.has(syl[i].e) ? 1 : 0;
    while (b < base.length && base[b].e < syl[i].e) b++;
    if (b < base.length && base[b].s <= syl[i].s) {
      inSpan[i] = b;
      count[b]++;
    }
  }
  for (let i = 0; i < syl.length; i++) if (inSpan[i] >= 0) dictLen[i] = Math.min(count[inSpan[i]], 9);
  return { text, syl, dictCut, dictLen, base };
}

// ---------- features ----------
const PARTICLES = new Set('གི ཀྱི གྱི ཡི གིས ཀྱིས གྱིས ཡིས སུ རུ ཏུ དུ ན ལ ནས ལས ཀྱང ཡང འང ནི དང ཏེ སྟེ དེ ཞིང ཅིང ཤིང པ བ པོ བོ མ མོ ཚོ རྣམས'.split(' '));

export interface FeatureSet { context: boolean; dict: boolean; lexicon: boolean }

function features(model: Model, p: Prepared, i: number, fs_: FeatureSet): string[] {
  const S = p.syl;
  const at = (j: number): string => (j < 0 || j >= S.length || S[j].run !== S[i].run ? '#' : S[j].k);
  const cls = (j: number): string => {
    const k = at(j);
    if (k === '#') return '#';
    if (PARTICLES.has(k)) return 'P';
    if (!model.syllables.has(k)) return 'U';
    return 'W';
  };
  const L2 = at(i - 1), L1 = at(i), R1 = at(i + 1), R2 = at(i + 2);
  const d = p.dictCut[i];
  const f: string[] = ['b', `d${d}`];
  if (fs_.context) {
    f.push(`L1${L1}`, `R1${R1}`, `L2${L2}`, `R2${R2}`, `LR${L1}|${R1}`, `LL${L2}|${L1}`, `RR${R1}|${R2}`, `LLR${L2}|${L1}|${R1}`, `LRR${L1}|${R1}|${R2}`);
    f.push(`c${cls(i - 1)}${cls(i)}${cls(i + 1)}${cls(i + 2)}`);
  }
  if (fs_.dict) {
    const ll = p.dictLen[i], rl = p.dictLen[i + 1];
    f.push(`dl${d}|${ll}|${rl}`, `dL1${d}|${L1}`, `dR1${d}|${R1}`, `dLR${d}|${L1}|${R1}`, `dc${d}|${cls(i)}${cls(i + 1)}`);
  }
  if (fs_.lexicon) {
    const c2 = wordCost(model, `${L1}་${R1}`);
    const cL = L2 !== '#' ? wordCost(model, `${L2}་${L1}་${R1}`) : undefined;
    const cR = R2 !== '#' ? wordCost(model, `${L1}་${R1}་${R2}`) : undefined;
    const q = (c: number | undefined): string => (c === undefined ? 'n' : String(Math.min(9, Math.floor(c / 3))));
    f.push(`j${d}|${q(c2)}`, `jt${d}|${q(cL)}|${q(cR)}`, `jl${q(c2)}|${L1}`, `jr${q(c2)}|${R1}`);
  }
  return f;
}

// ---------- averaged perceptron ----------
class Perceptron {
  w = new Map<string, number>();
  total = new Map<string, number>();
  stamp = new Map<string, number>();
  t = 0;
  score(f: string[]): number {
    let s = 0;
    for (const k of f) s += this.w.get(k) ?? 0;
    return s;
  }
  update(f: string[], y: number): void {
    for (const k of f) {
      const w = this.w.get(k) ?? 0;
      const last = this.stamp.get(k) ?? 0;
      this.total.set(k, (this.total.get(k) ?? 0) + (this.t - last) * w);
      this.stamp.set(k, this.t);
      this.w.set(k, w + y);
    }
  }
  averaged(): Map<string, number> {
    const out = new Map<string, number>();
    for (const [k, w] of this.w) {
      const tot = (this.total.get(k) ?? 0) + (this.t - (this.stamp.get(k) ?? 0)) * w;
      const a = tot / Math.max(1, this.t);
      if (a !== 0) out.set(k, a);
    }
    return out;
  }
}

const scoreW = (w: Map<string, number>, f: string[]): number => {
  let s = 0;
  for (const k of f) s += w.get(k) ?? 0;
  return s;
};

/** Spans from cut decisions: cut[i] = cut after syllable i (run ends always cut). */
function spansFrom(p: Prepared, cut: (i: number) => boolean): Span[] {
  const out: Span[] = [];
  let start = 0;
  for (let i = 0; i < p.syl.length; i++) {
    const last = i + 1 === p.syl.length || p.syl[i + 1].run !== p.syl[i].run;
    if (last || cut(i)) {
      out.push({ s: p.syl[start].s, e: p.syl[i].e });
      start = i + 1;
    }
  }
  return out;
}

const goldCuts = (p: Prepared, gold: Span[]): Set<number> => new Set(gold.map((g) => g.e));

interface Example { p: Prepared; gold: Span[]; model: Model }

function train(ex: Example[], fs_: FeatureSet, epochs: number, onEpoch?: (e: number, w: Map<string, number>) => void): Map<string, number> {
  const pc = new Perceptron();
  for (let e = 1; e <= epochs; e++) {
    // fixed shuffle per epoch (seeded) so runs repeat
    const order = ex.map((_, i) => i);
    let seed = 1234 + e;
    for (let i = order.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      const j = seed % (i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const n of order) {
      const { p, gold, model } = ex[n];
      const cuts = goldCuts(p, gold);
      for (let i = 0; i + 1 < p.syl.length; i++) {
        if (p.syl[i + 1].run !== p.syl[i].run) continue;
        pc.t++;
        const f = features(model, p, i, fs_);
        const y = cuts.has(p.syl[i].e) ? 1 : -1;
        if (y * pc.score(f) <= 0) pc.update(f, y);
      }
    }
    if (onEpoch) onEpoch(e, pc.averaged());
  }
  return pc.averaged();
}

interface Eval { f1: number; f1ParticlesNormalised: number; sentencesRight: number; precision: number; recall: number }
const r2 = (x: number): number => Math.round(x * 10000) / 100;

function evaluate(items: { p: Prepared; gold: Span[] }[], pred: (p: Prepared) => Span[]): Eval {
  const sc = newScore();
  const nsc = newScore();
  for (const { p, gold } of items) {
    const sp = pred(p);
    addScore(sc, gold, sp);
    addScore(nsc, normaliseParticles(p.text, gold), normaliseParticles(p.text, sp));
  }
  const a = prf(sc);
  return { f1: r2(a.f1), f1ParticlesNormalised: r2(prf(nsc).f1), sentencesRight: r2(a.sent), precision: r2(a.p), recall: r2(a.r) };
}

const learned = (w: Map<string, number>, model: Model, fs_: FeatureSet) => (p: Prepared): Span[] =>
  spansFrom(p, (i) => scoreW(w, features(model, p, i, fs_)) > 0);

/** Prepared sentences for a split; with `folds`, train features come from dictionaries that never saw that sentence's file. */
function prepareAll(sents: GoldSentence[], model: Model): Example[] {
  return sents.map((s) => ({ p: prepare(model, s.text), gold: s.words, model }));
}

function jackknife(train: GoldSentence[], dict: Set<string>, k: number): Example[] {
  const fold = (f: string): number => {
    let h = 7;
    for (let i = 0; i < f.length; i++) h = (Math.imul(h, 31) + f.charCodeAt(i)) >>> 0;
    return h % k;
  };
  const out: Example[] = [];
  for (let j = 0; j < k; j++) {
    const m = loadModel(encodeModel(buildModel(train.filter((s) => fold(s.file) !== j), dict)));
    for (const s of train) if (fold(s.file) === j) out.push({ p: prepare(m, s.text), gold: s.words, model: m });
    process.stderr.write(`jackknife fold ${j + 1}/${k}\n`);
  }
  return out;
}

/** Wrong boundaries on test, by kind of pair and by direction. */
function errorKinds(items: { p: Prepared; gold: Span[] }[], pred: (p: Prepared) => Span[]) {
  const byKind: Record<string, { missedCut: number; missedJoin: number }> = {};
  const pairs = new Map<string, number>();
  for (const { p, gold } of items) {
    const g = goldCuts(p, gold);
    const pc = new Set(pred(p).map((x) => x.e));
    for (let i = 0; i + 1 < p.syl.length; i++) {
      if (p.syl[i + 1].run !== p.syl[i].run) continue;
      const gc = g.has(p.syl[i].e), yc = pc.has(p.syl[i].e);
      if (gc === yc) continue;
      const pair = `${p.syl[i].k}་${p.syl[i + 1].k}`;
      const k = (byKind[kindOf(pair)] ??= { missedCut: 0, missedJoin: 0 });
      if (gc) k.missedCut++;
      else k.missedJoin++;
      const key = `${gc ? 'gold cuts' : 'gold joins'}\t${kindOf(pair)}\t${pair}`;
      pairs.set(key, (pairs.get(key) ?? 0) + 1);
    }
  }
  const top = [...pairs].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => {
    const [gold, kind, pair] = k.split('\t');
    return { gold, kind, pair, count: n };
  });
  return { byKind, top };
}

function speed(items: { p: Prepared }[], model: Model, w: Map<string, number> | null, fs_: FeatureSet): number {
  const texts = items.map((x) => x.p.text);
  const chars = texts.reduce((n, t) => n + t.length, 0);
  const run = (): void => {
    for (const t of texts) {
      if (!w) predictedSpans(model, t);
      else learned(w, model, fs_)(prepare(model, t));
    }
  };
  run();
  const best: number[] = [];
  for (let r = 0; r < 3; r++) {
    const t0 = process.hrtime.bigint();
    run();
    best.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  return Math.round((Math.min(...best) / chars) * 1000 * 1000) / 1000;
}

function sizeKB(w: Map<string, number>, eps: number): { features: number; gzipKB: number } {
  const obj: Record<string, number> = {};
  for (const [k, v] of w) if (Math.abs(v) >= eps) obj[k] = Math.round(v * 100) / 100;
  return { features: Object.keys(obj).length, gzipKB: Math.round(zlib.gzipSync(JSON.stringify(obj)).length / 102.4) / 10 };
}
const prune = (w: Map<string, number>, eps: number): Map<string, number> => new Map([...w].filter(([, v]) => Math.abs(v) >= eps));

if (require.main === module) {
  const nanhai = arg('nanhai');
  const work = arg('work');
  const outDir = arg('out');
  const { words: dict } = loadDictionarySources(arg('botok-data'), arg('botok-data-2019'));
  const log = (s: string): void => void process.stderr.write(`${s}\n`);

  // consistent ("convention") copy of the corpus, as in #401: majority writing from train + dev
  const trainDev = [...loadSplit(nanhai, 'train'), ...loadSplit(nanhai, 'dev')];
  const choice = new Map(pairsWrittenBothWays(trainDev).map((r) => [r.pair, r.majority] as const));
  fs.mkdirSync(work, { recursive: true });
  for (const f of fs.readdirSync(nanhai).filter((x) => x.endsWith('.txt'))) fs.writeFileSync(path.join(work, f), rewriteGold(fs.readFileSync(path.join(nanhai, f), 'utf8'), choice).text);

  const results: Record<string, unknown> = {};
  const FULL: FeatureSet = { context: true, dict: true, lexicon: true };
  const sets: Record<string, FeatureSet> = {
    'context only': { context: true, dict: false, lexicon: false },
    'context + dictionary cut': { context: true, dict: true, lexicon: false },
    'all features': FULL,
  };

  for (const corpus of ['raw', 'consistent'] as const) {
    const dir = corpus === 'raw' ? nanhai : work;
    const QUICK = process.env.QUICK === '1';
    const tr = loadSplit(dir, 'train').slice(0, QUICK ? 3000 : undefined);
    const dv = loadSplit(dir, 'dev').slice(0, QUICK ? 1000 : undefined);
    const ts = loadSplit(dir, 'test');
    const model = corpus === 'raw' ? getDefaultModel() : loadModel(encodeModel(buildModel(tr, dict)));
    const dev = prepareAll(dv, model);
    const test = prepareAll(ts, model);
    // syllable-aligned sanity: every gold word starts and ends on syllable edges
    let misaligned = 0;
    for (const x of [...dev, ...test]) {
      const ends = new Set(x.p.syl.map((s) => s.e));
      for (const g of x.gold) if (!ends.has(g.e)) misaligned++;
    }
    const baseDev = evaluate(dev, (p) => p.base);
    log(`${corpus}: base dev ${baseDev.f1}, misaligned gold words ${misaligned}`);
    const trainPlain = prepareAll(tr, model);
    const trainJack = jackknife(tr, dict, 5);

    // dev: feature sets × train features (plain / jackknife) × epochs
    const dev_: Record<string, Record<number, number>> = {};
    let best = { name: '', jack: false, epochs: 0, f1: 0, fs: FULL };
    for (const [name, fs_] of Object.entries(sets)) {
      for (const jack of [false, true]) {
        const label = `${name}${jack ? ', jackknife' : ''}`;
        dev_[label] = {};
        train(jack ? trainJack : trainPlain, fs_, QUICK ? 2 : 8, (e, w) => {
          const f1 = evaluate(dev, learned(w, model, fs_)).f1;
          dev_[label][e] = f1;
          if (f1 > best.f1) best = { name, jack, epochs: e, f1, fs: fs_ };
        });
        log(`${corpus} dev ${label}: ${JSON.stringify(dev_[label])}`);
      }
    }
    // final: train with the chosen setting, score test once
    const w = train(best.jack ? trainJack : trainPlain, best.fs, best.epochs);
    // size: drop small weights; keep the smallest model within 0.1 F1 of the full one on dev
    const pruning: { pruneBelow: number; features: number; gzipKB: number; devF1: number }[] = [];
    for (const e of [0, 0.5, 1, 2, 4, 8, 16, 32]) {
      const wp_ = prune(w, e);
      pruning.push({ pruneBelow: e, ...sizeKB(wp_, 0), devF1: evaluate(dev, learned(wp_, model, best.fs)).f1 });
    }
    const eps = [...pruning].reverse().find((x) => x.devF1 >= pruning[0].devF1 - 0.1)?.pruneBelow ?? 0;
    log(`${corpus} pruning: ${JSON.stringify(pruning)} → ${eps}`);
    const wp = prune(w, eps);
    const pred = learned(wp, model, best.fs);
    const block: Record<string, unknown> = {
      chosenOnDev: { features: best.name, jackknife: best.jack, epochs: best.epochs, devF1: best.f1 },
      dev: { base: baseDev, learnedByEpoch: dev_ },
      test: {
        base: evaluate(test, (p) => p.base),
        baseAsSyllableCuts: evaluate(test, (p) => spansFrom(p, (i) => p.dictCut[i] === 1)),
        learned: evaluate(test, pred),
        learnedUnpruned: evaluate(test, learned(w, model, best.fs)).f1,
      },
      model: { full: sizeKB(w, 0), chosen: sizeKB(w, eps), pruneBelow: eps, pruningOnDev: pruning },
      speedMsPer1000Chars: { base: speed(test, model, null, best.fs), learned: speed(test, model, wp, best.fs) },
      errorsLeft: errorKinds(test, pred),
      misalignedGoldWords: misaligned,
    };
    // the same base and learned model scored on the OTHER test gold. The rebuilt text differs in a
    // handful of sentences (a tsheg before a shad after a re-joined ང word), so score only sentences
    // whose text is the same in both, and say how many were left out.
    const other = loadSplit(corpus === 'raw' ? work : nanhai, 'test');
    const pairs = test.map((x, i) => ({ x, o: other[i] })).filter(({ x, o }) => o && o.text === x.p.text);
    const sameOwn = pairs.map(({ x }) => x);
    const sameOther = pairs.map(({ x, o }) => ({ p: x.p, gold: o.words }));
    block.crossGold = {
      sentencesCompared: pairs.length,
      sentencesLeftOut: test.length - pairs.length,
      [`on ${corpus} test gold`]: { base: evaluate(sameOwn, (p) => p.base), learned: evaluate(sameOwn, pred) },
      [`on ${corpus === 'raw' ? 'consistent' : 'raw'} test gold`]: { base: evaluate(sameOther, (p) => p.base), learned: evaluate(sameOther, pred) },
    };
    results[corpus] = block;
    log(`${corpus}: ${JSON.stringify(block.test)}`);
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'summary.json'), `${JSON.stringify(results, null, 1)}\n`);
  console.log(JSON.stringify(results, null, 1));
}
