/**
 * Undo changes a model makes that are known to be wrong more often than right.
 *
 * Measured on 1,305 benchmark cases (benchmark/results/tib-4way-2026-11-11), the model's unwanted edits are
 * dominated by a few habits. The answer keys almost never want them (1 case in 1,305), so each is reverted
 * to what the user wrote; where a rule can tell the user's text really is wrong, the rule engine still
 * reports it afterwards (as a fix or a possible issue).
 *
 *   1. Pronoun "upgrades": ཁྱོད → ཁྱེད / ཁྱེད་རང, ཁོ → ཁོང, མོ → ཁོང, and a རང inserted after ཁྱོད. Which pronoun
 *      to use for a person is the writer's choice.
 *   2. པ ↔ བ (པོ ↔ བོ) swapped at the end of a noun (གྲྭ་པ → གྲྭ་བ). After a verb stem the letter rule is real
 *      (ཕུལ་པ → ཕུལ་བ is a correct fix), so an edit after a known verb form is kept.
 *   3. Punctuation the writer chose, taken away or swapped (measured on the 750 rule cases, 2026-11-30): a shad
 *      or double shad removed (ག །, ། །, a shad at the start of a line), the non-breaking tsheg ༌ turned into ་,
 *      a zero-width space removed, a colon turned into a shad. A shad joined straight to a final ག (ཆོག།) is
 *      wrong, so the model may take that one away. Where a shad really is wrong, the punctuation rules
 *      still fix it afterwards.
 *   4. Sanskrit and mantra spelling (བུདདྷ, ཀྲྀཥྞ, གཡཱ): the model "repairs" stacks and marks that are correct there.
 *
 * Not vetoed: an ergative the model adds. The model over-adds it in present-tense clauses, but the reviewed
 * answers also add it there in some sentences (ང་ཚོས་ཆུ་ལ་དོ་སྣང་…བྱེད་ཀྱི་མེད), so code cannot tell the two apart;
 * the prompt now limits it instead.
 */
import { diffWords, type RawEdit } from './word-diff';
import { VERBS } from './data/verbs';

const strip = (s: string): string => s.replace(/[་༌\s།༎]/g, '');

/** Marks found only in Sanskrit transliteration and mantras (as rules/context.ts, plus the reversed gigu ྀ / ཱྀ), and the aspirated stacks དྷ བྷ གྷ ཛྷ ཌྷ (ལྷ is Tibetan). */
// eslint-disable-next-line no-misleading-character-class -- Tibetan vowel signs and subjoined letters are listed one code point at a time on purpose
const SANSKRIT_MARKS = /[\u0F71\u0F7E\u0F7F\u0F80-\u0F84\u0F4A-\u0F4E\u0F65\u0F9A-\u0F9E\u0FB5]|དྷ|བྷ|གྷ|ཛྷ|ཌྷ/;
const SHADS = /[།༎]/g;
const ZWSP = /\u200b/g;

/** Plain pronoun (as written, without tsheg) → the polite forms a model swaps in. */
const PRONOUN_UPGRADES: ReadonlyArray<readonly [RegExp, RegExp]> = [
  [/^ཁྱོད(རང)?(ཚོ)?(ཀྱི|ཀྱིས|ལ|ར)?$/, /^ཁྱེད/],
  [/^ཁོ(འི|ས|ར|ཚོ|ཚོའི|ཚོས|ཚོར)?$/, /^ཁོང/],
  [/^མོ(འི|ས|ར)?$/, /^ཁོང/],
];

/** Every verb form in the verb table: after one of these, པ / བ follows the letter rule and a model's fix is right. */
const VERB_FORMS: ReadonlySet<string> = new Set(
  VERBS.flatMap((v) => [v.present, v.past, v.future, v.imperative, v.honorific ?? '', ...v.presentVariants, ...v.pastVariants]).filter(Boolean),
);
/** Auxiliaries and common verbs outside the table that take པ / བ. */
const VERB_LIKE = new Set(['ཡིན', 'ཡོད', 'རེད', 'མེད', 'མིན', 'འདུག', 'སོང', 'བྱུང', 'ཕུལ', 'གནང', 'ཕེབས', 'གསུངས', 'བཞུགས', 'ཐུབ', 'དགོས', 'ཚར']);

function isPronounUpgrade(edit: RawEdit, original: string): boolean {
  const o = strip(edit.original);
  const r = strip(edit.replacement);
  if (PRONOUN_UPGRADES.some(([plain, polite]) => plain.test(o) && polite.test(r))) return true;
  // རང inserted after a ཁྱོད the model also (or already) changed: ཁྱོད་ལ → ཁྱེད་རང་ལ arrives as ཁྱོད→ཁྱེད + ལ→རང་ལ
  const before = original.slice(Math.max(0, edit.start - 6), edit.start);
  return r === `རང${o}` && /ཁྱོད་$/.test(before);
}

function isNounSuffixSwap(edit: RawEdit): boolean {
  const o = strip(edit.original);
  const r = strip(edit.replacement);
  const swap = (a: string, b: string) => (o === a && r === b) || (o === b && r === a);
  if (!(swap('པ', 'བ') || swap('པོ', 'བོ'))) return false;
  // after a verb the swap is the model applying the real letter rule: keep it
  const before = edit.context?.text ?? '';
  return !(VERB_FORMS.has(before) || VERB_LIKE.has(before));
}

/** The model only took away or swapped punctuation the writer typed (see 3 above). */
function isPunctuationTakeaway(edit: RawEdit, original: string): boolean {
  const o = edit.original;
  const r = edit.replacement;
  if (o === r) return false;
  // ག + space + shad is the written convention; the model joining the shad to the ག (འདུག ། → འདུག།) breaks it.
  // The diff sees this as the space taken off the word before the shad.
  // (trimEnd and charAt, not /\s+$/: that pattern is quadratic on a long run of spaces in user text)
  const oTrim = o.trimEnd();
  if (oTrim !== o && oTrim.endsWith('ག') && r === oTrim && '།༎'.includes(original.charAt(edit.end) || '-')) return true;
  if (/\u200b/.test(o) && o.replace(ZWSP, '') === r.replace(ZWSP, '')) return true;
  if (o.includes('༌') && o.replace(/༌/g, '་') === r) return true;
  if (o.includes(':') && !r.includes(':') && o.replace(/:/g, '').replace(/\s+/g, '') === r.replace(/།/g, '').replace(/\s+/g, '')) return true;
  const shadsIn = (s: string) => (s.match(SHADS) ?? []).length;
  const bare = (s: string) => s.replace(SHADS, '').replace(/\s+/g, '');
  // a shad joined straight to a final ག (ཆོག།) is wrong; the model taking it away is right
  if (/ག[།༎]/.test(o) && !/ག[།༎]/.test(r)) return false;
  if (/ག\s+[།༎]/.test(o) && /ག[།༎]/.test(r) && bare(o) === bare(r)) return true;
  return shadsIn(r) < shadsIn(o) && bare(o) === bare(r);
}

/** The model changed a Sanskrit or mantra syllable (see 4 above). */
function isSanskritEdit(edit: RawEdit): boolean {
  return SANSKRIT_MARKS.test(edit.original);
}

export interface VetoResult {
  /** The model's text with the vetoed edits undone. */
  text: string;
  /** How many of the model's edits were undone. */
  reverted: number;
}

export function vetoModelEdits(original: string, modelText: string): VetoResult {
  if (original === modelText) return { text: modelText, reverted: 0 };
  const edits = diffWords(original, modelText);
  // The edits must rebuild the model's text exactly; if they do not, leave the model's text alone.
  const apply = (keep: (e: RawEdit) => boolean): string => {
    let out = '';
    let at = 0;
    for (const e of edits) {
      out += original.slice(at, e.start) + (keep(e) ? e.replacement : e.original);
      at = e.end;
    }
    return out + original.slice(at);
  };
  if (apply(() => true) !== modelText) return { text: modelText, reverted: 0 };
  const vetoed = new Set(edits.filter((e) => isPronounUpgrade(e, original) || isNounSuffixSwap(e) || isPunctuationTakeaway(e, original) || isSanskritEdit(e)));
  if (!vetoed.size) return { text: modelText, reverted: 0 };
  return { text: apply((e) => !vetoed.has(e)), reverted: vetoed.size };
}
