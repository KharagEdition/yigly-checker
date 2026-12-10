import { splitIntoChunks, chunkEdges, mapWithLimit, textUnits } from '../../src/utils/text-chunks';

const join = (chunks: { text: string }[]) => chunks.map((c) => c.text).join('');

/** Every chunk is text.slice(start, end), the chunks touch, and together they are the whole text. */
function expectCovers(text: string, chunks: ReturnType<typeof splitIntoChunks>) {
  expect(join(chunks)).toBe(text);
  let at = 0;
  for (const c of chunks) {
    expect(c.start).toBe(at);
    expect(c.text).toBe(text.slice(c.start, c.end));
    expect(c.units).toBe(textUnits(c.text));
    at = c.end;
  }
  expect(at).toBe(text.length);
}

describe('splitIntoChunks', () => {
  it('keeps a text that fits as one chunk', () => {
    const text = 'One short sentence. Another one.';
    expect(splitIntoChunks(text, { maxUnits: 50 })).toEqual([{ start: 0, end: text.length, text, units: 5 }]);
    expect(splitIntoChunks('', { maxUnits: 10 })).toEqual([]);
  });

  it('cuts English between sentences, never inside one, and keeps abbreviations, initials and decimals whole', () => {
    const text = 'Dr. Smith went to the U.S. in 3.5 days. He met J. K. Rowling at 10 a.m. on Friday. "Was it fun?" she asked! Then they left.';
    const chunks = splitIntoChunks(text, { maxUnits: 12 });
    expectCovers(text, chunks);
    const starts = chunks.map((c) => c.text.trim().split(' ')[0]);
    // Every chunk starts at the start of a sentence.
    for (const s of starts) expect(['Dr.', 'He', '"Was', 'Then']).toContain(s);
    expect(chunks.some((c) => c.text.startsWith('Smith') || c.text.startsWith('Rowling') || c.text.startsWith('5 days'))).toBe(false);
  });

  it('prefers a paragraph break, then a line break, over a sentence end', () => {
    const p1 = 'First paragraph has one sentence. And a second one here.';
    const p2 = 'Second paragraph starts. It goes on a bit.';
    const text = `${p1}\n\n${p2}`;
    // 10 + 8 units: at 14 the cut could fall after "here." (paragraph) or inside the second paragraph.
    const chunks = splitIntoChunks(text, { maxUnits: 14 });
    expectCovers(text, chunks);
    expect(chunks[0].text).toBe(`${p1}\n\n`);

    // 6 | 3 + 3 | 3 units: 6 + 3 fit in 11, but the cut goes back to the line break rather than mid-line.
    const lines = 'Buy milk and eggs today please.\nCall the school. Ask about bus.\nPay the rent.';
    const lineChunks = splitIntoChunks(lines, { maxUnits: 11 });
    expectCovers(lines, lineChunks);
    expect(lineChunks[0].text).toBe('Buy milk and eggs today please.\n');
  });

  it('cuts Tibetan after a shad or double shad, with the spaces and further shads after it', () => {
    const s1 = 'ང་ཚོས་ལོ་གསར་ལ་གསོལ་ཚིགས་བཤམས་པ་ཡིན། ';
    const s2 = 'དཔེ་མཛོད་ཀྱི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད། །';
    const s3 = 'རྒན་ལགས་ཀྱིས་ང་ཚོའི་ལས་འགན་ལ་བལྟས་པ་རེད།༎';
    const s4 = 'ཁོ་སང་ཉིན་ཡོང་གི་རེད།';
    const text = s1 + s2 + s3 + s4;
    const chunks = splitIntoChunks(text, { maxUnits: 10 });
    expectCovers(text, chunks);
    expect(chunks.map((c) => c.text)).toEqual([s1, s2, s3, s4]);
    // Nothing starts with a shad or a tsheg: the marks stay with the sentence they end.
    for (const c of chunks) expect(/^[།༎་]/.test(c.text)).toBe(false);
  });

  it('handles mixed English and Tibetan', () => {
    const text = 'Tashi wrote: བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་པས། Then he said goodbye. ང་འགྲོ་གི་ཡིན།';
    const chunks = splitIntoChunks(text, { maxUnits: 6 });
    expectCovers(text, chunks);
    expect(chunks.length).toBeGreaterThan(1);
  });

  it('cuts a text with no punctuation only at spaces, into pieces of at most maxUnits', () => {
    const text = Array.from({ length: 95 }, (_, i) => `word${i}`).join(' ');
    const chunks = splitIntoChunks(text, { maxUnits: 20 });
    expectCovers(text, chunks);
    for (const c of chunks) {
      expect(c.units).toBeLessThanOrEqual(20 + 5); // the small last piece may join the one before
      expect(/^word\d+/.test(c.text)).toBe(true); // never inside a word
    }
  });

  it('cuts a Tibetan run without shad only after a tsheg', () => {
    const text = Array.from({ length: 60 }, () => 'བཀྲ').join('་');
    const chunks = splitIntoChunks(text, { maxUnits: 15 });
    expectCovers(text, chunks);
    for (const c of chunks.slice(0, -1)) expect(c.text.endsWith('་')).toBe(true);
  });

  it('keeps one long sentence whole up to the hard limit', () => {
    const long = `${Array.from({ length: 30 }, (_, i) => `w${i}`).join(' ')}.`;
    const text = `Short one. ${long} Another short one.`;
    const chunks = splitIntoChunks(text, { maxUnits: 20 }); // hard limit 40: the 30-word sentence stays whole
    expectCovers(text, chunks);
    expect(chunks.some((c) => c.text.includes(long))).toBe(true);
  });

  it('joins a tiny last chunk to the one before', () => {
    const text = 'One two three four five six seven eight. Nine.';
    const chunks = splitIntoChunks(text, { maxUnits: 8 });
    expectCovers(text, chunks);
    expect(chunks).toHaveLength(1);
  });

  it('covers long realistic text exactly, with every chunk near the target', () => {
    const para = 'The committee met on Monday to discuss the plan. Several members raised concerns about cost! Others asked whether the timeline was realistic? In the end, they agreed to meet again.';
    const text = Array.from({ length: 40 }, () => para).join('\n\n');
    const chunks = splitIntoChunks(text, { maxUnits: 120 });
    expectCovers(text, chunks);
    for (const c of chunks) expect(c.units).toBeLessThanOrEqual(120 + 30);
    // Cut at paragraph breaks: every chunk but the last ends with a blank line.
    for (const c of chunks.slice(0, -1)) expect(c.text.endsWith('\n\n')).toBe(true);
  });
});

describe('chunkEdges', () => {
  it('splits off leading and trailing whitespace', () => {
    expect(chunkEdges('\n  Hello there.  \n\n')).toEqual({ lead: '\n  ', core: 'Hello there.', trail: '  \n\n' });
    expect(chunkEdges('   ')).toEqual({ lead: '   ', core: '', trail: '' });
    expect(chunkEdges('x')).toEqual({ lead: '', core: 'x', trail: '' });
  });
});

describe('mapWithLimit', () => {
  it('keeps order and never runs more than the limit at once', async () => {
    let running = 0;
    let peak = 0;
    const out = await mapWithLimit([5, 1, 4, 2, 3, 0, 6], 3, async (n, i) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, n * 3));
      running--;
      return `${i}:${n}`;
    });
    expect(out).toEqual(['0:5', '1:1', '2:4', '3:2', '4:3', '5:0', '6:6']);
    expect(peak).toBe(3);
  });

  it('rejects on the first failure and starts no new items after it', async () => {
    const started: number[] = [];
    await expect(mapWithLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
      started.push(n);
      await new Promise((r) => setTimeout(r, 5));
      if (n === 2) throw new Error('boom');
      return n;
    })).rejects.toThrow('boom');
    expect(started.length).toBeLessThan(6);
  });
});
