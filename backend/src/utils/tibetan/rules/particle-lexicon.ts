/**
 * Word lists for the particle-agreement rules (../particles.ts).
 *
 * The general rule ("after a final X the particle is Y") lives in particles.ts. This file holds the DATA
 * that says where the general rule does not apply: words whose syllables only look like a particle, and
 * the words after which a sentence-final particle can stand at all. Specific beats general: an exception
 * is a row here, never a branch for one sentence.
 *
 * Nothing here is taken from a benchmark sentence. Lists marked "needs review" come from the research
 * notes (docs/ai-models/tibetan-rules/research/05-guards.json) and general knowledge, and wait for the
 * native reviewer.
 *
 * This file must not import ../particles (particles.ts imports it).
 */
import { VERBS, VERB_CLASS } from '../data/verbs';

const words = (s: string): Set<string> => new Set(s.split(/\s+/).filter(Boolean));
const pairs = (rows: ReadonlyArray<readonly [string, string]>): Set<string> => new Set(rows.map(([a, b]) => `${a}་${b}`));

// ───────────────────────── 1. What can stand before a sentence-final particle ─────────────────────────

/**
 * Auxiliaries and modal verbs. A statement particle (གོ ངོ དོ … སོ) or question particle (གམ ངམ … སམ)
 * closes a clause, so it follows one of these or a main verb.
 */
export const AUXILIARIES: ReadonlySet<string> = words(`
  ཡིན ཡོད རེད འདུག མེད མིན སོང བྱུང མྱོང ཚར ཐུབ དགོས ཆོག སྲིད ནུས ཤེས རན ལགས ཟིན བཞག ཤག གདའ མཆིས ལོན རུང འོས འདོད
`);

/**
 * Verb forms that the verb table (data/verbs.ts) does not have. Used ONLY to answer "is this syllable a
 * verb?": no tense or transitivity is read from this list.
 */
const EXTRA_VERB_FORMS = words(`
  གྱུར འགྱུར བསྒྱུར སྒྱུར བཤད འཆད བྲིས འབྲི བཟོས བཟོ བསྡུས སྡུད བསྡུ ལོག སློག བཟློག སླེབས སླེབ འབྱོར བརྡུངས བརྡུང རྡུང
  བཀླགས ཀློག བཀླག གསོས གསོ གཏད གཏོད འཁྱགས འཁྱག སྒུག བསྒུགས འབབ བབས ཕབ ཕན གནོད ཁྲིད འཁྲིད བཞག འཇོག བསྒྲུབས སྒྲུབ
  བསྒྲུབ འགྲུབ གྲུབ བསླབས སློབ བསླབ ཕུལ འབུལ བརྗེད བཏབ འདེབས གདབ ཐོབས སྐྱེས སྐྱེ བསྐྱེད ཤར འཆར ནུབ ཕྱིན འདུས འདུ
  རྒྱལ ཕམ མཐོང ཟོས ཟ བཟས ཡོང འོང འོངས བྱོན ཕེབས བཞུགས གསུངས གསུང གནང མཛད མཁྱེན གཟིགས གསན བཞེས བཞེངས བསྐྱངས
  ཞུས ཞུ བཀོད འགོད བཀག འགོག འཁྲབ འཁྲབས བླུགས བླུག འཁུར འཇུག བཅུག ཞུགས གྱོན བགོས འཚོགས ཚོགས འཛོམས འདྲེན དྲངས
  ལེན བླངས བླང ལབ ཟེར སྨྲས སྨྲ བསམས བསམ སེམས སྙམ འཁེལ ཐེབས འཕྲོད རག བྲེལ འཚམས བསུས བསུ བཤམས ཕུབ བཙལ འཚོལ
  རྩོད བརྩད འཐབ བྱིན སྦྱིན སྟེར སྤྲད སྤྲོད གཡར བརྙས རྙེད བརྙེད བོར བརླགས ལུས འཕར ཆད འཆད ཆག བཅག གཅོག བཅད གཅོད
  བརྩིགས རྩིག བསྣན སྣོན བསྲེས སྲེ དཀྲུགས བརྫངས བསྐུར སྐུར བཏང གཏོང བཏོན འདོན ཐོན བཅོས བཟུང འཛིན ཟུངས བཀུར བསྟོད
  བསྟན སྟོན བལྟས ལྟ ལྟོས ཉན མཉན ཐོས གོ འཚོ བསོས གནས བསྡད སྡོད ལངས ལང ཉལ ཡར འཛེགས འཛེག ལྷུང ཟགས འཁྲུངས འདས ཤི འཆི
  གྲོངས བསད གསོད བཅོམ འཇོམས རྒོལ བརྒལ རྒལ འགྲོ འཕུར འཕུར མཆོངས རྒྱུགས རྒྱུག བརྒྱུགས འཁོར བསྐོར སྐོར འཁྱམས བརྒྱབ རྒྱག
  བཅིངས འཆིང བཀྲོལ འགྲོལ གྲོལ བསྲུངས སྲུང བསྐྱབས སྐྱོབ བཙུགས འཛུགས ཚུགས བཤིག འཇིག ཞིག བརྟན འཕེལ སྤེལ འཕོས སྤོས སྤོ
  དར རྒུད ཉམས བརླག འཐོར གཏོར འབར སྦར ཚིག བསྲེགས སྲེག འཁོལ བསྐོལ སྨིན བཙོས འཚོད བཏུང འཐུང བཏུངས ཉོས ཉོ བཙོངས འཚོང
  བརྩམས རྩོམ བརྩམ བཏགས འདོགས བཀལ འགེལ བསྐྱལ སྐྱེལ འཁྱེར ཁྱེར བསྐྱར བསྒྲིགས སྒྲིག འགྲིག བསྡམས སྡོམ བརྩིས རྩི བགྲངས
  བརྗོད རྗོད འབོད བོས བཀྲུས འཁྲུད བཀྲམ འགྲེམས བརྟགས རྟོག དཔྱད དཔྱོད བརྟེན རྟེན བསྟེན བསྒོམས སྒོམ བཟླས ཟློ འདོན
  དྲན བརྗེད ཚོར མྱངས རྟོགས ངོམས ཁྲོས འཁྲུགས དགའ སྐྱོ སྐྲག འཇིགས འདར ངུས ངུ བགད གད རྩེས རྩེ འཁྲུལ ནོར འགལ མཐུན འདྲ
  འཕྲད ཐུག མཇལ བཅར འབྲེལ བྲལ གྱེས འགྱེས འཛོམས བསྡེབས ཚང འདང ལྡང ལྷག འདུག བཅས རྫོགས གྲུབ ཚར འགོར འགྱངས ཆོད
  བསྐྱོད བགྲོད གཤེགས འཕགས བརྒྱུད རྒྱས འཕྱུར ཁེངས འཁེངས གང སྟོངས ཟད འཛད སྐམས རུལ ན འཚེར སྡུག མནར བརྣག བཟོད
  སྨོན འདུན རེ དགོངས དད གུས བརྩེ བྱམས ཆགས ཞེན སྡང འཁོན བསྔགས སྨད བཀྱོན བཤགས བཟོད ངལ དུབ ཆད འཐེན བསྣམས སྣོམ
  ཕྱེ འབྱེད བཅད བརྒྱབ བསྒྲགས སྒྲོག གྲགས ཁྱབ འཕྲོས བཀྲ འཚེར ལྷམ མངའ འབྱུང འགྲན བསྡུར སྦྱངས སྦྱོང འབད བརྩོན
  བཅངས འཆང བསྐྱུར འཕངས འཕེན བརྐུས རྐུ བཤུས འཁྱོངས གནོན མནན བཏེགས འདེགས བཀྱགས བརྒྱན སྤྲས བཏིང འདིང བཀབ འགེབས
`);

/**
 * Adjective stems that take a sentence-final particle directly, as a verb does (ལེགས་སོ, བཟང་ངོ, མང་ངོ,
 * དཀའོ, བདེའོ). Needs review. The last row are stative verbs that close a sentence in written prose (ངེས་སོ, མཚུངས་སོ,
 * མངོན་ནོ, སྣང་ངོ, འདྲའོ, ལྡན་ནོ): the injection test on published text (2026-12-04) found their particle unchecked.
 */
const FINAL_ADJECTIVE_STEMS = words(`
  ལེགས བཟང ངན མང ཉུང ཆེ ཆུང དཀའ སླ བདེ དགའ སྐྱིད སྡུག ཡག དྲག ཞན མཛེས མཁས གསལ ཞིམ མཐོ དམའ རིང ཐུང མགྱོགས མྱུར
  དཀོན མོད ཕྱུག དབུལ ཟབ ཡངས གཙང འཇམ རྩུབ སྙན ལྕི གསར རྙིང ཚ གྲང དྲོ བསིལ བདེན རྫུན འཐད རིགས འོས ནུས ཉེ ཐག
  ངེས མཚུངས མངོན སྣང འདྲ ལྡན
`);


/**
 * Words that are not verbs but close a sentence in written prose, so a sentence-final particle can follow them
 * directly: numbers (…གསུམ་མོ། "they are three"), plural / list markers (རྣམས་སོ། དག་གོ། སོགས་སོ།), ཙམ (ཙམ་མོ།), the
 * quotation ཞེས (ཞེས་སོ།) and ལྟར / བཞིན / ཕྱིར / ཆེད (ལྟར་རོ། ཕྱིར་རོ།). The injection test on published text (2026-12-04)
 * found the particle after them unchecked. Not predicates: nothing else treats them as verbs. After a number a final
 * ལོ is left alone (ལོ "year"); a final བོ / མོ after them may be "the N" (ལྔ་བོ) and only gets a card.
 */
export const FINAL_CLOSERS: ReadonlySet<string> = words(`
  གཅིག གཉིས གསུམ བཞི ལྔ དྲུག བདུན བརྒྱད དགུ བཅུ བརྒྱ སྟོང ཁྲི འབུམ
  རྣམས དག སོགས ཙམ ཞེས ལྟར བཞིན ཕྱིར ཆེད
`);
/** The number words of FINAL_CLOSERS: a ལོ after them is "year", not a particle. */
export const NUMBER_CLOSERS: ReadonlySet<string> = words('གཅིག གཉིས གསུམ བཞི ལྔ དྲུག བདུན བརྒྱད དགུ བཅུ བརྒྱ སྟོང ཁྲི འབུམ');

/**
 * Words after which a final བོ / མོ that has the wrong form is surely the particle, not a word ending, but the
 * rules still only offer a card: the closers (ལྔ་བོ may be "the five") and stative verbs that do not form an
 * adjective in བོ / མོ (ངེས་མོ། → ངེས་སོ།). After an adjective stem བོ / མོ is the adjective itself (བཟང་བོ "good",
 * a name བཟང་མོ, འདྲ་བོ "alike"), so nothing is said there.
 */
export const FINAL_CARD_ANCHORS: ReadonlySet<string> = new Set([...words('ངེས མཚུངས མངོན སྣང ལྡན'), ...FINAL_CLOSERS]);

/** Every single-syllable form in the verb table: stems, variants, honorific counterparts, class keys. */
function tableForms(): Set<string> {
  const out = new Set<string>();
  const add = (form: string | null | undefined): void => {
    if (!form) return;
    // "གནང / མཛད", "འབུལ (humble)": several forms, a note in brackets. Multi-syllable verbs end in their verb.
    for (const part of form.replace(/\([^)]*\)/g, '').split('/')) {
      const syllables = part.trim().split('་').filter(Boolean);
      const last = syllables[syllables.length - 1];
      if (last) out.add(last);
    }
  };
  for (const v of VERBS) {
    add(v.present); add(v.past); add(v.future); add(v.imperative); add(v.honorific);
    v.presentVariants.forEach(add);
    v.pastVariants.forEach(add);
  }
  Object.keys(VERB_CLASS).forEach(add);
  return out;
}

const TABLE_FORMS = tableForms();

/**
 * Pronouns that are also a rare verb stem in the table (ཁོང is the imperative of འགེངས "fill"). WHY: the
 * pronoun is overwhelmingly more common, and a pronoun takes a real ergative (ཁོང་གིས་ཡིན "it was him"), so
 * these never count as verbs here.
 */
const PRONOUN_HOMOGRAPHS = words('ཁོང ཁོ མོ ང ཁྱོད ཁྱེད ངེད རང');

/** A verb, auxiliary or adjective stem: a syllable after which a sentence-final particle can stand. */
export const PREDICATE_FORMS: ReadonlySet<string> = new Set(
  [...TABLE_FORMS, ...AUXILIARIES, ...EXTRA_VERB_FORMS, ...FINAL_ADJECTIVE_STEMS].filter((f) => !PRONOUN_HOMOGRAPHS.has(f)),
);

export const isPredicate = (syllable: string): boolean => PREDICATE_FORMS.has(syllable);

/**
 * Nouns whose FIRST syllable is also a verb or adjective and whose LAST syllable looks like a
 * sentence-final particle. The "only after a predicate" test cannot tell these from verb + particle, so
 * they are rows: [syllable before, last syllable].
 *   verified = reproduced as a false alarm on the live code by the research pass (05-guards.json);
 *   the rest needs review.
 * Rows whose first syllable is not a predicate (ཀྲུང་གོ, ཡི་དམ, བུ་རམ, མི་རོ, ཁྱི་སོ) are kept as well: they are
 * already safe by the general test, and stay safe if a homograph is ever added to the verb lists.
 */
export const FINAL_LOOKALIKE_WORDS: ReadonlySet<string> = pairs([
  // verified
  ['ཀྲུང', 'གོ'], ['འཁོར', 'ལོ'], ['ཁ', 'ལོ'], ['ཡི', 'དམ'], ['ཐུགས', 'དམ'], ['ཕྱག', 'དམ'], ['བཀའ', 'དམ'], ['བུ', 'རམ'],
  ['མི', 'རོ'], ['ཁ', 'རོ'], ['བཟི', 'རོ'], ['བ', 'རོ'], ['ཁྱི', 'སོ'], ['མཆེ', 'སོ'], ['ཞལ', 'ངོ'], ['མི', 'ངོ'], ['ལོ', 'ངོ'],
  ['ཧ', 'གོ'], ['སོ', 'སོ'], ['གོ', 'གོ'],
  // a verb stem + མོ / བོ that is a noun: "female student" (reviewer 2026-12-02: སློབ་མོ stays), "craftsman"
  ['སློབ', 'མོ'], ['བཟོ', 'བོ'], ['སྐྱེ', 'བོ'], ['ཉེ', 'བོ'], ['དཔའ', 'བོ'], ['མཛའ', 'བོ'], ['རྒྱལ', 'མོ'], ['རྒད', 'མོ'], ['རྒན', 'མོ'], ['བཙུན', 'མོ'],
  // reviewer 2026-12-03: all of the above confirmed, and these added (པོ is never a final particle, listed so the
  // nouns stay together if that changes)
  ['དཔའ', 'མོ'], ['རྒྱལ', 'པོ'], ['བཙན', 'པོ'],
  // reviewer 2026-12-05: more nouns and adjectives that look like a stem + ending
  ['ཉིན', 'མོ'], ['མཚན', 'མོ'], ['སླ', 'བོ'], ['བདེ', 'མོ'], ['གྲོགས', 'མོ'], ['སྲས', 'མོ'], ['སྲིན', 'མོ'], ['སེར', 'མོ'],
  ['མཁན', 'མོ'], ['གྲོགས', 'པོ'], ['དྲང', 'པོ'], ['དྲག', 'པོ'],
  // year, age (ལོ)
  ['སྐྱེ', 'ལོ'], ['སྐྱེས', 'ལོ'], ['ན', 'ལོ'], ['མི', 'ལོ'], ['ཏི', 'ལོ'], ['ཨ', 'ལོ'], ['གནས', 'ལོ'], ['འདས', 'ལོ'], ['ཤི', 'ལོ'], ['འཁྲུངས', 'ལོ'],
  // taste, corpse, remains (རོ)
  ['ཤི', 'རོ'], ['ལྷག', 'རོ'], ['ཚིག', 'རོ'], ['ཕུང', 'རོ'], ['བྲོ', 'རོ'], ['ཕུད', 'རོ'], ['ཚིལ', 'རོ'], ['ཨ', 'རོ'], ['ཞིམ', 'རོ'], ['མངར', 'རོ'],
  ['སྐྱུར', 'རོ'], ['ཟས', 'རོ'], ['ཟ', 'རོ'], ['འཐུང', 'རོ'], ['སྙིགས', 'རོ'], ['གད', 'རོ'], ['རུལ', 'རོ'], ['སྐམ', 'རོ'],
  // tooth (སོ)
  ['ཨ', 'སོ'], ['བ', 'སོ'], ['གླང', 'སོ'], ['ཁ', 'སོ'], ['མདུན', 'སོ'], ['འགྲམ', 'སོ'], ['ཟ', 'སོ'], ['རྒས', 'སོ'], ['སྐྱེ', 'སོ'],
  // face, side, count (ངོ)
  ['གདོང', 'ངོ'], ['ཚེས', 'ངོ'], ['དོན', 'ངོ'], ['སྒོ', 'ངོ'], ['ཟླ', 'ངོ'], ['ཡར', 'ངོ'], ['མར', 'ངོ'], ['དགའ', 'ངོ'], ['ཤེས', 'ངོ'], ['ཁྲོ', 'ངོ'],
  // pair, match (དོ)
  ['ཁ', 'དོ'], ['ཆ', 'དོ'], ['འགྲན', 'དོ'], ['ཟླ', 'དོ'], ['ཁལ', 'དོ'], ['ཡ', 'དོ'],
  // seal, vow, tight (དམ); management
  ['དམ', 'དམ'], ['དོ', 'དམ'], ['ཁ', 'དམ'], ['སྲུང', 'དམ'], ['བསྡམས', 'དམ'],
  // sugar, fragments, help (རམ)
  ['རྡོ', 'རམ'], ['བྱེ', 'རམ'], ['རོགས', 'རམ'], ['གྲོགས', 'རམ'], ['ཤེལ', 'རམ'],
  // near (གམ); always (ནམ)
  ['སྐུ', 'གམ'], ['ཉེ', 'གམ'], ['འགྲམ', 'གམ'], ['ནམ', 'ནམ'],
]);

/**
 * Syllables before ལོ at a sentence end where ལོ is "year" (རྟ་ལོ, ད་ལོ, ཕྱི་ལོ, དགུང་ལོ) or the hearsay ལོ
 * after an auxiliary (ཡིན་ལོ "they say it is"). After another verb a wrong ལོ is still corrected.
 */
export const BEFORE_LO: ReadonlySet<string> = words(`
  བྱི གླང སྟག ཡོས འབྲུག སྦྲུལ རྟ ལུག སྤྲེལ བྱ ཁྱི ཕག
  ད ན སང ཕྱི གནམ དགུང རང འདས རབ
  ཡིན རེད ཡོད མེད འདུག མིན ཟེར
`);

// ───────────────────────── 2. Words that contain a particle-shaped syllable ─────────────────────────

/**
 * ཡ་གི "up there", མ་གི "down there", ཕ་གི "over there", ག་གི "which": the གི is part of the word, not a
 * genitive after an open syllable (NEW-GUARD-02).
 */
export const GI_DEMONSTRATIVE_STARTS: ReadonlySet<string> = words('ཡ མ ཕ ག');
/**
 * … unless that syllable ends a longer word, where a separate གི really is a wrong genitive:
 * ཨ་མ་གི → ཨ་མའི, ཉི་མ་གི → ཉི་མའི, ཨ་ཕ་གི → ཨ་ཕའི, ཁ་ཡ་གི → ཁ་ཡའི.
 * མ ends hundreds of nouns (ཉི་མ, བླ་མ, ཚང་མ …), so for མ the test is turned round: མ་གི is the demonstrative
 * only at the start of a phrase or after a syllable that closes a phrase (WORD_CLOSERS).
 */
export const FINAL_YA_PHA_GA_WORDS: ReadonlySet<string> = pairs([['ཨ', 'ཕ'], ['ཁ', 'ཡ'], ['ཨ', 'ཡ'], ['ལ', 'ཡ'], ['ཡི', 'ག'], ['ཁ', 'ག'], ['ཨ', 'ག']]);
/** Function syllables and common noun endings after which a new word starts (so མ་གི is "down there"). */
export const WORD_CLOSERS: ReadonlySet<string> = words(`
  གི ཀྱི གྱི ཡི གིས ཀྱིས གྱིས ཡིས ལ ན ནས ལས དང ནི ཡང ཀྱང འང དུ ཏུ སུ རུ ར དེ འདི ཚོ རྣམས དག པ པོ བ བོ མོ ཁང ཏེ སྟེ
`);

/** Second syllables of words that begin with a genitive-shaped syllable: [particle-shaped syllable, next]. */
export const GENITIVE_SHAPED_WORDS: ReadonlySet<string> = pairs([
  ['གི', 'གུ'], // the vowel sign i
  ['གི', 'ཝང'], // bezoar
  ['གི', 'ལིང'], ['གྱི', 'ལིང'], // fine horse
  ['ཀྱི', 'ཧུད'], ['ཀྱི', 'ཧུ'], // alas!
  ['གྱི', 'ན'], // གྱི་ན་བ ordinary, trivial
  ['གྱི', 'ཧུད'],
  ['ཡི', 'ཙི'], ['ཡི', 'རང'], ['ཡི', 'མུག'], ['ཡི', 'དམ'], ['ཡི', 'དྭགས'], ['ཡི', 'ག'], ['ཡི', 'ཆད'], ['ཡི', 'དགས'],
]);

/**
 * Second syllables of words that begin with ཡང (NEW-GUARD-03): the ཡང is then not the concessive "also /
 * even", so it does not change with the letter before it.
 *   always: adverbs and fixed words; names: personal names; nouns: nouns (needs review past the first six).
 */
export const YANG_WORD_SECONDS: ReadonlySet<string> = words(`
  བསྐྱར ན ཡང དག སྤེལ
  རྩེ ཐོག མེས སྟེང སྒོས
  ཚ སྙིང གསང ཟབ ལྕི ཞུན ཏིག ཕུར ལྡོག སེ
  འཛོམས སྐྱིད སྒྲོན མཚོ དཀར འཛིན
`);
/**
 * ཡང་སྲིད "reincarnation" is a noun, but verb + ཀྱང་སྲིད "may well …" is the concessive. So ཡང་སྲིད is left
 * alone only when the syllable before it is NOT a predicate (མཆོག་ཡང་སྲིད); ཡོད་ཡང་སྲིད is still corrected.
 */
export const YANG_WORD_SECONDS_AFTER_NON_VERB: ReadonlySet<string> = words('སྲིད');

/** Syllables after ཡང in "ཡང་ཆེན" the name; ཡང་ཆེན་པོ / ཡང་ཆེན་མོ is "also big". */
export const YANG_NAME_CHEN_NOT_BEFORE: ReadonlySet<string> = words('པོ མོ');

/** What follows the imperative གྱིས "do!" when it does not end the clause (NEW-GUARD-04). */
export const AFTER_IMPERATIVE_GYIS: ReadonlySet<string> = words('ཤིག ཅིག ཞིག དང ཨང');

/**
 * རུ is "horn" / "wing of an army, division" as well as the la-don after a vowel. After a closed syllable
 * a la-don རུ is always wrong, so these words must be listed: [syllable before, རུ] and [རུ, next].
 */
export const BEFORE_RU_WORD: ReadonlySet<string> = words('གཡག ལུག གླང མཛོ འབྲོང ཤྭ རྒོད གཙོད བསེ དབུས གཡོན གཡས གཙང བྲང ཁལ');
export const AFTER_RU_WORD: ReadonlySet<string> = words('ཁག བ སྦལ མཚོན དར འདྲེན ཤན ལག དཔོན སྒྲིག ཆེན ང མ ཅོ ཏོ རྟ');

// ───────────────────────── 3. A lost final ས (NEW-PART-20) ─────────────────────────

/**
 * Very common words that end in a second suffix ས (or ས after a root) whose ས-less spelling never stands
 * directly before a particle: རྣམ, སེམ, ཕྱོག, ལྗོང, ཚོག are not words (or only the first part of a compound:
 * རྣམ་པ, གྲོག་མ, ཁམ་བུ). When the particle after the ས-less spelling is the form that is right after ས
 * (རྣམ་ཀྱི, ཕྱོག་སུ), the particle is right and the WORD lost its ས.
 *
 * Deliberately left out (both spellings stand before particles, so the fix is not certain):
 * ལུག/ལུགས, རིག/རིགས, ཐབ/ཐབས, ནག/ནགས, རྟག/རྟགས, ལག/ལགས, ཚིག/ཚིགས, ཐུག/ཐུགས, གང/གངས, ཁུང/ཁུངས, སང/སངས,
 * གྲང/གྲངས, དབུ/དབུས, ལྕག/ལྕགས, གཟིག/གཟིགས, གསུང/གསུངས, སླེབ/སླེབས, ཁོང/ཁོངས, ཡོང/ཡོངས.
 */
export const LOST_SA_WORDS: ReadonlySet<string> = words(`
  རྣམས སེམས ཕྱོགས ལྗོངས ཚོགས དངོས གཟུགས གྲོགས དམིགས ལེགས སྟོབས ཁམས ཁྲིམས བཞུགས ཕེབས དབྱངས བྱམས ཉམས དབུགས སྐབས
  བགེགས ཤུགས གྲགས སྟབས རླབས
`);

// ───────────────────────── 4. Verb + ergative-shaped connector (NEW-VERB-12) ─────────────────────────

/** Auxiliaries that follow the imperfective connector གི / ཀྱི / གྱི (འགྲོ་གི་ཡོད, བྱེད་ཀྱི་འདུག, ཡོང་གི་མ་རེད). */
export const IMPERFECTIVE_AUX: ReadonlySet<string> = words('ཡོད འདུག རེད ཡིན མེད མིན ཡོག');
/** Negations that stand between the connector and its auxiliary: གི་མི་འདུག, གི་མ་རེད. */
export const NEGATION_BEFORE_AUX: Readonly<Record<string, ReadonlySet<string>>> = { མི: words('འདུག'), མ: words('རེད') };
/** Spoken question / doubt words that stand between the connector and its auxiliary: འགྲོ་གི་ཨེ་ཡོད. */
export const QUESTION_BEFORE_AUX: ReadonlySet<string> = words('ཨེ ཨ');

/**
 * Verb-table forms that are also words which take a real ergative before ཡིན / རེད ("it was the retinue":
 * འཁོར་གྱིས་ཡིན; "it was the teacher": རྒན་ལགས་ཀྱིས་རེད). After these an ergative before an auxiliary may be a
 * real ergative, so it is not rewritten as a connector.
 */
const AGENT_NOUN_HOMOGRAPHS = words('འཁོར ཚོགས སློབ ལགས རྒྱལ བུ ཚོ རེ ན གང ཞིག དར');

/** An unambiguous main-verb form (table stems and the extra list; not a linking verb, not an adjective). */
export const isMainVerb = (syllable: string): boolean =>
  (TABLE_FORMS.has(syllable) || EXTRA_VERB_FORMS.has(syllable)) && !IMPERFECTIVE_AUX.has(syllable) && !AGENT_NOUN_HOMOGRAPHS.has(syllable) && !PRONOUN_HOMOGRAPHS.has(syllable);
