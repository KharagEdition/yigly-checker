// Runs Chrome's built-in Gemini Nano over the English grammar cases, in a separate Chrome with its own
// profile, from an unpacked extension page (where the Prompt API is stable).
//   MODE=prompt       Prompt API (LanguageModel) with the production grammar prompt, JSON fixed_text
//   MODE=proofreader  Proofreader API (correctedInput); needs the AIProofreadingAPI feature in Chrome 157
//   SYSTEM_FILE=...   (prompt mode) a different system prompt, e.g. nano-minimal-prompt.txt
// Writes llm-<name>.json in the same shape as llm-run.mjs. Resumable.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { launch } from "./cdp2.mjs";

const [, , name, outFile] = process.argv;
const MODE = process.env.MODE ?? "prompt";
const cases = readFileSync("en.jsonl", "utf8").trim().split("\n").map(JSON.parse);
const src = execSync(`git -C "${process.env.REPO}" show origin/main:backend/src/modules/grammar/grammar.prompt.ts`, { encoding: "utf8" });
const prodSystem = src.match(/GRAMMAR_SYSTEM_PROMPT = `([\s\S]*?)`;/)[1].replaceAll("{{", "{").replaceAll("}}", "}");
// SYSTEM_FILE: try another system prompt instead of the production one.
const system = process.env.SYSTEM_FILE ? readFileSync(process.env.SYSTEM_FILE, "utf8") : prodSystem;

const results = existsSync(outFile) ? JSON.parse(readFileSync(outFile, "utf8")) : { results: [] };
const done = new Set(results.results.map((r) => r.case));
const b = await launch();

const LANG = `expectedInputs:[{type:'text',languages:['en']}], expectedOutputs:[{type:'text',languages:['en']}]`;
if (MODE === "prompt") {
  results.params = await b.evaluate(`(async () => { const p = LanguageModel.params ? await LanguageModel.params() : null; return p && { defaultTopK: p.defaultTopK, maxTopK: p.maxTopK, defaultTemperature: p.defaultTemperature, maxTemperature: p.maxTemperature }; })()`);
  // temperature 0 / topK 1 for repeatable output, as with the other models.
  await b.evaluate(`(async () => { globalThis.base = await LanguageModel.create({ ${LANG}, temperature: 0, topK: 1, initialPrompts: [{ role: 'system', content: ${JSON.stringify(system)} }] }); return 1; })()`);
} else {
  await b.evaluate(`(async () => { globalThis.pr = await Proofreader.create({ expectedInputLanguages: ['en'] }); return 1; })()`);
}
const schema = { type: "object", properties: { fixed_text: { type: "string" }, honorific_register: { type: "string" } }, required: ["fixed_text"] };

let n = 0;
for (const c of cases) {
  if (done.has(c.id)) continue;
  const t = performance.now();
  let raw = null, fixed = null, err = null;
  try {
    if (MODE === "prompt") {
      raw = await b.evaluate(`(async () => { const s = await base.clone(); try { return await s.prompt(${JSON.stringify("Check and correct this text:\n" + c.input)}, { responseConstraint: ${JSON.stringify(schema)} }); } finally { s.destroy(); } })()`, 120000);
      try { fixed = JSON.parse(raw).fixed_text ?? null; } catch { fixed = null; }
    } else {
      const r = await b.evaluate(`(async () => { const r = await pr.proofread(${JSON.stringify(c.input)}); return { t: r.correctedInput, n: r.corrections?.length ?? null }; })()`, 120000);
      fixed = r.t; raw = `corrections=${r.n}`;
    }
  } catch (e) { err = e.message.slice(0, 300); }
  const ms = performance.now() - t;
  results.results.push({ case: c.id, text: typeof fixed === "string" ? fixed : null, raw: typeof fixed === "string" && MODE === "prompt" ? undefined : (err ?? String(raw).slice(0, 300)), ms });
  if (++n % 25 === 0) { writeFileSync(outFile, JSON.stringify(results)); console.log(`${name}: ${results.results.length}/${cases.length}, last ${ms.toFixed(0)} ms`); }
}
const ok = results.results.filter((r) => r.text !== null);
results.msPerCase = ok.reduce((a, r) => a + r.ms, 0) / ok.length;
results.medianMs = ok.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(ok.length / 2)];
results.unparsed = results.results.length - ok.length;
writeFileSync(outFile, JSON.stringify(results));
console.log(`${name} done: mean ${results.msPerCase.toFixed(0)} ms, median ${results.medianMs.toFixed(0)} ms, unparsed ${results.unparsed}`);
await b.close();
