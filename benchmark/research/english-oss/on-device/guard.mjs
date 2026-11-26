// The check every client would make before showing a local model's answer: refuse it when it is
// much shorter than the input (cut off or empty) or much longer (rambling). A refused answer
// counts as "no change" (the app would show nothing or fall back to the server).
// Writes guarded copies of every llm-*.json into ./guarded/.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
const cases = Object.fromEntries(readFileSync("en.jsonl", "utf8").trim().split("\n").map(JSON.parse).map((c) => [c.id, c]));
mkdirSync("guarded", { recursive: true });
const counts = [];
for (const f of readdirSync(".").filter((f) => /^llm-.*\.json$/.test(f))) {
  const j = JSON.parse(readFileSync(f, "utf8"));
  let refused = 0;
  j.results = j.results.map((r) => {
    const input = cases[r.case].input;
    const bad = typeof r.text === "string" && (r.text.trim().length < 0.7 * input.trim().length || r.text.length > 1.5 * input.length + 20);
    if (!bad) return r;
    refused++;
    return { ...r, text: null, guarded: true };
  });
  j.guarded = refused;
  writeFileSync(`guarded/${f}`, JSON.stringify(j));
  counts.push(`${f.slice(4, -5)}: ${refused}`);
}
console.log("answers refused by the length guard:", counts.join(", "));
