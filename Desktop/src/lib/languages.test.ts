import { describe, expect, it } from "vitest";
import shared from "../../../shared/languages/languages.json";
import { ALL_LANGUAGES, filterLanguages, SUGGESTED } from "./languages";

describe("languages", () => {
  it("is the shared list, unchanged", () => {
    expect({ suggested: SUGGESTED, languages: ALL_LANGUAGES }).toEqual(shared);
    expect(ALL_LANGUAGES).toHaveLength(95);
  });

  it("filters by English or native name, ignoring case", () => {
    expect(filterLanguages("FREN").map((l) => l.code)).toContain("french");
    expect(filterLanguages("བོད").map((l) => l.code)).toEqual(["tibetan"]);
    expect(filterLanguages("zzzz")).toEqual([]);
    expect(filterLanguages("  ")).toHaveLength(95);
  });
});
