/**
 * Spelling inside a syllable (catalogue section 5.5, research/04-orthography-tools.md).
 *
 * Order matters: the character-level repairs come first (the engine runs again after an automatic fix, so
 * the syllable rules then see clean text), the word list next, the syllable validator last.
 *   AUTO  ORTH-01 Unicode form · ORTH-02 mark order · ORTH-03 doubled vowel · ORTH-04 doubled tsheg ·
 *         ORTH-05 fixed-form letters · ORTH-06 invisible / look-alike characters · ORTH-NEW-01 word list ·
 *         ORTH-11 a missed tsheg with one possible reading · ORTH-16 one possible, common repair
 *   FLAG  ORTH-07 impossible syllable (with ORTH-08 / 16 / 18 suggestions) · ORTH-11 with several readings ·
 *         ORTH-06 reversed gigu · ORTH-13 mixed digits · ORTH-15 Latin letters stuck to Tibetan
 */
import { finalClass, isOpen } from '../syllables';
import { COMMON_PAIRS, COMMON_SYLLABLES, COMMON_WORDS, MERGED_WORDS, MISSPELLINGS, MISSPELLING_STARTS, SUSPECT_SPELLINGS } from '../data/common-words';
import { hasForeignStack, isImpossibleSyllable, isNativeAlphabet, isSanskritSyllable, isStandardSyllable, nearSyllables, splitIntoSyllables } from './syllable-structure';
import { attestedClass, isAttestedSyllable, isKnownPair, oneEditAway, slipBonus } from './syllable-lexicon';
import type { RuleContext, RuleFinding, Syl, TibetanRule } from './types';

const TSHEG = '་';

type Draft = Omit<RuleFinding, 'type'> & { type?: RuleFinding['type'] };
const spelling = (f: Draft): RuleFinding => ({ type: 'spelling', ...f });

/** Every match of a global regex as [start, end, match]. */
function* matches(text: string, re: RegExp): Generator<RegExpMatchArray & { index: number }> {
  for (const m of text.matchAll(re)) yield m as RegExpMatchArray & { index: number };
}

// ── ORTH-06: invisible and look-alike characters ───────────────────────────────────────────────────────────

/** Zero-width space / joiners, word joiner, BOM, soft hyphen. */
const INVISIBLE = /(?<=[ཀ-ྼ])[\u200B-\u200D\u2060\uFEFF\u00AD]+(?=[ཀ-ྼ])/g;
/** One invisible character (as in INVISIBLE). */
const INVISIBLE_ONE = /^[\u200B-\u200D\u2060\uFEFF\u00AD]$/;
/** Dots from other scripts typed for a tsheg: middle dot, hyphenation point, dot operator, bullet operator, katakana dot. */
const DOT_FOR_TSHEG = /(?<=[ཀ-ྼ])[·‧⋅∙・](?=[ཀ-ཬ])/g;
/** The Devanagari danda / double danda look exactly like the shad. */
const DANDA = /(?<=[ཀ-ྼ་])[।॥]/g;

const lookAlikes: TibetanRule = {
  id: 'ORTH-06',
  group: 'orth',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    // WHY only between two Tibetan letters: websites put a zero-width space after a tsheg to allow line breaks;
    // that is harmless and must stay. Inside a syllable it breaks search, spell checking and these rules.
    for (const m of matches(ctx.text, INVISIBLE)) {
      out.push(spelling({ ruleId: 'ORTH-06', action: 'auto', start: m.index, end: m.index + m[0].length, replacement: '', subtype: 'invisible_character', explanation: 'An invisible character is inside this word; it is removed.' }));
    }
    for (const m of matches(ctx.text, DOT_FOR_TSHEG)) {
      out.push({ ruleId: 'ORTH-06', action: 'auto', start: m.index, end: m.index + 1, replacement: TSHEG, type: 'punctuation', subtype: 'wrong_character', explanation: 'This dot is not the Tibetan tsheg (་); the tsheg is written between syllables.' });
    }
    for (const m of matches(ctx.text, DANDA)) {
      out.push({ ruleId: 'ORTH-06', action: 'auto', start: m.index, end: m.index + 1, replacement: m[0] === '॥' ? '༎' : '།', type: 'punctuation', subtype: 'wrong_character', explanation: 'This is the Devanagari danda, not the Tibetan shad (།).' });
    }
    return out;
  },
};

// ── ORTH-01: one Unicode spelling for the same letters ─────────────────────────────────────────────────────

/**
 * Precomposed characters and what Unicode says to write instead (the NFC form; U+0F77 / U+0F79 are deprecated
 * and have to be mapped by hand). The two spellings look the same but do not compare equal.
 */
const DECOMPOSED: Readonly<Record<string, string>> = {
  'ཱི': 'ཱི', 'ཱུ': 'ཱུ', 'ཱྀ': 'ཱྀ',
  'ྲྀ': 'ྲྀ', 'ཷ': 'ྲཱྀ', 'ླྀ': 'ླྀ', 'ཹ': 'ླཱྀ',
  'གྷ': 'གྷ', 'ཌྷ': 'ཌྷ', 'དྷ': 'དྷ', 'བྷ': 'བྷ', 'ཛྷ': 'ཛྷ', 'ཀྵ': 'ཀྵ',
  'ྒྷ': 'ྒྷ', 'ྜྷ': 'ྜྷ', 'ྡྷ': 'ྡྷ', 'ྦྷ': 'ྦྷ', 'ྫྷ': 'ྫྷ', 'ྐྵ': 'ྐྵ',
};
// eslint-disable-next-line no-misleading-character-class -- Tibetan vowel signs and subjoined letters are listed one code point at a time on purpose
const PRECOMPOSED = /[ཱཱིུ-ཹཱྀགྷཌྷདྷབྷཛྷཀྵྒྷྜྷྡྷྦྷྫྷྐྵ]/g;

const unicodeForm: TibetanRule = {
  id: 'ORTH-01',
  group: 'orth',
  detect: (ctx) =>
    [...matches(ctx.text, PRECOMPOSED)].map((m) =>
      spelling({ ruleId: 'ORTH-01', action: 'auto', start: m.index, end: m.index + 1, replacement: DECOMPOSED[m[0]], subtype: 'unicode_form', explanation: 'The same letters in their standard Unicode spelling (the text looks the same).' })),
};

// ── ORTH-02 / 03 / 05 / 06: marks inside one syllable ──────────────────────────────────────────────────────

const VOWEL_BEFORE_SUBJOINED = /([ིེོུ])([ྐ-ྼ]+)/;
const DOUBLED_VOWEL = /([ིེོྀུ])\1+/g;
/** Fixed-form letters are for transliteration; in a native syllable they are the ordinary letter (ཪྒྱ = རྒྱ). */
const FIXED_FORM: Readonly<Record<string, string>> = { 'ཪ': 'ར', 'ྺ': 'ྭ', 'ྻ': 'ྱ', 'ྼ': 'ྲ' };
// eslint-disable-next-line no-misleading-character-class -- Tibetan vowel signs and subjoined letters are listed one code point at a time on purpose
const FIXED_FORM_RE = /[ཪྺ-ྼ]/g;
const REVERSED_GIGU = /ྀ/g;

const marks: TibetanRule = {
  id: 'ORTH-02',
  group: 'orth',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    // ORTH-03: the same vowel sign twice is a double key press. (Two different vowels: the validator flags it.)
    for (const m of matches(ctx.text, DOUBLED_VOWEL)) {
      out.push(spelling({ ruleId: 'ORTH-03', action: 'auto', start: m.index, end: m.index + m[0].length, replacement: m[1], subtype: 'spelling', explanation: `The vowel sign ${m[1]} is typed twice; a syllable has one vowel sign.` }));
    }
    for (const sy of ctx.syls) {
      // ORTH-02: a vowel typed before the subjoined letter (ཀིྱ). WHY the validator: only reorder when the
      // result is a real Tibetan syllable; anything else may be Sanskrit or a different typo.
      const m = sy.t.match(VOWEL_BEFORE_SUBJOINED);
      if (m && m.index !== undefined) {
        const fixed = sy.t.slice(0, m.index) + m[2] + m[1] + sy.t.slice(m.index + m[0].length);
        if (isStandardSyllable(fixed)) {
          out.push(spelling({ ruleId: 'ORTH-02', action: 'auto', start: sy.s, end: sy.e, replacement: fixed, subtype: 'spelling', explanation: `The vowel sign is written after the subjoined letter: ${fixed}.` }));
          continue;
        }
      }
      // ORTH-05: fixed-form ra / wa / ya in an otherwise native syllable.
      // eslint-disable-next-line no-misleading-character-class -- Tibetan vowel signs and subjoined letters are listed one code point at a time on purpose
      if (/[ཪྺ-ྼ]/.test(sy.t)) {
        const fixed = sy.t.replace(FIXED_FORM_RE, (ch) => FIXED_FORM[ch]);
        if (isStandardSyllable(fixed)) {
          out.push(spelling({ ruleId: 'ORTH-05', action: 'auto', start: sy.s, end: sy.e, replacement: fixed, subtype: 'unicode_form', explanation: `A special transliteration letter is used; the word is written ${fixed}.` }));
          continue;
        }
      }
      // ORTH-06: the reversed gigu ྀ. WHY flag only: it is correct in Sanskrit (ཀྲྀ) and in Old Tibetan spelling.
      if (sy.t.includes('ྀ')) {
        const fixed = sy.t.replace(REVERSED_GIGU, 'ི');
        if (isStandardSyllable(fixed)) {
          out.push(spelling({ ruleId: 'ORTH-06', action: 'flag', start: sy.s, end: sy.e, replacement: fixed, options: [fixed], subtype: 'spelling', explanation: `The reversed vowel sign ྀ is used only in Sanskrit and old spellings; the usual form is ${fixed}.` }));
        }
      }
    }
    return out;
  },
};

// ── ORTH-04: one tsheg between two syllables ───────────────────────────────────────────────────────────────

const doubledTsheg: TibetanRule = {
  id: 'ORTH-04',
  group: 'orth',
  detect: (ctx) =>
    // U+0F0C (the non-breaking tsheg) is a valid tsheg and is kept when it comes first.
    [...matches(ctx.text, /[་༌]{2,}/g)].map((m): RuleFinding => ({
      ruleId: 'ORTH-04', action: 'auto', start: m.index, end: m.index + m[0].length, replacement: m[0][0], type: 'punctuation', subtype: 'extra_tsheg',
      explanation: 'Only one tsheg (་) is written between two syllables.',
    })),
};

// ── ORTH-NEW-01: very common words with a known wrong spelling ─────────────────────────────────────────────
// (not in the catalogue: wa-zur, missed prefix and missed ས errors give a POSSIBLE syllable, so only a word list sees them)

/** Particles written joined to an open syllable: the misspelt word may carry one (སློབ་གྲར, སློབ་གྲའི). */
const JOINED_PARTICLES = ['འི', 'འོ', 'འང', 'འམ', 'ར', 'ས'];
const openSyllable = (s: string): boolean => { const c = finalClass(s); return c !== null && isOpen(c) && c !== 'འ'; };

/** The syllables i..i+n-1 when they are one tsheg-linked run, else null. */
function run(ctx: RuleContext, i: number, n: number): Syl[] | null {
  const out: Syl[] = [ctx.syls[i]];
  for (let k = 1; k < n; k++) {
    const nx = ctx.next(i, k);
    if (!nx) return null;
    out.push(nx);
  }
  return out;
}

const wordList: TibetanRule = {
  id: 'ORTH-NEW-01',
  group: 'orth',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    for (const sy of ctx.syls) {
      const merged = MERGED_WORDS.get(sy.t);
      if (merged) {
        out.push({ ruleId: 'ORTH-11', action: 'auto', start: sy.s, end: sy.e, replacement: merged, type: 'punctuation', subtype: 'missing_tsheg', explanation: `A tsheg (་) is needed between the syllables of ${merged}.` });
        continue;
      }
      if (!MISSPELLING_STARTS.has(sy.t)) continue;
      // WHY: the first syllable may be the END of another word (ཡི་གེ་རྒན་པ is ཡི་གེ + རྒན་པ, not a misspelt དགེ་རྒན).
      const before = ctx.prev(sy.i);
      if (before && COMMON_PAIRS.has(`${before.t}${TSHEG}${sy.t}`)) continue;
      for (const n of [3, 2]) {
        const syls = run(ctx, sy.i, n);
        if (!syls) continue;
        const typed = syls.map((x) => x.t).join(TSHEG);
        // WHY: with a joined ས the wrong form can be the right word itself (བཀྲ་ཤི + ས is བཀྲ་ཤིས).
        if (COMMON_WORDS.has(typed)) break;
        const last = syls[n - 1].t;
        const head = syls.slice(0, n - 1).map((x) => x.t).join(TSHEG);
        let hit: { right: string; tail: string; sure: boolean } | null = null;
        for (const tail of ['', ...JOINED_PARTICLES]) {
          if (tail && !last.endsWith(tail)) continue;
          const stem = last.slice(0, last.length - tail.length);
          const sure = MISSPELLINGS.get(`${head}${TSHEG}${stem}`);
          const right = sure ?? SUSPECT_SPELLINGS.get(`${head}${TSHEG}${stem}`);
          if (!right || (tail && !(openSyllable(stem) && openSyllable(right.split(TSHEG).pop() ?? '')))) continue;
          if (right + tail === typed) continue;
          hit = { right, tail, sure: sure !== undefined };
          break;
        }
        if (!hit) continue;
        const fixed = hit.right + hit.tail;
        const wrong = typed.slice(0, typed.length - hit.tail.length);
        out.push(spelling(hit.sure
          ? { ruleId: 'ORTH-NEW-01', action: 'auto', start: syls[0].s, end: syls[n - 1].e, replacement: fixed, subtype: 'spelling', explanation: `The word is spelled ${hit.right}, not ${wrong}.` }
          : { ruleId: 'ORTH-NEW-01', action: 'flag', start: syls[0].s, end: syls[n - 1].e, replacement: fixed, options: [fixed], subtype: 'spelling', explanation: `${wrong} is usually a misspelling of ${hit.right}.` }));
        break;
      }
    }
    return out;
  },
};

// ── ORTH-07 / 08 / 11 / 16 / 18: the syllable validator ────────────────────────────────────────────────────

/** A syllable without its joined particle (ཚོའི → ཚོ, གྲྭར → གྲྭ), for looking it up in the word lists. */
export function stemOfJoined(s: string): string {
  for (const tail of JOINED_PARTICLES) {
    if (s.length > tail.length && s.endsWith(tail)) {
      const base = s.slice(0, s.length - tail.length);
      if (COMMON_SYLLABLES.has(base)) return base;
    }
  }
  return s;
}

const isCommonSyllable = (s: string): boolean => COMMON_SYLLABLES.has(s) || COMMON_SYLLABLES.has(stemOfJoined(s));

/** The pieces spell a common word, or two neighbouring pieces are a pair inside one (མཛོད་ཁང). */
function isKnownWord(parts: string[]): boolean {
  const word = parts.join(TSHEG);
  if (COMMON_WORDS.has(word)) return true;
  const stemmed = [...parts.slice(0, -1), stemOfJoined(parts[parts.length - 1])];
  if (COMMON_WORDS.has(stemmed.join(TSHEG))) return true;
  for (let i = 0; i + 1 < stemmed.length; i++) if (!COMMON_PAIRS.has(`${stemmed[i]}${TSHEG}${stemmed[i + 1]}`)) return false;
  return true;
}

/** A repaired syllable is "common" when it is a common word alone or makes a common pair with a neighbour. */
function isCommonHere(ctx: RuleContext, sy: Syl, candidate: string): boolean {
  if (isCommonSyllable(candidate)) return true;
  const before = ctx.prev(sy.i);
  const after = ctx.next(sy.i);
  return (!!before && COMMON_PAIRS.has(`${before.t}${TSHEG}${candidate}`)) || (!!after && COMMON_PAIRS.has(`${candidate}${TSHEG}${stemOfJoined(after.t)}`));
}

/** One letter (with subjoined letters and a vowel) + འ + ེ / ོ / ུ: the spelling of a Chinese syllable (ཚའེ, ཧུའེ). */
const CHINESE_SYLLABLE = /^[ཀ-ཬ][ྐ-ྼ]*[ིེོུ]?འ[ེོུ]$/;
/** Vowel signs (and the a-chung, anusvara) at the very start of a syllable. */
const STRAY_VOWEL = /^[ཱ-ཾྀ-྄]+/;

const tshegExplanation = (fixed: string): string => `A tsheg (་) is needed between the syllables of ${fixed}.`;

function impossibleReason(t: string, best: string | undefined): string {
  const tail = best ? ` Did you mean ${best}?` : '';
  if (t.length > 1 && 'གདབམའ'.includes(t[0]) && best && best.slice(1) === t.slice(1)) return `The letter ${t[1]} cannot take the prefix ${t[0]}.${tail}`;
  return `${t} is not a possible Tibetan syllable.${tail}`;
}

const validator: TibetanRule = {
  id: 'ORTH-07',
  group: 'orth',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    for (const sy of ctx.syls) {
      // WHY: Sanskrit, mantra and transliterated syllables (ORTH-12) and anything in quotes are not ours to judge.
      if (sy.guarded || !isImpossibleSyllable(sy.t)) continue;
      // WHY: Chinese names and loanwords are spelled with one letter (and vowel) + འ + a vowel: ཚའེ Cai, ཕའེ Pai,
      // ཧུའེ Hui. A native word never ends in a bare འེ / འོ / འུ syllable, so this is not a missed tsheg (ཚ་འེ was
      // the wrong fix, real-text sweep 2026-12-03).
      if (CHINESE_SYLLABLE.test(sy.t)) continue;
      // WHY: an invisible character inside a word (བཟ + U+200B + ོས) cuts it into two pieces that look impossible;
      // ORTH-06 removes the character and the word is whole again, so the pieces are not split or repaired
      // (the cut gave བ་ཟོས, reviewer 2026-12-02).
      if (INVISIBLE_ONE.test(ctx.text.charAt(sy.e)) || INVISIBLE_ONE.test(ctx.text.charAt(sy.s - 1))) continue;
      // A vowel sign typed at the start of a syllable belongs to nothing (པོ་ེརེད, ནོ་ོ།): offer the text without it
      // (reviewer 2026-12-05). A card, so a vowel meant for the syllable before is the writer's call.
      const stray = STRAY_VOWEL.exec(sy.t);
      if (stray) {
        const rest = sy.t.slice(stray[0].length);
        const start = rest || ctx.text[sy.s - 1] !== TSHEG ? sy.s : sy.s - 1; // a lone vowel goes with its tsheg
        out.push(spelling({ ruleId: 'ORTH-07', action: 'flag', start, end: sy.e, replacement: rest, options: [rest], subtype: 'spelling', explanation: `A vowel sign (${stray[0]}) stands at the start of a syllable, with no letter to carry it. It looks typed by mistake.` }));
        continue;
      }
      const splits = splitIntoSyllables(sy.t).map((x) => x.parts);
      const near = nearSyllables(sy.t);
      const known = splits.filter(isKnownWord);
      const frequent = splits.filter((p) => !known.includes(p) && p.every(isCommonSyllable));
      const commonNear = near.filter((c) => isCommonHere(ctx, sy, c));
      const span = { start: sy.s, end: sy.e };

      // ORTH-11, AUTO: exactly one cut gives a known word (ལོགསར → ལོ་གསར), and no repair of the letters competes.
      if (known.length === 1 && commonNear.length === 0) {
        const fixed = known[0].join(TSHEG);
        out.push({ ruleId: 'ORTH-11', action: 'auto', ...span, replacement: fixed, type: 'punctuation', subtype: 'missing_tsheg', explanation: tshegExplanation(fixed) });
        continue;
      }
      // ORTH-11, AUTO: nothing else competes, and either the letters can be cut in one way only, or only one cut
      // gives common syllables (ཁྱིམདུ → ཁྱིམ་དུ, not ཁྱི་མདུ). WHY a lone letter must be a common syllable
      // (པ, མ, ན …): a stray letter is more often a slip of the finger than a word.
      const only = known.length > 0 || near.length > 0 ? null
        : frequent.length === 1 ? frequent[0]
        : frequent.length === 0 && splits.length === 1 && splits[0].length <= 3 && splits[0].every((p) => p.length > 1 || isCommonSyllable(p)) ? splits[0]
        : null;
      if (only) {
        const fixed = only.join(TSHEG);
        out.push({ ruleId: 'ORTH-11', action: 'auto', ...span, replacement: fixed, type: 'punctuation', subtype: 'missing_tsheg', explanation: tshegExplanation(fixed) });
        continue;
      }
      // ORTH-16, AUTO: one possible repair, it is a common word, and no cut into common syllables competes.
      if (near.length === 1 && commonNear.length === 1 && known.length === 0 && frequent.length === 0) {
        out.push(spelling({ ruleId: 'ORTH-16', action: 'auto', ...span, replacement: near[0], subtype: 'spelling', explanation: `${sy.t} is not a possible Tibetan syllable; the word is spelled ${near[0]}.` }));
        continue;
      }
      // Everything else: say it is impossible and offer the readings, best first (ORTH-18).
      const cuts = (list: string[][]): string[] => list.map((p) => p.join(TSHEG));
      const others = splits.filter((p) => !known.includes(p) && !frequent.includes(p));
      // WHY ranked by the dictionary lists: of several repairs, the syllable people actually write comes first
      // (སཀད → སྐད before a rare one); a repair nobody writes goes last (2026-12-04)
      const byUse = (list: string[]): string[] => list.map((c, k) => [c, attestedClass(c), k] as const).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map((x) => x[0]);
      const options = [...new Set([...cuts(known), ...byUse(commonNear), ...cuts(frequent), ...byUse(near), ...cuts(others)])].slice(0, 3);
      const best = options[0];
      const asTsheg = best !== undefined && best.includes(TSHEG);
      out.push({
        ruleId: asTsheg ? 'ORTH-11' : near.length ? 'ORTH-08' : 'ORTH-07',
        action: 'flag', ...span, replacement: best ?? '', ...(options.length ? { options } : {}),
        type: asTsheg ? 'punctuation' : 'spelling', subtype: asTsheg ? 'missing_tsheg' : 'spelling',
        explanation: asTsheg ? `${sy.t} is not one syllable; a tsheg (་) seems to be missing (${best}).` : impossibleReason(sy.t, best),
      });
    }
    return out;
  },
};

// ── ORTH-20: a possible syllable that nobody writes ────────────────────────────────────────────────────────

/** Only a candidate at least this common is offered (class 1 is under one in a million). */
const MIN_OPTION_CLASS = 2;

/** Candidates for an unattested syllable, best first: attested, one key press away, ranked by use, slip and context. */
export function unattestedOptions(ctx: RuleContext, sy: Syl): string[] {
  const before = ctx.prev(sy.i);
  const after = ctx.next(sy.i);
  const scored: Array<[string, number]> = [];
  for (const c of oneEditAway(sy.t)) {
    const cls = attestedClass(c);
    if (cls < MIN_OPTION_CLASS || !isStandardSyllable(c)) continue;
    const pair = (!!before && (COMMON_PAIRS.has(`${before.t}${TSHEG}${c}`) || isKnownPair(before.t, c))) || (!!after && (COMMON_PAIRS.has(`${c}${TSHEG}${stemOfJoined(after.t)}`) || isKnownPair(c, after.t) || isKnownPair(c, stemOfJoined(after.t))));
    scored.push([c, cls + 2 * slipBonus(sy.t, c) + (pair ? 6 : 0)]);
  }
  // a missed tsheg can also give a possible syllable (ཡིགཚང): offer the cut into two attested syllables, first
  // when they make a known pair
  // WHY not splitIntoSyllables: it only cuts runs that are no syllable, and this one is a possible syllable
  for (let k = 1; k < sy.t.length; k++) {
    const parts = [sy.t.slice(0, k), sy.t.slice(k)];
    if (!/^[ཀ-ཬ]/.test(parts[1]) || !parts.every(isStandardSyllable)) continue;
    const cls = Math.min(...parts.map(attestedClass));
    if (cls < MIN_OPTION_CLASS) continue;
    const pair = COMMON_PAIRS.has(parts.join(TSHEG)) || isKnownPair(parts[0], parts[1]);
    scored.push([parts.join(TSHEG), cls + (pair ? 10 : -2)]);
  }
  scored.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return scored.slice(0, 3).map(([c]) => c);
}

/** Looks like a transliterated foreign name or word rather than a typo. */
export function looksForeign(t: string): boolean {
  return CHINESE_SYLLABLE.test(t) || /འ[ེོུ]/.test(t) || hasForeignStack(t) || isSanskritSyllable(t) || !isNativeAlphabet(t);
}

const unattested: TibetanRule = {
  id: 'ORTH-20',
  group: 'orth',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    for (const sy of ctx.syls) {
      // impossible syllables are ORTH-07's; protected spans, names and loanwords are not judged
      if (sy.guarded || !isStandardSyllable(sy.t) || isAttestedSyllable(sy.t) || looksForeign(sy.t)) continue;
      // WHY: an unknown syllable next to another unknown or foreign-looking one is a transliterated name
      // (ཀྲན་ཞིན་ཧྲུའུ), not two typos side by side; two syllables each way
      const near = [ctx.prev(sy.i, 2), ctx.prev(sy.i), ctx.next(sy.i), ctx.next(sy.i, 2)];
      if (near.some((x) => x && (!isAttestedSyllable(x.t) || looksForeign(x.t)))) continue;
      const options = unattestedOptions(ctx, sy);
      // WHY quiet without an option: a rare real word missing from the lists is more likely than a typo nobody can repair
      if (!options.length) continue;
      const asTsheg = options[0].includes(TSHEG);
      out.push({
        ruleId: 'ORTH-20', action: 'flag', start: sy.s, end: sy.e, replacement: options[0], options,
        type: asTsheg ? 'punctuation' : 'spelling', subtype: asTsheg ? 'missing_tsheg' : 'spelling',
        explanation: asTsheg ? `${sy.t} is not found in the dictionary; a tsheg (་) seems to be missing (${options[0]}).` : `${sy.t} is not found in the dictionary. Did you mean ${options[0]}?`,
      });
    }
    return out;
  },
};

// ── ORTH-13 / 15: digits and Latin letters inside Tibetan ──────────────────────────────────────────────────

const LATIN_ON_TIBETAN = /(?<=[ཀ-ྼ])[A-Za-z]+|[A-Za-z]+(?=[ཀ-ྼ])/g;
const MIXED_DIGITS = /[༠-༩]+[0-9]+[༠-༩0-9]*|[0-9]+[༠-༩]+[༠-༩0-9]*/g;
/** WHY one or two digits only: a year between letters without spaces (ལོ2020ལོར) is sloppy, not a typo. */
const DIGIT_IN_WORD = /(?<=[ཀ-ྼ])[0-9]{1,2}(?=[ཀ-ྼ])/g;

const foreignCharacters: TibetanRule = {
  id: 'ORTH-15',
  group: 'orth',
  detect: (ctx) => {
    const out: RuleFinding[] = [];
    for (const m of matches(ctx.text, LATIN_ON_TIBETAN)) {
      out.push(spelling({ ruleId: 'ORTH-15', action: 'flag', start: m.index, end: m.index + m[0].length, replacement: '', subtype: 'spelling', explanation: `The Latin letters "${m[0]}" are attached to Tibetan letters; this looks like leftover Wylie or a typing slip.` }));
    }
    for (const m of matches(ctx.text, MIXED_DIGITS)) {
      // Offer the number in Tibetan digits. The reviewer writes a number with a space on each side (སྤྱི་ལོ་ ༢༠༢༥ ལོར,
      // 2026-12-05), so that comes first; the same number with the tsheg kept is the other option.
      const tib = m[0].replace(/[0-9]/g, (d) => String.fromCharCode(0x0f20 + Number(d)));
      const tsheg = ctx.text[m.index + m[0].length] === TSHEG;
      const end = m.index + m[0].length + (tsheg ? 1 : 0);
      const options = [` ${tib}${tsheg ? ' ' : ''}`, `${tib}${tsheg ? TSHEG : ''}`];
      out.push(spelling({ ruleId: 'ORTH-13', action: 'flag', start: m.index, end, replacement: options[0], options, subtype: 'spelling', explanation: `Tibetan and Western digits are mixed in one number: ${tib}.` }));
    }
    for (const m of matches(ctx.text, DIGIT_IN_WORD)) {
      out.push(spelling({ ruleId: 'ORTH-13', action: 'flag', start: m.index, end: m.index + m[0].length, replacement: '', subtype: 'spelling', explanation: 'A digit is typed inside a Tibetan word.' }));
    }
    return out;
  },
};

export const ORTH_RULES: TibetanRule[] = [lookAlikes, unicodeForm, marks, doubledTsheg, wordList, validator, foreignCharacters];

/** ORTH-20 runs after every other rule: a rule that knows the word (ཁགས → ཁག, NEW-NUM-05) gives the better card. */
export const LATE_ORTH_RULES: TibetanRule[] = [unattested];
