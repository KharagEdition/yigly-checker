/**
 * Scores word segmenters against the Nanhai corpus (Esukhia, CC-BY-4.0; not in this repo).
 *
 * Run from `backend/`:
 *   node -r ts-node/register/transpile-only ../benchmark/research/segmenter/nanhai-eval.ts \
 *     --nanhai <.../Nanhai/CORPUS_TEXT_UTF8SIG> --split dev|test \
 *     [--prototype-dict <dict.txt.gz of the October prototype>] \
 *     [--dump <sentences.json>]   write the sentences, for run_botok_nanhai.py
 *     [--botok <botok_out.json>]  score botok's saved output
 *     [--errors 30]               print the most frequent kinds of disagreement (dev only)
 *     [--speed]                   time the segmenters
 *     [--write-regression <file>] write the small regression set used by the unit test (dev split only)
 *
 * The split is by file name hash (tools/tibetan-segmenter/corpus.ts): 10% test, 10% dev, 80% train.
 * Three scores per system, all on words (a word is right when the same span is a gold word):
 *   as-is       fused particles (འི ས ར འམ འང འོ) count as part of their word
 *   split       fused particles count as words of their own
 *   normalised  as-is, after cutting final case/clause particles off in BOTH gold and output
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getDefaultModel, segment, Token } from '../../../backend/src/utils/tibetan/segmenter';
import { addScore, GoldSentence, loadSplit, newScore, normaliseParticles, prf, Score, Span, tibetanSpans } from '../../../tools/tibetan-segmenter/corpus';

const argv = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = argv.indexOf('--' + name);
  return i < 0 ? undefined : argv[i + 1] ?? '';
};
const has = (name: string): boolean => argv.includes('--' + name);

interface Pred { words: Span[]; wordsSplit: Span[] }
type System = (text: string) => Pred;

function fromTokens(text: string, toks: Token[]): Pred {
  const words: Span[] = [];
  const wordsSplit: Span[] = [];
  for (const t of toks) {
    if (t.kind !== 'word' && t.kind !== 'particle' && t.kind !== 'unknown') continue;
    tibetanSpans(text, t.start, t.end, words);
    if (t.affix) {
      tibetanSpans(text, t.start, t.affix.start, wordsSplit);
      tibetanSpans(text, t.affix.start, t.end, wordsSplit);
    } else tibetanSpans(text, t.start, t.end, wordsSplit);
  }
  return { words, wordsSplit };
}

/** A system that only gives token spans and marks fused particles as separate tokens (prototype, botok). */
function fromSpans(text: string, toks: { s: number; e: number; affix?: boolean }[]): Pred {
  const words: Span[] = [];
  const wordsSplit: Span[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.affix && words.length && words[words.length - 1].e === t.s) {
      // glue the fused particle back to its host for the "as-is" score
      const tmp: Span[] = [];
      tibetanSpans(text, t.s, t.e, tmp);
      if (tmp.length) words[words.length - 1].e = tmp[tmp.length - 1].e;
    } else tibetanSpans(text, t.s, t.e, words);
    tibetanSpans(text, t.s, t.e, wordsSplit);
  }
  return { words, wordsSplit };
}

interface Result { asIs: Score; split: Score; norm: Score }
function evaluate(sents: GoldSentence[], sys: System): Result {
  const r = { asIs: newScore(), split: newScore(), norm: newScore() };
  for (const s of sents) {
    const p = sys(s.text);
    addScore(r.asIs, s.words, p.words);
    addScore(r.split, s.wordsSplit, p.wordsSplit);
    addScore(r.norm, normaliseParticles(s.text, s.words), normaliseParticles(s.text, p.words));
  }
  return r;
}
const pct = (x: number): string => (x * 100).toFixed(2);
function row(name: string, r: Result): string {
  const a = prf(r.asIs), b = prf(r.split), c = prf(r.norm);
  return `| ${name} | ${pct(a.p)} | ${pct(a.r)} | ${pct(a.f1)} | ${pct(a.sent)} | ${pct(b.f1)} | ${pct(b.sent)} | ${pct(c.f1)} | ${pct(c.sent)} |`;
}

/** Regions where gold and predicted spans differ, as "gold words => predicted words". */
function diffs(text: string, gold: Span[], pred: Span[]): string[] {
  const out: string[] = [];
  let gi = 0, pi = 0;
  while (gi < gold.length && pi < pred.length) {
    if (gold[gi].s === pred[pi].s && gold[gi].e === pred[pi].e) { gi++; pi++; continue; }
    const g0 = gi, p0 = pi;
    let ge = gold[gi].e, pe = pred[pi].e;
    while (ge !== pe) {
      if (ge < pe) { gi++; if (gi >= gold.length) break; ge = gold[gi].e; } else { pi++; if (pi >= pred.length) break; pe = pred[pi].e; }
    }
    gi++; pi++;
    out.push(gold.slice(g0, gi).map((w) => text.slice(w.s, w.e)).join(' ') + ' => ' + pred.slice(p0, pi).map((w) => text.slice(w.s, w.e)).join(' '));
  }
  return out;
}

function errorKinds(sents: GoldSentence[], top: number): void {
  const model = getDefaultModel();
  const inDict = (w: string): boolean => model.cost.has(w.replace(/༌/g, '་'));
  const stem = (w: string): string => w.replace(/(འི|འོ|འམ|འང)$/, '');
  const kinds = new Map<string, { n: number; ex: Map<string, number> }>();
  let total = 0;
  for (const s of sents) {
    for (const d of diffs(s.text, s.words, fromTokens(s.text, segment(s.text)).words)) {
      const [g, p] = d.split(' => ').map((x) => x.split(' '));
      let kind: string;
      if (p.length === 1 && g.length > 1) {
        const w = stem(p[0]);
        const last = w.slice(w.lastIndexOf('་') + 1);
        if (/^(གི|ཀྱི|གྱི|ཡི|གིས|ཀྱིས|གྱིས|ཡིས|སུ|རུ|ཏུ|དུ|ན|ལ|ནས|ལས|ཀྱང|ཡང|ནི|དང|ཏེ|སྟེ)$/.test(last)) kind = 'joined: word + particle that gold writes apart (dictionary has the pair)';
        else if (inDict(w) || inDict(w.replace(/[རས]$/, ''))) kind = 'joined: dictionary word that gold writes as ' + g.length + ' words here';
        else kind = 'joined: guessed word (not in the dictionary)';
      } else if (g.length === 1 && p.length > 1) {
        const w = stem(g[0]);
        const n = w.split('་').length;
        const last = w.slice(w.lastIndexOf('་') + 1);
        if (inDict(w)) kind = 'cut: dictionary word, lost to more frequent shorter words';
        else if (/^(གི|ཀྱི|གྱི|ཡི|གིས|ཀྱིས|གྱིས|ཡིས|སུ|རུ|ཏུ|དུ|ན|ལ|ནས|ལས|ཀྱང|ཡང|ནི|དང|ཏེ|སྟེ)$/.test(last)) kind = 'cut: gold joins word + particle here';
        else if (w.split('་').some((x) => !model.syllables.has(x))) kind = 'cut: word with a syllable we never saw (name / loan / typo)';
        else if (/^(མི|མ)་/.test(w) && n === 2) kind = 'cut: negation མི/མ + verb not in the dictionary';
        else if (/^(པ|བ|པོ|བོ|མ|མོ|མཁན|ཅན|ཚོ|རྒྱུ|ཡ|ས|དུས|སྟངས|ཚུལ|ཤོས)$/.test(last)) kind = 'cut: word + ending (པ བ མ མཁན ཅན ཚོ རྒྱུ ཡ …) not in the dictionary';
        else kind = `cut: ${n}-syllable word not in the dictionary (compound / name)`;
      } else kind = 'boundary moved (both sides have several words)';
      let e = kinds.get(kind);
      if (!e) kinds.set(kind, (e = { n: 0, ex: new Map() }));
      e.n++;
      e.ex.set(d, (e.ex.get(d) || 0) + 1);
      total++;
    }
  }
  console.log(`\nDisagreements with gold (as-is): ${total} regions\n`);
  console.log('| # | Kind | Count | Share | Most frequent examples (gold => ours) |');
  console.log('|---|---|---|---|---|');
  let i = 0;
  for (const [k, e] of [...kinds].sort((a, b) => b[1].n - a[1].n)) {
    const ex = [...e.ex].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([d, c]) => `${d} (${c})`).join('; ');
    console.log(`| ${++i} | ${k} | ${e.n} | ${pct(e.n / total)}% | ${ex} |`);
  }
  const all = new Map<string, number>();
  for (const e of kinds.values()) for (const [d, c] of e.ex) all.set(d, c);
  console.log(`\nTop ${top} single disagreements (gold => ours):\n`);
  [...all].sort((a, b) => b[1] - a[1]).slice(0, top).forEach(([d, c], n) => console.log(`${n + 1}. ${d} — ${c}`));
}

/** Gold notation of a sentence: words separated by spaces, a fused particle after "-" (རིག་པ-འི). */
function goldNotation(s: GoldSentence): string {
  const hostEnds = new Set(s.words.map((w) => w.e));
  let out = '';
  for (const w of s.wordsSplit) out += s.text.slice(w.s, w.e) + (hostEnds.has(w.e) ? ' ' : '-');
  return out.trim();
}

/**
 * The regression set: from every 3rd dev file, the first sentence of 6 to 14 words that has a fused
 * particle and that the segmenter cuts exactly as gold does. Small quotes only, never the corpus.
 */
function writeRegression(sents: GoldSentence[], file: string): void {
  const picked: { file: string; text: string; gold: string }[] = [];
  const files = [...new Set(sents.map((s) => s.file))].sort();
  for (let f = 0; f < files.length; f += 3) {
    const hit = sents.find((s) => {
      if (s.file !== files[f] || s.words.length < 6 || s.words.length > 14 || s.wordsSplit.length === s.words.length) return false;
      if (/[^ༀ-࿿ ]/.test(s.text)) return false; // Tibetan and spaces only
      const p = fromTokens(s.text, segment(s.text));
      const same = (a: Span[], b: Span[]): boolean => a.length === b.length && a.every((x, i) => x.s === b[i].s && x.e === b[i].e);
      return same(p.words, s.words) && same(p.wordsSplit, s.wordsSplit);
    });
    if (hit) picked.push({ file: hit.file, text: hit.text.trim(), gold: goldNotation(hit) });
  }
  const doc = {
    credit:
      'Sentences quoted from the Nanhai corpus, (c) Esukhia, CC-BY-4.0, https://github.com/Esukhia/Corpora (Nanhai). ' +
      'Segmentation by Esukhia. "gold" is their notation: words separated by spaces, a fused particle after "-".',
    how: 'Written by benchmark/research/segmenter/nanhai-eval.ts --split dev --write-regression. Dev split only.',
    sentences: picked,
  };
  // a .ts file: backend/.gitignore keeps every *.json out of the repo (service-account keys)
  const header = '// Written by benchmark/research/segmenter/nanhai-eval.ts --write-regression. Do not edit by hand.';
  fs.writeFileSync(file, [header, 'export const GOLD = ' + JSON.stringify(doc, null, 1) + ';', ''].join(String.fromCharCode(10)));
  console.log(`wrote ${picked.length} sentences to ${file}`);
}

async function main(): Promise<void> {
  const dir = opt('nanhai');
  const split = (opt('split') ?? 'dev') as 'dev' | 'test';
  if (!dir || (split !== 'dev' && split !== 'test')) {
    console.error('usage: see the comment at the top of this file');
    process.exit(2);
  }
  const sents = loadSplit(dir, split);
  const files = new Set(sents.map((s) => s.file)).size;
  const chars = sents.reduce((a, s) => a + s.text.length, 0);
  const words = sents.reduce((a, s) => a + s.words.length, 0);
  console.log(`Nanhai ${split}: ${files} files, ${sents.length} sentences, ${words} words, ${chars} characters\n`);

  if (opt('dump')) {
    fs.writeFileSync(opt('dump') as string, JSON.stringify(sents.map((s) => s.text)));
    console.log(`wrote ${sents.length} sentences to ${opt('dump')}`);
    return;
  }

  if (opt('write-regression')) {
    writeRegression(sents, opt('write-regression') as string);
    return;
  }

  const systems: [string, System][] = [['New segmenter', (t) => fromTokens(t, segment(t))]];
  let protoSeg: ((t: string) => { start: number; end: number; isWord: boolean }[]) | undefined;
  const protoDict = opt('prototype-dict');
  if (protoDict) {
    // the prototype is an ES module; load it without letting TypeScript turn import() into require()
    const load = new Function('p', 'return import(p)') as (p: string) => Promise<{ segment: typeof protoSeg; loadDict: (p: string) => unknown }>;
    const proto = await load('file://' + path.resolve(__dirname, 'segment.mjs').split(path.sep).join('/'));
    proto.loadDict(protoDict);
    protoSeg = proto.segment;
    // the prototype has no affix marks: a fused particle is always inside its word
    systems.push(['October prototype', (t) => fromSpans(t, (protoSeg as NonNullable<typeof protoSeg>)(t).filter((x) => x.isWord).map((x) => ({ s: x.start, e: x.end })))]);
  }
  const botokFile = opt('botok');
  if (botokFile) {
    // [[text, start, end, isAffix, isWordLike], …] per sentence, from run_botok_nanhai.py
    const out = JSON.parse(fs.readFileSync(botokFile, 'utf8')) as [string, number, number, boolean, boolean][][];
    if (out.length !== sents.length) throw new Error(`botok output has ${out.length} sentences, expected ${sents.length}`);
    const byText = new Map<string, [string, number, number, boolean, boolean][]>();
    sents.forEach((s, i) => byText.set(s.text, out[i]));
    systems.push(['botok 1.1.7 (general pack)', (t) => fromSpans(t, (byText.get(t) ?? []).filter((x) => x[4]).map((x) => ({ s: x[1], e: x[2], affix: x[3] })))]);
  }

  console.log('| System | P | R | F1 | Sentences exact | F1 (split) | Exact (split) | F1 (normalised) | Exact (normalised) |');
  console.log('|---|---|---|---|---|---|---|---|---|');
  for (const [name, sys] of systems) console.log(row(name, evaluate(sents, sys)));

  if (has('speed')) {
    const texts = sents.map((s) => s.text);
    const time = (fn: (t: string) => unknown): number => {
      const runs: number[] = [];
      for (let r = 0; r < 7; r++) {
        const t0 = performance.now();
        for (const t of texts) fn(t);
        runs.push(((performance.now() - t0) / chars) * 1000);
      }
      return runs.sort((a, b) => a - b)[3];
    };
    console.log(`\nSpeed, median of 7 runs over the ${split} sentences (${chars} characters):`);
    console.log(`  new segmenter      ${time((t) => segment(t)).toFixed(3)} ms per 1,000 characters`);
    if (protoSeg) console.log(`  October prototype  ${time(protoSeg).toFixed(3)} ms per 1,000 characters`);
    const whole = texts.join(' ');
    const t0 = performance.now();
    const n = segment(whole).length;
    console.log(`  one string of ${whole.length} characters: ${(performance.now() - t0).toFixed(0)} ms, ${n} tokens`);
  }
  if (opt('errors') !== undefined) errorKinds(sents, Number(opt('errors')) || 30);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
