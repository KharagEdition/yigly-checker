/**
 * Full audit 2026-11-17, small backend fixes.
 *  - API-8: Desktop and the browser extension can say who they are in events and feedback.
 *  - API-9: the Tibetan helpers split on whitespace (the regexes said `[།s]`, the letter "s", for `[།\s]`),
 *    and Write is charged for Tibetan output when the output will be Tibetan, decided as the service
 *    decides it ("auto" = the prompt's script; any alias of Tibetan).
 */
jest.mock('../../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

import { attachesLeft } from '../../../src/utils/tibetan/word-diff';
import { isDependent, isOneSyllableGap } from '../../../src/utils/tibetan/classify';
import { wordsForRequest } from '../../../src/middleware/word-quota.middleware';
import { eventBatchSchema } from '../../../src/modules/events/events.schema';
import { feedbackSchema } from '../../../src/modules/feedback/feedback.schema';
import { TIBETAN_WORD_WEIGHT } from '../../../src/utils/word-count';

describe('API-9: Tibetan separators are tsheg, shad and whitespace, not the letter "s"', () => {
  it('attachesLeft ignores whitespace around a particle and does not treat "s" as a separator', () => {
    expect(attachesLeft('པ ')).toBe(true);
    expect(attachesLeft(' པ\n')).toBe(true);
    // Before the fix "s" split away to nothing, so any run of s counted as "only particles".
    expect(attachesLeft('s')).toBe(false);
  });

  it('isDependent ignores whitespace and shad', () => {
    expect(isDependent('པ ')).toBe(true);
    expect(isDependent('པ།')).toBe(true);
    expect(isDependent('ཁང')).toBe(false);
  });

  it('a gap with whitespace in it is not one syllable', () => {
    expect(isOneSyllableGap('་')).toBe(true);
    expect(isOneSyllableGap('་ཁང་')).toBe(true);
    expect(isOneSyllableGap('་ཁ ང་')).toBe(false);
    expect(isOneSyllableGap('་ཁ།་')).toBe(false);
  });
});

describe('API-9: Write charges Tibetan output by the language it will be written in', () => {
  const TIBETAN_PROMPT = 'བོད་ཀྱི་ལོ་རྒྱུས་སྐོར་ཡི་གེ་ཞིག་འབྲི་རོགས།';
  const ENGLISH_PROMPT = 'Write a short note about Tibetan history.';
  const tibetanOutput = Math.ceil(500 / 5) * TIBETAN_WORD_WEIGHT;
  const englishOutput = Math.ceil(500 / 6);
  const generated = (prompt: string, language?: string) =>
    wordsForRequest('content', { prompt, language, maxLength: 500 }).words - wordsForRequest('content', { prompt, language, maxLength: 0 }).words;

  it('"auto" (and no language) follows the prompt script', () => {
    expect(generated(TIBETAN_PROMPT, 'auto')).toBe(tibetanOutput);
    expect(generated(TIBETAN_PROMPT)).toBe(tibetanOutput);
    expect(generated(ENGLISH_PROMPT, 'auto')).toBe(englishOutput);
  });

  it('a named language counts under any alias, whatever the prompt script', () => {
    for (const alias of ['bo', 'BO', 'bod', 'Tibetan']) expect(generated(ENGLISH_PROMPT, alias)).toBe(tibetanOutput);
    expect(generated(TIBETAN_PROMPT, 'en')).toBe(englishOutput);
  });
});

describe('API-8: desktop and extension are platforms', () => {
  it.each(['desktop', 'extension'])('events and feedback accept %s', (platform) => {
    expect(eventBatchSchema.safeParse({ platform, events: [{ event: 'app_opened' }] }).success).toBe(true);
    expect(feedbackSchema.safeParse({ feature: 'grammar', platform, rating: 'up' }).success).toBe(true);
  });

  it('clients still cannot claim to be the server', () => {
    expect(eventBatchSchema.safeParse({ platform: 'server', events: [{ event: 'app_opened' }] }).success).toBe(false);
    expect(feedbackSchema.safeParse({ feature: 'grammar', platform: 'server', rating: 'up' }).success).toBe(false);
  });
});
