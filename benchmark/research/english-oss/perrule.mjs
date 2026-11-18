// Precision of each LanguageTool rule category and each Harper lint kind on our cases: a match is
// "right" when applying it alone produces an edit that is in the expected correction.
import { readFileSync, writeFileSync } from "node:fs";
import { LocalLinter, Dialect } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";

const cases = readFileSync("en.jsonl", "utf8").trim().split("\n").map(JSON.parse);
const tok = (s) => s.match(/\w+|[^\w\s]/gu) ?? [];
// Token-level LCS diff → set of "i1:i2:replacement" edits.
function edits(a, b) {
  const A = tok(a), B = tok(b);
  const n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = new Set();
  let i = 0, j = 0, si = 0, sj = 0;
  const flush = () => { if (i > si || j > sj) out.add(`${si}:${i}:${B.slice(sj, j).join(" ")}`); };
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { flush(); i++; j++; si = i; sj = j; }
    else if (j < m && (i === n || L[i][j + 1] >= L[i + 1][j])) j++;
    else i++;
  }
  flush();
  return out;
}
const looksLikeName = (text, start, end) => /^\p{Lu}/u.test(text.slice(start, end)) && text.slice(0, start).trimEnd().length > 0 && !/[.!?:"“]$/.test(text.slice(0, start).trimEnd());
const cpToUtf16 = (text, cp) => { let i = 0, n = 0; for (const ch of text) { if (n === cp) return i; i += ch.length; n++; } return i; };

const harper = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
await harper.setup();
const stats = {};
const SAFE_LT = new Set(["GRAMMAR", "CONFUSED_WORDS", "MISC", "COLLOCATIONS", "TYPOS", "CASING", "NONSTANDARD_PHRASES"]);
const SAFE_H = new Set(["Grammar", "Miscellaneous", "Redundancy", "Usage", "BoundaryError"]);
const safeOut = [];
function apply(text, eds) { eds.sort((a, b) => b.start - a.start); let s = text, lim = Infinity; for (const e of eds) { if (e.end > lim) continue; s = s.slice(0, e.start) + e.rep + s.slice(e.end); lim = e.start; } return s; }
const bump = (k, ok) => { stats[k] ??= [0, 0]; stats[k][ok ? 0 : 1]++; };

for (const c of cases) {
  const text = c.input;
  const gold = edits(text, c.expected);
  const judge = (start, end, rep) => {
    const e = edits(text, text.slice(0, start) + rep + text.slice(end));
    return e.size > 0 && [...e].every((x) => gold.has(x));
  };
  const res = await fetch("http://localhost:8081/v2/check", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ text, language: "en-GB" }).toString() });
  const ltSafe = [], hSafe = [];
  for (const m of (await res.json()).matches) {
    if (!m.replacements.length) continue;
    if (SAFE_LT.has(m.rule.category.id) && !m.rule.id.startsWith("MORFOLOGIK")) ltSafe.push({ start: m.offset, end: m.offset + m.length, rep: m.replacements[0].value });
    if (m.rule.id.startsWith("MORFOLOGIK") && looksLikeName(text, m.offset, m.offset + m.length)) continue;
    const cat = `LT ${m.rule.category.id}${m.rule.id.startsWith("MORFOLOGIK") ? " (spelling)" : ""}`;
    bump(cat, judge(m.offset, m.offset + m.length, m.replacements[0].value));
  }
  for (const l of await harper.lint(text)) {
    const s = l.suggestions()[0];
    if (!s) continue;
    const sp = l.span();
    const start = cpToUtf16(text, sp.start), end = cpToUtf16(text, sp.end);
    if (l.lint_kind() === "Spelling" && looksLikeName(text, start, end)) continue;
    const k = s.kind();
    if (SAFE_H.has(l.lint_kind())) hSafe.push(k === 0 ? { start, end, rep: s.get_replacement_text() } : k === 1 ? { start, end, rep: "" } : { start: end, end, rep: s.get_replacement_text() });
    const ok = k === 0 ? judge(start, end, s.get_replacement_text()) : k === 1 ? judge(start, end, "") : judge(end, end, s.get_replacement_text());
    bump(`Harper ${l.lint_kind()}`, ok);
  }
  safeOut.push({ case: c.id, harper: apply(text, hSafe), harper_lints: hSafe.length, languagetool: apply(text, ltSafe), lt_matches: ltSafe.length, both: apply(text, [...ltSafe, ...hSafe]) });
}
writeFileSync("safe-results.json", JSON.stringify({ results: safeOut }));
const rows = Object.entries(stats).map(([k, [ok, bad]]) => ({ k, n: ok + bad, p: Math.round((100 * ok) / (ok + bad)) })).sort((a, b) => b.n - a.n);
for (const r of rows) console.log(`${r.k.padEnd(40)} n=${String(r.n).padStart(4)}  right ${String(r.p).padStart(3)}%`);
writeFileSync("perrule.json", JSON.stringify(rows, null, 1));
