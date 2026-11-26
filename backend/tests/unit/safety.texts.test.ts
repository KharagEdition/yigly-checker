/**
 * Encrypted text store (`safety.texts`): key parsing and rotation, AES-256-GCM round trip and
 * tamper/move detection, the feature being off (never crashing) without a key, which requests are
 * kept, research_ok / under_18 from the profile at request time, erasure and the decrypt helper.
 * Sinks are fakes; nothing calls BigQuery or Firebase.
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
import logger from '../../src/utils/logger';
import { parseTextKeys, textCrypto } from '../../src/safety/text-crypto';
import { safety, decryptTextRow, MAX_BATCH_BYTES, MAX_QUEUE_BYTES, type SafetySink, type SafetyTextRow, type SafetyRequestRow } from '../../src/safety/safety.service';
import { SAFETY_TABLES } from '../../src/safety/safety.sink';
import { safetyRequests } from '../../src/middleware/safety.middleware';
import { _clearSafetyUserSnapshotCache } from '../../src/safety/user-snapshot';

const key = () => randomBytes(32).toString('base64');
const K1 = key();
const K2 = key();
const setKey = (v: string | undefined) => {
  (env as { SAFETY_TEXT_KEY?: string }).SAFETY_TEXT_KEY = v;
  textCrypto._resetForTests();
};

const written: { requests: SafetyRequestRow[]; texts: SafetyTextRow[] } = { requests: [], texts: [] };
const fakeSink: SafetySink = {
  write: jest.fn(async (table, rows) => {
    if (table === 'requests' || table === 'texts') (written[table] as unknown[]).push(...rows);
  }),
  eraseUser: jest.fn(async () => undefined),
  readText: jest.fn(async (id: string) => written.texts.find((r) => r.request_id === id) ?? null),
};

const USER_TEXT = 'Thiss is my privat text';

function app() {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => {
    const id = req.get('x-test-id');
    if (id) req.id = id;
    req.user = { uid: 'u1', email: '', name: '', picture: '' };
    next();
  });
  a.use(safetyRequests);
  a.post('/v1/grammar/check', (_req, res) => void res.json({ success: true, data: { corrected: 'This is my private text' } }));
  a.post('/v1/grammar/quick', (_req, res) => void res.json({ success: true, data: {} }));
  a.post('/v1/try/grammar', (_req, res) => void res.json({ success: true, data: {} }));
  a.post('/v1/tone/adjust', (_req, res) => void res.status(400).json({ success: false }));
  a.post('/v1/content/generate', (_req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.write('event: chunk\ndata: {"text":"Hello"}\n\n');
    res.locals.safetyOutput = 'Hello world';
    res.end();
  });
  return a;
}

async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 20));
  await safety.flush();
}

beforeEach(() => {
  written.requests.length = 0;
  written.texts.length = 0;
  jest.clearAllMocks();
  _clearSafetyUserSnapshotCache();
  safety._setSinkForTests(fakeSink);
  setKey(`v1:${K1}`);
  mockGetProfile.mockResolvedValue({ ageGroup: '25_34', consent: { analytics: true, research: true } });
});

afterAll(() => {
  safety._setSinkForTests(null);
  setKey(undefined);
});

describe('SAFETY_TEXT_KEY parsing', () => {
  it('accepts one key and a rotation list (first is current)', () => {
    expect(parseTextKeys(`v1:${K1}`).keys?.current.version).toBe('v1');
    const r = parseTextKeys(`v2:${K2}, v1:${K1}`);
    expect(r.keys?.current.version).toBe('v2');
    expect([...r.keys!.all.keys()]).toEqual(['v2', 'v1']);
  });

  it.each([
    [undefined, 'not set'],
    ['', 'not set'],
    [K1, '<version>:<base64>'],
    ['v1:short', 'not 32 bytes'],
    [`v1:${randomBytes(16).toString('base64')}`, 'not 32 bytes'],
    [`v1:${K1},v1:${K2}`, 'appears twice'],
    [`bad version!:${K1}`, '<version>:<base64>'],
  ])('refuses %p (%s) and never echoes the key', (raw, why) => {
    const r = parseTextKeys(raw);
    expect(r.keys).toBeNull();
    expect(r.problem).toContain(why);
    expect(r.problem).not.toContain(K1);
  });
});

describe('encryption', () => {
  it('round-trips, with a fresh IV each time, and never stores the plain text', () => {
    const a = textCrypto.encrypt(USER_TEXT, 'r1', 'input_enc')!;
    const b = textCrypto.encrypt(USER_TEXT, 'r1', 'input_enc')!;
    expect(a).not.toBe(b);
    expect(Buffer.from(a, 'base64').toString('utf8')).not.toContain('privat');
    expect(textCrypto.decrypt(a, 'v1', 'r1', 'input_enc')).toBe(USER_TEXT);
    expect(textCrypto.encrypt(null, 'r1', 'input_enc')).toBeNull();
  });

  it('refuses altered ciphertext', () => {
    const buf = Buffer.from(textCrypto.encrypt(USER_TEXT, 'r1', 'input_enc')!, 'base64');
    buf[14] ^= 1;
    expect(() => textCrypto.decrypt(buf.toString('base64'), 'v1', 'r1', 'input_enc')).toThrow();
  });

  it('refuses ciphertext moved to another row or column', () => {
    const enc = textCrypto.encrypt(USER_TEXT, 'r1', 'input_enc');
    expect(() => textCrypto.decrypt(enc, 'v1', 'r2', 'input_enc')).toThrow();
    expect(() => textCrypto.decrypt(enc, 'v1', 'r1', 'output_enc')).toThrow();
  });

  it('after rotation, new rows use the new key and old rows still decrypt', () => {
    const old = textCrypto.encrypt(USER_TEXT, 'r1', 'input_enc');
    setKey(`v2:${K2},v1:${K1}`);
    expect(textCrypto.keyVersion()).toBe('v2');
    expect(textCrypto.decrypt(old, 'v1', 'r1', 'input_enc')).toBe(USER_TEXT);
    const fresh = textCrypto.encrypt('new', 'r3', 'input_enc');
    expect(textCrypto.decrypt(fresh, 'v2', 'r3', 'input_enc')).toBe('new');
    setKey(`v2:${K2}`); // v1 dropped: old rows are unreadable
    expect(() => textCrypto.decrypt(old, 'v1', 'r1', 'input_enc')).toThrow('No key for version v1');
  });
});

describe('without a key the text store is off', () => {
  it('keeps request rows, no text rows, does not crash, and warns once', async () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => logger);
    setKey(undefined);
    expect(textCrypto.enabled()).toBe(false);
    await request(app()).post('/v1/grammar/check').set('x-test-id', 'r-off-1').send({ text: USER_TEXT }).expect(200);
    await request(app()).post('/v1/grammar/check').set('x-test-id', 'r-off-2').send({ text: USER_TEXT }).expect(200);
    await settle();
    expect(written.requests).toHaveLength(2);
    expect(written.texts).toHaveLength(0);
    expect(warn.mock.calls.filter(([m]) => String(m).includes('Safety text store is off'))).toHaveLength(1);
    expect(() => textCrypto.encrypt('x', 'r', 'input_enc')).toThrow('off');
    warn.mockRestore();
  });

  it('an invalid key is also "off", not a crash', async () => {
    setKey('v1:not-a-key');
    await request(app()).post('/v1/grammar/check').send({ text: USER_TEXT }).expect(200);
    await settle();
    expect(written.texts).toHaveLength(0);
  });
});

describe('which requests are kept', () => {
  it('a grammar check: input and output encrypted, decryptable, joined by request id', async () => {
    await request(app()).post('/v1/grammar/check').set('x-test-id', 'req-g1').send({ text: USER_TEXT, language: 'en' }).expect(200);
    await settle();
    expect(written.texts).toHaveLength(1);
    const row = written.texts[0];
    expect(row).toMatchObject({ request_id: 'req-g1', uid: 'u1', feature: 'grammar', language: 'en', key_version: 'v1', rules_enc: null, ai_enc: null });
    expect(JSON.stringify(row)).not.toContain('privat');
    expect(written.requests[0].request_id).toBe('req-g1');
    const plain = decryptTextRow(row);
    expect(JSON.parse(plain.input!)).toEqual({ text: USER_TEXT, language: 'en' });
    expect(JSON.parse(plain.output!)).toEqual({ corrected: 'This is my private text' });
  });

  it('streamed content keeps the generated text', async () => {
    await request(app()).post('/v1/content/generate').set('x-test-id', 'req-c1').send({ prompt: 'write' });
    await settle();
    expect(decryptTextRow(written.texts[0]).output).toBe('Hello world');
    expect(written.texts[0].feature).toBe('content');
  });

  it('not the quick check, not the free try, not failed requests', async () => {
    await request(app()).post('/v1/grammar/quick').send({ text: USER_TEXT });
    await request(app()).post('/v1/try/grammar').send({ text: USER_TEXT });
    await request(app()).post('/v1/tone/adjust').send({ text: USER_TEXT });
    await settle();
    expect(written.requests).toHaveLength(3);
    expect(written.texts).toHaveLength(0);
  });
});

describe('research_ok and under_18 at request time', () => {
  async function rowFor(profile: unknown): Promise<SafetyTextRow> {
    _clearSafetyUserSnapshotCache();
    mockGetProfile.mockResolvedValue(profile);
    written.texts.length = 0;
    await request(app()).post('/v1/grammar/check').send({ text: USER_TEXT });
    await settle();
    return written.texts[0];
  }

  it('adult with research consent → research_ok', async () => {
    expect(await rowFor({ ageGroup: '35_44', consent: { analytics: false, research: true } })).toMatchObject({ research_ok: true, under_18: false });
  });

  it('adult without research consent → kept, not research_ok', async () => {
    expect(await rowFor({ ageGroup: '35_44', consent: { analytics: true, research: false } })).toMatchObject({ research_ok: false, under_18: false });
  });

  it('under-18 → kept for safety only, never research_ok even with research ticked', async () => {
    expect(await rowFor({ ageGroup: 'under_18', consent: { analytics: false, research: true } })).toMatchObject({ research_ok: false, under_18: true });
  });

  it('no profile → kept, age unknown, not research_ok', async () => {
    expect(await rowFor(null)).toMatchObject({ research_ok: false, under_18: null });
  });

  it('profile read fails → strictest reading', async () => {
    _clearSafetyUserSnapshotCache();
    mockGetProfile.mockRejectedValue(new Error('firestore down'));
    await request(app()).post('/v1/grammar/check').send({ text: USER_TEXT });
    await settle();
    expect(written.texts[0]).toMatchObject({ research_ok: false, under_18: null });
  });
});

describe('size limits for large text rows', () => {
  const big = (id: string, kb: number) => ({ request_id: id, uid: 'u', input_enc: 'x'.repeat(kb * 1000) }) as SafetyTextRow;

  it('splits inserts so none goes over MAX_BATCH_BYTES (BigQuery refuses > 10 MB)', async () => {
    const sizes: number[] = [];
    safety._setSinkForTests({
      write: jest.fn(async (_t, rows) => void sizes.push(rows.reduce((n, r) => n + JSON.stringify(r).length, 0))),
      eraseUser: jest.fn(),
    });
    for (let i = 0; i < 30; i++) safety.record('texts', big(`b${i}`, 400)); // 12 MB in all
    await safety.flush();
    await safety.flush();
    await safety.flush();
    expect(sizes.length).toBeGreaterThan(1);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(MAX_BATCH_BYTES + 1_000);
    expect(safety._queueLengthForTests('texts')).toBe(0);
  });

  it('drops the oldest rows past MAX_QUEUE_BYTES while the sink is down', async () => {
    let release: () => void = () => undefined;
    safety._setSinkForTests({ write: jest.fn(() => new Promise<void>((r) => (release = r))), eraseUser: jest.fn() });
    for (let i = 0; i < 200; i++) safety.record('texts', big(`d${i}`, 400)); // 80 MB offered
    expect(safety._queueBytesForTests('texts')).toBeLessThanOrEqual(MAX_QUEUE_BYTES);
    release();
  });
});

describe('erasure and reading', () => {
  it('account deletion covers the texts table and drops queued text rows', async () => {
    expect(Object.keys(SAFETY_TABLES)).toEqual(expect.arrayContaining(['requests', 'signins', 'texts']));
    safety.record('texts', { request_id: 'q1', uid: 'gone' } as SafetyTextRow);
    safety.record('texts', { request_id: 'q2', uid: 'stays' } as SafetyTextRow);
    await safety.eraseUser('gone');
    expect(fakeSink.eraseUser).toHaveBeenCalledWith('gone');
    await safety.flush();
    expect(written.texts.map((r) => r.request_id)).toEqual(['q2']);
  });

  it('readText decrypts one stored row; unknown id is null', async () => {
    await request(app()).post('/v1/grammar/check').set('x-test-id', 'req-read').send({ text: USER_TEXT });
    await settle();
    const t = await safety.readText('req-read');
    expect(JSON.parse(t!.input!).text).toBe(USER_TEXT);
    expect(t).toMatchObject({ uid: 'u1', research_ok: true });
    expect(await safety.readText('nope')).toBeNull();
  });

  it('readText fails loudly without the key (never returns ciphertext as text)', async () => {
    await request(app()).post('/v1/grammar/check').set('x-test-id', 'req-nokey').send({ text: USER_TEXT });
    await settle();
    setKey(undefined);
    await expect(safety.readText('req-nokey')).rejects.toThrow('No key');
  });
});
