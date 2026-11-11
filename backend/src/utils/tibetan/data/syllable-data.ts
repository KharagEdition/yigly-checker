/**
 * GENERATED from iOS/Packages/YiglyCore/Sources/YiglyCore/Tibetan/TibetanSyllableRules.swift (the same tables the
 * iOS and Android keyboards use). Do not edit by hand.
 *
 * Source: eroux/tibetan-spellchecker, syllables/*.txt (the data behind hunspell-bo). Licence: CC0 1.0 (public
 * domain dedication), see tools/tibetan-lm/DATA_LICENSES.md. No other data is in this file.
 *
 * A standard Tibetan syllable is a ROOT (prefix + superscript + root letter + subscripts) plus an ENDING
 * (vowel, suffix, second suffix, joined particle). The root lists say which endings a root may take:
 *   A      any ending, also none (ཀ, སྐྱ, བསྒྲ …);
 *   NB     "not bare": a prefix + plain root needs a vowel, a suffix or the འ suffix (དག, མཐའ; never the two letters alone
 *          read as prefix + root);
 *   C      complete syllables (wa-zur words, diminutives in འུ): only a joined particle may follow (གྲྭ, གྲྭར, བྱེའུ);
 *   ALONE  whole syllables that take nothing more (དྭགས, ཧྭང).
 */
const words = (rows: string[]): ReadonlySet<string> => new Set(rows.join(' ').split(' '));

export const ROOTS_A: ReadonlySet<string> = words([
  'ཀ ཀྱ ཀྲ ཀླ ཁ ཁྱ ཁྲ ག གཏྲ གྱ གྲ གླ ང ཅ ཆ ཇ ཉ ཏ ཏྲ ཐ ཐྲ ད དཀྱ དཀྲ',
  'དཀླ དགྱ དགྲ དཔྱ དཔྲ དབྱ དབྲ དམྱ དམྲ དྲ ན པ པྱ པྲ ཕ ཕྱ ཕྲ བ བཀྱ བཀྲ བཀླ བགྱ བགྲ བཏྲ',
  'བཟླ བརྐ བརྐྱ བརྒ བརྒྱ བརྔ བརྗ བརྙ བརྟ བརྡ བརྣ བརྩ བརྫ བརླ བལྟ བལྡ བསྐ བསྐྱ བསྐྲ བསྒ བསྒྱ བསྒྲ བསྔ བསྙ',
  'བསྟ བསྡ བསྣ བསྩ བསྲ བསླ བྱ བྲ བླ མ མཁྱ མཁྲ མགྱ མགྲ མྱ མྲ ཙ ཚ ཛ ཝ ཞ ཟ ཟླ འ',
  'འཁྱ འཁྲ འགྱ འགྲ འདྲ འཕྱ འཕྲ འབྱ འབྲ ཡ ར རྐ རྐྱ རྒ རྒྱ རྔ རྗ རྙ རྟ རྡ རྣ རྦ རྨ རྨྱ',
  'རྩ རྫ རླ ལ ལྐ ལྒ ལྔ ལྕ ལྗ ལྟ ལྡ ལྤ ལྦ ལྷ ཤ ས སྐ སྐྱ སྐྲ སྒ སྒྱ སྒྲ སྔ སྙ',
  'སྟ སྡ སྣ སྣྲ སྤ སྤྱ སྤྲ སྦ སྦྱ སྦྲ སྨ སྨྱ སྨྲ སྩ སྲ སླ ཧ ཧྤ ཧྲ ཨ',
]);

export const ROOTS_NB: ReadonlySet<string> = words([
  'གཅ གཉ གཏ གད གན གཙ གཞ གཟ གཡ གཤ གས དཀ དག དང དཔ དབ དམ བཀ བག བཅ བཏ བད བཙ བཞ',
  'བཟ བཤ བས མཁ མག མང མཆ མཇ མཉ མཐ མད མན མཚ མཛ འཁ འག འཆ འཇ འཐ འད འཕ འབ འཚ འཛ',
]);

export const ROOTS_C: ReadonlySet<string> = words([
  'ཀའུ ཀརྨ ཀིའུ ཀེའུ ཀོའུ ཀྭ ཀྭའི ཀྲུའུ ཁེའུ ཁྭ ཁྱིའུ ཁྱེའུ ཁྲིའུ ཁྲུའུ ཁྲེའུ གཅིའུ གཅེའུ གཙེའུ གཞུའུ གའུ གཡིའུ གྭ གྲིའུ གྲེའུ',
  'གྲྭ གླེའུ ཉེའུ ཉྭ ཏེའུ ཐིའུ ཐུའུ ཐེའུ ཐོའུ དཔེའུ དུའུ དེའུ དྭ དྭོ དྲེའུ དྲྭ ནའུ ནེའུ ནོའུ པདྨ ཕེའུ ཕྱྭ ཕྲའུ ཕྲེའུ',
  'བགླ བསེའུ བསྭ བསྭོ བེའུ བྱའུ བྱིའུ བྱེའུ བྲའུ བྲའོ བྲེའུ བྲོའུ མཐེའུ མདེའུ མཚེའུ མིའུ མུའུ མོའུ མྱིའུ ཙིའུ ཙེའུ ཚའུ ཚུའུ ཚེའུ',
  'ཚྭ ཞྭ ཟེའུ ཟྭ འགིའུ འགོའུ འཕེའུ འབེའུ ཡེའུ རེའུ རྒེའུ རྔེའུ རྗེའུ རྟའུ རྟེའུ རྡེའུ རྨེའུ རྩེའུ རྩྭ རྫིའུ རྫེའུ རྭ ལའུ ལིའུ',
  'ལེའུ ལོའུ ལྕེའུ ལྭ ཤའུ ཤེའུ ཤྭ སིའུ སེའུ སྒའུ སྒེའུ སྒྱེའུ སྒྲེའུ སྔེའུ སྙེའུ སྟེའུ སྟྭ སྡེའུ སྣེའུ སྤའུ སྤེའུ སྤྱིའུ སྤྲེའུ སྦྲེའུ',
  'སྨེའུ སྭ སྲིའུ སླེའུ སླེའོ ཧུའུ ཧེའུ ཧྭ ཧྲུའུ ཨཱ',
]);

export const ROOTS_ALONE: ReadonlySet<string> = words([
  'ཀྭན ཀྭས ཁྭངས གཏེའུ ཏྭོན དྭགས དྭངས མདྲོན ཧྭག ཧྭང',
]);
