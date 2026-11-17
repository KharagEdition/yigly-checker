// Runs every case in shared/review-fixtures/ (see its README) against the TypeScript port.
// The expected values were produced by Desktop's Rust code; Desktop reading the same files is a
// follow-up.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Correction } from "../../../src/core/api-types";
import { acceptableReplacement, anchor, keepsListMarkers, type ReviewIssue } from "../../../src/core/issue";
import { toFieldOffsets } from "../../../src/core/offsets";
import { toIssues } from "../../../src/core/session";
import { checkWindow } from "../../../src/core/window";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../../shared/review-fixtures");

type TextPart = string | { repeat: string; times: number };

interface Case {
  name: string;
  input: Record<string, unknown>;
  expected: Record<string, unknown>;
}

/** A fixture text: a string, or parts joined, where `{repeat, times}` is `repeat` repeated. */
function textOf(spec: unknown): string {
  const parts: TextPart[] = Array.isArray(spec) ? (spec as TextPart[]) : [String(spec)];
  return parts.map((p) => (typeof p === "string" ? p : p.repeat.repeat(p.times))).join("");
}

interface FixtureIssue {
  id: number;
  start: number;
  end: number;
  original: string;
  replacement: string;
}

function shown(issues: ReviewIssue[]): Record<string, unknown>[] {
  return issues.map((i) => ({ id: i.id, type: i.type, start: i.start, end: i.end, original: i.original, replacement: i.replacement }));
}

const RUNNERS: Record<string, (input: Record<string, unknown>) => Record<string, unknown>> = {
  /** Server fixes → fixes on the field: safety filters, trim + NFC undo, window start, anchor. */
  "offsets.json": (input) => {
    const text = textOf(input.text);
    const offset = typeof input.windowStart === "number" ? input.windowStart : 0;
    const part = text.slice(offset);
    const corrections = input.corrections as Partial<Correction>[];
    const serverText = input.serverText as string;
    const onText = toFieldOffsets(toIssues({ original: serverText, corrections }), part, serverText, offset);
    return { issues: shown(anchor(onText, text)) };
  },
  "safety-filters.json": (input) => {
    const original = input.original as string;
    const replacement = input.replacement as string;
    const a = acceptableReplacement(original, replacement);
    const k = keepsListMarkers(original, replacement);
    return { acceptableReplacement: a, keepsListMarkers: k, kept: replacement !== original && a && k };
  },
  "windows.json": (input) => {
    const text = textOf(input.text);
    const caret = typeof input.caret === "number" ? input.caret : null;
    const w = checkWindow(text, caret, input.maxChars as number);
    return { start: w.start, end: w.start + w.part.length };
  },
  /** Fixes re-found on the text after the user typed (Desktop `ReviewIssue::anchor`). */
  "follow-edits.json": (input) => {
    const issues: ReviewIssue[] = (input.issues as FixtureIssue[]).map((i) => ({
      ...i,
      type: "grammar",
      explanation: "",
      confidence: 0.9,
    }));
    return { issues: shown(anchor(issues, textOf(input.text))) };
  },
};

const files = readdirSync(DIR).filter((f) => f.endsWith(".json"));

describe("shared/review-fixtures", () => {
  it("has a runner for every fixture file", () => {
    expect([...files].sort()).toEqual(Object.keys(RUNNERS).sort());
  });

  for (const file of files) {
    const cases = JSON.parse(readFileSync(join(DIR, file), "utf8")) as Case[];
    describe(file, () => {
      for (const c of cases) {
        it(c.name, () => {
          const runner = RUNNERS[file];
          expect(runner).toBeDefined();
          if (runner) expect(runner(c.input)).toEqual(c.expected);
        });
      }
    });
  }
});
