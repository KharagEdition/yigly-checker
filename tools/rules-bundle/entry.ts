// The one-file rules bundle the phones run in an embedded JS engine (QuickJS on Android, later
// JavaScriptCore on iOS). JSON in, JSON out: the host passes strings (plain text, or JSON for a list or
// an object; numbers as numbers) and reads one JSON string, so no objects cross the bridge. Built by
// build.mjs into shared/rules-bundle/yigly-rules.min.js.
//
//   YiglyRules.split(text)                          -> JSON of splitByScript(text)
//   YiglyRules.tibetanQuickCheck(text, words?)      -> JSON { original, corrections, possibleIssues }; words = JSON string[]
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
// A malformed JSON argument throws (a bug in the host, never hidden as "no words").
import { splitByScript } from "../../shared/basic-check/split";
import { tibetanQuickCheck } from "../../shared/basic-check/quick";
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

const offerAnswers = ["add", "not_now", "never"] as const;

const api = {
  split: (text: string): string => JSON.stringify(splitByScript(text)),
  tibetanQuickCheck: (text: string, wordsJson?: string): string => JSON.stringify(tibetanQuickCheck(text, words(wordsJson))),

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
};

(globalThis as unknown as { YiglyRules: typeof api }).YiglyRules = api;
