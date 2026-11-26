// Chrome's Proofreader API (Chrome 157) drops the final full stop / ? / ! from `correctedInput` on
// about 4 texts in 10. This puts it back when the input ended with one and the output lost it,
// the one-line fix a client would make, and writes llm-gemini-nano-proofreader-endfix.json.
import { readFileSync, writeFileSync } from "node:fs";

const cases = Object.fromEntries(readFileSync("en.jsonl", "utf8").trim().split("\n").map(JSON.parse).map((c) => [c.id, c]));
const src = JSON.parse(readFileSync("llm-gemini-nano-proofreader.json", "utf8"));
let restored = 0;
src.results = src.results.map((r) => {
  const end = cases[r.case].input.trimEnd().match(/[.!?]$/);
  if (!end || r.text === null || /[.!?]["”)]?\s*$/.test(r.text)) return r;
  restored++;
  return { ...r, text: r.text.trimEnd() + end[0] };
});
writeFileSync("llm-gemini-nano-proofreader-endfix.json", JSON.stringify(src));
console.log(`final punctuation restored in ${restored} of ${src.results.length} answers`);
