/**
 * Builds the segmenter dictionary: backend/src/utils/tibetan/segmenter/data.ts
 *
 * Run from `backend/` (it only needs ts-node, already a dev dependency there):
 *
 *   node -r ts-node/register/transpile-only ../tools/tibetan-segmenter/build-dictionary.ts \
 *     --nanhai <Esukhia/Corpora>/Nanhai/CORPUS_TEXT_UTF8SIG \
 *     --botok-data <clone of Esukhia/botok-data at c5e1d70> \
 *     --botok-data-2019 <folder with the files of Esukhia/botok-data at 5fb490f, see README.md>
 *
 * Add --check to write nothing and exit 1 if the committed data.ts is not what these inputs give.
 *
 * What goes in (see README.md and the NOTICE next to the generated file):
 *   - word counts from the TRAIN part of the Nanhai corpus (never dev or test),
 *   - word lists from botok-data (general pack + the 2019 Monlam Grand Dictionary list + verbs).
 * The same inputs always give the same file, byte for byte.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { GoldSentence, loadSplit } from './corpus';

// ---------- settings (tuned on the dev part only; see benchmark/research/segmenter/RESULTS.md) ----------
export interface Settings {
  /** A multi-syllable train word is kept only if its syllables are written as ONE word at least this often. */
  mergeShare: number;
  /** The same share for words that end in a case or clause particle (ནང་ལ, ཡིན་ན): these must be joined more often to stay. */
  particleMergeShare: number;
  /** A form like ངས or དེའི stays a word of its own only if gold leaves its fused particle unmarked at least this often. */
  unsplitAffixShare: number;
  /** Pronoun + fused case particle (ངས ཁོས དེར ང་ཚོའི) is always analysed as word + particle. */
  splitPronounCase: boolean;
  /** A train word seen fewer times than this is kept only when a dictionary also has it. */
  minCount: number;
  /** Dictionary-only words longer than this are left out (mostly phrases the corpus writes as several words). */
  maxDictOnlySyllables: number;
  /** Count given to a dictionary word that the train text never shows. */
  dictOnlyCount: number;
  /** Cost of a syllable that is no word. */
  unknownCost: number;
  /** Cost of guessing a word of 2, 3, 4 … syllables that is in no list. */
  guessCost: number[];
  /** Smoothing of the syllable position counts. */
  emitSmooth: number;
}
export const SETTINGS: Settings = {
  mergeShare: 0.35,
  particleMergeShare: 0.5,
  unsplitAffixShare: 0.5,
  splitPronounCase: true,
  minCount: 2,
  maxDictOnlySyllables: 3,
  dictOnlyCount: 0.5,
  unknownCost: 16,
  guessCost: [3, 6, 9],
  emitSmooth: 0.1,
};
const UNSEEN = 99;
/** Costs are stored in steps of 1/4, as one character each. */
export const COST_STEP = 0.25;
export const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz+-';

const AFFIXES = ['འི', 'ས', 'ར', 'འམ', 'འང', 'འོ'];
/** Case and clause particles that stand as their own syllable. */
const FINAL_PARTICLES = new Set('གི ཀྱི གྱི ཡི གིས ཀྱིས གྱིས ཡིས སུ རུ ཏུ དུ ན ལ ནས ལས ཀྱང ཡང འང ནི དང ཏེ སྟེ'.split(' '));
const WORD_OK = /^[\u0f40-\u0f84\u0f86-\u0fbc\u0f00]+(?:་[\u0f40-\u0f84\u0f86-\u0fbc\u0f00]+)*$/;

export const normWord = (t: string): string =>
  t.replace(/^\uFEFF/, '').normalize('NFC').trim().replace(/༌/g, '་').replace(/^་+|་+$/g, '');

const PRONOUNS = new Set(
  'ང ཁོ དེ འདི སུ ང་ཚོ ཁོ་ཚོ མོ་ཚོ དེ་ཚོ འདི་ཚོ ཁྱེད་ཚོ ཁྱོད་ཚོ ཁོང་ཚོ ང་རང་ཚོ ཁོ་རང་ཚོ ཁྱེད་རང་ཚོ ཁྱོད་རང་ཚོ ཁོང་རང་ཚོ'.split(' '),
);
/** ངས ཁོར དེའི འདིས སུས ང་ཚོས ཁོ་ཚོའི དེ་ཚོར … */
function isPronounWithCase(w: string): boolean {
  const m = /^(.*?)(འི|འོ|འམ|འང|ར|ས)$/.exec(w);
  return m !== null && PRONOUNS.has(m[1]);
}

export interface Counts {
  words: Map<string, number>;
  /** Word as written with its fused particle (ངས, དེའི) → how often gold marks the particle. */
  affixed: Map<string, number>;
  affixes: Map<string, number>;
  total: number;
}

/** Word and fused-particle counts of gold sentences. */
export function countWords(sents: GoldSentence[]): Counts {
  const words = new Map<string, number>();
  const affixes = new Map<string, number>();
  const affixed = new Map<string, number>();
  let total = 0;
  for (const s of sents) {
    const starts = new Set(s.words.map((w) => w.s));
    let hostStart = -1;
    s.wordsSplit.forEach((w, i) => {
      const t = normWord(s.forms[i]);
      if (!starts.has(w.s)) {
        if (AFFIXES.includes(t)) {
          affixes.set(t, (affixes.get(t) || 0) + 1);
          total++;
          const whole = normWord(s.text.slice(hostStart, w.e));
          if (hostStart >= 0 && WORD_OK.test(whole)) affixed.set(whole, (affixed.get(whole) || 0) + 1);
        }
        return;
      }
      hostStart = w.s;
      if (!WORD_OK.test(t)) return;
      words.set(t, (words.get(t) || 0) + 1);
      total++;
    });
  }
  return { words, affixes, affixed, total };
}

/** How often the syllables of each candidate word stand next to each other in the text, as one word or not. */
export function countOccurrences(sents: GoldSentence[], isCandidate: (w: string) => boolean, maxK = 8): Map<string, number> {
  const occ = new Map<string, number>();
  for (const s of sents) {
    let chain: string[] = [];
    const run = (): void => {
      for (let i = 0; i < chain.length; i++) {
        let key = chain[i];
        for (let k = 2; k <= maxK && i + k <= chain.length; k++) {
          key += '་' + chain[i + k - 1];
          if (isCandidate(key)) occ.set(key, (occ.get(key) || 0) + 1);
        }
      }
      chain = [];
    };
    let prevEnd = -1;
    const starts = new Set(s.words.map((w) => w.s));
    s.wordsSplit.forEach((w, i) => {
      if (!starts.has(w.s)) { run(); prevEnd = -1; return; } // a fused particle breaks the chain
      const joined = prevEnd >= 0 && w.s === prevEnd + 1 && /[་༌]/.test(s.text[prevEnd]);
      if (!joined) run();
      for (const syl of normWord(s.forms[i]).split('་')) chain.push(syl);
      prevEnd = w.e;
    });
    run();
  }
  return occ;
}

// ---------- dictionary sources ----------
export interface SourceFile { repo: string; file: string; words: number }

function readList(file: string, into: Set<string>): number {
  let n = 0;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const l = line.replace(/^\uFEFF/, '');
    if (!l.trim() || l.startsWith('#')) continue;
    const w = normWord(l.split('\t')[0]);
    if (!WORD_OK.test(w)) continue;
    into.add(w);
    n++;
  }
  return n;
}

export function loadDictionarySources(botokData: string, botok2019: string): { words: Set<string>; files: SourceFile[] } {
  const words = new Set<string>();
  const files: SourceFile[] = [];
  const add = (repo: string, base: string, rel: string): void => {
    files.push({ repo, file: rel, words: readList(path.join(base, rel), words) });
  };
  const g = 'dialect_packs/general';
  for (const f of ['tsikchen', 'ancient', 'dagdra', 'exceptions', 'uncompound_lexicon']) add('Esukhia/botok-data@c5e1d70', botokData, `${g}/dictionary/words/${f}.tsv`);
  add('Esukhia/botok-data@c5e1d70', botokData, `${g}/dictionary/words_non_inflected/particles.tsv`);
  add('Esukhia/botok-data@c5e1d70', botokData, `${g}/adjustments/words/word.tsv`);
  // The 2019 files; accepted either with their repo paths or flattened (entry_data_mgd.tsv …).
  for (const [rel, flat] of [['words_bo/mgd.txt', 'words_bo_mgd.txt'], ['entry_data/mgd.tsv', 'entry_data_mgd.tsv'], ['entry_data/tc.tsv', 'entry_data_tc.tsv'], ['words_bo/verbs.txt', 'words_bo_verbs.txt']]) {
    const p = fs.existsSync(path.join(botok2019, rel)) ? rel : flat;
    files.push({ repo: 'Esukhia/botok-data@5fb490f', file: rel, words: readList(path.join(botok2019, p), words) });
  }
  return { words, files };
}

// ---------- model ----------
export interface BuiltModel {
  /** word → cost */
  cost: Map<string, number>;
  affixCost: Map<string, number>;
  /** syllable → [first, middle, last] cost, only for syllables seen in a train word of 2+ syllables */
  emit: Map<string, [number, number, number]>;
  unseenEmit: [number, number, number];
  stats: Record<string, number>;
  cfg: Settings;
}

const quant = (c: number): number => Math.max(0, Math.min(ALPHABET.length - 1, Math.round(c / COST_STEP)));

export function buildModel(train: GoldSentence[], dict: Set<string>, cfg: Settings = SETTINGS): BuiltModel {
  const { words, affixes, affixed, total } = countWords(train);
  const occ = countOccurrences(train, (w) => words.has(w) || dict.has(w));
  const cost = new Map<string, number>();
  const stats = { trainTokens: total, trainTypes: words.size, keptTrain: 0, droppedMostlySplit: 0, droppedSeenOnce: 0, droppedAffixedForm: 0, dictOnly: 0, dictDroppedSplitInTrain: 0, dictDroppedLong: 0 };
  for (const [w, c] of words) {
    const multi = w.includes('་');
    const need = multi && FINAL_PARTICLES.has(w.slice(w.lastIndexOf('་') + 1)) ? cfg.particleMergeShare : cfg.mergeShare;
    if (multi && c / (occ.get(w) ?? c) < need) { stats.droppedMostlySplit++; continue; }
    // ངས / དེའི written as one word although gold mostly marks the fused particle: let the particle be found
    if (c / (c + (affixed.get(w) || 0)) < cfg.unsplitAffixShare) { stats.droppedAffixedForm++; continue; }
    // ངས / ཁོས / དེར / ང་ཚོའི: a pronoun with a fused case particle is never a word of its own, even where
    // gold leaves the particle unmarked (the spoken files often do).
    if (cfg.splitPronounCase && isPronounWithCase(w)) { stats.droppedAffixedForm++; continue; }
    if (c < cfg.minCount && !dict.has(w)) { stats.droppedSeenOnce++; continue; }
    cost.set(w, -Math.log(c / total));
    stats.keptTrain++;
  }
  for (const w of dict) {
    if (words.has(w)) continue;
    if ((occ.get(w) || 0) > 0) { stats.dictDroppedSplitInTrain++; continue; }
    if (w.split('་').length > cfg.maxDictOnlySyllables) { stats.dictDroppedLong++; continue; }
    cost.set(w, -Math.log(cfg.dictOnlyCount / total));
    stats.dictOnly++;
  }
  const affixCost = new Map<string, number>();
  for (const a of AFFIXES) affixCost.set(a, -Math.log((affixes.get(a) || 0.5) / total));

  // position of each syllable inside words of 2+ syllables; every word type counts once
  const rows = new Map<string, [number, number, number]>();
  const tot = [0, 0, 0];
  for (const w of words.keys()) {
    const ss = w.split('་');
    if (ss.length < 2) continue;
    ss.forEach((s, i) => {
      const pos = i === 0 ? 0 : i === ss.length - 1 ? 2 : 1;
      let r = rows.get(s);
      if (!r) rows.set(s, (r = [0, 0, 0]));
      r[pos]++;
      tot[pos]++;
    });
  }
  const allSyl = new Set<string>(rows.keys());
  for (const w of cost.keys()) for (const s of w.split('་')) allSyl.add(s);
  const denom = tot.map((t) => t + cfg.emitSmooth * allSyl.size);
  const emit = new Map<string, [number, number, number]>();
  for (const [s, r] of rows) emit.set(s, [0, 1, 2].map((k) => -Math.log((r[k] + cfg.emitSmooth) / denom[k])) as [number, number, number]);
  // A syllable never seen inside a train word does not join a guessed word: a misspelled syllable then
  // stays one unknown token and cannot pull its neighbours into a wrong word. (Costs dev F1 0.07.)
  const unseenEmit: [number, number, number] = [UNSEEN, UNSEEN, UNSEEN];
  return { cost, affixCost, emit, unseenEmit, stats, cfg };
}

/**
 * Text form of the model (see dictionary.ts for the reader).
 *   line 1: JSON header (settings and small tables)
 *   line 2: words, sorted, front-coded: <shared-prefix length><rest of the word><cost>, no separator
 *           (length and cost are one ALPHABET character each; the word part is Tibetan, so it cannot clash)
 *   line 3: syllables with position costs, same coding with three cost characters
 */
export function encodeModel(m: BuiltModel): string {
  const idx = (n: number): string => ALPHABET[Math.min(n, ALPHABET.length - 1)];
  const front = (sorted: string[], tail: (w: string) => string): string => {
    let prev = '';
    let out = '';
    for (const w of sorted) {
      let p = 0;
      const max = Math.min(prev.length, w.length, ALPHABET.length - 1);
      while (p < max && prev.charCodeAt(p) === w.charCodeAt(p)) p++;
      out += idx(p) + w.slice(p) + tail(w);
      prev = w;
    }
    return out;
  };
  const header = {
    format: 1,
    step: COST_STEP,
    unknown: m.cfg.unknownCost,
    guess: m.cfg.guessCost,
    affix: Object.fromEntries([...m.affixCost].map(([a, c]) => [a, Math.round(c * 100) / 100])),
    unseen: m.unseenEmit.map((c) => Math.round(c * 100) / 100),
  };
  const words = [...m.cost.keys()].sort();
  const syls = [...m.emit.keys()].sort();
  return [
    JSON.stringify(header),
    front(words, (w) => idx(quant(m.cost.get(w) as number))),
    front(syls, (s) => (m.emit.get(s) as number[]).map((c) => idx(quant(c))).join('')),
  ].join('\n');
}

function arg(name: string): string {
  const i = process.argv.indexOf('--' + name);
  if (i < 0 || !process.argv[i + 1]) {
    console.error(`missing --${name}. See the comment at the top of this file.`);
    process.exit(2);
  }
  return process.argv[i + 1];
}

if (require.main === module) {
  const nanhai = arg('nanhai');
  const { words: dict, files } = loadDictionarySources(arg('botok-data'), arg('botok-data-2019'));
  const train = loadSplit(nanhai, 'train');
  const model = buildModel(train, dict);
  const data = encodeModel(model);
  const outDir = path.resolve(__dirname, '../../backend/src/utils/tibetan/segmenter');
  const ts =
    '// GENERATED by tools/tibetan-segmenter/build-dictionary.ts. Do not edit by hand.\n' +
    '// Sources and credits: see NOTICE.md in this folder.\n' +
    'export const DICTIONARY_DATA: string =\n  ' +
    JSON.stringify(data).replace(/\\n/g, '\\n" +\n  "') +
    ';\n';
  const outFile = path.join(outDir, 'data.ts');
  if (process.argv.includes('--check')) {
    // --check: write nothing, only say whether the committed file is what these inputs give
    // a Windows checkout has CRLF line ends (core.autocrlf); the generated text is the same
    const same = fs.existsSync(outFile) && fs.readFileSync(outFile, 'utf8').replace(/\r\n/g, '\n') === ts;
    console.log(same ? 'data.ts is up to date' : 'data.ts DIFFERS from what these inputs build');
    process.exit(same ? 0 : 1);
  }
  fs.writeFileSync(outFile, ts);
  const gz = zlib.gzipSync(Buffer.from(data, 'utf8'), { level: 9 }).length;
  console.log(JSON.stringify({ ...model.stats, words: model.cost.size, syllableRows: model.emit.size, utf8Bytes: Buffer.byteLength(data), gzipBytes: gz }, null, 1));
  console.log('sources:');
  for (const f of files) console.log(`  ${f.repo}  ${f.file}  ${f.words} entries`);
}
