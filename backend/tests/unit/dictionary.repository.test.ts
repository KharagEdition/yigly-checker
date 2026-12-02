/**
 * The personal dictionary's storage (dictionary.repository.ts): shards of at most 5,000 words, the
 * move from the old one-document format, concurrent changes, and the change log behind incremental
 * sync. Firestore in memory with real optimistic transactions (tests/helpers/memory-firestore.ts).
 */
jest.mock('../../src/config/firebase', () => require('../helpers/memory-firestore').firebaseModule());

import { dictionaryRepository, LOG_MAX_WORDS, SHARD_WORDS } from '../../src/repositories/dictionary.repository';
import { applyListChanges, validateWord } from '../../src/utils/basic-check/dictionary';
import { memoryFirestore } from '../helpers/memory-firestore';

const HEAD = 'users/u1/settings/dictionary';
const SHARD = (i: number) => `${HEAD}/shards/${i}`;
const BIG = 50_000;

const wordsN = (n: number, from = 0, prefix = 'w') => Array.from({ length: n }, (_, i) => `${prefix}${(from + i).toString(36)}`);

async function fill(words: string[], limit = BIG) {
  for (let i = 0; i < words.length; i += 100) {
    await dictionaryRepository.update('u1', { add: words.slice(i, i + 100) }, { limit });
  }
}

const shardWords = (i: number) => (memoryFirestore.data(SHARD(i))?.words as string[] | undefined) ?? null;

beforeEach(() => memoryFirestore.clear());

describe('shards', () => {
  it('keeps 5,000 words in one shard, and the 5,001st starts a second', async () => {
    expect(SHARD_WORDS).toBe(5_000);
    const words = wordsN(5_000);
    await fill(words);
    expect(memoryFirestore.data(HEAD)).toMatchObject({ format: 2, count: 5_000, shards: 1 });
    expect(shardWords(0)).toHaveLength(5_000);
    expect(shardWords(1)).toBeNull();

    const r = await dictionaryRepository.update('u1', { add: ['Samye'] }, { limit: BIG });
    expect(r.rejected).toEqual([]);
    expect(memoryFirestore.data(HEAD)).toMatchObject({ count: 5_001, shards: 2 });
    expect(shardWords(0)).toHaveLength(5_000);
    expect(shardWords(1)).toEqual(['Samye']);

    const all = await dictionaryRepository.get('u1');
    expect(all).toMatchObject({ full: true, count: 5_001 });
    expect(all.full && all.words).toEqual([...words, 'Samye']);
  }, 60_000);

  it('writes only the shards that changed', async () => {
    await fill(wordsN(10_050));
    memoryFirestore.writes.length = 0;
    await dictionaryRepository.update('u1', { remove: ['w0'] }, { limit: BIG });
    // The removal empties a place in shard 0; nothing else is rewritten.
    expect(memoryFirestore.writes.sort()).toEqual([HEAD, SHARD(0)]);
    memoryFirestore.writes.length = 0;
    await dictionaryRepository.update('u1', { add: ['Samye'] }, { limit: BIG });
    // The add fills the room in shard 0, not the last shard.
    expect(memoryFirestore.writes.sort()).toEqual([HEAD, SHARD(0)]);
    expect(shardWords(0)).toContain('Samye');
  }, 60_000);

  it('deletes shards at the end that became empty', async () => {
    const words = wordsN(5_100);
    await fill(words);
    expect(memoryFirestore.data(HEAD)).toMatchObject({ shards: 2 });
    await dictionaryRepository.update('u1', { remove: words.slice(5_000) }, { limit: BIG });
    expect(memoryFirestore.data(HEAD)).toMatchObject({ shards: 1, count: 5_000 });
    expect(shardWords(1)).toBeNull();
  }, 60_000);

  it('a full shard of the longest Tibetan words stays under 1 MiB', () => {
    // 8 syllables of 7 letters and 7 tshegs: 63 UTF-16 units, 3 bytes each in UTF-8.
    const longest = Array.from({ length: 8 }, () => 'བསྒྲུབས').join('་');
    expect(validateWord(longest)).toMatchObject({ ok: true });
    expect(longest.length).toBeGreaterThan(60);
    // Firestore counts a string as its UTF-8 bytes + 1; the 64-unit maximum is the worst case.
    const worst = 64 * 3 + 1;
    expect(Buffer.byteLength(longest, 'utf8') + 1).toBeLessThanOrEqual(worst);
    const shardBytes = SHARD_WORDS * worst + 'words'.length + 1 + 32; // field name and document overhead
    expect(shardBytes).toBeLessThan(1_048_576 - 1_500); // 1 MiB minus the document name's allowance
  });
});

describe('the old one-document format', () => {
  const OLD = { words: ['Samye', 'momo', 'བསམ་ཡས'], version: 7, updatedAt: '2026-11-27T00:00:00.000Z' };

  it('is read as it is, with no write', async () => {
    memoryFirestore.put(HEAD, OLD);
    expect(await dictionaryRepository.get('u1')).toEqual({ full: true, version: 7, count: 3, words: OLD.words });
    expect(await dictionaryRepository.get('u1', 7)).toEqual({ full: false, version: 7, count: 3, changes: { add: [], remove: [] } });
    expect(await dictionaryRepository.get('u1', 6)).toMatchObject({ full: true, words: OLD.words });
    expect(memoryFirestore.writes).toEqual([]);
  });

  it('moves into shards on the first change, keeping every word and the version', async () => {
    memoryFirestore.put(HEAD, OLD);
    const r = await dictionaryRepository.update('u1', { add: ['Lhasa'] }, { limit: 100 });
    expect(r).toMatchObject({ full: true, version: 8, count: 4, words: ['Samye', 'momo', 'བསམ་ཡས', 'Lhasa'] });
    const head = memoryFirestore.data(HEAD)!;
    expect(head).toMatchObject({ format: 2, version: 8, count: 4, shards: 1, logFrom: 7 });
    expect(head.words).toBeUndefined(); // the old field is gone, not left to go stale
    expect(shardWords(0)).toEqual(['Samye', 'momo', 'བསམ་ཡས', 'Lhasa']);
    // A device that had version 7 gets only the new word.
    expect(await dictionaryRepository.get('u1', 7)).toEqual({ full: false, version: 8, count: 4, changes: { add: ['Lhasa'], remove: [] } });
  });

  it('moves on a removal too, and a change that does nothing does not move it', async () => {
    memoryFirestore.put(HEAD, OLD);
    await dictionaryRepository.update('u1', { add: ['Samye'], remove: ['nothere'] }, { limit: 100 });
    expect(memoryFirestore.writes).toEqual([]);
    await dictionaryRepository.update('u1', { remove: ['momo'] }, { limit: 100 });
    expect(shardWords(0)).toEqual(['Samye', 'བསམ་ཡས']);
    expect(memoryFirestore.data(HEAD)).toMatchObject({ format: 2, version: 8, count: 2 });
  });

  it('an old list over a new, lower limit keeps every word', async () => {
    const words = wordsN(1_000);
    memoryFirestore.put(HEAD, { words, version: 3 });
    const r = await dictionaryRepository.update('u1', { add: ['Samye'] }, { limit: 100 });
    expect(r.rejected).toEqual([{ word: 'Samye', problem: 'list_full' }]);
    expect(r).toMatchObject({ count: 1_000, version: 3 });
    expect(memoryFirestore.writes).toEqual([]);
  });
});

describe('concurrent changes', () => {
  it('two devices adding at once both keep their words (the transaction runs again)', async () => {
    await fill(wordsN(5_000)); // one full shard, so both adds race for shard 1
    const a = wordsN(50, 0, 'a');
    const b = wordsN(50, 0, 'b');
    const results = await Promise.all([
      dictionaryRepository.update('u1', { add: a }, { limit: BIG }),
      dictionaryRepository.update('u1', { add: b }, { limit: BIG }),
      dictionaryRepository.update('u1', { remove: ['w0'] }, { limit: BIG }),
    ]);
    expect(memoryFirestore.retries).toBeGreaterThan(0);
    expect(results.map((r) => r.version).sort()).toEqual([51, 52, 53]);
    const all = await dictionaryRepository.get('u1');
    if (!all.full) throw new Error('expected the whole list');
    expect(all.count).toBe(5_099);
    expect(new Set(all.words)).toEqual(new Set([...wordsN(4_999, 1), ...a, ...b]));
    expect(memoryFirestore.data(HEAD)).toMatchObject({ count: 5_099, version: 53 });
  }, 60_000);

  it('never goes over the limit when devices add at once', async () => {
    await fill(wordsN(90), 100);
    await Promise.all([
      dictionaryRepository.update('u1', { add: wordsN(10, 0, 'a') }, { limit: 100 }),
      dictionaryRepository.update('u1', { add: wordsN(10, 0, 'b') }, { limit: 100 }),
    ]);
    expect(memoryFirestore.data(HEAD)).toMatchObject({ count: 100 });
  });
});

describe('incremental sync (since)', () => {
  it('folds several versions into one set of changes; the last change to a word wins', async () => {
    await dictionaryRepository.update('u1', { add: ['Samye', 'momo'] }, { limit: BIG }); // v1
    await dictionaryRepository.update('u1', { remove: ['Samye'], add: ['Lhasa'] }, { limit: BIG }); // v2
    await dictionaryRepository.update('u1', { add: ['Samye'], remove: ['momo'] }, { limit: BIG }); // v3
    await dictionaryRepository.update('u1', { remove: ['Lhasa'] }, { limit: BIG }); // v4
    const d = await dictionaryRepository.get('u1', 1);
    expect(d).toEqual({ full: false, version: 4, count: 1, changes: { add: ['Samye'], remove: ['Lhasa', 'momo'] } });
    if (d.full) return;
    // Applied to what the device had at v1, it gives the list now.
    expect(applyListChanges(['Samye', 'momo'], d.changes)).toEqual(['Samye']);
    expect(await dictionaryRepository.get('u1', 0)).toEqual({ full: false, version: 4, count: 1, changes: { add: ['Samye'], remove: ['momo', 'Lhasa'] } });
  });

  it('an up-to-date device reads only the head, not the shards', async () => {
    await fill(wordsN(6_000));
    const reads: string[] = [];
    const orig = memoryFirestore.read.bind(memoryFirestore);
    memoryFirestore.read = (path: string) => {
      reads.push(path);
      return orig(path);
    };
    try {
      expect(await dictionaryRepository.get('u1', 60)).toMatchObject({ full: false, changes: { add: [], remove: [] } });
      expect(reads).toEqual([HEAD]);
    } finally {
      memoryFirestore.read = orig;
    }
  }, 60_000);

  it(`keeps at most ${LOG_MAX_WORDS} words of changes; an older version gets the whole list`, async () => {
    await fill(wordsN(1_500)); // v1 … v15, 100 words each
    const head = memoryFirestore.data(HEAD)!;
    const logWords = (head.log as { add: string[]; remove: string[] }[]).reduce((n, e) => n + e.add.length + e.remove.length, 0);
    expect(logWords).toBeLessThanOrEqual(LOG_MAX_WORDS);
    expect(head.logFrom).toBe(5);
    expect(await dictionaryRepository.get('u1', 5)).toMatchObject({ full: false, changes: { add: wordsN(1_000, 500) } });
    expect(await dictionaryRepository.get('u1', 4)).toMatchObject({ full: true, count: 1_500 });
    // POST with since answers the same way.
    const r = await dictionaryRepository.update('u1', { add: ['Samye'] }, { limit: BIG, since: 3 });
    expect(r).toMatchObject({ full: true, count: 1_501, version: 16 });
    const r2 = await dictionaryRepository.update('u1', { add: ['Lhasa'] }, { limit: BIG, since: 16 });
    expect(r2).toEqual({ full: false, version: 17, count: 1_502, changes: { add: ['Lhasa'], remove: [] }, rejected: [] });
  }, 60_000);

  it('a device ahead of the server (a list deleted and started again) gets the whole list', async () => {
    await dictionaryRepository.update('u1', { add: ['Samye'] }, { limit: BIG });
    expect(await dictionaryRepository.get('u1', 40)).toEqual({ full: true, version: 1, count: 1, words: ['Samye'] });
  });
});
