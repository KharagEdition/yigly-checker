/**
 * Tibetan number, date and pronoun tables for the number rules (rules/numbers.ts) and the sentence rules
 * (rules/sentence.ts). Built from docs/ai-models/tibetan-rules/research/05-numbers.json (number words, tens,
 * decade connectors, weekdays) and checked against the reviewed benchmark texts, which write
 * སུམ་ཅུ, བཞི་བཅུ, ལྔ་བཅུ, དྲུག་ཅུ, བདུན་ཅུ་དོན་ལྔ, བརྒྱད་ཅུ, དགུ་བཅུ་གོ་ལྔ, ཉི་ཤུ་རྩ་ལྔ, བཅོ་ལྔ, བཅོ་བརྒྱད, ཉིས་བརྒྱ, སུམ་བརྒྱ.
 * Not yet checked by a native reviewer: a rule may only AUTO-fix from the tables marked "sure".
 */

const words = (s: string): ReadonlySet<string> => new Set(s.split(/\s+/).filter(Boolean));

/** One to nine. */
export const UNITS: ReadonlyArray<string> = ['གཅིག', 'གཉིས', 'གསུམ', 'བཞི', 'ལྔ', 'དྲུག', 'བདུན', 'བརྒྱད', 'དགུ'];
export const UNIT_SET: ReadonlySet<string> = new Set(UNITS);

export interface Decade {
  /** The two syllables of the ten word: ཉི + ཤུ, སུམ + ཅུ, བཞི + བཅུ … */
  first: string;
  second: string;
  /** The ten word, tsheg-joined. */
  word: string;
  /** The syllable that links this decade to a unit (ཉི་ཤུ་རྩ་གཅིག, སུམ་ཅུ་སོ་གཅིག). */
  connector: string;
  /** Short form of the decade before a unit (ཉེར་གཅིག, སོ་གཅིག). */
  short: string;
}

/** 20 … 90 (sure: Wikipedia "Tibetan numerals", and every form is in the reviewed texts or follows their pattern). */
export const DECADES: ReadonlyArray<Decade> = (
  [
    ['ཉི', 'ཤུ', 'རྩ', 'ཉེར'],
    ['སུམ', 'ཅུ', 'སོ', 'སོ'],
    ['བཞི', 'བཅུ', 'ཞེ', 'ཞེ'],
    ['ལྔ', 'བཅུ', 'ང', 'ང'],
    ['དྲུག', 'ཅུ', 'རེ', 'རེ'],
    ['བདུན', 'ཅུ', 'དོན', 'དོན'],
    ['བརྒྱད', 'ཅུ', 'གྱ', 'གྱ'],
    ['དགུ', 'བཅུ', 'གོ', 'གོ'],
  ] as const
).map(([first, second, connector, short]) => ({ first, second, word: `${first}་${second}`, connector, short }));

export const DECADE_BY_FIRST: ReadonlyMap<string, Decade> = new Map(DECADES.map((d) => [d.first, d]));
/** Connector → its decade. རྩ is left out on purpose: classical writing uses it after every decade (སུམ་ཅུ་རྩ་གསུམ). */
export const DECADE_BY_CONNECTOR: ReadonlyMap<string, Decade> = new Map(DECADES.filter((d) => d.connector !== 'རྩ').map((d) => [d.connector, d]));
/** Every syllable that can link a ten word to a unit, and the short decade forms (ཉེར). */
export const CONNECTORS: ReadonlySet<string> = new Set([...DECADES.map((d) => d.connector), 'ཉེར']);

/** A ten word written with the wrong ten syllable (or the full unit word) → the ten word. */
export const WRONG_TENS: ReadonlyMap<string, string> = new Map([
  ['སུམ་བཅུ', 'སུམ་ཅུ'], ['གསུམ་ཅུ', 'སུམ་ཅུ'], ['གསུམ་བཅུ', 'སུམ་ཅུ'],
  ['བཞི་ཅུ', 'བཞི་བཅུ'], ['ལྔ་ཅུ', 'ལྔ་བཅུ'], ['དྲུག་བཅུ', 'དྲུག་ཅུ'], ['བདུན་བཅུ', 'བདུན་ཅུ'], ['བརྒྱད་བཅུ', 'བརྒྱད་ཅུ'], ['དགུ་ཅུ', 'དགུ་བཅུ'],
  ['གཉིས་བཅུ', 'ཉི་ཤུ'], ['ཉི་བཅུ', 'ཉི་ཤུ'], ['གཉིས་ཤུ', 'ཉི་ཤུ'], ['ཉིས་ཤུ', 'ཉི་ཤུ'], ['ཉེ་ཤུ', 'ཉི་ཤུ'],
]);

/** Syllables that end a round number: ten, hundred, thousand, ten thousand, hundred thousand. */
export const ROUND_UNITS: ReadonlySet<string> = words('བཅུ ཅུ ཤུ བརྒྱ སྟོང ཁྲི འབུམ');
/** After a unit these make a larger number, not "ten word + unit" (བཞི་བཅུ་ལྔ་བཅུ "forty or fifty"). */
export const BIGGER_UNITS: ReadonlySet<string> = words('བཅུ ཅུ བརྒྱ སྟོང ཁྲི འབུམ');
/** Combining forms of one, two, three before hundred / thousand (ཆིག་སྟོང, ཉིས་བརྒྱ, སུམ་བརྒྱ). */
export const COMBINING: ReadonlySet<string> = words('ཆིག ཉིས སུམ');

export const TIBETAN_DIGITS = /^[༠-༩]+$/;

/** A syllable that is a number on its own: a unit, ten, or a string of Tibetan digits. */
export const isCardinal = (t: string): boolean => UNIT_SET.has(t) || t === 'བཅུ' || TIBETAN_DIGITS.test(t);

/** First syllable of a day-of-the-month number (1–30) in words. */
export const DAY_NUMBER_STARTS: ReadonlySet<string> = new Set([...UNITS, 'བཅུ', 'བཅོ', 'ཉི', 'ཉེར', 'སུམ']);

/** Words counted with an ordinal: after them "first" is དང་པོ, and གཅིག་པ ("the same") is a slip. */
export const HEADING_WORDS: ReadonlyArray<string> = ['ལེའུ', 'ཨང', 'སློབ་ཚན', 'འཛིན་གྲྭ', 'ལོ་རིམ', 'ཐེངས', 'པོད', 'ཟླ་བ', 'ཕྱི་ཟླ', 'བོད་ཟླ', 'དུས་རབས'];

/** Quantity words: the noun before them takes no plural marker after them. */
export const QUANTIFIERS: ReadonlyArray<string> = ['མང་པོ', 'ཁ་ཤས', 'འགའ་ཤས'];

/** Personal pronouns that take ཚོ (ང་ཚོ, ཁོ་ཚོ, ཁོང་ཚོ, ཁྱེད་ཚོ, ཁྱེད་རང་ཚོ, མོ་ཚོ, ངེད་ཚོ). */
export const PRONOUNS: ReadonlySet<string> = words('ང ངེད ཁོ ཁོང མོ ཁྱེད ཁྱོད');

/** The seven weekday names after གཟའ (sure: the reviewed texts write all of ཉི་མ, ཟླ་བ, ལྷག་པ, པ་སངས, སྤེན་པ this way). */
export const WEEKDAYS: ReadonlyArray<string> = ['ཉི་མ', 'ཟླ་བ', 'མིག་དམར', 'ལྷག་པ', 'ཕུར་བུ', 'པ་སངས', 'སྤེན་པ'];
/** Misspelled weekday name after གཟའ → the name. The wrong forms have no other reading after གཟའ. */
export const WRONG_WEEKDAYS: ReadonlyMap<string, string> = new Map([
  ['ཟླ་པ', 'ཟླ་བ'], ['མིག་མར', 'མིག་དམར'], ['ལྷགས་པ', 'ལྷག་པ'], ['ལྷག་བ', 'ལྷག་པ'], ['ཕུར་པུ', 'ཕུར་བུ'], ['ཕུར་པ', 'ཕུར་བུ'],
  ['པ་སང', 'པ་སངས'], ['བ་སངས', 'པ་སངས'], ['སྤེན་བ', 'སྤེན་པ'], ['སྤེན་མ', 'སྤེན་པ'], ['སྤན་པ', 'སྤེན་པ'],
]);

/** Day and time words with one spelling. `sure`: the wrong form is not a word, so the fix is applied. */
export const WRONG_DAY_WORDS: ReadonlyArray<{ wrong: string; right: string; sure: boolean }> = [
  { wrong: 'སངས་ཉིན', right: 'སང་ཉིན', sure: true },
  { wrong: 'དེ་རེང', right: 'དེ་རིང', sure: true },
  { wrong: 'དི་རིང', right: 'དེ་རིང', sure: true },
  { wrong: 'ན་ནིངས', right: 'ན་ནིང', sure: true },
  { wrong: 'དགོངས་མོ', right: 'དགོང་མོ', sure: true },
  { wrong: 'དགོངས་དྲོ', right: 'དགོང་དྲོ', sure: true },
  { wrong: 'ཁ་སངས', right: 'ཁ་སང', sure: false },
  { wrong: 'ཁས་སང', right: 'ཁ་སང', sure: false },
];
