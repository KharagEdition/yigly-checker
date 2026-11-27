/**
 * Grammar v2: the "analyze" pipeline behind `/v1/grammar/check-v2`.
 *
 * STABLE (audit 2026-11-17, API-6): this is the endpoint the clients use, so its response is a public
 * contract. Add fields; do not remove or rename them. It reuses the tested core
 * (grammarService.check → gibberish gate + LanguageTool hybrid + LLM + diff)
 * and adds a richer analysis layer:
 *   - `engine`: which engine produced the result (languagetool | llm+diff),
 *   - `summary`: correction counts by error type,
 *   - `correctionGroups`: repeated-error grouping (already computed in core).
 *
 * Behaviour is a strict superset of v1 — same corrections, extra metadata.
 */

import { createCorrectionGroups, grammarService, type GrammarCheckResult, type ModelAnswer } from './grammar.service';
import type { GrammarCheckV2Dto } from './grammar.schema';
import { applyInsideSelection, keepInsideSelection, snapSelection } from '../../utils/selection-range';
import { filterAnswer } from '../../utils/basic-check/dictionary';
import { dictionaryWords } from './grammar.dictionary';
import type { IssueType } from '../../types';

export interface GrammarV2Summary {
  total: number;
  byType: Record<IssueType, number>;
}

export interface GrammarV2Result extends GrammarCheckResult {
  /** 'rules': the quick check (quick.service.ts), also the answer when the AI is down. */
  engine: 'languagetool' | 'llm+diff' | 'rules';
  /** Set when the AI failed and this is the rules-only answer instead (no words charged). */
  fallback?: 'rules';
  summary: GrammarV2Summary;
  /** Only on a ranged check: the range the answer is for, and that part before and after the fixes. */
  selection?: GrammarV2Selection;
}

export interface GrammarV2Selection {
  /** The range used: the requested one, grown to whole words. UTF-16 offsets into `original`. */
  start: number;
  end: number;
  /** `original.slice(start, end)`. */
  original: string;
  /** That part with every returned correction applied. */
  corrected: string;
}

/**
 * Reduce a whole-text result to the selected range (docs/engineering/SELECTION-ASSIST.md §3).
 * The model saw the whole text; the answer holds only the fixes wholly inside the range, and
 * `corrected` is the sent text with only those fixes applied, so nothing outside the range changes.
 */
function restrictToSelection(
  base: GrammarCheckResult,
  requested: { start: number; end: number },
): GrammarCheckResult & { selection: GrammarV2Selection } {
  const used = snapSelection(base.original, requested);
  const corrections = keepInsideSelection(used, base.corrections);
  const selectedCorrected = applyInsideSelection(base.original, used, corrections);
  return {
    ...base,
    corrected: base.original.slice(0, used.start) + selectedCorrected + base.original.slice(used.end),
    isCorrect: corrections.length === 0,
    corrections,
    correctionGroups: createCorrectionGroups(corrections),
    ...(base.possibleIssues ? { possibleIssues: keepInsideSelection(used, base.possibleIssues) } : {}),
    selection: {
      start: used.start,
      end: used.end,
      original: base.original.slice(used.start, used.end),
      corrected: selectedCorrected,
    },
  };
}

/**
 * The answer without the suggestions that change or remove a word of the user's dictionary
 * (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.3), on the AI answer, the rules fallback and the
 * quick check alike. The model is not told about the words (no prompt tokens, one shared cache entry per
 * text); this filter alone keeps them. `words` are
 * the validated words (dictionaryWords); offsets are in `original`, the sent text.
 * When a correction is dropped, everything made from the corrections is made again from the ones
 * kept, as restrictToSelection does: `corrected` is the sent text with only those applied. With no
 * words, or nothing dropped, the answer is returned as it was.
 */
export function keepDictionaryWords<R extends GrammarCheckResult & { summary?: GrammarV2Summary }>(result: R, words: readonly string[]): R {
  if (!words.length) return result;
  const filtered = filterAnswer(result.original, result, words);
  if (filtered.corrections.length === result.corrections.length) return filtered;
  const corrections = [...filtered.corrections].sort((a, b) => a.start_index - b.start_index);
  const whole = { start: 0, end: result.original.length, innerStart: 0, innerEnd: result.original.length };
  const out: R = {
    ...filtered,
    corrected: applyInsideSelection(result.original, whole, corrections),
    isCorrect: corrections.length === 0,
    corrections,
    correctionGroups: createCorrectionGroups(corrections),
  };
  if (result.summary) out.summary = summarize(out);
  return out;
}

function summarize(result: GrammarCheckResult): GrammarV2Summary {
  const byType: Record<IssueType, number> = {
    spelling: 0,
    grammar: 0,
    punctuation: 0,
    honorific: 0,
    word_choice: 0,
    clarity: 0,
  };
  for (const c of result.corrections) byType[c.error_type]++;
  return { total: result.corrections.length, byType };
}

export const grammarV2Service = {
  async analyze(
    /** `mode` may be left out: it means the grammar check. */
    dto: Omit<GrammarCheckV2Dto, 'mode'> & { mode?: GrammarCheckV2Dto['mode'] },
    requestId = 'unknown',
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
    voter?: string,
    onModelAnswer?: (answer: ModelAnswer) => void,
  ): Promise<GrammarV2Result> {
    // The core never sees the range: the model call and its cache are those of a whole-text check.
    // The words never reach the model or the cache key: every user shares the cached answer for a
    // text, and each user's own words are filtered out of it afterwards (keepDictionaryWords).
    const { selection, dictionary, ...core } = dto;
    const words = dictionaryWords(dto.text, dictionary);
    // The dictionary filter first, on the whole answer, then the range: a group dropped for a word
    // outside the range is dropped inside it too, as it is accepted together.
    const whole = keepDictionaryWords(await grammarService.check(core, requestId, tokenTracking, voter, onModelAnswer), words);
    const base = selection ? restrictToSelection(whole, selection) : whole;
    return {
      ...base,
      engine: base.meta.provider === 'languagetool' ? 'languagetool' : 'llm+diff',
      summary: summarize(base),
    };
  },
};
