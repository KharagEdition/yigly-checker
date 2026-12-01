// Regression tests for the instant check finding nothing in ordinary English (owner report,
// 2026-11-30): the desktop card said "No suggestions" on a paragraph with misspelt words and
// sentences starting lowercase. Harper found them, but only Grammar, Miscellaneous, Redundancy, Usage
// and BoundaryError were shown, so its Spelling and Capitalization lints were all dropped.
// Now: misspelt lowercase words are possible issues with Harper's options (spellingIssues), and more
// rule groups are fixes (BASIC_KINDS), with guards for names, loan words, code and Wylie.
import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { describe, expect, it } from "vitest";
import { himalayanWords } from "../../../../shared/basic-check/words";
import { basicCheck, BASIC_KINDS, looksEnglish, MAX_SPELLING_OPTIONS, spellingIssues, toCorrections, type LintLike, type Linter } from "../../../src/bg/basic";

/** A fake harper.js lint; `suggestions` are [kind, text] pairs (0 replace, 1 remove, 2 insert after). */
function lint(kind: string, start: number, end: number, suggestions: [number, string][] = [], message = "msg"): LintLike {
  return {
    lint_kind: () => kind,
    span: () => ({ start, end }),
    message: () => message,
    suggestions: () => suggestions.map(([k, t]) => ({ kind: () => k, get_replacement_text: () => t })),
  };
}
const at = (text: string, word: string, from = 0): [number, number] => {
  const i = text.indexOf(word, from);
  return [i, i + word.length];
};
const spell = (text: string, word: string, options: string[] = []) => lint("Spelling", ...at(text, word), options.map((o): [number, string] => [0, o]), `Did you mean to spell \`${word}\` this way?`);

describe("rule groups shown as fixes", () => {
  it("shows capitals, agreement, punctuation and repeated words; still not typo splits, word choice, style or dialect", () => {
    for (const k of ["Capitalization", "Agreement", "Punctuation", "Repetition", "Eggcorn", "Malapropism", "Nonstandard", "WordOrder"]) expect(BASIC_KINDS.has(k), k).toBe(true);
    for (const k of ["Spelling", "Typo", "WordChoice", "Style", "Regionalism", "Enhancement", "Readability", "Formatting"]) expect(BASIC_KINDS.has(k), k).toBe(false);
    const text = "what is the the plan";
    const out = toCorrections(text, [lint("Capitalization", 0, 4, [[0, "What"]]), lint("Repetition", 8, 15, [[0, "the"]]), lint("Typo", 16, 20, [[0, "pl an"]])]);
    expect(out.map((c) => [c.original, c.replacement])).toEqual([
      ["what", "What"],
      ["the the", "the"],
    ]);
  });

  it("does not turn a name into an acronym, but does capitalise i", () => {
    const text = "Ama said i can go";
    const out = toCorrections(text, [lint("Capitalization", 0, 3, [[0, "AMA"]]), lint("Capitalization", 9, 10, [[0, "I"]])]);
    expect(out.map((c) => c.replacement)).toEqual(["I"]);
  });

  it("midSentence: no capital on the first word of a run that continues a sentence", () => {
    const text = " is what he said.";
    const lints = [lint("Capitalization", 1, 3, [[0, "Is"]])];
    expect(toCorrections(text, lints, { midSentence: true })).toEqual([]);
    expect(toCorrections(text, lints)).toHaveLength(1);
  });
});

describe("spellingIssues", () => {
  it("flags a misspelt lowercase word with up to three of Harper's options, as a possible issue", () => {
    const text = "we run the tests loally today";
    const [p, ...rest] = spellingIssues(text, [spell(text, "loally", ["locally", "lolly", "loyally", "loudly"])]);
    expect(rest).toEqual([]);
    expect(p).toEqual({
      rule_id: "harper:spelling",
      error_type: "spelling",
      original: "loally",
      options: ["locally", "lolly", "loyally"],
      start_index: text.indexOf("loally"),
      end_index: text.indexOf("loally") + 6,
      explanation: "Did you mean to spell “loally” this way?",
    });
    expect(p!.options).toHaveLength(MAX_SPELLING_OPTIONS);
  });

  it("flags a word Harper has no suggestion for as advice only", () => {
    const text = "how confident are we writebreuslt and so on";
    expect(spellingIssues(text, [spell(text, "writebreuslt")]).map((p) => [p.original, p.options])).toEqual([["writebreuslt", []]]);
  });

  it("leaves names, short words and words Harper knows with a capital alone", () => {
    const text = "Tenzin and ai visited the gompa";
    const lints = [spell(text, "Tenzin", ["Tenpin"]), spell(text, "ai", ["a"]), spell(text, "gompa", ["Gompa", "comma"])];
    expect(spellingIssues(text, lints)).toEqual([]);
  });

  it("leaves code, links, addresses, file names, tags and words with digits alone", () => {
    for (const [text, word] of [
      ["mail me at tashi@exmple.com now", "exmple"],
      ["open https://yigly.app/setings please", "setings"],
      ["see src/lib/rulez.ts first", "rulez"],
      ["the file rulez.ts is new", "rulez"],
      ["call it my_varible here", "varible"],
      ["tag it #yigly2 now", "yigly"],
      ["read C:\\Users\\tashi\\docx later", "docx"],
    ] as const) {
      expect(spellingIssues(text, [spell(text, word, ["x"])]), text).toEqual([]);
    }
  });

  it("does not flag a word a fix already covers, nor the same word twice", () => {
    const text = "there are alot of thngs to do in the town";
    const fixes = toCorrections(text, [lint("BoundaryError", ...at(text, "alot"), [[0, "a lot"]])]);
    const out = spellingIssues(text, [spell(text, "alot", ["allot"]), spell(text, "thngs", ["things"]), spell(text, "thngs", ["thongs"])], fixes);
    expect(out.map((p) => [p.original, p.options])).toEqual([["thngs", ["things"]]]);
  });
});

describe("looksEnglish", () => {
  it("is false when half or more of the words are unknown (Wylie, Nepali), true for English with typos", () => {
    const wylie = "bkra shis bde legs, thugs rje che";
    expect(looksEnglish(wylie, [spell(wylie, "bde"), spell(wylie, "rje"), spell(wylie, "che"), lint("Typo", 5, 9)])).toBe(false);
    const english = "we nee dto run the tests loally";
    expect(looksEnglish(english, [spell(english, "dto"), spell(english, "loally")])).toBe(true);
    expect(toCorrections(wylie, [lint("Capitalization", 0, 4, [[0, "Bkra"]]), spell(wylie, "bde"), spell(wylie, "rje"), spell(wylie, "che"), lint("Typo", 5, 9)])).toEqual([]);
    expect(spellingIssues(wylie, [spell(wylie, "bde", ["bade"]), spell(wylie, "rje"), spell(wylie, "che"), lint("Typo", 5, 9)])).toEqual([]);
  });
});

describe("a typo-heavy line with the real Harper (owner report: no underline at all)", () => {
  const harper = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
  const ready = harper.setup().then(() => harper.importWords(himalayanWords()));
  const linter = async (): Promise<Linter> => {
    await ready;
    return { lint: (t) => harper.lint(t, { language: "plaintext" }) };
  };
  const spelt = async (text: string) => ((await basicCheck(linter, text)).possibleIssues ?? []).map((p) => p.original);

  it("flags the misspelt words although most words are unknown", { timeout: 60_000 }, async () => {
    // "windoes" is a Typo lint to Harper ("win does"), which is not shown.
    expect(await spelt("so whcih windoes speeling chekcing scrreenhot flickeing appd chrashed")).toEqual(["whcih", "speeling", "chekcing", "scrreenhot", "flickeing", "appd", "chrashed"]);
    expect(await spelt("whcih speeling chekcing invistigate chrashed suggeting scrreenhot flickeing")).toHaveLength(8);
  });

  it("still shows nothing for other languages in Latin letters", { timeout: 60_000 }, async () => {
    for (const text of [
      "bkra shis bde legs, thugs rje che",
      "kyerang kusu debo yinbe",
      "tashi delek kusho la, kerang kusu debo yinpe",
      "aap kaise ho mera naam kya hai",
      "mujhe nahi pata ki wo kahan gaya",
      "ma timilai maya garchu",
      "je ne sais pas ce que tu veux dire",
      "la situacion economica es muy importante",
      "una solucion diferente para este problema",
      "necesitamos informacion adicional sobre el documento",
      "die organisation braucht neue informationen",
      "saya tidak tahu apa yang kamu maksud",
      "habari yako leo rafiki yangu",
    ]) {
      const r = await basicCheck(linter, text);
      expect(r.corrections, text).toEqual([]);
      expect(r.possibleIssues ?? [], text).toEqual([]);
    }
  });
});

describe("basicCheck with a fake Harper", () => {
  it("returns spelling as possibleIssues next to the fixes, and the personal dictionary removes a word", async () => {
    const text = "what we need is to test loally";
    const lints = [lint("Capitalization", 0, 4, [[0, "What"]]), spell(text, "loally", ["locally"])];
    const linter = async (): Promise<Linter> => ({ lint: async () => lints });
    const r = await basicCheck(linter, text);
    expect(r.corrections.map((c) => c.replacement)).toEqual(["What"]);
    expect(r.possibleIssues?.map((p) => p.original)).toEqual(["loally"]);
    expect((await basicCheck(linter, text, ["loally"])).possibleIssues ?? []).toEqual([]);
  });

  it("an answer with no spelling issue keeps its old shape (no possibleIssues)", async () => {
    const r = await basicCheck(async () => ({ lint: async () => [lint("Miscellaneous", 2, 3, [[0, "an"]])] }), "I a apple");
    expect(r).toEqual({ original: "I a apple", corrections: [expect.objectContaining({ replacement: "an" })] });
  });

  it("mixed text: English spelling is shifted into the whole text, and a run after Tibetan mid-sentence keeps its lowercase", async () => {
    const tib = "ཁོང་གི་བོད་སྐད་ཡག་པོ་འདུག";
    const text = `Please read this note, and then ${tib} is what he sayd to me.`;
    const linter = async (): Promise<Linter> => ({
      lint: async (t: string) => {
        const out: LintLike[] = [];
        if (t.startsWith(" is")) out.push(lint("Capitalization", 1, 3, [[0, "Is"]]));
        const i = t.indexOf("sayd");
        if (i >= 0) out.push(lint("Spelling", i, i + 4, [[0, "said"]]));
        return out;
      },
    });
    const r = await basicCheck(linter, text);
    expect(r.corrections.filter((c) => c.replacement === "Is")).toEqual([]);
    const p = r.possibleIssues!.find((x) => x.original === "sayd")!;
    expect(text.slice(p.start_index!, p.end_index!)).toBe("sayd");
  });
});

describe("the owner's example with the real Harper (British, names list)", () => {
  const harper = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
  const ready = harper.setup().then(() => harper.importWords(himalayanWords()));
  const linter = async (): Promise<Linter> => {
    await ready;
    return { lint: (t) => harper.lint(t, { language: "plaintext" }) };
  };
  const EXAMPLE =
    "what we nee dto do is we nee dto run all the test case loally with rule base only and other column as rulebase + ai and then we can score it. like how confident are we writebreuslt and so on. so this way we can ask review to review it and see how confident are they with our cases. and is tere any thing we can fix here.";

  it("finds the misspelt words and the lowercase sentence starts (it found nothing before)", { timeout: 60_000 }, async () => {
    const r = await basicCheck(linter, EXAMPLE);
    expect(r.corrections.map((c) => `${c.original}→${c.replacement}`)).toEqual(["what→What", "like→Like", "and→And"]);
    const spelling = (r.possibleIssues ?? []).map((p) => p.original);
    expect(spelling).toEqual(["dto", "dto", "loally", "writebreuslt", "tere"]);
    const options = Object.fromEntries((r.possibleIssues ?? []).map((p) => [p.original, p.options]));
    expect(options.loally?.[0]).toBe("locally");
    expect(options.tere?.[0]).toBe("there");
    for (const p of r.possibleIssues ?? []) expect(EXAMPLE.slice(p.start_index!, p.end_index!)).toBe(p.original);
  });

  it("still leaves names, foods, places, British spelling and everyday South Asian words alone", { timeout: 60_000 }, async () => {
    for (const text of [
      "Tenzin and Pema ate momos in Dharamsala during Losar.",
      "Our neighbour's colour scheme is lovely; we organised a party.",
      "We visited the gompa and drank chai with roti and paneer after the puja.",
      "Please email tashi@example.com or open src/lib/rules.ts now.",
    ]) {
      const r = await basicCheck(linter, text);
      expect(r.corrections, text).toEqual([]);
      expect(r.possibleIssues ?? [], text).toEqual([]);
    }
  });

  it("catches the classic misspellings and a repeated word", { timeout: 60_000 }, async () => {
    const r = await basicCheck(linter, "i recieve alot of mail and the the post is late tomorow.");
    expect(r.corrections.map((c) => `${c.original}→${c.replacement}`)).toEqual(["i→I", "alot→a lot", "the the→the"]);
    expect((r.possibleIssues ?? []).map((p) => `${p.original}→${p.options?.[0]}`)).toEqual(["recieve→receive", "tomorow→tomorrow"]);
  });
});
