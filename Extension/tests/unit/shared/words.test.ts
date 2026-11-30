import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { describe, expect, it } from "vitest";
import { himalayanWords } from "../../../../shared/basic-check/words";

const raw = JSON.parse(readFileSync(resolve(process.cwd(), "../shared/basic-check/himalayan-words.json"), "utf8")) as Record<string, string[] | string>;
const openRaw = JSON.parse(readFileSync(resolve(process.cwd(), "../shared/basic-check/himalayan-words-open.json"), "utf8")) as Record<string, string[] | string>;
const lists = [
  ...["given_names", "places", "terms", "foods", "everyday"].map((k) => [k, raw[k] as string[]] as const),
  ...["names_open", "places_open"].map((k) => [k, openRaw[k] as string[]] as const),
];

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

  // A listed word one letter away from a very common word hides that typo once Spelling is on:
  // with "Som" listed, "Som people came" would not be flagged. Such entries are left out (README).
  it("has no entry within one edit of a very common English word", () => {
    const common = (
      "and or the some for than them they she was has while those then when what with that this there their where which from " +
      "have been were will would could should about after again also any are because before but can come day did each even every " +
      "few first get give good great had her here him his how into its just know like little long look made make man many may more " +
      "most much must new not now old one only other our out over own people said same see so still such take tell these thing " +
      "think through time too two under up upon use very want way well went who why work year you your"
    ).split(" ");
    const withinOneEdit = (a: string, b: string): boolean => {
      if (a === b) return true;
      if (Math.abs(a.length - b.length) > 1) return false;
      if (a.length === b.length) return [...a].filter((c, i) => c !== b[i]).length === 1;
      const [short, long] = a.length < b.length ? [a, b] : [b, a];
      for (let i = 0; i < long.length; i++) if (long.slice(0, i) + long.slice(i + 1) === short) return true;
      return false;
    };
    const collisions = lists.flatMap(([name, words]) =>
      words.flatMap((w) => common.filter((c) => withinOneEdit(w.toLowerCase(), c)).map((c) => `${name}: ${w} ~ ${c}`)),
    );
    expect(collisions).toEqual([]);
  });

  // GeoNames is CC BY 4.0: people who get the extension must be able to see the credit. Files in
  // public/ are copied into the package as they are.
  it("ships the GeoNames credit in the extension package", () => {
    const notices = readFileSync(resolve(process.cwd(), "public/THIRD-PARTY-NOTICES.txt"), "utf8");
    for (const s of ["GeoNames", "https://www.geonames.org", "CC BY 4.0", "filtered and modified", "Wikidata", "CC0"]) expect(notices).toContain(s);
  });
});

describe("with the list, Harper's spell checker leaves these words alone (and without it, it does not)", () => {
  const spelling = async (l: LocalLinter, text: string) => (await l.lint(text, { language: "plaintext" })).filter((x) => x.lint_kind() === "Spelling").length;
  // Words Harper flags, linted CHUNK at a time (each word starts a sentence, so a capital is no help),
  // then again in the middle of a sentence.
  const CHUNK = 200;
  // Only Harper's spell checker runs here. With all of Harper's ~970 rules on, linting the ~16,000
  // words of the list took about 20 s per dialect; the other rules cannot make a name pass the spell
  // check, and "does not hide ordinary misspellings" below still runs with every rule on.
  const spellCheckOnly = async (l: LocalLinter): Promise<LocalLinter> => {
    const config = await l.getDefaultLintConfig();
    await l.setLintConfig(Object.fromEntries(Object.keys(config).map((k) => [k, k === "SpellCheck"])));
    return l;
  };
  const flaggedWords = async (l: LocalLinter, words: string[]): Promise<string[]> => {
    const out = new Set<string>();
    for (let i = 0; i < words.length; i += CHUNK) {
      const chunk = words.slice(i, i + CHUNK);
      for (const text of [chunk.join(". "), `I met ${chunk.join(", then ")}.`]) {
        for (const x of await l.lint(text, { language: "plaintext" })) {
          if (x.lint_kind() !== "Spelling") continue;
          const sp = x.span();
          out.add(text.slice(sp.start, sp.end));
        }
      }
    }
    return [...out];
  };

  for (const dialect of [Dialect.British, Dialect.American]) {
    it(`dialect ${dialect}: every listed word and its possessive, at the start and in the middle of a sentence`, { timeout: 300_000 }, async () => {
      const plain = await spellCheckOnly(new LocalLinter({ binary: binaryInlined, dialect }));
      const known = await spellCheckOnly(new LocalLinter({ binary: binaryInlined, dialect }));
      await known.importWords(himalayanWords());
      const all = himalayanWords();
      // The list really does something: without it, Harper flags most of the hand-written words.
      const handWritten = lists.slice(0, 5).flatMap(([, ws]) => ws);
      expect((await flaggedWords(plain, handWritten)).length).toBeGreaterThan(300);
      expect(await flaggedWords(known, all)).toEqual([]);
    });
  }

  it("does not hide ordinary misspellings", { timeout: 30_000 }, async () => {
    const known = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
    await known.importWords(himalayanWords());
    expect(await spelling(known, "I recieve alot of mail and definately like it.")).toBeGreaterThanOrEqual(2);
  });
});
