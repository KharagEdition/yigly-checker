import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { describe, expect, it } from "vitest";
import { himalayanWords } from "../../../../shared/basic-check/words";

const raw = JSON.parse(readFileSync(resolve(process.cwd(), "../shared/basic-check/himalayan-words.json"), "utf8")) as Record<string, string[] | string>;
const lists = ["given_names", "places", "terms", "foods"].map((k) => [k, raw[k] as string[]] as const);

describe("the word list", () => {
  it("has clean entries: one word of letters, no spaces, no duplicates inside a list", () => {
    for (const [name, words] of lists) {
      expect(words.length, name).toBeGreaterThan(10);
      for (const w of words) expect(w, `${name}: ${w}`).toMatch(/^[A-Za-z][A-Za-z-]*$/);
      expect(new Set(words).size, `${name} has a duplicate`).toBe(words.length);
    }
  });

  it("adds a possessive for capitalised words only, once, with both apostrophes", () => {
    const all = himalayanWords();
    expect(new Set(all).size).toBe(all.length);
    expect(all).toEqual(expect.arrayContaining(["Nima", "Nima's", "Nima\u2019s", "momo"]));
    expect(all).not.toContain("momo's");
  });

  it("never turns a spelling into another: both spellings of one place are listed", () => {
    const all = himalayanWords();
    for (const pair of [["Dharamsala", "Dharamshala"], ["Tenzin", "Tenzing"], ["Dorje", "Dorjee"]]) expect(all).toEqual(expect.arrayContaining(pair));
  });
});

describe("with the list, Harper's spell checker leaves these words alone (and without it, it does not)", () => {
  const sentences = (w: string) => [`I met ${w} yesterday.`, `${w} is here.`];
  const spelling = async (l: LocalLinter, text: string) => (await l.lint(text, { language: "plaintext" })).filter((x) => x.lint_kind() === "Spelling").length;

  for (const dialect of [Dialect.British, Dialect.American]) {
    it(`dialect ${dialect}: every listed word, mid-sentence and at the start, and its possessive`, { timeout: 120_000 }, async () => {
      const plain = new LocalLinter({ binary: binaryInlined, dialect });
      const known = new LocalLinter({ binary: binaryInlined, dialect });
      await known.importWords(himalayanWords());
      let flaggedBefore = 0;
      const stillFlagged: string[] = [];
      for (const w of himalayanWords()) {
        for (const text of sentences(w)) {
          if (await spelling(plain, text)) flaggedBefore++;
          if (await spelling(known, text)) stillFlagged.push(text);
        }
      }
      expect(stillFlagged).toEqual([]);
      expect(flaggedBefore).toBeGreaterThan(300); // the list really does something
    });
  }

  it("does not hide ordinary misspellings", { timeout: 30_000 }, async () => {
    const known = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
    await known.importWords(himalayanWords());
    expect(await spelling(known, "I recieve alot of mail and definately like it.")).toBeGreaterThanOrEqual(2);
  });
});
