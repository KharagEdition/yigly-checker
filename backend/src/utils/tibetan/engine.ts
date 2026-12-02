/**
 * The Tibetan rule engine: runs every rule on a text, applies the safe fixes and returns the possible issues.
 *
 * It runs on the model's corrected text (grammar.service) as a safety net, and can run on the user's text
 * before the model. No model call, no network: plain string logic.
 */
import { buildContext } from './rules/context';
import { ALL_RULES } from './rules';
import type { RuleFinding, RuleGroup } from './rules/types';

export interface EngineResult {
  /** The text with every safe (auto) fix applied. */
  text: string;
  /** The fixes that were applied (spans refer to the text of the pass they were found in). */
  applied: RuleFinding[];
  /** Possible issues in the RETURNED text (spans index `text`). Nothing was changed for these. */
  flags: RuleFinding[];
}

export interface EngineOptions {
  /** Only these rule groups (default: all). */
  groups?: ReadonlyArray<RuleGroup>;
}

/** A fix can make another rule apply (a tsheg added, then a particle agrees), so run a few passes. */
const MAX_PASSES = 4;

const overlaps = (a: RuleFinding, b: RuleFinding): boolean =>
  (a.start < b.end && b.start < a.end) || (a.start === a.end && b.start <= a.start && a.start <= b.end) || (b.start === b.end && a.start <= b.start && b.start <= a.end);

let lastText: string | null = null;
let lastFindings: RuleFinding[] = [];

/** All findings of one pass over `text`, without overlaps (earlier rule wins), never inside a protected span. */
export function detectRuleFindings(text: string, options: EngineOptions = {}): RuleFinding[] {
  if (!text) return [];
  if (!options.groups && text === lastText) return lastFindings;
  const ctx = buildContext(text);
  const guardedSpans = ctx.syls.filter((s) => s.guarded).map((s) => [s.s, s.e] as const);
  const kept: RuleFinding[] = [];
  for (const rule of ALL_RULES) {
    if (options.groups && !options.groups.includes(rule.group)) continue;
    let found: RuleFinding[];
    try {
      found = rule.detect(ctx);
    } catch {
      continue; // a broken rule must never break a grammar check
    }
    for (const f of found) {
      if (f.start < 0 || f.end > text.length || f.start > f.end) continue;
      if (f.action === 'auto' && text.slice(f.start, f.end) === f.replacement) continue;
      // ORTH-01 only rewrites a character in its standard Unicode spelling (the text looks the same), so it also
      // runs inside Sanskrit and mantra syllables (ཧཱུྃ, ཧཌྷ), which every other rule leaves alone
      if (f.ruleId !== 'ORTH-01' && guardedSpans.some(([a, b]) => f.start < b && a < f.end)) continue;
      const clash = kept.filter((k) => overlaps(k, f));
      // A sure fix beats an earlier rule's "possible issue" on the same words (a spelling flag must not hide
      // NEW-NUM-22's ཟའ → གཟའ); otherwise the earlier rule wins.
      if (clash.length && !(f.action === 'auto' && clash.every((k) => k.action === 'flag'))) continue;
      for (const k of clash) kept.splice(kept.indexOf(k), 1);
      kept.push(f);
    }
  }
  kept.sort((a, b) => a.start - b.start);
  if (!options.groups) {
    lastText = text;
    lastFindings = kept;
  }
  return kept;
}

export function runTibetanRules(text: string, options: EngineOptions = {}): EngineResult {
  const applied: RuleFinding[] = [];
  let out = text;
  let findings = detectRuleFindings(out, options);
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const autos = findings.filter((f) => f.action === 'auto');
    if (!autos.length) break;
    for (const f of [...autos].sort((a, b) => b.start - a.start)) out = out.slice(0, f.start) + f.replacement + out.slice(f.end);
    applied.push(...autos);
    findings = detectRuleFindings(out, options);
  }
  return { text: out, applied, flags: findings.filter((f) => f.action === 'flag') };
}

/** One correction as the API returns it (only the fields needed to map offsets). */
interface AppliedEdit {
  start_index: number;
  end_index: number;
  replacement: string;
}

/**
 * Flags are found in the corrected text; the client shows them on the ORIGINAL text. Shift each flag back
 * by the length changes of the corrections before it, and drop a flag that touches a correction (the user
 * deals with that correction first; the flag comes back on the next check if it still applies).
 * `original` and `fixed` are the two texts; a flag whose words differ between them is dropped.
 */
export function flagsForOriginal(flags: RuleFinding[], corrections: ReadonlyArray<AppliedEdit>, original: string, fixed: string): RuleFinding[] {
  const edits = [...corrections].sort((a, b) => a.start_index - b.start_index);
  let delta = 0;
  const spans = edits.map((c) => {
    const fixedStart = c.start_index + delta;
    const fixedEnd = fixedStart + c.replacement.length;
    delta += c.replacement.length - (c.end_index - c.start_index);
    return { fixedStart, fixedEnd, deltaAfter: delta };
  });
  const out: RuleFinding[] = [];
  for (const f of flags) {
    const touches = spans.some((s) => (f.start < s.fixedEnd && s.fixedStart < f.end) || (s.fixedStart === s.fixedEnd && f.start <= s.fixedStart && s.fixedStart <= f.end));
    if (touches) continue;
    const before = spans.filter((s) => s.fixedEnd <= f.start);
    const shift = before.length ? before[before.length - 1].deltaAfter : 0;
    const start = f.start - shift;
    const end = f.end - shift;
    // the flagged words must be the same in both texts, or the offsets cannot be trusted
    if (start < 0 || end > original.length || original.slice(start, end) !== fixed.slice(f.start, f.end)) continue;
    out.push({ ...f, start, end });
  }
  return out;
}
