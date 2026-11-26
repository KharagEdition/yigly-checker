import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { filterLanguages, LANGUAGES, normalizeLang, SUGGESTED } from "../../../src/core/languages";
import { parseWorkerRequest } from "../../../src/bg/wire";
import { parseSettings } from "../../../src/settings";

describe("languages", () => {
  it("the extension's copy equals shared/languages/languages.json", () => {
    const shared = JSON.parse(readFileSync(resolve(process.cwd(), "../shared/languages/languages.json"), "utf8"));
    const own = JSON.parse(readFileSync(resolve(process.cwd(), "src/core/languages.json"), "utf8"));
    expect(own).toEqual(shared);
  });
  it("filters by English or native name, any case", () => {
    expect(filterLanguages("TIBE").map((l) => l.code)).toEqual(["tibetan"]);
    expect(filterLanguages("བོད").map((l) => l.code)).toEqual(["tibetan"]);
    expect(filterLanguages("deutsch").map((l) => l.code)).toEqual(["german"]);
    expect(filterLanguages("")).toHaveLength(LANGUAGES.length);
    expect(filterLanguages("zzzz")).toEqual([]);
  });
  it("old short codes mean their language; unknown codes are refused", () => {
    expect(["en", "bo", "zh", "hi", "ne", "dz"].map(normalizeLang)).toEqual(["english", "tibetan", "chinese", "hindi", "nepali", "dzongkha"]);
    expect(normalizeLang("xx")).toBeNull();
    expect(normalizeLang("__proto__")).toBeNull();
    expect(normalizeLang(5)).toBeNull();
  });
  it("every suggested language is on the list", () => {
    for (const c of SUGGESTED) expect(normalizeLang(c)).toBe(c);
  });
  it("wire accepts every shared code and the old ones, and rejects an unknown one", () => {
    for (const l of LANGUAGES) expect(parseWorkerRequest({ action: "translate", text: "Hi", target: l.code })).toEqual({ action: "translate", text: "Hi", target: l.code });
    expect(parseWorkerRequest({ action: "translate", text: "Hi", target: "bo" })).not.toBeNull();
    expect(parseWorkerRequest({ action: "translate", text: "Hi", target: "klingon" })).toBeNull();
  });
  it("a saved translate language keeps working: old codes migrate, new ones stay", () => {
    expect(parseSettings({ translateTo: "bo" }).translateTo).toBe("tibetan");
    expect(parseSettings({ translateTo: "dz" }).translateTo).toBe("dzongkha");
    expect(parseSettings({ translateTo: "german" }).translateTo).toBe("german");
    expect(parseSettings({ translateTo: "nope" }).translateTo).toBeNull();
  });
});
