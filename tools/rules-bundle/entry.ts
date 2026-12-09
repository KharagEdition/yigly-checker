// The one-file rules bundle the phones run in an embedded JS engine (QuickJS on Android, later
// JavaScriptCore on iOS). JSON in, JSON out: the host passes strings (plain text, or JSON for a list or
// an object; numbers as numbers) and reads one JSON string, so no objects cross the bridge. Built by
// build.mjs into shared/rules-bundle/yigly-rules.min.js.
//
//   YiglyRules.split(text)                          -> JSON of splitByScript(text)
//   YiglyRules.tibetanQuickCheck(text, words?)      -> JSON { original, corrections, possibleIssues }; words = JSON string[]
//
// The English (and whole) basic check with Harper's lints from the host (Android: native harper-core,
// the same version as harper.js; contract shared/rule-fixtures/english-basic-check.json):
//
//   YiglyRules.harperPlan(text)                     -> JSON { inputs: string[], starts: number[], mixed }: the texts Harper must lint, in order
//   YiglyRules.basicCheckFromLints(text, lints, words?) -> JSON of basicCheck's answer; lints = JSON [ [lint] | null ] for each input,
//                                                      lint = { kind, start, end, message, suggestions: [{ kind, text }] } (UTF-16 spans)
//   YiglyRules.himalayanWords()                     -> JSON string[]: the words Harper is given at setup (names, places, everyday words)
//   YiglyRules.harperWordsFor(words)                -> JSON string[]: the personal dictionary's words for Harper (English, with possessives)
//
// The personal dictionary (shared/basic-check/dictionary.ts; contract shared/rule-fixtures/dictionary.json):
//
//   YiglyRules.filterAnswer(text, answer, words)    -> JSON of the answer without what touches a word; answer = JSON { corrections, possibleIssues? }
//   YiglyRules.findWords(text, words)               -> JSON [{ word, start, end }]
//   YiglyRules.wordsInText(text, words, max?)       -> JSON string[]: the words to send with an AI check
//   YiglyRules.validateWord(raw)                    -> JSON { ok: true, word, script } | { ok: false, problem }
//   YiglyRules.wordFromSpan(span)                   -> JSON string | null
//   YiglyRules.applyListOps(words, ops, max?)       -> JSON { words, rejected: [{ word, problem }] }; ops = JSON { add?, remove? };
//                                                      max = the account's limit (the server's `limit`), Free's when left out
//   YiglyRules.emptyDismissals()                    -> JSON { entries, never }
//   YiglyRules.noteDismissal(state, word, textKey, now) -> JSON state; state = JSON, now = ms since the epoch
//   YiglyRules.shouldOffer(state, word)             -> JSON true | false
//   YiglyRules.answerOffer(state, word, answer, now) -> JSON state; answer = "add" | "not_now" | "never"
//
// iOS only (layer 2 of the keyboard's English checking; the other apps keep Harper and must not call it):
//
//   YiglyRules.englishRules(text)                   -> JSON { original, corrections }: a few sure English fixes of our own
//                                                      (shared/basic-check/english-rules.ts; contract shared/rule-fixtures/english-rules.json)
//
// A malformed JSON argument throws (a bug in the host, never hidden as "no words").
import { splitByScript } from "../../shared/basic-check/split";
import { tibetanQuickCheck } from "../../shared/basic-check/quick";
import { basicCheckFromLints, harperPlan } from "../../shared/basic-check/basic";
import type { LintLike } from "../../shared/basic-check/harper-lints";
import { harperWordsFor } from "../../shared/basic-check/harper-words";
import { himalayanWords } from "../../shared/basic-check/words";
import { englishRules } from "../../shared/basic-check/english-rules";
import {
  answerOffer,
  applyListOps,
  DICTIONARY_LIMITS,
  emptyDismissals,
  filterAnswer,
  findWords,
  noteDismissal,
  shouldOffer,
  validateWord,
  wordFromSpan,
  wordsInText,
  type DismissalState,
} from "../../shared/basic-check/dictionary";

/** A JSON array of strings; undefined (the argument left out) is no words. */
function words(json: string | undefined): string[] {
  return json === undefined ? [] : strings(JSON.parse(json), "words");
}

function strings(list: unknown, what: string): string[] {
  if (!Array.isArray(list) || !list.every((w) => typeof w === "string")) throw new TypeError(`${what}: expected a JSON array of strings`);
  return list;
}

function object<T>(json: string, what: string): T {
  const value: unknown = JSON.parse(json);
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new TypeError(`${what}: expected a JSON object`);
  return value as T;
}

function dismissals(json: string): DismissalState {
  const state = object<DismissalState>(json, "state");
  if (!Array.isArray(state.entries) || !Array.isArray(state.never)) throw new TypeError("state: expected { entries, never }");
  return state;
}

/** One lint as the host sends it, read through harper.js's Lint methods (the filter's LintLike). */
interface HostLint {
  kind: string;
  start: number;
  end: number;
  message: string;
  suggestions: { kind: number; text: string }[];
}

function lintLike(l: HostLint): LintLike {
  if (typeof l?.kind !== "string" || !Number.isInteger(l.start) || !Number.isInteger(l.end) || typeof l.message !== "string" || !Array.isArray(l.suggestions)) {
    throw new TypeError("lints: expected { kind, start, end, message, suggestions }");
  }
  const suggestions = l.suggestions.map((s) => {
    if (!Number.isInteger(s?.kind) || typeof s.text !== "string") throw new TypeError("lints: expected a suggestion { kind, text }");
    return { kind: () => s.kind, get_replacement_text: () => s.text };
  });
  return { lint_kind: () => l.kind, span: () => ({ start: l.start, end: l.end }), message: () => l.message, suggestions: () => suggestions };
}

function lintLists(json: string): (LintLike[] | null)[] {
  const value: unknown = JSON.parse(json);
  if (!Array.isArray(value)) throw new TypeError("lints: expected a JSON array (one entry per input)");
  return value.map((list) => {
    if (list === null) return null;
    if (!Array.isArray(list)) throw new TypeError("lints: expected an array of lints or null");
    return list.map((l) => lintLike(l as HostLint));
  });
}

const offerAnswers = ["add", "not_now", "never"] as const;

const api = {
  split: (text: string): string => JSON.stringify(splitByScript(text)),
  tibetanQuickCheck: (text: string, wordsJson?: string): string => JSON.stringify(tibetanQuickCheck(text, words(wordsJson))),

  harperPlan: (text: string): string => JSON.stringify(harperPlan(text)),
  basicCheckFromLints: (text: string, lintsJson: string, wordsJson?: string): string =>
    JSON.stringify(basicCheckFromLints(text, lintLists(lintsJson), words(wordsJson))),
  himalayanWords: (): string => JSON.stringify(himalayanWords()),
  harperWordsFor: (wordsJson: string): string => JSON.stringify(harperWordsFor(words(wordsJson))),

  filterAnswer: (text: string, answerJson: string, wordsJson: string): string => {
    const answer = object<{ corrections: unknown; possibleIssues?: unknown }>(answerJson, "answer");
    if (!Array.isArray(answer.corrections) || (answer.possibleIssues !== undefined && !Array.isArray(answer.possibleIssues))) {
      throw new TypeError("answer: expected { corrections: [], possibleIssues?: [] }");
    }
    return JSON.stringify(filterAnswer(text, answer as { corrections: []; possibleIssues?: [] }, words(wordsJson)));
  },
  findWords: (text: string, wordsJson: string): string => JSON.stringify(findWords(text, words(wordsJson))),
  wordsInText: (text: string, wordsJson: string, max?: number): string => JSON.stringify(wordsInText(text, words(wordsJson), max)),
  validateWord: (raw: string): string => JSON.stringify(validateWord(raw)),
  wordFromSpan: (span: string): string => JSON.stringify(wordFromSpan(span)),
  applyListOps: (wordsJson: string, opsJson: string, max?: number): string => {
    const ops = object<{ add?: unknown; remove?: unknown }>(opsJson, "ops");
    const add = ops.add === undefined ? undefined : strings(ops.add, "ops.add");
    const remove = ops.remove === undefined ? undefined : strings(ops.remove, "ops.remove");
    return JSON.stringify(applyListOps(words(wordsJson), { add, remove }, max ?? DICTIONARY_LIMITS.defaultMaxWords));
  },
  emptyDismissals: (): string => JSON.stringify(emptyDismissals()),
  noteDismissal: (stateJson: string, word: string, textKey: string, now: number): string =>
    JSON.stringify(noteDismissal(dismissals(stateJson), word, textKey, now)),
  shouldOffer: (stateJson: string, word: string): string => JSON.stringify(shouldOffer(dismissals(stateJson), word)),
  answerOffer: (stateJson: string, word: string, answer: string, now: number): string => {
    if (!(offerAnswers as readonly string[]).includes(answer)) throw new TypeError(`answer: expected one of ${offerAnswers.join(", ")}`);
    return JSON.stringify(answerOffer(dismissals(stateJson), word, answer as (typeof offerAnswers)[number], now));
  },

  // iOS only: see the header.
  englishRules: (text: string): string => JSON.stringify(englishRules(text)),
};

(globalThis as unknown as { YiglyRules: typeof api }).YiglyRules = api;
