/**
 * Tsheg, shad and spaces (catalogue section 5.4, research/03-honorifics-order.md part 4). The tsheg-before-shad
 * rule itself (PUNCT-01 / 02) lives in legacy.ts and runs after these rules.
 *
 *   AUTO  PUNCT-NEW-03 a tsheg where none can stand · PUNCT-09 space before a shad · PUNCT-10 stray shad at the
 *         start · PUNCT-04 a space where a sentence ends (after ཡིན ཡོད རེད …) · PUNCT-NEW-02 a space inside a
 *         common word · PUNCT-NEW-01 no shad at the end of the last sentence of a line
 *   AUTO  PUNCT-03 shad after a sentence-final verb / auxiliary in ག / ཀ (flag after a noun) ·
 *   FLAG  PUNCT-04 / PUNCT-NEW-02 any other space between two syllables ·
 *         PUNCT-11 Western punctuation · PUNCT-12 shad before a particle · PUNCT-NEW-04 double shad inside a
 *         sentence · PUNCT-NEW-05 shad after a genitive
 *   GUARD PUNCT-05 / 06 / 07 / 08 / 13: clause shad, "། །" and ༎, ༑ ༈ ༔ ༄༅ are never touched.
 *
 * What the reviewed benchmark shows about correct modern text, and what the rules rely on: a space stands only
 * after a shad or after a final ག / ཀ (the traditional "no shad after ག" rule); every other line ends in a shad.
 */
import { VERBS } from '../data/verbs';
import { COMMON_PAIRS } from '../data/common-words';
import { stemOfJoined } from './orthography';
import { isNativeAlphabet } from './syllable-structure';
import type { RuleContext, RuleFinding, Syl, TibetanRule } from './types';

const TSHEG = '་';
const SHAD = '།';

const punct = (f: Omit<RuleFinding, 'type'>): RuleFinding => ({ type: 'punctuation', ...f });

/** The syllable's last consonant is ང (vowel signs after it do not count): སོང, ངོ. Then the shad keeps its tsheg. */
const endsInNga = (syllable: string): boolean => syllable.replace(/[ཱ-྄]+$/, '').endsWith('ང');
/** The last LETTER is a plain ག or ཀ: the traditional rule writes no shad after it (PUNCT-03). */
const endsInGa = (syllable: string): boolean => /[གཀ]$/.test(syllable);
/** The shad for the end of this syllable, with the tsheg a final ང needs. */
const shadAfter = (syllable: string): string => (endsInNga(syllable) ? TSHEG + SHAD : SHAD);

const isLetter = (ch: string | undefined): boolean => ch !== undefined && ch >= 'ཀ' && ch <= 'ཬ';
const isTshegChar = (ch: string | undefined): boolean => ch === TSHEG || ch === '༌';
const isBlank = (ch: string | undefined): boolean => ch === ' ' || ch === '\t' || ch === ' ';

// ── Sentence ends ──────────────────────────────────────────────────────────────────────────────────────────

/** Auxiliaries and copulas that close a sentence. WHY no ལགས / རོགས / ཞུ / ཡོང: they are also names, nouns or titles. */
const FINAL_AUX = new Set(['ཡིན', 'མིན', 'རེད', 'ཡོད', 'མེད', 'སོང', 'བྱུང', 'དགོས', 'ཐུབ', 'ཚར', 'མྱོང', 'ཟེར']);
/** The ones that end a sentence even in the middle of a line when a space follows. */
const STRONG_AUX = new Set(['ཡིན', 'མིན', 'རེད', 'ཡོད', 'མེད', 'སོང', 'བྱུང', 'དགོས']);
/** Question particles after an auxiliary: ཡིན་ནམ, རེད་དམ, ཡོད་པས. */
const QUESTION = new Set(['ནམ', 'དམ', 'པས']);
/** Sentence-final (concluding) particles that are not also common noun endings. */
const CONCLUDING = new Set(['གོ', 'ངོ', 'དོ', 'ནོ', 'རོ', 'སོ', 'ཏོ', 'འོ']);
/**
 * After an auxiliary these continue the SAME sentence (nominaliser, connective, second auxiliary, negation),
 * so a space before them is a missed tsheg, not a missed shad: ཡོད པ་རེད, ཡོད རེད, ཡིན ན.
 */
const CONTINUES = new Set(['པ', 'བ', 'པའི', 'བའི', 'པར', 'བར', 'པས', 'བས', 'ན', 'ནས', 'ཀྱང', 'ཡང', 'དང', 'ཏེ', 'སྟེ', 'ཅིང', 'ཞིང', 'ཤིང', 'མཁན', 'རྒྱུ', 'ཙང', 'ཞེས', 'ཅེས', 'དུས', 'སྐབས', 'མ', 'མི', 'དམ', 'ནམ', 'ངམ', 'གམ', ...FINAL_AUX]);

const VERB_FORMS: ReadonlySet<string> = (() => {
  const set = new Set<string>();
  for (const v of VERBS) for (const f of [v.present, v.past, v.future, v.imperative, ...v.presentVariants, ...v.pastVariants]) if (f && !f.includes(TSHEG)) set.add(f);
  return set;
})();

/** Is this syllable the last word of a finished sentence? (`strong`: also when more text follows on the line.) */
function endsSentence(ctx: RuleContext, sy: Syl, strong: boolean): boolean {
  if ((strong ? STRONG_AUX : FINAL_AUX).has(sy.t)) return true;
  if (strong) return false;
  const before = ctx.prev(sy.i);
  if (!before) return false;
  if (QUESTION.has(sy.t) && FINAL_AUX.has(before.t)) return true;
  // a concluding particle after a verb or auxiliary: བྲིས་སོ, ཡིན་ནོ, ཐོབ་དོ (reviewed answers end sentences like this).
  // WHY not མོ / བོ / ལོ: they also end nouns after a verb-looking syllable (རྒྱལ་མོ "queen", ལོ "year").
  if (CONCLUDING.has(sy.t) && (VERB_FORMS.has(before.t) || FINAL_AUX.has(before.t))) return true;
  // a negated verb is a finite verb: མ་ཐོན, མི་འགྲོ. WHY not any verb: a heading can end in one (སློབ་སྦྱོང).
  return (before.t === 'མ' || before.t === 'མི') && VERB_FORMS.has(sy.t);
}

/** How many syllables stand on each line, per syllable index (a title or a list entry is short). */
function lineSizes(ctx: RuleContext): number[] {
  const sizes: number[] = new Array<number>(ctx.syls.length).fill(0);
  let from = 0;
  for (let i = 0; i < ctx.syls.length; i++) {
    const nx = ctx.syls[i + 1];
    if (nx && !/[\r\n]/.test(ctx.text.slice(ctx.syls[i].e, nx.s))) continue;
    for (let k = from; k <= i; k++) sizes[k] = i - from + 1;
    from = i + 1;
  }
  return sizes;
}

// ── PUNCT-NEW-03: a tsheg where no syllable is before it ───────────────────────────────────────────────────
// (not in the catalogue; the draft cases call it extra_tsheg)

const strayTsheg: TibetanRule = {
  id: 'PUNCT-NEW-03',
  group: 'punct',
  detect: (ctx) =>
    // at the very start, after a space or line break, after a shad
    [...ctx.text.matchAll(/(?<=^|[\s།༎༏༐༑༔])[་༌]+/g)].map((m) => punct({
      ruleId: 'PUNCT-NEW-03', action: 'auto', start: m.index, end: m.index + m[0].length, replacement: '', subtype: 'extra_tsheg',
      explanation: 'A tsheg (་) is written only after a syllable, not at the start or after a shad or a space.',
    })),
};

// ── PUNCT-09: no space before a shad ───────────────────────────────────────────────────────────────────────

const spaceBeforeShad: TibetanRule = {
  id: 'PUNCT-09',
  group: 'punct',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    for (const m of ctx.text.matchAll(/(?<=[ཀ-ྼ་༌])[ \t\u00A0]+(?=།)/g)) {
      // WHY: after a final ག / ཀ the traditional double shad is written "ག །" (space, one shad): leave it.
      if (/[གཀ]/.test(ctx.text[m.index - 1])) continue;
      out.push(punct({ ruleId: 'PUNCT-09', action: 'auto', start: m.index, end: m.index + m[0].length, replacement: '', subtype: 'shad_tsheg', explanation: 'No space is written before a shad (།).' }));
    }
    return out;
  },
};

// ── PUNCT-10: a shad never starts a text or a line ─────────────────────────────────────────────────────────

/** Marks of verse and traditional layout: double shad, yig mgo, sbrul shad, rin chen spungs shad, gter shad. */
const VERSE_MARKS = /།[ \t\u00A0]*།|[༄༅༈༎༑༔]/;

const leadingShad: TibetanRule = {
  id: 'PUNCT-10',
  group: 'punct',
  detect: (ctx) => {
    // WHY: in verse and pecha layout a line may begin with the second half of "། །"; never touch such texts.
    if (VERSE_MARKS.test(ctx.text)) return [];
    const out: RuleFinding[] = [];
    for (const m of ctx.text.matchAll(/(?<=^|\n)([ \t\u00A0]*)།[ \t\u00A0]*(?=[ཀ-ཬ])/g)) {
      // WHY: a line that follows a line ending in a shad may be a wrapped "། །".
      if (/།\s*$/.test(ctx.text.slice(0, m.index))) continue;
      const at = m.index + m[1].length;
      // WHY: after a line with no shad (a heading, a letter's greeting) the shad belongs to that line: ལོ་གསར་།
      // (reviewer 2026-12-05: a heading may end in a shad). Offer moving it up; never delete it.
      if (m.index > 0 && ctx.text[m.index - 1] === '\n') {
        out.push(punct({ ruleId: 'PUNCT-10', action: 'flag', start: m.index - 1, end: at + 1, replacement: '།\n', options: ['།\n'], subtype: 'extra_shad', explanation: 'A shad (།) ends a line; this one seems to belong to the end of the line before.' }));
        continue;
      }
      out.push(punct({ ruleId: 'PUNCT-10', action: 'auto', start: at, end: m.index + m[0].length, replacement: '', subtype: 'extra_shad', explanation: 'A shad (།) ends a sentence; it is not written at the start.' }));
    }
    return out;
  },
};

// ── PUNCT-12 / PUNCT-NEW-05 / PUNCT-NEW-04: a shad in the middle of a phrase ───────────────────────────────

/**
 * Particles that can never start a clause. WHY the list is short: ལ, ན, དང, དུ, སུ, ལས, ཡི and ཡང also start
 * ordinary words (ལ་དྭགས, ན་ཚ, དང་པོ, དུ་མ, སུ, ལས་ཀ, ཡི་གེ, ཡང་སྐྱར, རུ་ཁག), and ཞེས follows a quoted sentence's shad.
 */
const SHAD_BEFORE_PARTICLE = /(?<=([ཀ-ྼ]+)[་༌]?)(།{1,2}[ \t\u00A0]*)(གིས|ཀྱིས|གྱིས|ཡིས|གི|ཀྱི|གྱི|ཏུ|ཀྱང|ནས)(?=[་༌།\s]|$)/g;
const GENITIVES = new Set(['གི', 'ཀྱི', 'གྱི', 'ཡི']);

const shadInsidePhrase: TibetanRule = {
  id: 'PUNCT-12',
  group: 'punct',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    for (const m of ctx.text.matchAll(SHAD_BEFORE_PARTICLE)) {
      // WHY: after a finished sentence the next word only LOOKS like a particle (…སོང་། ནས་དང་གྲོ "barley and wheat").
      if (FINAL_AUX.has(m[1])) continue;
      // a tsheg left before the shad (ཁོང་།གིས) is part of what the one tsheg replaces
      const at = isTshegChar(ctx.text[m.index - 1]) ? m.index - 1 : m.index;
      out.push(punct({ ruleId: 'PUNCT-12', action: 'flag', start: at, end: m.index + m[2].length, replacement: TSHEG, options: [TSHEG], subtype: 'extra_shad', explanation: `A shad cannot stand before the particle ${m[3]}; it belongs to the word before it.` }));
    }
    for (const sy of ctx.syls) {
      if (ctx.text[sy.e] !== SHAD) continue;
      // PUNCT-NEW-05 (not in the catalogue): a genitive links to the NEXT word, so a shad right after it splits a phrase.
      if (!GENITIVES.has(sy.t) && !sy.t.endsWith('འི')) continue;
      let k = sy.e + 1;
      while (isBlank(ctx.text[k])) k++;
      // WHY: only a single shad with text after it on the same line; "། །" ends a verse line, which may end in a genitive.
      if (!isLetter(ctx.text[k])) continue;
      out.push(punct({ ruleId: 'PUNCT-NEW-05', action: 'flag', start: sy.e, end: k, replacement: TSHEG, options: [TSHEG], subtype: 'extra_shad', explanation: 'A shad cannot separate a genitive from the word it describes.' }));
    }
    // PUNCT-NEW-04 (not in the catalogue): "།།" with the sentence going on after it. WHY flag only, and only the
    // unspaced pair with text after it on the same line: ། ། and ༎ at the end of a verse line or paragraph are correct.
    for (const m of ctx.text.matchAll(/(?<=([ཀ-ྼ]+)[་༌]?)།།[ \t\u00A0]*(?=[ཀ-ཬ])/g)) {
      const closed = FINAL_AUX.has(m[1]);
      const single = `${shadAfter(m[1])} `;
      const at = isTshegChar(ctx.text[m.index - 1]) ? m.index - 1 : m.index;
      out.push(punct({ ruleId: 'PUNCT-NEW-04', action: 'flag', start: at, end: m.index + m[0].length, replacement: closed ? single : TSHEG, options: closed ? [single, TSHEG] : [TSHEG, single], subtype: 'extra_shad', explanation: 'A double shad ends a section; inside a sentence it does not belong.' }));
    }
    return out;
  },
};

// ── PUNCT-03: no shad after a final ག / ཀ (traditional) ────────────────────────────────────────────────────

/** Verb and auxiliary forms that end in ག / ཀ and close a sentence: every such stem in the verb table, plus auxiliaries. */
const GA_SENTENCE_ENDERS: ReadonlySet<string> = new Set([
  'འདུག', 'ཆོག', 'ཤོག', 'ཞོག', 'བཞག', 'ཡག', 'ལོག',
  ...VERBS.flatMap((v) => [v.present, v.past, v.future, v.imperative, ...v.presentVariants, ...v.pastVariants]).filter((f) => f && endsInGa(f)),
]);

const shadAfterGa: TibetanRule = {
  id: 'PUNCT-03',
  group: 'punct',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    for (const sy of ctx.syls) {
      if (!endsInGa(sy.t) || ctx.text[sy.e] !== SHAD) continue;
      // WHY: a lone ཀ། / ག། that is not the end of a word is a list label (ཀ། ཁ། ག།).
      if (sy.t.length < 2 && !ctx.prev(sy.i)) continue;
      // WHY not before another shad: "ག། །" is a section end, which this rule does not judge.
      if (/^[ \t\u00A0]*[།༎]/.test(ctx.text.slice(sy.e + 1, sy.e + 6))) continue;
      const after = ctx.text[sy.e + 1];
      const letter = sy.t[sy.t.length - 1];
      // the sentence break stays visible: a space takes the place of the shad when text follows directly
      const fixed = after === undefined || /\s/.test(after) ? letter : `${letter} `;
      // WHY auto after a verb or auxiliary: the reviewed benchmark never writes a shad after a sentence-final
      // ག (0 of 137 sentence ends in its corrected texts) and removes it 31 times (འདུག། → འདུག). After a noun the
      // shad may be a clause or list shad, so that stays a possible issue.
      const action = GA_SENTENCE_ENDERS.has(sy.t) ? 'auto' : 'flag';
      out.push(punct({ ruleId: 'PUNCT-03', action, start: sy.e - 1, end: sy.e + 1, replacement: fixed, options: [fixed], subtype: 'shad_tsheg', explanation: `By the traditional rule no shad is written after a final ${letter}; a space alone ends the sentence.` }));
    }
    return out;
  },
};

// ── PUNCT-04 / PUNCT-NEW-02: a space between two syllables ─────────────────────────────────────────────────

const spaceBetweenSyllables: TibetanRule = {
  id: 'PUNCT-04',
  group: 'punct',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    for (const sy of ctx.syls) {
      const nx = ctx.syls[sy.i + 1];
      if (!nx || sy.guarded || nx.guarded) continue;
      const tsheg = isTshegChar(ctx.text[sy.e]) ? 1 : 0;
      let k = sy.e + tsheg;
      while (isBlank(ctx.text[k])) k++;
      if (k === sy.e + tsheg || nx.s !== k) continue; // no space, or a line break / other character in between
      // WHY: digits, symbols and marks (༡༩༨༥ ལོར, ༄༅། །) are spaced by convention; only words are judged.
      if (!isNativeAlphabet(sy.t) || !isNativeAlphabet(nx.t)) continue;
      // WHY: after a final ག / ཀ the space IS the sentence break (PUNCT-03).
      if (!tsheg && endsInGa(sy.t)) continue;

      // PUNCT-NEW-02, AUTO: the two syllables are one common word (ཁྱེད རང).
      if (!tsheg && COMMON_PAIRS.has(`${sy.t}${TSHEG}${stemOfJoined(nx.t)}`)) {
        out.push(punct({ ruleId: 'PUNCT-NEW-02', action: 'auto', start: sy.e, end: k, replacement: TSHEG, subtype: 'missing_tsheg', explanation: `A tsheg (་), not a space, is written between the syllables of ${sy.t}${TSHEG}${nx.t}.` }));
        continue;
      }
      // PUNCT-04, AUTO: a sentence-final auxiliary, a space, and a new sentence.
      if (endsSentence(ctx, sy, true) && !CONTINUES.has(nx.t)) {
        out.push(punct({ ruleId: 'PUNCT-04', action: 'auto', start: sy.e, end: sy.e + tsheg, replacement: shadAfter(sy.t), subtype: 'shad_tsheg', explanation: 'The sentence needs a shad (།) before the next one starts.' }));
        continue;
      }
      // Otherwise the space is wrong, but a tsheg or a shad may be meant: the writer decides.
      const shad = `${shadAfter(sy.t)} `;
      out.push(punct({ ruleId: 'PUNCT-NEW-02', action: 'flag', start: sy.e, end: k, replacement: TSHEG, options: [TSHEG, shad], subtype: 'missing_tsheg', explanation: 'A space is used inside the sentence where a tsheg (་) or a shad (།) belongs.' }));
    }
    return out;
  },
};

// ── PUNCT-NEW-01: the last sentence of a line has no shad ──────────────────────────────────────────────────
// (not in the catalogue; the reviewed cases say "The sentence must end with a shad (།).")

const LINE_END = /[་༌]?[ \t\u00A0]*(?:\r?\n|$)/y;

const missingFinalShad: TibetanRule = {
  id: 'PUNCT-NEW-01',
  group: 'punct',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    let sizes: number[] | null = null;
    for (const sy of ctx.syls) {
      LINE_END.lastIndex = sy.e;
      if (!LINE_END.test(ctx.text)) continue;
      // WHY: no shad after a final ག / ཀ (PUNCT-03): …འདུག stays as it is.
      if (sy.guarded || endsInGa(sy.t) || !endsSentence(ctx, sy, false)) continue;
      // WHY: titles, names, headings and list entries take no shad; a sentence has at least three syllables.
      sizes ??= lineSizes(ctx);
      if (sizes[sy.i] < 3) continue;
      const tsheg = isTshegChar(ctx.text[sy.e]) ? 1 : 0;
      out.push(punct({ ruleId: 'PUNCT-NEW-01', action: 'auto', start: sy.e, end: sy.e + tsheg, replacement: shadAfter(sy.t), subtype: 'shad_tsheg', explanation: 'The sentence must end with a shad (།).' }));
    }
    return out;
  },
};

// ── PUNCT-11: Western punctuation in a Tibetan sentence ────────────────────────────────────────────────────

/** WHY no colon: "མིང་: …" is common in forms. WHY not before a letter, digit or dot: 1.5, URLs, "…". */
const WESTERN_AFTER_SYLLABLE = /(?<=([ཀ-ྼ]+))[་༌]?[?!.,;？！，。；](?![A-Za-z0-9.])/g;
const WESTERN_AFTER_SHAD = /།[ \t\u00A0]*[?!.,;？！，。；](?![A-Za-z0-9.])/g;

const westernPunctuation: TibetanRule = {
  id: 'PUNCT-11',
  group: 'punct',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    const explanation = 'Tibetan uses the shad (།), not Western punctuation marks.';
    for (const m of ctx.text.matchAll(WESTERN_AFTER_SYLLABLE)) {
      const fixed = shadAfter(m[1]);
      out.push(punct({ ruleId: 'PUNCT-11', action: 'flag', start: m.index, end: m.index + m[0].length, replacement: fixed, options: [fixed], subtype: 'shad_tsheg', explanation }));
    }
    for (const m of ctx.text.matchAll(WESTERN_AFTER_SHAD)) {
      out.push(punct({ ruleId: 'PUNCT-11', action: 'flag', start: m.index, end: m.index + m[0].length, replacement: SHAD, options: [SHAD], subtype: 'shad_tsheg', explanation }));
    }
    return out;
  },
};

export const PUNCT_RULES: TibetanRule[] = [strayTsheg, spaceBeforeShad, leadingShad, shadInsidePhrase, shadAfterGa, spaceBetweenSyllables, missingFinalShad, westernPunctuation];
