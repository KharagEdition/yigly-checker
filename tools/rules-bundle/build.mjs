// Builds the phones' rules bundle and its test fixture from the TypeScript (one source of truth:
// shared/basic-check/ and the backend's Tibetan engine it re-exports). Both outputs are committed.
//
//   npm ci && node build.mjs           write shared/rules-bundle/yigly-rules.min.js and
//                                      shared/rule-fixtures/tibetan-quick-check.json
//   node build.mjs --check             build both in memory and fail if the committed files differ
//                                      (CI: a rule change that skipped the phones fails here)
//
// Every build also proves the bundle right before writing anything: in a bare node:vm context (no
// host globals, like QuickJS) it must pass shared/rule-fixtures/script-split.json and give, on all
// 734 reviewed Tibetan benchmark texts and the mixed-script cases below, exactly what the extension's
// basicCheck gives for Tibetan. It must also pass every case of shared/rule-fixtures/dictionary.json
// (the personal dictionary) and, with dictionary words, give what basicCheck gives with the same words,
// and every case of shared/rule-fixtures/english-rules.json (the iOS keyboard's own English rules).
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const BUNDLE = join(ROOT, "shared", "rules-bundle", "yigly-rules.min.js");
const FIXTURE = join(ROOT, "shared", "rule-fixtures", "tibetan-quick-check.json");
const ENGLISH_FIXTURE = join(ROOT, "shared", "rule-fixtures", "english-basic-check.json");
/** Every SAMPLE_EVERY-th benchmark text goes into the fixture the Android (and later iOS) tests run. */
const SAMPLE_EVERY = 5;
const check = process.argv.includes("--check");

async function bundle(entry, options) {
  const out = await build({
    entryPoints: [join(HERE, entry)],
    bundle: true,
    target: "es2020",
    legalComments: "none",
    write: false,
    logLevel: "warning",
    charset: "utf8",
    ...options,
  });
  return out.outputFiles[0].text;
}

// The bundle: one ES2020 IIFE that sets globalThis.YiglyRules, with no imports and no host APIs.
const source = await bundle("entry.ts", { format: "iife", minify: true });
// The reference: the extension's basicCheck, run here in node.
const refCode = await bundle("reference.ts", { format: "cjs", platform: "neutral" });
const refModule = { exports: {} };
new Function("module", "exports", refCode)(refModule, refModule.exports);
const reference = refModule.exports.reference;

// The texts: the reviewed Tibetan benchmark, plus mixed-script and edge cases.
const bo = readFileSync(join(ROOT, "benchmark", "data", "grammar", "bo.jsonl"), "utf8")
  .split(/\r?\n/)
  .filter(Boolean)
  .map((l) => JSON.parse(l));
const withErrors = bo.filter((c) => c.input !== c.expected);
const mixed = [
  { id: "mixed-english-around-tibetan", text: `Please read this: ${withErrors[0].input} Thanks a lot for checking it.` },
  { id: "mixed-name-inside-tibetan", text: `${withErrors[1].input} Google ${withErrors[2].input}` },
  { id: "mixed-devanagari-and-tibetan", text: `नमस्ते ${withErrors[3].input} नमस्ते` },
  { id: "mixed-emoji-and-digits", text: `🙏 2024 ${withErrors[4].input} 😊` },
  { id: "english-only", text: "She go to school every day." },
  { id: "empty", text: "" },
  { id: "spaces-only", text: "  \n " },
  { id: "two-tibetan-paragraphs", text: `${withErrors[5].input}\n\n${withErrors[6].input}` },
  { id: "too-long", text: "ཀ་".repeat(2501) },
  // A short English aside or a name inside a Tibetan sentence does not end it: the rules read the whole
  // text, so no shad is added before the aside (a per-run check wrongly added one).
  { id: "mixed-english-aside-after-tsheg", text: "ང་དཔེ་ཆ་འདི་ཀློག་གི་ཡིན་ (I read this book) ཞེས་བཤད་སོང་།" },
  { id: "mixed-english-word-inside-sentence", text: "ཁྱེད་རང་ག་པར་ཕེབས་ཀྱི་ཡིན (where) ང་ཡང་འགྲོ་གི་ཡིན" },
  { id: "mixed-name-between-sentences", text: "ཁོ་སློབ་གྲྭར་འགྲོ་གི་རེད Google ཁོ་ཡག་པོ་རེད" },
];
const all = [...bo.map((c) => ({ id: c.id, text: c.input })), ...mixed];

// Prove the fresh bundle in a bare context: the split contract, and the same answers as the reference.
const ctx = vm.createContext({});
vm.runInContext(source, ctx);
const rules = ctx.YiglyRules;
const problems = [];
const splitCases = JSON.parse(readFileSync(join(ROOT, "shared", "rule-fixtures", "script-split.json"), "utf8")).cases;
for (const c of splitCases) {
  const got = JSON.stringify(JSON.parse(rules.split(c.text)).map((r) => [r.script, r.text]));
  if (got !== JSON.stringify(c.runs)) problems.push(`split ${c.id}: ${got}`);
}
const expected = new Map();
for (const c of all) {
  const want = JSON.stringify(await reference(c.text));
  expected.set(c.id, JSON.parse(want));
  const got = rules.tibetanQuickCheck(c.text);
  if (got !== want) problems.push(`tibetanQuickCheck ${c.id} differs from basicCheck`);
}

// The personal dictionary in the bundle: every case of its contract, and basicCheck's answer with words.
const dict = JSON.parse(readFileSync(join(ROOT, "shared", "rule-fixtures", "dictionary.json"), "utf8"));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const call = (fn, ...args) => JSON.parse(rules[fn](...args));
for (const c of dict.validate) {
  const want = c.ok ? { ok: true, word: c.word, script: c.script } : { ok: false, problem: c.problem };
  if (!same(call("validateWord", c.input), want)) problems.push(`dictionary validate ${JSON.stringify(c.input)}`);
}
for (const c of dict.wordFromSpan) if (call("wordFromSpan", c.span) !== c.word) problems.push(`dictionary wordFromSpan ${c.span}`);
for (const c of dict.find) {
  const got = call("findWords", c.text, JSON.stringify(c.words)).map((m) => [m.start, m.end, m.word]);
  if (!same(got, c.matches)) problems.push(`dictionary find ${c.name}`);
}
for (const c of dict.filter) {
  const answer = { corrections: c.corrections, ...(c.possibleIssues ? { possibleIssues: c.possibleIssues } : {}) };
  const got = call("filterAnswer", c.text, JSON.stringify(answer), JSON.stringify(c.words));
  if (!same(got.corrections, c.keepCorrections.map((i) => c.corrections[i]))) problems.push(`dictionary filter ${c.name}`);
  if (c.possibleIssues && !same(got.possibleIssues, c.keepPossible.map((i) => c.possibleIssues[i]))) problems.push(`dictionary filter ${c.name} (possible)`);
}
for (const c of dict.listOps) {
  const got = call("applyListOps", JSON.stringify(c.words), JSON.stringify({ add: c.add, remove: c.remove }), c.max);
  if (!same(got.words, c.result) || !same(got.rejected.map((r) => [r.word, r.problem]), c.rejected)) problems.push(`dictionary list ${c.name}`);
}
for (const c of dict.dismissals) {
  let state = rules.emptyDismissals();
  for (const [op, word, textKey, now] of c.steps) {
    state = op === "dismiss" ? rules.noteDismissal(state, word, textKey, now) : rules.answerOffer(state, word, op, now);
  }
  for (const [word, want] of Object.entries(c.offer)) if (call("shouldOffer", state, word) !== want) problems.push(`dictionary dismissals ${c.name}: ${word}`);
}
if (!same(call("wordsInText", "momo and Samye, then momo.", JSON.stringify(["Samye", "momo", "Lhasa"]), 1), ["momo"])) problems.push("dictionary wordsInText");
// The iOS keyboard's own English rules (english-rules.ts; iOS only, the other apps keep Harper): every
// case of their hand-written contract, each fix's `original` the exact span of the text.
const englishRulesCases = JSON.parse(readFileSync(join(ROOT, "shared", "rule-fixtures", "english-rules.json"), "utf8")).cases;
for (const c of englishRulesCases) {
  const got = call("englishRules", c.text);
  const fixes = got.corrections.map((f) => ({ rule: f.rule_id, start: f.start_index, end: f.end_index, original: f.original, replacement: f.replacement }));
  if (got.original !== c.text || !same(fixes, c.fixes)) problems.push(`englishRules ${c.id}: ${JSON.stringify(fixes)}`);
  if (got.corrections.some((f) => c.text.slice(f.start_index, f.end_index) !== f.original)) problems.push(`englishRules ${c.id}: an original is not its span`);
}
// The bundle's functions: each one is a contract the phones call by name, so adding or removing one is
// deliberate (and englishRules is iOS only: Android's TibetanRules.kt and HarperParity never call it).
const BUNDLE_API = [
  "split", "tibetanQuickCheck", "harperPlan", "basicCheckFromLints", "himalayanWords", "harperWordsFor",
  "filterAnswer", "findWords", "wordsInText", "validateWord", "wordFromSpan", "applyListOps",
  "emptyDismissals", "noteDismissal", "shouldOffer", "answerOffer", "englishRules",
];
if (!same(Object.keys(rules).sort(), [...BUNDLE_API].sort())) problems.push(`the bundle's functions changed: ${Object.keys(rules).join(", ")}`);
// tibetanQuickCheck with words gives basicCheck's answer with the same words. The words: each
// syllable of the text's first fix (what a user would add after dismissing it), and an English word
// that is in no Tibetan text. Checked on every text; the fixes it drops must be many.
let droppedByWords = 0;
for (const c of all) {
  const before = expected.get(c.id);
  const first = before.corrections[0];
  const span = first ? c.text.slice(first.start_index, first.end_index) : "";
  const list = [...new Set(span.split(/[་།\s]+/).map((s) => call("wordFromSpan", s)).filter(Boolean)), "Samye"];
  const want = JSON.stringify(await reference(c.text, list));
  if (rules.tibetanQuickCheck(c.text, JSON.stringify(list)) !== want) problems.push(`tibetanQuickCheck ${c.id} with words differs from basicCheck`);
  droppedByWords += before.corrections.length - JSON.parse(want).corrections.length;
  if (rules.tibetanQuickCheck(c.text, "[]") !== JSON.stringify(before)) problems.push(`tibetanQuickCheck ${c.id} with no words changed`);
}
if (droppedByWords < 100) problems.push(`dictionary words dropped only ${droppedByWords} fixes on the benchmark: the filter is not reached`);

// The English check with the real Harper (harper.js 3.2.0, British, the Himalayan list and the case's
// dictionary words imported, as every client sets it up): basicCheck's answer and Harper's raw lints
// for each input go into english-basic-check.json, and the bundle's basicCheckFromLints must give that
// answer from those lints. Android runs native harper-core on the same texts and must match both.
const harperJs = await import("harper.js");
const { binaryInlined } = await import("harper.js/binaryInlined");
const harper = new harperJs.LocalLinter({ binary: binaryInlined, dialect: harperJs.Dialect.British });
await harper.setup();
const himalayan = refModule.exports.himalayanWords();
if (!same(call("himalayanWords"), himalayan)) problems.push("himalayanWords differs from words.ts");
const englishCases = JSON.parse(readFileSync(join(HERE, "english-cases.json"), "utf8")).cases;
const englishOut = [];
let importedFor = null;
for (const c of englishCases) {
  const key = JSON.stringify(c.words ?? []);
  if (key !== importedFor) {
    // What harper-words.ts importDictionaryWords leaves Harper with: the Himalayan list and the words.
    await harper.clearWords();
    await harper.importWords([...himalayan, ...refModule.exports.harperWordsFor(c.words ?? [])]);
    importedFor = key;
  }
  const ref = await refModule.exports.englishReference(harper, c.text, c.words);
  if (!same(call("harperPlan", c.text).inputs, ref.inputs)) problems.push(`harperPlan ${c.id} differs`);
  if (c.words && !same(call("harperWordsFor", JSON.stringify(c.words)), refModule.exports.harperWordsFor(c.words))) problems.push(`harperWordsFor ${c.id} differs`);
  const got = rules.basicCheckFromLints(c.text, JSON.stringify(ref.lints), ...(c.words ? [JSON.stringify(c.words)] : []));
  if (got !== JSON.stringify(ref.answer)) problems.push(`basicCheckFromLints ${c.id} differs from basicCheck`);
  englishOut.push({ id: c.id, text: c.text, ...(c.words ? { words: c.words } : {}), inputs: ref.inputs, lints: ref.lints, answer: ref.answer });
}
const findings = englishOut.reduce((n, c) => n + c.answer.corrections.length + (c.answer.possibleIssues?.length ?? 0), 0);
if (findings < 40) problems.push(`the English cases give only ${findings} fixes and possible issues: Harper is not reached`);
const englishFixtureText =
  JSON.stringify(
    {
      about:
        "Generated by tools/rules-bundle/build.mjs from english-cases.json: do not edit. The English basic check every client must give. `inputs`: what Harper lints (harperPlan); `lints`: what harper.js 3.2.0 (British, plain text, the Himalayan word list and `words` imported) answers for each input, spans in UTF-16 units; `answer`: the extension's basicCheck (basic.ts), which is basicCheckFromLints on those lints. Android lints with native harper-core 3.2.0 and must give the same lints and answer (HarperParityTest).",
      harperJs: "3.2.0",
      cases: englishOut,
    },
    null,
    1,
  ) + "\n";

if (problems.length) {
  console.error(`The bundle does not match the TypeScript (${problems.length}):\n  ${problems.slice(0, 20).join("\n  ")}`);
  process.exit(1);
}

// The fixture: a sample of the benchmark plus every mixed case, with the reference's answers.
const sample = [...bo.filter((_, i) => i % SAMPLE_EVERY === 0).map((c) => ({ id: c.id, text: c.input })), ...mixed];
const fixture = {
  about:
    "Generated by tools/rules-bundle/build.mjs: do not edit. What tibetanQuickCheck (shared/basic-check/quick.ts, in shared/rules-bundle/yigly-rules.min.js) must answer: the Tibetan rules on the Tibetan runs only, offsets in UTF-16 units of `text`. Expected answers come from the extension's basicCheck (basic.ts) with no English linter. A sample of benchmark/data/grammar/bo.jsonl plus mixed-script cases.",
  cases: sample.map((c) => ({ id: c.id, text: c.text, ...expected.get(c.id) })).map(({ original, ...rest }) => rest),
};
const fixtureText = JSON.stringify(fixture, null, 1) + "\n";

const outputs = [
  [BUNDLE, source],
  [FIXTURE, fixtureText],
  [ENGLISH_FIXTURE, englishFixtureText],
];
const rel = (p) => p.slice(ROOT.length + 1).replace(/\\/g, "/");
if (check) {
  const stale = outputs.filter(([path, text]) => {
    try {
      return readFileSync(path, "utf8") !== text;
    } catch {
      return true;
    }
  });
  if (stale.length) {
    console.error(
      `::error title=Rules bundle out of date::${stale.map(([p]) => rel(p)).join(", ")} no longer match the TypeScript rules. ` +
        "Why: the phones run this committed bundle, so a rule change would silently skip them. " +
        "How to fix: cd tools/rules-bundle && npm ci && node build.mjs, then commit both files.",
    );
    process.exit(1);
  }
  console.log(
    `rules bundle up to date (${source.length} bytes; ${all.length} texts match basicCheck, with and without dictionary words (${droppedByWords} fixes dropped); ${splitCases.length} split cases, the dictionary contract and ${englishRulesCases.length} iOS English rule cases pass)`,
  );
} else {
  for (const [path, text] of outputs) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  console.log(JSON.stringify({ bundle: rel(BUNDLE), bytes: Buffer.byteLength(source), fixture: rel(FIXTURE), fixtureCases: fixture.cases.length, verifiedTexts: all.length }));
}
