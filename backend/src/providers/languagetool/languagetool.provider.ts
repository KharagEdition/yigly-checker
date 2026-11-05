/**
 * LanguageTool provider — PROTOTYPE.
 *
 * LanguageTool (https://languagetool.org) is an open-source, rule + dictionary
 * grammar engine. For English it is fast, deterministic, offline-capable, and
 * free — the same class of engine behind much of the industry. We use it as a
 * cheap *pre-check* for English so that obvious spelling/punctuation/grammar
 * errors are caught WITHOUT an LLM call, and only harder text falls through to
 * the model. See modules/grammar/grammar.hybrid.ts for the merge logic.
 *
 * This talks to a LanguageTool HTTP server (self-hosted Docker image
 * `erikvl87/languagetool`, or the public api.languagetool.org for prototyping).
 * Map LanguageTool "matches" → our GrammarCorrection shape.
 *
 * STATUS: prototype, opt-in via LANGUAGETOOL_ENABLED=true. Not on the default
 * request path. For production, self-host LanguageTool (the public API is rate
 * limited) and move the URL/quota config into env validation.
 */

import type { GrammarCorrection, IssueType } from '../../types';
import { env } from '../../config/env';
import logger from '../../utils/logger';

/** Give up on LanguageTool after this long and let the LLM answer (audit LLM-6). */
export const LANGUAGETOOL_TIMEOUT_MS = 3_000;
/** LanguageTool messages are shown in the cards; keep a runaway one short. */
const MAX_MESSAGE_LENGTH = 300;

/** Subset of the LanguageTool /v2/check response we consume. */
interface LtReplacement {
  value: string;
}
interface LtRule {
  id: string;
  issueType?: string;
  category?: { id?: string; name?: string };
}
interface LtMatch {
  message: string;
  offset: number;
  length: number;
  replacements: LtReplacement[];
  rule: LtRule;
}
interface LtResponse {
  matches: LtMatch[];
}

/** Map a LanguageTool rule/issueType to our internal IssueType. */
function mapIssueType(rule: LtRule): IssueType {
  const issue = (rule.issueType ?? '').toLowerCase();
  const categoryId = (rule.category?.id ?? '').toUpperCase();

  if (issue === 'misspelling' || categoryId === 'TYPOS') return 'spelling';
  if (issue === 'typographical' || categoryId === 'PUNCTUATION') return 'punctuation';
  if (categoryId === 'CASING') return 'grammar';
  if (issue === 'grammar' || categoryId === 'GRAMMAR') return 'grammar';
  if (issue === 'style' || categoryId === 'STYLE') return 'word_choice';
  return 'grammar';
}

export interface LanguageToolResult {
  corrections: GrammarCorrection[];
  /** The corrected text with every (first-suggestion) replacement applied. */
  fixedText: string;
}

/**
 * Run a LanguageTool check and return corrections + a fully-corrected string.
 *
 * @param text       Original text (offsets index into this).
 * @param ltLanguage LanguageTool language code, e.g. 'en-US'. LanguageTool has
 *                   no Tibetan support — callers must only use this for English.
 */
export async function checkWithLanguageTool(
  text: string,
  ltLanguage = 'en-US',
): Promise<LanguageToolResult> {
  const url = `${env.LANGUAGETOOL_API_URL.replace(/\/$/, '')}/v2/check`;
  const body = new URLSearchParams({ text, language: ltLanguage });

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(LANGUAGETOOL_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`LanguageTool returned ${response.status}`);
  }

  const data = (await response.json()) as Partial<LtResponse> | null;
  return mapMatches(text, Array.isArray(data?.matches) ? data.matches : []);
}

/**
 * A match whose span lies inside `text` and that has a string suggestion. LanguageTool is a third
 * party: its offsets are checked, never trusted (audit LLM-6).
 */
function isUsableMatch(text: string, match: LtMatch): boolean {
  const { offset, length } = match ?? {};
  if (!Number.isInteger(offset) || !Number.isInteger(length)) return false;
  if (offset < 0 || length < 0 || offset + length > text.length) return false;
  const replacement = Array.isArray(match.replacements) ? match.replacements[0]?.value : undefined;
  if (typeof replacement !== 'string') return false;
  // An empty span replaced by nothing changes nothing.
  return length > 0 || replacement !== '';
}

/**
 * Pure mapping of LanguageTool matches → corrections + fixed text.
 * Exported for unit testing without a live server.
 */
export function mapMatches(text: string, matches: LtMatch[]): LanguageToolResult {
  // Drop matches outside the text, then sort by offset so we can apply replacements left-to-right.
  const sorted = matches.filter((m) => isUsableMatch(text, m)).sort((a, b) => a.offset - b.offset);

  const corrections: GrammarCorrection[] = [];
  let fixed = '';
  let cursor = 0;

  for (const match of sorted) {
    const replacement = match.replacements[0].value;
    // Guard against overlapping matches.
    if (match.offset < cursor) continue;

    const start = match.offset;
    const end = match.offset + match.length;
    const original = text.slice(start, end);
    const error_type = mapIssueType(match.rule);

    corrections.push({
      error_type,
      original,
      replacement,
      start_index: start,
      end_index: end,
      explanation: typeof match.message === 'string' ? match.message.slice(0, MAX_MESSAGE_LENGTH) : '',
      confidence: 0.95, // LanguageTool rules are deterministic/high-precision.
      group_id: original.toLowerCase().trim().replace(/\s+/g, '') || `lt_${start}`,
    });

    fixed += text.slice(cursor, start) + replacement;
    cursor = end;
  }

  fixed += text.slice(cursor);
  return { corrections, fixedText: fixed };
}

/** Whether the hybrid LanguageTool path is enabled and applicable. */
export function isLanguageToolEnabled(): boolean {
  return env.LANGUAGETOOL_ENABLED === true;
}

/** Best-effort wrapper that never throws — returns null on any failure. */
export async function tryLanguageTool(
  text: string,
  ltLanguage = 'en-US',
): Promise<LanguageToolResult | null> {
  try {
    return await checkWithLanguageTool(text, ltLanguage);
  } catch (err) {
    logger.warn('LanguageTool check failed — falling back to LLM only', {
      error: (err as Error).message,
    });
    return null;
  }
}
