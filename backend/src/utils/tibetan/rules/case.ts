/**
 * Case and particle rules decided by CONTEXT (catalogue section 5.1, docs/ai-models/TIBETAN-GRAMMAR-RULES.md).
 *
 * The legacy particle rules (../particles.ts) skip a particle whose wrong form is also a word (སུ "who",
 * ཞིང "field", ཤིང "wood"). The rules here look at the words around it and decide. They also add the
 * particles the legacy file does not know (ཏེ / སྟེ / དེ, ཅེས / ཞེས, ཅིག / ཞིག / ཤིག, པ / བ after a verb) and
 * the case mistakes that need a word list: an ergative on the subject of "go", no ergative on the doer
 * of a finished action, no la-don on a destination, ནས for "than".
 *
 * AUTO only where the context test is strict; everything that correct Tibetan can also look like is a FLAG.
 * Word lists: ./case-lexicon.ts. Verb facts: ../data/verbs.ts. Its transitive / volitional labels are not
 * yet reviewed, so every rule that reads them is a FLAG, with one exception the task brief asked for: the
 * first-person intentional past (see detectMissingErgative).
 */
import { VERBS, VERB_CLASS, type VerbEntry } from '../data/verbs';
import { finalClass, isOpen, type FinalClass } from '../syllables';
import type { RuleContext, RuleFinding, Syl, TibetanRule } from './types';
import * as LEX from './case-lexicon';
import { PAST_ONLY_STEMS } from '../data/past-stems';

// ───────────────────────────── small helpers ─────────────────────────────

const SEP_ERGATIVE = new Set(['གིས', 'ཀྱིས', 'གྱིས', 'ཡིས']);
const SEP_GENITIVE = new Set(['གི', 'ཀྱི', 'གྱི', 'ཡི']);
/** Syllables that mark a case or link phrases: a noun phrase ends before them. */
const CASE_PARTICLES = new Set([...SEP_ERGATIVE, ...SEP_GENITIVE, 'ལ', 'ན', 'ནས', 'ལས', 'དང', 'ནི', 'དུ', 'ཏུ', 'སུ', 'རུ', 'ཡང', 'ཀྱང', 'འང']);
const LADON_SEPARATE = new Set(['ལ', 'དུ', 'ཏུ', 'སུ', 'རུ', 'ན']);
const COPULAS = new Set(['ཡིན', 'རེད', 'མིན']);
const EXISTENTIALS = new Set(['ཡོད', 'མེད', 'འདུག']);
const STATEMENT_FINALS = new Set(['གོ', 'ངོ', 'དོ', 'ནོ', 'བོ', 'མོ', 'རོ', 'ལོ', 'སོ', 'འོ', 'ཏོ']);
const QUESTION_FORMS = new Set(['གམ', 'ངམ', 'དམ', 'ནམ', 'བམ', 'མམ', 'རམ', 'ལམ', 'སམ', 'འམ', 'ཏམ']);
const STATEMENT_BY_CLASS: Record<FinalClass, string> = { ག: 'གོ', ང: 'ངོ', ད: 'དོ', ན: 'ནོ', བ: 'བོ', མ: 'མོ', ར: 'རོ', ལ: 'ལོ', ས: 'སོ', འ: 'འོ', V: 'འོ' };
const QUESTION_BY_CLASS: Record<FinalClass, string> = { ག: 'གམ', ང: 'ངམ', ད: 'དམ', ན: 'ནམ', བ: 'བམ', མ: 'མམ', ར: 'རམ', ལ: 'ལམ', ས: 'སམ', འ: 'འམ', V: 'འམ' };

const inSet = (set: string, c: FinalClass): boolean => set.includes(c);
/** "a final ད" / "a syllable ending in a vowel (or འ)": the wording the legacy rules and the reviewed data use. */
const afterWhat = (c: FinalClass): string => (isOpen(c) ? 'a syllable ending in a vowel (or འ)' : `a final ${c}`);

/** La-don by final letter (CASE-03): the separate form, or null after an open syllable (joined ར). */
const ladonFor = (c: FinalClass): string | null => (isOpen(c) ? null : inSet('གབ', c) ? 'ཏུ' : c === 'ས' ? 'སུ' : 'དུ');
/** A syllable with the la-don joined: ལྷ་ས → སར, མཐའ → མཐར (the suffix འ is dropped, CASE-04). */
const joinR = (syllable: string): string => syllable.replace(/འ$/, '') + 'ར';
/** A syllable with the ergative joined: ཁོ → ཁོས, བཀའ → བཀས. */
const joinS = (syllable: string): string => syllable.replace(/འ$/, '') + 'ས';
/** A syllable with the genitive joined: ཁོ → ཁོའི, དགའ → དགའི. */
const joinGenitive = (syllable: string): string => (syllable.endsWith('འ') ? syllable + 'ི' : syllable + 'འི');
const ergativeFor = (c: FinalClass): string => (inSet('གང', c) ? 'གིས' : inSet('དབས', c) ? 'ཀྱིས' : 'གྱིས');

function finding(ruleId: string, action: 'auto' | 'flag', start: number, end: number, options: string[], subtype: string, explanation: string): RuleFinding {
  const f: RuleFinding = { ruleId, action, start, end, replacement: options[0] ?? '', type: 'grammar', subtype, explanation };
  if (action === 'flag') f.options = options;
  return f;
}

/** Longest word of `set` whose LAST syllable is syllable `e`; returns the index of its first syllable, or -1. */
function wordEndingAt(ctx: RuleContext, e: number, set: ReadonlySet<string>, lastAs?: string, maxLen = 4): number {
  let best = -1;
  let w = lastAs ?? ctx.syls[e]?.t;
  if (w === undefined) return -1;
  if (set.has(w)) best = e;
  for (let k = 1; k < maxLen; k++) {
    const p = ctx.prev(e - k + 1);
    if (!p) break;
    w = `${p.t}་${w}`;
    if (set.has(w)) best = p.i;
  }
  return best;
}

/** Longest word of `set` whose FIRST syllable is syllable `i`, not running past `limit`; returns the index of its last syllable, or -1. */
function wordStartingAt(ctx: RuleContext, i: number, set: ReadonlySet<string>, limit: number, maxLen = 4): number {
  let best = -1;
  let w = ctx.syls[i]?.t;
  if (w === undefined) return -1;
  if (set.has(w)) best = i;
  for (let k = 1; k < maxLen && i + k <= limit; k++) {
    const n = ctx.next(i + k - 1);
    if (!n) break;
    w = `${w}་${n.t}`;
    if (set.has(w)) best = n.i;
  }
  return best;
}

/** [first, last] syllable index of every clause. */
function clauseRanges(ctx: RuleContext): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let first = 0;
  ctx.syls.forEach((s, i) => {
    if (s.clauseEnd) { out.push([first, i]); first = i + 1; }
  });
  return out;
}

// ───────────────────────────── verb facts (from data/verbs.ts) ─────────────────────────────

type Slot = 'present' | 'past' | 'future' | 'imperative';
interface VerbUse { v: VerbEntry; slots: Set<Slot> }
const FORM_USES = new Map<string, VerbUse[]>();
(() => {
  const add = (form: string, v: VerbEntry, slot: Slot): void => {
    if (!form) return;
    const uses = FORM_USES.get(form) ?? [];
    let use = uses.find((u) => u.v === v);
    if (!use) { use = { v, slots: new Set() }; uses.push(use); }
    use.slots.add(slot);
    FORM_USES.set(form, uses);
  };
  for (const v of VERBS) {
    add(v.present, v, 'present');
    v.presentVariants.forEach((f) => add(f, v, 'present'));
    add(v.past, v, 'past');
    v.pastVariants.forEach((f) => add(f, v, 'past'));
    add(v.future, v, 'future');
    add(v.imperative, v, 'imperative');
  }
})();

/** Uses of a form as a present / past / future stem. An imperative-only form (ཁྲོམ, ཆོས, ཁོང) is usually a noun. */
const stemUses = (t: string): VerbUse[] => (FORM_USES.get(t) ?? []).filter((u) => u.slots.size > 1 || !u.slots.has('imperative'));
/** A stem in the verb table. */
const isTableVerb = (t: string): boolean => stemUses(t).length > 0;
/** Any known verb form: the table, the extra list, the auxiliaries. Only "a verb can stand here". */
const isVerbish = (t: string): boolean => isTableVerb(t) || LEX.EXTRA_VERB_FORMS.has(t) || t in VERB_CLASS;

/** Every reading of the form is intransitive (འགྲོ, ཕྱིན, ཉལ, ན); false for unknown forms and for "both". */
function intransitiveOnly(t: string): boolean {
  // "play" takes an object and an ergative subject (ངས་སྤོ་ལོ་རྩེས) although the table lists it as intransitive
  if (t === 'རྩེ' || t === 'རྩེས') return false;
  const uses = stemUses(t);
  const cls = VERB_CLASS[t];
  if (cls === 'transitive' || cls === 'both') return false;
  if (uses.some((u) => u.v.transitive !== false)) return false;
  return cls === 'intransitive' || uses.length > 0;
}

/**
 * A past stem of a verb that is transitive, done on purpose and checked against the verb database, with no
 * intransitive reading (བཟས, བྲིས, ཉོས, སྤྲད). The doer of such an action takes the ergative.
 */
function pastTransitive(t: string): boolean {
  const uses = stemUses(t);
  const cls = VERB_CLASS[t];
  if (cls === 'intransitive' || cls === 'both' || LEX.ALSO_INTRANSITIVE.has(t)) return false;
  return uses.some((u) => u.slots.has('past')) && uses.every((u) => u.v.transitive === true && u.v.volitional === true && u.v.verified);
}
/** Every reading of the form is a transitive verb done on purpose (any stem): enough when "finished" (ཚར, ཟིན) follows. */
function transitiveVerb(t: string): boolean {
  const uses = stemUses(t);
  const cls = VERB_CLASS[t];
  if (cls === 'intransitive' || cls === 'both') return false;
  return uses.length > 0 && uses.every((u) => u.v.transitive === true && u.v.volitional === true && u.v.verified);
}
/** The form is ONLY a past stem (བྲིས, བཟས), so it shows the past without an auxiliary. */
const pastOnly = (t: string): boolean => {
  const uses = stemUses(t);
  return uses.length > 0 && uses.every((u) => u.slots.has('past') && !u.slots.has('present') && !u.slots.has('future'));
};
/** As pastOnly, plus the past-only forms of verbs the table does not have (བརྒྱབས, བསྐྱངས): only to ask "surely a verb?". */
const surelyPast = (t: string): boolean => pastOnly(t) || (stemUses(t).length === 0 && PAST_ONLY_STEMS.has(t));

/** After a verb: connectives, nominalisers, auxiliaries, modals. A table form before one of these is used as a verb. */
const VERB_FOLLOWERS = new Set([
  'ནས', 'ཏེ', 'སྟེ', 'ཞིང', 'ཅིང', 'ཤིང', 'པ', 'བ', 'པར', 'བར', 'པའི', 'བའི', 'པས', 'བས', 'གི', 'ཀྱི', 'གྱི', 'རྒྱུ', 'རྒྱུར', 'དགོས', 'ཐུབ', 'ཆོག',
  'སོང', 'བྱུང', 'ཡོད', 'འདུག', 'ཚར', 'ཟིན', 'དུས', 'སྐབས', 'མཁན', 'རོགས', 'ཀྱང', 'ན', 'རྗེས', 'བཞིན', 'གིན', 'ཀྱིན', 'སྟངས', 'ཡས', 'འདོད', 'མྱོང', 'ངེས',
]);
/** Syllable j is a verb in use: a known verb form followed by a verbal ending, or standing at the clause end. */
function verbInUse(ctx: RuleContext, j: number): boolean {
  const s = ctx.syls[j];
  if (!isVerbish(s.t)) return false;
  const n = ctx.next(j);
  if (!n) return s.clauseEnd;
  // རྩིས་ཀྱི་དེབ "maths book" but རྩིས་ཀྱི་ཡོད "is counting": གི / ཀྱི / གྱི is the imperfective only before an auxiliary
  if (SEP_GENITIVE.has(n.t)) return ['ཡོད', 'རེད', 'ཡིན', 'འདུག', 'མེད', 'མིན', 'མ', 'མི'].includes(ctx.next(n.i)?.t ?? '');
  // བཤད་དེ: after a verb ending in ད the connective is written དེ
  return VERB_FOLLOWERS.has(n.t) || (n.t === 'དེ' && isTableVerb(s.t) && finalClass(s.t) === 'ད');
}

/** After a verb these link its clause to the next one ("and then", "because", "when", "if", "although"). */
const CHAIN_LINKS = new Set(['ནས', 'ཏེ', 'སྟེ', 'ཞིང', 'ཅིང', 'ཤིང', 'པས', 'བས', 'པར', 'བར', 'དུས', 'སྐབས', 'རྗེས', 'ན', 'ཀྱང', 'ཙང']);
/**
 * Syllable j is a verb that closes a clause inside the sentence (ལོག་ནས, བྲིས་ཏེ, བཤད་དེ). Narrower than
 * verbInUse: "ཐུག་པ་དྲོན་མོ" (hot noodle soup) has a verb-like syllable before པ but links nothing.
 */
function chainVerbAt(ctx: RuleContext, j: number): boolean {
  const n = ctx.next(j);
  if (!n || !isVerbish(ctx.syls[j].t)) return false;
  return CHAIN_LINKS.has(n.t) || (n.t === 'དེ' && isTableVerb(ctx.syls[j].t) && finalClass(ctx.syls[j].t) === 'ད');
}

/** Auxiliaries and endings after the main verb of a clause. */
const VERB_TAIL = new Set(['ཡིན', 'རེད', 'ཡོད', 'མེད', 'འདུག', 'མིན', 'སོང', 'བྱུང', 'ཚར', 'ཟིན', 'བཞག', 'མྱོང', 'པ', 'བ', 'གི', 'ཀྱི', 'གྱི', 'རྒྱུ', 'མ', 'མི', 'ཤག']);

interface VerbGroup {
  /** Index of the main verb. */
  main: number;
  /** The syllables after it up to the clause end (without a sentence-final particle), tsheg-joined: "པ་ཡིན", "སོང", "". */
  ending: string;
}

/**
 * The main verb at the end of syllables first..last and what follows it. The main verb is the syllable
 * before the auxiliaries ("བཟས་པ་ཡིན" → བཟས). When that syllable is not a known verb the clause is not
 * understood and null is returned: the auxiliary must never decide the verb class (unknown verb + སོང).
 */
function verbGroup(ctx: RuleContext, first: number, last: number): VerbGroup | null {
  let end = last;
  if (end > first && STATEMENT_FINALS.has(ctx.syls[end].t) && isVerbish(ctx.syls[end - 1].t)) end--;
  let i = end;
  while (i > first && VERB_TAIL.has(ctx.syls[i].t)) i--;
  const s = ctx.syls[i];
  for (let k = i; k < end; k++) if (ctx.syls[k].sep !== 'tsheg') return null;
  const endingFrom = (k: number): string => ctx.syls.slice(k, end + 1).map((x) => x.t).join('་');
  // "ཁྱིམ་ལ་སོང", "ལྷ་སར་སོང": straight after a la-don or a place, སོང is the main verb "went", not an auxiliary
  if (i < end && ctx.syls[i + 1].t === 'སོང' && (LADON_SEPARATE.has(s.t) || placeEndingAt(ctx, i) >= 0 || placeEndingAt(ctx, i, s.t.replace(/ར$/, '')) >= 0)) {
    return { main: i + 1, ending: endingFrom(i + 2) };
  }
  if (VERB_TAIL.has(s.t) || !isVerbish(s.t)) return null;
  return { main: i, ending: endingFrom(i + 1) };
}

// ───────────────────────────── noun phrases ─────────────────────────────

type NounKind = 'pronoun' | 'person';

interface Subject {
  start: number;
  /** Last syllable of the phrase (it carries a joined ས, or stands before a separate particle). */
  end: number;
  kind: NounKind;
  /** The pronoun or person word without its tail ("ང་ཚོ", "ཨ་མ"). */
  head: string;
  /** Number of syllables after the head that belong to it (ཚོ, ཚང་མ, དེ …). */
  tail: number;
}

/** A pronoun or person phrase that STARTS at syllable i (with ལགས / ཚོ / ཚང་མ / དེ after it), not past `limit`. */
function subjectAt(ctx: RuleContext, i: number, limit: number): Subject | null {
  let kind: NounKind = 'pronoun';
  let end = wordStartingAt(ctx, i, LEX.PRONOUNS, limit, 3);
  if (end < 0) {
    kind = 'person';
    end = wordStartingAt(ctx, i, LEX.PERSONS, limit, 4);
    // a second name follows (ཚེ་རིང་སྒྲོལ་མ): the phrase ends after it, never inside the name
    // …and a name after a role belongs to it (ཨ་ཇོ་བཀྲ་ཤིས "brother Tashi")
    for (let more = end; more >= 0 && more < limit && ctx.next(more); ) {
      more = wordStartingAt(ctx, more + 1, LEX.NAMES, limit, 4);
      if (more >= 0) end = more;
    }
  }
  // ཚང་མ "everyone" on its own
  if (end < 0 && ctx.syls[i].t === 'ཚང' && i < limit && ctx.next(i)?.t === 'མ') end = i + 1;
  if (end < 0) return null;
  const headEnd = end;
  for (let k = 0; k < 3 && end < limit && ctx.next(end); k++) {
    const t = wordStartingAt(ctx, end + 1, LEX.NP_TAIL, limit, 2);
    if (t < 0) break;
    // ང་དེ་རིང "I today", ཨ་མ་དེ་ནས: དེ starts the next word, it does not point at the subject
    const dem = ctx.syls[t].t;
    if ((dem === 'དེ' || dem === 'འདི') && (kind === 'pronoun' || LEX.AFTER_DEMONSTRATIVE.has(ctx.next(t)?.t ?? ''))) break;
    end = t;
  }
  return { start: i, end, kind, head: ctx.join(i, headEnd), tail: end - headEnd };
}

/**
 * The pronoun or person phrase that ENDS at syllable e, where the last syllable is read as `lastAs`
 * (the syllable without its joined ས). "ཚང་མ" alone counts as a person phrase ("everyone").
 */
function subjectEndingAt(ctx: RuleContext, e: number, lastAs: string): { start: number; kind: NounKind } | null {
  let head = e;
  let headText = lastAs;
  // step back over ཚོ, དེ, འདི, ཚང་མ, ལགས
  for (let k = 0; k < 3; k++) {
    if (['ཚོ', 'དེ', 'འདི', 'ལགས', 'གཉིས', 'རྣམས'].includes(headText) && ctx.prev(head)) { head--; headText = ctx.syls[head].t; continue; }
    if (headText === 'མ' && ctx.prev(head)?.t === 'ཚང') {
      const before = ctx.prev(head, 2);
      if (!before) return { start: head - 1, kind: 'person' };
      head -= 2; headText = ctx.syls[head].t;
      continue;
    }
    break;
  }
  const pron = wordEndingAt(ctx, head, LEX.PRONOUNS, headText, 3);
  if (pron >= 0) return { start: pron, kind: 'pronoun' };
  const pers = wordEndingAt(ctx, head, LEX.PERSONS, headText, 4);
  if (pers >= 0) return { start: pers, kind: 'person' };
  const animal = wordEndingAt(ctx, head, LEX.ANIMALS, headText, 2);
  if (animal >= 0) return { start: animal, kind: 'person' };
  // ཚང་མ after any noun: "སློབ་ཕྲུག་ཚང་མས"
  if (head < e && ctx.syls[e - 1]?.t === 'ཚང') return { start: e - 1, kind: 'person' };
  return null;
}

interface Ergative {
  /** First / last syllable of the marked phrase. */
  start: number;
  end: number;
  kind: NounKind;
  /** Span to replace and the phrase's last syllable without the ergative. */
  spanStart: number;
  spanEnd: number;
  bare: string;
}

/** A syllable that carries (or is) an ergative: གིས ཀྱིས གྱིས ཡིས, or a joined ས on a syllable that takes one (ངས, ཁོས, ཚོས). */
const looksErgative = (t: string): boolean => SEP_ERGATIVE.has(t) || (t.length > 1 && t.endsWith('ས') && LEX.JOINED_ERG_STEMS.has(t.slice(0, -1)));

/**
 * The first ergative-marked phrase in first..last, when it is a pronoun or a person / animal / group.
 * null when the first ergative marks anything else (a cause: ནད་ཀྱིས, a tool: པིར་གྱིས, a vehicle).
 */
function firstErgative(ctx: RuleContext, first: number, last: number): Ergative | null {
  for (let j = first; j <= last; j++) {
    const s = ctx.syls[j];
    if (SEP_ERGATIVE.has(s.t)) {
      const p = ctx.prev(j);
      if (!p) return null;
      const np = subjectEndingAt(ctx, p.i, p.t);
      return np ? { start: np.start, end: p.i, kind: np.kind, spanStart: p.s, spanEnd: s.e, bare: p.t } : null;
    }
    if (s.t.length > 1 && s.t.endsWith('ས')) {
      const stem = s.t.slice(0, -1);
      if (finalClass(stem) !== 'V') continue;
      // མོས་པ "devotion", མོས་མཐུན "agreement": not "she" + ergative
      if (stem === 'མོ' && (LEX.AFTER_MOS_WORD.has(ctx.next(j)?.t ?? '') || ctx.prev(j)?.t === 'རེས')) continue; // also རེས་མོས "in turn"
      if (stem === 'བུ' && ctx.prev(j)?.t === 'དལ') continue; // དལ་བུས "slowly"
      const np = subjectEndingAt(ctx, j, stem);
      if (np) return { start: np.start, end: j, kind: np.kind, spanStart: s.s, spanEnd: s.e, bare: stem };
      if (LEX.JOINED_ERG_STEMS.has(stem) && stem !== 'པ' && stem !== 'བ') return null; // an ergative on something else comes first
    }
  }
  return null;
}

/** Syllable j carries an ergative: a separate particle, a joined ས on a usual carrier, a person (པདྨས) or a number (བཞིས). */
function ergativeAt(ctx: RuleContext, j: number): boolean {
  const t = ctx.syls[j].t;
  if (looksErgative(t)) return true;
  if (t.length < 2 || !t.endsWith('ས')) return false;
  const stem = t.slice(0, -1);
  return finalClass(stem) === 'V' && (LEX.isNumber(stem) || subjectEndingAt(ctx, j, stem) !== null);
}

/** The place word (list, or any word ending in ཁང / ཡུལ / གླིང) whose last syllable is e, read as `lastAs`; first index or -1. */
function placeEndingAt(ctx: RuleContext, e: number, lastAs?: string): number {
  const t = lastAs ?? ctx.syls[e].t;
  const listed = wordEndingAt(ctx, e, LEX.PLACES, t, 4);
  if (listed >= 0) return listed;
  const p = ctx.prev(e);
  return LEX.PLACE_LAST_SYLLABLES.has(t) && p && !CASE_PARTICLES.has(p.t) ? p.i : -1;
}

// ───────────────────────────── particle forms decided by context ─────────────────────────────

/**
 * CASE-03 in context: a la-don written སུ after a syllable that does not end in ས (ཁྱིམ་སུ → ཁྱིམ་དུ,
 * ལྷ་ས་སུ → ལྷ་སར). སུ is also "who", so the legacy rule never touches it.
 */
/** Time words after which a separate སུ is "who" (སང་ཉིན་སུ་འགྲོ "who will go tomorrow"). */
const WHO_AFTER_TIME = ['སང་ཉིན', 'དེ་རིང', 'ཁ་སང', 'གནངས་ཉིན', 'ད་ལྟ', 'སང་ཞོགས', 'ད་ནང', 'དོ་དགོང'];
const wordEndsAt = (ctx: RuleContext, i: number, w: string): boolean => {
  const n = w.split('་').length;
  return i - n + 1 >= 0 && ctx.wordAt(i - n + 1, w);
};

function detectLadonSu(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    if (s.t !== 'སུ') continue;
    const p = ctx.prev(s.i);
    const n = ctx.next(s.i);
    // "who" opens a clause or ends it (དེ་སུ། "who is that?"): a la-don stands between a noun and what follows
    if (!p || !n) continue;
    const cls = finalClass(p.t);
    if (!cls || cls === 'ས') continue;
    // སུ་ཡིན, སུ་ལ, སུ་ཞིག, སུ་ཡང: "who" with its copula / case / "nobody"
    if (LEX.AFTER_WHO.has(n.t) || n.t.startsWith('ཡིན') || n.t.startsWith('ཡོད')) continue;
    // མི་སུ "which person", ཁྱེད་རང་སུ, …ལ་སུ: "who" after a person word or a case particle
    if (LEX.BEFORE_WHO.has(p.t)) continue;
    // སང་ཉིན་སུ་འགྲོ "who will go tomorrow": after a time word སུ is "who" (found by the rule-case drafts, 2026-11-30).
    // Not done for a word ending in ར (སློབ་གྲྭར་སུ "who … to school"): སྐོར, ཁྱེར, བར end in ར too and do take a la-don.
    if (WHO_AFTER_TIME.some((w) => wordEndsAt(ctx, p.i, w))) continue;
    // སློབ་གྲྭར་སུ་འགྲོ "who goes to school" (reviewer, 2026-12-02): a place that already carries the joined la-don ར
    // cannot take a second one, so སུ is "who". Only for a known place: སྐོར, ཁྱེར, བར end in ར and do take a la-don.
    if (p.t.length > 1 && p.t.endsWith('ར') && finalClass(p.t.slice(0, -1)) === 'V' && placeEndingAt(ctx, p.i, p.t.slice(0, -1)) >= 0) continue;
    // ཨུ་རུ་སུ Russia (real-text sweep, 2026-12-03)
    if (p.t === 'རུ' && ctx.prev(p.i)?.t === 'ཨུ') continue;
    // བློན་པོ་སུ་རུ "minister Suru" (AI spelling run, 2026-12-04): a la-don is never followed by another la-don or
    // case particle, so སུ starts a word here (a name)
    if (['རུ', 'ཏུ', 'དུ', 'ལ', 'ན', 'ར'].includes(n.t)) continue;
    // ལས་ཁུང་སུ is a misspelled ལས་ཁུངས་སུ "to the office": the spelling is wrong, not the particle
    if (p.t === 'ཁུང' && ctx.prev(p.i)?.t === 'ལས') continue;
    const want = ladonFor(cls);
    if (want) {
      // strict: a relator noun or one-syllable place noun (ནང, ཐོག, ཁྱིམ …) is followed by a la-don, not by "who"
      const strict = LEX.LADON_HOSTS.has(p.t);
      out.push(finding('CASE-03', strict ? 'auto' : 'flag', s.s, s.e, [want], 'ladon_allomorph', `After ${afterWhat(cls)} the la-don is ${want}, not སུ.`));
      continue;
    }
    // open syllable: the la-don joins as ར. Strict when the word is a place, "all", or an ordinal (གསུམ་པ་སུ).
    const before = ctx.prev(p.i);
    const strict = placeEndingAt(ctx, p.i) >= 0 || (p.t === 'མ' && before?.t === 'ཚང') || (p.t === 'པ' && before !== null && (LEX.isNumber(before.t) || before.t === 'ལྷག' || before.t === 'དགོན'));
    const start = cls === 'འ' ? p.e - 1 : p.e;
    out.push(finding('CASE-03', strict ? 'auto' : 'flag', start, s.e, ['ར'], 'ladon_allomorph', `After ${afterWhat(cls)} the la-don is ར joined to the syllable (${joinR(p.t)}), not a separate སུ.`));
  }
  return out;
}

/**
 * CASE-03: a wrong la-don དུ before the negation མ + verb (ཐོག་དུ་མ་འབྱོར → ཐོག་ཏུ). The legacy rule skips
 * every "དུ་མ" because དུ་མ is also "many".
 */
function detectLadonBeforeNegation(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    if (s.t !== 'དུ') continue;
    const p = ctx.prev(s.i);
    const n = ctx.next(s.i);
    const v = ctx.next(s.i, 2);
    if (!p || n?.t !== 'མ' || !v) continue;
    const cls = finalClass(p.t);
    const want = cls ? ladonFor(cls) : null;
    if (!want || want === 'དུ') continue;
    // only after a relator noun (ཐོག, འོག …): "དཔེ་དེབ་དུ་མ་བྱུང" is "many books appeared"
    if (!LEX.LADON_HOSTS.has(p.t) || !isTableVerb(v.t)) continue;
    out.push(finding('CASE-03', 'auto', s.s, s.e, [want], 'ladon_allomorph', `After ${afterWhat(cls as FinalClass)} the la-don is ${want}, not དུ.`));
  }
  return out;
}

const connectiveFor = (c: FinalClass): string => (inSet('གདབ', c) ? 'ཅིང' : c === 'ས' ? 'ཤིང' : 'ཞིང');

/**
 * CASE-07 in context: a wrong connective written ཞིང or ཤིང (ཡག་ཞིང → ཡག་ཅིང). Both are also nouns (ཞིང
 * "field", ཤིང "wood, tree"), so: AUTO only after a known verb or adjective stem, FLAG after anything else,
 * nothing inside a noun phrase.
 */
function detectConnective(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    if (s.t !== 'ཞིང' && s.t !== 'ཤིང') continue;
    const p = ctx.prev(s.i);
    if (!p) continue; // a clause never starts with a connective: this is the noun
    const cls = finalClass(p.t);
    if (!cls) continue;
    const want = connectiveFor(cls);
    if (want === s.t) continue;
    const n = ctx.next(s.i);
    // after a clause particle (མཚོན་ན་ཤིང་བཟོ "for example, carpentry"), "now" (ད་ལྟ་ཤིང་…) or a genitive phrase
    // (སྐྱབས་འགྲོའི་ཚོགས་ཞིང "the field of merit"), a connective cannot follow: this is the noun (real-text sweep, 2026-12-03)
    if (LEX.CLAUSE_PARTICLES_BEFORE_NOUN.has(p.t) || (p.t === 'ལྟ' && ctx.prev(p.i)?.t === 'ད')) continue;
    // …but ཀྱི / གི before an auxiliary is the verb linker (སྤྲོད་ཀྱི་ཡོད་ཞིང → ཅིང), not a genitive
    const pp = ctx.prev(p.i);
    if (pp && (/འི$/.test(pp.t) || (LEX.GENITIVE_FORMS.has(pp.t) && !LEX.AUXILIARIES.has(p.t)))) continue;
    // ཞིང་ཁ field, ཤིང་ཏོག fruit, ཤིང་གི "of the wood", ཤིང་ཆེན་པོ: the noun with its compound part, case or adjective
    // …unless that ཁ starts the next word: འཇུག་ཞིང་ཁ་པར "… and the phone"
    const khaWord = n?.t === 'ཁ' && LEX.AFTER_KHA_WORD.has(ctx.next(n.i)?.t ?? '');
    if (n && (LEX.AFTER_FIELD_OR_WOOD.has(n.t) || LEX.AFTER_FIELD_OR_WOOD.has(n.t.replace(/འི$/, ''))) && !khaWord) continue;
    // མེ་ཤིང firewood, ལྗོན་ཤིང tree, ས་ཞིང farmland
    if (LEX.BEFORE_FIELD_OR_WOOD.has(p.t)) continue;
    // ཁོའི་ཞིང "his field", གསུམ་ཤིང, དེ་ཤིང: a genitive, number or demonstrative comes before a noun
    if (LEX.NOUN_PHRASE_BEFORE.has(p.t) || /འི$/.test(p.t) || LEX.isNumber(p.t)) continue;
    // strict: a known verb or adjective stem, with something before it in the clause. A clause that STARTS with
    // "X་ཞིང / X་ཤིང" is as often a noun (སྐྱེ་ཤིང "plants", གྲོ་ཞིང "wheat field") as a predicate with nothing before it,
    // so there it is only a flag (the pre-engine test "ཀློག་ཞིང་བསྡད" pins this).
    const strict = (isTableVerb(p.t) || LEX.EXTRA_VERB_FORMS.has(p.t) || LEX.ADJECTIVE_STEMS.has(p.t)) && ctx.prev(p.i) !== null;
    // ཤིང་དེ "that wood", ཤིང་ཚང་མ "all the wood": after an unknown word this reads as the noun
    if (!strict && n && LEX.MAYBE_AFTER_FIELD_OR_WOOD.has(n.t)) continue;
    out.push(finding('CASE-07', strict ? 'auto' : 'flag', s.s, s.e, [want], 'connective_allomorph', `After ${afterWhat(cls)} the connective is ${want}, not ${s.t}.`));
  }
  return out;
}

/** Straight before a verb: a case particle, an adverb ending (སྔ་པོ, མགྱོགས་པོར), a negation. */
const BEFORE_A_VERB = new Set(['ལ', 'དུ', 'ཏུ', 'སུ', 'ན', 'ནས', 'པོ', 'མོ', 'པོར', 'མ', 'མི', 'ཡང', 'ཀྱང', 'གིས', 'ཀྱིས', 'གྱིས']);

const lhagBcasFor = (c: FinalClass): string => (c === 'ད' ? 'དེ' : inSet('ནརལས', c) ? 'ཏེ' : 'སྟེ');

/**
 * CASE-08: the connective ཏེ / སྟེ / དེ by final letter. A written ཏེ or སྟེ is always this particle, so it is
 * corrected. A written དེ is also "that": it is never rewritten, only flagged straight after a past verb
 * stem or a helper verb when a new clause follows (ལངས་དེ་ཁ་ལག་བཟས, བལྟས་དེ། …).
 */
function detectLhagBcas(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    if (s.t !== 'ཏེ' && s.t !== 'སྟེ' && s.t !== 'དེ') continue;
    const p = ctx.prev(s.i);
    if (!p) continue;
    const cls = finalClass(p.t);
    if (!cls) continue;
    const want = lhagBcasFor(cls);
    if (want === s.t) continue;
    const why = `After ${afterWhat(cls)} the connective is ${want}, not ${s.t}.`;
    if (s.t !== 'དེ') {
      out.push(finding('CASE-08', 'auto', s.s, s.e, [want], 'connective_allomorph', why));
      continue;
    }
    // དེ "that" follows a noun (ཁང་པ་དེ). Straight after a form that is only a past verb stem (བལྟས་དེ), or after "to be"
    // or a helper verb (ཡིན་དེ, དགོས་དེ), it is the connective: no noun phrase ends there. Until 2026-12-04 the card
    // also needed an adverb or case particle before the stem; the injection test on published text showed that this
    // missed 9 of 10 real cases, while the wider test puts a card on about 1 correct piece in 1,000.
    // ཚིག "word", ཁུར "burden", བབ in གནས་བབ "situation" are far more often nouns than past stems.
    if (!LEX.HELPER_BEFORE_CONNECTIVE.has(p.t) && (!surelyPast(p.t) || LEX.PAST_STEM_USUALLY_NOUN.has(p.t))) continue;
    // ཁ་བཏགས་དེ "that scarf", ཕྱག་བྲིས་དེ "that letter": some past stems are often the second half of a noun. After these
    // the card still needs an adverb or a case-marked phrase before the stem (སྔ་པོ་ལངས་དེ, ཁྱིམ་ལ་བྲིས་དེ).
    if (LEX.NOUN_FORMING_PAST_STEMS.has(p.t)) {
      const before = ctx.prev(p.i);
      if (!before || !BEFORE_A_VERB.has(before.t)) continue;
    }
    const n = ctx.next(s.i);
    if (n) {
      // དེ་རིང, དེ་ནས, དེ་ཚོ, དེ་ལ: the demonstrative starting the next phrase
      if (LEX.AFTER_DEMONSTRATIVE.has(n.t) || CASE_PARTICLES.has(n.t)) continue;
    } else if (!(s.sep === 'shad' && ctx.syls[s.i + 1])) {
      // བལྟས་དེ། before a shad with more text after it runs on, as after ཏེ།; at the very end nothing follows to connect
      continue;
    }
    out.push(finding('CASE-08', 'flag', s.s, s.e, [want], 'connective_allomorph', `If this དེ links two actions, after ${afterWhat(cls)} the connective is ${want}.`));
  }
  return out;
}

/**
 * CASE-09: the quotation particle. ཅེས after ག ད བ, ཞེས after everything else, also after ས. Only a written
 * ཅེས or ཞེས is looked at, so ཤེས "know" is never touched.
 */
function detectQuotative(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    if (s.t !== 'ཅེས' && s.t !== 'ཞེས') continue;
    const p = ctx.prev(s.i); // null after a closing quotation mark or at a clause start: nothing to agree with
    if (!p) continue;
    const cls = finalClass(p.t);
    if (!cls) continue;
    const want = inSet('གདབ', cls) ? 'ཅེས' : 'ཞེས';
    if (want === s.t) continue;
    // ཨ་ཅེས is ཨ་ཅེ "elder sister" with the ergative
    if (p.t === 'ཨ') continue;
    // after ས the old grammars ask for ཞེས (not ཤེས, not ཅེས), but ཅེས after ས is still written (once in the
    // reviewed data too): a flag until the reviewer confirms (open question 1 of the research)
    const action = cls === 'ས' ? 'flag' : 'auto';
    out.push(finding('CASE-09', action, s.s, s.e, [want], 'quotative_allomorph', `After ${afterWhat(cls)} the quotation particle is ${want}, not ${s.t}.`));
  }
  return out;
}

/**
 * CASE-10: ཅིག / ཞིག / ཤིག ("a", and the same forms after a command) by final letter: ཅིག after ག ད བ, ཤིག
 * after ས, ཞིག elsewhere.
 */
function detectIndefinite(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    if (s.t !== 'ཅིག' && s.t !== 'ཞིག' && s.t !== 'ཤིག') continue;
    const p = ctx.prev(s.i);
    if (!p) continue;
    const cls = finalClass(p.t);
    if (!cls) continue;
    const want = inSet('གདབ', cls) ? 'ཅིག' : cls === 'ས' ? 'ཤིག' : 'ཞིག';
    if (want === s.t) continue;
    const n = ctx.next(s.i);
    // "a" never follows a case particle: མགོ་ལ་ཤིག "a louse on the head", ཁང་པ་དེ་ནས་ཞིག
    if (CASE_PARTICLES.has(p.t) || /འི$/.test(p.t)) continue;
    // ལན་ཅིག once, ཁ་ཅིག some, ཐབས་ཅིག together: ཅིག is "one" in a fixed word; ཅིག་ཤོས the other, ཅིག་ཅར at once
    if (s.t === 'ཅིག' && (LEX.BEFORE_FIXED_CIG.has(p.t) || (n && LEX.AFTER_CIG_WORD.has(n.t)))) continue;
    // གྱུར་ཅིག "may it be": གྱུར kept the old silent ད (da-drag), so the classical wish particle after it is ཅིག
    // (བཀྲ་ཤིས་པར་གྱུར་ཅིག, real-text sweep 2026-12-03)
    if (s.t === 'ཅིག' && p.t === 'གྱུར') continue;
    // ཞིག་རལ ruin, ཞིག་གསོ repair, ཁང་པ་ཞིག་སོང "the house fell down": the verb, not "a"
    if (s.t === 'ཞིག' && n && LEX.AFTER_ZHIG_VERB.has(n.t)) continue;
    // ཅིག་ཅིག / ཞིག་ཞིག: a doubled or misspelled word, not one particle after another
    if (p.t === 'ཅིག' || p.t === 'ཞིག' || p.t === 'ཤིག') continue;
    // a written ཞིག is the everyday form many writers use after every letter (the reviewed data has it after ག):
    // a flag. So is a written ཅིག after a vowel or ང ན མ ར ལ: spoken Tibetan says ཅིག ("a, one": ང་ཅིག, ཡག་པོ་ཅིག) and
    // writing in the spoken style keeps it (a third of the real-text hits, 2026-12-03). ཅིག after ས (the reviewed
    // data corrects ལག་རྟགས་ཅིག → ཤིག) and a misplaced ཤིག are fixed.
    const casual = s.t === 'ཞིག' || (s.t === 'ཅིག' && cls !== 'ས');
    out.push(finding('CASE-10', casual ? 'flag' : 'auto', s.s, s.e, [want], 'indefinite_allomorph', `After ${afterWhat(cls)} the particle is ${want}, not ${s.t}.`));
  }
  return out;
}

/** པ / བ and the forms with a case joined: [written, the other letter]. */
const PA_BA_FORMS: Record<string, string> = { པ: 'བ', བ: 'པ', པར: 'བར', བར: 'པར', པའི: 'བའི', བའི: 'པའི', པས: 'བས', བས: 'པས' };
/** After verb + པ / བ: an auxiliary or a case particle shows the nominalised verb (not a noun ending in པ). */
const AFTER_NOMINALISED_VERB = new Set(['ཡིན', 'རེད', 'ཡོད', 'མེད', 'མིན', 'འདུག', 'ལ', 'དང', 'ནི', 'ལས']);

/**
 * CASE-14: པ / བ after a verb stem: བ after ང འ ར ལ and vowels, པ after ག ད ན བ མ ས. Only after a stem from
 * the verb table: adjectives and people words keep their own ending (དཀར་པོ, ཞིང་པ, ལྷ་ས་པ).
 */
function detectNominaliser(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const other = PA_BA_FORMS[s.t];
    if (!other) continue;
    const p = ctx.prev(s.i);
    if (!p || !isTableVerb(p.t)) continue;
    // old spellings that keep པ (གྱུར་པ), and verb + པ nouns (བཟོ་པ craftsman, འབྱོར་པ wealth)
    if (LEX.PA_BA_KEEP.has(p.t)) continue;
    const cls = finalClass(p.t);
    if (!cls) continue;
    const wantB = inSet('ངའརལV', cls);
    if (wantB === s.t.startsWith('བ')) continue;
    // bare པ / བ: only before an auxiliary or a case particle (སོང་པ་རེད); a joined case (སོང་པའི) already shows the nominaliser
    const n = ctx.next(s.i);
    if (s.t.length === 1 && !(n && AFTER_NOMINALISED_VERB.has(n.t))) continue;
    // ཆགས་བར་དུ "until it forms": བར is "until", not the nominaliser with a la-don
    if (s.t === 'བར' && n && (n.t === 'དུ' || n.t === 'ལ')) continue;
    // ཐོན་སྐྱེད་བར་ཁྱད "the gap in production", བར་ཆད obstacle: བར starts a noun (real-text sweep, 2026-12-03)
    if (s.t === 'བར' && n && LEX.AFTER_BAR_NOUN.has(n.t)) continue;
    out.push(finding('CASE-14', 'auto', s.s, s.e, [other], 'nominalizer_allomorph', `After a verb ending in ${isOpen(cls) ? 'a vowel (or འ)' : cls} the nominaliser is ${wantB ? 'བ' : 'པ'}, not ${wantB ? 'པ' : 'བ'}.`));
  }
  return out;
}

/** Auxiliaries: after one of these a syllable ending in མ at the sentence end, or before a quoting word, is the question particle. */
const AUXILIARIES = new Set(['ཡིན', 'རེད', 'ཡོད', 'མེད', 'འདུག', 'མིན', 'སོང', 'བྱུང']);

/**
 * CASE-11 / CASE-12, the two cases the legacy rule leaves: a separate འོ after a closed syllable at the
 * sentence end (བཏབ་འོ → བཏབ་བོ: འོ is never a noun ending, unlike བོ / མོ), and a wrong question particle
 * before a quoting word inside the sentence (ཡིན་དམ་ཞེས → ཡིན་ནམ་ཞེས).
 */
function detectFinalParticles(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const p = ctx.prev(s.i);
    if (!p) continue;
    const cls = finalClass(p.t);
    if (!cls || isOpen(cls)) continue;
    if (s.t === 'འོ' && s.clauseEnd && s.sep !== 'other') {
      const want = STATEMENT_BY_CLASS[cls];
      out.push(finding('CASE-11', 'auto', s.s, s.e, [want], 'final_particle', `After ${afterWhat(cls)} the sentence-final particle is ${want}, not འོ.`));
    } else if (QUESTION_FORMS.has(s.t) && AUXILIARIES.has(p.t) && LEX.QUOTE_WORDS.has(ctx.next(s.i)?.t ?? '')) {
      const want = QUESTION_BY_CLASS[cls];
      if (want !== s.t) out.push(finding('CASE-12', 'auto', s.s, s.e, [want], 'final_particle', `After ${afterWhat(cls)} the question particle is ${want}, not ${s.t}.`));
    }
  }
  return out;
}

// ───────────────────────────── ergative: too many, too few ─────────────────────────────

const dropErgative = (erg: Ergative, ruleId: string, why: string): RuleFinding =>
  finding(ruleId, 'flag', erg.spanStart, erg.spanEnd, [erg.bare], 'ergative_intransitive', why);

/** No verb in use between syllables a and b (exclusive) for which `allow` is false. */
function onlyVerbsBetween(ctx: RuleContext, a: number, b: number, allow: (t: string) => boolean): boolean {
  for (let j = a + 1; j < b; j++) if (verbInUse(ctx, j) && !allow(ctx.syls[j].t)) return false;
  return true;
}

/** A clause link (ཏེ སྟེ ཅིང ཀྱང, ཞིང / ཤིང or ནས after a verb-like syllable) among syllables a+1 .. b-1. */
function clauseLinkBetween(ctx: RuleContext, a: number, b: number): boolean {
  for (let j = a + 1; j < b; j++) {
    const t = ctx.syls[j].t;
    if (['ཏེ', 'སྟེ', 'ཅིང', 'ཀྱང'].includes(t)) return true;
    if ((t === 'ཞིང' || t === 'ཤིང') && isVerbish(ctx.syls[j - 1].t)) return true;
    if (t === 'ནས' && j - 1 > a && !ablativeHost(ctx, j - 1)) return true;
  }
  return false;
}

/** A noun that ནས "from / since" follows: a place, a time word, a relator noun, a pronoun, a number. */
function ablativeHost(ctx: RuleContext, j: number): boolean {
  const t = ctx.syls[j].t;
  return placeEndingAt(ctx, j) >= 0 || LEX.LADON_HOSTS.has(t) || LEX.BEFORE_ABLATIVE.has(t) || LEX.isNumber(t)
    || wordEndingAt(ctx, j, LEX.LEADING_ADVERBS, undefined, 3) >= 0 || wordEndingAt(ctx, j, LEX.PRONOUNS, undefined, 3) >= 0;
}

/**
 * Syllables a+1 .. b-1 hold no second verb and no clause link, and the main verb at b is not the second
 * half of a verb pair (ཁྱེར་ཡོང "bring", སྒུག་བསྡད "keep waiting"). An unknown word before ནས counts as a verb:
 * better to say nothing than to misread "…བཅངས་ནས་ལོག".
 */
function simpleStretch(ctx: RuleContext, a: number, b: number): boolean {
  for (let j = a + 1; j < b; j++) {
    const t = ctx.syls[j].t;
    if (ctx.syls[j].sep !== 'tsheg' || verbInUse(ctx, j)) return false;
    if (['ཏེ', 'སྟེ', 'ཅིང', 'ཀྱང'].includes(t)) return false;
    if ((t === 'ཞིང' || t === 'ཤིང') && isVerbish(ctx.syls[j - 1].t)) return false;
    if (t === 'ནས' && j - 1 > a && !ablativeHost(ctx, j - 1)) return false;
    // a second, bare pronoun between: someone else is the subject of the main verb (ང་ཚོས་…སྐབས་ང་འཚབ་འཚབ་བྱུང)
    if (LEX.BARE_PRONOUNS.has(t)) return false;
  }
  const before = ctx.syls[b - 1];
  return !(b - 1 > a && isVerbish(before.t) && !VERB_TAIL.has(before.t) && placeEndingAt(ctx, b - 1) < 0);
}

/** The word before a copula / ཡོད / དགོས is a noun or adjective (not a verb): a number, "a", -པོ / -མོ, a person or everyday noun. */
function nominalAt(ctx: RuleContext, b: number): boolean {
  const s = ctx.syls[b];
  const p = ctx.prev(b);
  if (LEX.isNumber(s.t) || ['ཞིག', 'ཅིག', 'ཤིག', 'པོ', 'མོ', 'ཙམ', 'ཤས'].includes(s.t)) return true;
  // སྨན་པ་རེད "is a doctor" but བྲིས་པ་རེད "wrote": པ / བ / མ after a verb is the nominaliser or a negation
  // an unknown syllable before པ / བ can be a verb the lists do not have (སྤར་བ་རེད "lit"): only known words count
  if ((s.t === 'པ' || s.t === 'མ') && p !== null && LEX.ADJECTIVE_STEMS.has(p.t)) return true; // གསར་པ, གཙང་མ
  return wordEndingAt(ctx, b, LEX.PERSONS) >= 0 || wordEndingAt(ctx, b, LEX.COMMON_NOUNS) >= 0;
}

/**
 * CASE-15 / CASE-16 / CASE-21: an ergative on a pronoun, person, animal or group where the clause has no
 * action for it to do:
 *   CASE-15  the clause ends in an intransitive verb (ཁོ་ཚོས་…འགྲོ་གི་རེད → ཁོ་ཚོ);
 *   CASE-16  the clause is "X is Y" (ཁོས་སྨན་པ་རེད → ཁོ);
 *   CASE-21  the clause is "X has / needs Y" (ངས་དངུལ་ཡོད, ངས་དེབ་དགོས → ང་ལ).
 * FLAG only: speech uses the ergative for contrast ("HE came"), and the verb labels are not yet reviewed.
 * Causes and tools (ནད་ཀྱིས་ཤི, རླངས་འཁོར་གྱིས་ཕྱིན) are never touched: the marked word must be a pronoun or in
 * the person list.
 */
function detectExtraErgative(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const [first, last] of clauseRanges(ctx)) {
    const erg = firstErgative(ctx, first, last);
    if (!erg || erg.end >= last) continue;
    let end = last;
    if (end > first + 1 && STATEMENT_FINALS.has(ctx.syls[end].t) && (COPULAS.has(ctx.syls[end - 1].t) || EXISTENTIALS.has(ctx.syls[end - 1].t))) end--;
    const lastT = ctx.syls[end].t;
    const who = ctx.text.slice(ctx.syls[erg.start].s, erg.spanEnd);

    // "X is Y" / "X has Y" / "X needs Y": find the word before the copula group
    let kind: 'copula' | 'have' | 'need' | null = null;
    let b = end - 1;
    if (COPULAS.has(lastT)) {
      kind = 'copula';
      if (ctx.syls[b]?.t === 'མ') b--; // མ་རེད
      if (EXISTENTIALS.has(ctx.syls[b]?.t)) { kind = 'have'; b--; } // ཡོད་རེད, ཡོད་མ་རེད
      else if (ctx.syls[b]?.t === 'དགོས') { kind = 'need'; b--; } // དགོས་རེད
    } else if (EXISTENTIALS.has(lastT)) {
      kind = 'have';
      if (ctx.syls[b]?.t === 'མི') b--; // མི་འདུག
    } else if (lastT === 'དགོས') {
      kind = 'need';
      if (ctx.syls[b]?.t === 'མི' || ctx.syls[b]?.t === 'མ') b--; // མི་དགོས: the word before the negation decides
    }

    if (kind && b > erg.end && nominalAt(ctx, b) && onlyVerbsBetween(ctx, erg.end, b, () => false)) {
      if (kind === 'copula') {
        // ཨ་ཞང་གིས་བསྙོར་ཏེ་ནར་སོན་པ་ཞིག་ཡིན: a clause link between means the ergative belongs to the verb before
        // it (བསྙོར "raised"), not to the final "is" (AI spelling run, 2026-12-04). The verb list may not know that verb.
        if (clauseLinkBetween(ctx, erg.end, b)) continue;
        out.push(dropErgative(erg, 'CASE-16', `"${who}" has the ergative, but the sentence only says what it is (ཡིན / རེད): the subject takes no ergative.`));
        continue;
      }
      // a place or receiver is already marked (ངས་ཁོ་ལ་…): this is not a plain "X has Y"
      let oblique = false;
      for (let j = erg.end + 1; j < b; j++) if (LADON_SEPARATE.has(ctx.syls[j].t) || placeEndingAt(ctx, j, ctx.syls[j].t.replace(/ར$/, '')) >= 0) oblique = true;
      if (oblique) continue;
      const verb = kind === 'have' ? 'ཡོད / མེད / འདུག' : 'དགོས';
      out.push(finding('CASE-21', 'flag', erg.spanStart, erg.spanEnd, [`${erg.bare}་ལ`], 'wrong_case', `With ${verb} the one who ${kind === 'have' ? 'has' : 'needs'} something takes ལ, not the ergative.`));
      continue;
    }

    // CASE-15: the clause's main verb is intransitive and nothing transitive stands between
    const vg = verbGroup(ctx, erg.end + 1, last);
    if (!vg) continue;
    const verb = ctx.syls[vg.main].t;
    if (!intransitiveOnly(verb) || COPULAS.has(verb) || EXISTENTIALS.has(verb)) continue;
    // only a simple clause: another verb or a clause link between can own the ergative (ཁོས་སློབ་གྲྭར་འགྲོ་སྐབས་དེབ་ཁྱེར,
    // ངས་དེབ་ཁྱེར་ཡོང), and so can a "too / even" straight after it (ཁོས་ཀྱང)
    if (!simpleStretch(ctx, erg.end, vg.main) || ['ཀྱང', 'ཡང', 'འང'].includes(ctx.syls[erg.end + 1].t)) continue;
    out.push(dropErgative(erg, 'CASE-15', `"${verb}" is an intransitive verb: its subject takes no ergative.`));
  }
  return out;
}

/** Endings that show a finished action after the main verb. */
const PAST_ENDINGS = new Set([
  'པ་ཡིན', 'བ་ཡིན', 'པ་རེད', 'བ་རེད', 'སོང', 'བྱུང', 'ཚར', 'ཚར་སོང', 'ཚར་བ་ཡིན', 'ཚར་བ་རེད', 'ཟིན', 'ཟིན་སོང', 'ཟིན་པ་ཡིན', 'ཟིན་པ་རེད', 'ཡོད', 'ཡོད་རེད', 'འདུག', 'བཞག', 'ཤག',
]);
const INTENTIONAL_PAST = new Set(['པ་ཡིན', 'བ་ཡིན']);
/** Mid-clause connectives after a verb: a new subject can start after them (…བཟོས་ཤིང་ཨ་མས…). */
const CLAUSE_LINKS = new Set(['ཞིང', 'ཅིང', 'ཤིང', 'པས', 'བས']);
/** Syllables after a pronoun that make another word with it: མོ་ཊ car, ཁོང་ཁྲོ anger, ཁོ་ན only, ང་རྒྱལ pride. */
const AFTER_PRONOUN_WORD = new Set(['ཊ', 'ཁྲོ', 'ན', 'ཐག', 'རྒྱལ', 'བཏབ', 'རང', 'པ', 'ཚོ', 'གཉིས', 'ཚང']);
/** After a subject these continue its phrase (an adjective, "some", "each"): the ergative would not go here. */
const PHRASE_CONTINUES = new Set(['མང', 'ཆེན', 'ཆུང', 'གསར', 'རྙིང', 'རྒན', 'གཞོན', 'ཡག', 'འགའ', 'རེ', 'ཕལ', 'གཞན', 'ཞིག', 'ཅིག', 'ཤིག', 'སོ', 'གང', 'སུ', 'ཚང', 'ཡོངས', 'ཀུན', 'ཐམས', 'ཕོ', 'མོ']);

/** One-syllable person nouns that start many other words (མི་མང, བུ་མོ, ཕ་ཡུལ): as a bare subject they need ཚོ / དེ after them. */
const ONE_SYLLABLE_NOUNS = new Set(['མི', 'བུ', 'ཕ']);

/** A joined case or particle on a syllable that continues the phrase: ཚོའི, ཚོར, རང་གིས … (ང + ཚོའི is "our", not a subject). */
function continuesWithCase(t: string): boolean {
  const stem = t.replace(/(འི|འང|ས|ར)$/, '');
  return stem !== t && ['ཚོ', 'རང', 'མོ', 'དེ', 'འདི'].includes(stem);
}

/** ལས, ན and ཡི after a subject can start a word (ལས་ཀ work, ལས་བྱེད staff, ན་ནིང last year, ཡི་གེ letter): then they are not a case particle. */
const WORD_AFTER: Record<string, ReadonlySet<string>> = {
  ལས: new Set(['ཀ', 'འགན', 'བྱེད', 'ཁུངས', 'དོན', 'འགུལ', 'རིགས', 'སྣེ', 'མི']),
  ན: new Set(['ནིང', 'ཚ']),
  ཡི: new Set(['གེ', 'གེའི', 'གེར', 'གེས', 'ཙི', 'རང', 'མུག', 'དམ', 'དྭགས']),
};
const startsWord = (ctx: RuleContext, s: Syl): boolean => WORD_AFTER[s.t]?.has(ctx.next(s.i)?.t ?? '') ?? false;
const CONCESSIVES = new Set(['ཡང', 'ཀྱང', 'འང']);
/** After one of these a subject can still start: a place or time phrase came first (ཁྲོམ་ནས་ང…, ལམ་བར་དུ་ཁོང…, ང་ལ་ཨ་མ…). */
const BEFORE_LATE_SUBJECT = new Set(['དུ', 'ཏུ', 'སུ', 'ནས', 'ལ', 'དུས', 'རྗེས', 'ནང', 'སྐབས']);

/** A bare pronoun / person phrase that can be a doer: what follows it does not make it a topic, receiver, owner or part of a longer phrase. */
function bareDoer(ctx: RuleContext, subj: Subject, main: number): boolean {
  const after = ctx.next(subj.end);
  // straight before the verb a bare noun is its object far more often than its doer (ཨ་མ་བསྐྱལ "took mother")
  if (!after || after.i >= main) return false;
  // a one-syllable noun (མི, བུ, ཕ) is too often the start of another word: it needs ཚོ / དེ after it
  if (subj.start === subj.end && ONE_SYLLABLE_NOUNS.has(subj.head)) return false;
  if (after.t === 'ཁ' && ctx.next(after.i)?.t === 'ཤས') return false; // …ཁ་ཤས "some of …"
  // ང་ལ, ང་ནི, ངའི, ང་དང: a topic, a receiver, an owner or a list is not a bare doer ("too" is fine: ང་ཡང)
  if (CASE_PARTICLES.has(after.t) && !CONCESSIVES.has(after.t) && !startsWord(ctx, after)) return false;
  if (continuesWithCase(after.t) || PHRASE_CONTINUES.has(after.t)) return false;
  // ཉོ་མཁན་ཉུང་བ "buyers are few": the word is described, it does nothing
  if ((LEX.ADJECTIVE_STEMS.has(after.t) || LEX.COMPARE_ADJECTIVES.has(after.t)) && ['བ', 'པ', 'ཞིང', 'ཅིང', 'ཤིང'].includes(ctx.next(after.i)?.t ?? '')) return false;
  return !(subj.kind === 'pronoun' && subj.tail === 0 && AFTER_PRONOUN_WORD.has(after.t));
}

/**
 * The bare subject of the clause part start..main: at its start (after time words), or a little later after
 * a genitive phrase (ཁོའི་ཨ་ཇོ), a place / time phrase (ཁྲོམ་ནས་ང), or a title before a name (ལས་བྱེད་གསར་པ་སྒྲོལ་དཀར).
 * `first` is true for a subject right at the start.
 */
function findBareSubject(ctx: RuleContext, start: number, main: number): { subj: Subject; first: boolean } | null {
  let i = start;
  for (let k = 0; k < 3; k++) {
    const adv = wordStartingAt(ctx, i, LEX.LEADING_ADVERBS, main - 1, 3);
    if (adv < 0 || !ctx.next(adv)) break;
    i = adv + 1;
  }
  const tryAt = (j: number, personOnly: boolean): Subject | null => {
    const c = subjectAt(ctx, j, main - 1);
    return c && !(personOnly && c.kind !== 'person') && bareDoer(ctx, c, main) ? c : null;
  };
  const head = tryAt(i, false);
  if (head) return { subj: head, first: true };
  let plain = true; // no case particle and no verb so far: the words before a name are its title
  for (let j = i; j < Math.min(i + 7, main - 2); j++) {
    const t = ctx.syls[j].t;
    if (ergativeAt(ctx, j) || !ctx.next(j)) return null;
    let cand: Subject | null = null;
    if (/འི$/.test(t) || SEP_GENITIVE.has(t)) cand = tryAt(j + 1, true);
    else if (BEFORE_LATE_SUBJECT.has(t) || wordEndingAt(ctx, j, LEX.LEADING_ADVERBS, undefined, 3) >= 0) cand = tryAt(j + 1, false);
    else if (plain && !CASE_PARTICLES.has(t) && wordStartingAt(ctx, j + 1, LEX.NAMES, main - 1, 3) >= 0) cand = tryAt(j + 1, true);
    if (cand) return { subj: cand, first: false };
    if (CASE_PARTICLES.has(t) || verbInUse(ctx, j)) plain = false;
  }
  return null;
}

/** A transitive verb in the past: from the verb table, "finished" after any transitive stem, or the extra list. */
function finishedTransitive(verb: string, ending: string, linked: boolean): boolean {
  const completive = ending.startsWith('ཚར') || ending.startsWith('ཟིན'); // ཀློག་ཚར་བ་ཡིན shows the past whatever the stem
  if (!(pastTransitive(verb) || LEX.EXTRA_PAST_TRANSITIVE.has(verb) || (completive && transitiveVerb(verb)))) return false;
  if (PAST_ENDINGS.has(ending)) return true;
  // no ending: before "…ཞིང" a stem that is not also the present (སྤྲད་ཅིང); at the clause end only a pure past stem (བྲིས, not བཤད)
  const alsoPresent = stemUses(verb).some((u) => u.slots.has('present'));
  return ending === '' && (linked ? !alsoPresent : pastOnly(verb) || LEX.EXTRA_PAST_TRANSITIVE.has(verb));
}

/**
 * Missing ergative (CASE-NEW-01; the reviewed data's largest case error): a pronoun or person with no
 * ergative, and its clause ends in the PAST of a transitive verb (ང་ཁ་ལག་བཟས་པ་ཡིན → ངས). The research
 * (01-cases-particles §4) treats the ergative as required exactly there.
 *   AUTO  first person at the clause start + past transitive stem + པ་ཡིན, no other verb between: པ་ཡིན is
 *         the intentional past, so the first person is the doer and cannot be the thing acted on;
 *   FLAG  every other subject and past ending (ཁོ་…བཟས་པ་རེད can be "he was eaten" in the right context).
 * Not reported: present / future clauses (the ergative is optional there), a subject followed by ནི / ལ /
 * a genitive, a clause that already has an ergative (object in front: ཁོ་ངས་མཐོང), a bare noun straight
 * before the verb (its object), a clause with an intransitive or unknown verb between subject and main
 * verb (ང་ཁྱིམ་ལ་ལོག་ནས་…བཟས: the bare subject can belong to "went home").
 */
function detectMissingErgative(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const [first, last] of clauseRanges(ctx)) {
    // split the clause after "verb + ཞིང / ཅིང / ཤིང / པས": each part can have its own subject
    const parts: Array<{ start: number; end: number; linked: boolean }> = [];
    let start = first;
    for (let j = first + 1; j < last; j++) {
      if (CLAUSE_LINKS.has(ctx.syls[j].t) && isVerbish(ctx.syls[j - 1].t) && ctx.prev(j)) { parts.push({ start, end: j - 1, linked: true }); start = j + 1; }
    }
    parts.push({ start, end: last, linked: false });

    for (const part of parts) {
      // the main verb first: cheap, and most clauses stop here
      let main = part.end;
      let ending = '';
      if (!part.linked) {
        const vg = verbGroup(ctx, part.start, part.end);
        if (!vg) continue;
        main = vg.main;
        ending = vg.ending;
      }
      const verb = ctx.syls[main].t;
      if (!finishedTransitive(verb, ending, part.linked)) continue;
      // ཟེར་བ་རེད "is called" (ཁོ་མོ་སྒྲོལ་མ་ཟེར་བ་རེད) and hearsay ཟེར take no ergative (rule-case drafts, 2026-11-30)
      if (verb === 'ཟེར') continue;
      const found = findBareSubject(ctx, part.start, main);
      if (!found) continue;
      const { subj } = found;
      // …པ་ཡིན says "I / we did it on purpose": a bare third person before it is the one acted on (ཨ་མ་སྨན་ཁང་དུ་བསྐྱལ་བ་ཡིན
      // "(I) took mother to the hospital"), the doer is the unspoken "I"
      if (INTENTIONAL_PAST.has(ending) && !LEX.FIRST_PERSON.has(subj.head)) continue;
      // after "…ཞིང" a bare ཁོ / ཁོང is as often the one acted on by the same doer (རྒན་ལགས་ཀྱིས་…གནང་ཞིང་ཁོ་…བཅུག)
      if (part.start !== first && subj.kind === 'pronoun' && !LEX.FIRST_PERSON.has(subj.head)) continue;

      let blocked = false;
      let chained = false;
      for (let j = subj.end + 1; j < main && !blocked; j++) {
        // another ergative in the clause: the bare word is the object put in front (ཁོ་ངས་མཐོང་བྱུང)
        if (ergativeAt(ctx, j) || ctx.syls[j].sep !== 'tsheg') blocked = true;
        // another verb between: fine when it is transitive too (བྲིས་ནས་ཕུལ་བ་ཡིན: one doer for both); after an
        // intransitive or unknown verb the bare subject can belong to that verb (ང་ཁྱིམ་ལ་ལོག་ནས་…བཟས)
        if (chainVerbAt(ctx, j)) {
          chained = true;
          if (!(transitiveVerb(ctx.syls[j].t) || LEX.EXTRA_PAST_TRANSITIVE.has(ctx.syls[j].t))) blocked = true;
        }
        // a quotation between ("ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ" ཞེས་དྲིས): the bare word is the subject inside the quote
        if (LEX.QUOTE_WORDS.has(ctx.syls[j].t)) blocked = true;
        // "…ཉུང་བ་དང་…ཕྱེ་བ": two nominalised clauses joined by དང
        if (ctx.syls[j].t === 'དང' && ['པ', 'བ'].includes(ctx.syls[j - 1].t) && isVerbish(ctx.syls[j - 2].t)) blocked = true;
      }
      if (blocked) continue;

      const lastSyl = ctx.syls[subj.end];
      const cls = finalClass(lastSyl.t);
      if (!cls) continue;
      let fixed = isOpen(cls) ? joinS(lastSyl.t) : `${lastSyl.t}་${ergativeFor(cls)}`;
      let end = lastSyl.e;
      // ང་ཡང → ངས་ཀྱང: every ergative ends in ས, and after ས "too" is ཀྱང
      const after = ctx.syls[subj.end + 1];
      if (CONCESSIVES.has(after.t)) { fixed += '་ཀྱང'; end = after.e; }
      const strict = found.first && !part.linked && !chained && subj.tail === 0 && LEX.FIRST_PERSON.has(subj.head) && INTENTIONAL_PAST.has(ending) && pastTransitive(verb);
      out.push(finding('CASE-NEW-01', strict ? 'auto' : 'flag', lastSyl.s, end, [fixed], 'missing_ergative',
        `The one who did a finished action (${verb}) takes the ergative: ${fixed}.`));
    }
  }
  return out;
}

// ───────────────────────────── la-don, ནས / ལས ─────────────────────────────

/**
 * CASE-17: a destination straight before a motion verb with no la-don (སློབ་གྲྭ་འགྲོ → སློབ་གྲྭར་འགྲོ, ཁྲོམ་འགྲོ →
 * ཁྲོམ་ལ་འགྲོ), and a purpose clause without it (ཉོ་བ་ཕྱིན → ཉོ་བར་ཕྱིན). FLAG: speech leaves the la-don out.
 */
function detectMissingLadon(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    if (!LEX.MOTION_TO.has(s.t)) continue;
    const p = ctx.prev(s.i);
    if (!p) continue;
    const n = ctx.next(s.i);
    // འགྲོ་ལམ "route", འགྲོ་གྲོན / འགྲོ་སོང "expenses": a noun, the place word belongs to it (འགྲོ་མཁན is not: the goer still goes somewhere)
    if (n && (LEX.MOTION_NOUN_ENDINGS.has(n.t) || (s.t === 'འགྲོ' && n.t === 'སོང'))) continue;
    const cls = finalClass(p.t);
    if (!cls) continue;

    // purpose: verb + པ / བ + motion verb
    const v = ctx.prev(s.i, 2);
    // ལྟ་བ "view", འགྲོ་བ "beings", འཚོ་བ "life": everyday nouns, not "in order to"
    if ((p.t === 'པ' || p.t === 'བ') && v && isTableVerb(v.t) && !LEX.VERBAL_NOUN_STEMS.has(v.t) && stemUses(v.t).some((u) => u.slots.has('present') && u.v.transitive === true)) {
      out.push(finding('CASE-17', 'flag', p.s, p.e, [`${p.t}ར`], 'missing_ladon', `"In order to" before a motion verb takes the la-don: ${v.t}་${p.t}ར་${s.t}.`));
      continue;
    }
    if (placeEndingAt(ctx, p.i) < 0) continue;
    const want = ladonFor(cls);
    const options = want === null ? [joinR(p.t), `${p.t}་ལ`] : want === 'སུ' ? [`${p.t}་སུ`, `${p.t}་ལ`] : [`${p.t}་ལ`, `${p.t}་${want}`];
    out.push(finding('CASE-17', 'flag', p.s, p.e, options, 'missing_ladon', `A destination before "${s.t}" takes the la-don: ${options[0]}.`));
  }
  return out;
}

/**
 * CASE-18: a clock time without ལ (ཕྱི་དྲོ་ཆུ་ཚོད་གསུམ་ཚོགས་འདུ་འཚོགས → གསུམ་ལ). Only a time that cannot be a
 * length of time: an ordinal (ཆུ་ཚོད་དགུ་པ) or one after a part of the day. "ཆུ་ཚོད་གཉིས" alone is "two hours".
 */
function detectClockTime(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    if (s.t !== 'ཆུ' || ctx.next(s.i)?.t !== 'ཚོད') continue;
    let k = s.i + 2;
    if (!ctx.next(s.i + 1) || !LEX.isNumber(ctx.syls[k].t)) continue;
    while (ctx.next(k) && LEX.isNumber(ctx.syls[k + 1].t)) k++;
    let ordinal = false;
    if (ctx.next(k)?.t === 'པ') { k++; ordinal = true; }
    const n = ctx.next(k);
    if (!n) continue; // the time ends the clause (a heading, an answer)
    const dayPart = s.i > 0 && ctx.prev(s.i) !== null && wordEndingAt(ctx, s.i - 1, LEX.DAY_PARTS, undefined, 2) >= 0;
    if (!ordinal && !dayPart) continue;
    // ནས "from", བར "until", ཙམ "about", རིང "for", ཡིན / རེད "it is", དང་ཕྱེད་ཀ "and a half" …
    if (LEX.AFTER_CLOCK_TIME.has(n.t) || LEX.isNumber(n.t)) continue;
    const t = ctx.syls[k];
    // A clock time is an ordinal: ཆུ་ཚོད་བདུན་པར / བདུན་པ་ལ "at seven o'clock" (reviewer, 2026-12-02; བདུན་ལ was not their answer)
    const options = ordinal ? ['པར', 'པ་ལ'] : [`${t.t}་པར`, `${t.t}་པ་ལ`];
    out.push(finding('CASE-18', 'flag', t.s, t.e, options, 'missing_ladon', `A clock time is an ordinal and takes ར or ལ ("at"): ${ctx.text.slice(s.s, t.s)}${options[0]}.`));
  }
  return out;
}

/** After a comparison adjective: the comparative ending (ཆེ་བ, ཆེ་ག). */
const COMPARATIVE_ENDINGS = new Set(['བ', 'བའི', 'བར', 'ག', 'གི']);

/**
 * CASE-19: ནས written for "than" (ང་ནས་ཆེ་བ → ང་ལས་ཆེ་བ), and CASE-20: ལས written for "from" a place before a
 * motion verb (ལྷ་ས་ལས་ཡོང → ལྷ་ས་ནས་ཡོང; literary Tibetan allows ལས there). FLAG.
 */
function detectFromThan(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const p = ctx.prev(s.i);
    const n = ctx.next(s.i);
    if (!p || !n) continue;
    if (s.t === 'ནས') {
      // ནང་ནས་ཆེ་ཤོས "the biggest among": correct; after a verb ནས is "and then"
      if (LEX.AMONG_WORDS.has(p.t) || isVerbish(p.t)) continue;
      let adj: Syl | null = n;
      // "ལོ་གཉིས་ཆེ" two years older: a measure between
      if (n.t === 'ལོ' && LEX.isNumber(ctx.next(n.i)?.t ?? '')) adj = ctx.next(n.i, 2);
      if (!adj || !LEX.COMPARE_ADJECTIVES.has(adj.t)) continue;
      const end = ctx.next(adj.i);
      // ཆེ་བ / ཆེ་ག or the bare stem at the clause end is a comparison; ཆེན་པོ, མང་པོ, ཆེ་ཤོས are not
      if (end ? !COMPARATIVE_ENDINGS.has(end.t) : !adj.clauseEnd) continue;
      out.push(finding('CASE-19', 'flag', s.s, s.e, ['ལས'], 'wrong_case', `"Than" in a comparison is ལས, not ནས (ནས is "from").`));
    } else if (s.t === 'ལས') {
      if (!LEX.MOTION_FROM.has(n.t) || placeEndingAt(ctx, p.i) < 0) continue;
      const after = ctx.next(n.i);
      if (after && LEX.MOTION_NOUN_ENDINGS.has(after.t)) continue;
      out.push(finding('CASE-20', 'flag', s.s, s.e, ['ནས'], 'wrong_case', `"From" a place before "${n.t}" is usually ནས; ལས is the literary form.`));
    }
  }
  return out;
}

// ───────────────────────────── verse forms, genitive for ergative ─────────────────────────────

/** Syllables that follow ཡི inside a word: ཡི་གེ letter, ཡི་ཙི a little, ཡི་རང rejoice, ཡི་མུག despair … (as in ../particles.ts). */
const AFTER_YI_WORD = new Set(['གེ', 'གི', 'ཙི', 'རང', 'མུག', 'དམ', 'དྭགས', 'ག', 'གེའི', 'གེར', 'གེས']);

/**
 * CASE-22: the verse forms ཡི / ཡིས after an open syllable in prose (ཁོ་ཡི → ཁོའི). Style only: FLAG, and
 * nothing at all in verse (lines that end in "། །").
 */
function detectVerseForms(ctx: RuleContext): RuleFinding[] {
  if (/།\s*།|༎/.test(ctx.text)) return []; // verse: the full forms keep the metre
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    if (s.t !== 'ཡི' && s.t !== 'ཡིས') continue;
    const p = ctx.prev(s.i);
    if (!p || p.t === 'ཡི') continue;
    const cls = finalClass(p.t);
    if (!cls || !isOpen(cls)) continue; // after a closed syllable the legacy rule corrects it
    // one-syllable nouns keep the full form in prose too (མི་ཡིས, ཆུ་ཡིས: clearer than མིས, ཆུས): only pronouns and the plural ཚོ
    if (p.t !== 'ཚོ' && wordEndingAt(ctx, p.i, LEX.PRONOUNS, undefined, 3) < 0) continue;
    const n = ctx.next(s.i);
    if (s.t === 'ཡི' && n && (AFTER_YI_WORD.has(n.t) || AUXILIARIES.has(n.t))) continue;
    if (s.t === 'ཡིས' && !n) continue; // imperative གྱིས / ཡིས at the clause end
    const joined = s.t === 'ཡི' ? joinGenitive(p.t) : joinS(p.t);
    out.push(finding('CASE-22', 'flag', p.s, s.e, [joined], 'verse_form', `${s.t} after a vowel is the verse form; in prose the particle joins the syllable: ${joined}.`));
  }
  return out;
}

/** After a past verb: the clause ends, or an auxiliary follows. Shows the stem is used as a verb, not a noun (ཁོའི་བཤད་པ "his talk"). */
function pastVerbEnds(ctx: RuleContext, j: number): boolean {
  const n = ctx.next(j);
  if (!n) return ctx.syls[j].clauseEnd;
  if (['སོང', 'བྱུང', 'ཚར', 'ཟིན'].includes(n.t)) return true;
  return (n.t === 'པ' || n.t === 'བ') && COPULAS.has(ctx.next(n.i)?.t ?? '') && ctx.syls[n.i + 1].clauseEnd;
}

/**
 * CASE-23: a pronoun with the genitive straight before a past transitive verb (ཁོང་གི་བྲིས་སོང → ཁོང་གིས).
 * A genitive is followed by a noun; before a verb the writer meant the ergative. FLAG (a few stems are
 * also nouns).
 */
function detectGenitiveForErgative(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const v = ctx.next(s.i);
    if (!v || !pastTransitive(v.t) || !pastOnly(v.t) || !pastVerbEnds(ctx, v.i)) continue;
    if (SEP_GENITIVE.has(s.t) && s.t !== 'ཡི') {
      const p = ctx.prev(s.i);
      if (!p || wordEndingAt(ctx, p.i, LEX.PRONOUNS, undefined, 3) < 0) continue;
      out.push(finding('CASE-23', 'flag', s.s, s.e, [`${s.t}ས`], 'wrong_case', `A genitive (${s.t}) cannot stand before the verb "${v.t}": the doer takes the ergative ${s.t}ས.`));
    } else if (/འི$/.test(s.t)) {
      const stem = s.t.slice(0, -2);
      if (wordEndingAt(ctx, s.i, LEX.PRONOUNS, stem, 3) < 0) continue;
      out.push(finding('CASE-23', 'flag', s.s, s.e, [`${stem}ས`], 'wrong_case', `A genitive (${s.t}) cannot stand before the verb "${v.t}": the doer takes the ergative ${stem}ས.`));
    }
  }
  return out;
}

/** Countries, regions and cities: names that are rarely the doer of a sentence. */
const PLACE_NAMES: ReadonlyArray<string> = [
  'བོད', 'འབྲུག', 'རྒྱ་གར', 'རྒྱ་ནག', 'བལ་ཡུལ', 'ལྷ་ས', 'ཨ་རི', 'དབྱིན་ཇི', 'ཉི་ཧོང', 'ཧོར', 'ལ་དྭགས', 'མདོ་སྨད', 'མདོ་སྟོད', 'དབུས་གཙང',
  'ཨ་མདོ', 'གཞིས་ཀ་རྩེ', 'པེ་ཅིན', 'དྷ་རམ་ས་ལ', 'རྡོ་རྗེ་གདན', 'ཀ་ན་ཌ', 'ཡུ་རོབ', 'ཧྥ་རན་སི', 'འཇར་མན', 'རི་ཤི', 'ཀོ་རི',
];
/** Nouns that are "X's …" after a place: the history, culture, language, people … of a country. */
const OF_A_PLACE: ReadonlyArray<string> = [
  'ལོ་རྒྱུས', 'རིག་གཞུང', 'སྐད་ཡིག', 'སྐད', 'མི་མང', 'མི་རིགས', 'ས་ཁུལ', 'རྒྱལ་ས', 'ས་བབས', 'གནམ་གཤིས', 'ཟས་རིགས', 'སྲོལ་རྒྱུན',
  'ཆོས་ལུགས', 'གྲོང་ཁྱེར', 'ཡུལ་ཕྱོགས', 'རི་ཆུ', 'དཔལ་འབྱོར', 'མཛེས་ལྗོངས', 'ཁ་ཟས', 'གོས་ཆས', 'ཡིག་རིགས', 'ས་ཁྲ', 'རྒྱལ་དར',
];
const ERG_TO_GEN: Readonly<Record<string, string>> = { གིས: 'གི', ཀྱིས: 'ཀྱི', གྱིས: 'གྱི', ཡིས: 'ཡི' };

/**
 * CASE-24 (AUTO): a place name + ergative + a noun that belongs to the place: the genitive was meant.
 * འབྲུག་གིས་ལོ་རྒྱུས → འབྲུག་གི་ལོ་རྒྱུས "the history of Bhutan" (reviewer round 2, 2026-11-30). The noun list is
 * the guard: a country can be a doer (རྒྱ་ནག་གིས་…བཟོས), but not of "history" or "language" right after it.
 */
function detectErgativeForGenitive(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const gen = ERG_TO_GEN[s.t];
    if (!gen || s.guarded) continue;
    const p = ctx.prev(s.i);
    if (!p || p.sep !== 'tsheg') continue;
    const place = PLACE_NAMES.find((w) => {
      const n = w.split('་').length;
      return s.i - n >= 0 && ctx.wordAt(s.i - n, w);
    });
    if (!place || s.sep !== 'tsheg') continue;
    const nx = ctx.next(s.i);
    if (!nx || !OF_A_PLACE.some((w) => ctx.wordAt(nx.i, w))) continue;
    out.push(finding('CASE-24', 'auto', s.s, s.e, [gen], 'wrong_case', `"${place}'s …": before a noun that belongs to the place, use the genitive ${gen}, not the ergative ${s.t}.`));
  }
  return out;
}

// ───────────────────────────── the rule list ─────────────────────────────

const rule = (id: string, group: 'particle' | 'case', detect: (ctx: RuleContext) => RuleFinding[]): TibetanRule => ({ id, group, detect });

/**
 * In priority order: the letter-level fixes first, then the case flags. One detector can report under
 * several catalogue ids (the finding's ruleId is the precise one): CASE-11 also reports CASE-12, CASE-15
 * also CASE-16 and CASE-21, CASE-19 also CASE-20.
 */
export const CASE_RULES: TibetanRule[] = [
  rule('CASE-03', 'particle', (ctx) => [...detectLadonSu(ctx), ...detectLadonBeforeNegation(ctx)]),
  rule('CASE-07', 'particle', detectConnective),
  rule('CASE-08', 'particle', detectLhagBcas),
  rule('CASE-09', 'particle', detectQuotative),
  rule('CASE-10', 'particle', detectIndefinite),
  rule('CASE-11', 'particle', detectFinalParticles),
  rule('CASE-14', 'particle', detectNominaliser),
  rule('CASE-NEW-01', 'case', detectMissingErgative),
  rule('CASE-15', 'case', detectExtraErgative),
  rule('CASE-17', 'case', detectMissingLadon),
  rule('CASE-18', 'case', detectClockTime),
  rule('CASE-19', 'case', detectFromThan),
  rule('CASE-22', 'case', detectVerseForms),
  rule('CASE-23', 'case', detectGenitiveForErgative),
  rule('CASE-24', 'case', detectErgativeForGenitive),
];
