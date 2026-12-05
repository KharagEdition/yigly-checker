/**
 * Word-order rules. Catalogue: docs/ai-models/TIBETAN-GRAMMAR-RULES.md §5.4; research:
 * tibetan-rules/research/03-honorifics-order.md §4.
 *
 *   ORDER-01  nothing but final particles may follow the sentence-final auxiliary (FLAG, with the reordered clause)
 *   ORDER-02  with "verb + གི + auxiliary" the negative goes on the auxiliary (FLAG)
 *   ORDER-04  the negative goes before the verb part of a noun + verb compound (AUTO for listed compounds)
 * ORDER-05 / 06 (numeral, genitive order) are not coded: too many correct exceptions.
 */
import type { RuleContext, RuleFinding, TibetanRule } from './types';
import { CONNECTORS, negBeforeCompound, verbPhraseStart } from './verbs';
import { COMMON_WORDS } from '../data/common-words';
import { VERBS, VERB_CLASS } from '../data/verbs';
import { clauseBounds, clausePeople, endsSubjectOrTime, hasRole, isPlainVerb, isTableVerb, shadSafe, subjectPrefixEnd, timeWords } from './verb-lexicon';

const tx = (ctx: RuleContext, i: number, n = 1): string => ctx.next(i, n)?.t ?? '';

/** Table forms that are not safely the verb of a sentence-final verb phrase. */
const NOT_A_FINAL_VERB: ReadonlySet<string> = new Set(['སེམས', 'སྐོར', 'རྩེ', 'ན', 'གང', 'ཞིག', 'ཚིག', 'ཁོང', 'ཆོས', 'གསུང', 'འདུག', 'སོང', 'བྱུང', 'དགོས']);

/**
 * Last syllable of the finite verb phrase that starts at verb i, or -1:
 * verb + གི + ཡོད / ཡིན / རེད / འདུག (+ རེད, + negative), verb + པ་ཡིན / པ་རེད, past verb + སོང / བྱུང.
 */
function finiteEnd(ctx: RuleContext, i: number): number {
  const v = ctx.syls[i].t;
  if (!isTableVerb(v) || NOT_A_FINAL_VERB.has(v)) return -1;
  const n1 = tx(ctx, i);
  const n2 = tx(ctx, i, 2);
  if (CONNECTORS.has(n1)) {
    if (['ཡོད', 'མེད'].includes(n2)) {
      if (tx(ctx, i, 3) === 'རེད') return i + 3;
      if (tx(ctx, i, 3) === 'མ' && tx(ctx, i, 4) === 'རེད') return i + 4;
      return i + 2;
    }
    if (['ཡིན', 'རེད', 'འདུག', 'མིན'].includes(n2)) return i + 2;
    if (['མ', 'མི'].includes(n2) && ['རེད', 'འདུག'].includes(tx(ctx, i, 3))) return i + 3;
    return -1;
  }
  if ((n1 === 'པ' || n1 === 'བ') && ['ཡིན', 'རེད'].includes(n2)) return i + 2;
  // before སོང / བྱུང only a past stem is a verb for sure (འགྲོ་སོང is the noun "expense")
  if ((n1 === 'སོང' || n1 === 'བྱུང') && hasRole(v, 'past')) return i + 1;
  return -1;
}

/**
 * What may follow an auxiliary inside a sentence: nominalisers, connectives, question and final particles,
 * quotation markers, a second auxiliary. A tail that starts with one of these is a continuation, not a stray phrase.
 */
const CONTINUES: ReadonlySet<string> = new Set([
  'པ', 'བ', 'པའི', 'བའི', 'པར', 'བར', 'པས', 'བས', 'ན', 'ནས', 'ནའང', 'ཀྱང', 'ཡང', 'འང', 'དང', 'ཏེ', 'སྟེ', 'དེ', 'ཅིང', 'ཞིང', 'ཤིང', 'གིན', 'བཞིན',
  'མཁན', 'རྒྱུ', 'ཙང', 'ཟེར', 'ཞེས', 'ཅེས', 'ལབ', 'གམ', 'ངམ', 'དམ', 'ནམ', 'བམ', 'མམ', 'འམ', 'རམ', 'ལམ', 'སམ', 'ཏམ', 'ག', 'ཀ', 'ས', 'སའི', 'སར',
  'ལགས', 'ཨ', 'ཞུ', 'དུས', 'སྐབས', 'རྗེས', 'ཚེ', 'ལ', 'སྟབས', 'ཙམ', 'མིན', 'མེད', 'ཡོད', 'རེད', 'ཡིན', 'འདུག', 'གི', 'ཀྱི', 'གྱི', 'རུང', 'མོད',
  'ཤག', 'ཉེན', 'སྲིད', 'ངེས', 'འདྲ', 'ཚོད', 'ལུགས', 'ཚུལ', 'སྐོར', 'མུས', 'གོ', 'ངོ', 'དོ', 'ནོ', 'བོ', 'མོ', 'འོ', 'རོ', 'སོ', 'ཏོ', 'ཅེས', 'སྙམ',
  'མ', 'མི', 'ཡ', 'ཐལ', 'ཚར', 'མྱོང', 'ཐུབ', 'ཆོག', 'དགོས', 'སོང', 'བྱུང', 'གཤིས', 'རྐྱེན', 'ཐོག', 'ཁར', 'རིང', 'ཤུལ', 'མཚམས',
]);
/** A tail that holds one of these is another clause (a missing shad), not a phrase to move. */
const VERBAL: ReadonlySet<string> = new Set(['ཡིན', 'རེད', 'ཡོད', 'འདུག', 'མེད', 'མིན', 'སོང', 'བྱུང', 'ཟེར', 'ཡོང', 'དགོས', 'ཐུབ', 'ཆོག', 'ཞེས', 'ཅེས', 'ན', 'ནས']);
/** Case and postposition endings of a time / place / companion phrase. */
const PHRASE_END: ReadonlySet<string> = new Set(['ལ', 'དུ', 'ཏུ', 'སུ', 'རུ']);
/** Words that start a time phrase but are not in the tense lists: clock time, "all day", parts of the day. */
const TIME_STARTS: ReadonlyArray<string> = ['ཆུ་ཚོད', 'ཉིན་གང', 'མཚན་གང', 'དགོང་མོ', 'ཞོགས་པ', 'སྔ་དྲོ', 'ཕྱི་དྲོ', 'ཉིན་གུང', 'མཚན་མོ', 'ལོ', 'ཟླ་བ', 'གཟའ'];
/** Manner adverbs: they go straight before the verb. */
const MANNER: ReadonlySet<string> = new Set(['ཡག་པོ', 'མགྱོགས་པོ', 'ག་ལེར', 'ལེགས་པོ', 'ཏོག་ཙམ', 'ཞེ་དྲགས', 'མང་པོ', 'ཧ་ཅང']);
const INDEFINITE: ReadonlySet<string> = new Set(['ཞིག', 'ཅིག', 'ཤིག']);
const AFTER_VERB: ReadonlySet<string> = new Set(['གི', 'ཀྱི', 'གྱི', 'པ', 'བ', 'རྒྱུ', 'དང', 'རོགས', 'ཤིག']);
const MAX_TAIL = 8;
/** ངས, ཁོས, ཁོང་གིས …: a syllable that is (or ends in) the ergative. */
const ERGATIVE_SYLLABLE: ReadonlySet<string> = new Set(['ངས', 'ཁོས', 'ཁྱོས', 'མོས', 'ཚོས', 'གིས', 'ཀྱིས', 'གྱིས', 'ཡིས']);
const isTransitive = (form: string): boolean =>
  VERB_CLASS[form] === 'transitive' || VERBS.some((x) => x.transitive && [x.present, x.past, x.future, ...x.presentVariants, ...x.pastVariants].includes(form));

type TailKind = 'time' | 'phrase' | 'manner' | 'object' | 'bare' | null;

/** What the syllables e+1..b after a finite verb phrase are, when they are clearly one stray phrase. */
function tailKind(ctx: RuleContext, e: number, b: number): TailKind {
  const n = b - e;
  if (n < 1 || n > MAX_TAIL) return null;
  // དེ་རིང, ད་ལྟ … start with a syllable that is otherwise a connective, so a listed time word is checked first
  const listedTime = timeWords(ctx, e + 1, b).some((w) => w.i === e + 1);
  if (!listedTime && CONTINUES.has(ctx.syls[e + 1].t)) return null;
  for (let k = e + 1; k <= b; k++) {
    // every syllable tsheg-linked, no verb or auxiliary inside (that would be a second sentence), not protected
    if (k > e + 1 && ctx.syls[k - 1].sep !== 'tsheg') return null;
    if (VERBAL.has(ctx.syls[k].t) || ctx.syls[k].guarded) return null;
    // a verb that ends the tail or carries an auxiliary is a second sentence; ཟ in ཟ་ཁང "restaurant" is not
    if (isPlainVerb(ctx.syls[k].t) && (k === b || AFTER_VERB.has(ctx.syls[k + 1].t))) return null;
  }
  if (ctx.syls[e].sep !== 'tsheg') return null;
  const last = ctx.syls[b].t;
  if (MANNER.has(ctx.join(e + 1, b))) return 'manner';
  if (listedTime && (PHRASE_END.has(last) || n <= 4)) return 'time';
  // ལོ alone after a verb is the hearsay particle, so these need a second syllable
  if (n >= 2 && TIME_STARTS.some((w) => ctx.wordAt(e + 1, w)) && (PHRASE_END.has(last) || n <= 4)) return 'time';
  if (PHRASE_END.has(last) && n >= 2) return 'phrase';
  // the la-don joined to a known word (ལྷ་ས + ར = ལྷ་སར) ends a place phrase too; a word that just ends in ར (གསར) does not
  if (n >= 2 && last.endsWith('ར') && COMMON_WORDS.has(`${ctx.join(e + 1, b - 1)}་${last.slice(0, -1)}`)) return 'phrase';
  if (INDEFINITE.has(last) && n >= 2 && n <= 6) return 'object';
  // a bare everyday noun (ཁ་ལག, དེབ) closing the sentence: the caller checks that the verb takes an object
  if (n <= 3 && ctx.syls[b].clauseEnd && COMMON_WORDS.has(ctx.join(e + 1, b))) return 'bare';
  return null;
}

/** ORDER-01: a phrase after the sentence-final verb phrase, before the shad. */
function afterFinalVerb(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  let doneClause = -1;
  for (const v of ctx.syls) {
    if (v.clause === doneClause) continue;
    const e = finiteEnd(ctx, v.i);
    if (e < 0 || ctx.syls[e].clauseEnd) continue;
    const [a, b] = clauseBounds(ctx, v.i);
    let kind = tailKind(ctx, e, b);
    if (!kind) continue;
    const [a0] = clauseBounds(ctx, v.i);
    // ངས་ཟོས་པ་ཡིན་ཁ་ལག → ངས་ཁ་ལག་ཟོས་པ་ཡིན (reviewer round 2, 2026-11-30): a noun after the final verb is its object
    // only when the verb takes one and the doer is already named with the ergative (else it may start a new sentence)
    if (kind === 'bare') {
      if (!isTransitive(v.t) || !ctx.syls.slice(a0, v.i).some((s) => ERGATIVE_SYLLABLE.has(s.t))) continue;
      kind = 'object';
    }
    doneClause = v.clause;
    const tail = ctx.text.slice(ctx.syls[e + 1].s, ctx.syls[b].e);
    // a manner adverb goes straight before the verb; other phrases after the subject and the leading time words
    const prefix = subjectPrefixEnd(ctx, a, b);
    const p = kind === 'manner' ? v.i : Math.min(prefix, v.i);
    const moved = `${tail}་${ctx.text.slice(ctx.syls[p].s, ctx.syls[e].e)}`;
    const options = [moved];
    // no pronoun or time word leads the clause, so where the subject ends is unknown: also offer "right before the verb phrase"
    const phrase = verbPhraseStart(ctx, v.i);
    if (kind !== 'manner' && p === a && phrase > a) options.push(`${ctx.text.slice(ctx.syls[a].s, ctx.syls[phrase].s)}${tail}་${ctx.text.slice(ctx.syls[phrase].s, ctx.syls[e].e)}`);
    const fixed = shadSafe(ctx, p, b, options);
    const what = kind === 'time' ? 'The time phrase' : kind === 'manner' ? 'The adverb' : kind === 'object' ? 'The object' : 'The phrase';
    out.push({
      ruleId: 'ORDER-01', action: 'flag', start: fixed.start, end: fixed.end, replacement: fixed.options[0], options: fixed.options, type: 'grammar', subtype: 'word_order',
      explanation: `${what} ${tail} must come before the verb: the verb and its auxiliary (${ctx.join(v.i, e)}) end the sentence.`,
    });
  }
  return out;
}

/** Before མི these make a noun (བོད་མི, ཁྱིམ་མི) or show that མི is "person" (མི་དེ, མང་པོ). */
const MI_NOUN_PREV: ReadonlySet<string> = new Set(['བོད', 'རྒྱ', 'ཡུལ', 'ཁྱིམ', 'ནང', 'གྲོང', 'དམག', 'འཐུས', 'ཚོགས', 'གི', 'ཀྱི', 'གྱི', 'ཡི', 'དེ', 'འདི', 'མང', 'གཞན', 'རང']);
const NEGATIVE_OF: Readonly<Record<string, string>> = { ཡོད: 'མེད', རེད: 'མ་རེད', ཡིན: 'མིན', འདུག: 'མི་འདུག' };

/** ORDER-02: མི + verb + གི + auxiliary → verb + གི + negative auxiliary (འགྲོ་གི་མ་རེད, not མི་འགྲོ་གི་རེད). */
function negativeOnAuxiliary(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const mi of ctx.syls) {
    if (mi.t !== 'མི') continue;
    const v = ctx.next(mi.i);
    if (!v || !hasRole(v.t, 'present') || NOT_A_FINAL_VERB.has(v.t) || !CONNECTORS.has(tx(ctx, v.i))) continue;
    const aux = tx(ctx, v.i, 2);
    if (!NEGATIVE_OF[aux]) continue;
    const yodRed = aux === 'ཡོད' && tx(ctx, v.i, 3) === 'རེད';
    const e = yodRed ? v.i + 3 : v.i + 2;
    // མི is also "person" (མི་ཡོང་གི་རེད "people will come"): only when the clause already has a pronoun subject
    const before = ctx.prev(mi.i)?.t ?? '';
    const [a] = clauseBounds(ctx, mi.i);
    if (MI_NOUN_PREV.has(before) || /འི$/.test(before) || clausePeople(ctx, a, mi.i).subject === null) continue;
    const fix = `${v.t}་${tx(ctx, v.i)}་${yodRed ? 'ཡོད་མ་རེད' : NEGATIVE_OF[aux]}`;
    const fixed = shadSafe(ctx, mi.i, e, [fix]);
    out.push({
      ruleId: 'ORDER-02', action: 'flag', start: fixed.start, end: fixed.end, replacement: fixed.options[0], options: fixed.options, type: 'grammar', subtype: 'word_order',
      explanation: `With verb + གི + auxiliary the negative goes on the auxiliary: ${fix}, not ${ctx.join(mi.i, e)}.`,
    });
  }
  return out;
}

/** ORDER-04: the negative stands before a listed noun + light-verb compound (མ་ལས་ཀ་བྱས → ལས་ཀ་མ་བྱས). */
function negativeInCompound(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const neg of ctx.syls) {
    const vi = negBeforeCompound(ctx, neg.i);
    if (vi < 0) continue;
    const [a] = clauseBounds(ctx, neg.i);
    // AUTO only where མ / མི cannot be "mother" / "person": a pronoun subject is in the clause, and the negative
    // comes straight after that subject or after a time word (ང་དེ་རིང་མ་ལས་ཀ་བྱས). ཚང་མ་ལས་ཀ་བྱས "everyone worked" stays.
    if (clausePeople(ctx, a, neg.i).subject === null || !endsSubjectOrTime(ctx, a, neg.i)) continue;
    const fix = `${ctx.join(neg.i + 1, neg.i + 2)}་${neg.t}་${ctx.syls[vi].t}`;
    out.push({
      ruleId: 'ORDER-04', action: 'auto', start: neg.s, end: ctx.syls[vi].e, replacement: fix, type: 'grammar', subtype: 'word_order',
      explanation: `In a noun + verb compound the negative goes right before the verb: ${fix}, not ${ctx.join(neg.i, vi)}.`,
    });
  }
  return out;
}

const rule = (id: string, detect: (ctx: RuleContext) => RuleFinding[]): TibetanRule => ({ id, group: 'order', detect });

export const ORDER_RULES: TibetanRule[] = [
  rule('ORDER-04', negativeInCompound),
  rule('ORDER-02', negativeOnAuxiliary),
  rule('ORDER-01', afterFinalVerb),
];
