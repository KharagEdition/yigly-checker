/**
 * Sentence-level rules (group 'sentence'): checks that look at a clause or the whole text, without parsing.
 * Catalogue: research/05-new-rules.md §6 (NEW-SENT-*), plus the self-contained word-level rows NEW-PART-11
 * (ག་རེད → ག་རེ), NEW-PART-17 / 18 (conditional གལ་ཏེ … ན), NEW-PART-19 (པས / པར / པའི after an auxiliary) and the
 * sentence frames NEW-VERB-05 (question word + yes/no particle), NEW-VERB-20 / 21 (ཡིན vs ཡོད).
 *
 * AUTO only where the wrong form has no correct reading: a doubled case particle, ག་རེད་རེད, གལ་སྟེ, ཡིན་བས. The
 * rest depends on meaning a rule cannot see, so it is a FLAG.
 */
import { VERBS } from '../data/verbs';
import { finalClass } from '../syllables';
import type { RuleContext, RuleFinding, Syl, TibetanRule } from './types';

type Kind = RuleFinding['type'];

function auto(ruleId: string, start: number, end: number, replacement: string, type: Kind, subtype: string, explanation: string): RuleFinding {
  return { ruleId, action: 'auto', start, end, replacement, type, subtype, explanation };
}
function flag(ruleId: string, start: number, end: number, options: string[], type: Kind, subtype: string, explanation: string): RuleFinding {
  return { ruleId, action: 'flag', start, end, replacement: options[0] ?? '', options, type, subtype, explanation };
}
const words = (s: string): ReadonlySet<string> => new Set(s.split(/\s+/).filter(Boolean));

/** Auxiliaries and copulas that end a spoken clause. */
const AUX = words('ཡིན ཡོད མེད མིན རེད འདུག');
/** Every present and past stem in the verb table, plus the auxiliaries. */
const VERB_FORMS: ReadonlySet<string> = new Set([
  ...AUX, 'སོང', 'བྱུང', 'ཐུབ', 'ཆོག', 'དགོས', 'ཤེས', 'མྱོང', 'ཚར',
  ...VERBS.flatMap((v) => [v.present, v.past, ...v.presentVariants, ...v.pastVariants]).filter((x) => x && !x.includes(' ')),
]);
const NEGATIONS = words('མ མི མེད མིན མེན');

// ── NEW-SENT-01: a doubled particle ─────────────────────────────────────────────────────────────────────────

/**
 * Case particles and connectives that are never written twice. Not listed on purpose: ལ (ལ་ལ "some"), ན (ན་ན
 * "if ill"), སུ (སུ་སུ "who all"), ཡང (ཡང་ཡང "again and again"), དུ, ནས, དང, and all words (རེ་རེ, སོ་སོ, ཁག་ཁག).
 */
const NEVER_DOUBLED = words('གི ཀྱི གྱི གིས ཀྱིས གྱིས ཀྱང ཏུ ནི ཏེ སྟེ ཅིང');
/** Particles that are also words (ཞིང "field", ཤིང "wood", ཚོ, རྣམས), so a pair is asked about, not removed. */
const DOUBLED_ASK = words('ཞིང ཤིང ཚོ རྣམས དང');
/** After the pair these make the second syllable a word: ཞིང་པ farmer, ཞིང་ཁ field, ཤིང་ཏོག fruit, ཚོ་ཆུང small group. */
const WORD_AFTER_PAIR = words('ཁ པ པའི པས པོ ཏོག ཆུང ཁང ཚལ སྡོང ལས མཁན རྟ ཁམས གཞི ཆེན པ་ཚོ');

function detectDoubled(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const n = ctx.next(s.i);
    if (!n) continue;
    if (n.t === s.t && (NEVER_DOUBLED.has(s.t) || DOUBLED_ASK.has(s.t))) {
      // WHY: a word ending in the same letters (ཡི་གི is "letter"; ཏུ after ཤིན) is not the particle: the particle
      // needs a word before it, so a pair at the clause start is left alone.
      if (!ctx.prev(s.i)) continue;
      const a = ctx.next(n.i);
      // WHY: "…འགྱུར་ཞིང་ཞིང་པ" (turns, and the farmers…), "སློབ་མ་ཚོ་ཚོ་ཆུང" (the students into groups): the second
      // syllable starts a word.
      if (DOUBLED_ASK.has(s.t) && a && WORD_AFTER_PAIR.has(a.t)) continue;
      const why = `The particle ${s.t} is written twice.`;
      out.push(NEVER_DOUBLED.has(s.t) ? auto('NEW-SENT-01', s.e, n.e, '', 'grammar', 'doubled_particle', why) : flag('NEW-SENT-01', s.s, n.e, [s.t], 'grammar', 'doubled_particle', why));
      continue;
    }
    // a joined genitive written twice: པའིའི → པའི
    if (/[^\s]འིའི$/.test(s.t)) out.push(auto('NEW-SENT-01', s.e - 2, s.e, '', 'grammar', 'doubled_particle', 'The genitive འི is written twice.'));
  }
  return out;
}

// ── NEW-SENT-07: the same words typed twice ─────────────────────────────────────────────────────────────────

/**
 * Two-syllable words that are repeated on purpose: adverbs and adjectives (ག་ལེ་ག་ལེ "slowly", ཡག་པོ་ཡག་པོ),
 * courtesy (ལགས་སོ་ལགས་སོ), distributives (རིམ་པ་རིམ་པ), sound words. The rule also skips any pair whose second
 * syllable is an adjective ending (པོ, མོ) or a reduplication itself (ཁྱུག་ཁྱུག).
 */
const REPEATED_ON_PURPOSE = words('ག་ལེ ཡག་པོ ལགས་སོ ལགས་ཡིན རིམ་པ ཅུང་ཟད ཏོག་ཙམ ཁ་ཤས ཉུང་ཉུང མང་མང ད་ལྟ ད་རེས ཡིན་ཡིན འོང་འོང ཨ་ཙི ཧ་ཧ ཧེ་ཧེ ཁ་ཁ');

function detectRepeatedWords(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  const { syls } = ctx;
  for (let i = 0; i + 3 < syls.length; i++) {
    const a = syls[i];
    const b = ctx.next(i);
    const c = b && ctx.next(b.i);
    const d = c && ctx.next(c.i);
    if (!b || !c || !d || a.t !== c.t || b.t !== d.t || a.t === b.t) continue;
    const word = `${a.t}་${b.t}`;
    // WHY: repetition is a normal way to say "very" or "each" in Tibetan; only an ordinary noun phrase repeated is a slip.
    if (REPEATED_ON_PURPOSE.has(word) || /^[པབམ]ོ$/.test(b.t)) continue;
    // WHY: a verb in the pair (བྱས་ནས་བྱས་ནས "doing it over and over", འགྲོ་བཞིན་འགྲོ་བཞིན) is a repeated action.
    if (VERB_FORMS.has(a.t) || VERB_FORMS.has(b.t)) continue;
    out.push(flag('NEW-SENT-07', c.s, d.e + (d.sep === 'tsheg' ? 1 : 0), [''], 'grammar', 'repeated_word', `${word} is written twice in a row.`));
    i += 3;
  }
  return out;
}

// ── NEW-SENT-08: a text that starts with a bound particle ───────────────────────────────────────────────────

const BOUND_START = words('གི ཀྱི གྱི གིས ཀྱིས གྱིས ཏུ ནི ཀྱང ཅིང ཞིང');

function detectBoundStart(ctx: RuleContext): RuleFinding[] {
  const first = ctx.syls[0];
  // WHY: only the very start of the text (the selection may have cut a word before it); after a shad PUNCT-12 decides.
  if (!first || first.s !== ctx.text.search(/\S/) || !BOUND_START.has(first.t)) return [];
  const n = ctx.next(0);
  // WHY: ཞིང་ཁ "field", ཞིང་པ "farmer", ནི་ལ: the syllable starts a word.
  if (first.t === 'ཞིང' || first.t === 'ནི') return [];
  if (!n) return [];
  return [flag('NEW-SENT-08', first.s, first.e, [], 'grammar', 'sentence_form', `The text starts with the particle ${first.t}, which always follows a word: a word may be missing before it.`)];
}

// ── NEW-SENT-02: the text ends in a genitive or the topic ནི ────────────────────────────────────────────────

const GENITIVES = words('གི ཀྱི གྱི');

function detectUnfinished(ctx: RuleContext): RuleFinding[] {
  const { syls, text } = ctx;
  const last = syls[syls.length - 1];
  // WHY: four syllables at least (a short chat answer like ངའི། is fine) and nothing after it but a shad.
  if (!last || syls.length < 4 || !/^[་།༎\s]*$/.test(text.slice(last.e))) return [];
  const p = ctx.prev(last.i);
  if (!p) return [];
  // After a verb གི is the imperfective marker cut short in speech (ཡོང་གི), not a genitive. Fine in speech and chat,
  // but writing needs the auxiliary (reviewer 2026-12-05: ཡོང་གི → ཡོང་གི་འདུག): a card, never a change.
  if (GENITIVES.has(last.t) && VERB_FORMS.has(p.t)) {
    return [flag('NEW-SENT-02', last.s, last.e, [`${last.t}་འདུག`], 'grammar', 'sentence_form', `${p.t}་${last.t} without an auxiliary is spoken style; in writing the sentence ends with one: ${p.t}་${last.t}་འདུག.`)];
  }
  if (!GENITIVES.has(last.t) && last.t !== 'ནི') return [];
  return [flag('NEW-SENT-02', last.s, last.e, [], 'grammar', 'sentence_form', `The sentence ends in ${last.t}, which links to a word after it: the sentence looks unfinished.`)];
}

// ── NEW-SENT-04: "(not) any" without a negative verb ────────────────────────────────────────────────────────

/** གཅིག་ཀྱང is left out: it is also "one … too" (སྤྱི་ལེ་གཅིག་ཀྱང་བཟོ་བཅོས་བྱེད "repair the one km too", reviewed data). */
const ANY_WORDS: ReadonlyArray<string> = ['སུ་ཡང', 'གང་ཡང', 'ཅི་ཡང', 'ག་རེ་ཡང', 'ག་པར་ཡང', 'གཏན་ནས', 'ཁྱོན་ནས'];
/** After "anyone / anything" these make it positive: ཡང་རུང "any is fine", ཡང་ཆོག, ཡང་འགྲིག. */
const ANY_POSITIVE = words('རུང ཆོག འགྲིག');
/** Clause words after which the clause goes on into another one, so the negative can be further on. */
const CLAUSE_LINKS = words('ན ནས ཏེ སྟེ ཅིང ཞིང ཤིང ཀྱང ཡང དུས སྐབས ཙང སྟབས པས བས');

function detectAny(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  const { syls } = ctx;
  for (const s of syls) {
    const w = ANY_WORDS.find((x) => ctx.wordAt(s.i, x));
    if (!w) continue;
    const len = w.split('་').length;
    const after = syls[s.i + len];
    // WHY: སུ / གང after a word is a la-don or "which" (ཕྱོགས་སུ་ཡང), not "anyone": the indefinite starts the phrase
    // or follows its noun with no case ending.
    const p = ctx.prev(s.i);
    if ((w === 'སུ་ཡང' || w === 'གང་ཡང') && p && finalClass(p.t) === 'ས') continue;
    if (after && after.clause === s.clause && ANY_POSITIVE.has(after.t)) continue;
    let negative = false;
    let linked = false;
    let end = s.i + len - 1;
    for (let k = s.i + len; k < syls.length && syls[k].clause === s.clause; k++) {
      if (NEGATIONS.has(syls[k].t)) negative = true;
      if (CLAUSE_LINKS.has(syls[k].t) || ANY_POSITIVE.has(syls[k].t)) linked = true;
      end = k;
    }
    // WHY: a linked clause (གང་ཡང་ཡིན་ན "whatever it is", ཅི་ཡང་བྱས་ཀྱང) is concessive, not "nothing".
    if (negative || linked || end === s.i + len - 1) continue;
    out.push(flag('NEW-SENT-04', s.s, syls[s.i + len - 1].e, [], 'grammar', 'negative_polarity', `${w} means "(not) any…" and needs a negative verb (མི / མ / མེད / མིན) in its clause.`));
  }
  return out;
}

// ── NEW-SENT-05: the receiver of giving and telling without ལ ───────────────────────────────────────────────

const ERGATIVE_PRONOUNS = words('ངས ཁོས མོས ཁོང་གིས ཁྱེད་རང་གིས ཁྱོད་ཀྱིས ང་ཚོས ཁོ་ཚོས ཁོང་ཚོས');
const BARE_RECEIVERS = words('ཁོ ཁོང མོ ཁྱོད ང');
const GIVE_TELL = words('སྤྲད སྤྲོད བྱིན སྟེར ཕུལ བཤད ལབ ཞུས བསྟན བཏང བསྐུར');
/** After the bare pronoun these show it is not a receiver: plural, genitive, "self", "and", a case ending. */
const NOT_RECEIVER_NEXT = words('ཚོ ཚོའི རང གི ཀྱི གྱི ལ དང ནི ཡང ཀྱང གཉིས ཚང ཉིད');

function detectReceiver(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  const { syls } = ctx;
  for (const s of syls) {
    if (!BARE_RECEIVERS.has(s.t)) continue;
    const p = ctx.prev(s.i);
    const p2 = p ? ctx.prev(p.i) : null;
    const erg = p && (ERGATIVE_PRONOUNS.has(p.t) || (p2 && ERGATIVE_PRONOUNS.has(`${p2.t}་${p.t}`)));
    if (!p || !erg) continue;
    const n = ctx.next(s.i);
    if (!n || NOT_RECEIVER_NEXT.has(n.t)) continue;
    // the give / tell verb within the next 4 syllables, nothing but the object between
    let verb: Syl | null = null;
    for (let k = 1, cur: Syl | null = n; cur && k <= 4; k++, cur = ctx.next(cur.i)) {
      if (GIVE_TELL.has(cur.t)) { verb = cur; break; }
      if (VERB_FORMS.has(cur.t) || NEGATIONS.has(cur.t)) break; // WHY: another verb first: the pronoun may be its object
    }
    if (!verb || verb === n) continue; // WHY: "ངས་ཁོ་བཏང" (I sent him): the pronoun is the thing given / sent
    out.push(flag('NEW-SENT-05', s.s, s.e, s.t === 'ཁོང' || s.t === 'ཁྱོད' ? [`${s.t}་ལ`] : [`${s.t}་ལ`, `${s.t}ར`], 'grammar', 'receiver_marker', `The person something is given or told to takes ལ: ${s.t}་ལ.`));
  }
  return out;
}

// ── NEW-PART-11: ག་རེད for ག་རེ ─────────────────────────────────────────────────────────────────────────────

const AFTER_WHAT = words('ཡིན བྱེད བྱས ཟེར ལབ འདུག ཡོད དགོས ཟ ཉོ བཤད');

function detectGaRe(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    if (s.t !== 'རེད') continue;
    const p = ctx.prev(s.i);
    const n = ctx.next(s.i);
    if (!p || p.t !== 'ག' || !n) continue;
    // WHY: ག་རེད། alone is a short "what is it?", so only a verb after it proves the ད is a slip.
    const why = '"What" is ག་རེ, without ད (ག་རེ་རེད "what is it").';
    if (n.t === 'རེད') out.push(auto('NEW-PART-11', s.s, s.e, 'རེ', 'spelling', 'question_form', why));
    else if (AFTER_WHAT.has(n.t)) out.push(flag('NEW-PART-11', s.s, s.e, ['རེ'], 'spelling', 'question_form', why));
  }
  return out;
}

// ── NEW-PART-19: པས / པར / པའི after an auxiliary ───────────────────────────────────────────────────────────

const BA_FORMS: Readonly<Record<string, string>> = { བ: 'པ', བས: 'པས', བར: 'པར', བའི: 'པའི' };
/** After a bare བ these show the nominaliser (ཡོད་བ་རེད), not a new word. */
const AFTER_BARE_BA = words('ཡིན རེད ཡོད མེད འདུག ལ དང ནི ལས');

function detectAuxPa(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    const right = BA_FORMS[s.t];
    if (!right) continue;
    const p = ctx.prev(s.i);
    // WHY: ཡིན ཡོད མེད མིན རེད འདུག all end in ན ད ག, after which the letter is པ in every case; the table verbs
    // are CASE-14's, and སོང / བྱུང take བ.
    if (!p || !AUX.has(p.t)) continue;
    const n = ctx.next(s.i);
    if (s.t === 'བ' && !(n && AFTER_BARE_BA.has(n.t))) continue; // WHY: a bare བ may start a word (ཡོད་བ…): only before an auxiliary or case
    // WHY: ཡོད་བར་དུ "while it lasts" is not "until": still པར after ད, so no guard is needed there.
    out.push(auto('NEW-PART-19', s.s, s.s + 1, 'པ', 'grammar', 'nominalizer_allomorph', `After ${p.t} the particle is ${right}, not ${s.t}: པ follows ག ད ན བ མ ས.`));
  }
  return out;
}

// ── NEW-PART-17 / 18: conditional གལ་ཏེ / གལ་སྲིད … ན ──────────────────────────────────────────────────────

const CONDITION_ENDS = words('ན ནའང ཚེ རུང དུས སྐབས ཀྱང ཡང');
/** དུས as the first syllable of a noun (དུས་ཚོད "time", དུས་ཆེན "festival") is not "when". */
const TIME_NOUN_AFTER_DUS = words('ཚོད ཆེན རབས ཡུན སྐབས ཐོག རྒྱུན');

function detectConditional(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  const { syls } = ctx;
  for (const s of syls) {
    if (s.t !== 'གལ') continue;
    const n = ctx.next(s.i);
    if (!n) continue;
    if (n.t === 'སྟེ') { out.push(auto('NEW-PART-18', n.s, n.e, 'ཏེ', 'spelling', 'conditional_form', '"If" is གལ་ཏེ: after ལ the particle is ཏེ.')); continue; }
    if (n.t === 'དེ') {
      const a = ctx.next(n.i);
      // WHY: གལ་ཆེ "important" + དེ is not this; only གལ་དེ at the start of a clause is the misspelled "if".
      if (!ctx.prev(s.i) && a) out.push(flag('NEW-PART-18', n.s, n.e, ['ཏེ'], 'spelling', 'conditional_form', '"If" is གལ་ཏེ.'));
      continue;
    }
    if (n.t !== 'ཏེ' && n.t !== 'སྲིད') continue;
    // WHY: གལ only begins the conditional at the start of its clause; གལ་སྲིད inside a clause can be "likely".
    if (ctx.prev(s.i)) continue;
    let has = false;
    let k = n.i + 1;
    for (; k < syls.length && syls[k].clause === s.clause; k++) if ((CONDITION_ENDS.has(syls[k].t) && !(syls[k].t === 'དུས' && TIME_NOUN_AFTER_DUS.has(syls[k + 1]?.t ?? ''))) || /^ན(འང|་)?$/.test(syls[k].t) || syls[k].t.endsWith('ན་')) has = true;
    // WHY: a clause too short to hold a condition is a heading or cut text.
    if (has || k - n.i < 3) continue;
    // The condition ends at its first verb that has more words after it (ཁྱོད་ཡོང་[ན]་ང་དགའ་པོ་ཡོང): offer ན there
    // (reviewer 2026-12-05). With no such verb the card only points at གལ་ཏེ.
    let verb: Syl | null = null;
    for (let j = n.i + 1; j < k - 1; j++) if (VERB_FORMS.has(syls[j].t) || AUX.has(syls[j].t)) { verb = syls[j]; break; }
    const why = `A clause that starts with གལ་${n.t} "if" needs ན (or ཚེ) at the end of the condition.`;
    if (verb) out.push(flag('NEW-PART-17', verb.s, verb.e, [`${verb.t}་ན`], 'grammar', 'conditional_form', why));
    else out.push(flag('NEW-PART-17', s.s, n.e, [], 'grammar', 'conditional_form', why));
  }
  return out;
}

// ── NEW-VERB-05: a question word with a yes / no question particle ──────────────────────────────────────────

const QUESTION_WORDS: ReadonlyArray<string> = ['ག་རེ', 'ག་པར', 'ག་དུས', 'ག་ཚོད', 'ག་འདྲ', 'ག་ནས', 'ག་གི', 'སུ', 'སུས', 'སུའི'];
const YES_NO = words('པས གས ངས');
/** Between the question word and the end these show an embedded question ("I know where it is"). */
const EMBEDDING = words('པ བ པའི བའི པར བར ན ནས ནའང ཀྱང ཡང ཟེར ཞེས ཅེས དང ཙང སྟབས དུས');

function detectQuestionWord(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  const { syls } = ctx;
  const seen = new Set<number>();
  for (const s of syls) {
    const w = QUESTION_WORDS.find((x) => ctx.wordAt(s.i, x));
    if (!w || seen.has(s.clause)) continue;
    const p = ctx.prev(s.i);
    // WHY: སུ after a ས-final word is the la-don (ཕྱོགས་སུ); ག་ནས / ག་གི need a word start too.
    if (w.startsWith('སུ') && p && finalClass(p.t) === 'ས') continue;
    // WHY: ག་རེ་ཡང "anything", ག་པར་ཡང "anywhere" are not questions.
    const after = syls[s.i + w.split('་').length];
    if (after && after.clause === s.clause && (after.t === 'ཡང' || after.t === 'ཀྱང' || after.t === 'ཡིན')) continue;
    const len = w.split('་').length;
    let last = syls[s.i + len - 1];
    let embedded = false;
    for (let k = s.i + len; k < syls.length && syls[k].clause === s.clause; k++) {
      last = syls[k];
      if (EMBEDDING.has(syls[k].t) && !syls[k].clauseEnd) embedded = true;
    }
    const lp = ctx.prev(last.i);
    if (embedded || !YES_NO.has(last.t) || !lp || !VERB_FORMS.has(lp.t)) continue;
    // WHY: the clause must end the sentence (a shad, a question mark or the end), so a causal "…ཡིན་པས་" goes on.
    if (last.sep === 'tsheg' && ctx.text.slice(last.e + 1).trim() && !/^[།?]/.test(ctx.text.slice(last.e + 1).trim())) continue;
    seen.add(s.clause);
    const start = lp.e;
    out.push(flag('NEW-VERB-05', start, last.e, [''], 'grammar', 'question_form', `With a question word (${w}) the sentence takes no yes / no particle ${last.t}.`));
  }
  return out;
}

// ── NEW-VERB-20 / 21: ཡིན for ཡོད and the reverse ──────────────────────────────────────────────────────────

/** Things a person has (ང་ལ་ X ཡོད): never "is" after an experiencer with ལ. */
const POSSESSED = words('དངུལ དེབ ཁ་པར གློག་ཀླད རླངས་འཁོར ཕྲུ་གུ བུ བུ་མོ ཁང་པ ཁྱི རྟ ནད དུས་ཚོད ལས་ཀ དཀའ་ངལ སྤུན་མཆེད སྒོར་མོ གོ་སྐབས ཤེས་ཡོན ཉམས་མྱོང');
/** People words: "I am a student" takes ཡིན, not ཡོད (from research/05-auxiliaries.json `identity_nouns_for_rule`). */
const IDENTITY = words('སློབ་ཕྲུག དགེ་རྒན སྨན་པ བོད་པ ཨམ་ཆི གྲྭ་པ ཨ་ནི ཚོང་པ ཞིང་པ འབྲོག་པ ལས་བྱེད་པ དམག་མི སློབ་དཔོན རྒྱ་གར་བ ཕྱི་རྒྱལ་བ');
const LA_PRONOUNS = words('ང་ལ ཁོ་ལ ཁོང་ལ མོ་ལ ཁྱོད་ལ ཁྱེད་རང་ལ ངར ཁོར མོར ང་ཚོར ཁོ་ཚོར ཁོང་ཚོར');
const SUBJECT_PRONOUNS = words('ང ཁོ ཁོང མོ ཁྱོད ཁྱེད་རང ང་ཚོ ཁོ་ཚོ ཁོང་ཚོ');

/** The word that ends at syllable j (1–3 syllables), from the set, or null. */
function wordEndingAt(ctx: RuleContext, j: number, set: ReadonlySet<string>): { start: number; word: string } | null {
  for (let len = 3; len >= 1; len--) {
    const a = j - len + 1;
    if (a < 0) continue;
    const w = ctx.join(a, j);
    if (set.has(w) && ctx.wordAt(a, w)) return { start: a, word: w };
  }
  return null;
}

function detectCopula(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  const { syls } = ctx;
  for (const s of syls) {
    if (!s.clauseEnd) continue;
    // WHY: the copula must end the sentence (ཡིན་ན, ཡོད་པ… go on), and be the bare auxiliary.
    if (s.t !== 'ཡིན' && s.t !== 'རེད' && s.t !== 'ཡོད' && s.t !== 'འདུག') continue;
    const noun = wordEndingAt(ctx, s.i - 1, s.t === 'ཡིན' || s.t === 'རེད' ? POSSESSED : IDENTITY);
    if (!noun || !ctx.next(s.i - 1) || ctx.next(s.i - 1) !== s) continue;
    const before = noun.start - 1;
    if (s.t === 'ཡིན' || s.t === 'རེད') {
      // X་ལ་ noun ཡིན → ཡོད: the experiencer with ལ straight before the noun (no adjective, no verb between).
      const who = wordEndingAt(ctx, before, LA_PRONOUNS);
      // WHY: the pronoun + ལ must stand straight before the noun; "དེབ་འདི་ང་ལ་ཡིན" ("this book is for me") has no noun between.
      if (!who || ctx.next(before)?.i !== noun.start) continue;
      out.push(flag('NEW-VERB-20', s.s, s.e, s.t === 'ཡིན' ? ['ཡོད', 'འདུག'] : ['ཡོད་རེད', 'འདུག'], 'grammar', 'copula_choice', `Having something (${who.word} … ${noun.word}) takes ཡོད / འདུག, not ${s.t}.`));
    } else {
      // pronoun + people word + ཡོད → ཡིན: identity, the pronoun bare (no ལ, no ergative) and opening the clause.
      const who = wordEndingAt(ctx, before, SUBJECT_PRONOUNS);
      if (!who || ctx.next(before)?.i !== noun.start) continue;
      // WHY: a word before the pronoun can make it a genitive phrase or a place (ཁང་པའི་ནང་ང་…): only clause-initial.
      if (who.start > 0 && syls[who.start - 1].clause === s.clause) continue;
      const n = ctx.next(s.i);
      if (n) continue; // WHY: ཡོད་རེད / ཡོད་པ… change the frame; only a bare final ཡོད / འདུག
      out.push(flag('NEW-VERB-21', s.s, s.e, ['ཡིན', 'རེད'], 'grammar', 'copula_choice', `Saying who someone is (${who.word} ${noun.word}) takes ཡིན / རེད, not ${s.t}.`));
    }
  }
  return out;
}

// ── CASE-26: "I know" in writing takes the ergative (ངས་ཤེས) ───────────────────────────────────────────────

const KNOWER_ERGATIVE: Readonly<Record<string, string>> = { ང: 'ངས', ཁོ: 'ཁོས', མོ: 'མོས', ཁྱོད: 'ཁྱོད་ཀྱིས', ཁོང: 'ཁོང་གིས' };
const KNOW_LINKS = words('ཀྱི གི');

/**
 * A bare pronoun right before ཤེས + ཀྱི (ང་ཤེས་ཀྱི་ཡོད): spoken style; writing uses the ergative, ངས་ཤེས་ཀྱི་ཡོད
 * (reviewer 2026-12-05, "correct in informal terms"). A card, never a change.
 */
function detectKnower(ctx: RuleContext): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const s of ctx.syls) {
    if (s.t !== 'ཤེས') continue;
    const p = ctx.prev(s.i);
    const n = ctx.next(s.i);
    if (!p || !n || !KNOW_LINKS.has(n.t) || !(p.t in KNOWER_ERGATIVE)) continue;
    // WHY: another person straight before (ཁྱོད་ང་ཤེས་ཀྱི་འདུག་གམ "do you know me?"): the pronoun is the one known
    const pp = ctx.prev(p.i);
    if (pp && (pp.t in KNOWER_ERGATIVE || ERGATIVE_PRONOUNS.has(pp.t) || /ས$/.test(pp.t) || pp.t === 'རང')) continue;
    const erg = KNOWER_ERGATIVE[p.t];
    out.push(flag('CASE-26', p.s, p.e, [erg], 'grammar', 'missing_ergative', `In writing, the one who knows takes the ergative: ${erg}་ཤེས. ${p.t}་ཤེས is spoken style.`));
  }
  return out;
}

const rule = (id: string, detect: (ctx: RuleContext) => RuleFinding[]): TibetanRule => ({ id, group: 'sentence', detect });

export const SENTENCE_RULES: TibetanRule[] = [
  rule('NEW-SENT-01', detectDoubled),
  rule('NEW-PART-11', detectGaRe),
  rule('NEW-PART-19', detectAuxPa),
  rule('NEW-PART-18', detectConditional),
  rule('NEW-SENT-07', detectRepeatedWords),
  rule('NEW-SENT-08', detectBoundStart),
  rule('NEW-SENT-02', detectUnfinished),
  rule('NEW-SENT-04', detectAny),
  rule('NEW-SENT-05', detectReceiver),
  rule('NEW-VERB-05', detectQuestionWord),
  rule('NEW-VERB-20', detectCopula),
  rule('CASE-26', detectKnower),
];
