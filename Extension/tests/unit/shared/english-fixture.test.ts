// The English parity fixture (shared/rule-fixtures/english-basic-check.json) on the extension's side:
// the real Harper (harper.js 3.2.0), set up as the extension sets it up, gives the fixture's lints, and
// basicCheck gives its answer. Android runs native harper-core on the same cases (HarperParityTest), so a
// change here that is not regenerated (tools/rules-bundle: node build.mjs) fails on both sides.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { beforeAll, describe, expect, it } from "vitest";
import { harperWordsFor } from "../../../../shared/basic-check/harper-words";
import { himalayanWords } from "../../../../shared/basic-check/words";
import { basicCheck, basicCheckFromLints, harperPlan, type LintLike } from "../../../../shared/basic-check/basic";

interface FixtureLint {
  kind: string;
  start: number;
  end: number;
  message: string;
  suggestions: { kind: number; text: string }[];
}
interface Case {
  id: string;
  text: string;
  words?: string[];
  inputs: string[];
  lints: FixtureLint[][];
  answer: unknown;
}

const fixture = JSON.parse(readFileSync(join(__dirname, "../../../../shared/rule-fixtures/english-basic-check.json"), "utf8")) as { harperJs: string; cases: Case[] };

const asLint = (l: FixtureLint): LintLike => ({
  lint_kind: () => l.kind,
  span: () => ({ start: l.start, end: l.end }),
  message: () => l.message,
  suggestions: () => l.suggestions.map((s) => ({ kind: () => s.kind, get_replacement_text: () => s.text })),
});

describe("english-basic-check.json", () => {
  let harper: LocalLinter;
  beforeAll(async () => {
    harper = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
    await harper.setup();
  });

  it("pins the harper.js version the extension uses", () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, "../../../package.json"), "utf8")) as { dependencies: Record<string, string> };
    expect(pkg.dependencies["harper.js"]).toBe(fixture.harperJs);
  });

  it("has the real Harper's lints and basicCheck's answer for every case", async () => {
    for (const c of fixture.cases) {
      await harper.clearWords();
      await harper.importWords([...himalayanWords(), ...harperWordsFor(c.words ?? [])]);
      expect(harperPlan(c.text).inputs, c.id).toEqual(c.inputs);
      const lints = [];
      for (const input of c.inputs) {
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
      expect(lints, c.id).toEqual(c.lints);
      const linter = async () => ({ lint: (t: string) => harper.lint(t, { language: "plaintext" }) });
      expect(JSON.parse(JSON.stringify(await basicCheck(linter, c.text, c.words))), c.id).toEqual(c.answer);
    }
  }, 120_000);

  it("basicCheckFromLints on the fixture's lints is basicCheck's answer (what the phones run)", () => {
    for (const c of fixture.cases) {
      const answer = basicCheckFromLints(c.text, c.lints.map((list) => list.map(asLint)), c.words);
      expect(JSON.parse(JSON.stringify(answer)), c.id).toEqual(c.answer);
    }
  });

  it("a run Harper failed on is skipped in mixed text, an English-only text with no lints is an error", () => {
    const mixed = fixture.cases.find((c) => c.id === "mixed-english-tibetan")!;
    const skipped = basicCheckFromLints(mixed.text, mixed.inputs.map(() => null));
    expect(skipped.englishSkipped).toBe(true);
    expect(() => basicCheckFromLints("She go to school.", [null])).toThrow();
  });
});
