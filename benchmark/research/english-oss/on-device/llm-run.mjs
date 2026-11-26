// Runs a local small model (llama-server, OpenAI-compatible API on :8090) over the English grammar
// cases with the production grammar prompt, and records the corrected text and timing.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";

const [, , name, outFile] = process.argv;
const cases = readFileSync("en.jsonl", "utf8").trim().split("\n").map(JSON.parse);
const src = execSync("git -C \"" + process.env.REPO + "\" show origin/main:backend/src/modules/grammar/grammar.prompt.ts", { encoding: "utf8" });
const prodSystem = src.match(/GRAMMAR_SYSTEM_PROMPT = `([\s\S]*?)`;/)[1].replaceAll("{{", "{").replaceAll("}}", "}");
// SYSTEM_FILE: another system prompt (e.g. nano-minimal-prompt.txt). PORT: llama-server port. LIMIT: only the first N cases (speed samples).
const system = process.env.SYSTEM_FILE ? readFileSync(process.env.SYSTEM_FILE, "utf8") : prodSystem;
const PORT = process.env.PORT ?? "8090";
const LIMIT = Number(process.env.LIMIT ?? Infinity);

const results = existsSync(outFile) ? JSON.parse(readFileSync(outFile, "utf8")) : { results: [] };
const done = new Set(results.results.map((r) => r.case));
let totalMs = 0, totalTok = 0, n = 0;
for (const c of cases.slice(0, LIMIT)) {
  if (done.has(c.id)) continue;
  const t = performance.now();
  let res;
  try {
  res = await fetch(`http://127.0.0.1:${PORT}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "system", content: system }, { role: "user", content: `Check and correct this text:\n${c.input}` }],
      temperature: 0,
      max_tokens: 600,
      chat_template_kwargs: { enable_thinking: false },
      // Constrain the answer to {"fixed_text": string}, as the Prompt API run did (JSON_SCHEMA=0 turns it off).
      ...(process.env.JSON_SCHEMA === "0" ? {} : { response_format: { type: "json_schema", json_schema: { name: "fix", schema: { type: "object", properties: { fixed_text: { type: "string" } }, required: ["fixed_text"] } } } }),
    }),
    signal: AbortSignal.timeout(60_000),
  });
  } catch (e) {
    results.results.push({ case: c.id, text: null, raw: `request failed: ${e.message}`, ms: performance.now() - t });
    continue;
  }
  const j = await res.json();
  const ms = performance.now() - t;
  const raw = (j.choices?.[0]?.message?.content ?? "").trim();
  let fixed = null;
  try {
    fixed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, "")).fixed_text ?? null;
  } catch {
    const m = raw.match(/"fixed_text"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (m) { try { fixed = JSON.parse(`"${m[1]}"`); } catch { fixed = null; } }
  }
  results.results.push({ case: c.id, text: typeof fixed === "string" ? fixed : null, raw: fixed ? undefined : raw.slice(0, 300), ms, tokens: j.usage?.completion_tokens });
  totalMs += ms; totalTok += j.usage?.completion_tokens ?? 0; n++;
  if (n % 25 === 0) { writeFileSync(outFile, JSON.stringify(results)); console.log(`${name}: ${results.results.length}/${cases.length}, ${(totalMs / n).toFixed(0)} ms per case, ${(totalTok / (totalMs / 1000)).toFixed(1)} tok/s`); }
}
results.msPerCase = results.results.reduce((a, r) => a + r.ms, 0) / results.results.length;
results.medianMs = results.results.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(results.results.length / 2)];
results.unparsed = results.results.filter((r) => r.text === null).length;
writeFileSync(outFile, JSON.stringify(results));
console.log(`${name} done: mean ${results.msPerCase.toFixed(0)} ms, median ${results.medianMs.toFixed(0)} ms, unparsed ${results.unparsed}`);
