/**
 * Honorific rules (catalogue HON-01 … HON-15, docs/ai-models/TIBETAN-GRAMMAR-RULES.md).
 *
 * Tibetan marks respect in the WORDS: a respected person's actions, body and belongings take honorific
 * words (རྒན་ལགས་ཕེབས་སོང), the writer's own stay plain (ང་ཕྱིན་པ་ཡིན), and what the writer gives or says
 * to a respected person is humble (ཕུལ, ཞུས). The rules read each sentence left to right and keep track of
 * WHO the current doer is; a word is only reported when the doer is known.
 *
 *   HON-03  respected doer + plain verb             → honorific verb   AUTO in the strictest pattern (canAuto), else FLAG
 *   HON-04  respected owner + plain body part/thing → honorific noun   AUTO next to the owner (VERIFIED), else FLAG
 *   HON-05  the writer's own body part in honorific → plain noun       AUTO next to ངའི / ང་ཚོའི (VERIFIED)
 *   HON-01  the writer's own action in honorific    → plain / humble   FLAG
 *   HON-02  the writer gives / says to, or visits, a respected person  → humble (ཕུལ, ཞུས, མཇལ)   FLAG
 *   HON-13  humble verb on a respected doer         → honorific        FLAG
 *   HON-06  ཁྱོད with an honorific verb             → ཁྱེད་རང          FLAG
 *   HON-08  honorific noun + plain verb             → honorific verb   AUTO for listed compounds, FLAG with words between
 *   HON-09  plain noun + honorific verb             → honorific noun   FLAG
 * Guards (HON-07/10/11/12/14) are the `skip…` functions and the quote zones below; each says why.
 *
 * What the reviewed benchmark taught (the lists and patterns here were tuned on it, so it is in-sample):
 * a name or title + ལགས, a lama, a rinpoche are always spoken of with honorifics; ཁོང and ཁྱེད་རང mostly, but
 * not always (a sister, a friend); a doctor, a leader, "the teachers" only when the writer chooses to. So
 * only the first kind changes the text by itself; the second is flagged; the third is flagged only when the
 * same sentence already has an honorific verb.
 */
import type { RuleContext, RuleFinding, Syl, TibetanRule } from './types';
import {
  AUX, COMPOUND_AFTER, COURTESY_AFTER, DO_PLAIN, ERGATIVES, GENITIVES, HONORIFIC_NOUNS, HONORIFIC_VERBS, HON_COMPOUND_AFTER,
  HON_NOUN_VERB, HUMBLE_GIVE, LADONS, LIGHT_VERBS, LIGHT_VERB_NOUNS, NOT_A_PRONOUN_BEFORE, NOUNS, PLAIN_NOUN_WITH_VERB,
  FLAG_ONLY_NOUNS, PLAIN_VERBS, RETURN_PREFIX, ASK_OBJECT, HONORIFIC_KIN, TITLES, VERB_FORMS, agree, genitiveAfter, ladonAfter,
  type NounPair, type PlainVerb,
} from './honorific-lexicon';
import { finalClass, isOpen } from '../syllables';

type Who = 'resp' | 'self' | 'plain' | 'other';
type Role = 'erg' | 'gen' | 'obl' | 'abs';

/** A person named in the text, with the case that follows the name. */
interface Mention {
  /** First and last syllable of the name (without its case particle). */
  at: number;
  npEnd: number;
  /** Last syllable including a separate case particle. */
  last: number;
  who: Who;
  /**
   * How sure the respect is. 3: a title or a name + ལགས (may drive an automatic fix). 2: the polite pronouns
   * ཁོང / ཁྱེད་རང and the honorific kin words (flag; automatic only for a body part or a polite request,
   * because the reviewed texts also use them for a sibling or a friend, with plain words).
   * 1: a doctor, a leader, a teacher without ལགས, or a group (ཁོང་ཚོ, དགེ་རྒན་ཚོ): checked as a doer only when
   * the sentence has an honorific verb.
   */
  level: 1 | 2 | 3;
  /** ཁྱེད / ཁྱོད: the person spoken to. */
  second: boolean;
  /** More than one person (ཚོ, ཚང་མ, རྣམས). */
  group: boolean;
  /** Named by an honorific kin word (ཡབ, ཡུམ, སྲས). */
  kin: boolean;
  role: Role;
  /** The plain "you" (HON-06). */
  khyod: boolean;
}

interface Doer {
  who: Who;
  level: 1 | 2 | 3;
  role: Role;
  mention: Mention | null;
}

const MISMATCH = 'honorific_mismatch';
const SELF = 'honorific_self';
const MIXED = 'honorific_mixed';

// ── reading words ───────────────────────────────────────────────────────────────────────────────────────

const openFinal = (syllable: string): boolean => {
  const c = finalClass(syllable);
  return c !== null && isOpen(c);
};

/** A joined case ending on a vowel-final syllable: ངས, བླ་མའི, ཁང་པར. */
function joinedCase(written: string, base: string): Role | null {
  if (!openFinal(base) || !written.startsWith(base)) return null;
  const rest = written.slice(base.length);
  return rest === 'ས' ? 'erg' : rest === 'འི' ? 'gen' : rest === 'ར' ? 'obl' : null;
}

interface WordMatch { end: number; joined: Role | null }

/** `word` starting at syllable i; its last syllable may carry a joined case ending. */
function matchWord(ctx: RuleContext, i: number, word: string): WordMatch | null {
  const parts = word.split('་');
  const lastPart = parts[parts.length - 1];
  if (parts.length > 1 && !ctx.wordAt(i, parts.slice(0, -1).join('་'))) return null;
  const sy = ctx.syls[i + parts.length - 1];
  if (!sy || sy.guarded) return null;
  if (parts.length > 1 && ctx.next(i + parts.length - 2)?.i !== sy.i) return null;
  if (sy.t === lastPart) return { end: sy.i, joined: null };
  const joined = joinedCase(sy.t, lastPart);
  return joined ? { end: sy.i, joined } : null;
}

/** Words that may follow a pronoun or a name and still belong to it. */
const PLURALS = ['ཚོ', 'ཚང་མ', 'གཉིས', 'རྣམས', 'རྣམ་གཉིས', 'རྣམ་པ', 'རང'];
/** …of which these make it a group (two named people, X་དང་Y་གཉིས, are still each respected). */
const GROUP_WORDS = ['ཚོ', 'ཚང་མ', 'རྣམས'];
const TITLE_TAILS = ['ལགས', 'མཆོག', 'ཆེན་མོ', 'ཆེན་པོ', 'ཆེ་བ', 'ཆེ་ཤོས', ...PLURALS];
/** After a name: the person is a receiver, a companion or a source, not the doer. */
const OBLIQUE_AFTER: ReadonlySet<string> = new Set(['ལ', 'དང', 'ལས', 'ནས']);
/** After a name: topic markers; the person is still the doer. */
const TOPIC_AFTER: ReadonlySet<string> = new Set(['ནི', 'ཀྱང', 'ཡང', 'འང']);

/** Close a name: plural / title words after it, then the case particle. */
function finishMention(ctx: RuleContext, at: number, end: WordMatch, who: Who, level: 1 | 2 | 3, tails: string[], second = false): Mention {
  let cur = end;
  let plural = false;
  for (let guard = 0; guard < 4 && !cur.joined; guard++) {
    const nx = ctx.next(cur.end);
    const hit = nx && tails.map((w) => ({ w, m: matchWord(ctx, nx.i, w) })).find((x) => x.m);
    if (!hit || !hit.m) break;
    // ལགས / མཆོག after a title make the respect explicit (དགེ་རྒན་ལགས)
    if ((hit.w === 'ལགས' || hit.w === 'མཆོག') && level === 1) level = 3;
    if (GROUP_WORDS.includes(hit.w)) plural = true;
    cur = hit.m;
  }
  let role: Role = cur.joined ?? 'abs';
  let last = cur.end;
  const nx = ctx.next(cur.end);
  if (!cur.joined && nx) {
    if (ERGATIVES.has(nx.t)) { role = 'erg'; last = nx.i; }
    else if (GENITIVES.has(nx.t)) { role = 'gen'; last = nx.i; }
    else if (OBLIQUE_AFTER.has(nx.t)) { role = 'obl'; last = nx.i; }
    else if (TOPIC_AFTER.has(nx.t)) last = nx.i;
  }
  // WHY: a group is not addressed with honorifics as reliably as one person (ཁོང་ཚོ is "they" for anyone)
  if (plural && who === 'resp') level = 1;
  return { at, npEnd: cur.end, last, who, level, role, khyod: second && who === 'plain', second, group: plural, kin: false };
}

/** The person named at syllable i, or null. */
function mentionAt(ctx: RuleContext, i: number): Mention | null {
  const sy = ctx.syls[i];
  if (sy.guarded) return null;
  const nextT = ctx.next(i)?.t ?? '';
  const pronoun = (base: string, who: Who, level: 1 | 2 | 3, tails: string[], second = false): Mention | null => {
    const m = matchWord(ctx, i, base);
    // WHY: ང་རྒྱལ "pride", ཁོང་ཁྲོ "anger", ཁོ་ན "only" start with a pronoun's letters but are other words
    if (!m || (!m.joined && NOT_A_PRONOUN_BEFORE[base]?.has(nextT))) return null;
    return finishMention(ctx, i, m, who, level, tails, second);
  };
  // WHY: བདག་པོ "owner", བདག་གཉེར "care" are not the humble "I"
  if (sy.t === 'བདག' && ['པོ', 'གཉེར', 'སྐྱོང', 'འཛིན', 'མེད', 'དབང'].includes(nextT)) return null;
  const found =
    pronoun('ང', 'self', 1, PLURALS) ?? pronoun('བདག', 'self', 1, ['ཅག', ...PLURALS]) ?? pronoun('ངེད', 'self', 1, ['ཅག', ...PLURALS]) ??
    pronoun('ཁོང', 'resp', 2, PLURALS) ?? pronoun('ཁྱེད', 'resp', 2, PLURALS, true) ??
    pronoun('ཁྱོད', 'plain', 1, PLURALS, true) ?? pronoun('ཁོ', 'plain', 1, ['མོ', ...PLURALS]);
  if (found) return found;
  for (const [title, strong] of TITLES) {
    const m = matchWord(ctx, i, title);
    if (m) return finishMention(ctx, i, m, 'resp', strong ? 3 : 1, TITLE_TAILS);
  }
  // ཡབ / ཡུམ / སྲས: the honorific kin word itself shows the respect (ཁོང་གི་ཡབ), but it is not a title: flag only
  const kin = [...HONORIFIC_KIN].find((k) => sy.t === k || joinedCase(sy.t, k) !== null);
  if (kin) return { ...finishMention(ctx, i, { end: i, joined: joinedCase(sy.t, kin) }, 'resp', 2, TITLE_TAILS), kin: true };
  // any name or kin word + ལགས (ཨ་མ་ལགས, སྒྲོལ་མ་ལགས)
  const lags = ctx.next(i);
  if (lags && lags.t === 'ལགས' && !lags.guarded) {
    // WHY: ཡིན་ལགས, ལགས་སོ, ལགས་ཡིན are the polite copula / "yes", not a name
    const after = ctx.next(lags.i)?.t ?? '';
    if (AUX.has(sy.t) || GENITIVES.has(sy.t) || ERGATIVES.has(sy.t) || ['སོ', 'ཡིན', 'རེད', 'མིན', 'ཤིང'].includes(after)) return null;
    return finishMention(ctx, i, { end: lags.i, joined: null }, 'resp', 3, TITLE_TAILS);
  }
  return null;
}

/** Ergative endings on a noun we do not know (ཨ་མས, སློབ་ཕྲུག་ཚོས, འདིས): "someone else did it". */
const OTHER_ERGATIVE: ReadonlySet<string> = new Set(['ཚོས', 'མས', 'པོས', 'བོས', 'མོས', 'འདིས', 'དེས', 'སུས', 'གུས', 'ཕས', 'རྫིས']);
/** Verbs and modal verbs that are not in data/verbs.ts as a stem. */
const HUMBLE_OR_HON: ReadonlySet<string> = new Set(['ཞུ', 'ཞུས', 'ཕུལ', 'འབུལ', 'གནང', 'དགོས', 'ཐུབ', 'ཚར', 'མཛད', 'མཇལ', 'བཅར']);
/** "The syllable before this one is a verb or an auxiliary", used to tell ནས "after doing" from ནས "from". */
const isVerbish = (t: string | undefined): boolean =>
  t !== undefined && (AUX.has(t) || VERB_FORMS.has(t) || PLAIN_VERBS.has(t) || HONORIFIC_VERBS.has(t) || HUMBLE_OR_HON.has(t));

/** A sentence ends at a shad, and at a space (after a final ག the shad is not written: འདུག ང་…). */
const endsSentence = (sy: Syl | null | undefined): boolean => !sy || sy.clauseEnd || sy.sep !== 'tsheg';

const SAME_DOER_LINK: ReadonlySet<string> = new Set(['ཏེ', 'སྟེ', 'ཅིང', 'ཞིང', 'ཤིང']);
const NEW_CLAUSE_AFTER_VERB: ReadonlySet<string> = new Set(['པས', 'བས', 'ན', 'དུས', 'སྐབས', 'རྗེས', 'ཙང', 'ཀྱང', 'ཡང', 'མཚམས']);
const QUOTE_CLOSERS: ReadonlySet<string> = new Set(['ཞེས', 'ཅེས']);

/** 'same': the next clause normally keeps the doer (ནས, ཞིང). 'switch': it may have a new one (དུས, ན, པས). */
function linkAt(ctx: RuleContext, i: number): 'same' | 'switch' | null {
  const t = ctx.syls[i].t;
  if (SAME_DOER_LINK.has(t)) return 'same';
  const before = ctx.prev(i)?.t;
  if (t === 'ནས' && isVerbish(before)) return 'same';
  // WHY: རྗེས་མ / རྗེས་སུ are "next / after" inside a phrase, ཆུང་དུས is "childhood": no new clause starts there
  if ((t === 'རྗེས' && ['མ', 'མར', 'སུ'].includes(ctx.next(i)?.t ?? '')) || (t === 'དུས' && (before === 'ཆུང' || before === 'སྔ'))) return null;
  if (NEW_CLAUSE_AFTER_VERB.has(t) && isVerbish(before)) return 'switch';
  if (t === 'ལ' && before !== undefined && AUX.has(before)) return 'switch';
  return null;
}

// ── the verb and what follows it ────────────────────────────────────────────────────────────────────────

interface Tail {
  /** A particle right after the verb whose form depends on the verb (གི, པ, ཅིང, དོ), or null. */
  particle: Syl | null;
  past: boolean;
  /** The verb is clearly the main verb of a clause (an auxiliary or a clause link follows). */
  strong: boolean;
}

const AFTER_GI: ReadonlySet<string> = new Set(['ཡོད', 'རེད', 'འདུག', 'ཡིན', 'མེད', 'མི', 'མ', 'མིན']);
const AFTER_PA: ReadonlySet<string> = new Set(['རེད', 'ཡིན', 'མ', 'མིན', 'ལྟར', 'ཡོད']);
/** After verb + པ these make the past tense (བྱས་པ་རེད); anything else makes the clause a noun (བྱས་པ་དེ). */
const FINAL_AFTER_PA: ReadonlySet<string> = new Set(['རེད', 'ཡིན', 'མ', 'མིན', 'ཡོད']);
const AS_DONE: ReadonlySet<string> = new Set(['ལྟར', 'བཞིན', 'ནང']);
const PAST_AFTER: ReadonlySet<string> = new Set(['སོང', 'བྱུང', 'ཚར', 'ཤག', 'ནས']);
const PLAIN_AFTER: ReadonlySet<string> = new Set(['རོགས', 'དགོས', 'ཐུབ', 'རྒྱུ', 'རྒྱུའི', 'འདུག', 'ཡོད', 'དུས', 'སྐབས', 'རྗེས', 'ན', 'མི', 'ཆོག']);

/** Is syllable i used as a verb here? Read what follows it; null when it is more likely part of a noun. */
function tailOf(ctx: RuleContext, i: number): Tail | null {
  const sy = ctx.syls[i];
  const n1 = ctx.next(i);
  // a bare verb before the shad (literary: རི་ལ་ཕྱིན།)
  if (!n1) return endsSentence(sy) ? { particle: null, past: false, strong: false } : null;
  const n2 = ctx.next(n1.i);
  const t = n1.t;
  if (GENITIVES.has(t)) return n2 && AFTER_GI.has(n2.t) ? { particle: n1, past: false, strong: true } : null;
  if (t === 'པ' || t === 'བ') return n2 && AFTER_PA.has(n2.t) ? { particle: n1, past: true, strong: true } : null;
  if (/^[པབ](འི|ར|ས)$/.test(t)) return { particle: n1, past: t.endsWith('འི'), strong: false };
  if (t === 'ཅིང' || t === 'ཞིང' || t === 'ཤིང' || t === 'ཏེ' || t === 'སྟེ') return { particle: n1, past: true, strong: true };
  if (/^[གངདནབམརལས]ོ$/.test(t) && t[0] === sy.t[sy.t.length - 1] && endsSentence(n1)) return { particle: n1, past: true, strong: true };
  if (PAST_AFTER.has(t)) return { particle: null, past: true, strong: true };
  if (PLAIN_AFTER.has(t)) return { particle: null, past: false, strong: t !== 'ན' && t !== 'དུས' && t !== 'སྐབས' && t !== 'རྗེས' };
  return null;
}

/** `word` in place of the verb at i, with the particle after it made to agree. Returns [end of span, text]. */
function withTail(ctx: RuleContext, i: number, tail: Tail, word: string): { end: number; text: string } {
  const sy = ctx.syls[i];
  const fixed = tail.particle ? agree(sy.t, word, tail.particle.t) : null;
  if (!tail.particle || fixed === null || fixed === tail.particle.t) return { end: sy.e, text: word };
  return { end: tail.particle.e, text: word + ctx.text.slice(sy.e, tail.particle.s) + fixed };
}

/** Replace the verb at i (span from `start`) by each of `words`; the first is the suggestion. */
function verbFinding(
  ctx: RuleContext, start: number, i: number, tail: Tail, words: string[], prefix: string,
  rest: Pick<RuleFinding, 'ruleId' | 'action' | 'subtype' | 'explanation'>,
): RuleFinding {
  const built = words.map((w) => withTail(ctx, i, tail, w));
  const end = Math.max(...built.map((b) => b.end));
  const texts = built.map((b) => prefix + b.text + ctx.text.slice(b.end, end));
  const unique = [...new Set(texts)].slice(0, 3);
  return { ...rest, start, end, replacement: unique[0], type: 'honorific', ...(rest.action === 'flag' ? { options: unique } : {}) };
}

const explainHonorific = (hon: string, plain: string): string => `Use the honorific ${hon} instead of ${plain} when speaking about or to a respected person.`;

// ── guards for plain verbs ──────────────────────────────────────────────────────────────────────────────

/** Words after which a verb of going is really "go / come" (a place, a time, a direction). */
const BEFORE_MOVE: ReadonlySet<string> = new Set(['དུ', 'ཏུ', 'སུ', 'རུ', 'ལ', 'ནམ', 'དུས', 'ཉིན', 'བསྐྱར', 'ཕྱིར', 'ནས', 'འདིར', 'དེར', 'ཚུར', 'མ']);
const EARLY_LATE: ReadonlySet<string> = new Set(['སྔ', 'ཕྱི', 'མགྱོགས']);
/** Adjectives whose adverb form (དྲག་ཏུ, མཐོ་རུ) makes the verb of going mean "become". */
const DEGREE: ReadonlySet<string> = new Set(['དྲག', 'ཡག', 'སྡུག', 'མཐོ', 'དམའ', 'ཆེ', 'ཆུང', 'མང', 'ཉུང', 'རྒྱས']);
const HUMBLE_VERBS: ReadonlySet<string> = new Set(['མཇལ', 'བཅར', 'ཞུ', 'ཞུས', 'ཕུལ', 'འབུལ']);
const genitiveBefore = (t: string | undefined): boolean => t !== undefined && (GENITIVES.has(t) || t.endsWith('འི'));

/** Should the plain verb at i be left alone, whoever the doer is? */
function skipPlainVerb(ctx: RuleContext, i: number, plain: PlainVerb, tail: Tail, s: State): boolean {
  const sy = ctx.syls[i];
  const before = ctx.prev(i);
  const bt = before?.t;
  const bbt = before ? ctx.prev(before.i)?.t : undefined;
  // WHY: after a genitive the word is a noun (ཁོང་གི་ལྟ་བ "his view", ངའི་འགྲོ་སོང "my expenses")
  if (genitiveBefore(bt)) return true;
  // WHY: "X, Y and Z བཅས་བཤད" closes a list of what someone reported; the speaker is the doer at the start of the
  // sentence, not the respected person named inside the list (ཁོ་མོས་…དགེ་རྒན་ལགས་ཀྱིས་…གནང་བ་བཅས་བཤད, reviewer 2026-12-02)
  if (bt === 'བཅས') return true;
  // WHY: མཇལ་བར་ཡོང "come to meet (humbly)": the one who comes is the humble side, not the respected one
  if (bt !== undefined && /^[པབ]ར$/.test(bt) && bbt !== undefined && HUMBLE_VERBS.has(bbt)) return true;
  // WHY: ལོག alone is also "wrong / reversed"; only ཕྱིར་ལོག "go back" has the honorific ཕྱིར་ཕེབས
  if (sy.t === 'ལོག' && bt !== RETURN_PREFIX) return true;
  if (plain.kind === 'move') {
    // WHY: འགྲོ་སོང is "expenses" unless it ends the sentence
    if (sy.t === 'འགྲོ' && ctx.next(i)?.t === 'སོང' && !endsSentence(ctx.next(i))) return true;
    if (s.afterMention) return false;
    // WHY (HON-11): after a verb or an adjective these are auxiliaries (འཁྱེར་ཡོང "bring", དགའ་པོ་ཡོང "will be glad"),
    // after a degree adverb "become" (དྲག་ཏུ་ཕྱིན "got better"), after a count of time "passed" (ལོ་གཅིག་ཕྱིན)
    if (bt === undefined || isVerbish(bt)) return true;
    // སྔ་པོ་ཡོང "come early", རིང་པོ་འགྲོ "walk far"; but ཚེ་རིང་པོ་ཡོང is "may life be long"
    if (bt === 'པོ') return !(EARLY_LATE.has(bbt ?? '') || (sy.t === 'འགྲོ' && bbt === 'རིང'));
    if (bt === 'ནས') return isVerbish(bbt);
    if ((bt === 'ཏུ' || bt === 'རུ' || bt === 'དུ') && DEGREE.has(bbt ?? '')) return true;
    return !(BEFORE_MOVE.has(bt) || (bt.endsWith('ར') && openFinal(bt.slice(0, -1))));
  }
  if (plain.kind === 'do') {
    // WHY (HON-07): བྱེད after an auxiliary or an honorific verb is not the light verb of a noun
    if (bt !== undefined && (AUX.has(bt) || HONORIFIC_VERBS.has(bt))) return true;
    // WHY: "need not / must do" is mostly said about what OTHERS should do (reported speech without ཞེས):
    // ཁོང་གིས་སློབ་མ་ཚོར་དཔེ་ཀློག་བྱེད་དགོས་པ་གསུངས; a negated བྱས is "what was not done" by anyone
    const after = ctx.next(i)?.t;
    if (after === 'དགོས' || after === 'མི' || bt === 'མ' || bt === 'མི') return true;
  }
  if (sy.t === 'ཟེར') {
    // WHY (HON-10): ཟེར right after an auxiliary is hearsay ("they say"), not the respected person speaking
    if (bt !== undefined && AUX.has(bt) && !(tail.particle && /^[པབ]$/.test(tail.particle.t))) return true;
    // WHY: མིང་ལ་…ཟེར is "is called", nobody speaks
    for (let k = 1; k <= 8; k++) {
      const p = ctx.prev(i, k);
      if (!p) break;
      if ((p.t === 'མིང' || p.t === 'མཚན') && ctx.next(p.i)?.t === 'ལ') return true;
    }
  }
  // WHY: ངོ་སྤྲོད "introduction", རྒྱུགས་སྤྲོད "exam", འགྲེལ་བཤད "explanation", གསུང་བཤད "speech" are nouns
  if (plain.kind === 'give' && bt !== undefined && ['ངོ', 'རྒྱུགས', 'རྩིས', 'འཕྲོད'].includes(bt)) return true;
  if (sy.t === 'བཤད' && bt !== undefined && ['འགྲེལ', 'གསུང', 'གཏམ'].includes(bt)) return true;
  // WHY: སྐྱེས་པ "man" is a noun unless an auxiliary follows; ཤི needs the same care
  if ((sy.t === 'སྐྱེས' || sy.t === 'ཤི') && !tail.strong) return true;
  // WHY: …པ་ཤེས is "(I) know that …": the one who knows is not the doer of the clause before it
  if (sy.t === 'ཤེས' && (bt === 'པ' || bt === 'བ') && isVerbish(bbt)) return true;
  // WHY: ངོ་ཤེས is "know (someone)": the person named right before it is the one who is known (ཚོང་པ་ཚོ་ཁོང་ངོ་ཤེས)
  if (sy.t === 'ཤེས' && bt === 'ངོ') return true;
  // WHY: after a verb སྡོད / བསྡད is the auxiliary "keep doing" (སྒུག་བསྡད)
  if ((sy.t === 'སྡོད' || sy.t === 'བསྡད') && isVerbish(bt)) return true;
  // WHY: གྲོང་ཁྱེར is "city"
  if (sy.t === 'ཁྱེར' && bt === 'གྲོང') return true;
  // WHY: only the phrase སྐད་ཆ་དྲིས has a listed honorific; དྲི་བ་དྲིས and others keep their noun
  if (sy.t === 'དྲིས' && !(i >= 2 && ctx.wordAt(i - 2, ASK_OBJECT) && ctx.next(i - 1)?.i === i)) return true;
  return false;
}

// ── nouns ───────────────────────────────────────────────────────────────────────────────────────────────

interface NounHit { pair: NounPair; m: WordMatch }

function nounAt(ctx: RuleContext, i: number, key: 'plain' | 'hon', list: ReadonlyArray<NounPair>): NounHit | null {
  for (const pair of list) {
    const m = matchWord(ctx, i, pair[key]);
    if (!m) continue;
    const word = pair[key];
    if (!word.includes('་')) {
      const after = m.joined ? '' : ctx.next(m.end)?.t ?? '';
      const compounds = key === 'plain' ? COMPOUND_AFTER[word] : HON_COMPOUND_AFTER[word];
      // WHY: a one-syllable word is only this noun when the next syllable does not make another word with it
      if (!compounds || compounds.has(after)) continue;
    }
    return { pair, m };
  }
  return null;
}

/** `word` in place of the noun, keeping its case: a joined ending is re-attached or written as a particle. */
function nounReplacement(ctx: RuleContext, hit: NounHit, word: string): { end: number; text: string } {
  const lastSy = ctx.syls[hit.m.end];
  if (hit.m.joined) {
    if (openFinal(word.split('་').pop() ?? '')) return { end: lastSy.e, text: word + (hit.m.joined === 'erg' ? 'ས' : hit.m.joined === 'gen' ? 'འི' : 'ར') };
    const particle = hit.m.joined === 'gen' ? genitiveAfter(word) : hit.m.joined === 'erg' ? `${genitiveAfter(word)}ས` : ladonAfter(word) ?? 'ལ';
    return { end: lastSy.e, text: `${word}་${particle}` };
  }
  const nx = ctx.next(hit.m.end);
  if (nx && (GENITIVES.has(nx.t) || ERGATIVES.has(nx.t) || LADONS.has(nx.t))) {
    const particle = GENITIVES.has(nx.t) ? genitiveAfter(word) : ERGATIVES.has(nx.t) ? `${genitiveAfter(word)}ས` : ladonAfter(word);
    if (particle && particle !== nx.t) return { end: nx.e, text: word + ctx.text.slice(lastSy.e, nx.s) + particle };
  }
  return { end: lastSy.e, text: word };
}

// ── one sentence ────────────────────────────────────────────────────────────────────────────────────────

interface State {
  doer: Doer | null;
  /** Clause links passed since the doer was named: 'same' keeps the doer (ནས, ཞིང), 'switch' may not (དུས, ན). */
  link: 'none' | 'same' | 'switch';
  /** A respected person / the writer marked as receiver (ལ, ར) in this clause. */
  respRecipient: boolean;
  selfRecipient: boolean;
  /** A respected person named without a case particle after another doer (the object, or a new doer). */
  respBare: boolean;
  /**
   * Since the doer was named: another person without a case particle (the doer of a clause inside:
   * རྒན་ལགས་ཀྱིས་ཁྱོད་ལྷ་སར་འགྲོ་དགོས་གསུངས), or a humble verb (the "doer" was really the one visited or
   * given to: བླ་མ་མཇལ་ནས…). The text is then not changed by itself.
   */
  unsure: boolean;
  /** The verb comes straight after the doer's name (ཁྱེད་རང་ཡོང་རོགས). */
  afterMention: boolean;
  /** A ཞེས / ཅེས comes later in the sentence: part of what we read may be quoted speech. */
  closerAhead: boolean;
  /** The verb comes right after ཞེས / ཅེས: it is the verb of saying. */
  afterCloser: boolean;
}
type Push = (f: RuleFinding) => void;

const doerOf = (m: Mention, honoured = false): Doer => {
  const level = m.who === 'resp' && m.level === 1 && honoured && !m.group ? 2 : m.level;
  return { who: m.who === 'resp' && level === 1 ? 'other' : m.who, level, role: m.role, mention: m };
};
const OTHER_DOER: Doer = { who: 'other', level: 1, role: 'erg', mention: null };
const isOtherErgative = (ctx: RuleContext, i: number): boolean => {
  const t = ctx.syls[i].t;
  return ERGATIVES.has(t) || OTHER_ERGATIVE.has(t) || ((t === 'པས' || t === 'བས') && !isVerbish(ctx.prev(i)?.t));
};

function checkSentence(ctx: RuleContext, from: number, to: number, out: RuleFinding[]): void {
  const mentions = new Map<number, Mention>();
  const inMention = new Set<number>();
  for (let i = from; i <= to; i++) {
    const m = mentionAt(ctx, i);
    if (!m) continue;
    mentions.set(i, m);
    for (let k = i; k <= m.last; k++) inMention.add(k);
    i = m.last;
  }
  /**
   * A doctor, a leader or a group is not always spoken of with honorifics. When the writer uses an honorific
   * verb later in the same sentence, the writer has chosen the respectful register, and a plain verb next to
   * it is a mix (འགན་འཛིན་མཛད་སྒོར་ཡོང་ནས་བཀའ་སློབ་གནང): such a doer is then checked, flag only.
   */
  let lastHonorific = -1;
  for (let i = from; i <= to; i++) {
    // (a request such as ཕེབས་རོགས is addressed to the reader and says nothing about the doer of this sentence)
    if ((HONORIFIC_VERBS.has(ctx.syls[i].t) || ctx.syls[i].t === 'མཛད') && !ctx.syls[i].guarded && tailOf(ctx, i) && ctx.next(i)?.t !== 'རོགས') lastHonorific = i;
  }
  const honoured = (m: Mention): boolean => lastHonorific > m.last;
  const closers: number[] = [];
  for (let i = from; i <= to; i++) if (QUOTE_CLOSERS.has(ctx.syls[i].t) && !ctx.syls[i].guarded) closers.push(i);
  const lastCloser = closers.length ? closers[closers.length - 1] : -1;

  /**
   * HON-12: the words before ཞེས / ཅེས are someone's speech; inside it "I" is the speaker and plain words are
   * right. The speaker is the first doer of the stretch. The speech is taken to start at the first "I" / "you"
   * after the speaker, or after the speaker's own last ནས / ཞིང clause (རྒན་ལགས་ཀྱིས་…བལྟས་ནས་«…»ཅེས་གསུངས),
   * whichever comes first.
   */
  const zones = new Map<number, { closer: number; speaker: Doer | null }>();
  let segment = from;
  for (const q of closers) {
    let speaker: Doer | null = null;
    let start = segment;
    for (let i = segment; i < q && !speaker; i++) {
      const m = mentions.get(i);
      if (m && (m.role === 'erg' || m.role === 'abs')) { speaker = doerOf(m, honoured(m)); start = m.last + 1; }
      else if (!inMention.has(i) && isOtherErgative(ctx, i)) { speaker = OTHER_DOER; start = i + 1; }
    }
    let afterOwnClause = start;
    let firstPerson = q;
    for (let i = start; i < q; i++) {
      if (linkAt(ctx, i) === 'same') afterOwnClause = i + 1;
      const m = mentions.get(i);
      if (m && firstPerson === q && (m.second || (m.who === 'self' && m.role !== 'gen' && m.role !== 'obl'))) firstPerson = i;
    }
    segment = q + 1;
    const afterQ = ctx.next(q)?.t ?? '';
    // WHY: «…»ཞེས་ཞུ / ཞེས་གསོལ་འདེབས་ཞུ is the WRITER's own request to a respected reader: its words are the
    // writer's, so they are checked like the rest of the text
    const writerSpeaks = speaker === null || speaker.who === 'self' || (speaker.mention?.second === true && speaker.who === 'resp');
    if (writerSpeaks && (afterQ === 'ཞུ' || afterQ === 'ཞུས' || afterQ === 'གསོལ')) continue;
    // WHY: ཞེས་པ / ཞེས་བྱ་བ only names the phrase before it (…ཞེས་པ་དེ་རེད); nobody is speaking
    if (afterQ === 'པ' || afterQ === 'པའི' || afterQ === 'བྱ') {
      let nameStart = start;
      for (let i = start; i < q; i++) if (linkAt(ctx, i) || ctx.syls[i].t === 'ནི') nameStart = i + 1;
      zones.set(nameStart, { closer: q, speaker: null });
      continue;
    }
    zones.set(Math.min(afterOwnClause, firstPerson, q), { closer: q, speaker });
  }

  let doer = null as Doer | null;
  let outer = null as Doer | null;
  /** An ergative doer was named (a bare name after it is the object, not a new doer). */
  let hasAgent = false;
  let link: State['link'] = 'none';
  let respRecipient = false;
  let selfRecipient = false;
  let respBare = false;
  let afterMention = false;
  /** ང་དང་… : the next name joins the writer, so the group is not spoken of with honorifics. */
  let withSelf = false;
  let unsure = false;
  /** The syllable before this one closed a clause (ནས, ཞིང, དུས …). */
  let afterLink = false;
  let flaggedKhyod: Mention | null = null;

  const push: Push = (f) => {
    if (!out.some((o) => o.start < f.end && f.start < o.end)) out.push(f);
  };

  for (let i = from; i <= to; i++) {
    const sy = ctx.syls[i];
    const zone = zones.get(i);
    if (zone) {
      // skip the quoted speech; what follows it is said by the speaker
      i = zone.closer;
      doer = zone.speaker;
      outer = null;
      hasAgent = doer?.role === 'erg';
      link = doer?.role === 'erg' ? 'none' : 'same';
      respRecipient = false; selfRecipient = false; respBare = false; afterMention = false; withSelf = false; afterLink = false; unsure = false;
      continue;
    }
    if (sy.guarded) continue;

    const m = mentions.get(i);
    const freshClause = afterLink;
    afterLink = false;
    if (m) {
      checkOwnedNoun(ctx, m, push);
      const joinsSelf = withSelf;
      withSelf = m.who === 'self' && m.role === 'obl' && ctx.syls[m.last].t === 'དང';
      if (m.role === 'erg') {
        outer = doer;
        doer = joinsSelf ? OTHER_DOER : doerOf(m, honoured(m));
        hasAgent = true; link = 'none'; respBare = false; unsure = false;
      } else if (m.role === 'abs') {
        // a bare name after an ergative doer is the object, unless it is marked as a topic (ཁོང་རང་ཡང) or
        // opens a new clause
        if (hasAgent && !(m.last !== m.npEnd || freshClause)) {
          if (m.who === 'resp') respBare = true;
          unsure = true;
        } else {
          respBare = doer !== null && doer.who !== 'resp' && m.who === 'resp';
          outer = doer;
          doer = joinsSelf ? { ...OTHER_DOER, role: 'abs' } : doerOf(m, honoured(m));
          link = 'none'; unsure = false;
        }
      } else if (m.role === 'obl') {
        if (m.who === 'resp' && m.level >= 2) respRecipient = true;
        if (m.who === 'self') selfRecipient = true;
      }
      i = m.last;
      afterMention = m.role === 'abs' || m.role === 'erg';
      continue;
    }

    const wasAfterMention = afterMention;
    afterMention = false;
    withSelf = false;

    if (isOtherErgative(ctx, i)) {
      outer = doer;
      doer = OTHER_DOER;
      hasAgent = true; link = 'none';
      continue;
    }
    // a relative clause ends (…གནང་བའི་ཡི་གེ): the doer of the main clause is back
    if ((sy.t === 'པའི' || sy.t === 'བའི') && isVerbish(ctx.prev(i)?.t)) {
      doer = outer; outer = null; hasAgent = doer?.role === 'erg'; link = doer ? 'same' : 'none';
      continue;
    }
    // …པ་ལྟར / …པ་བཞིན "as X said / did": X is the doer of that clause only; what follows is done by the doer
    // named before X, or by someone not named (རྒན་ལགས་ཀྱིས་གསུངས་པ་ལྟར་བྱས་པ་ཡིན "(I) did as the teacher said").
    // Any other clause turned into a noun (…པ་དེ, …པ་དང) gives the turn back when a doer was named before X.
    if ((sy.t === 'པ' || sy.t === 'བ') && isVerbish(ctx.prev(i)?.t) && !FINAL_AFTER_PA.has(ctx.next(i)?.t ?? '')) {
      if (AS_DONE.has(ctx.next(i)?.t ?? '') || outer !== null) {
        doer = outer; outer = null; hasAgent = doer?.role === 'erg'; link = doer ? 'switch' : 'none';
      }
      continue;
    }
    const lk = linkAt(ctx, i);
    if (lk) {
      respRecipient = false; selfRecipient = false; respBare = false;
      // after ནས / ཞིང the same doer goes on; after དུས / ན / པས a new one may start without any mark
      if (lk === 'switch') { hasAgent = false; link = 'switch'; } else if (link === 'none') link = 'same';
      afterLink = true;
      continue;
    }

    if (HUMBLE_VERBS.has(sy.t)) unsure = true;
    const state: State = {
      doer, link, respRecipient, selfRecipient, respBare, unsure, afterMention: wasAfterMention, closerAhead: lastCloser > i,
      afterCloser: closers.includes(i - 1) || (closers.includes(i - 2) && TOPIC_AFTER.has(ctx.syls[i - 1].t)),
    };

    checkCompound(ctx, i, state, push);
    const plain = PLAIN_VERBS.get(sy.t);
    if (plain) checkPlainVerb(ctx, i, plain, state, push, from);
    else if (LIGHT_VERBS.has(sy.t)) checkLightVerb(ctx, i, state, push);
    else if (HONORIFIC_VERBS.has(sy.t)) flaggedKhyod = checkHonorificVerb(ctx, i, state, push, flaggedKhyod) ?? flaggedKhyod;
    else if (HUMBLE_GIVE.has(sy.t)) checkHumbleVerb(ctx, i, state, push);
    else if (sy.t === 'ན') checkSick(ctx, i, state, push);
    else checkBodyPart(ctx, i, state, push);
  }
}

/** HON-04 / HON-05: the noun right after a person's name. */
function checkOwnedNoun(ctx: RuleContext, m: Mention, push: Push): void {
  const nx = ctx.next(m.last);
  if (!nx || nx.guarded) return;
  if (m.who === 'resp') {
    const hit = nounAt(ctx, nx.i, 'plain', NOUNS);
    if (!hit) return;
    // WHY: without a genitive only the body is surely theirs (ཁྱེད་རང་ལུས་པོ་བདེ་པོ); after an ergative the noun
    // is the thing acted on (ཁོང་ཚོས་མིག་…བརྟག་དཔྱད་གནང "they examine eyes")
    if (m.role !== 'gen' && !(hit.pair.body && m.role === 'abs' && hit.pair.plain.includes('་'))) return;
    if (m.level === 1 && !hit.pair.body && hit.pair.plain !== 'མིང') return;
    // WHY: ཡབ / ཡུམ show respect for the person, but texts that use them still keep plain words for their things
    if (m.kin) return;
    // WHY: a title or name + ལགས is sure enough to change any listed noun; after ཁོང་གི / ཁྱེད་རང་གི only the body
    // and the name (their things stay plain in some reviewed texts: ཁྱེད་རང་གི་ལས་ཀ to an elder sister)
    const auto = hit.pair.verified && !FLAG_ONLY_NOUNS.has(hit.pair.plain) && (m.level === 3 || (m.level === 2 && (hit.pair.body || hit.pair.plain === 'མིང')));
    const r = nounReplacement(ctx, hit, hit.pair.hon);
    push({ ruleId: 'HON-04', action: auto ? 'auto' : 'flag', start: nx.s, end: r.end, replacement: r.text, ...(auto ? {} : { options: [r.text] }), type: 'honorific', subtype: MISMATCH, explanation: explainHonorific(hit.pair.hon, hit.pair.plain) });
    return;
  }
  if (m.who === 'self' && m.role === 'gen') {
    const hit = nounAt(ctx, nx.i, 'hon', HONORIFIC_NOUNS);
    if (!hit) return;
    // WHY: only body parts, the name and work are surely the writer's own; ང་ཚོའི་ཕྱག་དཔེ can be a holy book
    const auto = hit.pair.body || ['མིང', 'ལས་ཀ', 'ཚེ'].includes(hit.pair.plain);
    const r = nounReplacement(ctx, hit, hit.pair.plain);
    push({ ruleId: 'HON-05', action: auto ? 'auto' : 'flag', start: nx.s, end: r.end, replacement: r.text, ...(auto ? {} : { options: [r.text] }), type: 'honorific', subtype: SELF, explanation: `${hit.pair.hon} is an honorific word; for your own ${hit.pair.plain} use the plain word.` });
  }
}

/** HON-04 without a genitive: the respected doer's own hand, body or aching head later in the clause. */
function checkBodyPart(ctx: RuleContext, i: number, s: State, push: Push): void {
  if (s.doer?.who !== 'resp' || s.link === 'switch') return;
  const sy = ctx.syls[i];
  // WHY: after a genitive the body part is someone else's (ཕྲུ་གུའི་མགོ་ལ…)
  if (genitiveBefore(ctx.prev(i)?.t)) return;
  const report = (hit: NounHit): void => {
    const r = nounReplacement(ctx, hit, hit.pair.hon);
    push({ ruleId: 'HON-04', action: 'flag', start: sy.s, end: r.end, replacement: r.text, options: [r.text], type: 'honorific', subtype: MISMATCH, explanation: explainHonorific(hit.pair.hon, hit.pair.plain) });
  };
  const pairOf = (plain: string): NounPair | undefined => NOUNS.find((n) => n.plain === plain);
  for (const word of ['ལག་པ', 'ལུས་པོ']) {
    const m = matchWord(ctx, i, word);
    const pair = pairOf(word);
    if (m && pair) { report({ pair, m }); return; }
  }
  const hand = pairOf('ལག་པ');
  // ལག་ཏུ "in the hand" / མགོ་ན "the head aches": the short forms of the same body parts
  if (sy.t === 'ལག' && ctx.next(i)?.t === 'ཏུ' && hand) report({ pair: { ...hand, plain: 'ལག' }, m: { end: i, joined: null } });
  const head = pairOf('མགོ');
  if (sy.t === 'མགོ' && ctx.next(i)?.t === 'ན' && head && ['གི', 'ནས', 'ཟུག', 'སོང', 'བཞིན'].includes(ctx.next(i, 2)?.t ?? '')) report({ pair: head, m: { end: i, joined: null } });
}

/** Strictest pattern for an automatic HON-03 (measured: no change on any correct benchmark text). */
function canAuto(plain: PlainVerb, tail: Tail, s: State, request: boolean): boolean {
  const d = s.doer;
  if (!d || !plain.verified || !tail.strong) return false;
  if (s.respBare || s.respRecipient || s.unsure) return false;
  // WHY: the one who goes is not marked with the ergative; with it the verb of going may belong to a clause inside
  if (plain.kind === 'move' && d.role !== 'abs') return false;
  // a polite request to ཁྱེད་རང (…ཡོང་རོགས): the writer has chosen the polite "you" AND the polite "please"
  if (d.level === 2) return request && d.mention?.second === true && s.link === 'none' && !s.closerAhead && plain.kind !== 'give';
  if (d.level !== 3) return false;
  // the verb of saying right after ཅེས belongs to the ergative speaker; everything else must not be near a quote
  if (s.afterCloser) return plain.kind === 'speech' && d.role === 'erg';
  if (s.closerAhead || s.link !== 'none') return false;
  // WHY: a respected giver to a respected / higher receiver uses ཕུལ; only "gave to me / us" is surely གནང
  if (plain.kind === 'give') return s.selfRecipient;
  return true;
}

/** The plain noun right before the verb at i that changes together with it (ལས་ཀ་བྱེད → ཕྱག་ལས་གནང). */
function nounBeforeVerb(ctx: RuleContext, i: number, hon: string): { start: number; prefix: string } | null {
  for (const [noun, honNoun, verbs] of PLAIN_NOUN_WITH_VERB) {
    const parts = noun.split('་').length;
    if (i - parts < 0 || !ctx.wordAt(i - parts, noun) || ctx.next(i - 1)?.i !== i || !verbs.includes(hon)) continue;
    // WHY: after a genitive the thing may be someone else's (ང་ཚོའི་ལས་ཀ…)
    if (genitiveBefore(ctx.prev(i - parts)?.t)) return null;
    return { start: ctx.syls[i - parts].s, prefix: honNoun + ctx.text.slice(ctx.syls[i - 1].e, ctx.syls[i].s) };
  }
  return null;
}

/** HON-03 (respected doer) and HON-02 (plain giving / visiting toward a respected person). */
function checkPlainVerb(ctx: RuleContext, i: number, plain: PlainVerb, s: State, push: Push, from: number): void {
  const sy = ctx.syls[i];
  const tail = tailOf(ctx, i);
  if (!tail || skipPlainVerb(ctx, i, plain, tail, s)) return;
  const d = s.doer;

  // ལྟ་བར + respected person + ལ: going to SEE a respected person is the humble མཇལ
  if (sy.t === 'ལྟ' && tail.particle?.t === 'བར' && s.respRecipient && ctx.prev(i)?.t === 'ལ') {
    const words = d?.who === 'resp' ? ['མཇལ', 'གཟིགས'] : ['མཇལ'];
    push(verbFinding(ctx, sy.s, i, tail, words, '', { ruleId: 'HON-02', action: 'flag', subtype: MISMATCH, explanation: 'Use the humble མཇལ instead of ལྟ for visiting or meeting a respected person.' }));
    return;
  }
  if (plain.kind === 'give' && s.respRecipient && d?.who !== 'resp' && plain.humble) {
    // སྤྲོད is also used for a finished act, so the past ཕུལ is offered next to འབུལ
    const words = plain.humble === 'འབུལ' ? ['འབུལ', 'ཕུལ'] : [plain.humble];
    push(verbFinding(ctx, sy.s, i, tail, words, '', { ruleId: 'HON-02', action: 'flag', subtype: MISMATCH, explanation: `Use the humble ${plain.humble} instead of ${sy.t} for giving to a respected person.` }));
    return;
  }
  // honorific noun … plain verb with a word or two between them (ཞལ་ལག་ཀྱང་ཡག་པོ་ཟ་གི་འདུག): a mix, flag
  if (d?.who !== 'resp' && d?.who !== 'self') {
    for (const [noun, verbs, hon] of HON_NOUN_VERB) {
      // WHY: only eating, drinking and wearing: བྱེད a few words after ཕྱག་ལས is often another act (…ཕྱག་ལས་ལ་བསྔགས་བརྗོད་བྱེད)
      if (!verbs.includes(sy.t) || plain.kind === 'do') continue;
      const parts = noun.split('་').length;
      for (let k = parts + 1; k <= parts + 3; k++) {
        if (i - k < from || !ctx.wordAt(i - k, noun) || !ctx.prev(i, k)) continue;
        push(verbFinding(ctx, sy.s, i, tail, [hon], '', { ruleId: 'HON-08', action: 'flag', subtype: MIXED, explanation: `With the honorific ${noun} use the honorific verb ${hon} instead of ${sy.t}.` }));
        return;
      }
    }
  }
  // A doctor, a leader or a teacher without ལགས who "said" (སྨན་པས་…ཅེས་བཤད): the reviewer suggests གསུངས (and calls
  // ལབ informal), but many reviewed texts keep the plain verb, so it is only a card (reviewer 2026-12-03).
  const titled = d?.mention ?? null;
  if (s.afterCloser && plain.kind === 'speech' && titled !== null && titled.level === 1 && titled.who === 'resp' && !titled.group && d?.role === 'erg' && s.link !== 'switch') {
    push(verbFinding(ctx, sy.s, i, tail, [plain.hon, ...(plain.alt ? [plain.alt] : [])], '', { ruleId: 'HON-03', action: 'flag', subtype: MISMATCH, explanation: explainHonorific(plain.hon, sy.t) }));
    return;
  }
  // WHY: after དུས / ན / པས a new doer may start without any mark (རྒན་ལགས་ཕེབས་དུས་སློབ་ཕྲུག་ཚང་མ་ལངས་སོང)
  if (!d || d.who !== 'resp' || s.link === 'switch') return;
  // WHY: a doctor or a leader "said" is plain in most reviewed texts even next to honorific words (the card above
  // covers the verb of saying when it is the title's own; anything else stays quiet)
  if (s.afterCloser && d.mention !== null && d.mention.level === 1) return;
  const compound = nounBeforeVerb(ctx, i, plain.hon);
  // WHY: the one who goes is not marked with the ergative, the one who does or gives something is; a doer
  // in the other case is usually the doer of ANOTHER verb (ཁོང་གིས་…སློབ་གྲྭར་འགྲོ་བའི་གྲ་སྒྲིག་གནང)
  if (plain.kind === 'move' && d.role !== 'abs' && s.link !== 'none') return;
  if ((plain.kind === 'do' || plain.kind === 'give') && d.role !== 'erg' && !compound) return;
  // WHY: …པའི / …པར after a clause link belongs to a clause of its own (purpose, relative), often with another doer
  if (tail.particle && /^[པབ](འི|ར|ས)$/.test(tail.particle.t) && s.link !== 'none') return;

  const words = plain.kind === 'give' ? [plain.hon, ...(plain.humble ? [plain.humble] : [])] : [plain.hon, ...(plain.alt ? [plain.alt] : [])];
  const action = canAuto(plain, tail, s, ctx.next(i)?.t === 'རོགས') ? 'auto' : 'flag';
  // སྐད་ཆ་དྲིས → བཀའ་འདྲི་གནང: the plain object is part of what is replaced
  const askParts = ASK_OBJECT.split('་').length;
  if (sy.t === 'དྲིས' && i - askParts >= 0 && ctx.wordAt(i - askParts, ASK_OBJECT) && ctx.next(i - 1)?.i === i) {
    push(verbFinding(ctx, ctx.syls[i - askParts].s, i, tail, words, '', { ruleId: 'HON-03', action: 'flag', subtype: MISMATCH, explanation: explainHonorific(plain.hon, `${ASK_OBJECT}་${sy.t}`) }));
    return;
  }
  push(verbFinding(ctx, compound?.start ?? sy.s, i, tail, words, compound?.prefix ?? '', { ruleId: 'HON-03', action, subtype: MISMATCH, explanation: explainHonorific(plain.hon, sy.t) }));
}

/** A light verb (བཏང, རྒྱག) after ཁ་པར / སྨོན་ལམ with a respected doer: གནང. The pairs are LIKELY in the table: flag. */
function checkLightVerb(ctx: RuleContext, i: number, s: State, push: Push): void {
  if (s.doer?.who !== 'resp' || s.doer.role !== 'erg' || s.link === 'switch') return;
  const sy = ctx.syls[i];
  const tail = tailOf(ctx, i);
  if (!tail) return;
  for (const noun of LIGHT_VERB_NOUNS) {
    const parts = noun.split('་').length;
    if (i - parts < 0 || !ctx.wordAt(i - parts, noun) || ctx.next(i - 1)?.i !== i) continue;
    const compound = nounBeforeVerb(ctx, i, 'གནང');
    push(verbFinding(ctx, compound?.start ?? sy.s, i, tail, ['གནང'], compound?.prefix ?? '', { ruleId: 'HON-03', action: 'flag', subtype: MISMATCH, explanation: explainHonorific('གནང', sy.t) }));
    return;
  }
}

/** HON-08 (honorific noun + plain verb) and HON-09 (plain noun + honorific verb), for the listed compounds. */
function checkCompound(ctx: RuleContext, i: number, s: State, push: Push): void {
  // HON-01, own meal in honorific: ངས་ཞལ་ལག་མཆོད / བཞེས → ངས་ཁ་ལག་བཟས (reviewer round 2, 2026-11-30). Both words go
  // plain. Only when the writer is clearly the doer and nothing is given to a respected person (that would be ཕུལ).
  if (s.doer?.who === 'self' && s.link !== 'switch' && !s.respRecipient && ctx.wordAt(i, 'ཞལ་ལག')) {
    const v = ctx.next(i, 2);
    const tail = v && ['མཆོད', 'བཞེས'].includes(v.t) ? tailOf(ctx, v.i) : null;
    if (v && tail && ctx.syls[i + 1].sep === 'tsheg') {
      const eat = tail.past ? 'བཟས' : 'ཟ';
      push(verbFinding(ctx, ctx.syls[i].s, v.i, tail, [eat], 'ཁ་ལག་', { ruleId: 'HON-01', action: 'auto', subtype: SELF, explanation: `ཞལ་ལག་${v.t} is honorific; for your own meal write ཁ་ལག་${eat}.` }));
      return;
    }
  }
  for (const [noun, verbs, hon] of HON_NOUN_VERB) {
    if (!ctx.wordAt(i, noun)) continue;
    const v = ctx.next(i, noun.split('་').length);
    if (!v || !verbs.includes(v.t)) return;
    const tail = tailOf(ctx, v.i);
    // WHY: the writer may use the honorific noun for a respected person's phone or work (ངས་ཁོང་ལ་ཞལ་པར་བཏང);
    // making the writer's own verb honorific would be the HON-01 mistake
    if (!tail || (s.doer !== null && s.doer.who !== 'resp')) return;
    push(verbFinding(ctx, v.s, v.i, tail, [hon], '', { ruleId: 'HON-08', action: 'auto', subtype: MIXED, explanation: `With the honorific ${noun} use the honorific verb ${hon} instead of ${v.t}.` }));
    return;
  }
  for (const [noun, honNoun, verbs] of PLAIN_NOUN_WITH_VERB) {
    if (!ctx.wordAt(i, noun)) continue;
    const v = ctx.next(i, noun.split('་').length);
    if (!v || !verbs.includes(v.t) || !tailOf(ctx, v.i) || s.doer?.who === 'self') return;
    // WHY: after a genitive the thing may be someone else's (ང་ཚོའི་ལས་ཀ…གནང)
    if (genitiveBefore(ctx.prev(i)?.t)) return;
    const last = ctx.syls[i + noun.split('་').length - 1];
    push({ ruleId: 'HON-09', action: 'flag', start: ctx.syls[i].s, end: last.e, replacement: honNoun, options: [honNoun], type: 'honorific', subtype: MIXED, explanation: `With the honorific verb ${v.t} use the honorific noun ${honNoun} instead of ${noun}.` });
    return;
  }
}

/** Is the honorific verb at i part of a fixed phrase or a request (HON-14), so that it says nothing about the doer? */
function skipHonorificVerb(ctx: RuleContext, i: number): boolean {
  const sy = ctx.syls[i];
  const after = ctx.next(i)?.t ?? '';
  const before = ctx.prev(i)?.t ?? '';
  // WHY: ཕེབས་རོགས / གནང་རོགས ask the READER to do it; རོགས་གནང is "please"
  if (after === 'རོགས' || before === 'རོགས') return true;
  // WHY: ཕེབས་བསུ "reception", བཞུགས་གདན "seat", གསུང་བཤད "speech", གཟིམ་ཤག "room" are nouns
  if (COURTESY_AFTER[sy.t]?.has(after)) return true;
  // WHY: ག་ལེར་ཕེབས / ག་ལེར་བཞུགས are "goodbye"; ཐུགས་རྗེ་ཆེ་གནང, དགོངས་དག་གནང are thanks and apology
  if (before === 'ལེར' || before === 'ཆེ' || before === 'དག') return true;
  // WHY (HON-07): after another verb གནང only makes that verb polite (བྲིས་གནང); there is no plain word to offer
  if (sy.t === 'གནང' && (VERB_FORMS.has(before) || PLAIN_VERBS.has(before)) && !['ཞིག', 'ཅིག', 'ཤིག'].includes(before)) return true;
  // WHY: after a genitive the word is a noun (ཁོང་གི་གསུང "his words")
  return genitiveBefore(before);
}

/** HON-01 / HON-02 (the writer's own action in honorific) and HON-06 (ཁྱོད + honorific verb). */
function checkHonorificVerb(ctx: RuleContext, i: number, s: State, push: Push, flaggedKhyod: Mention | null): Mention | null {
  const sy = ctx.syls[i];
  const hv = HONORIFIC_VERBS.get(sy.t);
  const d = s.doer;
  if (!hv || !d) return null;
  const tail = tailOf(ctx, i);
  if (!tail || skipHonorificVerb(ctx, i)) return null;

  if (d.who === 'plain' && d.mention?.khyod && s.link === 'none' && !s.respBare && d.mention !== flaggedKhyod) {
    const mn = d.mention;
    const erg = mn.role === 'erg' && mn.last !== mn.npEnd;
    const end = ctx.syls[erg ? mn.last : mn.npEnd].e;
    const text = `ཁྱེད་རང${erg ? '་གིས' : ''}`;
    push({ ruleId: 'HON-06', action: 'flag', start: ctx.syls[mn.at].s, end, replacement: text, options: [text], type: 'honorific', subtype: MIXED, explanation: `ཁྱོད is the plain "you"; with the honorific verb ${sy.t} use the polite ཁྱེད་རང.` });
    return mn;
  }
  // WHY: after དུས / ན / པས the doer may have changed, and a respected person named without a particle may be
  // the one who acts (ངས་བླ་མ་ཕེབས་པ་མཐོང): only the clear cases are reported
  if (d.who !== 'self' || s.link === 'switch' || s.respBare) return null;
  // WHY: the one who goes / sits is not marked with the ergative: after ངས the honorific verb of moving
  // belongs to someone else (ངས་…ཕེབས་པའི་རེ་བ་ཡོད)
  if (hv.kind === 'move' && d.role !== 'abs') return null;

  const past = tail.past;
  // honorific noun + གནང that the writer did: offer the whole plain phrase (ཞལ་པར་གནང → ཁ་པར་བཏང)
  if (sy.t === 'གནང') {
    for (const [noun, honNoun] of PLAIN_NOUN_WITH_VERB) {
      const parts = honNoun.split('་').length;
      if (i - parts < 0 || !ctx.wordAt(i - parts, honNoun) || ctx.next(i - 1)?.i !== i) continue;
      const gap = ctx.text.slice(ctx.syls[i - 1].e, sy.s);
      const light = noun === 'ཁ་པར' ? (past ? 'བཏང' : 'གཏོང') : past ? DO_PLAIN.past : DO_PLAIN.present;
      push(verbFinding(ctx, ctx.syls[i - parts].s, i, tail, [light], noun + gap, { ruleId: 'HON-01', action: 'flag', subtype: SELF, explanation: `${honNoun}་གནང is honorific; for your own action use the plain ${noun}་${light}.` }));
      return null;
    }
  }
  const plains = past ? hv.past : hv.present;
  let humble = past ? hv.humblePast : hv.humblePresent;
  if (humble === 'ཞུ' && past) humble = 'ཞུས';
  let words: string[];
  if (sy.t === 'གནང') {
    const doWord = past ? DO_PLAIN.past : DO_PLAIN.present;
    const give = plains.filter((p) => p !== doWord);
    words = s.respRecipient && humble ? [humble, doWord, ...give] : [doWord, ...give];
  } else if (hv.kind === 'speech') {
    words = s.respRecipient && humble ? [humble, ...plains] : [...plains, ...(humble ? [humble] : [])];
  } else {
    words = [...plains, ...(sy.t === 'བཞེས' && past ? ['ཟས'] : [])];
    // WHY: གསན་བྱུང is "heard" (it came to me): གོ; with other endings "listened": ཉན
    if (sy.t === 'གསན' && ctx.next(i)?.t === 'བྱུང') words.reverse();
  }
  if (!words.length) return null;
  const toRespected = s.respRecipient && (sy.t === 'གནང' || hv.kind === 'speech') && humble !== null;
  const explanation = toRespected
    ? `Use the humble ${humble} instead of ${sy.t} for what you give or say to a respected person.`
    : `${sy.t} is an honorific word; for your own action use the plain ${words[0]}.`;
  push(verbFinding(ctx, sy.s, i, tail, words, '', { ruleId: toRespected ? 'HON-02' : 'HON-01', action: 'flag', subtype: SELF, explanation }));
  return null;
}

/** HON-13: a respected doer "offers" (ཕུལ) something to the writer: the doer's giving is གནང. */
function checkHumbleVerb(ctx: RuleContext, i: number, s: State, push: Push): void {
  const sy = ctx.syls[i];
  const hon = HUMBLE_GIVE.get(sy.t);
  const tail = tailOf(ctx, i);
  // WHY: between two respected people the humble word is right (a minister ཕུལ to a lama): only "to me / us"
  if (!hon || !tail || s.doer?.who !== 'resp' || s.doer.role !== 'erg' || !s.selfRecipient || s.respRecipient || s.link !== 'none') return;
  push(verbFinding(ctx, sy.s, i, tail, [hon], '', { ruleId: 'HON-13', action: 'flag', subtype: MISMATCH, explanation: `${sy.t} is a humble word; a respected person's own giving takes the honorific ${hon}.` }));
}

/** Last syllables of body-part words, plain and honorific: after one of them ན is "aches" and stays (དབུ་ན). */
const BODY_END: ReadonlySet<string> = new Set([...NOUNS.filter((n) => n.body).flatMap((n) => [n.plain.split('་').pop() as string, n.hon.split('་').pop() as string]), 'སོ', 'ཚེམས', 'ལྟོ', 'གྲོད', 'སྐེད', 'རྒྱབ', 'སྙིང']);

/**
 * ན "be ill" with a respected doer. WHY so narrow: ན is nearly always a particle ("in", "if"); it is the verb
 * only before གི་འདུག / གི་ཡོད / སོང / བཞིན, and after a body part the noun is what changes (མགོ་ན → དབུ་ན).
 */
function checkSick(ctx: RuleContext, i: number, s: State, push: Push): void {
  if (s.doer?.who !== 'resp' || s.doer.role !== 'abs' || s.link !== 'none') return;
  const sy = ctx.syls[i];
  const before = ctx.prev(i)?.t;
  if (before === undefined || isVerbish(before) || BODY_END.has(before)) return;
  const n1 = ctx.next(i);
  const n2 = n1 ? ctx.next(n1.i) : null;
  if (!n1) return;
  const explanation = 'Use the honorific སྙུང (or སྐུ་ཁམས་བདེ་པོ་མི་འདུག) instead of ན for a respected person who is ill.';
  if (GENITIVES.has(n1.t) && n2 && (n2.t === 'འདུག' || n2.t === 'ཡོད')) {
    const first = `སྙུང${ctx.text.slice(sy.e, n1.s)}${genitiveAfter('སྙུང')}`;
    const options = n2.t === 'འདུག' ? [first + ctx.text.slice(n1.e, n2.e), 'སྐུ་ཁམས་བདེ་པོ་མི་འདུག'] : [first];
    const end = n2.t === 'འདུག' ? n2.e : n1.e;
    push({ ruleId: 'HON-03', action: 'flag', start: sy.s, end, replacement: options[0], options, type: 'honorific', subtype: MISMATCH, explanation });
  } else if (n1.t === 'སོང' || n1.t === 'བཞིན') {
    push({ ruleId: 'HON-03', action: 'flag', start: sy.s, end: sy.e, replacement: 'སྙུང', options: ['སྙུང'], type: 'honorific', subtype: MISMATCH, explanation });
  }
}

/** Titles for which "he is a …" suggests the respectful ཁོང (strong titles, and a teacher). */
const POLITE_PRONOUN_TITLES: ReadonlyArray<string> = [...TITLES.filter(([, strong]) => strong).map(([t]) => t), 'དགེ་རྒན'];

/**
 * HON-16 (FLAG): "ཁོ / ཁོ་མོ is a teacher / lama …": a respected person is spoken of as ཁོང. Reviewer round 2
 * (2026-11-30): ཁོ་སློབ་དཔོན་རེད → ཁོང་སློབ་དཔོན་རེད. Only the plain "X is Y" clause, where the title is what the
 * person IS; a flag, because which pronoun to use for a person stays the writer's choice (model-veto.ts keeps the
 * writer's pronoun for the same reason).
 */
function politePronoun(ctx: RuleContext, out: RuleFinding[]): void {
  for (const c of ctx.syls) {
    if (!c.clauseEnd || !['ཡིན', 'རེད'].includes(c.t)) continue;
    let a = c.i;
    while (a > 0 && !ctx.syls[a - 1].clauseEnd) a--;
    const p = ctx.syls[a];
    if (p.t !== 'ཁོ' || p.guarded || p.sep !== 'tsheg') continue;
    const herself = ctx.syls[a + 1]?.t === 'མོ';
    const k = herself ? a + 2 : a + 1;
    if (k >= c.i || NOT_A_PRONOUN_BEFORE['ཁོ']?.has(ctx.syls[a + 1]?.t ?? '')) continue;
    const middle = ctx.syls.slice(k, c.i).map((s) => s.t).join('་');
    const title = POLITE_PRONOUN_TITLES.find((t) => middle === t || middle.startsWith(`${t}་`) || middle.endsWith(`་${t}`));
    if (!title) continue;
    const end = herself ? ctx.syls[a + 1].e : p.e;
    out.push({ ruleId: 'HON-16', action: 'flag', start: p.s, end, replacement: 'ཁོང', options: ['ཁོང'], type: 'honorific', subtype: MISMATCH, explanation: `A ${title} is usually spoken of with the respectful ཁོང instead of ${herself ? 'ཁོ་མོ' : 'ཁོ'}.` });
  }
}

function detect(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  politePronoun(ctx, out);
  let from = 0;
  for (let i = 0; i < ctx.syls.length; i++) {
    if (endsSentence(ctx.syls[i])) {
      checkSentence(ctx, from, i, out);
      from = i + 1;
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

export const HONORIFIC_RULES: TibetanRule[] = [{ id: 'HON', group: 'honorific', detect }];
