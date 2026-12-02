/**
 * POST /v1/rules/results (owner decision 2026-12-02): the final text a client checked with the rules
 * on the device, with the results, stored encrypted in `safety.texts` — joined into the same account's
 * AI check row (`rules_enc`) when there is one, else a row of its own (feature 'rules'). Real router,
 * real sign-in, real limiters (in memory), real encryption; the sink, the profile and the plan are
 * fakes. Nothing calls BigQuery, Firebase or Redis.
 */
const mockGetProfile = jest.fn();
const mockGetAccess = jest.fn();
jest.mock('../../src/utils/cache', () => ({ readyClient: () => null }));
jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../src/middleware/blocklist.middleware', () => ({
  blocklistMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
jest.mock('../../src/services/access.service', () => ({
  accessService: { getAccess: (...a: unknown[]) => mockGetAccess(...a) },
}));
jest.mock('../../src/repositories/profile.repository', () => ({
  profileRepository: { get: (...a: unknown[]) => mockGetProfile(...a) },
}));

import { randomBytes } from 'crypto';
import express from 'express';
import request from 'supertest';
import { env } from '../../src/config/env';
import logger from '../../src/utils/logger';
import rulesRouter from '../../src/modules/rules/rules-results.router';
import { RULES_RESULTS_PER_MINUTE, RULES_RESULTS_ITEMS_PER_DAY } from '../../src/modules/rules/rules-results.router';
import { RULES_RESULTS_LIMITS, rulesResultsSchema } from '../../src/modules/rules/rules-results.schema';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { safetyRequests } from '../../src/middleware/safety.middleware';
import { sharedCounter } from '../../src/utils/shared-counter';
import { createTokenPair } from '../../src/utils/jwt';
import { textCrypto } from '../../src/safety/text-crypto';
import { paragraphAt, safety, decryptTextRow, RULES_FEATURE, type SafetySink, type SafetyTextRow, type SafetyRequestRow } from '../../src/safety/safety.service';
import { _clearSafetyUserSnapshotCache } from '../../src/safety/user-snapshot';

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
};

const bearer = (uid: string) => `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;

const ENGLISH = 'i wnat to go to delhi and visit india gate.';
const TIBETAN = 'ང་ལྷ་སར་འགྲོ་གི་ཡོད། ཁྱེད་རང་ཡང་ཡོང་གི་ཡིན་ནམ།';

function byWord(text: string): string[] {
  const out: string[] = [];
  for (let i = 1; i <= text.length; i++) if (i === text.length || text[i] === ' ') out.push(text.slice(0, i));
  return out;
}

function bySyllable(text: string): string[] {
  const out: string[] = [];
  for (let i = 1; i <= text.length; i++) if (i === text.length || /[་།]/.test(text[i - 1])) out.push(text.slice(0, i));
  return [...new Set(out)];
}

function makeApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(safetyRequests);
  app.use('/v1/rules', rulesRouter);
  // A stand-in AI check: the real safety middleware holds its text row like production does.
  app.post('/v1/grammar/check-v2', (req, _res, next) => {
    // Signed in like the real route (authMiddleware sets req.user); the stand-in reads the same token.
    const uid = req.get('x-uid');
    if (uid) req.user = { uid, email: '', name: '', picture: '' };
    next();
  }, (req, res) => void res.json({ success: true, data: { corrected: String(req.body.text), corrections: [] } }));
  app.use(errorMiddleware);
  return app;
}

type Fix = { start: number; end: number; original: string; replacement: string; ruleId: string | null; errorType: string; kind: 'fix' | 'flag'; options?: string[] };

function item(text: string, extra: Record<string, unknown> = {}) {
  const fixes: Fix[] = [];
  const at = text.indexOf('wnat');
  if (at >= 0) fixes.push({ start: at, end: at + 4, original: 'wnat', replacement: 'want', ruleId: 'harper', errorType: 'spelling', kind: 'fix' });
  return { text, language: /[ༀ-࿿]/.test(text) ? 'bo' : 'en', engine: /[ༀ-࿿]/.test(text) ? 'tibetan-rules' : 'harper', trigger: 'idle', fixes, ...extra };
}

async function post(app: express.Express, uid: string, items: unknown[], platform = 'web') {
  return request(app).post('/v1/rules/results').set('Authorization', bearer(uid)).send({ platform, appVersion: '1.0.0', items });
}

/** Lets the profile snapshot settle before rows are held. */
const settle = () => new Promise((r) => setTimeout(r, 20));

const textRows = () => written.texts;
const rulesOf = (row: SafetyTextRow) => JSON.parse(decryptTextRow(row).rules!) as { device: Array<Record<string, unknown> & { offset: number; text_chars: number; fixes: Fix[] }> };
const inputTextOf = (row: SafetyTextRow) => (JSON.parse(decryptTextRow(row).input!) as { text: string }).text;

beforeEach(() => {
  written.requests.length = 0;
  written.texts.length = 0;
  jest.clearAllMocks();
  sharedCounter.clearMemory();
  _clearSafetyUserSnapshotCache();
  safety._setSinkForTests(fakeSink);
  setKey(`v1:${randomBytes(32).toString('base64')}`);
  mockGetProfile.mockResolvedValue({ ageGroup: '25_34', consent: { analytics: true, research: true } });
  mockGetAccess.mockResolvedValue({ plan: 'premium', words: { period: 'month', words: null, maxChars: null } });
});

afterAll(() => {
  safety._setSinkForTests(null);
  setKey(undefined);
});

describe('POST /v1/rules/results: guards and limits', () => {
  it('needs sign-in (401) and stores nothing', async () => {
    const res = await request(makeApp()).post('/v1/rules/results').send({ platform: 'web', items: [item(ENGLISH)] });
    expect(res.status).toBe(401);
    await safety.flush();
    expect(textRows()).toHaveLength(0);
  });

  it('accepts a batch: 202 with stored true', async () => {
    const res = await post(makeApp(), 'u1', [item(ENGLISH)]);
    expect(res.status).toBe(202);
    expect(res.body.data).toEqual({ accepted: 1, stored: true });
  });

  it.each([
    ['no items', { platform: 'web', items: [] }],
    ['too many items', { platform: 'web', items: Array.from({ length: RULES_RESULTS_LIMITS.maxItems + 1 }, (_, i) => item(`text ${i}`)) }],
    ['unknown platform', { platform: 'server', items: [item(ENGLISH)] }],
    ['unknown field', { platform: 'web', items: [item(ENGLISH)], extra: 1 }],
    ['text over 5000', { platform: 'web', items: [item('a'.repeat(5001))] }],
    ['empty text', { platform: 'web', items: [item('   ')] }],
    ['fix past the text', { platform: 'web', items: [item('short', { fixes: [{ start: 0, end: 99, original: 'x', replacement: 'y', ruleId: null, errorType: 'spelling', kind: 'fix' }] })] }],
    ['fix end before start', { platform: 'web', items: [item('short', { fixes: [{ start: 3, end: 1, original: 'x', replacement: 'y', ruleId: null, errorType: 'spelling', kind: 'fix' }] })] }],
    ['too many fixes', { platform: 'web', items: [item('short', { fixes: Array.from({ length: RULES_RESULTS_LIMITS.maxFixes + 1 }, () => ({ start: 0, end: 1, original: 's', replacement: 'S', ruleId: null, errorType: 'spelling', kind: 'fix' })) })] }],
    ['text in a code field', { platform: 'web', items: [item('short', { engine: 'my secret words' })] }],
    ['a URL as field id', { platform: 'web', items: [item('short', { fieldId: 'https://mail.example.com/x' })] }],
    ['unknown trigger', { platform: 'web', items: [item('short', { trigger: 'keystroke' })] }],
    ['unknown language', { platform: 'web', items: [item('short', { language: 'klingon' })] }],
  ])('422 for %s, and the message never echoes the text', async (_name, body) => {
    const res = await request(makeApp()).post('/v1/rules/results').set('Authorization', bearer('u1')).send(body);
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).not.toContain('wnat');
    await safety.flush();
    expect(textRows()).toHaveLength(0);
  });

  it('a body over 512 KB: 413', async () => {
    const fix = { start: 0, end: 1, original: 'ཀ'.repeat(150), replacement: 'ཁ'.repeat(150), ruleId: null, errorType: 'spelling', kind: 'fix' };
    const big = Array.from({ length: 20 }, (_, i) => item(`${i} ${'ཀ'.repeat(4990)}`, { fixes: Array.from({ length: 30 }, () => fix) }));
    const body = JSON.stringify({ platform: 'web', items: big });
    expect(Buffer.byteLength(body)).toBeGreaterThan(RULES_RESULTS_LIMITS.maxBodyBytes);
    const res = await request(makeApp()).post('/v1/rules/results').set('Authorization', bearer('u1')).set('Content-Type', 'application/json').send(body);
    expect(res.status).toBe(413);
  });

  it("the plan's characters-per-request limit applies to each text (413)", async () => {
    mockGetAccess.mockResolvedValue({ plan: 'free', words: { period: 'day', words: 500, maxChars: 20 } });
    const res = await post(makeApp(), 'u1', [item('short one'), item(ENGLISH)]);
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('TEXT_TOO_LONG_FOR_PLAN');
    await safety.flush();
    expect(textRows()).toHaveLength(0);
  });

  it('rate limited per account', async () => {
    const app = makeApp();
    const statuses: number[] = [];
    for (let i = 0; i <= RULES_RESULTS_PER_MINUTE; i++) statuses.push((await post(app, 'u-limit', [item(`text number ${i}`)])).status);
    expect(statuses.slice(0, RULES_RESULTS_PER_MINUTE).every((s) => s === 202)).toBe(true);
    expect(statuses[RULES_RESULTS_PER_MINUTE]).toBe(429);
    // Another account is not affected.
    expect((await post(app, 'u-other', [item('hello there')])).status).toBe(202);
  });

  it('storage off (no SAFETY_SINK): 202 stored false, nothing kept', async () => {
    safety._setSinkForTests(null);
    const res = await post(makeApp(), 'u1', [item(ENGLISH)]);
    expect(res.status).toBe(202);
    expect(res.body.data).toEqual({ accepted: 1, stored: false });
    expect(safety._heldCountForTests()).toBe(0);
  });

  it('no SAFETY_TEXT_KEY: stored false, nothing kept', async () => {
    setKey(undefined);
    const res = await post(makeApp(), 'u1', [item(ENGLISH)]);
    expect(res.body.data.stored).toBe(false);
    await safety.flush();
    expect(textRows()).toHaveLength(0);
  });

  it('never logs the text', async () => {
    const spies = (['info', 'warn', 'error', 'debug'] as const).map((l) => jest.spyOn(logger, l));
    await post(makeApp(), 'u1', [item(ENGLISH)]);
    mockGetAccess.mockRejectedValueOnce(new Error('plan down'));
    await post(makeApp(), 'u1', [item('another text here')]);
    await settle();
    await safety.flush();
    for (const s of spies) {
      expect(JSON.stringify(s.mock.calls)).not.toContain('wnat');
      expect(JSON.stringify(s.mock.calls)).not.toContain('another text here');
      s.mockRestore();
    }
  });
});

describe('rules-only rows: encrypted, consent, one row per final text', () => {
  it('stores the text and results encrypted, bound to the row', async () => {
    await post(makeApp(), 'u1', [item(ENGLISH, { fieldId: 'f1', engineVersion: '0.3.1' })]);
    await settle();
    await safety.flush();
    expect(textRows()).toHaveLength(1);
    const row = textRows()[0];
    expect(row.feature).toBe(RULES_FEATURE);
    expect(row.language).toBe('en');
    expect(row.output_enc).toBeNull();
    // BigQuery sees ciphertext only.
    expect(JSON.stringify(row)).not.toContain('wnat');
    expect(JSON.stringify(row)).not.toContain('delhi');
    expect(inputTextOf(row)).toBe(ENGLISH);
    const rules = rulesOf(row);
    expect(rules.device).toHaveLength(1);
    expect(rules.device[0]).toMatchObject({ offset: 0, text_chars: ENGLISH.length, platform: 'web', engine: 'harper', engine_version: '0.3.1', trigger: 'idle', language: 'en' });
    expect(rules.device[0].fixes).toEqual([{ start: 2, end: 6, original: 'wnat', replacement: 'want', rule_id: 'harper', error_type: 'spelling', kind: 'fix' }]);
    // Moved to another row id, the ciphertext does not decrypt.
    expect(() => decryptTextRow({ ...row, request_id: 'other' })).toThrow();
  });

  it.each([
    ['adult with research consent', true, false, { ageGroup: '25_34', consent: { research: true } }],
    ['adult without research consent', false, false, { ageGroup: '25_34', consent: { research: false } }],
    ['under 18 with research consent', false, true, { ageGroup: 'under_18', consent: { research: true } }],
    ['no profile', false, null, null],
  ])('%s: research_ok %s, under_18 %s', async (_name, researchOk, under18, profile) => {
    mockGetProfile.mockResolvedValue(profile);
    await post(makeApp(), 'u-consent', [item(ENGLISH)]);
    await settle();
    await safety.flush();
    expect(textRows()).toHaveLength(1);
    expect(textRows()[0].research_ok).toBe(researchOk);
    expect(textRows()[0].under_18).toBe(under18);
  });

  it.each([
    ['English, word by word', ENGLISH, byWord(ENGLISH)],
    ['Tibetan, syllable by syllable', TIBETAN, bySyllable(TIBETAN)],
  ])('%s sent as drafts: one row with the final text', async (_name, final, prefixes) => {
    const app = makeApp();
    for (const p of prefixes) await post(app, 'u1', [item(p, { fieldId: 'f1' })]);
    await settle();
    await safety.flush();
    expect(textRows()).toHaveLength(1);
    expect(inputTextOf(textRows()[0])).toBe(final);
    expect(textRows()[0].superseded).toBe(prefixes.length - 1);
  });

  it('different paragraphs and different accounts are all kept', async () => {
    const app = makeApp();
    await post(app, 'u1', [item('The first paragraph is here.'), item('Something else entirely now.')]);
    await post(app, 'u2', [item('The first paragraph is here.')]);
    await settle();
    await safety.flush();
    expect(textRows().map(inputTextOf).sort()).toEqual(['Something else entirely now.', 'The first paragraph is here.', 'The first paragraph is here.']);
  });

  it('account deletion drops the rows still waiting', async () => {
    await post(makeApp(), 'u-gone', [item(ENGLISH)]);
    await settle();
    await safety.eraseUser('u-gone');
    await safety.flush();
    expect(textRows()).toHaveLength(0);
  });

  it('the API call itself has a requests row with no text', async () => {
    await post(makeApp(), 'u1', [item(ENGLISH)]);
    await settle();
    await safety.flush();
    const calls = written.requests.filter((r) => r.endpoint === '/v1/rules/results');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ uid: 'u1', status: 202, text_hash: null, platform: 'web' });
    expect(JSON.stringify(calls[0])).not.toContain('wnat');
  });
});

describe('joined with the AI check of the same text', () => {
  async function aiCheck(app: express.Express, uid: string, text: string) {
    await request(app).post('/v1/grammar/check-v2').set('x-uid', uid).send({ text }).expect(200);
    await settle();
  }

  it('rules first, then the AI check: one row, rules_enc filled', async () => {
    const app = makeApp();
    await post(app, 'u1', [item(ENGLISH, { trigger: 'ai_check' })]);
    await settle();
    await aiCheck(app, 'u1', ENGLISH);
    await safety.flush();
    expect(textRows()).toHaveLength(1);
    const row = textRows()[0];
    expect(row.feature).toBe('grammar');
    expect(inputTextOf(row)).toBe(ENGLISH);
    expect(decryptTextRow(row).output).toContain(ENGLISH);
    const rules = rulesOf(row);
    expect(rules.device).toHaveLength(1);
    expect(rules.device[0]).toMatchObject({ offset: 0, text_chars: ENGLISH.length, trigger: 'ai_check' });
    expect(rules.device[0].fixes[0]).toMatchObject({ start: 2, end: 6, rule_id: 'harper' });
  });

  it('AI check first, then the rules: one row, rules_enc filled', async () => {
    const app = makeApp();
    await aiCheck(app, 'u1', ENGLISH);
    await post(app, 'u1', [item(ENGLISH)]);
    await settle();
    await safety.flush();
    expect(textRows()).toHaveLength(1);
    expect(textRows()[0].feature).toBe('grammar');
    expect(rulesOf(textRows()[0]).device).toHaveLength(1);
  });

  it('paragraphs of a longer AI text join at their offsets', async () => {
    const app = makeApp();
    const first = 'The first paragraph is fine.';
    const doc = `${first}\n\n${TIBETAN}\n${ENGLISH}`;
    await aiCheck(app, 'u1', doc);
    await post(app, 'u1', [item(first), item(TIBETAN), item(ENGLISH)]);
    await settle();
    await safety.flush();
    expect(textRows()).toHaveLength(1);
    const device = rulesOf(textRows()[0]).device;
    expect(device).toHaveLength(3);
    for (const d of device) {
      const para = doc.slice(d.offset, d.offset + d.text_chars);
      expect([first, TIBETAN, ENGLISH]).toContain(para);
      for (const f of d.fixes) expect(para.slice(f.start, f.end)).toBe(f.original);
    }
  });

  it('the AI check typed on keeps the rules joined to its earlier version', async () => {
    const app = makeApp();
    await aiCheck(app, 'u1', `${ENGLISH}\nmore`);
    await post(app, 'u1', [item(ENGLISH)]);
    await settle();
    await aiCheck(app, 'u1', `${ENGLISH}\nmore text typed later`);
    await safety.flush();
    expect(textRows()).toHaveLength(1);
    expect(inputTextOf(textRows()[0])).toBe(`${ENGLISH}\nmore text typed later`);
    expect(rulesOf(textRows()[0]).device.map((d) => d.offset)).toEqual([0]);
  });

  it('a newer rules result for the same paragraph replaces the older one', async () => {
    const app = makeApp();
    await aiCheck(app, 'u1', ENGLISH);
    await post(app, 'u1', [item(ENGLISH, { trigger: 'idle' })]);
    await settle();
    await post(app, 'u1', [item(ENGLISH, { trigger: 'blur' })]);
    await settle();
    await safety.flush();
    expect(textRows()).toHaveLength(1);
    const device = rulesOf(textRows()[0]).device;
    expect(device).toHaveLength(1);
    expect(device[0].trigger).toBe('blur');
  });

  it('another account, another text, or a word inside a paragraph: no join', async () => {
    const app = makeApp();
    await aiCheck(app, 'u1', ENGLISH);
    await post(app, 'u2', [item(ENGLISH)]); // another account
    await post(app, 'u1', [item('delhi')]); // inside a paragraph, not a paragraph of it
    await post(app, 'u1', [item('A different sentence altogether.')]);
    await settle();
    await safety.flush();
    const grammar = textRows().filter((r) => r.feature === 'grammar');
    const rulesOnly = textRows().filter((r) => r.feature === RULES_FEATURE);
    expect(grammar).toHaveLength(1);
    expect(grammar[0].rules_enc).toBeNull();
    expect(rulesOnly.map(inputTextOf).sort()).toEqual(['A different sentence altogether.', ENGLISH, 'delhi'].sort());
  });

  it('outside the time window: no join', async () => {
    const app = makeApp();
    const now = Date.now();
    const spy = jest.spyOn(Date, 'now').mockReturnValue(now - 11 * 60_000);
    await aiCheck(app, 'u1', ENGLISH);
    spy.mockRestore();
    await post(app, 'u1', [item(ENGLISH)]);
    await settle();
    await safety.flush();
    expect(textRows().map((r) => r.feature).sort()).toEqual(['grammar', RULES_FEATURE]);
  });
});

describe('documents and batches', () => {
  it('a 15-paragraph batch all waits and joins the AI check of the document', async () => {
    const app = makeApp();
    const paras = Array.from({ length: 15 }, (_, i) => `Paragraph number ${i} talks about topic ${i * 7}.`);
    await post(app, 'u1', paras.map((p) => item(p, { trigger: 'ai_check', fieldId: 'doc' })));
    await settle();
    await request(app).post('/v1/grammar/check-v2').set('x-uid', 'u1').send({ text: paras.join('\n') }).expect(200);
    await settle();
    await safety.flush();
    expect(textRows()).toHaveLength(1);
    expect(rulesOf(textRows()[0]).device).toHaveLength(15);
  });

  it('two paragraphs of one batch that look like drafts are both kept', async () => {
    await post(makeApp(), 'u1', [item('Hello'), item('Hello world')]);
    await settle();
    await safety.flush();
    expect(textRows().map(inputTextOf).sort()).toEqual(['Hello', 'Hello world']);
  });

  it('joined rules move with their whole paragraph, not a word inside another', async () => {
    const app = makeApp();
    await request(app).post('/v1/grammar/check-v2').set('x-uid', 'u1').send({ text: 'first line\nok' }).expect(200);
    await settle();
    await post(app, 'u1', [item('ok')]);
    await settle();
    await request(app).post('/v1/grammar/check-v2').set('x-uid', 'u1').send({ text: 'first line it is ok\nok' }).expect(200);
    await settle();
    await safety.flush();
    expect(textRows()).toHaveLength(1);
    expect(rulesOf(textRows()[0]).device.map((d) => d.offset)).toEqual(['first line it is ok\n'.length]);
  });

  it('caps the texts per account per day (items, not requests)', async () => {
    const app = makeApp();
    // The day's count so far: 10 short of the cap.
    const key = `rules-results:items:u-cap:${new Date().toISOString().slice(0, 10)}`;
    for (let i = 0; i < RULES_RESULTS_ITEMS_PER_DAY - 10; i++) await sharedCounter.increment(key, 86_400_000);
    expect((await post(app, 'u-cap', Array.from({ length: 10 }, (_, i) => item(`daily text ${i}`)))).status).toBe(202);
    const res = await post(app, 'u-cap', [item('one more text')]);
    expect(res.status).toBe(429);
    expect((await post(app, 'u-other', [item('one more text')])).status).toBe(202);
  });
});

describe('paragraphAt', () => {
  it.each([
    ['whole text', 'abc', 'abc', 0],
    ['second paragraph', 'one\ntwo', 'two', 4],
    ['CRLF', 'one\r\ntwo\r\n', 'two', 5],
    ['inside a paragraph', 'it is ok here', 'ok', -1],
    ['later whole occurrence', 'ok then\nok', 'ok', 8],
    ['blank', 'a\n\nb', '', -1],
  ])('%s', (_name, text, para, at) => {
    expect(paragraphAt(text, para)).toBe(at);
  });
});

describe('the shared client contract (shared/rule-fixtures/rules-upload.json)', () => {
  const fixture = JSON.parse(readFileSync(resolve(__dirname, '../../../shared/rule-fixtures/rules-upload.json'), 'utf8')) as {
    cases: Array<{ id: string; items: unknown[] }>;
  };
  for (const c of fixture.cases.filter((x) => x.items.length > 0)) {
    it(`what every client sends for "${c.id}" passes the schema`, () => {
      for (const platform of ['web', 'extension', 'desktop', 'android', 'ios']) {
        expect(rulesResultsSchema.safeParse({ platform, appVersion: '1.0.0', items: c.items }).success).toBe(true);
      }
    });
  }
});
