// The personal dictionary's matcher, as every client imports it (shared/basic-check/dictionary.ts, a
// re-export of the backend's module), against the shared contract shared/rule-fixtures/dictionary.json.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  answerOffer,
  applyListOps,
  emptyDismissals,
  filterAnswer,
  findWords,
  noteDismissal,
  shouldOffer,
  validateWord,
  wordFromSpan,
  type DismissalState,
} from "../../../../shared/basic-check/dictionary";

type Edit = { start_index?: number; end_index?: number; replacement?: string; group_id?: string; options?: string[] };
interface Fixtures {
  validate: { input: string; ok: boolean; word?: string; script?: string; problem?: string }[];
  wordFromSpan: { span: string; word: string | null }[];
  find: { name: string; text: string; words: string[]; matches: [number, number, string][] }[];
  filter: { name: string; text: string; words: string[]; corrections: Edit[]; keepCorrections: number[]; possibleIssues?: Edit[]; keepPossible?: number[] }[];
  listOps: { name: string; words: string[]; add: string[]; remove: string[]; max: number; result: string[]; rejected: [string, string][] }[];
  dismissals: { name: string; steps: [string, string, string, number][]; offer: Record<string, boolean> }[];
}
const fixtures = JSON.parse(readFileSync(resolve(process.cwd(), "../shared/rule-fixtures/dictionary.json"), "utf8")) as Fixtures;

describe("shared/rule-fixtures/dictionary.json through shared/basic-check/dictionary.ts", () => {
  it.each(fixtures.validate.map((c) => [JSON.stringify(c.input), c] as const))("validate %s", (_, c) => {
    expect(validateWord(c.input)).toEqual(c.ok ? { ok: true, word: c.word, script: c.script } : { ok: false, problem: c.problem });
  });

  it.each(fixtures.wordFromSpan.map((c) => [c.span, c] as const))("wordFromSpan %s", (_, c) => {
    expect(wordFromSpan(c.span)).toBe(c.word);
  });

  it.each(fixtures.find.map((c) => [c.name, c] as const))("find: %s", (_, c) => {
    expect(findWords(c.text, c.words).map((m) => [m.start, m.end, m.word])).toEqual(c.matches);
  });

  it.each(fixtures.filter.map((c) => [c.name, c] as const))("filter: %s", (_, c) => {
    const out = filterAnswer(c.text, { corrections: c.corrections, possibleIssues: c.possibleIssues }, c.words);
    expect(out.corrections).toEqual(c.keepCorrections.map((i) => c.corrections[i]));
    if (c.possibleIssues) expect(out.possibleIssues).toEqual(c.keepPossible!.map((i) => c.possibleIssues![i]));
  });

  it.each(fixtures.listOps.map((c) => [c.name, c] as const))("list: %s", (_, c) => {
    const out = applyListOps(c.words, { add: c.add, remove: c.remove }, c.max);
    expect(out.words).toEqual(c.result);
    expect(out.rejected.map((r) => [r.word, r.problem])).toEqual(c.rejected);
  });

  it.each(fixtures.dismissals.map((c) => [c.name, c] as const))("dismissals: %s", (_, c) => {
    let state: DismissalState = emptyDismissals();
    for (const [op, word, textKey, now] of c.steps) {
      state = op === "dismiss" ? noteDismissal(state, word, textKey, now) : answerOffer(state, word, op as "add" | "not_now" | "never", now);
    }
    for (const [word, expected] of Object.entries(c.offer)) expect(shouldOffer(state, word)).toBe(expected);
  });
});
