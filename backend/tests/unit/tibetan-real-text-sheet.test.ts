/**
 * Real-text review sheet for the Tibetan segmenter (tools/tibetan-segmenter/real-text.ts):
 * sentence split, privacy filter, seeded sampling with caps, the pre-filled cut, CSV, and scoring.
 */
import {
  goldSpans,
  makeSheet,
  parseCsv,
  predictedSpans,
  prefill,
  privacyProblem,
  readSheet,
  sampleSentences,
  scoreSheet,
  splitSentences,
  syllableCount,
  toCsv,
  topDisagreements,
  DEFAULT_SAMPLE,
  type SheetRow,
} from '../../../tools/tibetan-segmenter/real-text';

const S1 = 'ང་ཚོ་སློབ་གྲྭ་ལ་འགྲོ་གི་ཡོད།';
const S2 = 'བོད་ཀྱི་སྐད་ཡིག་ནི་ཧ་ཅང་གལ་ཆེན་པོ་རེད།';
const S3 = 'ཁོས་དེབ་གཅིག་ཉོས་སོང་།';

describe('splitSentences', () => {
  it('splits after a shad (keeping it), after ? and at line breaks', () => {
    expect(splitSentences(`${S1} ${S2}\n${S3}`)).toEqual([S1, S2, S3]);
    expect(splitSentences('ཁྱེད་རང་བདེ་པོ་ཡིན་པས? ང་བདེ་པོ་ཡིན།')).toEqual(['ཁྱེད་རང་བདེ་པོ་ཡིན་པས?', 'ང་བདེ་པོ་ཡིན།']);
    expect(splitSentences('ཡིན། །ཞེས་གསུངས')).toEqual(['ཡིན། །', 'ཞེས་གསུངས']);
    expect(splitSentences('')).toEqual([]);
  });
  it('counts syllables', () => {
    expect(syllableCount(S1)).toBe(8);
    expect(syllableCount('abc ༢༠༢༤')).toBe(0);
  });
});

describe('privacyProblem', () => {
  it('drops e-mails, links, handles and long numbers', () => {
    expect(privacyProblem(`${S1} me@example.com`)).toBe('email');
    expect(privacyProblem(`${S1} https://x.y/z`)).toBe('link');
    expect(privacyProblem(`${S1} www.example`)).toBe('link');
    expect(privacyProblem(`${S1} @tashi`)).toBe('handle');
    expect(privacyProblem('ཁ་པར་ ༩༨༧༦༥༤༣༢༡༠ ལ་གཏོང་།')).toBe('number');
    expect(privacyProblem('ཁ་པར་ 98765 43210 ལ།')).toBe('number');
    expect(privacyProblem('ཁ་པར་ 987-654-3210 ལ།')).toBe('number');
  });
  it('keeps years, small numbers and plain text', () => {
    expect(privacyProblem('ལོ་ ༢༠༢༤ ལོར་ཉིན་ ༥ ལ།')).toBeNull();
    expect(privacyProblem(S2)).toBeNull();
  });
});

describe('sampleSentences', () => {
  const texts = [
    { source: 'news', text: `${S1}${S2}${S3}` },
    { source: 'news', text: S1 }, // duplicate
    { source: 'posts', text: 'ཡིན།', user: 'u1' }, // too short
    { source: 'posts', text: 'hello world, this is English with a little ང་ཚོ་ཡིན་པས་ཡིན་ནམ།', user: 'u1' }, // not mostly Tibetan
    { source: 'posts', text: 'ཡིག་ཟམ་ me@example.com ལ་ཐོངས་རོགས་གནང་།', user: 'u1' }, // privacy
    ...Array.from({ length: 6 }, (_, i) => ({ source: 'posts', text: `ང་ཚོ་ཉིན་${['གཅིག', 'གཉིས', 'གསུམ', 'བཞི', 'ལྔ', 'དྲུག'][i]}་ལ་སློབ་སྦྱོང་བྱས།`, user: i < 4 ? 'u1' : 'u2' })),
  ];
  it('filters, removes duplicates, caps each user, and counts without text', () => {
    const { picked, counts } = sampleSentences(texts, { ...DEFAULT_SAMPLE, perUser: 2 });
    expect(picked.filter((p) => p.source === 'news')).toHaveLength(3);
    expect(picked.filter((p) => p.source === 'posts')).toHaveLength(4); // u1: 2 of 4, u2: 2
    expect(counts.dropped).toMatchObject({ duplicate: 1, 'too short': 1, 'not mostly Tibetan': 1, 'privacy: email': 1, 'user cap': 2 });
    expect(counts.picked).toEqual({ news: 3, posts: 4 });
    expect(JSON.stringify(counts)).not.toMatch(/[ༀ-࿿]/);
    expect(JSON.stringify(picked)).not.toMatch(/u1|u2/); // users are never written
  });
  it('takes the same number from each source and is the same for the same seed', () => {
    const a = sampleSentences(texts, { ...DEFAULT_SAMPLE, perSource: 2, seed: 7 });
    const b = sampleSentences(texts, { ...DEFAULT_SAMPLE, perSource: 2, seed: 7 });
    expect(a.picked).toEqual(b.picked);
    expect(a.counts.picked).toEqual({ news: 2, posts: 2 });
  });
});

describe('sheet', () => {
  it('pre-fills a space between words, changing nothing else', () => {
    const { words } = prefill(S2);
    expect(words.replace(/\s+/g, '')).toBe(S2.replace(/\s+/g, ''));
    expect(words.split(' ').length).toBeGreaterThan(4);
    expect(prefill('ཀྐྐ་ཡིན།').checkThese).toContain('ཀྐྐ');
  });

  it('writes CSV that Excel reads (BOM, quotes, commas, new lines) and reads it back', () => {
    const rows = makeSheet([{ source: 'a,b', text: S1 }, { source: 'q"uote', text: `${S3}\nཡིན།` }]);
    const csv = toCsv(rows);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(readSheet(csv)).toEqual(rows);
    expect(parseCsv('a,"b,c"\r\n"x""y",z')).toEqual([['a', 'b,c'], ['x"y', 'z']]);
    expect(() => readSheet('id,foo\n1,2')).toThrow(/"text"/);
  });

  it('never lets a cell run as a formula in Excel, and reads the text back unchanged', () => {
    const evil = '=HYPERLINK("http://x","ང")ཚོ་སློབ་གྲྭ་ལ་འགྲོ།';
    const rows = makeSheet([{ source: '@src', text: evil }, { source: 'x', text: '-ང་ཚོ་ཡིན།' }]);
    const csv = toCsv(rows);
    for (const line of parseCsv(csv).slice(1)) for (const cell of line) expect(cell).not.toMatch(/^[=+\-@\t\r]/);
    expect(readSheet(csv)).toEqual(rows);
    expect(readSheet(csv)[0].text).toBe(evil);
  });
});

describe('scoreSheet', () => {
  const sheet = (): SheetRow[] => makeSheet([{ source: 'news', text: S1 }, { source: 'news', text: S2 }, { source: 'posts', text: S3 }]);

  it('scores an unchanged sheet as 100%', () => {
    const { score, disagreements } = scoreSheet(sheet());
    expect(score.scored).toBe(3);
    expect(score.all.f1).toBe(1);
    expect(score.particlesNormalised.f1).toBe(1);
    expect(disagreements).toEqual([]);
  });

  it('finds a place where the reviewer joins two of our words', () => {
    const rows = sheet();
    const r = rows[1];
    const ours = r.words.split(' ');
    const k = ours.findIndex((w) => w.startsWith('ཧ'));
    expect(k).toBeGreaterThanOrEqual(0);
    // join our word at k with the next one
    r.words = [...ours.slice(0, k), ours[k] + ours[k + 1], ...ours.slice(k + 2)].join(' ');
    const { score, disagreements } = scoreSheet(rows);
    expect(score.all.f1).toBeLessThan(1);
    expect(score.bySource.news.f1).toBeLessThan(1);
    expect(score.bySource.posts.f1).toBe(1);
    expect(disagreements).toHaveLength(1);
    expect(disagreements[0].id).toBe(r.id);
    expect(disagreements[0].gold.split(' ')).toHaveLength(1);
    expect(disagreements[0].ours.split(' ')).toHaveLength(2);
    expect(topDisagreements([...disagreements, ...disagreements])[0].count).toBe(2);
  });

  it('refuses rows whose letters changed, leaves out "skip" rows', () => {
    const rows = sheet();
    rows[0].words = rows[0].words.replace('སློབ', 'སློང');
    rows[2].note = 'skip: not a sentence';
    const { score } = scoreSheet(rows);
    expect(score.changedLetters).toEqual([rows[0].id]);
    expect(score.skipped).toBe(1);
    expect(score.scored).toBe(1);
  });

  it('keeps a fused particle on its word even when the reviewer splits it off', () => {
    expect(goldSpans('ཁོ ས དེབ')).toEqual(goldSpans('ཁོས དེབ'));
    expect(goldSpans('ང འི དེབ')).toEqual([{ s: 0, e: 3 }, { s: 3, e: 6 }]);
    // a separate syllable ས after a tsheg is a word of its own
    expect(goldSpans('ཁོ་ ས་')).toHaveLength(2);
  });

  it('maps our cut onto the text without spaces', () => {
    const t = 'ང་ཚོ། ཡིན།';
    for (const sp of predictedSpans(t)) expect(t.replace(/\s+/g, '').slice(sp.s, sp.e)).not.toMatch(/\s|།/);
  });
});
