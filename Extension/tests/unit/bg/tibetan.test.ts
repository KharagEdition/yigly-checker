import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { basicCheck, type Linter } from "../../../src/bg/basic";
import { editsOnOriginal, reachesFixed, tibetanBasicCheck, widenInsertions } from "../../../src/bg/tibetan";
import { detectRuleFindings, runTibetanRules } from "../../../src/bg/tibetan-engine";
import { issueTypeFromErrorType, replaceRange } from "../../../src/core/issue";
import { CheckSession, toIssues } from "../../../src/core/session";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../../..");

/** A linter that must never be loaded: Tibetan text does not need Harper. */
function noHarper(): () => Promise<Linter> {
  return vi.fn(() => Promise.reject(new Error("Harper loaded for Tibetan text")));
}

describe("tibetanBasicCheck", () => {
  it("turns a sure fix into a correction on the user's text", () => {
    const text = "ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག";
    const r = tibetanBasicCheck(text);
    expect(r.original).toBe(text);
    expect(r.possibleIssues).toEqual([]);
    expect(r.corrections).toHaveLength(1);
    const c = r.corrections[0]!;
    expect(text.slice(c.start_index!, c.end_index!)).toBe(c.original);
    expect(replaceRange(text, c.start_index!, c.end_index!, c.replacement!)).toBe("ཁོང་གི་བོད་སྐད་ཡག་པོ་འདུག");
    expect(c.confidence).toBe(0.8);
  });

  it("turns a flag into a possible issue with its options, and changes nothing", () => {
    const text = "ཁོ་གཀོན་པོ་རེད།";
    const r = tibetanBasicCheck(text);
    expect(r.corrections).toEqual([]);
    expect(r.possibleIssues).toContainEqual(
      expect.objectContaining({ rule_id: "ORTH-08", original: "གཀོན", options: ["དཀོན", "བཀོན", "ག་ཀོན"], start_index: 3, end_index: 7 }),
    );
  });

  it("gives the same text the engine gives the server (the rules are not changed)", () => {
    for (const text of ["ཤར་ཕྱོག་སུ་འགྲོ།", "ཟའ་ཉི་མ་ཡིན།", "སྨནཁང་དང་ཚོངཁང་གཉིས་ཡོད།", "ང་ཚོས་ཨ་མར་ཡི་གི་ཞིག་བྲིས་པ་ཡིན།"]) {
      const r = tibetanBasicCheck(text);
      expect(applyAll(text, r.corrections)).toBe(runTibetanRules(text).text);
    }
  });

  it("shows an issue type the extension does not know (the backend's clarity) as grammar", () => {
    // tibetan-engine.d.ts mirrors the backend's IssueType, which has "clarity"; the extension has no
    // label or colour for it, so tibetan.ts maps every engine type through issueTypeFromErrorType.
    expect(issueTypeFromErrorType("clarity")).toBe("grammar");
    const known = ["spelling", "grammar", "punctuation", "honorific", "word_choice"];
    for (const t of known) expect(issueTypeFromErrorType(t)).toBe(t);
    for (const text of benchmarkInputs().slice(0, 200)) {
      const r = tibetanBasicCheck(text);
      for (const c of [...r.corrections, ...r.possibleIssues]) expect(known, text).toContain(c.error_type);
    }
  });

  it("leaves correct Tibetan and non-Tibetan text alone", () => {
    expect(tibetanBasicCheck("བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་པས།")).toMatchObject({ corrections: [], possibleIssues: [] });
    expect(tibetanBasicCheck("I has a apple.")).toMatchObject({ corrections: [], possibleIssues: [] });
  });
});

/** The Tibetan inputs of the benchmark and the engine research cases (1,300+ texts). */
function benchmarkInputs(): string[] {
  const out: string[] = [];
  for (const f of ["benchmark/data/grammar/bo.jsonl", "benchmark/research/tibetan-engine/cases/grammar-bo-draft-2026-11-09.jsonl"]) {
    for (const line of readFileSync(resolve(repo, f), "utf8").split("\n")) if (line.trim()) out.push((JSON.parse(line) as { input: string }).input);
  }
  return out;
}

const applyAll = (text: string, cs: { start_index?: number; end_index?: number; replacement?: string }[]) =>
  [...cs].sort((a, b) => b.start_index! - a.start_index!).reduce((t, c) => replaceRange(t, c.start_index!, c.end_index!, c.replacement!), text);

describe("sure fixes on the user's text", () => {
  const inputs = benchmarkInputs();

  // Runs the engine on 1,000+ benchmark texts: about 4.5 s alone on this PC, 5.5–6 s (over vitest's 5 s default) when the
  // whole gate runs in parallel. Same pattern as basic-mixed.test.ts. The assertions are unchanged.
  it("accepting every fix gives exactly the engine's text, on every benchmark input", { timeout: 30_000 }, () => {
    expect(inputs.length).toBeGreaterThan(1000);
    let multiPass = 0;
    for (const text of inputs) {
      const fixed = runTibetanRules(text).text;
      const edits = editsOnOriginal(text, fixed);
      expect(edits, text).not.toBeNull();
      expect(applyAll(text, edits!.map((e) => ({ start_index: e.start, end_index: e.end, replacement: e.replacement }))), text).toBe(fixed);
      const pass1 = detectRuleFindings(text).filter((f) => f.action === "auto");
      if (applyAll(text, pass1.map((f) => ({ start_index: f.start, end_index: f.end, replacement: f.replacement }))) !== fixed) multiPass++;
    }
    expect(multiPass).toBeGreaterThan(0); // the cases where one fix makes another rule apply are covered
  });

  it("keeps the edits only when applying them to the user's text gives the engine's text", () => {
    const text = "ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག";
    const fixed = runTibetanRules(text).text;
    const edits = editsOnOriginal(text, fixed)!;
    expect(edits).toHaveLength(1);
    expect(reachesFixed(text, edits, fixed)).toBe(edits);
    const e = edits[0]!;
    // A wrong offset, a wrong replacement, two overlapping edits and an edit past the end are refused.
    expect(reachesFixed(text, [{ ...e, start: e.start + 1, end: e.end + 1 }], fixed)).toBeNull();
    expect(reachesFixed(text, [{ ...e, replacement: "སྐང" }], fixed)).toBeNull();
    expect(reachesFixed(text, [e, { ...e, start: e.start + 1 }], fixed)).toBeNull();
    expect(reachesFixed(text, [{ ...e, end: text.length + 1 }], fixed)).toBeNull();
    expect(reachesFixed(text, [], fixed)).toBeNull();
  });

  it("keeps one underline per fix on a long text (the word diff would give one over everything)", () => {
    const unit = "ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག ཁོ་གཀོན་པོ་རེད། ";
    const text = unit.repeat(Math.ceil(5000 / unit.length)).slice(0, 5000);
    const r = tibetanBasicCheck(text);
    expect(r.corrections.length).toBe(119);
    expect(r.corrections.every((c) => c.original === "སཀད" && c.replacement === "སྐད")).toBe(true);
    expect(r.possibleIssues.length).toBe(119);
    expect(applyAll(text, r.corrections)).toBe(runTibetanRules(text).text);
  });
});

describe("a fix that only adds text covers the syllable next to it", () => {
  const sentence = "བཀྲ་ཤིས་ཀྱིས་ཁ་ལག་ཟ་ཚར་བ་རེད";

  it("the missing final shad is a change of the last syllable (རེད → རེད།), not an empty range", () => {
    expect(tibetanBasicCheck(sentence).corrections).toEqual([
      expect.objectContaining({ original: "རེད", replacement: "རེད།", start_index: 25, end_index: 28, error_type: "punctuation" }),
    ]);
  });

  it("no fix has an empty range on any benchmark input, and accepting all still gives the engine's text", () => {
    const lines = readFileSync(resolve(repo, "benchmark/data/grammar/bo.jsonl"), "utf8").split("\n").filter((l) => l.trim());
    expect(lines.length).toBe(734);
    let widened = 0;
    for (const line of lines) {
      const text = (JSON.parse(line) as { input: string }).input;
      const r = tibetanBasicCheck(text);
      for (const c of r.corrections) {
        expect(c.start_index, text).not.toBe(c.end_index);
        expect(c.original, text).toBe(text.slice(c.start_index!, c.end_index!));
      }
      const fixed = runTibetanRules(text).text;
      expect(applyAll(text, r.corrections), text).toBe(fixed);
      if (editsOnOriginal(text, fixed)?.some((e) => e.start === e.end)) widened++;
    }
    expect(widened).toBeGreaterThan(40); // the review counted 45 inputs with an insertion
  }, 30_000); // 734 texts through the engine twice: slow on a busy CI runner

  const fix = (start: number, end: number, replacement: string, text: string) => ({
    error_type: "punctuation" as const,
    original: text.slice(start, end),
    replacement,
    start_index: start,
    end_index: end,
    explanation: `fix ${start}`,
    confidence: 0.8,
  });

  it("widens after a tsheg over the mark and the syllable, at the start over the first syllable, and merges what then overlaps", () => {
    const text = "ཀ་ཁ་ག";
    expect(widenInsertions(text, [fix(5, 5, "།", text)])).toMatchObject([{ original: "ག", replacement: "ག།", start_index: 4, end_index: 5 }]);
    expect(widenInsertions(text, [fix(2, 2, "X", text)])).toMatchObject([{ original: "ཀ་", replacement: "ཀ་X", start_index: 0, end_index: 2 }]);
    expect(widenInsertions(text, [fix(0, 0, "X", text)])).toMatchObject([{ original: "ཀ", replacement: "Xཀ", start_index: 0, end_index: 1 }]);
    // A change of ཁ and an insertion after it become one fix.
    const merged = widenInsertions(text, [fix(2, 3, "ཆ", text), fix(3, 3, "།", text)]);
    expect(merged).toMatchObject([{ original: "ཁ", replacement: "ཆ།", start_index: 2, end_index: 3, explanation: "fix 2 fix 3" }]);
    // A fix with words is left as it is.
    const plain = fix(2, 3, "ཆ", text);
    expect(widenInsertions(text, [plain])).toEqual([plain]);
  });

  it("a widened fix is dropped once the user types after it, so Accept all never puts the shad mid-sentence", () => {
    for (const typed of ["།", "་ཟེར", " ཁོ", "པ"]) {
      const s = new CheckSession();
      s.setAutoCheck(false);
      s.setText(sentence);
      s.finishBasic(sentence, tibetanBasicCheck(sentence));
      expect(s.state.issues.map((i) => i.original)).toEqual(["རེད"]);
      s.setText(sentence + typed);
      expect(s.state.issues, typed).toEqual([]);
    }
    // Typing elsewhere keeps it, moved with the text.
    const s = new CheckSession();
    s.setAutoCheck(false);
    s.setText(sentence);
    s.finishBasic(sentence, tibetanBasicCheck(sentence));
    s.setText(`ཁོ་ ${sentence}`);
    expect(s.state.issues).toMatchObject([{ original: "རེད", replacement: "རེད།", start: 29, end: 32 }]);
  });
});

describe("basicCheck routes Tibetan to the rule engine", () => {
  it("never loads Harper for Tibetan text", async () => {
    const linter = noHarper();
    const r = await basicCheck(linter, "ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག");
    expect(r.corrections).toHaveLength(1);
    expect(linter).not.toHaveBeenCalled();
  });

  it("skips text past the length limit, and short English words inside Tibetan; checks a real English sentence in it", async () => {
    const lint = vi.fn(async () => []);
    const linter = vi.fn(async (): Promise<Linter> => ({ lint }));
    expect((await basicCheck(linter, "སཀད་".repeat(1300))).corrections).toEqual([]);
    await basicCheck(linter, "བཀྲ་ཤིས། Google ཡིན།");
    expect(linter).not.toHaveBeenCalled();
    await basicCheck(linter, "བཀྲ་ཤིས། I has a apple and it is more better.");
    expect(lint).toHaveBeenCalledWith("I has a apple and it is more better.");
  });

  it("checks 5,000 characters of Tibetan in well under a second", async () => {
    // Real benchmark sentences, joined: about 140 fixes and 16 possible issues.
    const text = benchmarkInputs().join(" ").slice(0, 5000);
    tibetanBasicCheck(text.slice(0, 100)); // warm up
    const t0 = performance.now();
    const r = await basicCheck(noHarper(), text);
    const ms = performance.now() - t0;
    expect(r.corrections!.length + r.possibleIssues!.length).toBeGreaterThan(50);
    expect(ms).toBeLessThan(1000);
  });
});

describe("the session shows Tibetan basic results as basic", () => {
  const text = "ཁོ་གཀོན་པོ་རེད། ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག";

  it("marks fixes and possible issues as basic, and keeps them out of feedback", () => {
    const s = new CheckSession();
    s.setAutoCheck(false);
    s.setText(text);
    s.finishBasic(text, tibetanBasicCheck(text));
    const issues = s.state.issues;
    expect(issues.length).toBe(2);
    expect(issues.every((i) => i.basic)).toBe(true);
    expect(issues.some((i) => i.options?.length === 3)).toBe(true); // the possible issue keeps its options
    expect(toIssues(tibetanBasicCheck(text)).length).toBe(2);
    expect(s.suggestionReport()).toEqual([]); // the basic check's results never reach a feedback report
  });

  /** The full check's answer: one fix on གཀོན that differs from the rules' options. */
  const aiAnswer = { original: text, corrections: [{ error_type: "spelling" as const, original: "གཀོན", replacement: "དཀོན", start_index: 3, end_index: 7, explanation: "AI" }] };

  it("is replaced by the full check's answer", () => {
    const s = new CheckSession();
    s.setAutoCheck(false);
    s.setText(text);
    s.finishBasic(text, tibetanBasicCheck(text));
    const req = s.check()!;
    s.finishCheck(req, { ok: true, requestId: "r1", response: aiAnswer });
    expect(s.state.issues).toHaveLength(1);
    expect(s.state.issues[0]).toMatchObject({ explanation: "AI" });
    expect(s.state.issues[0]?.basic).toBeUndefined();
    expect(s.suggestionReport()).toHaveLength(1);
  });

  it("arriving after the full check, adds nothing to the text the full check checked", () => {
    const s = new CheckSession();
    s.setAutoCheck(false);
    s.setText(text);
    const req = s.check()!;
    s.finishCheck(req, { ok: true, requestId: "r1", response: aiAnswer });
    s.finishBasic(text, tibetanBasicCheck(text));
    expect(s.state.issues).toHaveLength(1);
    expect(s.state.issues[0]).toMatchObject({ explanation: "AI" });
    expect(s.state.issues[0]?.basic).toBeUndefined();
  });
});

/**
 * The modules `src` loads at run time: `import/export … from`, side-effect `import "x"`, dynamic
 * `import("x")` and `require("x")`. Type-only imports and exports are left out (erased from the bundle).
 */
function runtimeSpecifiers(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/^\s*(?:import|export)\s+(type\s+)?[^'"]*?from\s+["']([^"']+)["']/gm)) if (!m[1]) out.push(m[2]!);
  for (const m of src.matchAll(/^\s*import\s*["']([^"']+)["']/gm)) out.push(m[1]!);
  for (const m of src.matchAll(/(?<![\w$.])(?:import|require)\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g)) out.push(m[1]!);
  return out;
}

describe("the engine ships without server code", () => {
  it("finds every kind of import a module can make", () => {
    const src = [
      'import { a } from "./a";',
      'export * from "./b";',
      'import "./c";',
      "import './d';",
      'const e = require("./e");',
      'const f = await import("./f");',
      "const g = import(`./g`);",
      'import type { H } from "./h";',
      'export type { I } from "./i";',
      'x.require("./not-a-module");',
    ].join("\n");
    expect(runtimeSpecifiers(src).sort()).toEqual(["./a", "./b", "./c", "./d", "./e", "./f", "./g"]);
  });

  /** Every module the shared tibetan-engine.js reaches, by walking relative imports. */
  function closure(entry: string): { files: string[]; packages: string[] } {
    const seen = new Set<string>();
    const packages = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const src = readFileSync(file, "utf8");
      for (const spec of runtimeSpecifiers(src)) {
        if (!spec.startsWith(".")) {
          packages.add(spec);
          continue;
        }
        const base = resolve(dirname(file), spec);
        const ts = [`${base}.ts`, resolve(base, "index.ts")].find((p) => {
          try {
            readFileSync(p);
            return true;
          } catch {
            return false;
          }
        });
        if (!ts) throw new Error(`cannot resolve ${spec} from ${file}`);
        walk(ts);
      }
    };
    walk(entry);
    return { files: [...seen].map((f) => f.slice(repo.length + 1).replace(/\\/g, "/")), packages: [...packages] };
  }

  it("reaches only the Tibetan engine, the word diff and the language test", () => {
    const { files, packages } = closure(resolve(repo, "shared/basic-check/tibetan-engine.js"));
    expect(packages).toEqual([]);
    const backend = files.filter((f) => f.startsWith("backend/"));
    expect(backend.length).toBeGreaterThan(20);
    for (const f of backend) expect(f).toMatch(/^backend\/src\/utils\/(tibetan\/|grammar-diff\.ts$|language\.detector\.ts$)/);
  });
});
