import { describe, expect, it } from "vitest";
import { canSend, draftRating, issueChoices, openDraft, outputText, payload, toggleIssue } from "./feedback";
import { changeKind, pillLabel } from "./labels";
import type { Card, SessionState } from "./types";

const session: SessionState = {
  text: "I has a apple",
  status: "ready",
  honorific: null,
  error: null,
  errorCode: null,
  planLimit: false,
  checkedText: "I has a apple",
  checkedPart: "I has a apple",
  undoText: null,
  redoText: null,
  requestId: "req-1",
  model: "m",
  provider: null,
  fallback: false,
};

const card: Card = {
  id: 0,
  type: "grammar",
  original: "has",
  replacement: "have",
  explanation: "Agreement",
  word: { before: "has", after: "have", start: 2, end: 5 },
  options: null,
};

describe("feedback", () => {
  it("a wrong suggestion starts with Wrong correction ticked and sends down", () => {
    const d = openDraft("suggestion", session, card);
    expect(d.issues).toEqual(["wrong_correction"]);
    expect(draftRating(d)).toBe("down");
    const body = payload(session, [card], draftRating(d), d);
    expect(body.suggestion).toEqual({ original: "has", replacement: "have", type: "grammar" });
    expect(body.rating).toBe("down");
    expect(body.requestId).toBe("req-1");
    expect("provider" in body).toBe(false);
  });

  it("the check report needs a comment, has no rating and starts with the text", () => {
    let d = openDraft("check", session);
    expect(d.expected).toBe("I has a apple");
    expect(issueChoices("check")[0]).toBe("missed_error");
    expect(canSend(d)).toBe(false);
    d = { ...d, comment: "It missed 'a apple'" };
    expect(canSend(d)).toBe(true);
    expect(draftRating(d)).toBeNull();
    const body = payload(session, [card], null, d, [{ original: "has", replacement: "have", type: "grammar", status: "accepted" }]);
    expect(body.rating).toBeUndefined();
    expect(body.suggestions).toHaveLength(1);
    expect(body.comment).toBe("It missed 'a apple'");
  });

  it("sends only the part of the field that was checked", () => {
    const long = { ...session, text: "Dear bank, my PIN is…\n\nI has a apple", checkedPart: "I has a apple" };
    expect(payload(long, [card], "up").inputText).toBe("I has a apple");
    expect(openDraft("check", long).expected).toBe("I has a apple");
    // Never checked: no text at all.
    expect(payload({ ...long, checkedPart: null }, [], "up").inputText).toBeUndefined();
  });

  it("toggles chips", () => {
    const d = toggleIssue(openDraft("thumbs_down", session), "too_slow");
    expect(d.issues).toEqual(["too_slow"]);
    expect(toggleIssue(d, "too_slow").issues).toEqual([]);
  });

  it("describes the pending fixes", () => {
    expect(outputText([card])).toBe('grammar: "has" → "have"');
    expect(outputText([])).toBe("(no suggestions)");
  });

  it("leaves instant (rules) fixes out of the check's output: they are not the AI's", () => {
    expect(outputText([card, { ...card, id: 9, original: "a apple", replacement: "an apple", basic: true }])).toBe('grammar: "has" → "have"');
    expect(outputText([{ ...card, basic: true }])).toBe("(no suggestions)");
  });
});

describe("labels", () => {
  it("says what the pill shows", () => {
    expect(pillLabel("found", 1)).toBe("1 fix");
    expect(pillLabel("found", 3)).toBe("3 fixes");
    expect(pillLabel("signed_out", 0)).toBe("Sign in");
  });

  it("tells add and remove from replace", () => {
    expect(changeKind(card)).toBe("replace");
    expect(changeKind({ ...card, word: { ...card.word, before: "", after: "the" } })).toBe("add");
    expect(changeKind({ ...card, word: { ...card.word, before: "the", after: "" } })).toBe("remove");
  });
});
