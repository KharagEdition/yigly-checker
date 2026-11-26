// Measures Harper's fixes on the fresh English cases (benchmark/data/grammar-fresh/en.jsonl):
// Spelling lints and the BASIC_KINDS the extension shows, British and American, with and without
// the Himalayan names list. Results: docs/ai-models/HARPER-SPELLING-FRESH-CASES.md.
//
// Not part of the default test run (it is a measurement, not a pass/fail check). Run it with:
//   HARPER_MEASURE=1 npx vitest run tests/unit/bg/harper-fresh-cases.test.ts
// It takes about 10 s. Set HARPER_MEASURE_OUT=<file.json> to save the numbers and every wrong fix
// (JSON), plus the report as Markdown (<file.json>.md).

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Dialect, LocalLinter, type Lint } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { describe, expect, it } from "vitest";
import { himalayanWords } from "../../../../shared/basic-check/words";
import { BASIC_KINDS } from "../../../src/bg/basic";
import { errorLocationProblems, errorSpots, isRightFix, overlaps, protectedSpots } from "../helpers/fix-score";

interface Case {
  id: string;
  input: string;
  expected: string;
  errors: { wrong: string; right: string; subtype: string }[];
  tags: string[];
  must_preserve?: string[];
}

const REPLACE = 0;
const REMOVE = 1;
const INSERT_AFTER = 2;

type Group = "Spelling" | "Spelling, lowercase words only" | "BASIC_KINDS";
const GROUPS: Group[] = ["Spelling", "Spelling, lowercase words only", "BASIC_KINDS"];

function inGroup(group: Group, kind: string, flagged: string): boolean {
  if (group === "BASIC_KINDS") return BASIC_KINDS.has(kind);
  if (kind !== "Spelling") return false;
  return group === "Spelling" || /^\p{Ll}/u.test(flagged);
}

/** The text after applying a lint's first suggestion alone, the way the extension would. */
function applyFirst(text: string, l: Lint): { start: number; end: number; original: string; replacement: string } | null {
  const s = l.suggestions()[0];
  if (!s) return null;
  // Harper's spans are UTF-16 offsets, the same as JavaScript string indices (PR #279).
  const { start, end } = l.span();
  const original = text.slice(start, end);
  const k = s.kind();
  const replacement = k === REPLACE ? s.get_replacement_text() : k === REMOVE ? "" : k === INSERT_AFTER ? original + s.get_replacement_text() : null;
  if (replacement === null || replacement === original) return null;
  return { start, end, original, replacement };
}

interface Tally {
  fixes: number;
  right: number;
  wrongOnError: number;
  falseAlarm: number;
  noFix: number;
  errorsFixed: number;
  cleanCasesFlagged: number;
  cleanFlags: number;
  cleanBritishFlagged: number;
  namesFlagged: number;
  /** Wrong fixes on a protected name, place, food or term: what a complete names list would remove. */
  wrongOnName: number;
  names: Record<string, number>;
  wrong: { id: string; original: string; replacement: string; where: "error" | "correct text"; kind: string }[];
}

const empty = (): Tally => ({ fixes: 0, right: 0, wrongOnError: 0, falseAlarm: 0, noFix: 0, errorsFixed: 0, cleanCasesFlagged: 0, cleanFlags: 0, cleanBritishFlagged: 0, namesFlagged: 0, wrongOnName: 0, names: {}, wrong: [] });

const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "–");

const cases: Case[] = readFileSync(resolve(process.cwd(), "../benchmark/data/grammar-fresh/en.jsonl"), "utf8")
  .split(/\r?\n/)
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l) as Case);
const placementProblems = () => cases.flatMap((c) => errorLocationProblems(c.input, c.errors).map((p) => `${c.id}: ${p}`));

// Runs by default (cheap): an error whose `wrong` is not in the input, or is there more than once,
// would be skipped or put on the wrong words by errorSpots, while still counted in the error total.
describe("the fresh English cases", () => {
  it("place every error: its wrong text occurs exactly once in the input", () => {
    expect(placementProblems()).toEqual([]);
  });
});

describe.skipIf(!process.env.HARPER_MEASURE)("Harper on the fresh English cases (measurement)", () => {
  const listed = new Set(himalayanWords());

  it("runs Harper and reports precision, false alarms and names flagged", { timeout: 600_000 }, async () => {
    // Never measure with an error that cannot be placed (see the check above).
    expect(placementProblems()).toEqual([]);
    const results: Record<string, Record<Group, Tally>> = {};
    const started = Date.now();
    for (const [dialectName, dialect] of [["British", Dialect.British], ["American", Dialect.American]] as const) {
      for (const withList of [false, true]) {
        const harper = new LocalLinter({ binary: binaryInlined, dialect });
        await harper.setup();
        if (withList) await harper.importWords(himalayanWords());
        const config = `${dialectName}, ${withList ? "with" : "without"} list`;
        const tally = Object.fromEntries(GROUPS.map((g) => [g, empty()])) as Record<Group, Tally>;
        results[config] = tally;
        for (const c of cases) {
          const lints = await harper.lint(c.input, { language: "plaintext" });
          const spots = errorSpots(c.input, c.errors);
          const fixedSpots = Object.fromEntries(GROUPS.map((g) => [g, new Set<number>()])) as Record<Group, Set<number>>;
          const names = protectedSpots(c.input, c.must_preserve ?? []);
          const clean = c.errors.length === 0;
          const flaggedHere = new Set<Group>();
          for (const l of lints) {
            const sp = l.span();
            const at: [number, number] = [sp.start, sp.end];
            const flagged = c.input.slice(at[0], at[1]);
            for (const g of GROUPS) {
              if (!inGroup(g, l.lint_kind(), flagged)) continue;
              const t = tally[g];
              flaggedHere.add(g);
              if (clean) t.cleanFlags++;
              const onName = names.filter((n) => overlaps(n.at, at));
              for (const n of onName) {
                t.namesFlagged++;
                const key = `${n.word}${listed.has(n.word) ? "" : " (not in list)"}`;
                t.names[key] = (t.names[key] ?? 0) + 1;
              }
              const fix = applyFirst(c.input, l);
              if (!fix) {
                t.noFix++;
                continue;
              }
              t.fixes++;
              const fixed = c.input.slice(0, fix.start) + fix.replacement + c.input.slice(fix.end);
              const onError = spots.findIndex((s) => overlaps(s, [fix.start, Math.max(fix.end, fix.start + 1)]));
              if (isRightFix(c.input, fixed, c.expected)) {
                t.right++;
                if (onError >= 0) fixedSpots[g].add(onError);
              } else {
                if (onError >= 0) t.wrongOnError++;
                else t.falseAlarm++;
                if (onName.length) t.wrongOnName++;
                t.wrong.push({ id: c.id, original: fix.original, replacement: fix.replacement, where: onError >= 0 ? "error" : "correct text", kind: l.lint_kind() });
              }
            }
          }
          for (const g of GROUPS) {
            tally[g].errorsFixed += fixedSpots[g].size;
            if (clean && flaggedHere.has(g)) {
              tally[g].cleanCasesFlagged++;
              if (c.tags.includes("british_spelling")) tally[g].cleanBritishFlagged++;
            }
          }
        }
      }
    }

    const clean = cases.filter((c) => c.errors.length === 0);
    const errors = cases.reduce((n, c) => n + c.errors.length, 0);
    const spellingErrors = cases.reduce((n, c) => n + c.errors.filter((e) => e.subtype === "spelling").length, 0);
    const lines = [
      `${cases.length} cases (${clean.length} clean, ${clean.filter((c) => c.tags.includes("british_spelling")).length} of them with British spelling), ${errors} errors (${spellingErrors} misspelt words). ${Math.round((Date.now() - started) / 1000)} s.`,
      "",
      "| Config | Group | Fixes | Right | Precision | Wrong on an error | False alarm on correct text | Errors fixed | Clean texts flagged | Names flagged | Precision without name flags |",
      "|---|---|---|---|---|---|---|---|---|---|---|",
    ];
    for (const [config, byGroup] of Object.entries(results)) {
      for (const g of GROUPS) {
        const t = byGroup[g];
        lines.push(`| ${config} | ${g} | ${t.fixes} | ${t.right} | ${pct(t.right, t.fixes)} | ${t.wrongOnError} | ${t.falseAlarm} | ${t.errorsFixed} / ${errors} | ${t.cleanCasesFlagged} / ${clean.length} | ${t.namesFlagged} | ${pct(t.right, t.fixes - t.wrongOnName)} |`);
      }
    }
    for (const [config, byGroup] of Object.entries(results)) {
      for (const g of GROUPS) {
        const t = byGroup[g];
        if (!t.fixes && !t.namesFlagged) continue;
        lines.push("", `### ${config} — ${g}`);
        lines.push(`Names flagged: ${Object.entries(t.names).map(([w, n]) => `${w} ×${n}`).join(", ") || "none"}`);
        lines.push(`Wrong fixes: ${t.wrong.map((w) => `${w.original} → ${w.replacement || "(removed)"} [${w.where}, ${w.kind}, ${w.id}]`).join("; ") || "none"}`);
      }
    }
    console.warn(lines.join("\n"));
    if (process.env.HARPER_MEASURE_OUT) {
      writeFileSync(process.env.HARPER_MEASURE_OUT, JSON.stringify(results, null, 2));
      writeFileSync(`${process.env.HARPER_MEASURE_OUT}.md`, lines.join("\n"));
    }
    expect(Object.keys(results)).toHaveLength(4);
  });
});
