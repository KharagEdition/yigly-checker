/**
 * Tibetan word segmenter (src/utils/tibetan/segmenter): lossless tiling for any input, fused particles,
 * unknown syllables, mixed scripts, lookup-only normalisation, extra words, and a small gold regression set.
 */
import fs from 'fs';
import path from 'path';
import { createSegmenter, getDefaultModel, isKnownWord, loadModel, segment, segmentWith, withWords, wordCost, wordKey } from '../../src/utils/tibetan/segmenter';
import type { Model, Token } from '../../src/utils/tibetan/segmenter';
import { lookupForm } from '../../src/utils/tibetan/segmenter/chars';
import { GOLD } from './tibetan-segmenter.gold';

const show = (toks: Token[]): string =>
  toks
    .filter((t) => t.kind === 'word' || t.kind === 'particle' || t.kind === 'unknown')
    .map((t) => {
      const body = t.text.replace(/[་༌]+$/, '');
      if (!t.affix) return body;
      const cut = t.affix.start - t.start;
      return body.slice(0, cut) + '-' + body.slice(cut);
    })
    .join(' ');

/** Every token is an exact slice, the slices follow each other with no gap, and they cover the text. */
function expectTiles(text: string, toks: Token[]): void {
  let pos = 0;
  for (const t of toks) {
    if (t.start !== pos || t.end <= t.start || text.slice(t.start, t.end) !== t.text) {
      throw new Error(`bad token at ${pos}: ${JSON.stringify(t)} in ${JSON.stringify(text.slice(0, 80))}`);
    }
    if (t.affix && !(t.affix.start > t.start && t.affix.end <= t.end && text.slice(t.affix.start, t.affix.end) === t.affix.text)) {
      throw new Error(`bad affix: ${JSON.stringify(t)}`);
    }
    pos = t.end;
  }
  if (pos !== text.length) throw new Error(`tokens stop at ${pos}, text has ${text.length}`);
  if (toks.map((t) => t.text).join('') !== text) throw new Error('joined tokens differ from the text');
}

/** Small seeded generator, so a failure can be repeated. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const reviewed = fs
  .readFileSync(path.resolve(__dirname, '../../../benchmark/data/grammar/bo.jsonl'), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l) as { input: string; expected: string });

describe('segment(): lossless for any input', () => {
  it('tiles the 734 reviewed benchmark inputs and their corrected forms', () => {
    expect(reviewed.length).toBeGreaterThanOrEqual(700);
    for (const r of reviewed) {
      expectTiles(r.input, segment(r.input));
      expectTiles(r.expected, segment(r.expected));
      expectTiles(r.input, segment(r.input, { splitAffixes: true }));
    }
  });

  it('tiles edge cases: empty, spaces only, lone marks, lone surrogates', () => {
    expect(segment('')).toEqual([]);
    for (const t of [' ', '   \n\t ', '་', '་་་', '།', '༄༅། །', 'ཀ', 'ཀ་', '་ཀ', 'ཀ༌ཁ', 'ྐྵ', '\ud83d', '\ude00ཀ', 'a', '0', '༠', 'ཨོཾ་མ་ཎི་པདྨེ་ཧཱུྃ།', '\u0000\uffff', 'ཀ\u200bཁ', '\u0f39\u0f71', 'ༀ']) {
      expectTiles(t, segment(t));
      expectTiles(t, segment(t, { splitAffixes: true }));
    }
  });

  it('tiles 600 random strings of Tibetan, marks, digits, Latin, Chinese, emoji and broken surrogates', () => {
    const next = rng(20261204);
    const pools = [
      'ཀཁགངཅཆཇཉཏཐདནཔཕབམཙཚཛཝཞཟའཡརལཤསཧཨ',
      'ིེོུྱྲླྭཱྀཾཿ྄',
      '་་་་།༌༎༔༄༅༼༽',
      ' \n\t\u00a0\u200b',
      '༠༡༢༣༤༥༦༧༨༩0123456789.,',
      'abcXYZ-_/:;!?()[]"\'',
      '你好藏语，。《》',
      '😀🙏\ud83d\ude00\ud83d\ude00',
    ];
    const real = reviewed.map((r) => r.input);
    for (let n = 0; n < 600; n++) {
      let s = '';
      const len = Math.floor(next() * 60);
      for (let i = 0; i < len; i++) {
        const r = next();
        if (r < 0.15) s += real[Math.floor(next() * real.length)].slice(0, Math.floor(next() * 30));
        else {
          const pool = pools[Math.floor(next() * pools.length)];
          s += pool[Math.floor(next() * pool.length)]; // may cut a surrogate pair in two: on purpose
        }
      }
      expectTiles(s, segment(s));
      expectTiles(s, segment(s, { splitAffixes: true }));
    }
  });

  it('tiles real sentences after damage: a tsheg removed, a letter removed, two letters swapped', () => {
    const next = rng(7);
    for (const r of reviewed.slice(0, 300)) {
      const t = r.expected;
      const i = Math.floor(next() * Math.max(1, t.length - 1));
      const damaged = [t.replace('་', ''), t.slice(0, i) + t.slice(i + 1), t.slice(0, i) + t[i + 1] + t[i] + t.slice(i + 2), t.replace(/་/g, ''), t.replace(/།/g, '')];
      for (const d of damaged) expectTiles(d, segment(d));
    }
  });

  it('never throws on a non-string and stays fast on very long text', () => {
    expect(segment(undefined as unknown as string)).toEqual([]);
    expect(segment(null as unknown as string)).toEqual([]);
    expectTiles('42', segment(42 as unknown as string));
    const long = reviewed.map((r) => r.expected).join(' ').repeat(12); // about 400,000 characters
    expect(long.length).toBeGreaterThan(300000);
    const t0 = Date.now();
    const toks = segment(long);
    const ms = Date.now() - t0;
    expectTiles(long, toks);
    expect(ms).toBeLessThan(5000); // about 60 ms on a laptop; the bound only catches a quadratic blow-up
    const noBreaks = 'བོད་སྐད་'.repeat(50000); // one chunk of 100,000 syllables, no shad
    expectTiles(noBreaks, segment(noBreaks));
    const oneSyllable = 'ཀ'.repeat(100000); // no tsheg at all
    const one = segment(oneSyllable);
    expectTiles(oneSyllable, one);
    expect(one).toHaveLength(1);
    expect(one[0].kind).toBe('unknown');
  });
});

describe('segment(): words, particles, kinds', () => {
  it('groups syllables into dictionary words and keeps particles apart', () => {
    expect(show(segment('བོད་ཀྱི་སྐད་ཡིག་ནི་རིག་གནས་ཀྱི་གཞི་རྩ་ཡིན།'))).toBe('བོད ཀྱི སྐད་ཡིག ནི རིག་གནས ཀྱི གཞི་རྩ ཡིན');
    const toks = segment('བོད་ཀྱི་སྐད་ཡིག');
    expect(toks.map((t) => [t.text, t.kind, t.known])).toEqual([
      ['བོད་', 'word', true],
      ['ཀྱི་', 'particle', true],
      ['སྐད་ཡིག', 'word', true],
    ]);
  });

  it('keeps the trailing tsheg inside the token and gives punctuation, spaces, numbers and other scripts their own tokens', () => {
    const text = 'Hello བོད་སྐད 2024 ལོ། 你好 😀 ༡༩༥༩ལོར། 1,000.5';
    const toks = segment(text);
    expectTiles(text, toks);
    expect(toks.map((t) => `${t.text}/${t.kind}`)).toEqual([
      'Hello/other', ' /space', 'བོད་སྐད/word', ' /space', '2024/number', ' /space', 'ལོ/word', '།/punctuation', ' /space',
      '你好/other', ' /space', '😀/other', ' /space', '༡༩༥༩/number', 'ལོར/word', '།/punctuation', ' /space', '1,000.5/number',
    ]);
    expect(toks.filter((t) => t.kind !== 'word').every((t) => t.known === false)).toBe(true);
  });

  it('gives a stray tsheg and Tibetan marks the punctuation kind', () => {
    expect(segment('་༄༅།').map((t) => t.kind)).toEqual(['punctuation', 'punctuation']);
    expect(segment('བོད་་ཡིན').map((t) => t.text)).toEqual(['བོད་་', 'ཡིན']); // a doubled tsheg stays with its syllable
  });
});

describe('segment(): fused particles (འི ས ར འམ འང འོ)', () => {
  it('keeps the word and its fused particle in one token with an affix field', () => {
    const text = 'ངའི་དེབ།';
    const [w] = segment(text);
    expect(w).toMatchObject({ text: 'ངའི་', start: 0, end: 4, kind: 'word', known: true });
    expect(w.affix).toEqual({ text: 'འི', start: 1, end: 3 });
    expect(text.slice(w.affix!.start, w.affix!.end)).toBe('འི');
  });

  it('finds each of the six fused particles', () => {
    expect(show(segment('ངས་བྲིས།'))).toBe('ང-ས བྲིས');
    expect(show(segment('སློབ་གྲྭར་འགྲོ།'))).toBe('སློབ་གྲྭ-ར འགྲོ');
    expect(show(segment('དེའི་ནང་དུ།'))).toBe('དེ-འི ནང དུ');
    expect(show(segment('བཤད་པའང་ཡོད།'))).toBe('བཤད་པ-འང ཡོད');
    expect(show(segment('ཁོའམ་ང་།'))).toBe('ཁོ-འམ ང');
    expect(show(segment('བྱེད་པའོ།'))).toBe('བྱེད་པ-འོ');
  });

  it('puts back the འ a word loses before a fused particle (མཐའ + འི = མཐའི, མཐའ + ར = མཐར)', () => {
    const a = segment('མཐའི་')[0];
    expect(a.known).toBe(true);
    expect(a.affix?.text).toBe('འི');
    const b = segment('ནམ་མཁར་')[0];
    expect(b.text).toBe('ནམ་མཁར་');
    expect(b.affix?.text).toBe('ར');
  });

  it('does not see a fused particle in a plain word that ends in ས or ར', () => {
    for (const w of ['ནས་', 'ལས་', 'དུས་', 'གནས་', 'ཤེས་', 'སྐོར་', 'ཕྱིར་', 'བོད་སྐད་']) {
      const toks = segment(w);
      expect(toks).toHaveLength(1);
      expect(toks[0].affix).toBeUndefined();
    }
  });

  it('does not take ས as a particle after a closed syllable (ཟས + ས is not a spelling)', () => {
    const t = segment('ཁ་ལག་ཟསས་སོང་།').find((x) => x.text.startsWith('ཟསས'))!;
    expect(t.kind).toBe('unknown');
    expect(t.affix).toBeUndefined();
  });

  it('splitAffixes: true gives the particle its own token and is still lossless', () => {
    const text = 'ངའི་དེབ་དེར་བཞག';
    const toks = segment(text, { splitAffixes: true });
    expectTiles(text, toks);
    expect(toks.map((t) => `${t.text}/${t.kind}`)).toEqual(['ང/word', 'འི་/particle', 'དེབ་/word', 'དེ/word', 'ར་/particle', 'བཞག/word']);
    expect(toks.every((t) => t.affix === undefined)).toBe(true);
  });
});

describe('segment(): text with mistakes', () => {
  it('marks a misspelled syllable unknown and leaves the words around it as they were', () => {
    const good = show(segment('ངས་དེ་རིང་སློབ་གྲྭར་འགྲོ་གི་ཡིན།'));
    expect(good).toBe('ང-ས དེ་རིང སློབ་གྲྭ-ར འགྲོ གི ཡིན');
    const bad = segment('ངས་དེ་རིང་སློབ་གྭར་འགྲོ་གི་ཡིན།'); // གྲྭར → གྭར
    expect(show(bad)).toBe('ང-ས དེ་རིང སློབ གྭར འགྲོ གི ཡིན');
    expect(bad.filter((t) => t.kind === 'unknown').map((t) => t.text)).toEqual(['གྭར་']);
  });

  it('keeps a missing tsheg to one unknown token; the next word is still found', () => {
    const toks = segment('བཀྲཤིས་བདེ་ལེགས།');
    expect(toks[0]).toMatchObject({ text: 'བཀྲཤིས་', kind: 'unknown', known: false });
    expect(toks[1].text).toBe('བདེ་ལེགས');
  });

  it('changes at most the damaged word and its two neighbours when one syllable is broken', () => {
    const next = rng(99);
    let checked = 0;
    for (const r of reviewed.slice(0, 200)) {
      const text = r.expected;
      const before = segment(text);
      const words = before.filter((t) => t.kind === 'word' && t.known);
      if (words.length < 6) continue;
      const target = words[2 + Math.floor(next() * (words.length - 4))];
      // put a letter cluster no Tibetan syllable has in front of the word's first syllable
      const damaged = text.slice(0, target.start) + 'ཀྐྐ' + text.slice(target.start);
      const after = segment(damaged);
      expectTiles(damaged, after);
      const keep = (t: Token, shift: number): string => `${t.start - shift}:${t.end - shift}:${t.text}`;
      const left = new Set(after.filter((t) => t.end <= target.start).map((t) => keep(t, 0)));
      const right = new Set(after.filter((t) => t.start >= target.end + 3).map((t) => keep(t, 3)));
      const wantLeft = before.filter((t) => t.end <= target.start).map((t) => keep(t, 0));
      const wantRight = before.filter((t) => t.start >= target.end).map((t) => keep(t, 0));
      // everything except the token right before and right after the damaged word must be unchanged
      for (const k of wantLeft.slice(0, -1)) expect(left.has(k)).toBe(true);
      for (const k of wantRight.slice(1)) expect(right.has(k)).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(50);
  });
});

describe('segment(): normalisation is for lookup only', () => {
  it('finds the same words with a non-breaking tsheg, and returns the text unchanged', () => {
    const text = 'བོད༌སྐད༌ཡིག';
    const toks = segment(text);
    expectTiles(text, toks);
    expect(toks.map((t) => t.known)).toEqual(segment('བོད་སྐད་ཡིག').map((t) => t.known));
    expect(toks.map((t) => t.text.replace(/༌/g, '་'))).toEqual(segment('བོད་སྐད་ཡིག').map((t) => t.text));
  });

  it('finds a word written with a precomposed letter or vowel sign (NFC differs), text unchanged', () => {
    const composed = 'ས\u0f73་'; // U+0F73 = U+0F71 U+0F72
    const plain = 'ས\u0f71\u0f72་';
    expect(wordKey(composed)).toBe(wordKey(plain));
    const seg = createSegmenter({ words: [plain] });
    const a = seg.segment(composed);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ text: composed, known: true });
    expect(seg.segment(plain)[0].known).toBe(true);
  });

  it('finds a word whose marks U+0F86 / U+0F87 are typed in a different order (NFC reorders them)', () => {
    // U+0F86/U+0F87 have combining class 230, U+0F74 has 132: NFC puts U+0F74 first.
    for (const mark of ['྆', '྇']) {
      const stored = 'ཀུ' + mark;
      const typed = 'ཀ' + mark + 'ུ';
      const seg = createSegmenter({ words: [stored] });
      const toks = seg.segment(typed);
      expect(toks).toHaveLength(1);
      expect(toks[0]).toMatchObject({ text: typed, known: true });
    }
  });

  it('lookupForm equals NFC for every Tibetan character and every pair after a letter', () => {
    const cps: number[] = [];
    for (let c = 0x0f00; c <= 0x0fff; c++) cps.push(c);
    const bad: string[] = [];
    for (const x of cps) {
      const one = String.fromCharCode(x);
      if (lookupForm(one) !== one.normalize('NFC')) bad.push(x.toString(16));
      for (const y of cps) {
        const s = String.fromCharCode(0x0f40, x, y);
        if (lookupForm(s) !== s.normalize('NFC')) bad.push(`${x.toString(16)}+${y.toString(16)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('dictionary', () => {
  it('loads once, holds the expected amount of data, and knows common words', () => {
    const m = getDefaultModel();
    expect(getDefaultModel()).toBe(m);
    expect(m.cost.size).toBeGreaterThan(40000);
    expect(m.cost.size).toBeLessThan(80000);
    for (const w of ['བོད', 'སྐད་ཡིག', 'བཀྲ་ཤིས་བདེ་ལེགས', 'སློབ་གྲྭ', 'ཡིན', 'ཀྱི']) expect(isKnownWord(w)).toBe(true);
    expect(isKnownWord('སློབ་གྲྭ་')).toBe(true); // a final tsheg does not matter
    expect(isKnownWord('སློབ༌གྲྭ')).toBe(true);
    expect(isKnownWord('ཀྐྐ')).toBe(false);
    expect(wordKey('  ་་སློབ༌༌གྲྭ་་ ')).toBe('སློབ་གྲྭ');
    expect(wordKey('')).toBe('');
    expect(wordKey('་་་')).toBe('');
    // a very long run of tshegs must not make the key slow
    const t0 = Date.now();
    expect(wordKey('་'.repeat(200000) + 'ཀ' + '་'.repeat(200000) + 'ཁ')).toBe('ཀ་ཁ');
    expect(Date.now() - t0).toBeLessThan(2000);
    for (const c of m.cost.values()) expect(c >= 0 && c < 16).toBe(true);
  });

  it('createSegmenter({ words }) adds words without touching the built-in dictionary', () => {
    const name = 'ཀླུ་ཧྥང་ཀྲུའུ';
    expect(isKnownWord(name)).toBe(false);
    const plain = segment(`${name}་ཡིན།`);
    expect(plain[0].known).toBe(false); // guessed or cut up, but not a dictionary word
    const mine = createSegmenter({ words: [name, ['ཨེ་ཤི་ཡ', 9]] });
    expect(mine.isKnownWord(name)).toBe(true);
    const toks = mine.segment(`${name}་ཡིན།`);
    expect(toks[0]).toMatchObject({ text: `${name}་`, kind: 'word', known: true });
    expect(mine.segment(`${name}འི་དེབ།`)[0].affix?.text).toBe('འི');
    expect(isKnownWord(name)).toBe(false);
    expect(segment(`${name}་ཡིན།`)).toEqual(plain);
  });

  it('withWords shares the built-in maps instead of copying them', () => {
    const base = getDefaultModel();
    const size = base.cost.size;
    const m = withWords(base, ['ཀླུ་ཧྥང་ཀྲུའུ', 'བོད']);
    expect(m.cost).toBe(base.cost);
    expect(m.maxLen).toBe(base.maxLen);
    expect(m.syllables).toBe(base.syllables);
    expect(base.cost.size).toBe(size);
    expect(base.extra).toBeUndefined();
    expect(m.extra?.cost.size).toBe(1); // བོད is built in and cheaper than the default cost
    // only the new syllables get rows
    expect(m.emit.length - base.emit.length).toBe(3 * m.extra!.syllables.size);
    expect(withWords(base, []).emit).toBe(base.emit);
  });

  it('withWords segments exactly like a full copy of the dictionary with the words merged in', () => {
    const base = getDefaultModel();
    // reference: the old way, every map copied and the words merged into it
    const merged = (words: Array<string | [string, number]>): Model => {
      const cost = new Map(base.cost);
      const maxLen = new Map(base.maxLen);
      const syllables = new Map(base.syllables);
      const rows = Array.from(base.emit);
      for (const e of words) {
        const key = wordKey(typeof e === 'string' ? e : e[0]);
        const c = typeof e === 'string' ? 12 : e[1];
        const old = cost.get(key);
        if (old === undefined || c < old) cost.set(key, c);
        const syls = key.split('་');
        if (syls.length > 1 && (maxLen.get(syls[0]) ?? 0) < syls.length) maxLen.set(syls[0], syls.length);
        for (const s of syls) if (!syllables.has(s)) (syllables.set(s, rows.length / 3), rows.push(...base.unseenEmit));
      }
      return { ...base, cost, maxLen, syllables, emit: Float32Array.from(rows) };
    };
    const words: Array<string | [string, number]> = [
      'ཀླུ་ཧྥང་ཀྲུའུ', // new name, new syllables
      'སྒྲྭུ', // new one-syllable word: found before a fused particle too (སྒྲྭུའི)
      'བོད་ཟླཀ་ཟླཁ་ཟླག་ཟླང', // longer than any built-in word starting with བོད
      ['སྐད་ཡིག', 2], // built-in word, lower cost wins
      ['བོད', 15], // built-in word, higher cost is ignored
      'ཡིག་ལི',
    ];
    const texts = [
      ...GOLD.sentences.map((s) => s.text),
      'ཀླུ་ཧྥང་ཀྲུའུའི་དེབ་དང་སྒྲྭུའི་མིང་། སྒྲྭུས་བྱས། སྒྲྭུར་སོང་།',
      'བོད་ཟླཀ་ཟླཁ་ཟླག་ཟླང་ཡིན། བོད་ཀྱི་སྐད་ཡིག་ནི་ཡིག་ལི་རེད།',
    ];
    const ref = merged(words);
    const once = withWords(base, words);
    const twice = withWords(withWords(base, words.slice(0, 3)), words.slice(3)); // nested
    for (const t of texts) {
      for (const opt of [undefined, { splitAffixes: true }]) {
        const want = segmentWith(ref, t, opt);
        expect(segmentWith(once, t, opt)).toEqual(want);
        expect(segmentWith(twice, t, opt)).toEqual(want);
      }
    }
    const mine = createSegmenter({ words });
    expect(mine.segment('སྒྲྭུའི་')[0]).toMatchObject({ known: true, affix: { text: 'འི' } });
    expect(mine.segment('བོད་ཟླཀ་ཟླཁ་ཟླག་ཟླང')).toHaveLength(1);
    for (const w of ['སྒྲྭུ', 'བོད', 'སྐད་ཡིག', 'ཡིག་ལི']) expect(mine.isKnownWord(w)).toBe(true);
    expect(wordCost(once, 'སྐད་ཡིག')).toBe(2);
    expect(wordCost(once, 'བོད')).toBe(base.cost.get('བོད'));
  });

  it('rejects dictionary data in a format it does not know', () => {
    expect(() => loadModel('{"format":99}\n\n')).toThrow(/format/);
  });
});

describe('gold regression set (Nanhai corpus, (c) Esukhia, CC-BY-4.0)', () => {
  const gold: { credit: string; sentences: { file: string; text: string; gold: string }[] } = GOLD;
  it('carries the credit and enough sentences', () => {
    expect(gold.credit).toMatch(/Esukhia/);
    expect(gold.credit).toMatch(/CC-BY-4\.0/);
    expect(gold.sentences.length).toBeGreaterThanOrEqual(25);
  });
  it.each(gold.sentences.map((s) => [s.file, s] as const))('%s', (_file, s) => {
    expectTiles(s.text, segment(s.text));
    expect(show(segment(s.text))).toBe(s.gold);
  });
});
