import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LANGUAGES, SUGGESTED_LANGUAGES } from "./languages";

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
