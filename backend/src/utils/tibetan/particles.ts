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
 * ལོ at a sentence end is "year" after a year word (རྟ་ལོ, ད་ལོ, ཕྱི་ལོ) and the hearsay ལོ after an auxiliary
 * (ཡིན་ལོ "they say it is"). After anything else a wrong ལོ is still corrected (གྱུར་ལོ → གྱུར་རོ).
 */
const BEFORE_LO = new Set([
  'བྱི', 'གླང', 'སྟག', 'ཡོས', 'འབྲུག', 'སྦྲུལ', 'རྟ', 'ལུག', 'སྤྲེལ', 'བྱ', 'ཁྱི', 'ཕག', // the twelve year animals
  'ད', 'ན', 'སང', 'ཕྱི', 'གནམ', 'དགུང', 'རང', 'འདས', 'རབ', // ད་ལོ this year, སང་ལོ next year, ཕྱི་ལོ, དགུང་ལོ age …
  'ཡིན', 'རེད', 'ཡོད', 'མེད', 'འདུག', 'མིན', 'ཟེར', // hearsay
]);
/** Whole words whose last syllable looks like a sentence-final particle: ཧ་གོ "understand", སོ་སོ "each". */
const FINAL_LOOKALIKE_WORDS: ReadonlyArray<readonly [string, string]> = [['ཧ', 'གོ'], ['སོ', 'སོ'], ['གོ', 'གོ']];
const isFinalLookalike = (prev: string, tok: string): boolean =>
  FINAL_LOOKALIKE_FORMS.has(tok) || (tok === 'ལོ' && BEFORE_LO.has(prev)) || FINAL_LOOKALIKE_WORDS.some(([a, b]) => a === prev && b === tok);

/** Final-particle forms that are also very common word endings (པོ་ བོ་ མོ་: ཆེན་པོ, བུ་མོ). */
const NOUN_ENDINGS = new Set(['མོ', 'བོ', 'བམ', 'མམ']);

/**
 * Words that kept the old "da-drag" ending (a silent ད after ན / ར / ལ), so the particle after them takes
 * the form it takes after ད-like finals: ཀུན་ཏུ "always", not ཀུན་དུ. Modern writing keeps this only in fixed
 * words: the reviewed benchmark data treats ཕྱིན་ཅིང as wrong (ཕྱིན་ཞིང), so the list stays this short.
 * Classical forms after ར (གྱུར་ཏོ) are accepted separately below.
 */
const DA_DRAG_WORDS = new Set(['ཀུན']);
const DA_DRAG_FORMS = new Set(['ཏུ', 'ཀྱང', 'ཅིང', 'ཏེ', 'ཅེས', 'ཅིག', 'ཏོ', 'ཏམ']);
const isDaDragForm = (prev: string, tok: string): boolean => DA_DRAG_WORDS.has(prev) && DA_DRAG_FORMS.has(tok);

/** Syllables that follow ཡི in a word (ཡི is then not a genitive): ཡི་གེ letter, ཡི་ཙི a little, ཡི་རང rejoice, ཡི་མུག despair, ཡི་དམ deity, ཡི་དྭགས hungry ghost, ཡི་ག appetite. */
const AFTER_YI = new Set(['ཙི', 'རང', 'མུག', 'དམ', 'དྭགས', 'ག']);
/** Second syllables of personal names that start with ཡང (ཡང་ཆེན, ཡང་འཛོམས, ཡང་སྐྱིད): ཡང is then not "also". */
const YANG_NAMES = new Set(['ཆེན', 'འཛོམས', 'སྐྱིད']);

/** Words that look like a particle but are not. Kept small on purpose (see the file comment). */
function isLexicalException(kind: ParticleKind, prev: string, tok: string, next: string | null, atEnd: boolean, before2: string | null = null, next2: string | null = null): boolean {
  if (isDaDragForm(prev, tok)) return true; // ཀུན་ཏུ always
  // ཡི is itself a particle form, never a word that takes one: ཡི་གི is a misspelled ཡི་གེ, not "ཡིའི".
  if (prev === 'ཡི') return true;
  if (kind === 'genitive' && tok === 'ཡི' && next !== null && (next.startsWith('གེ') || next === 'གི' || AFTER_YI.has(next))) return true; // ཡི་གེ letter (also misspelled ཡི་གི), ཡི་རང rejoice …
  // A name: ཡང་ཆེན, ཡང་འཛོམས. Not ཡང་ཆེན་པོ / ཡང་ཆེན་མོ ("also big").
  if (kind === 'concessive' && tok === 'ཡང' && next !== null && YANG_NAMES.has(next) && !(next === 'ཆེན' && (next2 === 'པོ' || next2 === 'མོ'))) return true;
  if (kind === 'genitive' && prev === 'ང' && before2 === 'ག') return true; // ཀ་ཁ་ག་ང་གི the alphabet: ང is the letter's name
  if (kind === 'ergative' && atEnd) return true; // བྱེད་པ་གྱིས། imperative
  if (kind === 'ladon') {
    if (tok === 'ཏུ' && prev === 'ཤིན') return true; // ཤིན་ཏུ very
    if (tok === 'སུ' && next !== null && ['ཡིན', 'ཡོད', 'རེད', 'ཡང', 'ཀྱང', 'ཞིག', 'གིས', 'གྱིས', 'ཀྱིས', 'ལ', 'ལའང', 'ལས', 'ཡོང', 'འདུག', 'མ', 'མི', 'ཆ'].includes(next)) return true; // སུ who
    if (tok === 'དུ' && next !== null && ['བ', 'མ'].includes(next)) return true; // དུ་བ smoke, དུ་མ many
    if (tok === 'རུ' && next === 'ཁག') return true; // རུ་ཁག team
  }
  if (kind === 'concessive' && prev === 'འོན') return true; // འོན་ཀྱང however
  if (kind === 'concessive' && tok === 'ཡང' && (prev === 'ཆག' || prev === 'ཞེས' || next === 'ཙམ' || next === 'པོ')) return true; // ཆག་ཡང discount, ཞེས་ཡང 'also', ཡང་ཙམ lightly, ཡང་པོ light
  if (kind === 'concessive' && tok === 'ཡང' && next !== null && ['བསྐྱར', 'ན', 'ཡང', 'དག', 'སྤེལ'].includes(next)) return true;
  if (kind === 'connective' && (tok === 'ཤིང' || tok === 'ཞིང')) {
    if (next !== null && ['ཁ', 'ཏོག', 'པ', 'ཁང', 'ལས', 'ཚལ', 'སྡོང', 'རྟ', 'ཁམས', 'མཁན', 'གཞི'].includes(next)) return true; // ཞིང་ཁ field, ཤིང་ཏོག fruit
    if (['ལྗོན', 'ལྕུག', 'ཤིང'].includes(prev)) return true; // ལྗོན་ཤིང tree
  }
  return false;
}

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
    const atEnd = !next || next.kind === 'shad' || next.kind === 'space';

    for (const [kind, spec] of Object.entries(PARTICLES) as Array<[keyof typeof PARTICLES, ParticleSpec]>) {
      if (!spec.forms.includes(tk.t)) continue;
      const want = correctParticle(kind, cls);
      const before2 = toks[i - 3]?.kind === 'tsheg' && toks[i - 4]?.kind === 'syl' ? toks[i - 4].t : null;
      const next2Syl = nextSyl !== null && toks[i + 3]?.kind === 'tsheg' && toks[i + 4]?.kind === 'syl' ? toks[i + 4].t : null;
      if (!want || isLexicalException(kind, prev.t, tk.t, nextSyl, atEnd, before2, next2Syl)) break;
      if (want.joined) {
        const accepted = (kind === 'genitive' && (tk.t === 'ཡི' || (nextSyl !== null && isAux(nextSyl)))) || (kind === 'ergative' && tk.t === 'ཡིས') || (kind === 'ladon' && tk.t === 'རུ');
        if (accepted) break;
        // A suffix འ is dropped when the particle joins: དགའ + འི = དགའི, མཐའ + ར = མཐར (never དགའའི, མཐའར).
        const start = cls === 'འ' ? prev.e - 1 : sep.s;
        issues.push({ start, end: tk.e, found: text.slice(start, tk.e), suggest: want.form, kind, subtype: `${kind}_allomorph`, risky: kind === 'ladon' && tk.t === 'སུ', anchor: prev.t, cls });
      } else if (tk.t !== want.form && !(kind === 'concessive' && isOpen(cls) && tk.t === 'འང')) {
        issues.push({ start: tk.s, end: tk.e, found: tk.t, suggest: want.form, kind, subtype: `${kind}_allomorph`, risky: (kind === 'connective' && tk.t !== 'ཅིང') || (kind === 'ladon' && tk.t === 'སུ'), anchor: prev.t, cls }); // སུ is usually "who"
      }
      break;
    }

    // sentence-final particles: only when the particle ends the sentence
    const sentenceEnd = !next || next.kind === 'shad' || next.kind === 'space' || (next.kind === 'tsheg' && (next2?.kind === 'shad' || !next2));
    if (!sentenceEnd) continue;
    for (const kind of ['statement', 'question'] as const) {
      if (!FINAL_FORMS[kind].has(tk.t) || isFinalLookalike(prev.t, tk.t)) continue;
      const want = FINAL_PARTICLE[kind][cls];
      const accepted = isOpen(cls) && (tk.t === 'འོ' || tk.t === 'ཝོ' || tk.t === 'འམ');
      const classicalTo = (cls === 'ར' && tk.t === 'ཏོ') || isDaDragForm(prev.t, tk.t); // classical "གྱུར་ཏོ"
      if (tk.t !== want && !accepted && !classicalTo) {
        issues.push({ start: tk.s, end: tk.e, found: tk.t, suggest: want, kind, subtype: 'final_particle', risky: NOUN_ENDINGS.has(tk.t) || NOUN_ENDINGS.has(want), anchor: prev.t, cls });
      }
    }
  }
  return issues;
}

/** A plain-English reason for a particle correction. */
export function explainParticle(issue: ParticleIssue): string {
  const where = isOpen(issue.cls) ? 'a syllable ending in a vowel (or འ)' : `a final ${issue.cls}`;
  const wrong = issue.found.replace(/་/g, '');
  if (issue.subtype === 'final_particle') {
    return `After ${where} the ${FINAL_NAMES[issue.kind as 'statement' | 'question']} is ${issue.suggest}, not ${wrong}.`;
  }
  const spec = PARTICLES[issue.kind as keyof typeof PARTICLES];
  if (isOpen(issue.cls) && spec.joined) {
    // same wording as the reviewed data: "the genitive is འི joined to the syllable (ཁོའི), not a separate ཀྱི"
    const short = spec.name.replace(' particle', '');
    const stem = issue.cls === 'འ' ? issue.anchor.replace(/འ$/, '') : issue.anchor;
    return `After ${where} the ${short} is ${issue.suggest} joined to the syllable (${stem}${issue.suggest}), not a separate ${wrong.replace(/^འ/, '')}.`;
  }
  return `After ${where} the ${spec.name} is ${issue.suggest}, not ${wrong}.`;
}
