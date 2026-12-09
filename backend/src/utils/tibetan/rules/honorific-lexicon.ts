/**
 * Word lists for the honorific rules (rules/honorifics.ts): who counts as a respected person, which plain
 * words have an honorific (and a humble) partner, and the particle forms that must follow a changed word.
 *
 * The plain / honorific / humble pairs come from data/honorific-table.ts. This file only decides WHICH table
 * entries a rule may look at (the allow-lists below), because a table pair that is right in a dictionary
 * can still be unsafe to detect in running text (ཁ "mouth" is also half of ཁ་སང "yesterday").
 * Only pairs the table marks VERIFIED may drive an automatic fix.
 */
import { HONORIFICS as TABLE } from '../data/honorific-table';
import { VERBS } from '../data/verbs';
import { finalClass, type FinalClass } from '../syllables';

const isOne = (w: string): boolean => !w.includes('་');

// ── particles that follow a word and agree with its final letter ────────────────────────────────────────

const finalOf = (word: string): FinalClass => finalClass(word.split('་').pop() ?? '') ?? 'V';
const open = (c: FinalClass): boolean => c === 'V' || c === 'འ';

/** གི / ཀྱི / གྱི after a verb stem (the link to ཡོད / རེད / འདུག) or a noun. After a vowel verbs take གི (འགྲོ་གི). */
export function genitiveAfter(word: string): string {
  const c = finalOf(word);
  if (c === 'ད' || c === 'བ' || c === 'ས') return 'ཀྱི';
  if (c === 'ན' || c === 'མ' || c === 'ར' || c === 'ལ') return 'གྱི';
  return 'གི';
}
/** པ after ག ད ན བ མ ས, བ after ང འ ར ལ and vowels. */
export function paAfter(word: string): string {
  return 'གདནབམས'.includes(finalOf(word)) ? 'པ' : 'བ';
}
/** ཅིང after ག ད བ, ཤིང after ས, ཞིང after the rest. */
export function cingAfter(word: string): string {
  const c = finalOf(word);
  return c === 'ས' ? 'ཤིང' : 'གདབ'.includes(c) ? 'ཅིང' : 'ཞིང';
}
/** ཏེ after ན ར ལ ས, དེ after ད, སྟེ after the rest. */
export function teAfter(word: string): string {
  const c = finalOf(word);
  return c === 'ད' ? 'དེ' : 'ནརལས'.includes(c) ? 'ཏེ' : 'སྟེ';
}
/** The sentence-final particle: the final letter with ོ (གསུངས་སོ, གནང་ངོ), འོ after a vowel. */
export function finalOAfter(word: string): string {
  const c = finalOf(word);
  return open(c) ? 'འོ' : `${c}ོ`;
}
/** ཏུ after ག བ, སུ after ས, དུ after the other finals; a vowel-final word takes a joined ར instead (null). */
export function ladonAfter(word: string): string | null {
  const c = finalOf(word);
  if (open(c)) return null;
  return c === 'ག' || c === 'བ' ? 'ཏུ' : c === 'ས' ? 'སུ' : 'དུ';
}

export const GENITIVES: ReadonlySet<string> = new Set(['གི', 'ཀྱི', 'གྱི', 'ཡི']);
export const ERGATIVES: ReadonlySet<string> = new Set(['གིས', 'ཀྱིས', 'གྱིས', 'ཡིས']);
export const LADONS: ReadonlySet<string> = new Set(['ཏུ', 'དུ', 'སུ', 'རུ']);

/**
 * What must follow `word` in place of the particle `particle` that followed the old word, or null when
 * the particle does not depend on the word (ནས, སོང, རོགས …).
 */
export function agree(oldWord: string, word: string, particle: string): string | null {
  if (GENITIVES.has(particle)) return genitiveAfter(word);
  if (ERGATIVES.has(particle)) return `${genitiveAfter(word)}ས`;
  const pa = /^[པབ](འི|ར|ས)?$/.exec(particle);
  if (pa) return paAfter(word) + (pa[1] ?? '');
  if (particle === 'ཅིང' || particle === 'ཞིང' || particle === 'ཤིང') return cingAfter(word);
  if (particle === 'ཏེ' || particle === 'སྟེ') return teAfter(word);
  if (particle === finalOAfter(oldWord)) return finalOAfter(word);
  return null;
}

// ── verbs ───────────────────────────────────────────────────────────────────────────────────────────────

/** Sentence-final auxiliaries and copulas. */
export const AUX: ReadonlySet<string> = new Set(['ཡིན', 'རེད', 'ཡོད', 'འདུག', 'མེད', 'མིན', 'སོང', 'བྱུང', 'ཤག']);

/** Every verb form we know (all stems of data/verbs.ts): "the syllable before this one is a verb". */
export const VERB_FORMS: ReadonlySet<string> = new Set(
  VERBS.flatMap((v) => [v.present, v.past, v.future, v.imperative, ...v.presentVariants, ...v.pastVariants]).filter((f) => f && isOne(f)),
);
const PAST_FORMS: ReadonlySet<string> = new Set(VERBS.flatMap((v) => [v.past, ...v.pastVariants]));
const PRESENT_FORMS: ReadonlySet<string> = new Set(VERBS.flatMap((v) => [v.present, ...v.presentVariants]));

export type VerbKind = 'move' | 'speech' | 'give' | 'do' | 'other';

export interface PlainVerb {
  /** The honorific to write. */
  hon: string;
  /** A second honorific that is also right (offered with a flag). */
  alt: string | null;
  /** The humble partner (the writer's act toward a respected person), when the table has one. */
  humble: string | null;
  verified: boolean;
  kind: VerbKind;
}

/**
 * The reviewed benchmark writes these two honorific verbs with their past / invariant stem in every tense
 * (གསུངས་ཀྱི་རེད, གཟིམས་ཀྱི་ཡོད); the table lists the present stem. We write the reviewed form and offer
 * the table form as the second option.
 */
const WRITTEN_STEM: Readonly<Record<string, string>> = { གསུང: 'གསུངས', གཟིམ: 'གཟིམས' };

/**
 * Plain verbs the rules look for. Not every table verb is here:
 *  - ཡིན, ཡོད, སོང are auxiliaries (HON-11); གོ, བསམ, ཉོ are parts of too many other words;
 *  - a content verb whose honorific is "verb + གནང" (བྲིས་གནང) is never replaced by bare གནང (HON-07).
 */
const CHECKED_PLAIN_VERBS: ReadonlyArray<readonly [string, VerbKind]> = [
  ['འགྲོ', 'move'], ['ཕྱིན', 'move'], ['ཡོང', 'move'], ['སླེབས', 'move'],
  ['སྡོད', 'other'], ['བསྡད', 'other'], ['ཉལ', 'other'], ['ལང', 'other'], ['ལངས', 'other'],
  ['ཟ', 'other'], ['བཟས', 'other'], ['འཐུང', 'other'], ['ལྟ', 'other'], ['བལྟ', 'other'], ['བལྟས', 'other'],
  ['ཉན', 'other'], ['ཤེས', 'other'], ['ཁྱེར', 'other'], ['གྱོན', 'other'], ['ཤི', 'other'], ['སྐྱེས', 'other'],
  ['བཤད', 'speech'], ['ཟེར', 'speech'], ['ལབ', 'speech'],
  ['སྤྲོད', 'give'], ['སྤྲད', 'give'],
  ['བྱེད', 'do'], ['བྱས', 'do'],
];
/**
 * Verbs whose table entry is a phrase: ཕྱིར་ལོག → ཕྱིར་ཕེབས (only the verb changes, and only after ཕྱིར: ལོག
 * alone is also "wrong, reversed"), དྲིས → བཀའ་འདྲི་གནང (the plain object སྐད་ཆ before it goes too).
 */
export const RETURN_PREFIX = 'ཕྱིར';
export const ASK_OBJECT = 'སྐད་ཆ';
/** A second honorific for the same plain verb (both are in the table as VERIFIED for eating / drinking). */
const SECOND_HONORIFIC: Readonly<Record<string, string>> = { ཟ: 'མཆོད', བཟས: 'མཆོད', འཐུང: 'བཞེས' };

function buildPlainVerbs(): Map<string, PlainVerb> {
  const out = new Map<string, PlainVerb>();
  for (const [plain, kind] of CHECKED_PLAIN_VERBS) {
    const e = TABLE.find((x) => x.pos === 'verb' && x.plain === plain && x.honorific !== null && isOne(x.honorific));
    if (!e || !e.honorific) continue;
    const hon = WRITTEN_STEM[e.honorific] ?? e.honorific;
    out.set(plain, { hon, alt: hon !== e.honorific ? e.honorific : SECOND_HONORIFIC[plain] ?? null, humble: e.humble, verified: e.verified === 'VERIFIED', kind });
  }
  const back = TABLE.find((x) => x.pos === 'verb' && x.plain === `${RETURN_PREFIX}་ལོག` && x.honorific === `${RETURN_PREFIX}་ཕེབས`);
  if (back) out.set('ལོག', { hon: 'ཕེབས', alt: null, humble: null, verified: back.verified === 'VERIFIED', kind: 'move' });
  const asked = TABLE.find((x) => x.pos === 'verb' && x.plain === 'དྲིས' && x.honorific !== null);
  if (asked?.honorific) out.set('དྲིས', { hon: asked.honorific, alt: null, humble: asked.humble, verified: false, kind: 'speech' });
  // ཟས is the everyday spelling of the past of ཟ (the table lists བཟས)
  const ate = out.get('བཟས');
  if (ate) out.set('ཟས', ate);
  return out;
}
export const PLAIN_VERBS: ReadonlyMap<string, PlainVerb> = buildPlainVerbs();

/** Light verbs: replaced by གནང only inside a listed noun + verb compound (ཁ་པར་བཏང → ཞལ་པར་གནང). */
export const LIGHT_VERBS: ReadonlySet<string> = new Set(['བཏང', 'གཏོང', 'རྒྱག', 'བརྒྱབ']);

export interface HonorificVerb {
  /** Plain partners for a present / future and for a past context, best first. */
  present: string[];
  past: string[];
  humblePresent: string | null;
  humblePast: string | null;
  kind: VerbKind;
}

/** Honorific verb stems the rules recognise (as written, and the table's stem). */
const CHECKED_HONORIFIC_VERBS: ReadonlyArray<readonly [string, VerbKind]> = [
  ['ཕེབས', 'move'], ['བཞུགས', 'other'], ['བཞེས', 'other'], ['གཟིམ', 'other'], ['གཟིམས', 'other'], ['མཁྱེན', 'other'],
  ['གསན', 'other'], ['གཟིགས', 'other'], ['བཞེངས', 'other'], ['གསུང', 'speech'], ['གསུངས', 'speech'], ['གནང', 'give'],
];
/** Plain verbs never offered back as "the plain word" (rare, or too far in meaning: ཉོ "buy" for གཟིགས). */
const NOT_OFFERED: ReadonlySet<string> = new Set(['སླེབས', 'ལེན', 'བླངས', 'སྟེར', 'ཟེར', 'ལབ', 'བལྟ']);

function buildHonorificVerbs(): Map<string, HonorificVerb> {
  const out = new Map<string, HonorificVerb>();
  for (const [hon, kind] of CHECKED_HONORIFIC_VERBS) {
    const stem = Object.keys(WRITTEN_STEM).find((k) => WRITTEN_STEM[k] === hon) ?? hon;
    const rows = TABLE.filter((x) => x.pos === 'verb' && x.honorific === stem && x.verified === 'VERIFIED' && x.plain !== null && isOne(x.plain) && !NOT_OFFERED.has(x.plain));
    const plains = rows.map((x) => x.plain as string);
    const present = plains.filter((p) => PRESENT_FORMS.has(p) || !PAST_FORMS.has(p));
    const past = plains.filter((p) => PAST_FORMS.has(p) || !PRESENT_FORMS.has(p));
    const humble = (forms: string[]): string | null => rows.find((x) => x.humble && isOne(x.humble) && forms.includes(x.plain as string))?.humble ?? null;
    out.set(hon, { present, past, humblePresent: humble(present), humblePast: humble(past), kind });
  }
  return out;
}
export const HONORIFIC_VERBS: ReadonlyMap<string, HonorificVerb> = buildHonorificVerbs();

/** གནང as "do" (after an action noun): the plain and humble partners of the light verb. */
export const DO_PLAIN = { present: 'བྱེད', past: 'བྱས', humblePresent: 'ཞུ', humblePast: 'ཞུས' } as const;

/** Humble verbs: what the WRITER does toward a respected person. [humble, honorific for a respected doer]. */
export const HUMBLE_GIVE: ReadonlyMap<string, string> = new Map([['ཕུལ', 'གནང'], ['འབུལ', 'གནང']]);

// ── nouns ───────────────────────────────────────────────────────────────────────────────────────────────

export interface NounPair {
  plain: string;
  hon: string;
  verified: boolean;
  /** The respected person's own body: also checked without a genitive (ཁྱེད་རང་ལུས་པོ་བདེ་པོ). */
  body: boolean;
}

/** Body parts: the plain word next to a respected person is theirs. */
const BODY: ReadonlySet<string> = new Set(['མགོ', 'མགོ་བོ', 'སྐྲ', 'མིག', 'རྣ་བ', 'སྣ', 'ལག་པ', 'རྐང་པ', 'ལུས་པོ', 'གཟུགས་པོ']);
/**
 * Belongings and attributes checked after "respected person + genitive". Kin words (ཕ, ཨ་མ, བུ …) are left
 * out on purpose: ངའི་པ་ལགས is right, and a respected person's child is not always called སྲས. One-syllable
 * words that are also parts of everyday words (ཁ, ལོ, ཆུ, ཇ, པར, ལན, ལམ, སོ) are left out too.
 */
const BELONGINGS: ReadonlySet<string> = new Set([
  'མིང', 'ཚེ', 'ལས་ཀ', 'ཁང་པ', 'མིག་ཤེལ', 'མིག་ཆུ', 'ཁ་པར', 'ཁ་ལག', 'དཔེ་ཆ', 'སྐད་ཆ', 'སེམས་ཁྲལ', 'སྐྱེས་སྐར', 'སྐྱེས་ཡུལ',
  'གྱོན་ཆས', 'ཞྭ་མོ', 'ཉལ་ཁང', 'ཉལ་ཁྲི', 'སློབ་སྟོན', 'བསླབ་བྱ', 'ན་ཚོད', 'ཡི་གེ',
]);

/**
 * Belongings that are only flagged, never changed by themselves: the plain word is also right when the thing
 * is not really the respected person's own (ཨ་མ་ལགས་ཀྱི་ཁ་ལག "the food mother cooks", རྒན་ལགས་ཀྱི་སྐད་ཆ "talk
 * about the teacher").
 */
export const FLAG_ONLY_NOUNS: ReadonlySet<string> = new Set(['ཁ་ལག', 'སྐད་ཆ', 'ཡི་གེ', 'སློབ་སྟོན', 'བསླབ་བྱ', 'སེམས་ཁྲལ', 'མིག་ཆུ', 'དཔེ་ཆ']);

function buildNouns(): NounPair[] {
  const out: NounPair[] = [];
  for (const e of TABLE) {
    if (e.pos !== 'noun' || !e.plain || !e.honorific) continue;
    if (!BODY.has(e.plain) && !BELONGINGS.has(e.plain)) continue;
    if (out.some((n) => n.plain === e.plain)) continue;
    out.push({ plain: e.plain, hon: e.honorific, verified: e.verified === 'VERIFIED', body: BODY.has(e.plain) });
  }
  // longest first, so མིག་ཤེལ is matched before མིག
  return out.sort((a, b) => b.plain.split('་').length - a.plain.split('་').length);
}
export const NOUNS: ReadonlyArray<NounPair> = buildNouns();

/**
 * A one-syllable plain noun is only that noun when the next syllable does not make another word with it:
 * མགོ་འཛུགས "begin", མིང་རྟགས "signature", མིག་དཔེ "example", ཚེ་སྲོག "life".
 */
export const COMPOUND_AFTER: Readonly<Record<string, ReadonlySet<string>>> = {
  མགོ: new Set(['འཛུགས', 'བཙུགས', 'ཚུགས', 'ཁྲིད', 'པ', 'བོ', 'འཁོར', 'སྐོར', 'རྙོག', 'ཚོད', 'ཐོན', 'མཇུག', 'ནག', 'ལོག', 'འཚོས', 'འདོན', 'མཁྲེགས']),
  མིང: new Set(['རྟགས', 'ཚིག', 'ཐོ', 'བྱང', 'གཞི', 'འདོགས', 'གྲགས', 'ཆེན', 'འགོད', 'དོན', 'བརྡ', 'ཙམ']),
  མིག: new Set(['དཔེ', 'ལམ', 'ལྟོས', 'སྔར', 'འཕྲུལ', 'རྒྱང', 'ཡངས']),
  སྐྲ: new Set(['བཟོ', 'ཁང', 'གཞར', 'བཞར']),
  སྣ: new Set(['ཚོགས', 'མང', 'ཁ', 'ཁྲིད', 'འདྲེན', 'འཛོམས', 'ཁག', 'རེ']),
  ཚེ: new Set(['སྲོག', 'ཐར', 'དབང', 'རབས', 'སྔོན', 'སྔ', 'ཕྱི', 'འདི', 'གང', 'མཇུག', 'སྟོད', 'སྨད', 'གཅིག', 'འཕོས']),
};

/** Honorific nouns → the plain word, for the writer's own things (HON-05). Built from the same pairs. */
export const HONORIFIC_NOUNS: ReadonlyArray<NounPair> = (() => {
  const out: NounPair[] = [];
  // table order: the first plain word listed for an honorific is the everyday one (དབུ → མགོ, not མགོ་བོ)
  for (const e of TABLE) {
    const n = NOUNS.find((x) => x.plain === e.plain && x.hon === e.honorific);
    if (n && n.verified && !out.some((x) => x.hon === n.hon)) out.push(n);
  }
  return out.sort((a, b) => b.hon.split('་').length - a.hon.split('་').length);
})();

/**
 * A one-syllable honorific noun is only that noun when the next syllable does not make another word with
 * it: ཕྱག་འཚལ "prostrate", ཕྱག་རྟེན "gift", ཞབས་ཞུ "service", མཚན་ཉིད "definition", དབུ་མ "Madhyamaka".
 * Honorific words built on it that have their own plain partner (ཕྱག་ལས, དབུ་སྐྲ) are matched first.
 */
export const HON_COMPOUND_AFTER: Readonly<Record<string, ReadonlySet<string>>> = {
  ཕྱག: new Set(['འཚལ', 'རྟེན', 'མཛོད', 'རྒྱ', 'བྲིས', 'དཔེ', 'ལས', 'ཆས', 'སྨྱུག', 'རོགས', 'རྟགས', 'དེབ', 'ལེན', 'སྲོལ', 'བསྟར', 'མཚན', 'འབུལ', 'ཕེབས', 'ཁྱེར']),
  དབུ: new Set(['མ', 'ཅན', 'མེད', 'ཁྲིད', 'འཛིན', 'བཞུགས', 'ཞྭ', 'རྒྱན', 'འབྱེད', 'ཆེན', 'བརྙེས', 'ཚུགས', 'འཛུགས']),
  སྤྱན: new Set(['རས', 'འདྲེན', 'སྔར', 'ལམ', 'འབུལ', 'ཤེལ', 'ཆབ', 'སྦྱིན']),
  ཤངས: new Set(['པ']),
  མཚན: new Set(['ཉིད', 'མོ', 'ལྡན', 'སྙན', 'རྟགས', 'དོན', 'མ', 'གཞི', 'བྱང', 'གསོལ', 'གཞུང', 'དཔེ', 'ཐོ', 'འབོད', 'སྨད', 'གུང']),
};

/**
 * Honorific noun + plain verb compounds: with the honorific noun the verb is honorific too (HON-08).
 * [honorific noun, plain verbs that may follow it, the honorific verb]. The verb pairs are VERIFIED table
 * pairs; the noun only shows that the doer is respected.
 */
export const HON_NOUN_VERB: ReadonlyArray<readonly [string, ReadonlyArray<string>, string]> = [
  ['ཞལ་པར', ['བཏང', 'གཏོང', 'རྒྱག', 'བརྒྱབ'], 'གནང'],
  ['ཕྱག་ལས', ['བྱེད', 'བྱས'], 'གནང'],
  ['གསུང་བཤད', ['བྱེད', 'བྱས'], 'གནང'],
  ['བཀའ་སློབ', ['བྱེད', 'བྱས'], 'གནང'],
  ['བཀའ་མོལ', ['བྱེད', 'བྱས'], 'གནང'],
  ['བཀའ་འདྲི', ['བྱེད', 'བྱས'], 'གནང'],
  ['ཞལ་ལག', ['ཟ', 'བཟས', 'ཟས'], 'བཞེས'],
  ['གསོལ་ཚིགས', ['ཟ', 'བཟས', 'ཟས'], 'བཞེས'],
  ['གསོལ་ཇ', ['འཐུང', 'འཐུངས', 'བཏུངས'], 'མཆོད'],
  ['དབུ་ཞྭ', ['གྱོན'], 'གསོལ'],
  ['ན་བཟའ', ['གྱོན'], 'གསོལ'],
];

/**
 * Plain noun + verb compounds whose honorific changes both words (table: ལས་ཀ་བྱེད → ཕྱག་ལས་གནང).
 * [plain noun, honorific noun, the honorific verbs that go with it].
 */
export const PLAIN_NOUN_WITH_VERB: ReadonlyArray<readonly [string, string, ReadonlyArray<string>]> = [
  ['ལས་ཀ', 'ཕྱག་ལས', ['གནང']],
  ['ཁ་པར', 'ཞལ་པར', ['གནང']],
  ['ཁ་ལག', 'ཞལ་ལག', ['བཞེས', 'མཆོད']],
];
/** Nouns after which a light verb (རྒྱག, བཏང) is "do", so a respected doer takes གནང. LIKELY in the table: flag only. */
export const LIGHT_VERB_NOUNS: ReadonlySet<string> = new Set(['ཁ་པར', 'སྨོན་ལམ', 'སྐོར་བ']);

// ── people ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Titles and words that name a respected person on their own. `strong` (true) ones may drive an automatic
 * fix. The others (a doctor, a leader, a teacher without ལགས, a monk) take honorifics in some reviewed texts
 * and plain words in others: they are checked only when the same sentence already has an honorific verb,
 * and then only flagged. ལགས or མཆོག after any of them makes it strong (དགེ་རྒན་ལགས).
 */
export const TITLES: ReadonlyArray<readonly [string, boolean]> = [
  ['རྒན་ལགས', true], ['རྒན་ལག', true], ['བླ་མ', true], ['རིན་པོ་ཆེ', true], ['མཁན་པོ', true], ['དགེ་བཤེས', true], ['སྐུ་ཞབས', true],
  ['སྐུ་ངོ', true], ['སྲིད་སྐྱོང', true], ['སྲིད་འཛིན', true], ['གོང་ས', true], ['སྐྱབས་རྗེ', true], ['སྐྱབས་མགོན', true], ['སློབ་དཔོན', true],
  ['བཀའ་བློན', true], ['པ་ལགས', true], ['པོ་ལགས', true], ['མོ་ལགས', true], ['སྤོ་ལགས', true], ['རྨོ་ལགས', true], ['ཇོ་ལགས', true],
  ['དགེ་རྒན', false], ['རྒྱལ་པོ', false], ['སྨན་པ', false], ['ཨེམ་ཆི', false], ['འགོ་ཁྲིད', false], ['འགན་འཛིན', false], ['འགོ་འཛིན', false],
  ['དགེ་སློང', false], ['སློབ་སྤྱི', false], ['གྲྭ་པ', false],
];
/** Honorific kin words: a subject built on one of them is respected (ཁོང་གི་ཡབ་…གྲོངས་སོང). */
export const HONORIFIC_KIN: ReadonlySet<string> = new Set(['ཡབ', 'ཡུམ', 'སྲས']);

/** ང and ཁོང are also the first syllable of other words (ང་རྒྱལ "pride", ཁོང་ཁྲོ "anger", ཁོ་ན "only"). */
export const NOT_A_PRONOUN_BEFORE: Readonly<Record<string, ReadonlySet<string>>> = {
  ང: new Set(['རྒྱལ', 'རོ', 'མོ']),
  ཁོང: new Set(['ཁྲོ', 'པ', 'ནས']),
  ཁོ: new Set(['ན', 'ཐག']),
};

/**
 * Fixed courtesy phrases (HON-14). The honorific verb in them is part of the phrase, whoever speaks:
 * ཕེབས་པར་དགའ་བསུ་ཞུ "welcome", ག་ལེར་ཕེབས "goodbye", ཕེབས་བསུ "reception".
 */
export const COURTESY_AFTER: Readonly<Record<string, ReadonlySet<string>>> = {
  ཕེབས: new Set(['བསུ', 'སྐྱེལ', 'ལམ', 'འབྱོར', 'ཐོན']),
  བཞུགས: new Set(['གདན', 'ཁྲི', 'སྒར', 'ས', 'གནས', 'ཡུལ', 'མོལ']),
  གཟིགས: new Set(['མོ', 'སྐོར', 'ཚུལ', 'རྟོག', 'ཞིབ', 'སྟངས']),
  གསུང: new Set(['བཤད', 'ཆོས', 'རབ', 'སྐད', 'མོལ', 'འབུམ', 'གླེང']),
  གཟིམ: new Set(['ཤག', 'ཁང', 'ཁྲི', 'ཆུང', 'མལ']),
  མཁྱེན: new Set(['རབ', 'བརྩེ', 'ལྡན']),
  གནང: new Set(['སྦྱིན']),
};
