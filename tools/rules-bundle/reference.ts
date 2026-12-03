// The reference the phones' bundle is tested against: the extension's own basicCheck (basic.ts) with
// an English linter that finds nothing, so only the Tibetan rules answer. build.mjs runs it in node to
// write shared/rule-fixtures/tibetan-quick-check.json, and with the real Harper (englishReference) for
// shared/rule-fixtures/english-basic-check.json.
import { basicCheck, harperPlan } from "../../shared/basic-check/basic";
import type { LintLike } from "../../shared/basic-check/harper-lints";
import { harperWordsFor } from "../../shared/basic-check/harper-words";
import { himalayanWords } from "../../shared/basic-check/words";

const noEnglish = async () => ({ lint: async () => [] });

export async function reference(text: string, words?: readonly string[]) {
  const a = await basicCheck(noEnglish, text, words);
  return { original: a.original, corrections: a.corrections, possibleIssues: a.possibleIssues ?? [] };
}

/** The parts of harper.js's LocalLinter the English reference uses. */
interface HarperLike {
  lint(text: string, options: { language: "plaintext" }): Promise<LintLike[]>;
}

/**
 * The English reference: the extension's basicCheck with the real Harper (harper.js, set up by build.mjs
 * as every client sets it up), and the raw lints Harper gave for each input of harperPlan(text), as a
 * phone sends them to the bundle's basicCheckFromLints. build.mjs writes both into
 * shared/rule-fixtures/english-basic-check.json.
 */
export async function englishReference(harper: HarperLike, text: string, words?: readonly string[]) {
  const linter = async () => ({ lint: (t: string) => harper.lint(t, { language: "plaintext" }) });
  const answer = await basicCheck(linter, text, words);
  const { inputs } = harperPlan(text);
  const lints = [];
  for (const input of inputs) {
    lints.push(
      (await harper.lint(input, { language: "plaintext" })).map((l) => ({
        kind: l.lint_kind(),
        start: l.span().start,
        end: l.span().end,
        message: l.message(),
        suggestions: l.suggestions().map((s) => ({ kind: s.kind(), text: s.get_replacement_text() })),
      })),
    );
  }
  return { inputs, lints, answer };
}

export { harperWordsFor, himalayanWords };
