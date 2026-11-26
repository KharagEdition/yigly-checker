import type { GrammarCorrection } from '../../types';

/**
 * Clarity mode: the diff cannot tell an error fix from a clarity edit, so the edits a grammar fix would not
 * make are shown as clarity: a different wording, or several words cut. Spelling, punctuation, capitals and
 * single missing or extra words keep their own type. Grammar mode is never relabelled.
 */
export function labelClarityEdits(corrections: GrammarCorrection[]): GrammarCorrection[] {
  return corrections.map((c) => {
    const removedWords = c.replacement.trim() === '' ? c.original.trim().split(/\s+/).filter(Boolean).length : 0;
    if (c.error_type === 'word_choice') return { ...c, error_type: 'clarity', explanation: 'Clearer wording.' };
    if (c.error_type === 'grammar' && removedWords >= 2) return { ...c, error_type: 'clarity', explanation: 'Removed words that were not needed.' };
    return c;
  });
}
