// The Tibetan part of the basic check, for the phones: the Tibetan rule engine on the Tibetan runs of a
// text, with no Harper. The mobile apps run it on the device from one JS bundle
// (tools/rules-bundle → shared/rules-bundle/yigly-rules.min.js), in QuickJS on Android and later in
// JavaScriptCore on iOS. English stays on the server there for now (docs/ai-models/MOBILE-RULES-SPIKE.md).
//
// It must give exactly what basicCheck (basic.ts) gives for the Tibetan runs: the fixture
// shared/rule-fixtures/tibetan-quick-check.json is generated from basicCheck with no English linter, and
// the Android tests run this bundle against it.

import { MAX_BASIC_CHARS, type BasicAnswer } from "./basic";
import type { Correction, PossibleIssue } from "./types";
import { dropOverlaps, shiftToText, splitByScript } from "./split";
import { tibetanBasicCheck } from "./tibetan";

/**
 * The Tibetan rules on every Tibetan run of `text`: sure fixes (`corrections`) and unsure places
 * (`possibleIssues`), offsets in UTF-16 units of `text`. Latin runs and other scripts are not read.
 */
export function tibetanQuickCheck(text: string): Required<BasicAnswer> {
  if (!text.trim() || text.length > MAX_BASIC_CHARS) return { original: text, corrections: [], possibleIssues: [] };
  const corrections: Partial<Correction>[] = [];
  const possibleIssues: Partial<PossibleIssue>[] = [];
  for (const run of splitByScript(text)) {
    if (run.script !== "tibetan") continue;
    const found = tibetanBasicCheck(run.text);
    corrections.push(...shiftToText(found.corrections, run.start));
    possibleIssues.push(...shiftToText(found.possibleIssues, run.start));
  }
  return { original: text, corrections: dropOverlaps(corrections), possibleIssues: dropOverlaps(possibleIssues) };
}
