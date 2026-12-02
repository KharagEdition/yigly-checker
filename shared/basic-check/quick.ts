// The Tibetan part of the basic check, for the phones: the Tibetan rule engine on the Tibetan stretches of a
// text, with no Harper. The mobile apps run it on the device from one JS bundle
// (tools/rules-bundle → shared/rules-bundle/yigly-rules.min.js), in QuickJS on Android and later in
// JavaScriptCore on iOS. Android also runs the English (native Harper + basic.ts basicCheckFromLints);
// this Tibetan-only check is its answer while Harper is not loaded. iOS: Tibetan only for now.
//
// It must give exactly what basicCheck (basic.ts) gives for the Tibetan runs: the fixture
// shared/rule-fixtures/tibetan-quick-check.json is generated from basicCheck with no English linter, and
// the Android tests run this bundle against it.

import { MAX_BASIC_CHARS, tibetanInMixedText, withDictionary, type BasicAnswer } from "./basic";
import { dropOverlaps, splitByScript } from "./split";

/**
 * The Tibetan rules on the Tibetan stretches of `text`, exactly as basicCheck reads them (the rules see
 * the whole text; only results inside a Tibetan stretch are kept): sure fixes (`corrections`) and
 * unsure places (`possibleIssues`), offsets in UTF-16 units of `text`. English is not read.
 * `words` (the user's personal dictionary) drops what touches one of them, as basicCheck does.
 */
export function tibetanQuickCheck(text: string, words?: readonly string[]): Required<Omit<BasicAnswer, "englishSkipped">> {
  const none = { original: text, corrections: [], possibleIssues: [] };
  if (!text.trim() || text.length > MAX_BASIC_CHARS) return none;
  const runs = splitByScript(text);
  if (!runs.some((r) => r.script === "tibetan")) return none;
  const found = tibetanInMixedText(text, runs);
  return withDictionary(text, { original: text, corrections: dropOverlaps(found.corrections), possibleIssues: dropOverlaps(found.possibleIssues) }, words);
}
