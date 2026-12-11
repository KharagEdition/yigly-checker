// The website's Wylie converter against the same fixtures as both keyboards (shared/keyboard-fixtures):
// all 210 jsewts EWTS vectors and the extra cases, read like Android's WylieFixtureTest.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { wylieToTibetan, wylieToTibetanWithWarnings } from "./wylie";
import * as T from "./ewts-tables";

// Tests run from Web/landing (npm test).
const FIXTURES = join(process.cwd(), "..", "..", "shared", "keyboard-fixtures");

interface Vector {
  line: number;
  wylie: string;
  unicode: string;
  warnLevel: number;
}

/** Like wylie.test.js: skip '#' lines, split on tabs, stop at the first line with fewer than 6 fields. */
function vectors(): Vector[] {
  const out: Vector[] = [];
  const lines = readFileSync(join(FIXTURES, "ewts-test.txt"), "utf8").split("\n");
  for (let index = 0; index < lines.length; index++) {
    const l = lines[index];
    if (l.startsWith("#")) continue;
    const a = l.split("\t");
    if (a.length < 6) break;
    const level = Number.parseInt(a[2], 10);
    out.push({ line: index + 1, wylie: a[0], unicode: a[1], warnLevel: Number.isNaN(level) ? -1 : level });
  }
  return out;
}

const hex = (s: string) => [...s].map((c) => c.codePointAt(0)!.toString(16).padStart(4, "0")).join(" ");

interface Extra {
  cases: { wylie: string; unicode: string; warnings?: string[] }[];
  prefixes: string[];
}
const extra = JSON.parse(readFileSync(join(FIXTURES, "wylie-extra.json"), "utf8")) as Extra;

describe("Wylie (EWTS) to Tibetan, shared fixtures", () => {
  it("reads all 210 jsewts vectors", () => {
    expect(vectors()).toHaveLength(210);
  });

  it("converts every vector exactly", () => {
    for (const v of vectors()) {
      const got = wylieToTibetan(v.wylie);
      expect(hex(got), `ewts-test.txt line ${v.line}: ${v.wylie}`).toBe(hex(v.unicode));
    }
  });

  it("warns exactly when a vector expects warnings", () => {
    for (const v of vectors()) {
      const { warnings } = wylieToTibetanWithWarnings(v.wylie);
      if (v.warnLevel === 0) expect(warnings, `line ${v.line}: ${v.wylie}`).toEqual([]);
      else if (v.warnLevel === 1 || v.warnLevel === 2) expect(warnings.length, `line ${v.line}: ${v.wylie}`).toBeGreaterThan(0);
      else throw new Error(`line ${v.line}: unexpected warning level ${v.warnLevel}`);
    }
  });

  it("passes the extra cases, warnings included", () => {
    expect(extra.cases.length).toBeGreaterThan(10);
    for (const c of extra.cases) {
      const result = wylieToTibetanWithWarnings(c.wylie);
      expect(hex(result.text), `Wylie (${c.wylie})`).toBe(hex(c.unicode));
      if (c.warnings) expect(result.warnings, `Wylie (${c.wylie}) warnings`).toEqual(c.warnings);
    }
  });

  it("converts every prefix of the inputs without throwing (the page converts as you type)", () => {
    for (const input of extra.prefixes) {
      for (let n = 0; n <= input.length; n++) expect(() => wylieToTibetanWithWarnings(input.slice(0, n))).not.toThrow();
    }
  });

  it("uses the same tables as the Android keyboard", () => {
    const kotlin = readFileSync(
      join(process.cwd(), "..", "..", "Android", "YiglyChecker", "app", "src", "main", "java", "com", "kharagedition", "yiglychecker", "keyboard", "core", "tibetan", "EwtsTables.kt"),
      "utf8",
    );
    const unescape = (s: string) => s.replace(/\\u([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, "$1");
    const sections = kotlin.split(/\n    val /).slice(1);
    let compared = 0;
    for (const section of sections) {
      const name = section.slice(0, section.indexOf(":"));
      if (name === "sloppyPairs") continue;
      const table = (T as Record<string, unknown>)[name];
      expect(table, name).toBeDefined();
      for (const m of section.matchAll(/"((?:[^"\\]|\\.)*)" to "((?:[^"\\]|\\.)*)"/g)) {
        expect((table as ReadonlyMap<string, string>).get(unescape(m[1])), `${name}[${m[1]}]`).toBe(unescape(m[2]));
        compared++;
      }
      for (const m of section.matchAll(/^ {8}"((?:[^"\\]|\\.)*)" to hashSetOf\(([^)]*)\)/gm)) {
        const members = [...m[2].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => unescape(x[1]));
        expect([...((table as ReadonlyMap<string, ReadonlySet<string>>).get(unescape(m[1])) ?? [])].sort(), `${name}[${m[1]}]`).toEqual(members.sort());
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(150);
  });

  it("handles everyday text", () => {
    expect(wylieToTibetan("bkra shis bde legs/")).toBe("བཀྲ་ཤིས་བདེ་ལེགས།");
    expect(wylieToTibetan("thugs rje che/")).toBe("ཐུགས་རྗེ་ཆེ།");
    expect(wylieToTibetan("bod yig")).toBe("བོད་ཡིག");
  });
});
