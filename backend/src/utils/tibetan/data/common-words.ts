/**
 * Very common Tibetan words, for the spelling rules (rules/orthography.ts, rules/punctuation.ts).
 *
 * Source: written by hand for this project (everyday vocabulary: family, school, food, time, places, greetings).
 * No dictionary, corpus or third-party word list was copied; nothing here needs a licence notice.
 *
 * What the lists are for:
 *   - COMMON_WORDS: when a run of letters can be cut into syllables in more than one way, the cut that gives one
 *     of these words wins (ལོགསར → ལོ་གསར, not ལོག་སར); a space between two syllables of one of these words is a
 *     missed tsheg (ཁྱེད རང → ཁྱེད་རང).
 *   - COMMON_SYLLABLES: one-syllable words and particles. A cut is trusted without a known word only when
 *     every piece is a syllable seen here or in COMMON_WORDS.
 *   - MISSPELLINGS: wrong spellings of very common words that are not words themselves (སློབ་གྲ → སློབ་གྲྭ).
 *     Add a pair only when the wrong form cannot be correct Tibetan in any sentence.
 *   - SUSPECT_SPELLINGS: the same, but the wrong form can be right somewhere, so it is only pointed out.
 *   - MERGED_WORDS: two syllables typed as one where the result happens to be a possible syllable but is no word.
 *
 * The lists are deliberately small and safe, not complete: a word that is missing only means "no automatic fix".
 */

const list = (rows: string[]): string[] => rows.join(' ').split(/\s+/).filter(Boolean);

const WORD_ROWS = [
  // people and family
  'ཨ་མ ཨ་ཕ ཕ་མ ཨ་ཅག ཨ་ཇོ ཨ་ཞང ཨ་ནེ ཨ་ཁུ ཨ་ནི སྤུན་མཆེད བུ་མོ ཕྲུ་གུ སྤོ་བོ རྨོ་མོ སྤོ་སྤོ རྒན་ལགས དགེ་རྒན སློབ་ཕྲུག སློབ་མ',
  'གྲོགས་པོ གྲོགས་མོ མི་མང མི་ཚང ཁྱིམ་ཚང ཁྱིམ་མཚེས ནང་མི བཟའ་ཟླ ཁྱོ་ག སྐྱེ་དམན བུད་མེད སྐྱེས་པ ཨེམ་ཆི སྨན་པ དགེ་འདུན གྲྭ་པ བླ་མ',
  'རྒྱལ་པོ བློན་པོ དམག་མི ཞིང་པ འབྲོག་པ ཚོང་པ བཟོ་པ ལས་བྱེད ལས་མི འགོ་ཁྲིད སྤྱི་ཁྱབ དྲུང་ཡིག མགྲོན་པོ བོད་པ བོད་མི རྒྱ་མི ནད་པ',
  'ཁྱེད་རང ཁོ་རང མོ་རང ཁོང་རང ང་ཚོ ཁོ་ཚོ ཁོང་ཚོ ཁྱེད་ཚོ མོ་ཚོ ང་རང ང་གཉིས འདི་ཚོ དེ་ཚོ ཚང་མ ཁ་ཤས འགའ་ཤས སོ་སོ རང་ཉིད',
  'ག་རེ ག་པར ག་དུས ག་ཚོད ག་འདྲ ག་ནས གང་ཡང ཅི་ཡང སུ་ཡང',
  // places
  'སློབ་གྲྭ འཛིན་གྲྭ གྲྭ་ཚང སྨན་ཁང ཚོང་ཁང ཟ་ཁང ཇ་ཁང ལྷ་ཁང དགོན་པ ཁང་པ ལས་ཁུངས དཔེ་མཛོད དཔེ་མཛོད་ཁང གྲོང་ཁྱེར གྲོང་གསེབ གྲོང་ཚོ',
  'རྒྱལ་ཁབ རྒྱལ་ས ཕྱི་རྒྱལ ལུང་པ ཕ་ཡུལ ས་ཆ ས་ཁུལ ས་གནས ཁྲོམ་ར ལམ་ཁ གནམ་ཐང འབབ་ཚུགས མགྲོན་ཁང གཟིམ་ཁང ཐབ་ཚང ཉལ་ཁང གསང་སྤྱོད',
  'རྩེད་ཐང རྩྭ་ཐང ཞིང་ཁ མཚོ་སྔོན ལྷ་ས བོད་ལྗོངས རྒྱ་གར རྒྱ་ནག བལ་ཡུལ ཨ་རི འབྲུག་ཡུལ ནོར་བུ་གླིང་ཀ པོ་ཏ་ལ གངས་རི འཛམ་གླིང ཡུལ་ལྗོངས',
  // things
  'ཁ་པར གློག་ཀླད གློག་བརྙན བརྙན་འཕྲིན རླངས་འཁོར རྐང་འཁོར མེ་འཁོར གནམ་གྲུ གྲུ་གཟིངས དཔེ་ཆ ཡི་གེ འཕྲིན་ཡིག ཤོག་བུ སྨྱུ་གུ ཞྭ་མོ གྱོན་ཆས',
  'ལྷམ་གོག ཁ་བཏགས ལག་རྟགས ལག་ཆ ཅ་ལག རིན་གོང སྒོ་ང ཁ་ལག ཞོགས་ཇ བོད་ཇ ཇ་དམ འོ་མ ཆུར་བ མོག་མོག ཐུག་པ རྩམ་པ བག་ལེབ ཤིང་ཏོག',
  'སྔོ་ཚལ ལྟོ་ཆས བཟའ་བཅའ སྒེའུ་ཁུང རྐུབ་ཀྱག ཅོག་ཙེ ཉལ་ཁྲི མེ་ཏོག ལྗོན་ཤིང རི་མོ པར་རིས སྐུ་གཟུགས སྐུ་པར གློག་འཕྲིན དྲ་རྒྱ དྲ་ཚིགས',
  // weather and time
  'གནམ་གཤིས ཆར་པ ཁ་བ ཉི་མ ཟླ་བ སྐར་མ ནམ་མཁའ ཆུ་ཚོད སྐར་ཆ དུས་ཚོད ད་ལྟ དེ་རིང ཁ་སང སང་ཉིན གནངས་ཉིན ཞོགས་པ དགོང་མོ དགོང་དྲོ',
  'མཚན་མོ ཉིན་མོ ཉིན་གུང ལོ་གསར ལོ་རྒྱུས དབྱར་ཁ དགུན་ཁ སྟོན་ཁ དཔྱིད་ཀ གུང་སེང གཟའ་འཁོར བདུན་ཕྲག ད་ལོ ན་ནིང སང་ལོ ཉིན་རེ ཉིན་ལྟར',
  'རྟག་པར སྐབས་རེ ད་དུང ཡང་སྐྱར ད་ག ད་གིན སྔོན་མ རྗེས་མ མཐའ་མ དང་པོ གཉིས་པ གསུམ་པ ཉི་ཤུ སུམ་ཅུ བཅུ་གཅིག བཅུ་གཉིས',
  // study, work, society
  'སློབ་སྦྱོང སློབ་ཚན སློབ་ཁྲིད སློབ་གསོ སློབ་དེབ ཤེས་ཡོན ཤེས་བྱ རིག་གནས རིག་གཞུང སྐད་ཡིག བོད་སྐད བོད་ཡིག དབྱིན་ཇི རྒྱ་སྐད ཡིག་ཚད ཡིག་རྒྱུགས',
  'ལས་ཀ ལས་འགན ལས་དོན ལས་རིགས དཀའ་ངལ རོགས་རམ རོགས་པ ཐབས་ཤེས གནས་ཚུལ གནས་སྟངས གསར་འགྱུར ཚོགས་འདུ ཚོགས་པ སྤྱི་ཚོགས སྲིད་གཞུང',
  'ཆབ་སྲིད དཔལ་འབྱོར འཕྲོད་བསྟེན བདེ་ཐང ལུས་པོ གཟུགས་པོ སེམས་པ སེམས་ཁྲལ བསམ་བློ བསམ་ཚུལ རེ་བ ཞིབ་འཇུག བརྟག་དཔྱད གོ་སྐབས དོ་སྣང',
  'སྐད་ཆ བཀའ་མོལ འབྲེལ་བ ཧ་གོ ངོ་ཤེས ཡིད་ཆེས དགའ་བསུ རྒྱབ་སྐྱོར མཐུན་འགྱུར ཡར་རྒྱས འགྱུར་བ རྒྱུ་མཚན དམིགས་ཡུལ འཆར་གཞི ལམ་ལུགས',
  // greetings, feelings, religion
  'བཀྲ་ཤིས བདེ་ལེགས བཀྲ་ཤིས་བདེ་ལེགས ཐུགས་རྗེ ཐུགས་རྗེ་ཆེ བཀའ་དྲིན དགོངས་དག དགོངས་པ ཐུགས་ཁྲལ ཐུགས་སྨོན ཐུགས་སྣང ཐུགས་དགྱེས ཕྱག་འཚལ',
  'མཇལ་ཁ གུས་ཞབས དགའ་པོ སྐྱིད་པོ དགའ་སྤྲོ བརྩེ་བ བྱམས་པ སྙིང་རྗེ ཆོས་ལུགས ནང་ཆོས སངས་རྒྱས བྱང་ཆུབ དཀོན་མཆོག སྨོན་ལམ མཆོད་པ མཆོད་མེ',
  'སྐོར་བ རྩེད་མོ ལྟད་མོ གླུ་གཞས ཞབས་བྲོ སྤོ་ལོ རྒྱལ་ཁ དུས་ཆེན དུས་སྟོན སྐྱེས་སྐར ལེགས་སྐྱེས ཕྱག་རྟགས བརྩོན་འགྲུས འབད་བརྩོན ན་ཚ ཚ་བ',
  // qualities and adverbs
  'ཆེན་པོ ཆེན་མོ ཆུང་ཆུང མང་པོ ཉུང་ཉུང ཡག་པོ སྡུག་ཅག ཞིམ་པོ གསར་པ རྙིང་པ གཙང་མ བཙོག་པ མཛེས་པོ མགྱོགས་པོ ག་ལེར རིང་པོ ཐུང་ཐུང མཐོ་པོ',
  'དམའ་པོ ཚ་པོ གྲང་མོ དྲོ་པོ དཀར་པོ ནག་པོ དམར་པོ སེར་པོ སྔོན་པོ ལྗང་ཁུ གལ་ཆེན གསལ་པོ འཇམ་པོ ཁག་པོ སླ་པོ ཧ་ཅང ཞེ་དྲགས ཏོག་ཙམ',
  'ཅུང་ཟད ཤིན་ཏུ ཕལ་ཆེར གཅིག་པུ མཉམ་དུ ལྷན་དུ ཡིན་ནའང འོན་ཀྱང གལ་སྲིད དེ་ནས དེ་དུས དེ་འདྲ འདི་འདྲ དེ་ལྟར འདི་ལྟར ཇི་ལྟར དངོས་གནས ངེས་པར',
  // animals and body
  'ཞི་མི བ་ཕྱུགས བྱིའུ སྤྱང་ཀི སེང་གེ གླང་ཆེན རྣ་བ སྣ་ཁུག ལག་པ རྐང་པ མགོ་བོ',
];

const SYLLABLE_ROWS = [
  // pronouns, demonstratives, particles
  'ང ཁོ མོ ཁོང ཁྱོད ཁྱེད འདི དེ ངའི ངས ཁོས མོས ཁོའི མོའི འདིའི དེའི འདིར དེར གི ཀྱི གྱི ཡི གིས ཀྱིས གྱིས ཡིས ལ ན ནས ལས དང ཡང ཀྱང འང ནི',
  'ཏུ དུ སུ རུ ར ཏེ སྟེ ཞིང ཅིང ཤིང པ བ པོ བོ མ མི པར བར པའི བའི པས བས ཚོ ཚོས ཚོའི ཚོར རྣམས དག ཅིག ཞིག ཤིག རེ ཙམ ལྟར བཞིན ཀ ཁ ག',
  // auxiliaries and common verbs
  'ཡོད མེད ཡིན མིན རེད འདུག སོང བྱུང ཡོང འགྲོ ཕྱིན བསྡད སྡོད ཟ ཟས འཐུང བཏུངས བྱེད བྱས ལྟ བལྟས ཉན ཤེས གོ ཟེར བཤད ལབ སླེབས ཐོན ལོག ཉོ ཉོས',
  'བཙོང འབྲི བྲིས ཀློག དགོས ཐུབ ཆོག ཚར མྱོང རྒྱུ མཁན གནང ཞུ ཞུས ཕེབས བཞུགས གསུངས མཁྱེན གཟིགས ཕུལ བཞེས མཆོད རོགས ལགས བཟོ བཟོས བརྒྱབ',
  'བཏང གཏོང ལེན བླངས སྤྲོད སྤྲད འཁྱེར བསྐྱལ ཐུག མཐོང རག འབབ བབས ལངས ཉལ སད འཛིན བཟུང འདོད དྲན བསམ སྒུག བསྒུགས',
  // nouns and the rest
  'མི བུ ཆུ མེ ས རི ཤིང ཇ ཤ མར ཞོ ཚྭ ཁང སྒོ ལམ མིང སྐད ཆོས དོན ཕྱིར ཆེད ཡར ཚུར ཕར གང སུ ཅི ཇི ཨ ནང སྒང འོག རྒྱབ མདུན དཀྱིལ ཕྱི སྔོན རྗེས',
  'དུས སྐབས ཚེ ཉིན ཟླ ལོ ཚང ཁག རིགས སྐོར ཐོག ཆེ ཆུང མང ཉུང རིང ཐུང བཟང ངན གསར རྙིང དེབ དངུལ སྨན རླུང ཁྱི རྟ གཡག ལུག བྱ ཉ སྟག མགོ མིག',
  'སྙིང ལུས སེམས ཐུགས སྐུ ཕྱག ཞབས དབུ ཞལ སྤྱན གསོལ གཅིག གཉིས གསུམ བཞི ལྔ དྲུག བདུན བརྒྱད དགུ བཅུ བརྒྱ སྟོང ཁྲི ཡག སྡུག དགའ སྐྱིད སྐྱོ ཚ',
  'གྲང དྲོ བོད རྒྱ ཡུལ གྲོང ཁྱིམ ཞིང འབྲས ཚལ ཚོང རིན གོང ཡིག དཔེ གླུ གཞས རྩེད ལྟད ད ཡ',
];

/** Wrong spelling(s) → the word. Only multi-syllable words whose wrong form is not Tibetan. */
const MISSPELLING_ROWS: Array<[right: string, ...wrong: string[]]> = [
  // a missed wa-zur
  ['སློབ་གྲྭ', 'སློབ་གྲ'], ['འཛིན་གྲྭ', 'འཛིན་གྲ'], ['གྲྭ་པ', 'གྲ་པ'], ['གྲྭ་ཚང', 'གྲ་ཚང'], ['རྩྭ་ཐང', 'རྩ་ཐང'], ['ཞྭ་མོ', 'ཞ་མོ'],
  // a missed second suffix ས
  ['རྒན་ལགས', 'རྒན་ལག'], ['ཐུགས་རྗེ', 'ཐུག་རྗེ'], ['ཐུགས་ཁྲལ', 'ཐུག་ཁྲལ'], ['ཐུགས་སྨོན', 'ཐུག་སྨོན'], ['ཐུགས་སྣང', 'ཐུག་སྣང'], ['ཐུགས་དགྱེས', 'ཐུག་དགྱེས'],
  ['རླངས་འཁོར', 'རླང་འཁོར', 'རླངས་ཁོར', 'རླང་ཁོར'], ['ལས་ཁུངས', 'ལས་ཁུང'], ['ཚོགས་འདུ', 'ཚོག་འདུ'], ['བཀྲ་ཤིས', 'བཀྲ་ཤི', 'ཀྲ་ཤིས'],
  ['གྲོགས་པོ', 'གྲོག་པོ'], ['གྲོགས་མོ', 'གྲོག་མོ'], ['ཞོགས་པ', 'ཞོག་པ'], ['ཁ་བཏགས', 'ཁ་བཏག', 'ཁ་ཏགས'],
  ['གནམ་གཤིས', 'གནམ་ཤིས', 'གནམ་གཤི'], ['བདེ་ལེགས', 'བདེ་ལེག'], ['སངས་རྒྱས', 'སང་རྒྱས'], ['བརྩོན་འགྲུས', 'བརྩོན་འགྲུད', 'རྩོན་འགྲུས'],
  ['གཟུགས་པོ', 'ཟུགས་པོ', 'གཟུག་པོ'],
  // a missed prefix
  ['དཔེ་ཆ', 'པེ་ཆ'], ['དཔེ་མཛོད', 'པེ་མཛོད'], ['དགེ་རྒན', 'གེ་རྒན'], ['དགུན་ཁ', 'གུན་ཁ'], ['སྐུ་གཟུགས', 'སྐུ་ཟུགས'], ['དཀོན་མཆོག', 'དཀོན་ཆོག', 'ཀོན་མཆོག'],
  ['གསར་འགྱུར', 'སར་འགྱུར', 'བསར་འགྱུར'], ['གསལ་པོ', 'སལ་པོ'], ['གཙང་མ', 'ཙང་མ'], ['མཉམ་དུ', 'ཉམ་དུ'], ['མགྱོགས་པོ', 'གྱོགས་པོ', 'མགྱོག་པོ'],
  ['འབད་བརྩོན', 'འབད་རྩོན'], ['འཕྲོད་བསྟེན', 'འཕྲོད་སྟེན'],
  // a wrong vowel, letter or subscript
  ['ཕྲུ་གུ', 'ཕྲུག་གུ'], ['དགའ་སྤྲོ', 'དགའ་སྤོ'], ['ལྟད་མོ', 'ལྟས་མོ'], ['སྤྱང་ཀི', 'སྤྱང་ཁི'],
];

/**
 * Wrong spelling → the word, where the wrong form is ALSO possible Tibetan in some sentence, so the rule only asks.
 * (ཡི་གི: a verse genitive ཡི before the particle གི is unlikely but not impossible; གོན་པ "wearing".)
 */
const SUSPECT_ROWS: Array<[right: string, ...wrong: string[]]> = [
  ['ཡི་གེ', 'ཡི་གི'], ['དགོན་པ', 'གོན་པ'],
  // ལོ་སར is in the published word lists and outnumbers ལོ་གསར 2 : 1 in published Amdo writing (real-text sweep, 2026-12-03)
  ['ལོ་གསར', 'ལོ་སར'],
];

/** One typed syllable that is really two (the merged form is a possible syllable, but no word). */
const MERGED_ROWS: Array<[merged: string, word: string]> = [
  ['ཉིམ', 'ཉི་མ'], ['ཟླབ', 'ཟླ་བ'],
];

export const COMMON_WORDS: ReadonlySet<string> = new Set(list(WORD_ROWS));

/** Every pair of neighbouring syllables inside a common word (མཛོད་ཁང from དཔེ་མཛོད་ཁང). */
export const COMMON_PAIRS: ReadonlySet<string> = (() => {
  const set = new Set<string>();
  for (const w of COMMON_WORDS) {
    const s = w.split('་');
    for (let i = 0; i + 1 < s.length; i++) set.add(`${s[i]}་${s[i + 1]}`);
  }
  return set;
})();

export const COMMON_SYLLABLES: ReadonlySet<string> = (() => {
  const set = new Set<string>(list(SYLLABLE_ROWS).map((s) => s.replace(/་$/, '')));
  for (const w of COMMON_WORDS) for (const s of w.split('་')) set.add(s);
  return set;
})();

export const MISSPELLINGS: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [right, ...wrong] of MISSPELLING_ROWS) for (const w of wrong) map.set(w, right);
  return map;
})();

export const SUSPECT_SPELLINGS: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [right, ...wrong] of SUSPECT_ROWS) for (const w of wrong) map.set(w, right);
  return map;
})();

/** First syllable of every listed wrong spelling, so the rule looks a word up only where one can start. */
export const MISSPELLING_STARTS: ReadonlySet<string> = new Set([...MISSPELLINGS.keys(), ...SUSPECT_SPELLINGS.keys()].map((w) => w.split('་')[0]));

export const MERGED_WORDS: ReadonlyMap<string, string> = new Map(MERGED_ROWS);
