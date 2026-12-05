/**
 * Verb rules: stems, connectives, negation, time words, person / evidential auxiliaries, imperatives.
 * Catalogue: docs/ai-models/TIBETAN-GRAMMAR-RULES.md §5.2; research: tibetan-rules/research/02-verbs-tense.md.
 *
 * Tense always comes from the verb table (verb-lexicon.ts), never from the letters of a syllable.
 * AUTO only where correct Tibetan cannot look the same; everything else is a FLAG with options.
 */
import type { RuleContext, RuleFinding, TibetanRule } from './types';
import {
  NOUN_HOMOGRAPHS, clauseBounds, clausePeople, connectorAfter, hasRole, honorificOf, imperativesOf, isPastOnly,
  isPlainVerb, isPresentOnly, isTableVerb, nominalizerAfter, pastsOf, presentsOf, shadSafe, timeWords, volitionOf,
  type ClausePeople, type TimeWord,
} from './verb-lexicon';

/** The linker between a verb and its auxiliary (ཡི is its form after a vowel in verse and older spelling). */
export const CONNECTORS: ReadonlySet<string> = new Set(['གི', 'ཀྱི', 'གྱི', 'ཡི']);

/**
 * Verbs common enough, never anything but a verb, and with a past that SOUNDS different from the present
 * (ཉོ / ཉོས, གཏོང / བཏང), for an automatic stem fix (catalogue: "AUTO for 30 common verbs"). Where only a
 * silent prefix or suffix differs (སྐྱེལ / བསྐྱལ, སྒྲིག / བསྒྲིགས) reviewed texts show both spellings, so those
 * and every other table verb are flagged instead.
 */
const CLEAR_PRESENT: ReadonlySet<string> = new Set([
  'ཉོ', 'ཟ', 'བྱེད', 'འགྲོ', 'ལེན', 'སྤྲོད', 'གཏོང', 'འབྲི', 'ཀློག', 'འཚོལ', 'གཅོད', 'འཇོག', 'འཁྲུད', 'འཚོད', 'རྒྱག', 'སྡུད', 'འདྲི',
  'འདེབས', 'འཚོང', 'འབུལ', 'གསོད', 'འཛུགས', 'སྦྱོང', 'འགོག', 'འབྱེད', 'བཟོ', 'ལྟ',
]);

/**
 * Past stems that are not also written for the present in everyday Tibetan. Many past forms are
 * (གསུངས་ཀྱི་འདུག, བསྐོར་གྱི་ཡོད, བརྒྱབ་ཀྱི་རེད, ཕུལ་གྱི་ཡིན all stand in reviewed texts), so VERB-STEM-01 asks only about these.
 */
const CLEAR_PAST: ReadonlySet<string> = new Set([
  'ཕྱིན', 'བྱས', 'ཉོས', 'བཟོས', 'ཟོས', 'བཟས', 'བྲིས', 'བལྟས', 'བཀླགས', 'བཙོས', 'བཅད', 'སྤྲད', 'བླངས', 'བཏང', 'དྲིས', 'བསླབས', 'བཀྲུས',
  'བཙོངས', 'བསད', 'བཙལ', 'བཏབ', 'སྦྱངས',
]);

/**
 * Even a clear verb is the second half of a noun after these syllables (ལག་ལེན "practice", ལས་བྱེད "staff",
 * ད་ལྟ "now", འགྲོ་གཏོང "expense"), so "noun + ནས / སོང" must be left alone.
 */
const COMPOUND_PREV: Readonly<Record<string, string[]>> = {
  ལེན: ['ལག', 'དང', 'ཁས', 'སྣེ'],
  བྱེད: ['ལས', 'ལྷན'],
  འཚོལ: ['ཞིབ'],
  གཏོང: ['འགྲོ'],
  འཇོག: ['བཀོད', 'ངལ'],
  ལྟ: ['ད', 'དེ', 'འདི', 'ཇི', 'ག', 'ཅི', 'བཟོ', 'འཆར'],
  བཟོ: ['ལག', 'གསར'],
  སྒྲིག: ['གྲ', 'སྟར', 'གོ'],
  སྒྲུབ: ['ཉམས', 'སྒོམ'],
  སྤྲོད: ['ངོ', 'རྒྱུགས', 'རྩིས'],
  སྦྱོང: ['སློབ', 'ཟབ'],
  གཅོད: ['ཐག', 'བཀག', 'ཁྲིམས', 'སྲོག'],
  འདེབས: ['གསོལ', 'སྨོན'],
  འབུལ: ['མཆོད', 'ཞབས'],
  འཚོང: ['ཉོ'],
  འཛུགས: ['འགོ'],
  འགོག: ['བཀག', 'སྔོན'],
  འབྱེད: ['དབྱེ', 'སྒོ'],
  ཀློག: ['དཔེ'],
  འབྲི: ['རི'],
  འགྲོ: ['སྐྱེ', 'འོང'],
  ཟ: ['བ'],
  འཛིན: ['འགོ', 'བདག', 'འཆར', 'ངོས', 'བསྟན', 'རྒྱུན'],
};

/** Table forms that even between a linker and an auxiliary are not safely a verb (or are an auxiliary themselves). */
const NEVER_VERB: ReadonlySet<string> = new Set([
  'སེམས', 'སྐོར', 'རྩེ', 'ན', 'གང', 'ཞིག', 'ཚིག', 'ཁོང', 'ཆོས', 'གོ', 'གསུང', 'སྐྱེས', 'གྲུབ', 'ཁུར', 'ཕྱེ', 'བྱིན', 'བསྟན', 'འདུག',
  'དགོས', 'ཐུབ', 'ཚར', 'སོང', 'དགའ', 'འབྱུང', 'བྱུང',
]);

const inCompound = (ctx: RuleContext, i: number): boolean => (COMPOUND_PREV[ctx.syls[i].t] ?? []).includes(ctx.prev(i)?.t ?? '');

/** First syllable of the verb phrase whose verb is at i: the noun part of a listed compound belongs to it (འགོ་འཛུགས, ལས་ཀ་བྱེད). */
export function verbPhraseStart(ctx: RuleContext, i: number): number {
  if (inCompound(ctx, i)) return i - 1;
  if (i >= 2 && LIGHT_VERBS.has(ctx.syls[i].t) && LIGHT_VERB_COMPOUNDS.some((c) => ctx.wordAt(i - 2, c)) && ctx.prev(i)) return i - 2;
  return i;
}
const tx = (ctx: RuleContext, i: number, n = 1): string => ctx.next(i, n)?.t ?? '';

function finding(ruleId: string, action: 'auto' | 'flag', subtype: string, start: number, end: number, options: string[], explanation: string): RuleFinding {
  return { ruleId, action, start, end, replacement: options[0] ?? '', ...(action === 'flag' ? { options: options.slice(0, 3) } : {}), type: 'grammar', subtype, explanation };
}

/** A finding over syllables i..j whose options keep the tsheg rule before a shad. */
function over(ctx: RuleContext, ruleId: string, action: 'auto' | 'flag', subtype: string, i: number, j: number, options: string[], explanation: string): RuleFinding {
  const fixed = shadSafe(ctx, i, j, options);
  return finding(ruleId, action, subtype, fixed.start, fixed.end, fixed.options, explanation);
}

const uniq = (xs: string[]): string[] => [...new Set(xs.filter(Boolean))];

/** An automatic fix writes the first past stem; the explanation names the other accepted spellings (བཟས, also ཟོས). */
const alsoWritten = (forms: string[]): string => (forms.length > 1 ? ` ${forms.slice(1).join(' / ')} is also written.` : '');

// ───────────────────────── connectives ─────────────────────────

/** VERB-CONN-02: "verb + གི་ཡོད(་རེད) / གི་འདུག + ནས" is never correct: the connective ནས takes the past stem. */
function connAfterAuxiliary(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const v of ctx.syls) {
    const i = v.i;
    // the syllable must be a present stem; a noun look-alike (གང་གི་ཡོད…) is not rewritten
    if (!hasRole(v.t, 'present') || NEVER_VERB.has(v.t)) continue;
    if (!CONNECTORS.has(tx(ctx, i)) || !['ཡོད', 'འདུག'].includes(tx(ctx, i, 2))) continue;
    let k = i + 3;
    if (tx(ctx, i, 3) === 'རེད') k++;
    if (ctx.next(i, k - i)?.t !== 'ནས') continue;
    const past = isPresentOnly(v.t) ? pastsOf(v.t) : { forms: [v.t], ambiguous: false };
    if (!past.forms.length) continue;
    const wrong = ctx.join(i, k);
    const say = (p: string): string => `Before the connective ནས the verb takes its past stem: ${p}་ནས, not ${wrong}.`;
    // two verbs share the present (འཆད): the reader chooses
    if (past.ambiguous) out.push(finding('VERB-CONN-02', 'flag', 'verb_connective', v.s, ctx.syls[k].e, past.forms.map((p) => `${p}་ནས`), say(past.forms[0])));
    else out.push(finding('VERB-CONN-02', 'auto', 'verb_connective', v.s, ctx.syls[k].e, [`${past.forms[0]}་ནས`], say(past.forms[0])));
  }
  return out;
}

/** How the clause ends when it reports a finished action: … སོང / བྱུང (witnessed), … པ་ཡིན / པ་རེད (narrative); else null. */
function perfectiveEnding(ctx: RuleContext, b: number): 'witnessed' | 'narrative' | null {
  const last = ctx.syls[b].t;
  if (last === 'སོང' || last === 'བྱུང') return 'witnessed';
  return (last === 'ཡིན' || last === 'རེད') && ['པ', 'བ'].includes(ctx.prev(b)?.t ?? '') ? 'narrative' : null;
}

/** Going, looking, doing: "while going", "by doing" keep the present stem before ནས, so these are only flagged. */
const MANNER_VERBS: ReadonlySet<string> = new Set(['འགྲོ', 'ལྟ', 'བྱེད', 'རྒྱག']);

/** A habit word (ཉིན་ལྟར, རྒྱུན་དུ …) anywhere in the clause of syllable i. */
function hasHabitWord(ctx: RuleContext, i: number): boolean {
  const [a, b] = clauseBounds(ctx, i);
  return timeWords(ctx, a, b).some((w) => w.kind === 'habit');
}

/** VERB-CONN-01: a present stem directly before "having done" ནས → past stem. */
function connPresentStem(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const v of ctx.syls) {
    // only the clear verbs: for the others reviewed texts keep the present (ལྷུང་ནས, ཞོན་ནས)
    if (!CLEAR_PRESENT.has(v.t) || !isPresentOnly(v.t) || tx(ctx, v.i) !== 'ནས') continue;
    // noun compounds ending in a verb stem take the ablative ནས: ལག་ལེན་ནས, ད་ལྟ་ནས
    if (inCompound(ctx, v.i)) continue;
    // མི + present is a correct negative; leave its clause linking to the model
    if (['མི', 'མ'].includes(ctx.prev(v.i)?.t ?? '')) continue;
    const past = pastsOf(v.t);
    if (!past.forms.length) continue;
    // "does X and then does Y" (habit, plan, instruction) keeps the present before ནས; only a sentence that
    // ends in a finished-action form (… སོང་།, … པ་ཡིན།) makes ནས "having done"
    const [, b] = clauseBounds(ctx, v.i);
    const ending = perfectiveEnding(ctx, b);
    if (!ending || hasHabitWord(ctx, v.i)) continue;
    const say = `Before the connective ནས ("having done") the verb takes its past stem: ${past.forms[0]}་ནས, not ${v.t}་ནས.${alsoWritten(past.forms)}`;
    // AUTO when the sentence reports one witnessed event (… སོང / བྱུང): there ནས is "and then". With the
    // narrative པ་ཡིན / པ་རེད, and for motion or "doing" verbs, present + ནས can also be "while / by doing"
    // (རྡོ་འཕེན་ནས་རྩེད་མོ་རྩེས་པ་རེད stands in reviewed text), so the writer decides.
    const sequence = ending === 'witnessed' && !MANNER_VERBS.has(v.t) && !past.ambiguous;
    out.push(finding('VERB-CONN-01', sequence ? 'auto' : 'flag', 'verb_connective', v.s, v.e, sequence ? [past.forms[0]] : past.forms, say));
  }
  return out;
}

// ───────────────────────── negation ─────────────────────────

/** Verbs that are not a deliberate act, so never take the volitional མི་ཡིན (reviewer 2026-12-05). */
const NON_VOLITIONAL_NEG: ReadonlySet<string> = new Set(['ཆོག', 'དགོས', 'གོ', 'མཐོང']);

/** VERB-NEG-02: the negative of the auxiliary after "verb + གི": གི་མེད, གི་མི་འདུག, གི་མ་རེད, གི་མིན. */
function negOnAuxiliary(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const v of ctx.syls) {
    const i = v.i;
    // ཐུབ "can" is not a deliberate act, so "can not" is ཐུབ་ཀྱི་མེད / ཐུབ་ཀྱི་མ་རེད, never the volitional
    // ཀྱི་མི་ཡིན (reviewer 2026-12-02: སླེབས་ཐུབ་ཀྱི་མི་ཡིན → སླེབས་ཐུབ་ཀྱི་མེད; མིན was wrong)
    if (v.t === 'ཐུབ' && CONNECTORS.has(tx(ctx, i)) && tx(ctx, i, 2) === 'མི' && tx(ctx, i, 3) === 'ཡིན') {
      out.push(over(ctx, 'VERB-NEG-02', 'auto', 'verb_negation', i + 2, i + 3, ['མེད', 'མ་རེད'], `"Can not" is ཐུབ་${tx(ctx, i)}་མེད (or ཐུབ་${tx(ctx, i)}་མ་རེད), not ཐུབ་${tx(ctx, i)}་མི་ཡིན: ཐུབ is not something one decides to do.`));
      continue;
    }
    // ཤེས "know" is not a deliberate act either: ཤེས་ཀྱི་མེད / ཤེས་ཀྱི་མི་འདུག / ཤེས་ཀྱི་མ་རེད, never ཤེས་ཀྱི་མི་ཡིན
    // (reviewer 2026-12-03; མ་རེད confirmed 2026-12-05)
    if (v.t === 'ཤེས' && CONNECTORS.has(tx(ctx, i)) && tx(ctx, i, 2) === 'མི' && tx(ctx, i, 3) === 'ཡིན') {
      out.push(over(ctx, 'VERB-NEG-02', 'auto', 'verb_negation', i + 2, i + 3, ['མེད', 'མི་འདུག', 'མ་རེད'], `"Does not know" is ཤེས་${tx(ctx, i)}་མེད (or ཤེས་${tx(ctx, i)}་མི་འདུག, ཤེས་${tx(ctx, i)}་མ་རེད), not ཤེས་${tx(ctx, i)}་མི་ཡིན: ཤེས is not something one decides to do.`));
      continue;
    }
    // ཆོག "may", དགོས "need", གོ "understand", མཐོང "see" are not deliberate acts either: ཆོག་གི་མེད / ཆོག་གི་མ་རེད,
    // never ཆོག་གི་མི་ཡིན (reviewer 2026-12-05; the reviewer writes གོ་ཡི)
    if (NON_VOLITIONAL_NEG.has(v.t) && (CONNECTORS.has(tx(ctx, i)) || tx(ctx, i) === 'ཡི') && tx(ctx, i, 2) === 'མི' && tx(ctx, i, 3) === 'ཡིན') {
      const c = tx(ctx, i);
      out.push(over(ctx, 'VERB-NEG-02', 'auto', 'verb_negation', i + 2, i + 3, ['མེད', 'མ་རེད'], `The negative is ${v.t}་${c}་མེད (or ${v.t}་${c}་མ་རེད), not ${v.t}་${c}་མི་ཡིན: ${v.t} is not something one decides to do.`));
      continue;
    }
    // only after a real verb: བོད་ཀྱི་མི་ཡོད "there are people of Tibet" has a noun before the genitive
    if (!isPlainVerb(v.t) || NEVER_VERB.has(v.t) || !CONNECTORS.has(tx(ctx, i))) continue;
    const neg = tx(ctx, i, 2);
    const aux = tx(ctx, i, 3);
    const stem = `${v.t}་${tx(ctx, i)}`;
    const add = (j: number, fix: string, why: string): void => {
      out.push(over(ctx, 'VERB-NEG-02', 'auto', 'verb_negation', i + 2, j, [fix], `${why}: ${stem}་${fix}, not ${stem}་${ctx.join(i + 2, j)}.`));
    };
    if (neg === 'མི' && aux === 'ཡོད') {
      if (tx(ctx, i, 4) === 'རེད') add(i + 4, 'ཡོད་མ་རེད', 'The negative of ཡོད་རེད is ཡོད་མ་རེད');
      else add(i + 3, 'མེད', 'ཡོད is negated as མེད');
    } else if (neg === 'མ' && aux === 'འདུག') add(i + 3, 'མི་འདུག', 'འདུག is negated with མི');
    else if (neg === 'མི' && aux === 'རེད') add(i + 3, 'མ་རེད', 'རེད is negated with མ');
    else if (neg === 'མི' && aux === 'ཡིན') add(i + 3, 'མིན', 'ཡིན is negated as མིན');
  }
  return out;
}

/** VERB-NEG-03: ཡོད་མི་རེད → ཡོད་མ་རེད (AUTO); sentence-final མེད་རེད → ཡོད་མ་རེད / མེད་པ་རེད (FLAG). */
function negYodRed(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const y of ctx.syls) {
    if (y.t === 'ཡོད' && tx(ctx, y.i) === 'མི' && tx(ctx, y.i, 2) === 'རེད') {
      const mi = ctx.syls[y.i + 1];
      out.push(finding('VERB-NEG-03', 'auto', 'verb_negation', mi.s, mi.e, ['མ'], 'The negative of ཡོད་རེད is ཡོད་མ་རེད: རེད is negated with མ, not མི.'));
    }
    if (y.t === 'མེད' && tx(ctx, y.i) === 'རེད' && ctx.syls[y.i + 1].clauseEnd) {
      out.push(over(ctx, 'VERB-NEG-03', 'flag', 'verb_negation', y.i, y.i + 1, ['ཡོད་མ་རེད', 'མེད་པ་རེད'], 'The negative of ཡོད་རེད is ཡོད་མ་རེད (or མེད་པ་རེད), not མེད་རེད.'));
    }
  }
  return out;
}

/** Imperative-only stems and the present stem a prohibitive needs (research 02, rule 1). ཐོང is left out: མ་ཐོང is more often a slip for མ་མཐོང. */
const IMPERATIVE_ONLY: Readonly<Record<string, string>> = {
  བྱོས: 'བྱེད', ཟོ: 'ཟ', ལྟོས: 'ལྟ', ཉོན: 'ཉན', ཞོག: 'འཇོག', ཉོལ: 'ཉལ', ཚོལ: 'འཚོལ', རྒྱོབ: 'རྒྱག', ཀློགས: 'ཀློག', སློབས: 'སློབ', ཤོག: 'ཡོང',
};

/**
 * Syllables that form a noun with a following མ (ཨ་མ, བླ་མ, ཚང་མ, ཚོད་མ, སློབ་མ …): there མ is not the negative,
 * and "ཨ་མ་ཤོག" is "Mother, come!".
 */
const MA_NOUN_PREV: ReadonlySet<string> = new Set([
  'ཨ', 'བླ', 'ཉི', 'འོ', 'སྐར', 'ཚོད', 'སྒྲོལ', 'ཐ', 'སྔོན', 'རྗེས', 'གོང', 'འོག', 'ཕྱི', 'སྔ', 'དྲི', 'གཙང', 'ཚང', 'སློབ', 'ལོ', 'ནུ', 'མཆི',
  'རྙིང', 'དངོས', 'ལྷད', 'ཟ', 'ཆུང', 'ནག', 'ཐོག', 'མཐའ', 'བར', 'སྲན', 'གྲོ', 'སོ', 'ཁྲ', 'དྲོ', 'སྐྱུར', 'རྒྱུ', 'ཐུར', 'དགེ', 'བཙུན', 'དཀྱུས',
  'རྐྱང', 'རྫུས', 'གསར', 'ངོ', 'དག', 'ཡུ', 'ར', 'ཞི', 'རྩ', 'ཤ', 'ལྷ', 'ཇོ', 'ཕ', 'ཡོད', 'དང', 'ཡང', 'སྐྱེས', 'མཚན', 'དམ', 'ཐལ', 'སྣ', 'གཞི',
]);
/** Before མི these make a noun: བོད་མི "Tibetan", ཁྱིམ་མི "family member", འཐུས་མི "delegate". */
const MI_NOUN_PREV: ReadonlySet<string> = new Set([
  'བོད', 'རྒྱ', 'ཡུལ', 'ཁྱིམ', 'ནང', 'གྲོང', 'དམག', 'འཐུས', 'ཚོགས', 'སྐྱེ', 'ས', 'སྡེ', 'ཕོ', 'མོ', 'སྤྱི', 'འགོ', 'དབུས', 'ཞིང', 'ཚོང',
  'གི', 'ཀྱི', 'གྱི', 'ཡི', 'དེ', 'འདི', 'མང', 'ཉུང', 'ཕྱི', 'རང', 'གཞན', 'སེར', 'འབྲོག', 'ཁོང', 'གཅིག', 'གཉིས', 'གསུམ', 'ཡོད', 'སྐུ',
]);
const COMMAND_NEXT: ReadonlySet<string> = new Set(['ཨ', 'དང', 'ཤིག', 'ཅིག', 'ཞིག', 'རོགས']);

/** VERB-NEG-01: "don't" is མ + present stem; མ + an imperative-only stem (མ་བྱོས, མ་ཟོ) is wrong. */
function negProhibitive(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const ma of ctx.syls) {
    const present = IMPERATIVE_ONLY[tx(ctx, ma.i)];
    if (ma.t !== 'མ' || !present) continue;
    // མ closing a noun (ཨ་མ་ཤོག "Mother, come!") is not the negative
    const before = ctx.prev(ma.i)?.t ?? '';
    if (MA_NOUN_PREV.has(before) || /འི$/.test(before)) continue;
    const v = ctx.syls[ma.i + 1];
    const [a] = clauseBounds(ctx, ma.i);
    const people = clausePeople(ctx, a, ma.i);
    const pasts = pastsOf(present).forms;
    const past = pasts[0] ?? '';
    const pastTime = timeWords(ctx, a, ma.i).some((w) => w.kind === 'past');
    // a command: the verb ends the clause (or a command particle follows), and the subject is "you" or left out
    const command = (v.clauseEnd || COMMAND_NEXT.has(tx(ctx, v.i))) && people.subject !== 1 && people.subject !== 3 && !pastTime;
    if (command) {
      out.push(finding('VERB-NEG-01', 'auto', 'verb_negation', v.s, v.e, [present], `"Don't" is མ + the present stem: མ་${present}, not མ་${v.t} (${v.t} is the command stem).`));
    } else {
      // with "he" or "I" as subject it may be a slip for the past negative (མ་ཟོ for མ་ཟོས)
      out.push(finding('VERB-NEG-01', 'flag', 'verb_negation', v.s, v.e, uniq([...pasts, present]), `མ is not used with the command stem ${v.t}: write མ་${past} for "did not", or མ་${present} for "don't".`));
    }
  }
  return out;
}

/** Past stems after which མི can only be the negative when a subject is already there (the thing done is not a person). */
const NOT_DONE_TO_PEOPLE: ReadonlySet<string> = new Set([
  'བྱས', 'ཉོས', 'བཟོས', 'ཟོས', 'བཟས', 'བཏུངས', 'འཐུངས', 'བྲིས', 'བཀླགས', 'སྦྱངས', 'བཙོས', 'བཀྲུས', 'བལྟས', 'བཙོངས', 'བླངས', 'སྤྲད', 'དྲིས',
  'ཞུས', 'བསྒྲིགས', 'བསྡུས', 'བརྩམས', 'བསླབས', 'བཅད',
]);
const AFTER_PAST: ReadonlySet<string> = new Set(['པ', 'བ', 'སོང', 'བྱུང', 'ཡོད', 'འདུག']);

/** VERB-NEG-04: a past stem is negated with མ, not མི (མ་བྱས, not མི་བྱས). FLAG: མི is also "person". */
function negPastStem(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const mi of ctx.syls) {
    if (mi.t !== 'མི') continue;
    const v = ctx.next(mi.i);
    if (!v || !isPastOnly(v.t)) continue;
    // བོད་མི་ཕྱིན "the Tibetans went", མི་དེ་…, མང་པོའི་མི: there མི is the noun
    const before = ctx.prev(mi.i)?.t ?? '';
    if (MI_NOUN_PREV.has(before) || /འི$/.test(before)) continue;
    if (!v.clauseEnd && !AFTER_PAST.has(tx(ctx, v.i))) continue;
    const [a] = clauseBounds(ctx, mi.i);
    const people = clausePeople(ctx, a, mi.i);
    // "people went" has no other subject; "he bought people" is not said. Anything else stays unflagged.
    const thing = NOT_DONE_TO_PEOPLE.has(v.t) && mi.i > a;
    const moved = v.t === 'ཕྱིན' && people.subject !== null;
    if (!thing && !moved) continue;
    out.push(finding('VERB-NEG-04', 'flag', 'verb_negation', mi.s, v.e, [`མ་${v.t}`], `A past action is negated with མ + the past stem: མ་${v.t}, not མི་${v.t}.`));
  }
  return out;
}

/** Noun + light-verb compounds whose negative sits before the verb part (ལས་ཀ་མ་བྱས). Shared with ORDER-04. */
export const LIGHT_VERB_COMPOUNDS: ReadonlyArray<string> = [
  'ལས་ཀ', 'ཁྱིམ་ལས', 'ཕྱག་ལས', 'སློབ་སྦྱོང', 'ཁ་པར', 'རོགས་པ', 'རོགས་རམ', 'སྐད་ཆ', 'འབད་བརྩོན', 'གྲ་སྒྲིག', 'ངལ་གསོ', 'དོ་སྣང', 'གཙང་སེལ',
  'ཞིབ་འཇུག', 'རྩེད་མོ', 'གླེང་མོལ', 'འགྲེལ་བཤད', 'ཐག་གཅོད', 'ཕྱག་བདར', 'སྦྱོང་བརྡར', 'གོ་སྒྲིག', 'ལག་ལེན', 'བེད་སྤྱོད', 'ལས་འགུལ', 'གྲོས་བསྡུར',
  'ཞལ་ལག', 'ཁ་ལག', 'ཡིག་རྒྱུགས', 'འགྲན་བསྡུར', 'ལྟ་སྐོར',
];
export const LIGHT_VERBS: ReadonlySet<string> = new Set(['བྱེད', 'བྱས', 'རྒྱག', 'བརྒྱབ', 'གཏོང', 'བཏང', 'གནང', 'ཞུ', 'ཞུས', 'བཟོ', 'བཟོས', 'ཟ', 'ཟོས']);
/** After the light verb only these may follow for the pattern to be one verb phrase (not བྱེད་དུ་བཅུག "made … do"). */
export const AFTER_LIGHT_VERB: ReadonlySet<string> = new Set(['པ', 'བ', 'གི', 'ཀྱི', 'གྱི', 'སོང', 'བྱུང', 'ཡོད', 'མེད', 'འདུག', 'རེད', 'ཡིན', 'ཚར']);

/** The negative at `i` stands before a listed noun + light verb: returns the verb's index, or -1. */
export function negBeforeCompound(ctx: RuleContext, i: number): number {
  const neg = ctx.syls[i].t;
  if (neg !== 'མ' && neg !== 'མི') return -1;
  if (!LIGHT_VERB_COMPOUNDS.some((c) => ctx.wordAt(i + 1, c)) || ctx.syls[i].sep !== 'tsheg') return -1;
  const v = ctx.next(i, 3);
  if (!v || !LIGHT_VERBS.has(v.t)) return -1;
  if (!v.clauseEnd && !AFTER_LIGHT_VERB.has(tx(ctx, v.i))) return -1;
  return v.i;
}

/** VERB-NEG-05: negative before a noun + light-verb compound at the start of a clause (elsewhere ORDER-04 fixes it). */
function negBeforeLightVerb(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const neg of ctx.syls) {
    const vi = negBeforeCompound(ctx, neg.i);
    if (vi < 0) continue;
    const [a] = clauseBounds(ctx, neg.i);
    // only the clause-initial case: མ could be "mother" in literary style, so the reader decides
    if (neg.i !== a || neg.t !== 'མ') continue;
    const noun = ctx.join(neg.i + 1, neg.i + 2);
    const fix = `${noun}་${neg.t}་${ctx.syls[vi].t}`;
    out.push(finding('VERB-NEG-05', 'flag', 'verb_negation', neg.s, ctx.syls[vi].e, [fix], `In a noun + verb compound the negative goes right before the verb: ${fix}.`));
  }
  return out;
}

/** VERB-NEG-06: "I" + མ + present stem as a statement: མ + present is a prohibitive. */
function negFirstPersonPresent(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const ma of ctx.syls) {
    if (ma.t !== 'མ') continue;
    const v = ctx.next(ma.i);
    // the verb must end the sentence: མ་འགྲོ་ན "if (I) don't go" and purpose clauses are correct
    if (!v || !v.clauseEnd || !isPresentOnly(v.t) || NOUN_HOMOGRAPHS.has(v.t)) continue;
    const before = ctx.prev(ma.i)?.t ?? '';
    if (MA_NOUN_PREV.has(before) || /འི$/.test(before)) continue;
    const [a] = clauseBounds(ctx, ma.i);
    const people = clausePeople(ctx, a, ma.i);
    if (people.subject !== 1) continue;
    const times = timeWords(ctx, a, ma.i);
    // every past spelling is offered (མ་བཟས / མ་ཟོས), the written one first
    const pasts = pastsOf(v.t).forms;
    const wont = `མི་${v.t}`;
    const didnt = pasts.length ? `མ་${pasts[0]}` : '';
    const didnts = pasts.map((p) => `མ་${p}`);
    const options = times.some((w) => w.kind === 'past') ? uniq([...didnts, wont]) : uniq([wont, ...didnts]);
    out.push(over(ctx, 'VERB-NEG-06', 'flag', 'verb_negation', ma.i, v.i, options, `མ + present stem is a command ("don't"). For "I won't" write ${wont}; for "I didn't" write ${didnt || 'མ + the past stem'}.`));
  }
  return out;
}

// ───────────────────────── stems and auxiliaries ─────────────────────────

const IMPERFECTIVE_AUX: ReadonlySet<string> = new Set(['ཡོད', 'འདུག', 'ཡིན', 'རེད', 'མེད', 'མིན', 'མི', 'མ']);

/** VERB-STEM-01: གི་ཡོད / གི་འདུག / གི་ཡིན / གི་རེད take the present stem, not the past. */
function stemBeforeImperfective(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const v of ctx.syls) {
    if (!isPastOnly(v.t) || !CONNECTORS.has(tx(ctx, v.i)) || !IMPERFECTIVE_AUX.has(tx(ctx, v.i, 2))) continue;
    // only pasts that are never written for the present; ཕར་ཕྱིན / མཐར་ཕྱིན are nouns
    if (!CLEAR_PAST.has(v.t) || ['ཕར', 'མཐར'].includes(ctx.prev(v.i)?.t ?? '')) continue;
    const present = presentsOf(v.t);
    if (!present.forms.length) continue;
    const fixes = present.forms.map((p) => `${p}་${connectorAfter(p)}`);
    const aux = tx(ctx, v.i, 2);
    const say = `The auxiliary གི་${aux} takes the present stem: ${fixes[0]}་${aux}, not ${v.t}་${tx(ctx, v.i)}་${aux} (${v.t} is the past stem).`;
    // FLAG, not AUTO: everyday writing is loose here (reviewed texts keep བཟུང་གི་ཡོད, ལངས་ཀྱི་ཡོད)
    out.push(finding('VERB-STEM-01', 'flag', 'verb_tense', v.s, ctx.syls[v.i + 1].e, fixes, say));
  }
  return out;
}

/** VERB-STEM-02: the finished-action auxiliaries སོང / བྱུང take the past stem, not the present. */
function stemBeforePerfective(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const v of ctx.syls) {
    // only the clear verbs: reviewed texts keep སྟོན་བྱུང, སྐྱེལ་བྱུང, ལྷུང་སོང, where the stems differ by silent letters
    if (!CLEAR_PRESENT.has(v.t) || !isPresentOnly(v.t) || inCompound(ctx, v.i)) continue;
    const n1 = tx(ctx, v.i);
    const past = pastsOf(v.t);
    if (!past.forms.length) continue;
    const clear = !past.ambiguous;
    if (n1 === 'སོང' || n1 === 'བྱུང') {
      // འགྲོ་སོང is the noun "expense"
      if (v.t === 'འགྲོ' && n1 === 'སོང') continue;
      const aux = ctx.syls[v.i + 1];
      const say = `The auxiliary ${n1} takes the past stem: ${past.forms[0]}་${n1}, not ${v.t}་${n1}.${alsoWritten(past.forms)}`;
      // AUTO only for a clear verb whose auxiliary ends the sentence; a noun look-alike or mid-sentence use is flagged
      out.push(finding('VERB-STEM-02', clear && aux.clauseEnd ? 'auto' : 'flag', 'verb_tense', v.s, v.e, clear && aux.clauseEnd ? [past.forms[0]] : past.forms, say));
    }
    // Not checked: present + ཚར (ཀློག་ཚར་བ་ཡིན stands in reviewed texts) and present + པ་ཡིན / པ་རེད
    // (narrative "it is that one does": ཇ་སྐོལ་བ་ཡིན, ཅ་ལག་འཚོལ་བ་རེད).
  }
  return out;
}

/** VERB-AUX-01: the linker གི joins only imperfective / future auxiliaries; "verb + གི + སོང / བྱུང" is malformed. */
function linkerBeforePerfective(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const v of ctx.syls) {
    const aux = ctx.next(v.i, 2);
    if (!aux || !CONNECTORS.has(tx(ctx, v.i)) || !['སོང', 'བྱུང'].includes(aux.t) || !aux.clauseEnd) continue;
    // only clear verbs: ཁོང་གི་སོང … is a genitive
    const clearPast = isPastOnly(v.t) && !NOUN_HOMOGRAPHS.has(v.t);
    if (!(CLEAR_PRESENT.has(v.t) && !inCompound(ctx, v.i)) && !clearPast) continue;
    // every past spelling is offered, the written one first (ཟ་གི་སོང → བཟས་སོང / ཟོས་སོང, reviewer 2026-12-02)
    const pasts = clearPast ? [v.t] : pastsOf(v.t).forms;
    if (!pasts.length) continue;
    out.push(over(ctx, 'VERB-AUX-01', 'flag', 'verb_auxiliary', v.i, aux.i, pasts.map((p) => `${p}་${aux.t}`), `${aux.t} follows the past stem directly, without གི: ${pasts[0]}་${aux.t}.`));
  }
  return out;
}

// ───────────────────────── imperatives ─────────────────────────

/** VERB-IMP-01: a command with the particle དང takes the imperative stem (བྱོས་དང, ལྟོས་དང). */
function imperativeBeforeDang(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const v of ctx.syls) {
    const dang = ctx.next(v.i);
    // དང must close the sentence; in the middle it is "and"
    if (!dang || dang.t !== 'དང' || !dang.clauseEnd || !/[།༎]/.test(ctx.text.slice(dang.e, dang.e + 2))) continue;
    // nouns before "and" (ལྟ་དང་། སྒོམ་དང་།) and the prohibitive (མ་བྱེད་དང) are correct
    if (!isPlainVerb(v.t) || hasRole(v.t, 'imperative') || ['ལྟ', 'བཟོ', 'སྟོན', 'སློབ', 'འཛིན'].includes(v.t) && !['ལ', 'ར'].includes(ctx.prev(v.i)?.t ?? '')) continue;
    if (['མ', 'མི'].includes(ctx.prev(v.i)?.t ?? '') || inCompound(ctx, v.i)) continue;
    const imps = imperativesOf(v.t);
    if (imps.length !== 1) continue;
    // a list of actions ("…བྱེད་དང་། …བྱེད།") has more text after the shad in the same line; a command with དང ends its line or addresses "you"
    const [a, b] = clauseBounds(ctx, v.i);
    const people = clausePeople(ctx, a, v.i);
    const lastInLine = b === ctx.syls.length - 1 || /^་?[།༎\s]*(\n|$)/.test(ctx.text.slice(dang.e));
    if (people.subject === 1 || people.subject === 3 || (people.subject !== 2 && !lastInLine)) continue;
    out.push(finding('VERB-IMP-01', 'flag', 'verb_imperative', v.s, v.e, imps, `A command takes the imperative stem: ${imps[0]}་དང, not ${v.t}་དང.`));
  }
  return out;
}

/** VERB-IMP-02: an imperative-only stem cannot carry an auxiliary (བྱོས་པ་ཡིན, ཟོ་གི་ཡོད). */
function imperativeWithAuxiliary(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const v of ctx.syls) {
    const present = IMPERATIVE_ONLY[v.t];
    if (!present || v.t === 'ཤོག') continue;
    const n1 = tx(ctx, v.i);
    const n2 = tx(ctx, v.i, 2);
    const pasts = pastsOf(present).forms;
    const past = pasts[0] ?? present;
    if (CONNECTORS.has(n1) && ['ཡོད', 'འདུག', 'ཡིན', 'རེད', 'མེད'].includes(n2)) {
      const fix = `${present}་${connectorAfter(present)}`;
      out.push(finding('VERB-IMP-02', 'flag', 'verb_imperative', v.s, ctx.syls[v.i + 1].e, [fix], `${v.t} is the command stem; before གི་${n2} use the present stem: ${fix}་${n2}.`));
    } else if (['སོང', 'བྱུང'].includes(n1) || (['པ', 'བ'].includes(n1) && ['ཡིན', 'རེད'].includes(n2))) {
      out.push(finding('VERB-IMP-02', 'flag', 'verb_imperative', v.s, v.e, pasts.length ? pasts : [past], `${v.t} is the command stem; for a finished action use the past stem ${past}.`));
    }
  }
  return out;
}

// ───────────────────────── time words ─────────────────────────

/** Between a time word (or the subject) and the verb these start another clause or a quotation: the word no longer dates that verb. */
const CLAUSE_BREAK: ReadonlySet<string> = new Set([
  'ཙང', 'དུས', 'སྐབས', 'རྗེས', 'ཚེ', 'ཟེར', 'ཞེས', 'ཅེས', 'ལབ', 'གསུངས', 'བསམས', 'སྙམ', 'མཁན', 'ནའང', 'ཏེ', 'སྟེ', 'ཞིང', 'ཅིང', 'ཤིང', 'སྟབས', 'ཕྱིན',
]);
const EMBEDDED: ReadonlySet<string> = new Set(['ཡོད', 'ཡིན', 'རེད', 'འདུག', 'མེད', 'མིན', 'རྒྱུ', 'དགོས', 'འཆར']);
/** Second syllables that make ཞིང / ཤིང a noun (field, farmer, tree, wood). */
const NOUN_AFTER_ZHING: ReadonlySet<string> = new Set(['ཁ', 'ཁར', 'ཁའི', 'ཁས', 'པ', 'པས', 'པའི', 'ལས', 'ཚོང', 'སྡོང', 'ཐོག', 'ཆ', 'ཁང']);
/** Everyday nouns ending in པ / བ, whose genitive (ཁང་པའི) is not a relative clause. */
const NOUN_PA: ReadonlySet<string> = new Set(['ཁང་པ', 'སློབ་གྲྭ་པ', 'ཞིང་པ', 'གྲྭ་པ', 'སྨན་པ', 'བོད་པ', 'ཆར་པ', 'ལག་པ', 'རྐང་པ', 'གྲོགས་པ', 'ཟླ་བ', 'རྣ་བ', 'ཚོང་པ', 'འབྲོག་པ', 'མགྲོན་པོ']);
/** Saying and thinking: the time word usually belongs to what was said, not to the saying. */
const SPEECH_VERBS: ReadonlySet<string> = new Set(['གསུངས', 'གསུང', 'ཟེར', 'བཤད', 'ཤོད', 'ལབ', 'ཞུས', 'ཞུ', 'བསམས', 'སེམས', 'དྲིས', 'འདྲི']);
const SICK_NEXT: ReadonlySet<string> = new Set(['ནས', 'གི', 'ཀྱི', 'སོང', 'བྱུང', 'ཚ', 'ནིང']);

/**
 * A clause boundary between syllables from..to-1. `strict` (time rules) also stops at any "verb + ནས / ཀྱང / ཡང"
 * and at every ན; the person rules let a same-subject "having done" clause through.
 */
function clauseBreakBetween(ctx: RuleContext, from: number, to: number, strict: boolean): boolean {
  for (let k = from; k < to; k++) {
    const t = ctx.syls[k].t;
    const prev = k > from ? ctx.syls[k - 1].t : '';
    // ཞིང / ཤིང as the first syllable of a noun is not the connective: ཞིང་ཁ "field", ཞིང་པ "farmer", ཤིང་སྡོང "tree"
    // (found by the rule-case drafts, 2026-11-30: ཁོ་ཁ་སང་ཞིང་ཁར་འགྲོ་གི་རེད was not flagged)
    const nounStart = (t === 'ཞིང' || t === 'ཤིང') && NOUN_AFTER_ZHING.has(ctx.syls[k + 1]?.t ?? '') && ctx.syls[k].sep === 'tsheg';
    if (CLAUSE_BREAK.has(t) && !(t === 'ཕྱིན' && !strict) && !nounStart) return true;
    // relative clause: ཁ་སང་ཉོས་པའི་དེབ (not a noun ending in པ / བ: ཁང་པའི་ནང "inside the house")
    if (/[པབ]འི$/.test(t) && !(prev && !isTableVerb(prev) && NOUN_PA.has(`${prev}་${t.slice(0, -2)}`))) return true;
    // verb + རྒྱུའི / རྒྱུར: "to go" clause (…འགྲོ་རྒྱུའི་ཐག་བཅད): a time word before it dates that verb, not the main one
    if (t === 'རྒྱུའི' || t === 'རྒྱུར') return true;
    if (t === 'ན' && (strict ? ctx.syls[k + 1]?.t !== 'ནིང' : !SICK_NEXT.has(ctx.syls[k + 1]?.t ?? ''))) return true;
    if (strict && ['ནས', 'ཀྱང', 'ཡང'].includes(t) && isTableVerb(prev) && !NEVER_VERB.has(prev)) return true;
    // an auxiliary before the final verb closes an embedded statement: སང་ཉིན་ཚོགས་འདུ་ཡོད་གསུངས་པ་རེད "said there is a meeting tomorrow"
    if (strict && EMBEDDED.has(t)) return true;
  }
  return false;
}

/** Titles that call for an honorific verb in the suggestion (རྒན་ལགས་…ཕེབས་སོང). */
const RESPECTED: ReadonlySet<string> = new Set(['ལགས', 'རིན་པོ་ཆེ', 'སྐུ་ཞབས', 'བླ་མ']);
const hasRespected = (ctx: RuleContext, a: number, upto: number): boolean => {
  for (let k = a; k < upto; k++) for (const w of RESPECTED) if (ctx.wordAt(k, w)) return true;
  return false;
};

/** Past forms to offer for a verb, by who acts (research 02, VERB-TIME-03). */
function pastOptions(ctx: RuleContext, verb: string, people: ClausePeople, a: number, upto: number): string[] {
  const past = isPresentOnly(verb) ? pastsOf(verb).forms[0] : verb;
  if (!past) return [];
  const nom = nominalizerAfter(past);
  const hon = hasRespected(ctx, a, upto) ? honorificOf(verb) : null;
  if (hon) return [`${hon}་སོང`, `${past}་སོང`, `${past}་${nom}་རེད`];
  // done to the speaker (ཁོས་ང་ལ་སྤྲད་བྱུང)
  if (people.receiver1 && people.subject !== 1) return [`${past}་བྱུང`, `${past}་སོང`, `${past}་${nom}་རེད`];
  if (people.subject === 1) {
    const deliberate = volitionOf(verb);
    // "I" did it on purpose → པ་ཡིན; it happened to me → བྱུང; the table does not say → both
    return deliberate === true ? [`${past}་${nom}་ཡིན`] : deliberate === false ? [`${past}་བྱུང`, `${past}་སོང`] : [`${past}་${nom}་ཡིན`, `${past}་བྱུང`];
  }
  return uniq([`${past}་སོང`, `${past}་${nom}་རེད`, verb === 'འགྲོ' ? 'སོང' : '']);
}

interface ClauseTime { past: TimeWord[]; future: TimeWord[]; other: boolean; all: TimeWord[] }

function clauseTime(ctx: RuleContext, a: number, upto: number): ClauseTime {
  const all = timeWords(ctx, a, upto - 1);
  return {
    all,
    past: all.filter((w) => w.kind === 'past' && !w.blocked),
    future: all.filter((w) => w.kind === 'future' && !w.blocked),
    other: all.some((w) => w.kind === 'habit' || w.kind === 'now' || w.blocked),
  };
}

/** VERB-TIME-02 / 03: a past time word with an imperfective (གི་ཡོད, གི་འདུག) or future (གི་ཡིན, གི་རེད) auxiliary. */
function pastTimeWord(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const v of ctx.syls) {
    if (!hasRole(v.t, 'present') || NEVER_VERB.has(v.t) || SPEECH_VERBS.has(v.t) || !CONNECTORS.has(tx(ctx, v.i))) continue;
    const aux = tx(ctx, v.i, 2);
    if (!['ཡོད', 'འདུག', 'ཡིན', 'རེད'].includes(aux)) continue;
    let e = v.i + 2;
    if (aux === 'ཡོད' && tx(ctx, v.i, 3) === 'རེད') e++;
    // the auxiliary must end the sentence: questions (ཡོད་དམ), "when" clauses and quotations go on after it
    if (!ctx.syls[e].clauseEnd) continue;
    const [a] = clauseBounds(ctx, v.i);
    const time = clauseTime(ctx, a, v.i);
    // "since yesterday", a habit word, "today" or a future word in the same clause: not a clear past event
    if (!time.past.length || time.future.length || time.other) continue;
    const word = time.past[time.past.length - 1];
    if (clauseBreakBetween(ctx, word.j + 1, v.i, true)) continue;
    const options = pastOptions(ctx, v.t, clausePeople(ctx, a, v.i), a, v.i);
    if (!options.length) continue;
    const future = aux === 'ཡིན' || aux === 'རེད';
    const wrong = ctx.join(v.i, e);
    out.push(over(ctx, future ? 'VERB-TIME-02' : 'VERB-TIME-03', 'flag', 'verb_tense', v.i, e, options,
      `${ctx.join(word.i, word.j)} is a finished time, but ${wrong} is ${future ? 'a future' : 'an ongoing'} form; for a finished action write ${options[0]}.`));
  }
  return out;
}

/** VERB-TIME-01: a future time word with a finished-action form (པ་ཡིན, པ་རེད, སོང, བྱུང). */
function futureTimeWord(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const v of ctx.syls) {
    if (!hasRole(v.t, 'past') || NEVER_VERB.has(v.t) || SPEECH_VERBS.has(v.t)) continue;
    const n1 = tx(ctx, v.i);
    let e = -1;
    if (['པ', 'བ'].includes(n1) && ['ཡིན', 'རེད'].includes(tx(ctx, v.i, 2))) e = v.i + 2;
    else if (['སོང', 'བྱུང'].includes(n1)) e = v.i + 1;
    if (e < 0 || !ctx.syls[e].clauseEnd) continue;
    const [a] = clauseBounds(ctx, v.i);
    const time = clauseTime(ctx, a, v.i);
    if (!time.future.length || time.past.length || time.other) continue;
    const word = time.future[time.future.length - 1];
    // "if … tomorrow", a quotation, or another clause in between
    if (clauseBreakBetween(ctx, word.j + 1, v.i, true)) continue;
    const present = isPastOnly(v.t) ? presentsOf(v.t).forms[0] : v.t;
    if (!present) continue;
    const link = connectorAfter(present);
    const people = clausePeople(ctx, a, v.i);
    const options = people.subject === 1 ? [`${present}་${link}་ཡིན`, `${present}་${link}་རེད`] : people.subject === null ? [`${present}་${link}་རེད`, `${present}་${link}་ཡིན`] : [`${present}་${link}་རེད`];
    out.push(over(ctx, 'VERB-TIME-01', 'flag', 'verb_tense', v.i, e, options,
      `${ctx.join(word.i, word.j)} is in the future, but ${ctx.join(v.i, e)} is a finished-action form; for the future write ${options[0]}.`));
  }
  return out;
}

// ───────────────────────── person and evidentials ─────────────────────────

/** Verbs that happen to the speaker rather than being done on purpose (research 02, VERB-PER-03). */
const NOT_DELIBERATE: ReadonlySet<string> = new Set(['མཐོང', 'བརྗེད', 'ཚོར', 'ཐུག', 'དྲན', 'ཕྲད', 'འཕྲད']);
/** One's own going, lying down, staying, getting up: nothing reaches the speaker, so བྱུང does not fit. */
const OWN_MOVEMENT: ReadonlySet<string> = new Set(['ཕྱིན', 'ཉལ', 'བསྡད', 'ལངས']);
/** Honorific verbs: "I" is never their subject, so a first-person pronoun before them is something else (ང་ཡབ་ཀྱིས…བཞེངས). */
const HONORIFIC_VERBS: ReadonlySet<string> = new Set(['གསུངས', 'གསུང', 'བཞེངས', 'གནང', 'ཕེབས', 'བཞུགས', 'བཞེས', 'གཟིགས', 'མཁྱེན', 'གསན', 'གཟིམས', 'མཛད']);
const ERGATIVES: ReadonlySet<string> = new Set(['གིས', 'ཀྱིས', 'གྱིས', 'ཡིས']);
const BODY_PARTS: ReadonlyArray<string> = ['མགོ', 'སོ', 'གྲོད་ཁོག', 'རྐང་པ', 'ལག་པ', 'མིག', 'སྐེད་པ', 'རྣ་བ', 'མིད་པ', 'ཕོ་བ', 'རྒྱབ', 'པུས་མོ'];
const COLLOQUIAL_FINAL: ReadonlySet<string> = new Set(['རེད', 'འདུག', 'སོང', 'བྱུང']);

/** The text uses spoken-style endings somewhere: only then is ཡིན / ཡོད reserved for "I" (literary style uses them for everyone). */
const isColloquial = (ctx: RuleContext, except: number): boolean =>
  ctx.syls.some((s) => s.clauseEnd && s.i !== except && COLLOQUIAL_FINAL.has(s.t)) &&
  // a writer who ends other sentences in པ་ཡིན too is using the neutral literary ཡིན
  !ctx.syls.some((s) => s.clauseEnd && s.i !== except && s.t === 'ཡིན' && ['པ', 'བ'].includes(ctx.prev(s.i)?.t ?? ''));

/** Another doer (…གིས) or "and" between the pronoun and the verb: the pronoun may not be this verb's subject. */
function otherDoerBetween(ctx: RuleContext, from: number, to: number): boolean {
  for (let k = from; k < to; k++) if (ERGATIVES.has(ctx.syls[k].t) || ctx.syls[k].t === 'དང') return true;
  return false;
}

/** VERB-PER-01 / 02 / 03: the auxiliary does not fit the person or the kind of verb. FLAG only. */
function personAuxiliary(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const v of ctx.syls) {
    if (!isTableVerb(v.t) || (NEVER_VERB.has(v.t) && v.t !== 'ན')) continue;
    const n1 = tx(ctx, v.i);
    const n2 = tx(ctx, v.i, 2);
    const [a] = clauseBounds(ctx, v.i);
    const people = clausePeople(ctx, a, v.i);
    if (people.subject === null || people.subject === 2) continue;
    // the pronoun must be this verb's subject: no "if / when / said" clause in between
    if (clauseBreakBetween(ctx, people.subjectEnd, v.i, false)) continue;
    const paAux = (n1 === 'པ' || n1 === 'བ') && ctx.syls[v.i + 2]?.clauseEnd ? n2 : '';
    const direct = ctx.syls[v.i + 1]?.clauseEnd ? n1 : '';
    const flag = (ruleId: string, j: number, options: string[], why: string): void => {
      out.push(over(ctx, ruleId, 'flag', 'verb_auxiliary', v.i, j, options, why));
    };

    if (people.subject === 1) {
      if (paAux === 'ཡིན' && NOT_DELIBERATE.has(v.t)) {
        flag('VERB-PER-03', v.i + 2, [`${v.t}་བྱུང`], `${v.t} is not a deliberate act, so with "I" the past is ${v.t}་བྱུང, not ${v.t}་${n1}་ཡིན.`);
      } else if (paAux === 'རེད' && hasRole(v.t, 'past') && volitionOf(v.t) === true && !NOT_DELIBERATE.has(v.t) && !HONORIFIC_VERBS.has(v.t) &&
        // narrative style allows པ་རེད after a "having done" clause or another doer; only the plain "I did X" is asked about
        !clauseBreakBetween(ctx, people.subjectEnd, v.i, true) && !otherDoerBetween(ctx, people.subjectEnd, v.i)) {
        flag('VERB-PER-01', v.i + 2, [`${v.t}་${n1}་ཡིན`], `With "I" as the doer of a deliberate act the past is ${v.t}་${n1}་ཡིན, not ${v.t}་${n1}་རེད.`);
      } else if (direct === 'བྱུང' && OWN_MOVEMENT.has(v.t)) {
        const options = uniq([`${v.t}་${nominalizerAfter(v.t)}་ཡིན`, v.t === 'ཕྱིན' ? 'སོང' : '']);
        flag('VERB-PER-01', v.i + 1, options, `བྱུང is for what happens to the speaker; for one's own deliberate act write ${options[0]}.`);
      } else if (v.t === 'ན' && CONNECTORS.has(n1) && n2 === 'ཡོད' && ctx.syls[v.i + 2].clauseEnd && BODY_PARTS.some((p) => ctx.wordAt(v.i - p.split('་').length, p))) {
        flag('VERB-PER-03', v.i + 2, [`ན་${n1}་འདུག`], 'A pain felt right now takes འདུག even with "I": ན་གི་འདུག, not ན་གི་ཡོད.');
      }
      continue;
    }

    // third person
    // Not flagged: "ཁོང་གིས་ང་ལ་…གནང་སོང" (receiver ང་ལ with སོང). The textbook form is བྱུང, but reviewed texts keep སོང.
    if (direct === 'བྱུང' && OWN_MOVEMENT.has(v.t) && !people.anyFirst) {
      const options = [`${v.t}་སོང`, `${v.t}་${nominalizerAfter(v.t)}་རེད`];
      flag('VERB-PER-02', v.i + 1, options, `བྱུང is a first-person form; for "he / she / they" write ${options[0]} or ${options[1]}.`);
    } else if (paAux === 'ཡིན' && hasRole(v.t, 'past') && !people.anyFirst && isColloquial(ctx, v.i + 2)) {
      flag('VERB-PER-02', v.i + 2, [`${v.t}་${n1}་རེད`], `In everyday style "he / she / they" take ${v.t}་${n1}་རེད; ${v.t}་${n1}་ཡིན is the first-person form.`);
    }
  }
  return out;
}

/** Pronouns that may open a "X is Y" sentence, by person. ཁོ་མོ, ང་ཚོ, ཁོང་ཚོ are the pronoun plus PRONOUN_TAIL-like syllables. */
const COPULA_FIRST: ReadonlySet<string> = new Set(['ང', 'ངེད']);
const COPULA_THIRD: ReadonlySet<string> = new Set(['ཁོ', 'ཁོང']);
const COPULA_TAIL: ReadonlySet<string> = new Set(['ཚོ', 'རང', 'མོ', 'གཉིས', 'ཅག']);
/** Between the pronoun and the copula these mean it is not a plain "X is Y" (a doer, place, receiver, source, verb chain). */
const NOT_EQUATIONAL: ReadonlySet<string> = new Set([
  'གིས', 'ཀྱིས', 'གྱིས', 'ཡིས', 'ལ', 'ར', 'དུ', 'ཏུ', 'སུ', 'རུ', 'ནས', 'ལས', 'གི', 'ཀྱི', 'གྱི', 'འི', 'ཡི', 'ནི', 'དང', 'ཀྱང', 'ཡང', 'ན', 'ཙམ', 'ལྟར',
]);

/**
 * VERB-PER-04: "X is Y" with a pronoun subject (no verb): ང / ང་ཚོ takes ཡིན, ཁོ / ཁོང / ཁོ་མོ takes རེད in everyday
 * Tibetan. Reviewer round 2 (2026-11-30): ཁོ་སློབ་དཔོན་ཡིན → ཁོ་སློབ་དཔོན་རེད, ང་བོད་པ་རེད → ང་བོད་པ་ཡིན.
 * Only the plain shape is touched: the clause starts with the bare pronoun (no ergative, no case particle after it),
 * then one to five syllables of noun phrase with no particle, no verb before the copula, then ཡིན / རེད / མིན / མ་རེད
 * and the end of the clause. Literary writing uses ཡིན for every person (ཁོ་ནི་…ཞིག་ཡིན in the reviewed answers), so a
 * third-person ཡིན is left alone when the clause has ནི (excluded above) or the text uses literary endings; a
 * first-person རེད is never right in this shape.
 */
function copulaPerson(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  const literary = ctx.syls.some((s) => s.clauseEnd && /^(ངོ|སོ|དོ|ནོ|བོ|མོ|རོ|ལོ|གོ|འོ|ཏོ)$/.test(s.t)) || ctx.syls.some((s) => s.t === 'ནི');
  for (const c of ctx.syls) {
    if (!c.clauseEnd) continue;
    const neg = c.t === 'རེད' && ctx.syls[c.i - 1]?.t === 'མ';
    if (!['ཡིན', 'རེད', 'མིན'].includes(c.t)) continue;
    const copStart = neg ? c.i - 1 : c.i;
    const [a] = clauseBounds(ctx, c.i);
    const p = ctx.syls[a].t;
    const person = COPULA_FIRST.has(p) ? 1 : COPULA_THIRD.has(p) ? 3 : null;
    if (person === null) continue;
    let k = a + 1;
    while (k < copStart && COPULA_TAIL.has(ctx.syls[k].t)) k++;
    // ཁོ་མོ is third person even though མོ is a tail; ང་མོ is not a word
    if (person === 1 && ctx.syls[a + 1]?.t === 'མོ') continue;
    const n = copStart - k;
    if (n < 1 || n > 5) continue;
    const between = ctx.syls.slice(k, copStart);
    if (between.some((s) => NOT_EQUATIONAL.has(s.t) || s.sep !== 'tsheg' || s.guarded)) continue;
    // a verb (or verb + པ / བ) right before the copula is VERB-PER-01 / 02 territory
    const last = between[between.length - 1].t;
    const beforeLast = between.length > 1 ? between[between.length - 2].t : '';
    if (isTableVerb(last) || CONNECTORS.has(last) || ((last === 'པ' || last === 'བ') && isTableVerb(beforeLast) && !['བོད', 'ཕྱི', 'ནང'].includes(beforeLast))) continue;
    const isYin = c.t === 'ཡིན' || c.t === 'མིན';
    if (person === 1 && !isYin) {
      out.push(over(ctx, 'VERB-PER-04', 'auto', 'verb_auxiliary', copStart, c.i, [neg ? 'མིན' : 'ཡིན'], `With "I / we" the copula is ${neg ? 'མིན' : 'ཡིན'}, not ${neg ? 'མ་རེད' : 'རེད'}.`));
    } else if (person === 3 && isYin && !literary) {
      out.push(over(ctx, 'VERB-PER-04', 'auto', 'verb_auxiliary', copStart, c.i, [c.t === 'མིན' ? 'མ་རེད' : 'རེད'], `With "he / she / they" everyday Tibetan uses ${c.t === 'མིན' ? 'མ་རེད' : 'རེད'}; ${c.t} is for "I / we".`));
    }
  }
  return out;
}

const rule = (id: string, detect: (ctx: RuleContext) => RuleFinding[]): TibetanRule => ({ id, group: 'verb', detect });

/** In priority order: the automatic fixes first, so a flag never hides one. */
export const VERB_RULES: TibetanRule[] = [
  rule('VERB-CONN-02', connAfterAuxiliary),
  rule('VERB-CONN-01', connPresentStem),
  rule('VERB-NEG-02', negOnAuxiliary),
  rule('VERB-NEG-03', negYodRed),
  rule('VERB-NEG-01', negProhibitive),
  rule('VERB-STEM-01', stemBeforeImperfective),
  rule('VERB-STEM-02', stemBeforePerfective),
  rule('VERB-NEG-04', negPastStem),
  rule('VERB-NEG-05', negBeforeLightVerb),
  rule('VERB-NEG-06', negFirstPersonPresent),
  rule('VERB-AUX-01', linkerBeforePerfective),
  rule('VERB-IMP-01', imperativeBeforeDang),
  rule('VERB-IMP-02', imperativeWithAuxiliary),
  rule('VERB-TIME-01', futureTimeWord),
  rule('VERB-TIME-02', pastTimeWord),
  rule('VERB-PER-01', personAuxiliary),
  rule('VERB-PER-04', copulaPerson),
];
