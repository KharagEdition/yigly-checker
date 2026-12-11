/**
 * Feedback on a Traditional Chinese translation was refused with 422: the feedback schema capped
 * language, sourceLanguage and targetLanguage at 20 characters, and "chinese (traditional)" (the
 * value the Android and web pickers send) is 21. Every language field now uses
 * MAX_LANGUAGE_LENGTH; these tests send every supported value.
 */
import { LANGUAGE_VALUES, MAX_LANGUAGE_LENGTH, languageField } from '../../src/utils/language-names';
import { feedbackSchema } from '../../src/modules/feedback/feedback.schema';
import { configUpdateSchema } from '../../src/modules/admin/admin.schema';

const base = { feature: 'translation', platform: 'android', rating: 'down' } as const;

describe('language field length', () => {
  it('MAX_LANGUAGE_LENGTH covers every supported language value', () => {
    expect(LANGUAGE_VALUES).toContain('chinese (traditional)');
    const longest = Math.max(...LANGUAGE_VALUES.map((v) => v.length));
    expect(MAX_LANGUAGE_LENGTH).toBeGreaterThanOrEqual(longest);
  });

  it('the shared languageField accepts every supported value', () => {
    const field = languageField({ allowAuto: false });
    for (const v of LANGUAGE_VALUES) expect(field.safeParse(v).success).toBe(true);
  });

  it.each(LANGUAGE_VALUES.map((v) => [v]))('feedback accepts %p as language, source and target', (value) => {
    const res = feedbackSchema.safeParse({ ...base, language: value, sourceLanguage: value, targetLanguage: value });
    expect(res.success).toBe(true);
  });

  it('feedback accepts the display name "Chinese (Traditional)" too, and still caps the length', () => {
    expect(feedbackSchema.safeParse({ ...base, targetLanguage: 'Chinese (Traditional)' }).success).toBe(true);
    expect(feedbackSchema.safeParse({ ...base, targetLanguage: 'x'.repeat(MAX_LANGUAGE_LENGTH + 1) }).success).toBe(false);
  });

  it('admin feature config accepts every supported language value', () => {
    const res = configUpdateSchema.safeParse({ features: { translation: { languages: [...LANGUAGE_VALUES].slice(0, 50) } } });
    expect(res.success).toBe(true);
    expect(configUpdateSchema.safeParse({ features: { translation: { languages: ['chinese (traditional)'] } } }).success).toBe(true);
  });
});
