/**
 * Scoring utilities for the grammar eval harness.
 *
 * Measures the deterministic diff+classification layer (computeCorrections):
 *  - detection precision/recall (did we find the right edits?),
 *  - span validity (offsets slice back to the original substring),
 *  - type accuracy (informational).
 */

import { computeCorrections } from '../../src/utils/grammar-diff';
import type { GrammarCorrection } from '../../src/types';

export interface ExpectedCorrection {
  original: string;
  replacement: string;
  type?: string;
}

export interface EvalCase {
  id: string;
  language: string;
  input: string;
  corrected: string;
  expected: ExpectedCorrection[];
}

export interface CaseScore {
  id: string;
  language: string;
  tp: number;
  fp: number;
  fn: number;
  typeMatches: number;
  typeTotal: number;
  spanValid: boolean;
  produced: GrammarCorrection[];
}

const norm = (s: string): string => s.trim().replace(/\s+/g, ' ');

/** A produced correction matches an expected one if replacement matches and
 *  (when given) original matches — both whitespace-normalized. */
function matches(p: GrammarCorrection, e: ExpectedCorrection): boolean {
  if (norm(p.replacement) !== norm(e.replacement)) return false;
  if (e.original !== undefined && norm(p.original) !== norm(e.original)) return false;
  return true;
}

export function scoreCase(c: EvalCase): CaseScore {
  const produced = computeCorrections(c.input, c.corrected, c.language);

  // Span validity invariant.
  const spanValid = produced.every(
    (p) => c.input.slice(p.start_index, p.end_index) === p.original,
  );

  // Greedy one-to-one matching.
  const usedProduced = new Set<number>();
  let tp = 0;
  let typeMatches = 0;
  let typeTotal = 0;

  for (const e of c.expected) {
    const idx = produced.findIndex((p, i) => !usedProduced.has(i) && matches(p, e));
    if (idx >= 0) {
      usedProduced.add(idx);
      tp++;
      if (e.type) {
        typeTotal++;
        if (produced[idx].error_type === e.type) typeMatches++;
      }
    }
  }

  const fn = c.expected.length - tp;
  const fp = produced.length - usedProduced.size;

  return {
    id: c.id,
    language: c.language,
    tp,
    fp,
    fn,
    typeMatches,
    typeTotal,
    spanValid,
    produced,
  };
}

export interface Aggregate {
  precision: number;
  recall: number;
  f1: number;
  typeAccuracy: number;
  allSpansValid: boolean;
}

export function aggregate(scores: CaseScore[]): Aggregate {
  const tp = scores.reduce((s, c) => s + c.tp, 0);
  const fp = scores.reduce((s, c) => s + c.fp, 0);
  const fn = scores.reduce((s, c) => s + c.fn, 0);
  const typeMatches = scores.reduce((s, c) => s + c.typeMatches, 0);
  const typeTotal = scores.reduce((s, c) => s + c.typeTotal, 0);

  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

  return {
    precision,
    recall,
    f1,
    typeAccuracy: typeTotal === 0 ? 1 : typeMatches / typeTotal,
    allSpansValid: scores.every((c) => c.spanValid),
  };
}
