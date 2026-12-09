// The basic check on text that mixes English and Tibetan: each script goes to its own engine
// (Harper for English, the Tibetan rules for Tibetan), real engines, no fakes.
import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { describe, expect, it } from "vitest";
import { basicCheck, MAX_HARPER_RUNS, MIN_LATIN_WORDS_IN_MIXED_TEXT, type Linter } from "../../../src/bg/basic";
import { replaceRange } from "../../../src/core/issue";

const harper = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
const linter = async (): Promise<Linter> => ({ lint: (t) => harper.lint(t, { language: "plaintext" }) });

type Edit = { start_index?: number; end_index?: number; replacement?: string; original?: string };
/** The text with every sure fix applied, back to front, as the extension does on "fix all". */
function applyAll(text: string, corrections: Edit[]): string {
  let out = text;
  for (const c of [...corrections].sort((a, b) => b.start_index! - a.start_index!)) out = replaceRange(out, c.start_index!, c.end_index!, c.replacement!);
  return out;
}

const WRONG_TIBETAN = "ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག"; // སཀད → སྐད, a sure fix
const RIGHT_TIBETAN = "བཀྲ་ཤིས་བདེ་ལེགས།";

describe("basicCheck on mixed English and Tibetan", () => {
  it("fixes the English before and after a Tibetan sentence, with offsets in the whole text", { timeout: 30_000 }, async () => {
    const text = `I have a apple. ${RIGHT_TIBETAN} She bought a umbrella yesterday.`;
    const r = await basicCheck(linter, text);
    expect(r.corrections!.map((c) => text.slice(c.start_index, c.end_index))).toEqual(["a", "a"]);
    expect(applyAll(text, r.corrections!)).toBe(`I have an apple. ${RIGHT_TIBETAN} She bought an umbrella yesterday.`);
  });

  it("fixes the Tibetan inside an English sentence, and Harper never sees it", { timeout: 30_000 }, async () => {
    const seen: string[] = [];
    const spy = async (): Promise<Linter> => ({ lint: async (t) => (seen.push(t), harper.lint(t, { language: "plaintext" })) });
    const text = `Please read this note about it, and then ${WRONG_TIBETAN} is what he said to me.`;
    const r = await basicCheck(spy, text);
    expect(applyAll(text, r.corrections!)).toBe(text.replace("སཀད", "སྐད"));
    expect(seen.length).toBeGreaterThan(0);
    for (const t of seen) expect(t).not.toMatch(/[\u0F00-\u0FFF]/);
  });

  it("gives English and Tibetan fixes in one answer, in order, without overlap", { timeout: 30_000 }, async () => {
    const text = `I have a apple. ${WRONG_TIBETAN} She bought a umbrella.`;
    const r = await basicCheck(linter, text);
    expect(r.corrections).toHaveLength(3);
    const starts = r.corrections!.map((c) => c.start_index!);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(applyAll(text, r.corrections!)).toBe(`I have an apple. ${WRONG_TIBETAN.replace("སཀད", "སྐད")} She bought an umbrella.`);
    expect(Array.isArray(r.possibleIssues)).toBe(true);
  });

  it("maps possible issues to the whole text too", { timeout: 30_000 }, async () => {
    const lead = "This is the first line of the note. ";
    const tib = "ཁོ་གཀོན་པོ་རེད།"; // flags གཀོན (ORTH-08)
    const r = await basicCheck(linter, lead + tib);
    const flag = r.possibleIssues!.find((p) => p.rule_id === "ORTH-08")!;
    expect(flag).toBeDefined();
    expect((lead + tib).slice(flag.start_index, flag.end_index)).toBe("གཀོན");
  });

  it("does not check a short English word inside Tibetan (a name or brand), but does check a sentence", { timeout: 30_000 }, async () => {
    expect(MIN_LATIN_WORDS_IN_MIXED_TEXT).toBe(3);
    const short = await basicCheck(linter, `${RIGHT_TIBETAN} alot ${RIGHT_TIBETAN}`);
    expect(short.corrections).toEqual([]);
    const sentence = await basicCheck(linter, `${RIGHT_TIBETAN} There is alot of work here ${RIGHT_TIBETAN}`);
    expect(sentence.corrections!.map((c) => c.replacement)).toEqual(["a lot"]);
  });

  it("checks short English text when there is no Tibetan at all (as before)", { timeout: 30_000 }, async () => {
    const r = await basicCheck(linter, "alot");
    expect(r.corrections!.map((c) => c.replacement)).toEqual(["a lot"]);
    expect(r.possibleIssues).toBeUndefined();
  });

  it("leaves Wylie (Tibetan in Latin letters), names and other scripts alone", { timeout: 30_000 }, async () => {
    for (const text of ["bkra shis bde legs, thugs rje che", "bkra shis bde legs bla ma sangs rgyas", "Tashi Delek my friend", `${RIGHT_TIBETAN} नमस्ते 你好 ${RIGHT_TIBETAN}`]) {
      expect((await basicCheck(linter, text)).corrections, text).toEqual([]);
    }
  });

  it("keeps the English check on a sentence written after Tibetan, with no capital-letter noise", { timeout: 30_000 }, async () => {
    const r = await basicCheck(linter, `${RIGHT_TIBETAN} he is happy and she go home`);
    for (const c of r.corrections!) expect(c.error_type).not.toBe("spelling");
  });

  // Regression: each Tibetan run was checked as a text of its own, so the rules for the end of a text
  // fired where the English started (a shad added mid-sentence, as a sure fix Accept all applies).
  it.each([
    ["an English phrase in brackets", "ངས་དེབ་འདི་ཀློག་པ་ཡིན་ (I read this book) ཞེས་བྲིས་སོང་།"],
    ["a name inside the sentence", "ཁོང་སློབ་གྲྭར་ཕྱིན་སོང Google Maps བེད་སྤྱོད་བྱས་ནས།"],
  ])("adds no shad in the middle of a Tibetan sentence with %s", { timeout: 30_000 }, async (_name, text) => {
    const r = await basicCheck(linter, text);
    expect(r.corrections).toEqual([]);
    for (const p of r.possibleIssues!) expect(p.rule_id).not.toMatch(/^PUNCT/);
  });

  it("still adds the shad at the real end of a Tibetan sentence that follows English", { timeout: 30_000 }, async () => {
    const text = "I read this book yesterday. ང་ཚོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད";
    const r = await basicCheck(linter, text);
    expect(applyAll(text, r.corrections!)).toBe(`${text}།`);
  });

  // English-only text is never split: Harper reads it whole, with its leading spaces and numbers and any
  // letter of another script (π, Cyrillic) inside, exactly as before the split existed.
  it.each([
    ["leading spaces and a number", "   3 friends came, and I have a apple for each."],
    ["a Greek letter inside", "The value of π is close to 3, and this is a example of it."],
  ])("sends English-only text with %s to Harper whole", { timeout: 30_000 }, async (_name, text) => {
    const seen: string[] = [];
    const spy = async (): Promise<Linter> => ({ lint: async (t) => (seen.push(t), harper.lint(t, { language: "plaintext" })) });
    const r = await basicCheck(spy, text);
    expect(seen).toEqual([text]);
    expect(applyAll(text, r.corrections!)).toBe(text.replace(" a apple", " an apple").replace(" a example", " an example"));
    expect(r.possibleIssues).toBeUndefined();
  });

  it(`checks at most ${MAX_HARPER_RUNS} English sentences of a mixed text with Harper`, async () => {
    let calls = 0;
    const counting = async (): Promise<Linter> => ({ lint: async () => (calls++, []) });
    const text = Array.from({ length: MAX_HARPER_RUNS + 5 }, (_, i) => `This is sentence number ${i}. ${RIGHT_TIBETAN}`).join(" ");
    expect(text.length).toBeLessThan(5000);
    await basicCheck(counting, text);
    expect(MAX_HARPER_RUNS).toBe(20);
    expect(calls).toBe(MAX_HARPER_RUNS);
  });

  // Regression: the Tibetan run took the English sentence's full stop, so the Tibetan rules flagged it
  // as Western punctuation in Tibetan (PUNCT-11).
  it.each([".", "?", "!", ",", ";"])("does not flag the English %s after a Tibetan word in an English sentence", { timeout: 30_000 }, async (mark) => {
    const text = `In Tibetan we say བཀྲ་ཤིས་བདེ་ལེགས${mark} Then we left the room together.`;
    const r = await basicCheck(linter, text);
    expect(r.possibleIssues!.filter((p) => p.rule_id === "PUNCT-11")).toEqual([]);
    expect(r.corrections).toEqual([]);
  });

  it("still flags Western punctuation inside Tibetan text", { timeout: 30_000 }, async () => {
    const text = "ཁོང་ནི་སློབ་ཕྲུག་ཡིན. Google ང་ཚོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད།";
    const r = await basicCheck(linter, text);
    expect(r.possibleIssues!.filter((p) => p.rule_id === "PUNCT-11").map((p) => text.slice(p.start_index, p.end_index))).toEqual(["."]);
  });
});
