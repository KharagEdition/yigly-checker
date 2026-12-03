/**
 * Number, plural, pronoun and date rules (group 'number'). Catalogue: research/05-new-rules.md §2 (NEW-NUM-*).
 *
 * What is AUTO here is only what has one reading: a ten word inside a longer number (གསུམ་བཅུ་སོ་གཅིག), 15 and
 * 18 (བཅུ་ལྔ), ཉིས་བརྒྱད, ordinals written with བ, a doubled case on a pronoun (ངའི་གི), weekday names after གཟའ,
 * ཚེ for ཚེས inside a date. Everything a correct sentence could also contain is a FLAG.
 * Left to other modules: mixed Tibetan / Arabic digits (spelling), a clock time without ལ (CASE-18).
 */
import type { RuleContext, RuleFinding, Syl, TibetanRule } from './types';
import {
  BIGGER_UNITS, COMBINING, DAY_NUMBER_STARTS, DECADE_BY_CONNECTOR, DECADE_BY_FIRST, HEADING_WORDS, PRONOUNS, QUANTIFIERS, ROUND_UNITS,
  TIBETAN_DIGITS, UNIT_SET, WEEKDAYS, WRONG_DAY_WORDS, WRONG_TENS, WRONG_WEEKDAYS, isCardinal,
} from '../data/number-words';

type Kind = RuleFinding['type'];

function auto(ruleId: string, start: number, end: number, replacement: string, type: Kind, subtype: string, explanation: string): RuleFinding {
  return { ruleId, action: 'auto', start, end, replacement, type, subtype, explanation };
}
function flag(ruleId: string, start: number, end: number, options: string[], type: Kind, subtype: string, explanation: string): RuleFinding {
  return { ruleId, action: 'flag', start, end, replacement: options[0] ?? '', options, type, subtype, explanation };
}

/** Case endings written joined to an open syllable (བཅུའི, ཤུར, པོས). */
const TAILS = ['འི', 'ར', 'ས'] as const;
/** `t` as one of `bases` plus an optional joined case ending, or null. */
function splitTail(t: string, bases: ReadonlySet<string>): { base: string; tail: string } | null {
  if (bases.has(t)) return { base: t, tail: '' };
  for (const tail of TAILS) if (t.endsWith(tail) && bases.has(t.slice(0, -tail.length))) return { base: t.slice(0, -tail.length), tail };
  return null;
}

const TEN_SYLLABLES: ReadonlySet<string> = new Set(['བཅུ', 'ཅུ', 'ཤུ']);
const GENITIVES: ReadonlySet<string> = new Set(['གི', 'ཀྱི', 'གྱི']);
const ERGATIVES: ReadonlySet<string> = new Set(['གིས', 'ཀྱིས', 'གྱིས']);
/** The syllable is the second half of a teen (བཅུ་གཉིས): the next བཅུ starts a new number ("twelve or thirteen"). */
const isTeenHead = (s: Syl | null): boolean => !!s && (s.t === 'བཅུ' || s.t === 'བཅོ');

// ── NEW-NUM-10 / 15: the ten words ──────────────────────────────────────────────────────────────────────────

/** སུམ་བཅུ, དྲུག་བཅུ, བཞི་ཅུ, གཉིས་བཅུ … → སུམ་ཅུ, དྲུག་ཅུ, བཞི་བཅུ, ཉི་ཤུ; བརྒྱ་ཅུ → བརྒྱད་ཅུ. */
function detectTens(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const n = ctx.next(s.i);
    const second = n && splitTail(n.t, TEN_SYLLABLES);
    if (!n || !second) continue;
    const p = ctx.prev(s.i);
    if (s.t === 'བརྒྱ' && second.base === 'ཅུ') {
      // WHY: after a unit བརྒྱ is "hundred" (ལྔ་བརྒྱ་…), and what follows is a new, broken number: leave it.
      if (p && (UNIT_SET.has(p.t) || COMBINING.has(p.t))) continue;
      out.push(auto('NEW-NUM-15', s.s, s.e, 'བརྒྱད', 'spelling', 'number_form', 'Eighty is བརྒྱད་ཅུ: བརྒྱ is "hundred", བརྒྱད is "eight".'));
      continue;
    }
    const right = WRONG_TENS.get(`${s.t}་${second.base}`);
    if (!right) continue;
    // WHY: བཅུ་གཉིས་བཅུ་གསུམ is "twelve or thirteen": the unit belongs to the teen before it, not to the བཅུ after it.
    if (isTeenHead(p)) continue;
    const decade = DECADE_BY_FIRST.get(right.split('་')[0]);
    const a1 = second.tail ? null : ctx.next(n.i);
    const a2 = a1 ? ctx.next(a1.i) : null;
    // WHY: only inside a longer number (its own connector or རྩ + a unit, or ཐམ་པ) is this surely one number;
    // alone, གསུམ་བཅུ can be "three tens" in a times table, so the text is not changed.
    const inNumber = !!a1 && !!a2 && (((a1.t === decade?.connector || a1.t === 'རྩ') && !!splitTail(a2.t, UNIT_SET)) || (a1.t === 'ཐམ' && a2.t.startsWith('པ')));
    const why = right === 'ཉི་ཤུ' ? 'Twenty is ཉི་ཤུ.' : `The ten word is ${right}: ཅུ after a number word that ends in a consonant, བཅུ after one that ends in a vowel.`;
    const fixed = right + second.tail;
    out.push(inNumber ? auto('NEW-NUM-10', s.s, n.e, fixed, 'spelling', 'number_form', why) : flag('NEW-NUM-10', s.s, n.e, [fixed], 'spelling', 'number_form', why));
  }
  return out;
}

// ── NEW-NUM-14: fifteen and eighteen ────────────────────────────────────────────────────────────────────────

function detectTeens(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const n = ctx.next(s.i);
    if (!n) continue;
    const p = ctx.prev(s.i);
    const after = ctx.next(n.i);
    if (s.t === 'བཅུ') {
      const unit = splitTail(n.t, FIVE_EIGHT);
      if (!unit) continue;
      // WHY: བཞི་བཅུ་ལྔ… is a ten word then a unit (40 + 5, the missing-connector rule), not "fifteen".
      if (p && (UNIT_SET.has(p.t) || DECADE_BY_FIRST.has(p.t))) continue;
      // WHY: བཅུ་ལྔ་བཅུ / བཅུ་བརྒྱད་ཅུ: the unit starts the next ten word ("ten, fifty").
      if (after && BIGGER_UNITS.has(after.t)) continue;
      out.push(auto('NEW-NUM-14', s.s, s.e, 'བཅོ', 'spelling', 'number_form', `${unit.base === 'ལྔ' ? 'Fifteen' : 'Eighteen'} is written བཅོ་${unit.base}, not བཅུ་${unit.base}.`));
    } else if (s.t === 'བཅོ' && n.t === 'བརྒྱ') {
      out.push(auto('NEW-NUM-14', n.s, n.e, 'བརྒྱད', 'spelling', 'number_form', 'Eighteen is བཅོ་བརྒྱད: བརྒྱ is "hundred", བརྒྱད is "eight".'));
    }
  }
  return out;
}
const FIVE_EIGHT: ReadonlySet<string> = new Set(['ལྔ', 'བརྒྱད']);

// ── NEW-NUM-15 / 16: hundred, and the round-number marker ───────────────────────────────────────────────────

function detectHundreds(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const n = ctx.next(s.i);
    if (!n) continue;
    const after = ctx.next(n.i);
    // ཉིས་བརྒྱད, སུམ་བརྒྱད, ཆིག་བརྒྱད: the combining forms stand only before hundred / thousand, never before "eight"
    if (COMBINING.has(s.t) && n.t === 'བརྒྱད') {
      // WHY: ཉིས་བརྒྱད་ཅུ is 280 with the hundred left out; that needs a different fix, so leave it.
      if (after && after.t.startsWith('ཅུ')) continue;
      out.push(auto('NEW-NUM-15', n.s, n.e, 'བརྒྱ', 'spelling', 'number_form', `After ${s.t} the word is བརྒྱ "hundred", not བརྒྱད "eight".`));
      continue;
    }
    const p = ctx.prev(s.i);
    if (s.t === 'བརྒྱད' && n.t === 'ཐམ' && after && after.t.startsWith('པ')) {
      // WHY: ཐམ་པ marks a round ten or hundred; after བཅོ་བརྒྱད or a connector (རྩ་བརྒྱད) the word really is "eight".
      if (p && (isTeenHead(p) || p.t === 'རྩ' || DECADE_BY_CONNECTOR.has(p.t) || p.t === 'ཉེར')) continue;
      out.push(auto('NEW-NUM-15', s.s, s.e, 'བརྒྱ', 'spelling', 'number_form', 'Before ཐམ་པ the round number is བརྒྱ "hundred", not བརྒྱད "eight".'));
      continue;
    }
    // ཐམས་པ / ཐམ་བ after a round number → ཐམ་པ
    if (!splitTail(s.t, ROUND_UNITS)) continue; // WHY: only straight after a number is this the round-number marker
    if (n.t === 'ཐམས' && after && after.t.startsWith('པ')) {
      out.push(auto('NEW-NUM-16', n.s, n.e, 'ཐམ', 'spelling', 'number_form', 'A round number takes ཐམ་པ (ཐམས is from ཐམས་ཅད "all").'));
    } else if (n.t === 'ཐམ' && after && splitTail(after.t, BA)) {
      out.push(auto('NEW-NUM-16', after.s, after.s + 1, 'པ', 'spelling', 'number_form', 'A round number takes ཐམ་པ, with པ.'));
    }
  }
  return out;
}
const BA: ReadonlySet<string> = new Set(['བ']);

// ── NEW-NUM-11 / 12: decade connectors ──────────────────────────────────────────────────────────────────────

function detectConnectors(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const decade = DECADE_BY_FIRST.get(s.t);
    const n = ctx.next(s.i);
    if (!decade || !n || n.t !== decade.second) continue;
    // WHY: བཅུ་བཞི་བཅུ་ལྔ is "fourteen or fifteen": the བཞི belongs to the teen before it.
    if (isTeenHead(ctx.prev(s.i))) continue;
    const c = ctx.next(n.i);
    if (!c) continue;
    const u = ctx.next(c.i);
    const other = DECADE_BY_CONNECTOR.get(c.t);
    if (other && other !== decade && u && splitTail(u.t, UNIT_SET)) {
      // Not AUTO: the writer may have meant either number (སུམ་ཅུ་ཞེ་གཅིག: 31 or 41), so offer both.
      out.push(flag('NEW-NUM-11', s.s, c.e, [`${decade.word}་${decade.connector}`, `${other.word}་${c.t}`], 'spelling', 'number_form',
        `After ${decade.word} the linking syllable is ${decade.connector} (or རྩ); ${c.t} belongs to ${other.word}.`));
      continue;
    }
    const unit = splitTail(c.t, UNIT_SET);
    if (!unit) continue;
    // WHY: བཞི་བཅུ་ལྔ་བཅུ "forty or fifty", ཉི་ཤུ་ལྔ་བརྒྱ: the unit starts the next number.
    if (u && BIGGER_UNITS.has(u.t)) continue;
    out.push(flag('NEW-NUM-12', s.s, c.e, [`${decade.word}་${decade.connector}་${c.t}`, `${decade.short}་${c.t}`], 'spelling', 'number_form',
      `Between ${decade.word} and a unit the linking syllable ${decade.connector} is written (${decade.word}་${decade.connector}་${unit.base}).`));
  }
  return out;
}

// ── NEW-NUM-17 / 18: ordinals ───────────────────────────────────────────────────────────────────────────────

/** After གཅིག་པ these show "is the same", not "the first". */
const SAME_NEXT: ReadonlySet<string> = new Set(['རེད', 'ཡིན', 'མིན', 'མ', 'མི', 'ཡོད', 'མེད', 'འདྲ', 'རང', 'ཞིག']);
/** After a bare བ these show the noun "cow", not a misspelled ordinal (བ་གཉིས, བ་ཕྱུགས, བ་གླང, བ་མོ). */
const COW_NEXT: ReadonlySet<string> = new Set(['ཕྱུགས', 'གླང', 'མོ', 'ཕྲུག', 'ལང']);

function detectOrdinals(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  const headings = new Set(HEADING_WORDS);
  for (const s of ctx.syls) {
    const p = ctx.prev(s.i);
    const n = ctx.next(s.i);
    if (!p) continue;
    // number + བ / བའི → པ / པའི. Not བར ("until": བཅུ་གཉིས་བར་དུ) and not བས ("than": ལྔ་བས་མང).
    if ((s.t === 'བ' || s.t === 'བའི') && (UNIT_SET.has(p.t) || p.t === 'བཅུ')) {
      // WHY: "ལུག་གསུམ་བ་གཉིས" (three sheep, two cows): a counted or named cow follows the number.
      if (s.t === 'བ' && n && (isCardinal(n.t) || COW_NEXT.has(n.t))) continue;
      // a card, not a fix: published Amdo writing spells the ordinal with བ after a vowel (ལྔ་བ, བཞི་བའི) about a third
      // of the time (real-text sweep, 2026-12-03); the standard is པ
      out.push(flag('NEW-NUM-17', s.s, s.s + 1, ['པ'], 'spelling', 'ordinal_form', 'The standard ordinal is the number + པ, also after a vowel: བཞི་པ, ལྔ་པ, བཅུ་པ (བ is a regional spelling).'));
      continue;
    }
    // དང་བོ → དང་པོ
    if (p.t === 'དང' && /^བོ(འི|ར|ས)?$/.test(s.t)) {
      out.push(flag('NEW-NUM-17', s.s, s.s + 1, ['པ'], 'spelling', 'ordinal_form', 'The standard spelling of "first" is དང་པོ, with པ (དང་བོ is a regional spelling).'));
      continue;
    }
    // heading word + གཅིག་པ → དང་པོ
    if (s.t === 'གཅིག' && n && /^པ(འི|ར)?$/.test(n.t)) {
      const p2 = ctx.prev(s.i, 2);
      if (!headings.has(p.t) && !(p2 && headings.has(`${p2.t}་${p.t}`))) continue;
      const after = ctx.next(n.i);
      // WHY: "སློབ་ཚན་གཅིག་པ་རེད" is "it is the same lesson": a verb or negation after གཅིག་པ shows that meaning.
      if (n.t === 'པ' && after && SAME_NEXT.has(after.t)) continue;
      out.push(flag('NEW-NUM-18', s.s, n.e, [`དང་པོ${n.t.slice(1)}`], 'grammar', 'ordinal_form', 'གཅིག་པ means "the same"; "the first" is དང་པོ.'));
    }
  }
  return out;
}

// ── NEW-NUM-01 / 02 / 03 / 05: plural markers ───────────────────────────────────────────────────────────────

/** After དག these show the word "pure / correct" (དག་པ, དག་ཆ, དག་སྣང), not the plural marker. */
const AFTER_DAG_WORD: ReadonlySet<string> = new Set(['པ', 'པོ', 'པའི', 'པར', 'པས', 'ཆ', 'སྣང', 'ཐེར', 'སེལ', 'བྱེད', 'ཡིག', 'བཅོས']);
const DEMONSTRATIVES: ReadonlySet<string> = new Set(['དེ', 'འདི']);

function detectPlurals(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  const quantifiers = new Set(QUANTIFIERS);
  const doubled = 'One plural marker is enough: ཚོ, རྣམས and དག are not combined.';
  for (const s of ctx.syls) {
    const p = ctx.prev(s.i);
    const n = ctx.next(s.i);
    if (!p) continue;
    // ཚོ་རྣམས, རྣམས་ཚོ, ཚོ་དག, (དེ / འདི)་དག་ཚོ
    if (n && s.t === 'ཚོ' && n.t === 'རྣམས') out.push(flag('NEW-NUM-01', s.s, n.e, ['ཚོ', 'རྣམས'], 'grammar', 'plural_marker', doubled));
    else if (n && s.t === 'རྣམས' && n.t === 'ཚོ') out.push(flag('NEW-NUM-01', s.s, n.e, ['རྣམས', 'ཚོ'], 'grammar', 'plural_marker', doubled));
    else if (n && s.t === 'ཚོ' && n.t === 'དག') {
      const after = ctx.next(n.i);
      // WHY: ཚོ་དག་པ…: དག is the word "pure / correct" here.
      if (!(after && AFTER_DAG_WORD.has(after.t))) out.push(flag('NEW-NUM-01', s.s, n.e, ['ཚོ', 'དག'], 'grammar', 'plural_marker', doubled));
    } else if (n && s.t === 'དག' && n.t === 'ཚོ' && DEMONSTRATIVES.has(p.t)) {
      // WHY: only after དེ / འདི is དག surely the plural (དོན་དག་ཚོ "the matters" and ཡིག་དག are words in དག).
      out.push(flag('NEW-NUM-01', s.s, n.e, ['དག', 'ཚོ'], 'grammar', 'plural_marker', doubled));
    }
    // number or quantity word + ཚོ (མི་གསུམ་ཚོ, དེབ་མང་པོ་ཚོ). ང་ཚོ་གསུམ (plural first) is correct and not matched.
    if (s.t === 'ཚོ' || (s.t === 'རྣམས' && !UNIT_SET.has(p.t))) {
      const p2 = ctx.prev(s.i, 2);
      const quantity = p2 && quantifiers.has(`${p2.t}་${p.t}`) ? `${p2.t}་${p.t}` : null;
      // WHY: གཅིག is left out (ཁ་གཅིག "some", གཅིག་ཚོ is not a counted plural); a unit after བཅུ / a ten word is still a number.
      const number = s.t === 'ཚོ' && UNIT_SET.has(p.t) && p.t !== 'གཅིག' ? p.t : null;
      const word = quantity ?? number;
      if (word) {
        const start = quantity ? p2!.s : p.s;
        out.push(flag('NEW-NUM-02', start, s.e, [word], 'grammar', 'plural_marker', `After ${quantity ? 'a quantity word' : 'a number'} no plural marker is written.`));
      }
    }
    // རྣམ for the plural རྣམས
    if (s.t === 'རྣམ' && n) {
      if (n.t === 'ཀྱི' || n.t === 'ཀྱིས' || n.t === 'ཀྱང') {
        // AUTO: ཀྱི / ཀྱིས / ཀྱང follow ད བ ས only, so the ས of རྣམས was dropped (after རྣམ they would be གྱི / གྱིས / ཡང).
        out.push(auto('NEW-NUM-03', s.s, s.e, 'རྣམས', 'spelling', 'plural_marker', 'The plural marker is རྣམས, with a final ས.'));
      } else if (n.t === 'ལ' || n.t === 'ནས' || n.t === 'ནི') {
        out.push(flag('NEW-NUM-03', s.s, s.e, ['རྣམས'], 'spelling', 'plural_marker', 'The plural marker is རྣམས, with a final ས; རྣམ is part of other words (རྣམ་པ, རྣམ་ཤེས).'));
      }
    }
    // ཁགས for ཁག "the various"
    if (s.t === 'ཁགས') out.push(flag('NEW-NUM-05', s.s, s.e, ['ཁག'], 'spelling', 'plural_marker', 'ཁག "the various, section" has no final ས.'));
  }
  return out;
}

// ── NEW-NUM-06 / 07 / 08: pronouns ──────────────────────────────────────────────────────────────────────────

/** Is the syllable at i the end of a personal pronoun (ང, ཁོང, ཁྱེད་རང)? */
function endsPronoun(ctx: RuleContext, s: Syl | null): boolean {
  if (!s) return false;
  if (PRONOUNS.has(s.t)) return true;
  const p = ctx.prev(s.i);
  return s.t === 'རང' && !!p && PRONOUNS.has(p.t);
}
/** After pronoun + (མཚོ / འཚོ / ཚོང) these show the plural was meant: "all", the topic marker, a number. */
const AFTER_PLURAL: ReadonlySet<string> = new Set(['ཚང', 'ནི', 'གཉིས', 'གསུམ', 'བཞི', 'ལྔ']);
const LOOKS_LIKE_TSHO: ReadonlySet<string> = new Set(['མཚོ', 'འཚོ', 'ཚོང']);
const TSO: ReadonlySet<string> = new Set(['ཙོ']);
const JOINED_GENITIVE_PRONOUNS: ReadonlySet<string> = new Set(['ངའི', 'ཁོའི', 'མོའི', 'དེའི', 'འདིའི']);
const JOINED_ERGATIVE_PRONOUNS: ReadonlySet<string> = new Set(['ངས', 'ཁོས']);

function detectPronouns(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const p = ctx.prev(s.i);
    const n = ctx.next(s.i);
    // ཁྱེ་རང, ཁེད་རང → ཁྱེད་རང (ཁྱེ and ཁེད are not words)
    if ((s.t === 'ཁྱེ' || s.t === 'ཁེད') && n && n.t === 'རང') {
      out.push(auto('NEW-NUM-07', s.s, s.e, 'ཁྱེད', 'spelling', 'pronoun_form', '"You" is ཁྱེད་རང.'));
      continue;
    }
    if (s.t === 'ཁྱད' && n && n.t === 'རང') {
      out.push(flag('NEW-NUM-07', s.s, s.e, ['ཁྱེད'], 'spelling', 'pronoun_form', '"You" is ཁྱེད་རང; ཁྱད is "difference".'));
      continue;
    }
    if (!p) continue;
    // pronoun + རངས: either རང, or the ergative རང་གིས
    if (s.t === 'རངས' && PRONOUNS.has(p.t)) {
      out.push(flag('NEW-NUM-07', s.s, s.e, ['རང', 'རང་གིས'], 'spelling', 'pronoun_form', `${p.t}་རང has no final ས; "by …self" is རང་གིས.`));
      continue;
    }
    // pronoun + ཙོ → ཚོ (ཙོ is not a word)
    const tso = splitTail(s.t, TSO);
    if (tso && (endsPronoun(ctx, p) || DEMONSTRATIVES.has(p.t))) {
      out.push(auto('NEW-NUM-07', s.s, s.e, `ཚོ${tso.tail}`, 'spelling', 'pronoun_form', 'The plural marker is ཚོ.'));
      continue;
    }
    // pronoun + མཚོ "lake" / འཚོ "live" / ཚོང "trade" where the plural ཚོ was meant
    if (endsPronoun(ctx, p)) {
      // WHY: "ཁོ་མཚོ་སྔོན་ལ་ཕྱིན", "ང་ཚོང་རྒྱག", "ཁོང་འཚོ་ཐུབ" are correct; only what can follow a plural pronoun
      // and not a lake / trade / living counts (all, the topic ནི, a number), or a joined case on འཚོ (no such word form).
      const bare = LOOKS_LIKE_TSHO.has(s.t) && !!n && AFTER_PLURAL.has(n.t);
      const joined = /^འཚོ(འི|ས|ར)$/.test(s.t);
      if (bare || joined) {
        out.push(flag('NEW-NUM-06', s.s, s.e, [joined ? `ཚོ${s.t.slice(3)}` : 'ཚོ'], 'spelling', 'pronoun_form', `The plural of a pronoun is written ཚོ (${p.t}་ཚོ); ${s.t.slice(0, 3) === 'འཚོ' ? 'འཚོ is "to live"' : s.t === 'མཚོ' ? 'མཚོ is "lake"' : 'ཚོང is "trade"'}.`));
        continue;
      }
    }
    // a second genitive after a joined one: ངའི་གི → ངའི
    if (GENITIVES.has(s.t) && p.t.endsWith('འི')) {
      const pronoun = JOINED_GENITIVE_PRONOUNS.has(p.t) || (p.t === 'ཚོའི' && endsPronoun(ctx, ctx.prev(p.i)));
      const why = `${p.t} already has the genitive (འི); a second one is not written.`;
      // AUTO on pronouns and demonstratives only: on other words the reader should see it (a syllable may be missing).
      out.push(pronoun ? auto('NEW-NUM-08', p.e, s.e, '', 'grammar', 'doubled_particle', why) : flag('NEW-NUM-08', p.s, s.e, [p.t], 'grammar', 'doubled_particle', why));
      continue;
    }
    // a second ergative after a joined one: ངས་ཀྱིས → ངས. ངས་ཀྱང ("I also") is another particle and not matched.
    if (ERGATIVES.has(s.t) && (JOINED_ERGATIVE_PRONOUNS.has(p.t) || (p.t === 'ཚོས' && endsPronoun(ctx, ctx.prev(p.i))))) {
      out.push(auto('NEW-NUM-08', p.e, s.e, '', 'grammar', 'doubled_particle', `${p.t} already has the ergative (ས); a second one is not written.`));
    }
  }
  return out;
}

// ── NEW-NUM-21 / 22 / 23 / 25: dates and times ──────────────────────────────────────────────────────────────

const isDayNumber = (t: string): boolean => DAY_NUMBER_STARTS.has(t) || TIBETAN_DIGITS.test(t);
/** Straight before ཚེས in a date, with the syllable that must stand before it: ཟླ་བའི, ཟླ་(བ་)འདིའི, ཟླ་བ་རྗེས་མའི / སྔོན་མའི. */
const BEFORE_DAY: Readonly<Record<string, ReadonlySet<string>>> = {
  བའི: new Set(['ཟླ']),
  འདིའི: new Set(['ཟླ', 'བ']),
  དེའི: new Set(['ཟླ', 'བ']),
  མའི: new Set(['རྗེས', 'སྔོན']),
};
const AFTER_MONTH: ReadonlySet<string> = new Set(['དང', 'འདི', 'འདིའི', 'དེ', 'དེའི', 'རེ', 'རེར', 'རྗེས', 'སྔོན', 'གཅིག', 'གཉིས', 'གསུམ', 'བཞི', 'ལྔ', 'དྲུག', 'བདུན', 'བརྒྱད', 'དགུ', 'བཅུ']);

function detectDates(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  const { syls } = ctx;
  const weekdays = new Set(WEEKDAYS);
  for (const s of syls) {
    const n = ctx.next(s.i);
    const before = syls[s.i - 1] && syls[s.i - 1].clause === s.clause ? syls[s.i - 1] : null; // also across a space: ཟླ་༥ ཚེས་༡༠
    // ཚེ + day number inside a date → ཚེས
    if (s.t === 'ཚེ' && n && isDayNumber(n.t) && before) {
      // WHY: ཚེ་གཅིག is "one lifetime" and སྐུ་ཚེ་བརྒྱད་ཅུ "eighty years of age": it is a date only when the month
      // word is in the six syllables before it (ཟླ་བ་བཅུ་གཉིས་པའི་ཚེ) …
      let month = false;
      for (let k = 1; k <= 6 && s.i - k >= 0 && syls[s.i - k].clause === s.clause; k++) if (syls[s.i - k].t.startsWith('ཟླ')) month = true;
      // … and what stands right before it is the month phrase: an ordinal (གསུམ་པའི, དང་པོའི, ༥ པའི), "this / last
      // month's", the month word or a digit. WHY: "ཟླ་བ་ཤར་བའི་ཚེ་གཉིས…" ("when the moon rose, the two …") has ཚེ "when".
      const b2 = syls[s.i - 2] && syls[s.i - 2].clause === s.clause ? syls[s.i - 2] : null;
      const ordinal = /^(པ|པའི|པོའི)$/.test(before.t) && !!b2 && (isCardinal(b2.t) || b2.t === 'དང');
      const monthPhrase = ordinal || TIBETAN_DIGITS.test(before.t) || before.t === 'ཟླའི' || (!!b2 && !!BEFORE_DAY[before.t]?.has(b2.t));
      if (month && monthPhrase) out.push(auto('NEW-NUM-21', s.s, s.e, 'ཚེས', 'spelling', 'date_form', 'The day of the month is ཚེས; ཚེ is "life".'));
      continue;
    }
    // ཚེས་བ + number → ཚེས་པ
    if (s.t === 'ཚེས' && n && n.t === 'བ') {
      const after = ctx.next(n.i);
      if (after && isDayNumber(after.t)) out.push(auto('NEW-NUM-21', n.s, n.e, 'པ', 'spelling', 'date_form', 'The day of the month is ཚེས or ཚེས་པ, with པ.'));
      continue;
    }
    // ཟླ་པ → ཟླ་བ
    if (s.t === 'ཟླ' && n && /^པ(འི|ར)?$/.test(n.t)) {
      const after = ctx.next(n.i);
      const why = '"Month, moon" is ཟླ་བ, with བ.';
      // AUTO only where the month is counted or pointed at (ཟླ་པ་གསུམ་པ, ཟླ་པ་འདི); elsewhere the reader decides.
      out.push(after && AFTER_MONTH.has(after.t) ? auto('NEW-NUM-25', n.s, n.s + 1, 'བ', 'spelling', 'date_form', why) : flag('NEW-NUM-25', s.s, n.e, [`ཟླ་བ${n.t.slice(1)}`], 'spelling', 'date_form', why));
      continue;
    }
    // weekdays
    if (n && (s.t === 'གཟའ' || s.t === 'ཟའ' || s.t === 'བཟའ')) {
      const b = ctx.next(n.i);
      if (!b) continue;
      const name = `${n.t}་${b.t}`;
      const stem = b.t.replace(/(འི|ར|ས)$/, '');
      const tail = b.t.slice(stem.length);
      if (s.t === 'གཟའ') {
        if (weekdays.has(name)) continue; // WHY: པ་སངས ends in ས itself; test the correct name before cutting a case ending
        const right = WRONG_WEEKDAYS.get(name) ?? (tail && !weekdays.has(`${n.t}་${stem}`) ? WRONG_WEEKDAYS.get(`${n.t}་${stem}`) : undefined);
        if (right) out.push(auto('NEW-NUM-22', n.s, b.e, right + (WRONG_WEEKDAYS.has(name) ? '' : tail), 'spelling', 'date_form', `The weekday is གཟའ་${right}.`));
      } else if (weekdays.has(name) || weekdays.has(`${n.t}་${stem}`)) {
        const why = 'The weekday word is གཟའ.';
        // ཟའ is not a syllable of any word: fix. བཟའ is "spouse / will eat" (བཟའ་ཟླ): ask, and never before ཟླ་བ.
        if (s.t === 'ཟའ') out.push(auto('NEW-NUM-22', s.s, s.e, 'གཟའ', 'spelling', 'date_form', why));
        else if (n.t !== 'ཟླ') out.push(flag('NEW-NUM-22', s.s, s.e, ['གཟའ'], 'spelling', 'date_form', why));
      }
      continue;
    }
    // ཆུ་ཚད / ཆུ་ཚོལ / ཆུ་ཚོན + a number or ག་ཚོད → ཆུ་ཚོད. FLAG: "water level", "look for water", "watercolour" are words.
    if (s.t === 'ཆུ' && n && (n.t === 'ཚད' || n.t === 'ཚོལ' || n.t === 'ཚོན')) {
      const a = ctx.next(n.i);
      const b = a ? ctx.next(a.i) : null;
      if (a && (isCardinal(a.t) || (a.t === 'ག' && b?.t === 'ཚོད') || (a.t === 'དང' && b?.t.startsWith('པོ')))) {
        out.push(flag('NEW-NUM-23', n.s, n.e, ['ཚོད'], 'spelling', 'date_form', '"Hour, o\'clock" is ཆུ་ཚོད.'));
      }
      continue;
    }
    // month as a plain number + genitive before ཚེས: ཟླ་བ་གསུམ་གྱི་ཚེས་ལྔ → གསུམ་པའི
    if (s.t === 'ཚེས' && n && isDayNumber(n.t)) {
      const g = ctx.prev(s.i);
      const num = g && GENITIVES.has(g.t) ? ctx.prev(g.i) : null;
      const m = num ? ctx.prev(num.i) : null;
      const m2 = num ? ctx.prev(num.i, 2) : null;
      if (g && num && (UNIT_SET.has(num.t) || num.t === 'བཅུ') && m && (m.t === 'ཟླ' || (m.t === 'བ' && m2?.t === 'ཟླ'))) {
        out.push(flag('NEW-NUM-17', num.s, g.e, [`${num.t}་པའི`], 'grammar', 'date_form', 'In a date the month is an ordinal: ཟླ་བ་གསུམ་པའི་ཚེས….'));
      }
    }
  }
  // fixed day words
  for (const s of syls) {
    const n = ctx.next(s.i);
    if (!n) continue;
    for (const w of WRONG_DAY_WORDS) {
      const [a, b] = w.wrong.split('་');
      if (s.t !== a || !(n.t === b || (/[ོེ]$/.test(b) && /^(འི|ར|ས)$/.test(n.t.slice(b.length)) && n.t.startsWith(b)))) continue;
      const p = ctx.prev(s.i);
      // WHY: ནམ་སངས "dawn broke" + ཉིན, ཁ་སངས…: སངས is then part of the word before it.
      if (a === 'སངས' && p && (p.t === 'ནམ' || p.t === 'ཁ')) continue;
      const fixed = w.right + n.t.slice(b.length);
      const why = `The word is ${w.right}.`;
      out.push(w.sure ? auto('NEW-NUM-25', s.s, n.e, fixed, 'spelling', 'date_form', why) : flag('NEW-NUM-25', s.s, n.e, [fixed], 'spelling', 'date_form', why));
    }
  }
  return out;
}

// ── NEW-NUM-27: "more than" and "about" after a number ──────────────────────────────────────────────────────

function detectApproximate(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const p = ctx.prev(s.i);
    if (!p) continue;
    // WHY: only after a round number (བཅུ, ཉི་ཤུ, བརྒྱ): "མི་གསུམ་ལྷགས" is "three people arrived".
    if (s.t === 'ལྷགས' && ROUND_UNITS.has(p.t)) out.push(flag('NEW-NUM-27', s.s, s.e, ['ལྷག'], 'spelling', 'number_form', '"More than" after a number is ལྷག; ལྷགས is "arrived / cold wind".'));
    else if ((s.t === 'ཙམས' || s.t === 'ཅམ') && (ROUND_UNITS.has(p.t) || UNIT_SET.has(p.t))) out.push(flag('NEW-NUM-27', s.s, s.e, ['ཙམ'], 'spelling', 'number_form', '"About" after a number is ཙམ.'));
  }
  return out;
}

const rule = (id: string, detect: (ctx: RuleContext) => RuleFinding[]): TibetanRule => ({ id, group: 'number', detect });

/** In priority order (an earlier finding wins an overlap): word forms first, then the flags on longer spans. */
export const NUMBER_RULES: TibetanRule[] = [
  rule('NEW-NUM-10', detectTens),
  rule('NEW-NUM-14', detectTeens),
  rule('NEW-NUM-15', detectHundreds),
  rule('NEW-NUM-11', detectConnectors),
  rule('NEW-NUM-17', detectOrdinals),
  rule('NEW-NUM-07', detectPronouns),
  rule('NEW-NUM-01', detectPlurals),
  rule('NEW-NUM-21', detectDates),
  rule('NEW-NUM-27', detectApproximate),
];
