/**
 * Rules vs AI (docs/analytics/ANALYTICS-PLAN.md §2 D5, §4.1 `check_results`): compares what the free
 * rules ("layer 1": the Tibetan rule engine and Harper, as in the quick check) found in the user's
 * ORIGINAL text with what the AI model changed in the same text. Pure: no I/O, no clock.
 *
 * All spans are UTF-16 offsets into the same original text (JavaScript string indexes), so a Tibetan
 * stack or an emoji counts as JavaScript counts it, on both sides.
 *
 * Matching, per rule item (a sure fix or a possible-issue flag):
 * - no AI fix overlaps it → `rules_only` (a possible false alarm, or a miss of the AI);
 * - AI fixes overlap it and give the same text over the joined span → `both`;
 *   a flag counts `both` when one of its options gives the AI's text, or when it has no options
 *   (advice only) and the AI changed those words;
 * - AI fixes overlap it but give a different text → `differ` (same place, different fix).
 * Each AI fix that overlaps no rule item is `ai_only` (a mistake the rules missed).
 *
 * Spans overlap when they share a character; an insertion (empty span) overlaps a span it touches
 * or sits inside, and another insertion at the same point (as the Tibetan engine reads overlaps).
 */

export type FixSource = 'rules' | 'ai';
export type FixKind = 'fix' | 'flag';
export type Outcome = 'both' | 'differ' | 'rules_only' | 'ai_only';

/** One fix or flag with its span and text. Kept in memory for the safety layer; never in analytics. */
export interface CapturedFix {
  source: FixSource;
  kind: FixKind;
  /** Rule catalogue id (Tibetan, e.g. 'CASE-15'), 'harper' for English rules, null for the AI. */
  rule_id: string | null;
  error_type: string;
  start: number;
  end: number;
  original: string;
  replacement: string;
  /** Flags only: the replacements offered (may be empty). */
  options?: string[];
}

/** One line of `per_rule`: codes only, no text. */
export interface PerRuleOutcome {
  source: FixSource;
  kind: FixKind;
  rule_id: string | null;
  error_type: string;
  outcome: Outcome;
}

export interface Comparison {
  rules_count: number;
  rules_fix_count: number;
  rules_flag_count: number;
  ai_count: number;
  both_count: number;
  differ_count: number;
  rules_only_count: number;
  ai_only_count: number;
  per_rule: PerRuleOutcome[];
}

interface Span {
  start: number;
  end: number;
}

export function spansOverlap(a: Span, b: Span): boolean {
  if (a.start < b.end && b.start < a.end) return true;
  if (a.start === a.end && b.start <= a.start && a.start <= b.end) return true;
  return b.start === b.end && a.start <= b.start && b.start <= a.end;
}

/** `text[from, to)` with `edits` (non-overlapping, inside the range) applied. */
function applyWithin(text: string, from: number, to: number, edits: ReadonlyArray<Span & { replacement: string }>): string {
  let out = '';
  let at = from;
  for (const e of [...edits].sort((x, y) => x.start - y.start || x.end - y.end)) {
    if (e.start < at) continue; // overlapping edits on one side: keep the first
    out += text.slice(at, e.start) + e.replacement;
    at = e.end;
  }
  return out + text.slice(at, to);
}

function ruleOutcome(text: string, rule: CapturedFix, ai: CapturedFix[]): Outcome {
  if (ai.length === 0) return 'rules_only';
  const from = Math.min(rule.start, ...ai.map((a) => a.start));
  const to = Math.max(rule.end, ...ai.map((a) => a.end));
  const aiText = applyWithin(text, from, to, ai);
  if (rule.kind === 'flag') {
    const options = rule.options ?? (rule.replacement ? [rule.replacement] : []);
    if (options.length === 0) return 'both';
    return options.some((o) => applyWithin(text, from, to, [{ start: rule.start, end: rule.end, replacement: o }]) === aiText)
      ? 'both'
      : 'differ';
  }
  return applyWithin(text, from, to, [rule]) === aiText ? 'both' : 'differ';
}

/** Compares the rules' items with the AI's fixes on the same `text`. */
export function compareFixes(text: string, rules: CapturedFix[], ai: CapturedFix[]): Comparison {
  const per_rule: PerRuleOutcome[] = [];
  let both = 0;
  let differ = 0;
  let rulesOnly = 0;
  for (const r of rules) {
    const outcome = ruleOutcome(text, r, ai.filter((a) => spansOverlap(r, a)));
    if (outcome === 'both') both++;
    else if (outcome === 'differ') differ++;
    else rulesOnly++;
    per_rule.push({ source: 'rules', kind: r.kind, rule_id: r.rule_id, error_type: r.error_type, outcome });
  }
  let aiOnly = 0;
  for (const a of ai) {
    if (rules.some((r) => spansOverlap(r, a))) continue;
    aiOnly++;
    per_rule.push({ source: 'ai', kind: 'fix', rule_id: null, error_type: a.error_type, outcome: 'ai_only' });
  }
  return {
    rules_count: rules.length,
    rules_fix_count: rules.filter((r) => r.kind === 'fix').length,
    rules_flag_count: rules.filter((r) => r.kind === 'flag').length,
    ai_count: ai.length,
    both_count: both,
    differ_count: differ,
    rules_only_count: rulesOnly,
    ai_only_count: aiOnly,
    per_rule,
  };
}
