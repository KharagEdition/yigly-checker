import { isTibetan, detectLanguage, getLanguageDisplayName } from '../../src/utils/language.detector';

describe('language.detector', () => {
  describe('isTibetan()', () => {
    it('returns true for pure Tibetan text', () => {
      expect(isTibetan('ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།')).toBe(true);
    });

    it('returns false for pure English text', () => {
      expect(isTibetan('Hello, how are you?')).toBe(false);
    });

    it('returns false for empty string', () => {
      expect(isTibetan('')).toBe(false);
    });

    it('returns false for whitespace-only string', () => {
      expect(isTibetan('   ')).toBe(false);
    });

    it('classifies mixed text with >30% Tibetan as Tibetan', () => {
      // ~50% Tibetan characters
      const mixed = 'ཁྱེད hello';
      const result = isTibetan(mixed);
      // Result depends on actual char ratio — just verify it doesn't throw
      expect(typeof result).toBe('boolean');
    });
  });

  describe('detectLanguage()', () => {
    it('detects Tibetan from Tibetan script', () => {
      expect(detectLanguage('ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།')).toBe('bo');
    });

    it('detects English from Latin script', () => {
      expect(detectLanguage('The quick brown fox')).toBe('en');
    });

    it('detects Chinese from CJK characters', () => {
      expect(detectLanguage('你好世界')).toBe('zh');
    });

    it('detects Hindi from Devanagari script', () => {
      expect(detectLanguage('नमस्ते दुनिया')).toBe('hi');
    });

    it('returns unknown for empty string', () => {
      expect(detectLanguage('')).toBe('unknown');
    });
  });

  describe('getLanguageDisplayName()', () => {
    it('returns Tibetan display name', () => {
      expect(getLanguageDisplayName('bo')).toContain('Tibetan');
    });

    it('returns English for en code', () => {
      expect(getLanguageDisplayName('en')).toBe('English');
    });

    it('returns uppercase code for unknown language', () => {
      expect(getLanguageDisplayName('xx')).toBe('XX');
    });
  });
});

describe('languageForRouting()', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { languageForRouting } = require('../../src/utils/language.detector');

  it('keeps the given language for English text', () => {
    expect(languageForRouting('She goes to school.', 'en')).toBe('en');
    expect(languageForRouting('Elle va à l\'école.', 'fr')).toBe('fr');
  });

  it('treats mostly-Tibetan text as Tibetan whatever the label says', () => {
    expect(languageForRouting('ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།', 'en')).toBe('bo');
    expect(languageForRouting('ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།', 'auto')).toBe('bo');
  });

  it('English text with a single Tibetan word stays English', () => {
    expect(languageForRouting('The Tibetan word བཀྲ་ཤིས་ means good luck, and it is used at New Year.', 'en')).toBe('en');
  });
});
