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
 *   2. པ ↔ བ (པོ ↔ བོ) swapped at the end of a noun (གྲྭ་པ → གྲྭ་བ). The letter rule applies to verb stems only;
 *      the rule engine (CASE-14) fixes those itself.
 *   3. An ergative added to a subject pronoun in a clause that is not past (ང་ཚོ … བྱེད་ཀྱི་ཡོད → ང་ཚོས): the
 *      ergative is required with a completed action; in the present and future the bare subject is normal.
 */
import { diffWords, type RawEdit } from './word-diff';

const strip = (s: string): string => s.replace(/[་༌\s།༎]/g, '');

/** Plain pronoun (as written, without tsheg) → the polite forms a model swaps in. */
const PRONOUN_UPGRADES: ReadonlyArray<readonly [RegExp, RegExp]> = [
  [/^ཁྱོད(རང)?(ཚོ)?(ཀྱི|ཀྱིས|ལ|ར)?$/, /^ཁྱེད/],
  [/^ཁོ(འི|ས|ར|ཚོ|ཚོའི|ཚོས|ཚོར)?$/, /^ཁོང/],
  [/^མོ(འི|ས|ར)?$/, /^ཁོང/],
];

/** Subject pronouns whose ergative a model adds: bare form → with ergative. */
const ERGATIVE_ADDED = /^(ང|ཁོ|མོ|ཁྱོད|ཁོང|ང་ཚོ|ཁོ་ཚོ|ཁོང་ཚོ|ཁྱོད་ཚོ|ཚོ)$/;

/** Marks of a completed action in a clause: with these the ergative is expected, so the model's edit stays. */
const PAST_MARKS = /(པ་ཡིན|བ་ཡིན|པ་རེད|བ་རེད|་སོང|་བྱུང|་ཚར|་བཞག|་མྱོང|པ་ཡིན་ན)/;
/** Marks of a present / future / habitual clause. */
const NON_PAST_MARKS = /((གི|ཀྱི|གྱི)་(ཡོད|འདུག|རེད|ཡིན|མེད|མི་འདུག|མ་རེད)|རྒྱུ་(ཡིན|རེད)|འཆར་ཡོད|(གི|ཀྱི|གྱི)་ཡོད་རེད)/;

/** The clause (up to the next shad or line break) that starts at `from`. */
const clauseFrom = (text: string, from: number): string => {
  const m = /[།༎\n]/.exec(text.slice(from));
  return text.slice(from, m ? from + m.index : text.length);
};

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
  // only the bare nominal ending changed; a verb + པ/བ is the rule engine's to judge (CASE-14)
  return swap('པ', 'བ') || swap('པོ', 'བོ');
}

function isErgativeOnNonPast(edit: RawEdit, original: string): boolean {
  const o = edit.original.replace(/[།༎\s]/g, '');
  const r = edit.replacement.replace(/[།༎\s]/g, '');
  if (!ERGATIVE_ADDED.test(o) || r !== `${o}ས`) return false;
  const clause = clauseFrom(original, edit.end);
  return NON_PAST_MARKS.test(clause) && !PAST_MARKS.test(clause);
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
  const vetoed = new Set(edits.filter((e) => isPronounUpgrade(e, original) || isNounSuffixSwap(e) || isErgativeOnNonPast(e, original)));
  if (!vetoed.size) return { text: modelText, reverted: 0 };
  return { text: apply((e) => !vetoed.has(e)), reverted: vetoed.size };
}
