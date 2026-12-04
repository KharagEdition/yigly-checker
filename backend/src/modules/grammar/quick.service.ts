/**
 * The quick check: grammar rules only, no model. Behind `POST /v1/grammar/quick` (free, no words
 * charged) and the "AI is down" fallback of `/check-v2` (grammar-v2.controller.ts).
 *
 * The same rules, read the same way, as the clients' basic check (shared/basic-check/basic.ts): text
 * with no Tibetan goes to Harper (Automattic, Apache-2.0, WebAssembly) whole; text with Tibetan is
 * split by script (utils/basic-check/split.ts), English sentences go to Harper, and the Tibetan rule
 * engine (utils/tibetan/) reads the whole text with only its results inside the Tibetan stretches
 * kept. Other scripts are not checked. One engine per language, never mixed.
 * English gets exactly the clients' filter (utils/basic-check/harper-lints.ts): sure fixes from
 * toCorrections, and misspelt words as possible issues with up to three of Harper's options
 * (spellingIssues, rule_id 'harper:spelling'), never a one-click spelling fix. The personal
 * dictionary is applied by the caller (grammar-v2.service.ts keepDictionaryWords), as on the clients.
 * The answer has the shape of a check-v2 answer, with `engine: 'rules'` and `meta.model: 'rules'`.
 *
 * Harper runs in a worker thread with a short queue (utils/basic-check/harper-pool.ts, since
 * 2026-12-04), started at server start or on the first English text (about 1.5 s; about +370 MB RSS
 * on Alpine, see env.ts), only while QUICK_ENGLISH_ENABLED is on (on by default since 2026-12-02;
 * needs a dyno of 1 GB or more). Off, busy, or if Harper cannot load, English runs are left unchecked
 * (QuickResult.englishSkipped) and the Tibetan part still answers.
 */

import { env } from '../../config/env';
import type { GrammarCorrection, IssueType, PossibleIssue } from '../../types';
import logger from '../../utils/logger';
import { computeCorrections } from '../../utils/grammar-diff';
import { flagsForOriginal, runTibetanRules } from '../../utils/tibetan/engine';
import { MAX_BASIC_CHARS, MAX_HARPER_RUNS, MIN_LATIN_WORDS_IN_MIXED_TEXT, spellingIssues, toCorrections, type Linter } from '../../utils/basic-check/harper-lints';
import { dropOverlaps, englishAndStretches, inStretches, shiftToText, splitByScript, type Run } from '../../utils/basic-check/split';
import { HarperPool, poolOptionsFromEnv, type HarperPriority } from '../../utils/basic-check/harper-pool';
import { createCorrectionGroups } from './grammar.service';
import type { GrammarV2Result } from './grammar-v2.service';

/** Sure rule fixes carry this confidence, lower than a model's (the clients use the same). */
const RULE_CONFIDENCE = 0.8;

let pool: HarperPool | null = null;

/** The server's one Harper pool (utils/basic-check/harper-pool.ts: worker threads, short queue). */
export function harperPool(): HarperPool {
  return (pool ??= new HarperPool(poolOptionsFromEnv(env)));
}

/** Options of quickService.check. */
export interface QuickOptions {
  /** 'low' for work no user waits for (the rules-vs-AI comparison); default 'high'. */
  priority?: HarperPriority;
}

/**
 * A quick check's answer, plus `checked`: true when the rules really read some of the text (a Tibetan
 * run went through the Tibetan rules, or a Latin run was linted by Harper). False means nothing was
 * read (English with QUICK_ENGLISH_ENABLED set to 'false', Harper failing, other scripts, Tibetan rules off), so
 * an empty `corrections` says nothing about the text. Not part of the JSON answer.
 */
export interface QuickResult {
  result: GrammarV2Result;
  checked: boolean;
  /**
   * The rule behind each kept correction (`result.corrections`, by identity): a Tibetan catalogue id
   * ('CASE-15'), or 'harper' for an English lint. Not part of the JSON answer; read by the rules-vs-AI
   * comparison (modules/grammar/rules-vs-ai.capture.ts). A Tibetan fix whose rule cannot be told (a
   * later pass changed it) has none.
   */
  ruleIds: ReadonlyMap<GrammarCorrection, string>;
  /** Which rules really read the text: the Tibetan rules, Harper (English). Not part of the JSON answer. */
  read: { tibetan: boolean; english: boolean };
  /**
   * English was to be read but Harper did not read some of it: busy (queue full or waited too long),
   * timed out, or not loaded. The answer then says nothing about that English, so /v1/grammar/quick
   * answers 503 RULES_BUSY instead (the apps back off and ask again). Not part of the JSON answer.
   */
  englishSkipped: boolean;
}

function applyCorrections(text: string, corrections: GrammarCorrection[]): string {
  let out = text;
  for (const c of [...corrections].sort((a, b) => b.start_index - a.start_index)) {
    out = out.slice(0, c.start_index) + c.replacement + out.slice(c.end_index);
  }
  return out;
}

/**
 * The Tibetan rules on the whole `text`, however little of it is Tibetan: sure fixes (word diff, as
 * the full check does) and flags. The caller keeps only the results inside the Tibetan stretches, as
 * the clients' basicCheck does (shared/basic-check/basic.ts), so a rule about the end of a sentence
 * sees what really comes next and no rule judges English.
 */
function tibetanRules(text: string, ruleIds: Map<GrammarCorrection, string>): { corrections: GrammarCorrection[]; possibleIssues: PossibleIssue[] } {
  const ruled = runTibetanRules(text);
  const corrections = computeCorrections(text, ruled.text, 'bo').map((c) => ({ ...c, confidence: RULE_CONFIDENCE }));
  // The first pass's findings index `text` itself; a word-diff fix gets the rule of the first one it covers.
  const firstPass = ruled.applied.filter((f) => f.end <= text.length);
  for (const c of corrections) {
    const f = firstPass.find((x) => x.start < c.end_index && c.start_index < x.end) ??
      firstPass.find((x) => x.start === x.end && c.start_index <= x.start && x.start <= c.end_index);
    if (f) ruleIds.set(c, f.ruleId);
  }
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
   * default loads Harper once per process. `checked` says whether any of the text was read (QuickResult).
   */
  async check(text: string, requestId = 'unknown', linter?: () => Promise<Linter>, options: QuickOptions = {}): Promise<QuickResult> {
    const started = Date.now();
    const getLinter = linter ?? (async () => harperPool().linter(options.priority ?? 'high'));
    const corrections: GrammarCorrection[] = [];
    const possibleIssues: PossibleIssue[] = [];
    const ruleIds = new Map<GrammarCorrection, string>();
    let hasTibetan = false;
    let hasEnglish = false;
    let checked = false;
    let englishSkipped = false;
    const read = { tibetan: false, english: false };
    const lintRun = async (run: Run): Promise<void> => {
      hasEnglish = true;
      // One run refused (busy, failing): the answer is refused anyway, so the others are not queued.
      if (englishSkipped) return;
      try {
        const lints = await (await getLinter()).lint(run.text);
        // As the clients' basicCheck (shared/basic-check/basic.ts harperFindings): a run that starts
        // after Tibetan in the middle of a sentence keeps its lowercase first word.
        const midSentence = run.start > 0 && !/[.!?།-༒\n]\s*$/u.test(text.slice(0, run.start));
        const fixes = toCorrections(run.text, lints, { midSentence });
        const found = shiftToText(fixes, run.start);
        for (const c of found) ruleIds.set(c, 'harper');
        corrections.push(...found);
        possibleIssues.push(...shiftToText(spellingIssues(run.text, lints, fixes), run.start));
        checked = true;
        read.english = true;
      } catch (err) {
        // English stays unchecked; never fail the whole answer for it. Busy is logged by the pool.
        englishSkipped = true;
        if ((err as Error).name !== 'HarperBusyError') logger.warn('Quick check: Harper unavailable', { request_id: requestId, err: (err as Error).message });
      }
    };
    const englishOn = Boolean(linter) || env.QUICK_ENGLISH_ENABLED;
    if (text.trim() && text.length <= MAX_BASIC_CHARS * 4) {
      // The same reading as the clients' basicCheck (shared/basic-check/basic.ts).
      const runs = splitByScript(text);
      hasTibetan = runs.some((r) => r.script === 'tibetan');
      if (!hasTibetan) {
        // No Tibetan: Harper reads the text whole, when there is English in it.
        if (englishOn && runs.some((r) => r.script === 'latin')) await lintRun({ script: 'latin', start: 0, end: text.length, text });
      } else {
        const { english, stretches } = englishAndStretches(runs, MIN_LATIN_WORDS_IN_MIXED_TEXT);
        if (env.TIBETAN_RULES_ENABLED) {
          const found = tibetanRules(text, ruleIds);
          corrections.push(...found.corrections.filter((c) => inStretches(stretches, c)));
          possibleIssues.push(...found.possibleIssues.filter((f) => inStretches(stretches, f)));
          checked = true;
          read.tibetan = true;
        }
        if (englishOn) for (const run of english.slice(0, MAX_HARPER_RUNS)) await lintRun(run);
      }
    }
    const kept = dropOverlaps(corrections);
    const flags = dropOverlaps(possibleIssues);
    // Every IssueType, so a new type fails to compile here instead of counting into a missing key.
    const byType: Record<IssueType, number> = { spelling: 0, grammar: 0, punctuation: 0, honorific: 0, word_choice: 0, clarity: 0 };
    for (const c of kept) byType[c.error_type]++;
    const result: GrammarV2Result = {
      original: text,
      corrected: applyCorrections(text, kept),
      isCorrect: kept.length === 0,
      language: hasTibetan ? 'bo' : hasEnglish ? 'en' : 'unknown',
      honorificRegister: '',
      mode: 'grammar',
      corrections: kept,
      correctionGroups: createCorrectionGroups(kept),
      // English with no misspelt word keeps the old shape (no possibleIssues), as the clients' answer.
      ...(hasTibetan || flags.length ? { possibleIssues: flags } : {}),
      suggestions: [],
      meta: { model: 'rules', provider: 'rules', processingTimeMs: Date.now() - started, cached: false },
      engine: 'rules',
      summary: { total: kept.length, byType },
    };
    return { result, checked, ruleIds, read, englishSkipped };
  },
};
