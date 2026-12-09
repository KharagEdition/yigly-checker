import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { findLanguage, LANGUAGES, languageLabel, languageSubLabel, SUGGESTED_LANGUAGES } from "./languages";

// shared/languages/languages.json is the one list; the website's copy must not drift from it.
const shared = JSON.parse(readFileSync(resolve(__dirname, "../../../../shared/languages/languages.json"), "utf8")) as {
  suggested: string[];
  languages: { code: string; name: string; nativeName: string; rtl?: boolean }[];
};

describe("languages.ts matches shared/languages/languages.json", () => {
  it("has the same languages, names, native names, rtl flags and order", () => {
    expect(LANGUAGES.map((l) => ({ ...l, rtl: l.rtl ?? false }))).toEqual(shared.languages.map((l) => ({ ...l, rtl: l.rtl ?? false })));
  });
  it("has the same suggested list", () => {
    expect(SUGGESTED_LANGUAGES).toEqual(shared.suggested);
  });
});

// The Tibetan profile showed "Tibetan" in the Translate-to list: language names follow the interface.
describe("languageLabel", () => {
  it("is the English name in English and the language's own name in Tibetan", () => {
    const tibetan = findLanguage("tibetan")!;
    expect(languageLabel(tibetan, "en")).toBe("Tibetan");
    expect(languageLabel(tibetan, "bo")).toBe("བོད་སྐད་");
    expect(languageLabel(findLanguage("french")!, "bo")).toBe("Français");
  });

  it("gives the other name as the small second line, or nothing when they are the same", () => {
    expect(languageSubLabel(findLanguage("tibetan")!, "en")).toBe("བོད་སྐད་");
    expect(languageSubLabel(findLanguage("tibetan")!, "bo")).toBe("Tibetan");
    expect(languageSubLabel(findLanguage("english")!, "bo")).toBe("");
  });

  it("never shows an English name for Tibetan in the Tibetan interface", () => {
    for (const l of LANGUAGES) expect(languageLabel(l, "bo")).toBe(l.nativeName);
  });
});
