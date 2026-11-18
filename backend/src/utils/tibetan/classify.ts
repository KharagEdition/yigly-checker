/**
 * Say what kind of mistake a correction fixed, and why, without calling a model.
 *
 * Order matters: the most specific, rule-backed explanation wins; anything not recognised falls through
 * to a generic spelling / grammar label.
 */

import type { GrammarCorrection, IssueType } from '../../types';
import { HONORIFIC_PAIRS, HUMBLE_PAIRS } from './honorifics';
import { DEPENDENT_FORMS, detectParticleErrors, explainParticle } from './particles';
import { finalClass, isOpen } from './syllables';
import { diffWords, type RawEdit } from './word-diff';
import { detectRuleFindings } from './engine';

const strip = (s: string): string => s.replace(/[་༌\s།༎]/g, '');
const countOf = (s: string, ch: string): number => [...s].filter((c) => c === ch).length;
const syllablesOf = (s: string): string[] => s.split('་').filter(Boolean);

/**
 * Register words recognised when a model changes them, but NOT taught in the prompt: the model already
 * over-uses them (it turned a friend's ཁྱོད into ཁྱེད in a live test).
 */
const RECOGNISED_ONLY: ReadonlyArray<readonly [string, string]> = [
  ['ཁྱོད', 'ཁྱེད'],
  ['ཁྱོད་རང', 'ཁྱེད་རང'],
];

const HONORIFICS = [...HONORIFIC_PAIRS, ...RECOGNISED_ONLY].map(([plain, honorific]) => ({ plain: syllablesOf(plain), honorific: syllablesOf(honorific) }));
/** The writer's own giving / saying to a respected person: plain -> humble (སྤྲད -> ཕུལ). */
const HUMBLES = HUMBLE_PAIRS.map(([plain, humble]) => ({ plain: syllablesOf(plain), humble: syllablesOf(humble) }));

/** Same word, ignoring the past-tense ས a model may add or drop (གསུང / གསུངས). */
const sameWord = (a: string, b: string): boolean => a === b || a.replace(/ས$/, '') === b.replace(/ས$/, '');

/** Where `run` occurs in `arr` (syllable by syllable, tense-tolerant), or -1. */
function findRun(arr: string[], run: string[]): number {
  for (let i = 0; i + run.length <= arr.length; i++) {
    if (run.every((x, k) => sameWord(arr[i + k], x))) return i;
  }
  return -1;
}

const ERGATIVE_ADDED = ['་ཀྱིས', '་གིས', '་གྱིས', '་ཡིས'];

export interface Classification {
  type: IssueType;
  subtype: string;
  explanation: string;
  /** Rule-backed (high confidence) versus a generic fallback. */
  rule: boolean;
}

/** Classify one word-level edit. `text` is the whole original text (particle rules read its context). */
export function classifyEdit(edit: RawEdit, text: string): Classification {
  const o = strip(edit.original);
  const r = strip(edit.replacement);

  // 1. Only tsheg / shad / spaces changed.
  if (o === r) {
    const beforeShad = text[edit.end] === '།' || text[edit.end] === '༎';
    if (beforeShad || edit.original.includes('།') || edit.replacement.includes('།') || countOf(edit.original, '།') !== countOf(edit.replacement, '།')) {
      // a shad was missing altogether (not just the tsheg in front of it)
      const addsShad = !beforeShad && countOf(edit.replacement, '།') > countOf(edit.original, '།');
      const afterNga = /ང[ཱ-྄]*་།$/.test(edit.replacement) || (beforeShad && /ང[ཱ-྄]*་$/.test(edit.replacement));
      const moreFollows = /[ཀ-ྼ]/.test(text.slice(edit.end));
      const missingShad = moreFollows ? 'The first sentence needs a shad (།) before the next one starts.' : 'The sentence must end with a shad (།).';
      const explanation = addsShad ? missingShad : afterNga ? 'After a final ང keep the tsheg before the shad (ང་།).' : 'No tsheg is written before the shad except after a final ང.';
      return { type: 'punctuation', subtype: 'shad_tsheg', explanation, rule: true };
    }
    const added = countOf(edit.replacement, '་') >= countOf(edit.original, '་');
    return { type: 'punctuation', subtype: added ? 'missing_tsheg' : 'extra_tsheg', explanation: added ? `A tsheg (་) is needed between the syllables of ${edit.replacement.replace(/[།\s]/g, '')}.` : 'This tsheg (་) is not needed here.', rule: true };
  }

  // 2. A particle that disagrees with the syllable before it.
  for (const issue of detectParticleErrors(text)) {
    if (issue.start < edit.end && issue.end > edit.start && r.includes(strip(issue.suggest))) {
      return { type: 'grammar', subtype: issue.subtype, explanation: explainParticle(issue), rule: true };
    }
  }

  // 2b. Any other rule of the engine (verbs, case, spelling, honorifics …) that would make this same change:
  // its reason is the explanation. A "possible issue" rule counts when one of its options is what was written.
  for (const f of detectRuleFindings(text)) {
    if (f.ruleId === 'CASE-01' || !(f.start < edit.end && f.end > edit.start)) continue;
    const wanted = (f.action === 'flag' && f.options?.length ? f.options : [f.replacement]).map(strip).filter(Boolean);
    if (wanted.some((w) => r.includes(w))) return { type: f.type, subtype: f.subtype, explanation: f.explanation, rule: true };
  }

  // 3. A plain word replaced by its honorific.
  const oSyl = syllablesOf(edit.original);
  const rSyl = syllablesOf(edit.replacement);
  for (const h of HONORIFICS) {
    const at = findRun(rSyl, h.honorific);
    if (findRun(oSyl, h.plain) >= 0 && at >= 0) {
      const used = rSyl.slice(at, at + h.honorific.length).join('་'); // the form actually written
      return { type: 'honorific', subtype: 'honorific_mismatch', explanation: `Use the honorific ${used} instead of ${h.plain.join('་')} when speaking about or to a respected person.`, rule: true };
    }
  }

  // 3a. A plain word replaced by its humble form (the writer towards a respected person).
  for (const h of HUMBLES) {
    const at = findRun(rSyl, h.humble);
    if (findRun(oSyl, h.plain) >= 0 && at >= 0) {
      const used = rSyl.slice(at, at + h.humble.length).join('་');
      return { type: 'honorific', subtype: 'honorific_mismatch', explanation: `Use the humble ${used} instead of ${h.plain.join('་')} for your own action towards a respected person.`, rule: true };
    }
  }

  // 3b. The doer of a completed action was missing its ergative.
  const added = edit.original && edit.replacement.startsWith(edit.original) ? edit.replacement.slice(edit.original.length) : null;
  const lastSyl = oSyl[oSyl.length - 1] ?? '';
  const lastClass = finalClass(lastSyl);
  if (added !== null && (ERGATIVE_ADDED.includes(added) || (added === 'ས' && lastClass !== null && isOpen(lastClass)))) {
    return { type: 'grammar', subtype: 'missing_ergative', explanation: `The doer of a completed action takes the ergative here: write ${edit.replacement.replace(/[།\s]/g, '')}.`, rule: true };
  }
  const firstClass = oSyl[0] ? finalClass(oSyl[0]) : null;
  if (oSyl.length >= 1 && rSyl[0] === `${oSyl[0]}ས` && firstClass !== null && isOpen(firstClass)) {
    return { type: 'grammar', subtype: 'missing_ergative', explanation: `The doer of a completed action takes the ergative here: write ${oSyl[0]}ས.`, rule: true };
  }

  // 4. Everything else.
  if (o === '') return { type: 'grammar', subtype: 'missing_word', explanation: 'A word is missing here.', rule: false };
  if (r === '') return { type: 'grammar', subtype: 'extra_word', explanation: 'This word is not needed here.', rule: false };
  // A different word altogether is not a spelling fix: say so instead of calling it "the correct spelling".
  if (sharedLetters(o, r) < 0.5) {
    return { type: 'word_choice', subtype: 'word_choice', explanation: `Suggested wording: ${edit.replacement.replace(/[།\s]/g, '')}.`, rule: false };
  }
  return { type: 'spelling', subtype: 'spelling', explanation: `${edit.replacement.replace(/[།\s]/g, '')} is the correct spelling.`, rule: false };
}

/** Share of the original's letters (counted with repeats) that are still in the replacement. */
function sharedLetters(original: string, replacement: string): number {
  const letters = [...original];
  const pool = [...replacement];
  let kept = 0;
  for (const ch of letters) {
    const i = pool.indexOf(ch);
    if (i >= 0) {
      kept++;
      pool.splice(i, 1);
    }
  }
  return letters.length ? kept / letters.length : 1;
}

/** Only particles/suffixes? (Shad and whitespace are ignored; audit 2026-11-17 API-9 fixed `[།s]`.) Exported for tests. */
export const isDependent = (s: string): boolean => {
  const syllables = syllablesOf(s.replace(/[།\s]/g, ''));
  return syllables.length > 0 && syllables.every((x) => DEPENDENT_FORMS.has(x));
};

/** Does this change swap a plain word for its honorific (single or multi-syllable)? */
/**
 * Is the text between two edits a tsheg, optionally followed by one syllable and a tsheg (no shad, no
 * whitespace)? Audit 2026-11-17 API-9: the class was `[^་།s]`, which let a space through and refused
 * the letter "s". Exported for tests.
 */
export const isOneSyllableGap = (gap: string): boolean => /^་([^་།\s]+་)?$/.test(gap);

const hasHonorificPair = (original: string, replacement: string): boolean => {
  const o = syllablesOf(original);
  const r = syllablesOf(replacement);
  return HONORIFICS.some((h) => findRun(o, h.plain) >= 0 && findRun(r, h.honorific) >= 0);
};

/**
 * Edits that are really one correction:
 *  - a particle or suffix that changed only to agree with the word before it (བཤད་དོ → གསུངས་སོ);
 *  - neighbouring edits that together replace a plain word with its honorific (ཁང་པ → གཟིམ་ཤག).
 */
function mergeRelatedEdits(text: string, edits: RawEdit[]): RawEdit[] {
  const out: RawEdit[] = [];
  for (const edit of edits) {
    const prev = out[out.length - 1];
    if (prev) {
      const gap = text.slice(prev.end, edit.start);
      const merged: RawEdit = { start: prev.start, end: edit.end, original: text.slice(prev.start, edit.end), replacement: prev.replacement + gap + edit.replacement, context: prev.context };
      // ...but a particle that was already wrong after the ORIGINAL word is a mistake of its own
      const ownMistake = detectParticleErrors(text).some((i) => i.start < edit.end && i.end > edit.start);
      const followsWord = gap === '་' && isDependent(edit.original) && isDependent(edit.replacement) && !isDependent(prev.original) && !ownMistake;
      const oneHonorific = isOneSyllableGap(gap) && !hasHonorificPair(prev.original, prev.replacement) && !hasHonorificPair(edit.original, edit.replacement) && hasHonorificPair(merged.original, merged.replacement);
      if (followsWord || oneHonorific) {
        out[out.length - 1] = merged;
        continue;
      }
    }
    out.push(edit);
  }
  return out;
}

const RULE_CONFIDENCE = 0.95;
const GENERIC_CONFIDENCE = 0.8;

export interface TibetanEdit extends Classification {
  edit: RawEdit;
}

/** Word-level edits between a Tibetan text and its corrected version, each classified (with its subtype). */
export function analyzeTibetan(original: string, fixed: string): TibetanEdit[] {
  return mergeRelatedEdits(original, diffWords(original, fixed)).map((edit) => ({ edit, ...classifyEdit(edit, original) }));
}

/** Corrections between a Tibetan text and its corrected version, one per wrong word, with real reasons. */
export function computeTibetanCorrections(original: string, fixed: string): GrammarCorrection[] {
  return analyzeTibetan(original, fixed).map(({ edit, type, explanation, rule }) => ({
    error_type: type,
    original: edit.original,
    replacement: edit.replacement,
    start_index: edit.start,
    end_index: edit.end,
    explanation,
    confidence: rule ? RULE_CONFIDENCE : GENERIC_CONFIDENCE,
    group_id: edit.original.toLowerCase().trim().replace(/\s+/g, '') || `ins_${edit.start}`,
  }));
}
