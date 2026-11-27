// The reference the phones' bundle is tested against: the extension's own basicCheck (basic.ts) with
// an English linter that finds nothing, so only the Tibetan rules answer. build.mjs runs it in node to
// write shared/rule-fixtures/tibetan-quick-check.json.
import { basicCheck } from "../../shared/basic-check/basic";

const noEnglish = async () => ({ lint: async () => [] });

export async function reference(text: string, words?: readonly string[]) {
  const a = await basicCheck(noEnglish, text, words);
  return { original: a.original, corrections: a.corrections, possibleIssues: a.possibleIssues ?? [] };
}
