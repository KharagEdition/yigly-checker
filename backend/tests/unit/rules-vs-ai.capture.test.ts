/**
 * Rules vs AI on real grammar controllers (plan step 4): the rules run on the original text beside the
 * model, the comparison uses the model's OWN edits (not the Tibetan rule repairs applied after it), one
 * check_results row per check, never text in it, never a slower or failed answer, the consent rule.
 * The AI provider and the BigQuery sink are fakes; Harper is a fake linter. No network.
 */

const mockInvoke = jest.fn();
const mockGetAccess = jest.fn();
const mockGetProfile = jest.fn();

jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    JWT_SECRET: 'test_jwt_secret_minimum_32_chars_here',
    AI_PROVIDER: 'gemini',
    GEMINI_MODEL: 'gemini-2.5-flash-lite',
    OPENAI_MODEL: 'gpt-4o',
    ANTHROPIC_MODEL: 'claude-opus-4-6',
    AI_FALLBACK_ENABLED: false,
    LANGUAGETOOL_ENABLED: false,
    TIBETAN_RULES_ENABLED: true,
    TIBETAN_PROMPT_HINTS_ENABLED: false,
    QUICK_ENGLISH_ENABLED: false,
    RULES_VS_AI_ENABLED: true,
    RULES_VS_AI_BUDGET_MS: '300',
    ANALYTICS_SINK: 'none',
  },
}));
jest.mock('../../src/providers/ai/ai.factory', () => {
  const provider = () => ({ invoke: mockInvoke, stream: jest.fn(), model: {} });
  return {
    getAiProvider: jest.fn(provider),
    getAiProviderForTask: jest.fn(provider),
    getAiProviderForModel: jest.fn(provider),
    initAiProvider: jest.fn(),
    resetAiProvider: jest.fn(),
  };
});
jest.mock('../../src/services/access.service', () => ({
  accessService: { getAccess: (...a: unknown[]) => mockGetAccess(...a), invalidate: jest.fn(), invalidateAll: jest.fn() },
}));
jest.mock('../../src/repositories/profile.repository', () => ({
  profileRepository: { get: (...a: unknown[]) => mockGetProfile(...a) },
}));

import express, { type Request, type Response, type NextFunction } from 'express';
import request from 'supertest';
import { analytics, type CheckResultRow, type EventRow } from '../../src/analytics/analytics.service';
import { _clearEventUserContextCache } from '../../src/analytics/user-context';
import { grammarV2Controller } from '../../src/modules/grammar/grammar-v2.controller';
import { grammarController } from '../../src/modules/grammar/grammar.controller';
import { quickService, type QuickResult } from '../../src/modules/grammar/quick.service';
import { _inFlightForTests, _setRulesRunnerForTests, type RulesVsAiCapture } from '../../src/modules/grammar/rules-vs-ai.capture';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { TIBETAN_RULES_VERSION } from '../../src/utils/tibetan/rule-fixes';
import type { LintLike, Linter } from '../../src/utils/basic-check/harper-lints';

const rows: CheckResultRow[] = [];
const fakeSink = {
  write: jest.fn(async (_r: EventRow[]) => undefined),
  writeCheckResults: jest.fn(async (r: CheckResultRow[]) => void rows.push(...r)),
};

/** Fake Harper: "a apple" → "an apple" (a lint on "a"). */
const fakeLinter = async (): Promise<Linter> => ({
  lint: async (text: string): Promise<LintLike[]> => {
    const at = text.indexOf('a apple');
    if (at < 0) return [];
    return [{
      lint_kind: () => 'Miscellaneous',
      span: () => ({ start: at, end: at + 1 }),
      message: () => 'Use “an”',
      suggestions: () => [{ kind: () => 0, get_replacement_text: () => 'an' }],
    }];
  },
});
const realCheck = quickService.check.bind(quickService);
const withHarper = (text: string, id: string): Promise<QuickResult> => realCheck(text, id, fakeLinter);

let lastReq: Request | undefined;

function app() {
  const a = express();
  a.use(express.json());
  a.use((req: Request, _res: Response, next: NextFunction) => {
    req.id = `req-${Math.random().toString(36).slice(2, 10)}`;
    req.user = { uid: 'u1', email: '', name: '', picture: '' };
    lastReq = req;
    next();
  });
  a.post('/v1/grammar/check-v2', grammarV2Controller.analyze);
  a.post('/v1/grammar/check', grammarController.check);
  a.use(errorMiddleware);
  return a;
}

function modelSays(fixed: string): void {
  mockInvoke.mockResolvedValueOnce(JSON.stringify({ fixed_text: fixed, honorific_register: 'unknown' }));
}

/** The capture of the last request, then the analytics flush. */
async function settle(): Promise<RulesVsAiCapture | null | undefined> {
  const capture = await lastReq?.rulesVsAi;
  await new Promise((r) => setTimeout(r, 20));
  await analytics.flush();
  return capture;
}

beforeEach(() => {
  rows.length = 0;
  lastReq = undefined;
  jest.clearAllMocks();
  mockInvoke.mockReset();
  _clearEventUserContextCache();
  _setRulesRunnerForTests(null);
  analytics._setSinkForTests(fakeSink);
  mockGetAccess.mockResolvedValue({ role: 'user', tier: 'free', groupId: null });
  mockGetProfile.mockResolvedValue({ ageGroup: '25_34', country: 'IN', consent: { analytics: true } });
});

afterAll(() => analytics._setSinkForTests(null));

// The rules add the missing shad at the end of this sentence.
const NO_SHAD = 'ང་ཚོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད';

describe('Tibetan', () => {
  it("compares with the model's own edits: a fix only the rules made is rules_only, though the answer has it", async () => {
    modelSays(NO_SHAD); // the model missed the shad
    const res = await request(app()).post('/v1/grammar/check-v2').send({ text: NO_SHAD, language: 'bo' });
    expect(res.status).toBe(200);
    expect(res.body.data.corrected).toBe(`${NO_SHAD}།`); // the rule repair is still in the answer
    const capture = await settle();
    expect(capture!.comparison).toMatchObject({ rules_fix_count: 1, ai_count: 0, both_count: 0, rules_only_count: 1 });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      endpoint: 'grammar_v2',
      language: 'bo',
      engine_version: `bo:${TIBETAN_RULES_VERSION}`,
      user_id: 'u1',
      rules_count: 1,
      ai_count: 0,
      rules_only_count: 1,
      final_count: 1,
      ai_cached: false,
      ranged: false,
    });
    const perRule = JSON.parse(rows[0].per_rule);
    expect(perRule[0]).toMatchObject({ source: 'rules', kind: 'fix', outcome: 'rules_only' });
    expect(perRule[0].rule_id).toEqual(expect.any(String));
    expect(JSON.stringify(rows)).not.toContain('སློབ');
  });

  it('the model made the same fix → both', async () => {
    modelSays(`${NO_SHAD}།`);
    await request(app()).post('/v1/grammar/check-v2').send({ text: NO_SHAD, language: 'bo' });
    const capture = await settle();
    expect(capture!.comparison).toMatchObject({ both_count: 1, rules_only_count: 0, ai_only_count: 0 });
    expect(rows[0].both_count).toBe(1);
  });

  it('exposes both fix lists with spans and text for the safety layer (req.rulesVsAi), UTF-16 offsets into the sent text', async () => {
    const sent = `  ${NO_SHAD}`; // leading spaces: the model gets the trimmed text, offsets still index the sent one
    modelSays(`${NO_SHAD}།`);
    await request(app()).post('/v1/grammar/check-v2').send({ text: sent, language: 'bo' });
    const capture = (await settle())!;
    expect(capture.rules.length).toBe(1);
    expect(capture.ai.length).toBe(1);
    for (const f of [...capture.rules, ...capture.ai]) expect(sent.slice(f.start, f.end)).toBe(f.original);
    expect(capture.ai[0].replacement).toContain('།');
  });

  it('the old /v1/grammar/check endpoint is compared too', async () => {
    modelSays(NO_SHAD);
    await request(app()).post('/v1/grammar/check').send({ text: NO_SHAD, language: 'bo' });
    await settle();
    expect(rows[0]).toMatchObject({ endpoint: 'grammar', language: 'bo' });
  });
});

describe('English and mixed text', () => {
  it('Harper and the model fix the same word → both; another model fix → ai_only', async () => {
    _setRulesRunnerForTests(withHarper);
    modelSays('I ate an apple yesterday.');
    await request(app()).post('/v1/grammar/check-v2').send({ text: 'I ate a apple today.', language: 'en' });
    const capture = await settle();
    expect(capture!.comparison).toMatchObject({ both_count: 1, ai_only_count: 1, rules_only_count: 0 });
    expect(rows[0]).toMatchObject({ language: 'en', engine_version: 'en:harper' });
    expect(JSON.parse(rows[0].per_rule)).toEqual(
      expect.arrayContaining([expect.objectContaining({ rule_id: 'harper', outcome: 'both' })]),
    );
    expect(JSON.stringify(rows)).not.toContain('apple');
  });

  it('English rules off: nothing was read, so no row (an empty rule list would claim the AI found more)', async () => {
    modelSays('I ate an apple today.');
    await request(app()).post('/v1/grammar/check-v2').send({ text: 'I ate a apple today.', language: 'en' });
    expect(await settle()).toBeNull();
    expect(rows).toHaveLength(0);
  });

  it('mixed text with English rules off: only the Tibetan fixes are compared', async () => {
    const text = `I ate a apple today. ${NO_SHAD}`;
    modelSays(`I ate an apple today. ${NO_SHAD}།`);
    await request(app()).post('/v1/grammar/check-v2').send({ text, language: 'bo' });
    const capture = (await settle())!;
    expect(capture.ai.every((f) => /[ༀ-࿿]/.test(f.original + f.replacement))).toBe(true);
    expect(capture.comparison).toMatchObject({ both_count: 1, ai_only_count: 0 });
  });
});

describe('never slows or fails the answer', () => {
  it('rules slower than the budget: the answer comes at once, no row', async () => {
    _setRulesRunnerForTests((text, id) => new Promise((r) => setTimeout(() => void realCheck(text, id).then(r), 1500)));
    modelSays(NO_SHAD);
    const started = Date.now();
    const res = await request(app()).post('/v1/grammar/check-v2').send({ text: NO_SHAD, language: 'bo' });
    expect(res.status).toBe(200);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(await settle()).toBeNull();
    expect(rows).toHaveLength(0);
  });

  it('rules throwing: the answer is unchanged, no row', async () => {
    _setRulesRunnerForTests(async () => {
      throw new Error('boom');
    });
    modelSays(NO_SHAD);
    const before = _inFlightForTests(); // a slow run of the test above may still be going
    const res = await request(app()).post('/v1/grammar/check-v2').send({ text: NO_SHAD, language: 'bo' });
    expect(res.status).toBe(200);
    expect(await settle()).toBeNull();
    expect(rows).toHaveLength(0);
    expect(_inFlightForTests()).toBe(before); // the failed run is no longer counted
  });

  it('the AI failing: the error is passed on, no row', async () => {
    mockInvoke.mockRejectedValue(new Error('503 Service Unavailable'));
    const res = await request(app()).post('/v1/grammar/check-v2').send({ text: NO_SHAD, language: 'bo' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await settle()).toBeNull();
    expect(rows).toHaveLength(0);
  });
});

describe('skipped checks and consent', () => {
  it('clarity mode is not compared', async () => {
    modelSays('I ate an apple today.');
    await request(app()).post('/v1/grammar/check-v2').send({ text: 'I ate a apple today.', language: 'en', mode: 'clarity' });
    expect(lastReq!.rulesVsAi).toBeUndefined();
  });

  it('analytics off: the rules are not run at all', async () => {
    analytics._setSinkForTests(null);
    const runner = jest.fn(withHarper);
    _setRulesRunnerForTests(runner);
    modelSays(NO_SHAD);
    await request(app()).post('/v1/grammar/check-v2').send({ text: NO_SHAD, language: 'bo' });
    await new Promise((r) => setTimeout(r, 20));
    expect(runner).not.toHaveBeenCalled();
    expect(lastReq!.rulesVsAi).toBeUndefined();
  });

  it('consent off (or under 18): the row has no user id and no request id', async () => {
    mockGetProfile.mockResolvedValue({ ageGroup: 'under_18', country: 'IN', consent: { analytics: true } });
    modelSays(NO_SHAD);
    await request(app()).post('/v1/grammar/check-v2').send({ text: NO_SHAD, language: 'bo' });
    await settle();
    expect(rows[0]).toMatchObject({ user_id: null, request_id: null });
  });

  it('consent on: the row joins to api_request by request id', async () => {
    modelSays(NO_SHAD);
    await request(app()).post('/v1/grammar/check-v2').send({ text: NO_SHAD, language: 'bo' });
    await settle();
    expect(rows[0].request_id).toBe(lastReq!.id);
  });
});
