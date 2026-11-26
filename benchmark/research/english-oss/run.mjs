// Runs Harper (harper.js, in-process WASM) and a local LanguageTool 6.6 server over the benchmark's
// English grammar cases and writes each engine's corrected text (first suggestion of every
// non-overlapping match applied) plus timing.
import { readFileSync, writeFileSync } from "node:fs";
import { LocalLinter, Dialect } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";

const cases = readFileSync(process.argv[2], "utf8").trim().split("\n").map((l) => JSON.parse(l));
const out = [];

// ---- Harper
const t0 = performance.now();
const DIALECT = process.env.DIALECT ?? "American";
const LT_LANG = process.env.LT_LANG ?? "en-US";
const PROPER = process.env.PROPER === "1";
const harper = new LocalLinter({ binary: binaryInlined, dialect: Dialect[DIALECT] });

/** A capitalised word in mid-sentence is most likely a name (Tenzin, Losar, Dharamsala): not a typo. */
function looksLikeName(text, start, end) {
  const w = text.slice(start, end);
  if (!/^\p{Lu}/u.test(w)) return false;
  const before = text.slice(0, start).trimEnd();
  return before.length > 0 && !/[.!?:"“]$/.test(before);
}
await harper.setup();
const harperSetupMs = performance.now() - t0;
await harper.lint("Warm up the linter."); // first call compiles the rules

// ---- LanguageTool (local server)
async function lt(text) {
  const res = await fetch("http://localhost:8081/v2/check", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ text, language: LT_LANG }).toString(),
  });
  return (await res.json()).matches;
}
await lt("Warm up the server.");

/** Applies replacements given as UTF-16 [start, end) back to front, skipping overlaps. */
function applyEdits(text, edits) {
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let s = text;
  let limit = Infinity;
  for (const e of edits) {
    if (e.end > limit) continue;
    s = s.slice(0, e.start) + e.replacement + s.slice(e.end);
    limit = e.start;
  }
  return s;
}

/** Code-point offsets (Harper) → UTF-16 offsets. */
function cpToUtf16(text, cp) {
  let i = 0;
  let n = 0;
  for (const ch of text) {
    if (n === cp) return i;
    i += ch.length;
    n++;
  }
  return i;
}

let harperMs = 0;
let ltMs = 0;
for (const c of cases) {
  const text = c.input;

  let t = performance.now();
  const lints = await harper.lint(text);
  const hEdits = [];
  const hKinds = [];
  for (const l of lints) {
    const sug = l.suggestions()[0];
    const sp = l.span();
    const start = cpToUtf16(text, sp.start);
    const end = cpToUtf16(text, sp.end);
    if (PROPER && l.lint_kind() === "Spelling" && looksLikeName(text, start, end)) continue;
    hKinds.push(l.lint_kind());
    if (!sug) continue;
    const kind = sug.kind();
    const rep = sug.get_replacement_text();
    if (kind === 0) hEdits.push({ start, end, replacement: rep });
    else if (kind === 1) hEdits.push({ start, end, replacement: "" });
    else hEdits.push({ start: end, end, replacement: rep });
  }
  const harperOut = applyEdits(text, hEdits);
  harperMs += performance.now() - t;

  t = performance.now();
  const matches = (await lt(text)).filter((m) => !(PROPER && m.rule.id.startsWith("MORFOLOGIK") && looksLikeName(text, m.offset, m.offset + m.length)));
  const lEdits = matches.filter((m) => m.replacements.length).map((m) => ({ start: m.offset, end: m.offset + m.length, replacement: m.replacements[0].value }));
  const ltOut = applyEdits(text, lEdits);
  ltMs += performance.now() - t;

  out.push({
    case: c.id,
    harper: harperOut,
    harper_lints: hKinds.length,
    harper_kinds: hKinds,
    languagetool: ltOut,
    lt_matches: matches.length,
    lt_rules: matches.map((m) => m.rule.id),
  });
}

writeFileSync(process.argv[3], JSON.stringify({ harperSetupMs, harperMsPerCase: harperMs / cases.length, ltMsPerCase: ltMs / cases.length, results: out }, null, 1));
console.log(`harper setup ${harperSetupMs.toFixed(0)} ms; per case harper ${(harperMs / cases.length).toFixed(1)} ms, languagetool ${(ltMs / cases.length).toFixed(1)} ms`);
