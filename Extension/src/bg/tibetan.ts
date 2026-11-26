// The basic check for Tibetan: the backend's Tibetan rule engine, run inside the extension's service
// worker. No network call, no account, no words from the plan: plain string logic on the text.
//
// One source of truth: tibetan-engine.js re-exports the backend's own files (backend/src/utils/), which
// the bundler compiles into the extension. Nothing is copied, so a rule fixed in the backend is fixed
// here on the next extension build. Those files import no package and no server code (a unit test
// checks), so nothing else comes along.
//
// The answer is built the way grammar.service.ts builds its rule part, with the model left out: the
// engine's sure fixes become `corrections`, and its flags become `possibleIssues` on the user's text
// (with the engine's own flagsForOriginal).

import type { Correction, PossibleIssue } from "../core/api-types";
// The engine's issue types can outgrow the extension's (the backend added `clarity`, used only by the
// English clarity mode): issueTypeFromErrorType shows any type the extension does not know as grammar.
import { issueTypeFromErrorType } from "../core/issue";
import { computeCorrections, detectRuleFindings, flagsForOriginal, isTibetan, runTibetanRules, type RuleFinding } from "./tibetan-engine";

export { isTibetan };

/** What the session reads from a basic check (the shape of a /v1/grammar/check-v2 answer). */
export interface TibetanAnswer {
  original: string;
  corrections: Partial<Correction>[];
  possibleIssues: Partial<PossibleIssue>[];
}

/** Sure fixes carry this confidence: lower than a full check's, as Harper's basic fixes do (0.8). */
const RULE_CONFIDENCE = 0.8;

/** More passes than the engine makes (it makes 4); the result is checked against the engine's text. */
const MAX_REPLAY_PASSES = 8;

/** One sure fix on the user's text: [start, end) of `text`, replaced by `replacement`. */
interface Edit {
  start: number;
  end: number;
  replacement: string;
  findings: RuleFinding[];
}

/**
 * The engine's sure fixes as edits on the ORIGINAL text, one per finding (merged only where a later
 * pass changed the output of an earlier one). This replays the engine's passes with its own
 * detectRuleFindings, and is used only when it reaches exactly the engine's text (`fixed`); null
 * otherwise. Why not the word diff the server uses: it gives up above a size (word-diff.ts MAX_CELLS)
 * and returns one change over the whole text, which is no use as an underline.
 */
export function editsOnOriginal(text: string, fixed: string): Edit[] | null {
  let cur = text;
  let edits: Edit[] = [];
  for (let pass = 0; pass < MAX_REPLAY_PASSES && cur !== fixed; pass++) {
    const autos = detectRuleFindings(cur).filter((f) => f.action === "auto");
    if (!autos.length) break;
    // Back to front, as the engine applies them: offsets to the left stay valid in `cur`.
    for (const f of [...autos].sort((a, b) => b.start - a.start)) {
      edits = addEdit(edits, cur, f);
      cur = cur.slice(0, f.start) + f.replacement + cur.slice(f.end);
    }
  }
  if (cur !== fixed) return null;
  return reachesFixed(
    text,
    edits.filter((e) => text.slice(e.start, e.end) !== e.replacement),
    fixed,
  );
}

/**
 * `edits` when applying them to `text` gives exactly `fixed`, null otherwise. The replay reaching
 * `fixed` says the engine's passes were followed; this says the mapping back onto the user's text
 * was right too, so Accept all can never give a text the engine did not give.
 */
export function reachesFixed<E extends { start: number; end: number; replacement: string }>(text: string, edits: E[], fixed: string): E[] | null {
  let out = "";
  let at = 0;
  for (const e of edits) {
    if (e.start < at || e.end < e.start || e.end > text.length) return null; // unsorted or overlapping
    out += text.slice(at, e.start) + e.replacement;
    at = e.end;
  }
  return out + text.slice(at) === fixed ? edits : null;
}

/**
 * `edits` (on the original text, sorted) plus finding `f` (on `cur`, the text with `edits` applied).
 * A finding that overlaps an earlier edit's new words is merged with it; any other maps back by the
 * length change of the edits before it.
 */
function addEdit(edits: Edit[], cur: string, f: RuleFinding): Edit[] {
  // Where each edit's new words sit in `cur`, and the length change up to and after it.
  let delta = 0;
  const placed = edits.map((e) => {
    const before = delta;
    delta += e.replacement.length - (e.end - e.start);
    return { e, cs: e.start + before, ce: e.start + before + e.replacement.length, before, after: delta };
  });
  const hit = placed.filter((p) => (f.start < p.ce && p.cs < f.end) || (f.start === f.end && p.cs < f.start && f.start < p.ce));
  if (!hit.length) {
    const prior = placed.filter((p) => p.ce <= f.start);
    const shift = prior.length ? prior[prior.length - 1]!.after : 0;
    return [...edits, { start: f.start - shift, end: f.end - shift, replacement: f.replacement, findings: [f] }].sort((x, y) => x.start - y.start);
  }
  const first = hit[0]!;
  const last = hit[hit.length - 1]!;
  const cs = Math.min(f.start, first.cs);
  const ce = Math.max(f.end, last.ce);
  const merged: Edit = {
    start: f.start < first.cs ? f.start - first.before : first.e.start,
    end: f.end > last.ce ? f.end - last.after : last.e.end,
    replacement: cur.slice(cs, f.start) + f.replacement + cur.slice(f.end, ce),
    findings: [...hit.flatMap((p) => p.e.findings), f],
  };
  const gone = new Set(hit.map((p) => p.e));
  return [...edits.filter((e) => !gone.has(e)), merged].sort((x, y) => x.start - y.start);
}

/** Where a Tibetan syllable ends: tsheg, shad and the other marks U+0F0B..U+0F14, or white space. */
const SYLLABLE_END = /[\s\u0F0B-\u0F14]/;

const isEnd = (text: string, i: number) => SYLLABLE_END.test(text[i]!);

/**
 * The fixes with every insertion (start === end, such as PUNCT-NEW-01 adding a shad at the end)
 * turned into a change of the syllable before it, or of the first syllable when it is at the start:
 * `རེད` → `རེད།`, as toCorrections in basic.ts does for Harper's insert-after. A fix with no words
 * has no underline on the page (the adapters skip empty ranges) and cannot be found again after the
 * user types (anchor has no words to look for), so Accept all would put it in the wrong place.
 * A widened fix that now overlaps another is merged with it. `fixes` must not overlap.
 */
export function widenInsertions(text: string, fixes: Correction[]): Correction[] {
  const ranges = fixes.map((c) => {
    let start = c.start_index;
    let end = c.end_index;
    if (start === end && text.length > 0) {
      if (start > 0) {
        // Back over the syllable; right after a tsheg or space, take that mark and the syllable before it.
        if (isEnd(text, start - 1)) start--;
        while (start > 0 && !isEnd(text, start - 1)) start--;
      } else {
        if (isEnd(text, end)) end++;
        while (end < text.length && !isEnd(text, end)) end++;
      }
    }
    return { start, end, parts: [c] };
  });
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: typeof ranges = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r.start < last.end) {
      last.end = Math.max(last.end, r.end);
      last.parts.push(...r.parts);
    } else merged.push(r);
  }
  return merged.map(({ start, end, parts }) => {
    if (parts.length === 1 && parts[0]!.start_index === start && parts[0]!.end_index === end) return parts[0]!;
    // The fixes' own edits, applied inside the widened range (an insertion before a change at the same place).
    const inner = [...parts].sort((a, b) => a.start_index - b.start_index || a.end_index - b.end_index);
    let replacement = "";
    let at = start;
    for (const p of inner) {
      replacement += text.slice(at, p.start_index) + p.replacement;
      at = p.end_index;
    }
    replacement += text.slice(at, end);
    return {
      error_type: parts[0]!.error_type,
      original: text.slice(start, end),
      replacement,
      start_index: start,
      end_index: end,
      explanation: [...new Set(parts.map((p) => p.explanation))].join(" "),
      confidence: RULE_CONFIDENCE,
    };
  });
}

/**
 * Runs every Tibetan rule on `text`. Offsets index `text` (UTF-16). An empty answer when the text is
 * not mostly Tibetan (the same test the server uses to pick its Tibetan path).
 */
export function tibetanBasicCheck(text: string): TibetanAnswer {
  if (!isTibetan(text)) return { original: text, corrections: [], possibleIssues: [] };
  return tibetanRulesOn(text);
}

/**
 * Runs every Tibetan rule on `text`, however little of it is Tibetan. For mixed text (basic.ts),
 * which keeps only the results inside the Tibetan parts.
 */
export function tibetanRulesOn(text: string): TibetanAnswer {
  const ruled = runTibetanRules(text);
  const edits = editsOnOriginal(text, ruled.text);
  const sure: Correction[] = edits
    ? edits.map((e) => ({
        error_type: issueTypeFromErrorType(e.findings[0]!.type),
        original: text.slice(e.start, e.end),
        replacement: e.replacement,
        start_index: e.start,
        end_index: e.end,
        explanation: [...new Set(e.findings.map((f) => f.explanation))].join(" "),
        confidence: RULE_CONFIDENCE,
      }))
    : // The replay did not reach the engine's text: fall back to the server's own word diff.
      computeCorrections(text, ruled.text, "bo").map((c) => ({ ...c, error_type: issueTypeFromErrorType(c.error_type), confidence: RULE_CONFIDENCE }));
  const corrections: Partial<Correction>[] = widenInsertions(text, sure);
  const spans = corrections.map((c) => ({ start_index: c.start_index!, end_index: c.end_index!, replacement: c.replacement! }));
  const possibleIssues = flagsForOriginal(ruled.flags, spans, text, ruled.text).map(
    (f): Partial<PossibleIssue> => ({
      rule_id: f.ruleId,
      error_type: issueTypeFromErrorType(f.type),
      original: text.slice(f.start, f.end),
      options: f.options?.length ? f.options : f.replacement ? [f.replacement] : [],
      start_index: f.start,
      end_index: f.end,
      explanation: f.explanation,
    }),
  );
  return { original: text, corrections, possibleIssues };
}
