// Security audit 2026-11-04 — LLM-8, fixed on top of #131's allow-list.
//
// #131 limits language fields to known values, but accepts aliases in any case ("EN", "english",
// "eng"). Model routing compares with "en"/"bo", so an alias sent English text to the dearer
// default model and gave the same text a separate cache entry. Services now reduce a given
// language to one code before routing and caching.

import { canonicalLanguage } from '../../../src/utils/language-names';
import { getModelChain } from '../../../src/config/model-routing';

jest.mock('../../../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    GEMINI_API_KEY: 'test-key',
    GEMINI_MODEL: 'gemini-2.5-flash-lite',
    OPENROUTER_API_KEY: 'test-openrouter-key',
    AI_ENGLISH_CHAIN_ENABLED: true,
    AI_TIBETAN_CHAIN_ENABLED: true,
  },
}));

describe('LLM-8: one code per language', () => {
  it.each([
    ['en', 'en'], ['EN', 'en'], [' English ', 'en'], ['eng', 'en'],
    ['bo', 'bo'], ['Tibetan', 'bo'], ['tib', 'bo'], ['BOD', 'bo'],
    ['zh-CN', 'zh-cn'], ['chinese (traditional)', 'zh-tw'], ['Afrikaans', 'afrikaans'],
  ])('%s -> %s', (given, code) => {
    expect(canonicalLanguage(given)).toBe(code);
  });

  it('leaves values it does not know unchanged (server-side detector values)', () => {
    expect(canonicalLanguage('unknown')).toBe('unknown');
  });

  it('an alias of English gets the English model chain', () => {
    expect(getModelChain('grammar', 'English')).toBeNull();
    expect(getModelChain('grammar', canonicalLanguage('English'))).not.toBeNull();
    expect(getModelChain('grammar', canonicalLanguage('Tibetan'))).not.toBeNull();
  });
});
