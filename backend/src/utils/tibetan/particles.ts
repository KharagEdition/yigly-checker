/**
 * Tibetan particle agreement, by rule.
 *
 * Each grammatical particle has several forms, and the right one depends on the final letter of the
 * syllable before it. These rules are the same ones the reviewed benchmark data uses.
 *
 * The rules are used to RECOGNISE and EXPLAIN what the model changed. They never rewrite text on their
 * own: Tibetan has words that look like particles (ཡི་གེ "letter", ཤིན་ཏུ "very", ཞིང་ཁ "field"), so a
 * rule that rewrote text unasked would corrupt correct writing.
 */

import { finalClass, isOpen, tokenize, type FinalClass, type Token } from './syllables';
import {
  AFTER_IMPERATIVE_GYIS, AFTER_RU_WORD, BEFORE_LO, BEFORE_RU_WORD, FINAL_CLOSERS, FINAL_LOOKALIKE_WORDS, FINAL_YA_PHA_GA_WORDS, GENITIVE_SHAPED_WORDS,
  GI_DEMONSTRATIVE_STARTS, IMPERFECTIVE_AUX, LOST_SA_WORDS, NEGATION_BEFORE_AUX, NUMBER_CLOSERS, QUESTION_BEFORE_AUX, WORD_CLOSERS, YANG_NAME_CHEN_NOT_BEFORE,
  YANG_WORD_SECONDS, YANG_WORD_SECONDS_AFTER_NON_VERB, isMainVerb, isPredicate,
} from './rules/particle-lexicon';

export type ParticleKind = 'genitive' | 'ergative' | 'ladon' | 'concessive' | 'connective' | 'statement' | 'question';

export interface ParticleIssue {
  /** UTF-16 span (in the checked text) of the particle as written, including a joining tsheg when joined. */
  start: number;
  end: number;
  found: string;
  suggest: string;
  kind: ParticleKind;
  subtype: string;
  /**
   * Ambiguous with an ordinary word (ཞིང་ཁ "field", ཤིང་ "wood", བུ་མོ "girl"). Such an issue may be used to
   * DESCRIBE a change a model made, but is never applied automatically.
   */
  risky: boolean;
  /** Syllable the particle belongs to, and its final-letter class. */
  anchor: string;
  cls: FinalClass;
  /**
   * What the span covers. 'particle' (default): the particle, replaced by the right form. 'word': the
   * syllable BEFORE the particle, which lost its final ས (རྣམ་ཀྱི → རྣམས་ཀྱི); the particle itself was right.
   */
  target?: 'particle' | 'word';
}

interface ParticleSpec {
  forms: string[];
  /** Form written joined to an open syllable (པ + འི = པའི), or null when the particle stays separate. */
  joined: string | null;
  name: string;
  /** Correct separate form after a syllable ending in this letter (null when the letter is not covered). */
  pick: (c: FinalClass) => string | null;
  /** Separate form used after an open syllable when `joined` is null. */
  openForm?: string;
}

const inSet = (set: string, c: FinalClass): boolean => set.includes(c);

const PARTICLES: Record<'genitive' | 'ergative' | 'ladon' | 'concessive' | 'connective', ParticleSpec> = {
  genitive: { forms: ['གི', 'ཀྱི', 'གྱི', 'ཡི'], joined: 'འི', name: 'genitive particle', pick: (c) => (inSet('གང', c) ? 'གི' : inSet('དབས', c) ? 'ཀྱི' : inSet('ནམརལ', c) ? 'གྱི' : null) },
  ergative: { forms: ['གིས', 'ཀྱིས', 'གྱིས', 'ཡིས'], joined: 'ས', name: 'ergative particle', pick: (c) => (inSet('གང', c) ? 'གིས' : inSet('དབས', c) ? 'ཀྱིས' : inSet('ནམརལ', c) ? 'གྱིས' : null) },
  ladon: { forms: ['ཏུ', 'དུ', 'སུ', 'རུ'], joined: 'ར', name: 'la-don', pick: (c) => (inSet('གབ', c) ? 'ཏུ' : inSet('དངནམརལ', c) ? 'དུ' : c === 'ས' ? 'སུ' : null) },
  concessive: { forms: ['ཀྱང', 'ཡང', 'འང'], joined: null, name: 'concessive particle', openForm: 'ཡང', pick: (c) => (inSet('གདབས', c) ? 'ཀྱང' : inSet('ངནམརལ', c) ? 'ཡང' : null) },
  connective: { forms: ['ཅིང', 'ཞིང', 'ཤིང'], joined: null, name: 'connective', openForm: 'ཞིང', pick: (c) => (inSet('གདབ', c) ? 'ཅིང' : inSet('ངནམརལ', c) ? 'ཞིང' : c === 'ས' ? 'ཤིང' : null) },
};

/** Sentence-final statement / question particle, by the final letter of the verb before it. */
const FINAL_PARTICLE: Record<'statement' | 'question', Record<FinalClass, string>> = {
  statement: { ག: 'གོ', ང: 'ངོ', ད: 'དོ', ན: 'ནོ', བ: 'བོ', མ: 'མོ', ར: 'རོ', ལ: 'ལོ', ས: 'སོ', འ: 'ཝོ', V: 'འོ' },
  question: { ག: 'གམ', ང: 'ངམ', ད: 'དམ', ན: 'ནམ', བ: 'བམ', མ: 'མམ', ར: 'རམ', ལ: 'ལམ', ས: 'སམ', འ: 'འམ', V: 'འམ' },
};
const FINAL_FORMS: Record<'statement' | 'question', Set<string>> = {
  statement: new Set(['གོ', 'ངོ', 'དོ', 'ནོ', 'བོ', 'མོ', 'རོ', 'ལོ', 'སོ', 'ཝོ', 'འོ', 'ཏོ']),
  question: new Set(['གམ', 'ངམ', 'དམ', 'ནམ', 'བམ', 'མམ', 'རམ', 'ལམ', 'སམ', 'འམ', 'ཏམ']),
};
const FINAL_NAMES: Record<'statement' | 'question', string> = { statement: 'sentence-final particle', question: 'question particle' };

/** Every separate particle form, for recognising "this edit only swapped one particle for another". */
export const ALL_PARTICLE_FORMS: ReadonlySet<string> = new Set(Object.values(PARTICLES).flatMap((p) => p.forms));

/**
 * Syllables whose form follows the word before them: particles, nominalizers (པ/བ, པོ/བོ and their joined
 * forms), connectives (ཏེ/སྟེ/དེ) and sentence-final particles. When the word changes, these change with it
 * (བཤད་དོ → གསུངས་སོ), so the two belong to one correction.
 */
export const DEPENDENT_FORMS: ReadonlySet<string> = new Set([
  ...ALL_PARTICLE_FORMS,
  'པ', 'བ', 'པོ', 'བོ', 'པའི', 'བའི', 'པར', 'བར', 'པས', 'བས', 'ཏེ', 'སྟེ', 'དེ',
  ...FINAL_FORMS.statement,
  ...FINAL_FORMS.question,
]);

/** Auxiliary verbs after which གི / ཀྱི is the imperfective marker, not a genitive ("འགྲོ་གི་ཡོད"). */
const AUX = new Set(['ཡོད', 'རེད', 'ཡིན', 'མེད', 'འདུག', 'མིན', 'མ', 'མི']); // གི་མ་རེད, གི་མི་འདུག
/** A misspelled auxiliary still starts like one (ཡིནས, ཡོདད): གི before it is the imperfective, not a genitive. */
const AUX_STEMS = ['ཡོད', 'རེད', 'ཡིན', 'མེད', 'འདུག'];
const isAux = (syl: string): boolean => AUX.has(syl) || AUX_STEMS.some((a) => syl.startsWith(a));

/**
 * ལམ "road" ends a sentence far more often than a wrong question particle does, so a final ལམ is never
 * read as a (wrong) particle.
 */
const FINAL_LOOKALIKE_FORMS = new Set(['ལམ']);
/**
 * … except straight after "to be" or a modal verb, where no noun in ལམ / མོ / བོ starts: ཡིན་ལམ། is a wrong ཡིན་ནམ།,
 * ཐུབ་ལམ། a wrong ཐུབ་བམ།, ཡོད་བོ། a wrong ཡོད་དོ། (injection test on published text, 2026-12-04). Verbs of motion and
 * doing are not here: འགྲོ་ལམ "path", འབྲེལ་ལམ "connection" are nouns.
 */
const COPULA_OR_MODAL = new Set(['ཡིན', 'ཡོད', 'རེད', 'འདུག', 'མེད', 'མིན', 'ལགས', 'ཐུབ', 'དགོས', 'ཆོག', 'ནུས']);
/** ལོ "year" / hearsay ལོ, and whole words whose last syllable looks like a sentence-final particle (ཧ་གོ, འཁོར་ལོ). */
const isFinalLookalike = (prev: string, tok: string): boolean =>
  (FINAL_LOOKALIKE_FORMS.has(tok) && !COPULA_OR_MODAL.has(prev)) || (tok === 'ལོ' && (BEFORE_LO.has(prev) || NUMBER_CLOSERS.has(prev))) || FINAL_LOOKALIKE_WORDS.has(`${prev}་${tok}`);

/** Last syllable of a personal pronoun (ཁོ, ཁོ་མོ, མོ, ང; with ཚོ after one of them). */
const PRONOUN_LAST = new Set(['ཁོ', 'མོ', 'ང']);

/** The linker after a verb (ཟ་གི, བྱེད་ཀྱི, ཉལ་གྱི), spelled like the genitive. */
const CONNECTOR_FORMS = new Set(['གི', 'ཀྱི', 'གྱི']);

/** Final-particle forms that are also very common word endings (པོ་ བོ་ མོ་: ཆེན་པོ, བུ་མོ). */
const NOUN_ENDINGS = new Set(['མོ', 'བོ', 'བམ', 'མམ']);

/**
 * Words that kept the old "da-drag" ending (a silent ད after ན / ར / ལ), so the particle after them takes
 * the form it takes after ད-like finals: ཀུན་ཏུ "always", not ཀུན་དུ. Modern writing keeps this only in fixed
 * words: the reviewed benchmark data treats ཕྱིན་ཅིང as wrong (ཕྱིན་ཞིང), so the list stays this short.
 * Classical forms after ར (གྱུར་ཏོ) are accepted separately below.
 */
const DA_DRAG_WORDS = new Set(['ཀུན']);
/** The first syllable of a Chinese place name that ends in ཅིང (པེ་ཅིང, ནན་ཅིང, ཏུང་ཅིང). */
const CING_PLACE_STARTS = new Set(['པེ', 'ནན', 'ཏུང']);
const DA_DRAG_FORMS = new Set(['ཏུ', 'ཀྱང', 'ཅིང', 'ཏེ', 'ཅེས', 'ཅིག', 'ཏོ', 'ཏམ']);
const isDaDragForm = (prev: string, tok: string): boolean => DA_DRAG_WORDS.has(prev) && DA_DRAG_FORMS.has(tok);
/**
 * ཤིན་ཏུ "very" and ཀུན་ཏུ "always" are fixed words: whatever la-don is written after ཤིན / ཀུན, the right one is ཏུ
 * (ཤིན་དུ, ཤིན་རུ → ཤིན་ཏུ). Found by the injection test on published text (2026-12-04): ཤིན་རུ was "fixed" to ཤིན་དུ,
 * a form the 1,894 corpus files never use (ཤིན་ཏུ: 665 times). ཀུན་དུ is also written, so it is left alone.
 */
const TU_WORDS = new Set(['ཤིན', 'ཀུན']);

/** What stands around one particle-shaped syllable. */
interface Around {
  kind: ParticleKind;
  prev: string;
  tok: string;
  /** Next syllables in the same tsheg-linked run (null at a shad, a space or the end). */
  next: string | null;
  next2: string | null;
  /** Syllable before `prev`, tsheg-linked (null at the start of a run). */
  before2: string | null;
  /** The particle ends its clause (shad, space or end of text follows; a tsheg before the shad counts). */
  atEnd: boolean;
  /** `next` ends the clause. */
  nextAtEnd: boolean;
}

/** Separate genitive / ergative forms: a second case particle right after one of these is a doubling, not an agreement error. */
const DOUBLED_CASE_FORMS = new Set(['གི', 'ཀྱི', 'གྱི', 'ཡི', 'གིས', 'ཀྱིས', 'གྱིས', 'ཡིས']);

/**
 * Words that look like a particle but are not. The word lists are in rules/particle-lexicon.ts; each test
 * here says WHY the general agreement rule does not apply.
 */
function isLexicalException({ kind, prev, tok, next, next2, before2, atEnd, nextAtEnd }: Around): boolean {
  if (isDaDragForm(prev, tok)) return true; // ཀུན་ཏུ always
  // ཡི is itself a particle form, never a word that takes one: ཡི་གི is a misspelled ཡི་གེ, not "ཡིའི".
  if (prev === 'ཡི') return true;
  // A syllable that already carries a joined genitive (ངའི, ཁོའི) takes no second particle: ངའི་གི is a doubled
  // genitive, not "add འི again" (which wrote ངའིའི). The sentence rules (NEW-NUM-08 / NEW-SENT-01) remove the extra one.
  if (prev.endsWith('འི')) return true;
  // Nor does a separate genitive / ergative take a second one (ཁོང་གི་གི is a doubled particle, not "གིའི").
  if ((kind === 'genitive' || kind === 'ergative') && DOUBLED_CASE_FORMS.has(prev)) return true;
  // The same for a doubled concessive / la-don (བྱས་ཀྱང་ཀྱང, ཐོག་ཏུ་ཏུ): NEW-SENT-01 removes the second one; rewriting it
  // (ཀྱང་ཡང, ཏུ་ཏུར) would hide the doubling (found by the rule-case drafts, 2026-11-30).
  if ((kind === 'concessive' || kind === 'ladon') && prev === tok) return true;
  if (kind === 'genitive') {
    // WHY: the syllable starts a word (ཡི་གེ letter, also misspelled ཡི་གི; ཡི་རང rejoice; གི་གུ the vowel sign; གྱི་ལིང horse; ཀྱི་ཧུད alas).
    if (tok === 'ཡི' && next !== null && (next.startsWith('གེ') || next === 'གི')) return true;
    if (next !== null && GENITIVE_SHAPED_WORDS.has(`${tok}་${next}`)) return true;
    // WHY: ཡ་གི "up there", ཕ་གི "over there", ག་གི "which", མ་གི "down there" are words; their གི is not a genitive.
    // A longer word that ends in the same syllable still takes the joined genitive (ཨ་མ་གི → ཨ་མའི).
    if (tok === 'གི' && GI_DEMONSTRATIVE_STARTS.has(prev)) {
      if (prev === 'མ' ? before2 === null || WORD_CLOSERS.has(before2) : before2 === null || !FINAL_YA_PHA_GA_WORDS.has(`${before2}་${prev}`)) return true;
    }
    if (prev === 'ང' && before2 === 'ག') return true; // ཀ་ཁ་ག་ང་གི the alphabet: ང is the letter's name
  }
  if (kind === 'ergative') {
    // WHY: གྱིས is also the imperative "do!". It ends its clause (བྱེད་པ་གྱིས།), or is followed by an imperative
    // particle (བྱ་བ་གྱིས་ཤིག) or a clause-final དང / ཨང. An ergative is never followed by these: the indefinite
    // ཞིག stands BEFORE the case particle (མི་ཞིག་གིས). དང / ཨང also start words (དང་པོ, ཨང་གྲངས), so they count
    // only when they end the clause.
    // Only གྱིས itself can be that imperative, and after an open syllable a misspelt imperative (དགེ་བ་གིས།) would be
    // "fixed" to a joined ས (དགེ་བས།). A wrong ཀྱིས / གིས after a closed syllable before a shad is the ergative
    // (ཚུལ་ཀྱིས། → ཚུལ་གྱིས།, ཁ་སང་ཀྱིས། → གིས; injection test on published text, 2026-12-04).
    if (atEnd && (tok === 'གྱིས' || isOpen(finalClass(prev) ?? 'འ'))) return true;
    if (next !== null && AFTER_IMPERATIVE_GYIS.has(next) && (nextAtEnd || (next !== 'དང' && next !== 'ཨང'))) return true;
  }
  if (kind === 'ladon') {
    if (tok === 'ཏུ' && prev === 'ཤིན') return true; // ཤིན་ཏུ very
    if (tok === 'སུ' && next !== null && ['ཡིན', 'ཡོད', 'རེད', 'ཡང', 'ཀྱང', 'ཞིག', 'གིས', 'གྱིས', 'ཀྱིས', 'ལ', 'ལའང', 'ལས', 'ཡོང', 'འདུག', 'མ', 'མི', 'ཆ'].includes(next)) return true; // སུ who
    if (tok === 'དུ' && next !== null && ['བ', 'མ'].includes(next)) return true; // དུ་བ smoke, དུ་མ many
    // WHY: རུ is also "horn" and "wing, division": གཡག་རུ yak horn, དབུས་རུ, རུ་ཁག team, རུ་སྦལ turtle.
    if (tok === 'རུ' && (BEFORE_RU_WORD.has(prev) || (next !== null && AFTER_RU_WORD.has(next)))) return true;
  }
  // པེ་ཅིང Beijing, ནན་ཅིང Nanjing, ཏུང་ཅིང Tokyo: Chinese place names, not a connective (real-text sweep, 2026-12-03)
  if (kind === 'connective' && tok === 'ཅིང' && CING_PLACE_STARTS.has(prev)) return true;
  if (kind === 'concessive') {
    if (prev === 'འོན') return true; // འོན་ཀྱང however
    if (tok === 'ཡང') {
      if (prev === 'ཆག' || prev === 'ཞེས' || next === 'ཙམ' || next === 'པོ') return true; // ཆག་ཡང discount, ཞེས་ཡང 'also', ཡང་ཙམ lightly, ཡང་པོ light
      // A name: ཡང་ཆེན. Not ཡང་ཆེན་པོ / ཡང་ཆེན་མོ ("also big").
      if (next === 'ཆེན' && !(next2 !== null && YANG_NAME_CHEN_NOT_BEFORE.has(next2))) return true;
      // WHY: ཡང starts the word (ཡང་བསྐྱར again, ཡང་རྩེ peak, ཡང་མེས great-grandfather, ཡང་འཛོམས a name): it is not
      // the concessive, so it does not change with the letter before it.
      if (next !== null && YANG_WORD_SECONDS.has(next)) return true;
      // WHY: ཡང་སྲིད "reincarnation" is a noun, but verb + ཀྱང་སྲིད is "may well": only after a non-verb.
      if (next !== null && YANG_WORD_SECONDS_AFTER_NON_VERB.has(next) && !isPredicate(prev)) return true;
    }
  }
  if (kind === 'connective' && (tok === 'ཤིང' || tok === 'ཞིང')) {
    if (next !== null && ['ཁ', 'ཏོག', 'པ', 'ཁང', 'ལས', 'ཚལ', 'སྡོང', 'རྟ', 'ཁམས', 'མཁན', 'གཞི'].includes(next)) return true; // ཞིང་ཁ field, ཤིང་ཏོག fruit
    if (['ལྗོན', 'ལྕུག', 'ཤིང'].includes(prev)) return true; // ལྗོན་ཤིང tree
  }
  return false;
}

/**
 * Is the particle followed by an auxiliary, as the imperfective connector is (འགྲོ་གི་ཡོད, བྱེད་ཀྱི་མི་འདུག,
 * ཡོང་གི་མ་རེད, འགྲོ་གི་ཨེ་ཡོད)?
 */
function auxFollows(next: string | null, next2: string | null): boolean {
  if (next === null) return false;
  if (IMPERFECTIVE_AUX.has(next)) return true;
  if (next2 === null) return false;
  return (NEGATION_BEFORE_AUX[next]?.has(next2) ?? false) || (QUESTION_BEFORE_AUX.has(next) && IMPERFECTIVE_AUX.has(next2));
}

/** ཁོ་འགྲོ་གིས་ཡོད: the form the connector takes after this syllable (open syllables take གི, never a joined འི). */
const connectorAfter = (c: FinalClass): string | null => (isOpen(c) ? 'གི' : PARTICLES.genitive.pick(c));
const ERGATIVE_AS_CONNECTOR = new Set(['གིས', 'ཀྱིས', 'གྱིས']);

/** Correct form after a syllable of class `c`, and whether it is written joined to that syllable. */
function correctParticle(kind: keyof typeof PARTICLES, c: FinalClass): { form: string; joined: boolean } | null {
  const spec = PARTICLES[kind];
  if (isOpen(c)) {
    if (spec.joined) return { form: spec.joined, joined: true };
    return spec.openForm ? { form: spec.openForm, joined: false } : null;
  }
  const form = spec.pick(c);
  return form ? { form, joined: false } : null;
}

/** Find particle-agreement mistakes in `text`. Offsets index `text`. */
export function detectParticleErrors(text: string): ParticleIssue[] {
  const toks: Token[] = tokenize(text);
  const issues: ParticleIssue[] = [];
  for (let i = 0; i < toks.length; i++) {
    const tk = toks[i];
    if (tk.kind !== 'syl') continue;
    const sep = toks[i - 1];
    const prev = toks[i - 2];
    if (!(sep?.kind === 'tsheg' && prev?.kind === 'syl')) continue;
    const next = toks[i + 1];
    const next2 = toks[i + 2];
    const cls = finalClass(prev.t);
    if (!cls) continue;
    const nextSyl = next?.kind === 'tsheg' && next2?.kind === 'syl' ? next2.t : null;
    // a tsheg before the shad (གྱིས་།, སོང་།) still ends the clause
    const endsAt = (k: number): boolean => { const a = toks[k]; const b = toks[k + 1]; return !a || a.kind === 'shad' || a.kind === 'space' || (a.kind === 'tsheg' && (!b || b.kind === 'shad' || b.kind === 'space')); };
    const atEnd = endsAt(i + 1);
    const before2 = toks[i - 3]?.kind === 'tsheg' && toks[i - 4]?.kind === 'syl' ? toks[i - 4].t : null;
    const next2Syl = nextSyl !== null && toks[i + 3]?.kind === 'tsheg' && toks[i + 4]?.kind === 'syl' ? toks[i + 4].t : null;
    const nextAtEnd = nextSyl !== null && endsAt(i + 3);
    // NEW-PART-20. WHY: རྣམ, ཕྱོག, སེམ never stand before a particle; with their ས they are among the most common
    // words. When the particle is the form that is right after ས, it is the word that is misspelled.
    const lostSa = !prev.t.endsWith('ས') && LOST_SA_WORDS.has(`${prev.t}ས`);
    const wordFix = (kind: ParticleKind): ParticleIssue => ({ start: prev.s, end: prev.e, found: prev.t, suggest: `${prev.t}ས`, kind, subtype: 'spelling', risky: false, anchor: prev.t, cls, target: 'word' });

    for (const [kind, spec] of Object.entries(PARTICLES) as Array<[keyof typeof PARTICLES, ParticleSpec]>) {
      if (!spec.forms.includes(tk.t)) continue;
      const fixedTu = kind === 'ladon' && TU_WORDS.has(prev.t);
      const want = fixedTu ? { form: 'ཏུ', joined: false } : correctParticle(kind, cls);
      if (fixedTu && prev.t === 'ཀུན' && tk.t === 'དུ') break;
      if (lostSa && tk.t === spec.pick('ས') && !(want && !want.joined && want.form === tk.t)) {
        issues.push(wordFix(kind));
        break;
      }
      // NEW-VERB-12. WHY: an ergative cannot stand between a verb and its auxiliary; verb + གིས + ཡོད is the
      // imperfective connector གི with a stray ས (འགྲོ་གིས་ཡོད → འགྲོ་གི་ཡོད, not the joined ergative འགྲོས་ཡོད).
      // Only after a main verb: a noun + ergative + ཡིན / རེད is real ("it was the lama": བླ་མས་རེད).
      if (kind === 'ergative' && ERGATIVE_AS_CONNECTOR.has(tk.t) && isMainVerb(prev.t) && auxFollows(nextSyl, next2Syl)) {
        const connector = connectorAfter(cls);
        if (connector) issues.push({ start: tk.s, end: tk.e, found: tk.t, suggest: connector, kind, subtype: 'verb_connective', risky: false, anchor: prev.t, cls });
        break;
      }
      if (!want || isLexicalException({ kind, prev: prev.t, tok: tk.t, next: nextSyl, next2: next2Syl, before2, atEnd, nextAtEnd })) break;
      if (want.joined) {
        // WHY: after a verb, གི before an auxiliary (also a negated or questioned one) or at the very end of a
        // sentence is the imperfective marker (འགྲོ་གི་མི་འདུག, spoken ང་འགྲོ་གི།): a genitive cannot end a sentence.
        // A main verb + གི + སོང / བྱུང is the linker in the wrong place (VERB-AUX-01 offers the past stem: ཟ་གི་སོང →
        // བཟས་སོང / ཟོས་སོང), not a genitive: joining it (ཟའི་སོང) made it worse (reviewer 2026-12-02).
        const linkerBeforePast = kind === 'genitive' && CONNECTOR_FORMS.has(tk.t) && isMainVerb(prev.t) && (nextSyl === 'སོང' || nextSyl === 'བྱུང');
        const imperfective = linkerBeforePast || (kind === 'genitive' && tk.t === 'གི' && isPredicate(prev.t) && (atEnd || auxFollows(nextSyl, next2Syl)));
        if (imperfective) break;
        // མི / མ after the particle is the negation of "verb + གི + མི་འདུག" only after a verb; after a noun it is the
        // noun མི "person" (ས་ཁུལ་དེ་གྱི་མི་ཚོ → དེའི་མི་ཚོ, found by the rule-case drafts, 2026-11-30)
        const negationAux = nextSyl === 'མི' || nextSyl === 'མ';
        const accepted = (kind === 'genitive' && (tk.t === 'ཡི' || (nextSyl !== null && isAux(nextSyl) && (!negationAux || isPredicate(prev.t))))) || (kind === 'ergative' && tk.t === 'ཡིས') || (kind === 'ladon' && tk.t === 'རུ');
        if (accepted) break;
        // A suffix འ is dropped when the particle joins: དགའ + འི = དགའི, མཐའ + ར = མཐར (never དགའའི, མཐའར).
        const start = cls === 'འ' ? prev.e - 1 : sep.s;
        // WHY: ང་ལ is easier to say than ངར (reviewer 2026-12-05): after ང the la-don is the separate ལ
        if (kind === 'ladon' && prev.t === 'ང' && cls !== 'འ') {
          issues.push({ start, end: tk.e, found: text.slice(start, tk.e), suggest: '་ལ', kind, subtype: `${kind}_allomorph`, risky: tk.t === 'སུ', anchor: prev.t, cls });
          break;
        }
        issues.push({ start, end: tk.e, found: text.slice(start, tk.e), suggest: want.form, kind, subtype: `${kind}_allomorph`, risky: kind === 'ladon' && tk.t === 'སུ', anchor: prev.t, cls });
      } else if (tk.t !== want.form && !(kind === 'concessive' && isOpen(cls) && tk.t === 'འང')) {
        issues.push({ start: tk.s, end: tk.e, found: tk.t, suggest: want.form, kind, subtype: `${kind}_allomorph`, risky: (kind === 'connective' && tk.t !== 'ཅིང') || (kind === 'ladon' && tk.t === 'སུ' && prev.t !== 'ཤིན'), anchor: prev.t, cls }); // སུ is usually "who"
      }
      break;
    }

    // sentence-final particles: only when the particle ends the sentence
    const sentenceEnd = !next || next.kind === 'shad' || next.kind === 'space' || (next.kind === 'tsheg' && (next2?.kind === 'shad' || !next2));
    if (!sentenceEnd) continue;
    for (const kind of ['statement', 'question'] as const) {
      if (!FINAL_FORMS[kind].has(tk.t) || isFinalLookalike(prev.t, tk.t)) continue;
      const want = FINAL_PARTICLE[kind][cls];
      // ལེག་སོ, བཞུག་སམ: the particle is right for ལེགས / བཞུགས; the word lost its ས (NEW-PART-20).
      if (lostSa && tk.t === FINAL_PARTICLE[kind]['ས'] && tk.t !== want && isPredicate(`${prev.t}ས`)) {
        issues.push(wordFix(kind));
        continue;
      }
      // NEW-GUARD-01. WHY: a statement / question particle closes a clause, so it follows a verb, an auxiliary
      // or an adjective stem (ཡིན་ནོ, བྱས་སོ, ལེགས་སོ), or the nominaliser པ / བ of a verb (བྱེད་པ་འོ). After anything
      // else the last syllable belongs to a noun (ཀྲུང་གོ China, ཡི་དམ, བུ་རམ, མི་རོ, ཁྱི་སོ, ཞལ་ངོ): not touched.
      // …པས་སོ། "because …": after verb + པས / བས the particle is always སོ (ཡིན་པས་ངོ། → ཡིན་པས་སོ།)
      const afterPredicate = isPredicate(prev.t) || FINAL_CLOSERS.has(prev.t) || ((prev.t === 'པ' || prev.t === 'བ' || prev.t === 'པས' || prev.t === 'བས') && before2 !== null && isPredicate(before2));
      if (!afterPredicate) continue;
      const accepted = isOpen(cls) && (tk.t === 'འོ' || tk.t === 'ཝོ' || tk.t === 'འམ');
      const classicalTo = (cls === 'ར' && tk.t === 'ཏོ') || isDaDragForm(prev.t, tk.t); // classical "གྱུར་ཏོ"
      if (tk.t !== want && !accepted && !classicalTo) {
        // Risky only when the syllable AS WRITTEN is a common word ending (ཆེན་པོ, བུ་མོ): then it may be part of a noun.
        // The form we would write does not matter: after a verb, བབ་དོ is surely the particle and བབ་བོ its right form
        // (reviewer round 2, 2026-11-30: ཆར་པ་བབ་དོ was left unfixed because བོ is also a word ending).
        // A separate འོ (བཏབ་འོ) stays with CASE-11 (rules/case.ts), which owns that pattern.
        // Right after a main verb the syllable is the particle, not a noun ending (འབབ་མོ → འབབ་བོ, ཟོས་བམ → ཟོས་སམ;
        // reviewer 2026-12-02); nouns built on a verb stem (སློབ་མོ "female student") are in FINAL_LOOKALIKE_WORDS.
        const nounEnding = NOUN_ENDINGS.has(tk.t) && !isMainVerb(prev.t) && !COPULA_OR_MODAL.has(prev.t);
        issues.push({ start: tk.s, end: tk.e, found: tk.t, suggest: want, kind, subtype: 'final_particle', risky: nounEnding || (tk.t === 'འོ' && NOUN_ENDINGS.has(want)), anchor: prev.t, cls });
      }
    }
  }
  return issues;
}

/** A plain-English reason for a particle correction. */
export function explainParticle(issue: ParticleIssue): string {
  const where = isOpen(issue.cls) ? 'a syllable ending in a vowel (or འ)' : `a final ${issue.cls}`;
  const wrong = issue.found.replace(/་/g, '');
  if (issue.target === 'word') {
    return `${issue.suggest} is spelled with a final ས; the particle after it is already the right one for a final ས.`;
  }
  if (issue.subtype === 'verb_connective') {
    return `Between a verb and its auxiliary the connector is ${issue.suggest}, not the ergative ${wrong}.`;
  }
  if (issue.subtype === 'final_particle') {
    return `After ${where} the ${FINAL_NAMES[issue.kind as 'statement' | 'question']} is ${issue.suggest}, not ${wrong}.`;
  }
  const spec = PARTICLES[issue.kind as keyof typeof PARTICLES];
  if (issue.kind === 'ladon' && issue.suggest === '་ལ') {
    return `After ང the la-don is ལ: ང་ལ, not ${wrong}. (ངར is also correct, but ང་ལ is easier to say.)`;
  }
  if (isOpen(issue.cls) && spec.joined) {
    // same wording as the reviewed data: "the genitive is འི joined to the syllable (ཁོའི), not a separate ཀྱི"
    const short = spec.name.replace(' particle', '');
    const stem = issue.cls === 'འ' ? issue.anchor.replace(/འ$/, '') : issue.anchor;
    const base = `After ${where} the ${short} is ${issue.suggest} joined to the syllable (${stem}${issue.suggest}), not a separate ${wrong.replace(/^འ/, '')}.`;
    // After a person (ཁོ་མོར, ང་ཚོར) a separate ལ is also correct: ར is the default, ལ the other option
    // (reviewer 2026-12-03, which reverses the 2026-12-02 choice of ལ).
    return issue.kind === 'ladon' && (PRONOUN_LAST.has(issue.anchor) || issue.anchor === 'ཚོ') ? `${base} After a person, a separate ལ is also correct.` : base;
  }
  return `After ${where} the ${spec.name} is ${issue.suggest}, not ${wrong}.`;
}
