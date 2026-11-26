import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { dropOverlaps, latinWords, shiftToText, splitByScript } from "../../../../shared/basic-check/split";

interface Fixture {
  cases: { id: string; text: string; runs: [string, string][] }[];
}
const fixture = JSON.parse(readFileSync(resolve(process.cwd(), "../shared/rule-fixtures/script-split.json"), "utf8")) as Fixture;

describe("splitByScript: the shared fixture (every client must give the same runs)", () => {
  for (const c of fixture.cases) {
    it(c.id, () => {
      const runs = splitByScript(c.text);
      expect(runs.map((r) => [r.script, r.text])).toEqual(c.runs);
      // Offsets are real: each run is exactly its slice of the input, in order, with no overlap.
      let edge = 0;
      for (const r of runs) {
        expect(c.text.slice(r.start, r.end)).toBe(r.text);
        expect(r.start).toBeGreaterThanOrEqual(edge);
        edge = r.end;
      }
    });
  }
});

describe("splitByScript: properties", () => {
  it("never puts a Tibetan letter in a Latin run, or the reverse", () => {
    const text = "Mix བཀྲ་ཤིས། of (Tashi) ཡིན། scripts, 2024, 你好 'ok' བདེ་ལེགས།";
    for (const r of splitByScript(text)) {
      if (r.script === "latin") expect(r.text).not.toMatch(/[ༀ-࿿]/);
      else expect(r.text).not.toMatch(/[A-Za-z]/);
    }
  });

  it("covers every letter of both scripts exactly once", () => {
    const text = "A b བ ཀ, c; དེ. Hello བཀྲ་ཤིས། world";
    const covered = splitByScript(text).map((r) => r.text).join("");
    for (const ch of text.replace(/[^A-Za-zཀ-ྼ]/g, "")) expect(covered).toContain(ch);
    expect(covered.replace(/[^A-Za-zཀ-ྼ]/g, "")).toBe(text.replace(/[^A-Za-zཀ-ྼ]/g, ""));
  });

  it("is fast on a long text", () => {
    const text = "Hello world བཀྲ་ཤིས། ".repeat(2000);
    const t0 = performance.now();
    expect(splitByScript(text).length).toBe(4000); // one English and one Tibetan run per repeat
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

describe("shiftToText, dropOverlaps, latinWords", () => {
  it("moves run offsets to whole-text offsets without changing other fields", () => {
    expect(shiftToText([{ start_index: 1, end_index: 4, original: "x" }], 10)).toEqual([{ start_index: 11, end_index: 14, original: "x" }]);
  });

  it("keeps the earlier of two overlapping results", () => {
    const out = dropOverlaps([
      { start_index: 5, end_index: 9, n: "b" },
      { start_index: 0, end_index: 3, n: "a" },
      { start_index: 7, end_index: 8, n: "c" },
      { start_index: 9, end_index: 12, n: "d" },
    ]);
    expect(out.map((o) => o.n)).toEqual(["a", "b", "d"]);
  });

  it("counts Latin words only", () => {
    expect(latinWords("Hello world, café བཀྲ་ཤིས། 2024")).toBe(3);
    expect(latinWords("བཀྲ་ཤིས།")).toBe(0);
  });
});
