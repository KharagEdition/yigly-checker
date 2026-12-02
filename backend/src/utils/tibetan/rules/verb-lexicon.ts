/**
 * Lookups for the verb and word-order rules, built once from the verb table (../data/verbs.ts), plus the
 * small clause helpers both rule modules share (who the subject is, which time words a clause has).
 *
 * Public API (other rule modules may use these; keep it small):
 *   stemHits, hasRole, isTableVerb, isPlainVerb      what a written syllable is in the verb table
 *   isPresentOnly / pastsOf, isPastOnly / presentsOf  stem pairs for verbs whose past differs
 *   imperativesOf, honorificOf, volitionOf            other columns of the table
 *   connectorAfter, nominalizerAfter, endsInNga       spelling of what follows a stem
 *   clauseBounds, clausePeople, timeWords, subjectPrefixEnd, endsSubjectOrTime, shadSafe
 *
 * Tense is NEVER read from the letters of a syllable: only from the table.
 */
import { VERBS, type VerbEntry } from '../data/verbs';
import { finalClass } from '../syllables';
import type { RuleContext } from './types';

export type StemRole = 'present' | 'past' | 'future' | 'imperative';

export interface StemHit {
  entry: VerbEntry;
  roles: Set<StemRole>;
}

const FORMS = new Map<string, StemHit[]>();

function addForm(form: string, entry: VerbEntry, role: StemRole): void {
  if (!form) return;
  const hits = FORMS.get(form) ?? [];
  let hit = hits.find((h) => h.entry === entry);
  if (!hit) {
    hit = { entry, roles: new Set() };
    hits.push(hit);
  }
  hit.roles.add(role);
  FORMS.set(form, hits);
}

for (const v of VERBS) {
  addForm(v.present, v, 'present');
  v.presentVariants.forEach((f) => addForm(f, v, 'present'));
  addForm(v.past, v, 'past');
  v.pastVariants.forEach((f) => addForm(f, v, 'past'));
  addForm(v.future, v, 'future');
  addForm(v.imperative, v, 'imperative');
}

/** Every verb-table entry the written syllable belongs to, with the stems it can be. */
export const stemHits = (s: string): ReadonlyArray<StemHit> => FORMS.get(s) ?? [];

export const hasRole = (s: string, role: StemRole): boolean => stemHits(s).some((h) => h.roles.has(role));

/** A present or past form of a table verb (future-only and imperative-only forms such as བྱ "bird" do not count). */
export const isTableVerb = (s: string): boolean => hasRole(s, 'present') || hasRole(s, 'past');

/**
 * Verb forms that are ALSO a common noun, particle or name part. A stem rule must not reason about them:
 * སེམས "mind", སྐོར "about", རྩེ "peak", ན "if / in", ཚིག "word", གྲུབ (names), ཁོང "he" …
 */
export const NOUN_HOMOGRAPHS: ReadonlySet<string> = new Set([
  // present-looking
  'སེམས', 'སྐོར', 'རྩེ', 'གསུང', 'འབབ', 'སྦྱིན', 'རྩི', 'སྐྱེད', 'སྐམ', 'ཤོད', 'རྒོད', 'རྟོག', 'འདུལ', 'སྒོམ', 'རྩོམ', 'སྤྱོད',
  'འཇུག', 'འབྱུང', 'སྐྱེ', 'འཆི', 'ཞུ', 'འདུ', 'འཚོ', 'གསོ', 'འོང', 'སྦྱོར', 'འཕོ', 'འགྱུར', 'འཁུར', 'འཐབ', 'བཟླ', 'འགྲང',
  'འཐུ', 'འཇལ', 'འཐག', 'སྐྱོང', 'སྲུང', 'ལང', 'འགྲུབ', 'སྤོ', 'རྐུ', 'རྐོ',
  // same in every tense
  'ན', 'གང', 'ཞིག', 'ལོག', 'ཐོན', 'ཕོག', 'ཉམས', 'ཆགས', 'ཤོར', 'ཁོལ', 'ཚར', 'ལྷག', 'དགའ', 'གོ', 'འདུག', 'དགོས', 'ཐུབ', 'ཆུད',
  // past-looking
  'གྲུབ', 'ཚིག', 'ཁུར', 'ཕྱེ', 'སྐྱེས', 'བྱིན', 'ཤི', 'ཆད', 'བསྟན', 'འདུས', 'གྱུར', 'ཐོར', 'དོར', 'ཕུད', 'བྲོས', 'སྦས', 'དྲངས',
  'ཕབ', 'སོང', 'ངུས', 'བོས', 'འོངས', 'ཕུལ', 'ཕྲད', 'བབས', 'བབ', 'འཕོས', 'འཚོས', 'སྐམས', 'བཀང', 'བཏགས', 'བརྩིས', 'བཅོས',
  // imperative-looking
  'ཁོང', 'ཁོག', 'ཆོས', 'ཚོས', 'ལོངས', 'ཐོབས', 'ཐོགས', 'ཆུག', 'ཁོད', 'སོད', 'ཕོབ', 'དེད',
]);

/** A table verb form that is not also a common noun or particle. */
export const isPlainVerb = (s: string): boolean => isTableVerb(s) && !NOUN_HOMOGRAPHS.has(s);

/**
 * The everyday past where the table lists the classical one first (research 02, §2). Not ཟ: the reviewer chose
 * བཟས as the written form a fix gives, with ཟོས offered as the other spelling (2026-12-02).
 */
const MODERN_PAST: Readonly<Record<string, string>> = { འཐུང: 'འཐུངས' };

/** The form is a present stem and never a past stem: its verb's past is written differently. */
export const isPresentOnly = (s: string): boolean => hasRole(s, 'present') && !hasRole(s, 'past');

/** The form is a past stem and never a present stem (a classical future spelled the same does not count). */
export const isPastOnly = (s: string): boolean => hasRole(s, 'past') && !hasRole(s, 'present');

const unique = (xs: string[]): string[] => [...new Set(xs.filter(Boolean))];

/**
 * Past stems for a present form, best first. `ambiguous` when two different verbs share the present
 * (འཆད "explain" → བཤད, འཆད "break" → ཆད): a rule must then FLAG, not AUTO.
 */
export function pastsOf(present: string): { forms: string[]; ambiguous: boolean } {
  const hits = stemHits(present).filter((h) => h.roles.has('present'));
  const perEntry = hits.map((h) => unique([MODERN_PAST[h.entry.present] ?? '', h.entry.past, ...h.entry.pastVariants]).filter((f) => f !== 'སོང' || h.entry.present !== 'འགྲོ'));
  const firsts = unique(perEntry.map((p) => p[0] ?? ''));
  return { forms: unique([...firsts, ...perEntry.flat()]), ambiguous: firsts.length > 1 };
}

/** Present stems for a past form, best first; `ambiguous` as in pastsOf (བཏགས: འདོགས "tie" / འཐག "weave"). */
export function presentsOf(past: string): { forms: string[]; ambiguous: boolean } {
  const forms = unique(stemHits(past).filter((h) => h.roles.has('past')).map((h) => h.entry.present));
  return { forms, ambiguous: forms.length > 1 };
}

/** Imperative stems of the verb(s) a form belongs to. */
export const imperativesOf = (s: string): string[] => unique(stemHits(s).filter((h) => h.roles.has('present') || h.roles.has('past')).map((h) => h.entry.imperative));

/** The one-word honorific of a verb form (འགྲོ / ཕྱིན → ཕེབས), or null when the table has none or several. */
export function honorificOf(s: string): string | null {
  const all = unique(stemHits(s).map((h) => h.entry.honorific ?? ''));
  return all.length === 1 && /^[^\s/(་]+$/.test(all[0]) ? all[0] : null;
}

/** true: every reading is a deliberate act; false: none is (མཐོང "see"); null: mixed or unknown. */
export function volitionOf(s: string): boolean | null {
  const vals = unique(stemHits(s).filter((h) => h.roles.has('present') || h.roles.has('past')).map((h) => String(h.entry.volitional)));
  return vals.length === 1 && vals[0] !== 'null' ? vals[0] === 'true' : null;
}

/** The linker before an auxiliary: གི after ག ང and vowels, ཀྱི after ད བ ས, གྱི after ན མ ར ལ. */
export function connectorAfter(stem: string): string {
  const c = finalClass(stem);
  if (c === 'ད' || c === 'བ' || c === 'ས') return 'ཀྱི';
  if (c === 'ན' || c === 'མ' || c === 'ར' || c === 'ལ') return 'གྱི';
  return 'གི';
}

/** པ after ག ད ན བ མ ས, བ after ང འ ར ལ and vowels (verb stems only). */
export function nominalizerAfter(stem: string): string {
  const c = finalClass(stem);
  return c === 'ག' || c === 'ད' || c === 'ན' || c === 'བ' || c === 'མ' || c === 'ས' ? 'པ' : 'བ';
}

/** The syllable's last consonant is ང (it keeps its tsheg before a shad: སོང་།). */
export const endsInNga = (syllable: string): boolean => syllable.replace(/[ཱ-྄]+$/, '').endsWith('ང');

// ───────────────────────── clause helpers ─────────────────────────

const SHAD = /[།༎༏༐༑༔]/;

/** First and last syllable index of the clause that syllable i is in. */
export function clauseBounds(ctx: RuleContext, i: number): [number, number] {
  let a = i;
  let b = i;
  while (a > 0 && ctx.syls[a - 1].clause === ctx.syls[i].clause) a--;
  while (b < ctx.syls.length - 1 && ctx.syls[b + 1].clause === ctx.syls[i].clause) b++;
  return [a, b];
}

/**
 * A replacement for syllables i..j that keeps the tsheg rule before a shad: the tsheg stays only after a
 * final ང (སོང་། but རེད།). Every option of one finding shares the span, so the span takes the old tsheg in
 * and each option brings its own.
 */
export function shadSafe(ctx: RuleContext, i: number, j: number, options: string[]): { start: number; end: number; options: string[] } {
  const start = ctx.syls[i].s;
  let end = ctx.syls[j].e;
  const tshegThenShad = ctx.text[end] === '་' && SHAD.test(ctx.text[end + 1] ?? '');
  const shadNext = tshegThenShad || SHAD.test(ctx.text[end] ?? '');
  if (tshegThenShad) end += 1;
  const last = (o: string): string => o.split('་').pop() ?? '';
  return { start, end, options: options.map((o) => (shadNext && endsInNga(last(o)) ? `${o}་` : o)) };
}

const FIRST = new Set(['ང', 'ངས', 'ངེད']);
const SECOND = new Set(['ཁྱོད', 'ཁྱེད', 'ཁྱོས']);
const THIRD = new Set(['ཁོ', 'ཁོས', 'ཁོང']);
/** What may follow a pronoun and still be the same pronoun: plural, "self", ཁོ་མོ, and their ergatives. */
const PRONOUN_TAIL = new Set(['ཚོ', 'ཚོས', 'རང', 'མོ', 'མོས', 'གཉིས', 'ཅག']);
const ERGATIVE = new Set(['གིས', 'ཀྱིས', 'གྱིས', 'ཡིས']);
/** After a pronoun these make it something other than the subject: receiver, companion, source, owner. (Not ལས: ང་ལས་ཁུངས་སུ… "I … to the office".) */
const NOT_SUBJECT_NEXT = new Set(['ལ', 'དང', 'ནས', 'གི', 'ཀྱི', 'གྱི', 'ཚོར', 'ཚོའི']);
/** ང / ཁོང as the first syllable of another word: ང་རྒྱལ "pride", ཁོང་ཁྲོ "anger". */
const NOT_PRONOUN_NEXT = new Set(['རྒྱལ', 'རོ', 'ཁྲོ']);

export interface ClausePeople {
  /** Person of the first subject pronoun before `upto` (null: no pronoun subject). */
  subject: 1 | 2 | 3 | null;
  /** Index of the syllable after that pronoun group. */
  subjectEnd: number;
  /** ང་ལ / ངར / ང་ཚོར: the speaker receives the action. */
  receiver1: boolean;
  /** Any first-person word at all (ང, ངའི, ངར, ང་ཚོ …), subject or not. */
  anyFirst: boolean;
}

/** Skips plural / "self" / ergative syllables after a pronoun at i; returns the index after the group. */
function pronounGroupEnd(ctx: RuleContext, i: number, b: number): number {
  let k = i + 1;
  while (k <= b && PRONOUN_TAIL.has(ctx.syls[k].t) && ctx.syls[k - 1].sep === 'tsheg') k++;
  if (k <= b && ERGATIVE.has(ctx.syls[k].t) && ctx.syls[k - 1].sep === 'tsheg') k++;
  return k;
}

/** Who is named in syllables a..upto-1 of a clause (pronouns only: names would need a name list). */
export function clausePeople(ctx: RuleContext, a: number, upto: number): ClausePeople {
  const out: ClausePeople = { subject: null, subjectEnd: a, receiver1: false, anyFirst: false };
  for (let i = a; i < upto; i++) {
    const t = ctx.syls[i].t;
    const nx = i + 1 < upto ? ctx.syls[i + 1].t : '';
    if (/^(ང|ངས|ངའི|ངར|ངེད)$/.test(t) && !NOT_PRONOUN_NEXT.has(nx)) out.anyFirst = true;
    if (t === 'ངར' || (t === 'ང' && (nx === 'ལ' || nx === 'ཚོར')) || (t === 'ང' && nx === 'ཚོ' && ctx.syls[i + 2]?.t === 'ལ' && i + 2 < upto)) out.receiver1 = true;
    if (out.subject !== null) continue;
    const person: 1 | 2 | 3 | null = FIRST.has(t) ? 1 : SECOND.has(t) ? 2 : THIRD.has(t) ? 3 : null;
    if (person === null || NOT_PRONOUN_NEXT.has(nx)) continue;
    const end = pronounGroupEnd(ctx, i, upto - 1);
    const after = end < upto ? ctx.syls[end].t : '';
    if (NOT_SUBJECT_NEXT.has(nx) || NOT_SUBJECT_NEXT.has(after)) continue;
    out.subject = person;
    out.subjectEnd = end;
  }
  return out;
}

export type TimeKind = 'past' | 'future' | 'habit' | 'now';

export interface TimeWord {
  kind: TimeKind;
  /** First and last syllable index (part-of-day words after it included: ཁ་སང་དགོང་མོ). */
  i: number;
  j: number;
  /** "since / until / of / than / like yesterday": the word does not date the main verb. */
  blocked: boolean;
}

const PAST_WORDS = ['ཁ་སང', 'མདང་དགོང', 'ཁ་ཉིན', 'ན་ནིང', 'གཞེ་ནིང', 'གཞི་ནིང'];
const FUTURE_WORDS = ['སང་ཉིན', 'སང་ཞོགས', 'གནངས་ཉིན', 'སང་ལོ', 'སང་ཕོད'];
/** Past words with which "used to" (imperfective) is normal, and other signs of habit. */
const HABIT_WORDS = ['སྔོན་མ', 'སྔོན་ཆད', 'སྔར', 'སྔ་མོ', 'ཆུང་དུས', 'རྒྱུན་དུ', 'རྟག་པར', 'ཉིན་རེ', 'ཉིན་རེར', 'ཉིན་ལྟར', 'ཡང་ཡང', 'སྐབས་སྐབས', 'དུས་རྒྱུན', 'ནམ་རྒྱུན', 'ལོ་ལྟར', 'ཟླ་རེ', 'ལོ་རེ', 'ཡང་སེ', 'དུས་རྟག'];
const NOW_WORDS = ['དེ་རིང', 'ད་ལྟ', 'ད་ཆ', 'དེང་སང', 'ད་ནང', 'དོ་ནུབ', 'དོ་དགོང', 'ད་ལོ'];
/** "last week / next month": the unit, then སྔོན་མ(ར) or རྗེས་མ(ར). Alone, སྔོན་མ is "formerly" and རྗེས་མ "the latter". */
const UNITS = ['ཟླ་བ', 'གཟའ་འཁོར', 'བདུན་ཕྲག', 'ལོ'];
const PART_OF_DAY = ['དགོང་མོ', 'དགོང་དག', 'དགོང་དྲོ', 'ཞོགས་པ', 'ཞོགས་ཀས', 'སྔ་དྲོ', 'ཕྱི་དྲོ', 'ཉིན་གུང', 'མཚན་མོ', 'མཚན་ལ', 'ཉིན་མོ'];
/** After a time word: since, until, genitive ("yesterday's"), than, like, and. */
const TIME_BLOCK_NEXT = new Set(['ནས', 'ཚུན', 'བར', 'གི', 'ཀྱི', 'གྱི', 'ལས', 'བཞིན', 'ནང', 'དང', 'ལྟར', 'འདྲ']);

const wordLen = (w: string): number => w.split('་').length;

/** The time words of clause a..b (see research 02, §4.1). */
export function timeWords(ctx: RuleContext, a: number, b: number): TimeWord[] {
  const out: TimeWord[] = [];
  const push = (kind: TimeKind, i: number, len: number): number => {
    let j = i + len - 1;
    for (const p of PART_OF_DAY) if (j + 1 <= b && ctx.wordAt(j + 1, p) && ctx.syls[j].sep === 'tsheg') j += wordLen(p);
    const nx = j + 1 <= b && ctx.syls[j].sep === 'tsheg' ? ctx.syls[j + 1].t : '';
    out.push({ kind, i, j, blocked: TIME_BLOCK_NEXT.has(nx) || /འི$/.test(ctx.syls[j].t) });
    return j;
  };
  for (let i = a; i <= b; i++) {
    const hit = (words: string[]): string | undefined => words.filter((w) => i + wordLen(w) - 1 <= b && ctx.wordAt(i, w)).sort((x, y) => y.length - x.length)[0];
    const unit = hit(UNITS);
    if (unit) {
      const k = i + wordLen(unit);
      const rel = k + 1 <= b && ctx.syls[k - 1].sep === 'tsheg' ? `${ctx.syls[k].t}་${ctx.syls[k + 1].t}` : '';
      if (rel === 'སྔོན་མ' || rel === 'སྔོན་མར') { i = push('past', i, wordLen(unit) + 2); continue; }
      if (rel === 'རྗེས་མ' || rel === 'རྗེས་མར') { i = push('future', i, wordLen(unit) + 2); continue; }
    }
    const past = hit(PAST_WORDS);
    const future = hit(FUTURE_WORDS);
    const habit = hit(HABIT_WORDS);
    const now = hit(NOW_WORDS);
    if (past) i = push('past', i, wordLen(past));
    else if (future) i = push('future', i, wordLen(future));
    else if (habit) i = push('habit', i, wordLen(habit));
    else if (now) i = push('now', i, wordLen(now));
  }
  return out;
}

/**
 * Index of the first syllable after the clause's leading subject pronoun and time words
 * (ང་ཚོ་ཉིན་རེར | …, ཁ་སང | …): where a phrase moved from behind the verb is put back.
 */
export function subjectPrefixEnd(ctx: RuleContext, a: number, b: number): number {
  const times = timeWords(ctx, a, b);
  let p = a;
  for (let guard = 0; guard < 6; guard++) {
    const t = ctx.syls[p]?.t ?? '';
    const tw = times.find((w) => w.i === p && !w.blocked);
    if (tw) { p = tw.j + 1; continue; }
    if ((FIRST.has(t) || SECOND.has(t) || THIRD.has(t)) && !NOT_PRONOUN_NEXT.has(ctx.syls[p + 1]?.t ?? '')) {
      const end = pronounGroupEnd(ctx, p, b);
      if (NOT_SUBJECT_NEXT.has(ctx.syls[end]?.t ?? '')) break;
      p = end;
      continue;
    }
    break;
  }
  return p;
}

/** Syllable i-1 closes a subject pronoun or a time word, so syllable i cannot be the noun མི "person" / མ "mother" as subject. */
export function endsSubjectOrTime(ctx: RuleContext, a: number, i: number): boolean {
  if (i <= a) return false;
  if (timeWords(ctx, a, i - 1).some((w) => w.j === i - 1 && !w.blocked)) return true;
  const people = clausePeople(ctx, a, i);
  return people.subject !== null && people.subjectEnd === i;
}
