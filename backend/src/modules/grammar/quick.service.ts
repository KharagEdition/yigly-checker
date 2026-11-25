/**
 * The quick check: grammar rules only, no model. Behind `POST /v1/grammar/quick` (free, no words
 * charged) and the "AI is down" fallback of `/check-v2` (grammar-v2.controller.ts).
 *
 * The same rules the clients run on the device (shared/basic-check/): the text is split by script,
 * Tibetan runs get the Tibetan rule engine (utils/tibetan/), Latin runs get Harper (Automattic,
 * Apache-2.0, WebAssembly), other scripts are not checked. One engine per language, never mixed.
 * The answer has the shape of a check-v2 answer, with `engine: 'rules'` and `meta.model: 'rules'`.
 *
 * Harper is loaded on first use (about 1 s, about 340 MB of memory), only when English needs it and
 * QUICK_ENGLISH_ENABLED is on (off by default, for memory). Otherwise, or if it cannot load, English
 * runs are left unchecked and the Tibetan part still answers.
 */

import { env } from '../../config/env';
import type { GrammarCorrection, PossibleIssue } from '../../types';
import logger from '../../utils/logger';
import { computeCorrections } from '../../utils/grammar-diff';
import { isTibetan } from '../../utils/language.detector';
import { flagsForOriginal, runTibetanRules } from '../../utils/tibetan/engine';
import { MAX_BASIC_CHARS, MIN_LATIN_WORDS_IN_MIXED_TEXT, toCorrections, type Linter } from '../../utils/basic-check/harper-lints';
import { dropOverlaps, latinWords, shiftToText, splitByScript } from '../../utils/basic-check/split';
import { harperLinter } from '../../utils/basic-check/harper-node';
import { createCorrectionGroups } from './grammar.service';
import type { GrammarV2Result } from './grammar-v2.service';

/** Sure rule fixes carry this confidence, lower than a model's (the clients use the same). */
const RULE_CONFIDENCE = 0.8;

let defaultLinter: (() => Promise<Linter>) | null = null;

function applyCorrections(text: string, corrections: GrammarCorrection[]): string {
  let out = text;
  for (const c of [...corrections].sort((a, b) => b.start_index - a.start_index)) {
    out = out.slice(0, c.start_index) + c.replacement + out.slice(c.end_index);
  }
  return out;
}

/** The Tibetan rules on one Tibetan run: sure fixes (word diff, as the full check does) and flags. */
function tibetanRun(text: string): { corrections: GrammarCorrection[]; possibleIssues: PossibleIssue[] } {
  if (!env.TIBETAN_RULES_ENABLED || !isTibetan(text)) return { corrections: [], possibleIssues: [] };
  const ruled = runTibetanRules(text);
  const corrections = computeCorrections(text, ruled.text, 'bo').map((c) => ({ ...c, confidence: RULE_CONFIDENCE }));
  const possibleIssues = flagsForOriginal(ruled.flags, corrections, text, ruled.text).map((f) => ({
    rule_id: f.ruleId,
    error_type: f.type,
    original: text.slice(f.start, f.end),
    options: f.options?.length ? f.options : f.replacement ? [f.replacement] : [],
    start_index: f.start,
    end_index: f.end,
    explanation: f.explanation,
  }));
  return { corrections, possibleIssues };
}

export const quickService = {
  /**
   * Rules-only check of `text` (offsets index `text` exactly as given). `linter` is for tests; the
   * default loads Harper once per process.
   */
  async check(text: string, requestId = 'unknown', linter?: () => Promise<Linter>): Promise<GrammarV2Result> {
    const started = Date.now();
    const getLinter = linter ?? (defaultLinter ??= harperLinter());
    const corrections: GrammarCorrection[] = [];
    const possibleIssues: PossibleIssue[] = [];
    let hasTibetan = false;
    let hasEnglish = false;
    if (text.trim() && text.length <= MAX_BASIC_CHARS * 4) {
      const runs = splitByScript(text);
      hasTibetan = runs.some((r) => r.script === 'tibetan');
      for (const run of runs) {
        if (run.script === 'tibetan') {
          const found = tibetanRun(run.text);
          corrections.push(...shiftToText(found.corrections, run.start));
          possibleIssues.push(...shiftToText(found.possibleIssues, run.start));
        } else if ((linter || env.QUICK_ENGLISH_ENABLED) && (!hasTibetan || latinWords(run.text) >= MIN_LATIN_WORDS_IN_MIXED_TEXT)) {
          hasEnglish = true;
          try {
            const lints = await (await getLinter()).lint(run.text);
            corrections.push(...shiftToText(toCorrections(run.text, lints), run.start));
          } catch (err) {
            // English stays unchecked; never fail the whole answer for it.
            logger.warn('Quick check: Harper unavailable', { request_id: requestId, err: (err as Error).message });
          }
        }
      }
    }
    const kept = dropOverlaps(corrections);
    const flags = hasTibetan ? dropOverlaps(possibleIssues) : [];
    const byType = { spelling: 0, grammar: 0, punctuation: 0, honorific: 0, word_choice: 0 };
    for (const c of kept) byType[c.error_type]++;
    return {
      original: text,
      corrected: applyCorrections(text, kept),
      isCorrect: kept.length === 0,
      language: hasTibetan ? 'bo' : hasEnglish ? 'en' : 'unknown',
      honorificRegister: '',
      corrections: kept,
      correctionGroups: createCorrectionGroups(kept),
      ...(hasTibetan ? { possibleIssues: flags } : {}),
      suggestions: [],
      meta: { model: 'rules', provider: 'rules', processingTimeMs: Date.now() - started, cached: false },
      engine: 'rules',
      summary: { total: kept.length, byType },
    };
  },
};
