// The basic check with the user's personal dictionary: what touches a dictionary word is dropped after
// both engines (shared/basic-check/basic.ts withDictionary), and Harper can be given the words
// (shared/basic-check/harper-words.ts).
import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { describe, expect, it, vi } from "vitest";
import { basicCheck, type LintLike, type Linter } from "../../../src/bg/basic";
import { tibetanQuickCheck } from "../../../../shared/basic-check/quick";
import { harperWordsFor, importDictionaryWords, type HarperWordList } from "../../../../shared/basic-check/harper-words";
import { himalayanWords } from "../../../../shared/basic-check/words";

/** A fake Harper: "Samye" → "Same" and "a" before "apple" → "an", wherever they are in the text it is given. */
const fakeHarper = async (): Promise<Linter> => ({
  lint: async (text: string) => {
    const lints: LintLike[] = [];
    const fix = (at: number, length: number, replacement: string) =>
      lints.push({
        lint_kind: () => "Miscellaneous",
        span: () => ({ start: at, end: at + length }),
        message: () => "msg",
        suggestions: () => [{ kind: () => 0, get_replacement_text: () => replacement }],
      });
    for (let at = text.indexOf("Samye"); at !== -1; at = text.indexOf("Samye", at + 1)) fix(at, 5, "Same");
    const a = text.indexOf(" a apple");
    if (a !== -1) fix(a + 1, 1, "an");
    return lints;
  },
});

/** The Tibetan rules fix གི → ཀྱི here. */
const TIBETAN = "དཔེ་མཛོད་གི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད།";

describe("basicCheck with a personal dictionary", () => {
  it("drops a Harper fix of a dictionary word and keeps the others", async () => {
    const text = "We saw Samye and a apple.";
    const plain = await basicCheck(fakeHarper, text);
    expect(plain.corrections.map((c) => c.replacement)).toEqual(["Same", "an"]);
    const withWords = await basicCheck(fakeHarper, text, ["Samye"]);
    expect(withWords.corrections.map((c) => c.replacement)).toEqual(["an"]);
  });

  it("drops a Tibetan rule's fix of a dictionary word in mixed text, and the Harper fix on another", async () => {
    const text = `We went to Samye and ate a apple there. ${TIBETAN}`;
    const plain = await basicCheck(fakeHarper, text);
    expect(plain.corrections.map((c) => c.replacement).sort()).toEqual(["Same", "an", "ཀྱི"].sort());
    const withWords = await basicCheck(fakeHarper, text, ["Samye", "གི"]);
    expect(withWords.corrections.map((c) => c.replacement)).toEqual(["an"]);
    // A Tibetan word elsewhere in the text drops nothing.
    const other = await basicCheck(fakeHarper, text, ["Samye", "བསམ་ཡས"]);
    expect(other.corrections.map((c) => c.replacement).sort()).toEqual(["an", "ཀྱི"].sort());
  });

  it("drops an unsure Tibetan place (advice only) on a dictionary word", { timeout: 30_000 }, async () => {
    const text = "This is the first line of the note. ཁོ་གཀོན་པོ་རེད།"; // flags གཀོན (ORTH-08)
    const plain = await basicCheck(fakeHarper, text);
    const flag = plain.possibleIssues!.find((p) => p.rule_id === "ORTH-08")!;
    expect(flag).toBeDefined();
    const withWords = await basicCheck(fakeHarper, text, ["གཀོན"]);
    expect(withWords.possibleIssues!.find((p) => p.rule_id === "ORTH-08")).toBeUndefined();
  });

  it("gives an identical answer with no words, an empty list, or words not in the text", async () => {
    for (const text of ["We saw Samye and a apple.", `We went to Samye and ate a apple there. ${TIBETAN}`, TIBETAN, ""]) {
      const plain = await basicCheck(fakeHarper, text);
      expect(await basicCheck(fakeHarper, text, [])).toEqual(plain);
      expect(await basicCheck(fakeHarper, text, ["Lhasa", "ལྷ་ས"])).toEqual(plain);
    }
  });

  it("keeps englishSkipped when Harper fails", async () => {
    const broken = async (): Promise<Linter> => ({ lint: async () => Promise.reject(new Error("no wasm")) });
    const r = await basicCheck(broken, `We went to Samye and ate a apple there. ${TIBETAN}`, ["གི"]);
    expect(r).toMatchObject({ englishSkipped: true, corrections: [] });
  });
});

describe("tibetanQuickCheck with a personal dictionary (the phones)", () => {
  it("drops the fix of a dictionary word; no words changes nothing", () => {
    expect(tibetanQuickCheck(TIBETAN).corrections.map((c) => c.replacement)).toEqual(["ཀྱི"]);
    expect(tibetanQuickCheck(TIBETAN, ["གི"]).corrections).toEqual([]);
    expect(tibetanQuickCheck(TIBETAN, [])).toEqual(tibetanQuickCheck(TIBETAN));
  });
});

describe("importDictionaryWords (Harper's word list)", () => {
  it("gives Harper the English entries with their possessives, never Tibetan or invalid ones", () => {
    expect(harperWordsFor(["Samye", "momo", "བསམ་ཡས", "Dalai Lama", "Samye"])).toEqual(["Samye", "Samye's", "Samye’s", "momo", "momo's", "momo’s"]);
  });

  it("imports only the new words when words are added, and starts again when one is removed", async () => {
    const harper: HarperWordList = { importWords: vi.fn(async () => {}), clearWords: vi.fn(async () => {}) };
    await importDictionaryWords(harper, ["Samye"]);
    expect(harper.importWords).toHaveBeenLastCalledWith(["Samye", "Samye's", "Samye’s"]);
    await importDictionaryWords(harper, ["Samye", "Zorbex"], ["Samye"]);
    expect(harper.importWords).toHaveBeenLastCalledWith(["Zorbex", "Zorbex's", "Zorbex’s"]);
    await importDictionaryWords(harper, ["Samye", "Zorbex", "བསམ་ཡས"], ["Samye", "Zorbex"]);
    expect(harper.importWords).toHaveBeenCalledTimes(2); // nothing new for Harper
    expect(harper.clearWords).not.toHaveBeenCalled();
    await importDictionaryWords(harper, ["Zorbex"], ["Samye", "Zorbex"]);
    expect(harper.clearWords).toHaveBeenCalledTimes(1);
    expect(harper.importWords).toHaveBeenLastCalledWith([...himalayanWords(), "Zorbex", "Zorbex's", "Zorbex’s"]);
  });

  it("with the real Harper: a word is no longer misspelt once added, and is again once removed", { timeout: 60_000 }, async () => {
    const harper = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
    await harper.setup();
    await harper.importWords(himalayanWords());
    const spelling = async (text: string) => (await harper.lint(text, { language: "plaintext" })).filter((l) => l.lint_kind() === "Spelling").map((l) => text.slice(l.span().start, l.span().end));
    const text = "Tenzin met Zorbex at Zorbex's house.";
    expect(await spelling(text)).toEqual(expect.arrayContaining(["Zorbex"]));
    expect(await spelling(text)).not.toContain("Tenzin");

    await importDictionaryWords(harper, ["Zorbex"]);
    expect(await spelling(text)).toEqual([]);

    await importDictionaryWords(harper, [], ["Zorbex"]);
    expect(await spelling(text)).toContain("Zorbex");
    expect(await spelling(text)).not.toContain("Tenzin"); // the Himalayan list came back after clearWords
  });
});
