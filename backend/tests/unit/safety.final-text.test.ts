/**
 * Only the final text is stored (owner decision 2026-11-30). Clients check on every typing pause, so
 * one sentence reaches the server as "i", "i wnat", …; the safety layer must keep one row with the
 * final text, not one per prefix: `safety.texts` of grammar checks and `safety.requests` of the
 * rules-only quick check (its text hash). Different texts are all kept, and account erasure drops
 * the rows still waiting. Sinks are fakes; nothing calls BigQuery or Firebase.
 */
const mockGetProfile = jest.fn();
jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {} }));
jest.mock('../../src/repositories/profile.repository', () => ({
  profileRepository: { get: (...a: unknown[]) => mockGetProfile(...a) },
}));

import { randomBytes } from 'crypto';
import express from 'express';
import request from 'supertest';
import { env } from '../../src/config/env';
import { textCrypto } from '../../src/safety/text-crypto';
import { safety, decryptTextRow, type SafetySink, type SafetyTextRow, type SafetyRequestRow } from '../../src/safety/safety.service';
import { safetyRequests } from '../../src/middleware/safety.middleware';
import { safetyHash } from '../../src/safety/hash';
import { sameDraft } from '../../src/safety/same-draft';
import { _clearSafetyUserSnapshotCache } from '../../src/safety/user-snapshot';

const setKey = (v: string | undefined) => {
  (env as { SAFETY_TEXT_KEY?: string }).SAFETY_TEXT_KEY = v;
  textCrypto._resetForTests();
};

const written: { requests: SafetyRequestRow[]; texts: SafetyTextRow[] } = { requests: [], texts: [] };
const fakeSink: SafetySink & { eraseUser: jest.Mock } = {
  write: jest.fn(async (table, rows) => {
    if (table === 'requests' || table === 'texts') (written[table] as unknown[]).push(...rows);
  }),
  eraseUser: jest.fn(async () => undefined),
};

const ENGLISH = 'i wnat to go to delhi and visit india gate.';
const TIBETAN = 'ང་ལྷ་སར་འགྲོ་གི་ཡོད། ཁྱེད་རང་ཡང་ཡོང་གི་ཡིན་ནམ།';

/** Every prefix ending at a word: "i", "i wnat", …, then the whole text. */
function byWord(text: string): string[] {
  const out: string[] = [];
  for (let i = 1; i <= text.length; i++) if (i === text.length || text[i] === ' ') out.push(text.slice(0, i));
  return out;
}

/** Every prefix ending at a Tibetan syllable (after ་ or །), then the whole text. */
function bySyllable(text: string): string[] {
  const out: string[] = [];
  for (let i = 1; i <= text.length; i++) if (i === text.length || /[་།]/.test(text[i - 1])) out.push(text.slice(0, i));
  return [...new Set(out)];
}

function app() {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => {
    const uid = req.get('x-uid');
    if (uid) req.user = { uid, email: '', name: '', picture: '' };
    next();
  });
  a.use(safetyRequests);
  a.post('/v1/grammar/check-v2', (req, res) => void res.json({ success: true, data: { corrected: String(req.body.text).toUpperCase(), corrections: [] } }));
  a.post('/v1/grammar/quick', (_req, res) => void res.json({ success: true, data: { corrections: [] } }));
  a.post('/v1/tone/adjust', (_req, res) => void res.json({ success: true, data: { text: 'x' } }));
  return a;
}

/** Sends each text in turn, like a client checking on every typing pause. */
async function type(path: string, texts: string[], uid = 'u1', extra: Record<string, unknown> = {}): Promise<void> {
  const a = app();
  for (const text of texts) await request(a).post(path).set('x-uid', uid).send({ text, ...extra }).expect(200);
  await new Promise((r) => setTimeout(r, 20)); // the profile snapshot settles before rows are recorded
}

const inputOf = (row: SafetyTextRow) => (JSON.parse(decryptTextRow(row).input!) as { text: string }).text;
const quickRows = () => written.requests.filter((r) => r.endpoint === '/v1/grammar/quick');

beforeEach(() => {
  written.requests.length = 0;
  written.texts.length = 0;
  jest.clearAllMocks();
  _clearSafetyUserSnapshotCache();
  safety._setSinkForTests(fakeSink);
  setKey(`v1:${randomBytes(32).toString('base64')}`);
  mockGetProfile.mockResolvedValue({ ageGroup: '25_34', consent: { analytics: true, research: true } });
});

afterAll(() => {
  safety._setSinkForTests(null);
  setKey(undefined);
});

describe('grammar checks while typing: one safety.texts row with the final text', () => {
  it.each([
    ['English, word by word', ENGLISH, byWord(ENGLISH)],
    ['English, letter by letter', ENGLISH, Array.from({ length: ENGLISH.length }, (_, i) => ENGLISH.slice(0, i + 1))],
    ['Tibetan, syllable by syllable', TIBETAN, bySyllable(TIBETAN)],
  ])('%s', async (_name, final, prefixes) => {
    expect(prefixes.length).toBeGreaterThan(5);
    expect(prefixes[prefixes.length - 1]).toBe(final);
    await type('/v1/grammar/check-v2', prefixes);
    await safety.flush();
    expect(written.texts).toHaveLength(1);
    expect(inputOf(written.texts[0])).toBe(final);
    expect(decryptTextRow(written.texts[0]).output).toContain(final.toUpperCase());
    expect(written.texts[0].superseded).toBe(prefixes.length - 1);
    // Billed AI calls keep one requests row each (hash and length, never text).
    expect(written.requests.filter((r) => r.endpoint === '/v1/grammar/check-v2')).toHaveLength(prefixes.length);
  });

  it('a typo fixed while the sentence grows is the same draft', async () => {
    await type('/v1/grammar/check-v2', ['i wnat to g', 'i want to go to delhi', 'i want to go to delhi and visit india gate.']);
    await safety.flush();
    expect(written.texts.map(inputOf)).toEqual(['i want to go to delhi and visit india gate.']);
  });

  it('backspacing keeps the shorter final text', async () => {
    await type('/v1/grammar/check-v2', ['i want to go to delhi tomorrow', 'i want to go to delhi']);
    await safety.flush();
    expect(written.texts.map(inputOf)).toEqual(['i want to go to delhi']);
  });

  it('nothing is written before the draft is final', async () => {
    await type('/v1/grammar/check-v2', byWord(ENGLISH));
    expect(safety._heldCountForTests()).toBe(1);
    expect(safety._queueLengthForTests('texts')).toBe(0);
    expect(written.texts).toHaveLength(0);
  });

  it('is written once the source is idle', async () => {
    safety._setHoldIdleMsForTests(60);
    await type('/v1/grammar/check-v2', byWord(ENGLISH));
    await new Promise((r) => setTimeout(r, 150));
    expect(safety._heldCountForTests()).toBe(0);
    expect(safety._queueLengthForTests('texts')).toBe(1);
  });
});

describe('quick check (rules only) while typing: one safety.requests row for the final text', () => {
  it.each([
    ['English', ENGLISH, byWord(ENGLISH)],
    ['Tibetan', TIBETAN, bySyllable(TIBETAN)],
  ])('%s', async (_name, final, prefixes) => {
    await type('/v1/grammar/quick', prefixes);
    await safety.flush();
    const rows = quickRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].text_hash).toBe(safetyHash('text', final));
    expect(rows[0].text_chars).toBe(final.length);
    expect(rows[0].superseded).toBe(prefixes.length - 1); // the call count stays visible
    expect(written.texts).toHaveLength(0); // the quick check never stores text
  });

  it('refused or failed quick calls are still one row each', async () => {
    const a = express();
    a.use(express.json());
    a.use(safetyRequests);
    a.post('/v1/grammar/quick', (_req, res) => void res.status(429).json({ success: false }));
    for (const text of byWord(ENGLISH)) await request(a).post('/v1/grammar/quick').send({ text }).expect(429);
    await new Promise((r) => setTimeout(r, 20));
    await safety.flush();
    expect(quickRows()).toHaveLength(byWord(ENGLISH).length);
    expect(quickRows().every((r) => r.superseded === undefined)).toBe(true);
  });
});

describe('different texts are all kept', () => {
  it('switching to an unrelated text keeps both finals', async () => {
    const other = 'the weather is very nice this morning.';
    await type('/v1/grammar/check-v2', [...byWord(ENGLISH), ...byWord(other)]);
    await type('/v1/grammar/quick', [...byWord(ENGLISH), ...byWord(other)]);
    await safety.flush();
    expect(written.texts.map(inputOf).sort()).toEqual([ENGLISH, other].sort());
    expect(quickRows().map((r) => r.text_hash).sort()).toEqual([safetyHash('text', ENGLISH), safetyHash('text', other)].sort());
  });

  it('switching back and forth between two texts keeps both', async () => {
    await type('/v1/grammar/check-v2', ['i wnat to go', 'ང་ལྷ་སར་', 'i wnat to go to delhi', 'ང་ལྷ་སར་འགྲོ་གི་ཡོད།']);
    await safety.flush();
    expect(written.texts.map(inputOf).sort()).toEqual(['i wnat to go to delhi', 'ང་ལྷ་སར་འགྲོ་གི་ཡོད།'].sort());
  });

  it('the same text from two users is two rows', async () => {
    await type('/v1/grammar/check-v2', byWord(ENGLISH), 'u1');
    await type('/v1/grammar/check-v2', byWord(ENGLISH), 'u2');
    await safety.flush();
    expect(written.texts.map((r) => r.uid).sort()).toEqual(['u1', 'u2']);
  });

  it('a grammar check and a clarity check of one text are two rows', async () => {
    await type('/v1/grammar/check-v2', [ENGLISH]);
    await type('/v1/grammar/check-v2', [ENGLISH], 'u1', { mode: 'clarity' });
    await safety.flush();
    expect(written.texts).toHaveLength(2);
  });

  it('other AI features are not merged (each request is its own text)', async () => {
    await type('/v1/tone/adjust', byWord(ENGLISH));
    await safety.flush();
    expect(written.texts).toHaveLength(byWord(ENGLISH).length);
  });

  it('a source with many open drafts writes the oldest, never drops it', async () => {
    const words = ['apple', 'river', 'stone', 'cloud', 'tiger', 'lemon', 'piano', 'chair', 'ocean', 'pencil', 'garden', 'rocket'];
    const texts = words.map((w, i) => `${w} ${words[(i + 5) % 12]}s and ${w}y ${words[(i + 7) % 12]}ing.`);
    expect(texts.every((t, i) => texts.every((u, j) => i === j || !sameDraft(t, u)))).toBe(true);
    await type('/v1/grammar/check-v2', texts);
    expect(safety._heldCountForTests()).toBe(8);
    await safety.flush();
    expect(written.texts.map(inputOf).sort()).toEqual([...texts].sort());
  });
});

describe('account erasure', () => {
  it('drops the rows still waiting, of that user only', async () => {
    await type('/v1/grammar/check-v2', byWord(ENGLISH), 'u1');
    await type('/v1/grammar/quick', byWord(ENGLISH), 'u1');
    await type('/v1/grammar/check-v2', ['someone else is writing here.'], 'u2');
    expect(safety._heldCountForTests()).toBe(3);
    await safety.eraseUser('u1');
    expect(fakeSink.eraseUser).toHaveBeenCalledWith('u1');
    await safety.flush();
    expect(written.texts.map((r) => r.uid)).toEqual(['u2']);
    expect(written.requests.filter((r) => r.uid === 'u1')).toHaveLength(0);
  });
});

describe('sameDraft', () => {
  it.each([
    ['i', ENGLISH, true],
    [ENGLISH, 'i wnat to go', true], // backspaced
    ['ང་', TIBETAN, true],
    ['ང་ལྷ་སར་འགྲོ་', 'ང་ལྷ་སར་འགྲོ་གི་ཡོད།', true],
    ['i wnat to g', 'i want to go to delhi', true],
    [ENGLISH, 'the weather is very nice this morning.', false],
    ['ང་ལྷ་སར་འགྲོ་གི་ཡོད།', 'ཁྱེད་རང་གི་མིང་ལ་ག་རེ་ཟེར།', false],
    // A short unrelated text never replaces a long one, even with common words.
    ['i want to go to delhi and visit india gate and then the red fort with my friends.', 'i am fine.', false],
    ['', 'x', false],
  ])('%p then %p -> %p', (a, b, same) => {
    expect(sameDraft(a, b)).toBe(same);
  });
});
