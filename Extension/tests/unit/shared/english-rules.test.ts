import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { articleSound, englishRules } from "../../../../shared/basic-check/english-rules";

// The iOS keyboard's own English rules (layer 2 of its English checking). Every fix is a sure fix that
// "Accept all" applies, so false alarms matter more than misses. The bundle is checked against the
// same fixture by tools/rules-bundle/build.mjs.

interface Fixture {
  cases: { id: string; text: string; fixes: { rule: string; start: number; end: number; original: string; replacement: string }[] }[];
}
const ROOT = resolve(process.cwd(), "..");
const fixture = JSON.parse(readFileSync(join(ROOT, "shared/rule-fixtures/english-rules.json"), "utf8")) as Fixture;

function apply(text: string): string {
  let out = text;
  for (const f of [...englishRules(text).corrections].reverse()) out = out.slice(0, f.start_index) + f.replacement + out.slice(f.end_index);
  return out;
}

const fixes = (text: string) => englishRules(text).corrections.map((f) => `${f.rule_id}:${f.original}>${f.replacement}`);

describe("englishRules: the shared fixture (what the iOS keyboard must answer)", () => {
  for (const c of fixture.cases) {
    it(c.id, () => {
      const answer = englishRules(c.text);
      expect(answer.original).toBe(c.text);
      expect(answer.corrections.map((f) => ({ rule: f.rule_id, start: f.start_index, end: f.end_index, original: f.original, replacement: f.replacement }))).toEqual(c.fixes);
    });
  }

  it("has cases for every rule and many that must stay silent", () => {
    const rules = new Set(fixture.cases.flatMap((c) => c.fixes.map((f) => f.rule)));
    expect([...rules].sort()).toEqual(["a-an", "capital-i", "double-space", "repeated-word", "sentence-start", "space-after", "space-before"]);
    expect(fixture.cases.filter((c) => c.id.startsWith("none-")).every((c) => c.fixes.length === 0)).toBe(true);
    expect(fixture.cases.filter((c) => c.id.startsWith("none-")).length).toBeGreaterThanOrEqual(20);
  });
});

describe("englishRules: properties", () => {
  it("each fix's original is its exact UTF-16 span; fixes are in order and never overlap", () => {
    for (const c of fixture.cases) {
      let edge = 0;
      for (const f of englishRules(c.text).corrections) {
        expect(c.text.slice(f.start_index, f.end_index)).toBe(f.original);
        expect(f.start_index).toBeGreaterThanOrEqual(edge);
        expect(f.replacement).not.toBe(f.original);
        expect(f.confidence).toBeGreaterThan(0.8);
        edge = f.end_index;
      }
    }
  });

  it("applying every fix leaves nothing to fix (no rule undoes or feeds another)", () => {
    for (const c of fixture.cases) expect(fixes(apply(c.text)), c.id).toEqual([]);
  });

  it("counts emoji as two UTF-16 units", () => {
    const [fix] = englishRules("👍🏽 I have a apple and you know.").corrections;
    expect(fix).toMatchObject({ rule_id: "a-an", start_index: 12, end_index: 13 });
  });

  it("reads nothing too long, blank or not English", () => {
    expect(englishRules("I have a apple and you know. ".repeat(200)).corrections).toEqual([]);
    expect(englishRules("   ").corrections).toEqual([]);
    expect(fixes("Er sagt, das ist an der Uni.")).toEqual([]);
    expect(fixes("Ella va a escuela y tu?")).toEqual([]);
  });

  it("leaves the Tibetan alone and still reads the English around it", () => {
    const text = "ང་བོད་པ་ཡིན།  ང་བོད་པ་ཡིན། I have a apple and you know.";
    expect(fixes(text)).toEqual(["a-an:a>an"]);
  });
});

describe("articleSound", () => {
  const cases: [string, "vowel" | "consonant" | null][] = [
    ["apple", "vowel"], ["egg", "vowel"], ["idea", "vowel"], ["orange", "vowel"], ["umbrella", "vowel"], ["unusual", "vowel"],
    ["hour", "vowel"], ["honest", "vowel"], ["heir", "vowel"], ["honour", "vowel"], ["unimportant", "vowel"],
    ["university", "consonant"], ["unit", "consonant"], ["user", "consonant"], ["usual", "consonant"], ["european", "consonant"],
    ["one", "consonant"], ["one-off", "consonant"], ["once", "consonant"], ["car", "consonant"], ["house", "consonant"],
    ["street", "consonant"], ["year", "consonant"], ["utility", "consonant"],
    ["historic", null], ["hotel", null], ["herb", null], ["x-ray", null], ["html", null], ["mba", null], ["sql", null],
    ["onerous", null], ["unidentified", null], ["a", null], ["l33t", null],
  ];
  for (const [word, sound] of cases) it(`${word} → ${sound}`, () => expect(articleSound(word)).toBe(sound));
});

// englishRules is for the iOS keyboard only: the web app, extension, desktop app, backend and Android keep
// Harper. Their source must not import the rules or call the bundle's englishRules.
describe("englishRules stays iOS only", () => {
  const dirs = ["Extension/src", "Web/landing/src", "Desktop/src", "Desktop/src-tauri/src", "backend/src", "Android/YiglyChecker/app/src", "shared/basic-check"];
  const files = (dir: string): string[] => {
    let out: string[] = [];
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return out;
    }
    for (const name of names) {
      if (name === "node_modules" || name === "build" || name === "dist") continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) out = out.concat(files(path));
      else if (/\.(ts|tsx|js|mjs|svelte|vue|kt|java|rs)$/.test(name)) out.push(path);
    }
    return out;
  };

  it("no other app's source uses it", () => {
    const users = dirs
      .flatMap((d) => files(join(ROOT, d)))
      .filter((path) => !path.replace(/\\/g, "/").endsWith("shared/basic-check/english-rules.ts"))
      .filter((path) => /english-rules|englishRules/.test(readFileSync(path, "utf8")));
    expect(users).toEqual([]);
  });

  it("scans real source (the check is not empty)", () => {
    expect(dirs.flatMap((d) => files(join(ROOT, d))).length).toBeGreaterThan(100);
  });
});
