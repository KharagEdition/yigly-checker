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

import { grammarService, type GrammarCheckResult } from './grammar.service';
import type { GrammarCheckDto } from './grammar.schema';
import type { IssueType } from '../../types';

export interface GrammarV2Summary {
  total: number;
  byType: Record<IssueType, number>;
}

export interface GrammarV2Result extends GrammarCheckResult {
  engine: 'languagetool' | 'llm+diff';
  summary: GrammarV2Summary;
}

function summarize(result: GrammarCheckResult): GrammarV2Summary {
  const byType: Record<IssueType, number> = {
    spelling: 0,
    grammar: 0,
    punctuation: 0,
    honorific: 0,
    word_choice: 0,
  };
  for (const c of result.corrections) byType[c.error_type]++;
  return { total: result.corrections.length, byType };
}

export const grammarV2Service = {
  async analyze(
    dto: GrammarCheckDto,
    requestId = 'unknown',
    tokenTracking?: { uid: string; reservationId: string; dateKey: string; estimatedTokens: number },
    voter?: string,
  ): Promise<GrammarV2Result> {
    const base = await grammarService.check(dto, requestId, tokenTracking, voter);
    return {
      ...base,
      engine: base.meta.provider === 'languagetool' ? 'languagetool' : 'llm+diff',
      summary: summarize(base),
    };
  },
};
