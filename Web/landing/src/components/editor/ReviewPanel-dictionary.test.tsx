import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Review cards and the personal dictionary (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.4):
// "Add to dictionary" on a one-word card drops every card on that word with "Added X · Undo", and after
// 3 dismissals in different documents the card offers to add the word.

const api = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(message: string, public code: string, public status: number, public details?: Record<string, unknown>) {
      super(message);
    }
  }
  return { ApiError, checkGrammar: vi.fn(), getDictionary: vi.fn(), updateDictionary: vi.fn() };
});
vi.mock("@/lib/api-client", () => ({ ApiError: api.ApiError, apiClient: api }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), languageOf: () => "en" }));
vi.mock("@/components/feedback/FeedbackThumbs", () => ({
  FeedbackThumbs: () => null,
  ReportCheck: () => null,
  WrongSuggestion: ({ onSent }: { onSent?: () => void }) => (
    <button type="button" onClick={onSent}>
      Wrong suggestion?
    </button>
  ),
}));

import { DISMISSALS_KEY, noteDismissal, reloadDictionaryForTests, useDictionary } from "@/lib/dictionary-store";
import { shouldOffer } from "../../../../../shared/basic-check/dictionary";
import { ReviewPanel } from "./ReviewPanel";
import { useReview } from "./useReview";

let editor: Editor;
const TEXT = "Samye has teh lake.";

function Harness({ documentId }: { documentId: string }) {
  const dictionary = useDictionary(null);
  const review = useReview(editor, { maxChars: null, onCharged: () => {}, onRunFinished: () => {}, enabled: true, auto: false, failedMessage: "failed", uid: null, words: dictionary.words });
  return <ReviewPanel review={review} docText={TEXT} onTryTone={() => {}} documentId={documentId} dictionary={dictionary} />;
}

const offers = () => JSON.parse(localStorage.getItem(DISMISSALS_KEY) ?? '{"entries":[],"never":[]}');
const cardTitles = () => Array.from(document.querySelectorAll(".yg-card-w")).map((e) => e.textContent);

async function showCards(documentId = "d1") {
  render(<Harness documentId={documentId} />);
  fireEvent.click(screen.getByRole("button", { name: /Check now/ }));
  await waitFor(() => expect(cardTitles()).toEqual(["Samye", "teh"]));
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}; // not in jsdom
  localStorage.clear();
  reloadDictionaryForTests();
  editor = new Editor({ extensions: [StarterKit] });
  editor.commands.setContent(`<p>${TEXT}</p>`);
  api.checkGrammar.mockReset();
  api.checkGrammar.mockResolvedValue({
    corrections: [
      { error_type: "spelling", original: "Samye", replacement: "same", start_index: 0, end_index: 5, explanation: "" },
      { error_type: "spelling", original: "teh", replacement: "the", start_index: 10, end_index: 13, explanation: "" },
    ],
    possibleIssues: [],
    language: "en",
    requestId: "r1",
    meta: { cacheVersion: "v1" },
  });
});
afterEach(() => {
  cleanup();
  editor.destroy();
});

describe("Add to dictionary on a card", () => {
  it("adds the word, drops its card at once, and Undo brings it back", async () => {
    await showCards();
    fireEvent.click(screen.getByRole("button", { name: /^Samye/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add to dictionary" }));

    expect(cardTitles()).toEqual(["teh"]);
    expect(screen.getByRole("status").textContent).toContain("Added “Samye” to your dictionary");
    expect(JSON.parse(localStorage.getItem("yigly.dictionary")!).words).toEqual(["Samye"]);

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(cardTitles()).toEqual(["Samye", "teh"]);
    expect(JSON.parse(localStorage.getItem("yigly.dictionary")!).words).toEqual([]);
  });

  it("is not offered on a card that spans more than one word", async () => {
    api.checkGrammar.mockResolvedValue({
      corrections: [{ error_type: "grammar", original: "has teh", replacement: "has the", start_index: 6, end_index: 13, explanation: "" }],
      possibleIssues: [],
      language: "en",
      requestId: "r1",
      meta: { cacheVersion: "v1" },
    });
    render(<Harness documentId="d1" />);
    fireEvent.click(screen.getByRole("button", { name: /Check now/ }));
    await waitFor(() => expect(cardTitles()).toEqual(["has teh"]));
    fireEvent.click(screen.getByRole("button", { name: /^has teh/ }));
    expect(screen.queryByRole("button", { name: "Add to dictionary" })).toBeNull();
  });
});

describe("offer after repeated Dismiss", () => {
  it("Dismiss and Wrong suggestion count per document, by its id (never the text)", async () => {
    noteDismissal("Samye", "doc:a");
    noteDismissal("Samye", "doc:b");
    await showCards("c");
    fireEvent.click(screen.getByRole("button", { name: /^Samye/ }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    const entry = offers().entries.find((e: { word: string }) => e.word === "samye");
    expect(entry).toMatchObject({ count: 3, lastTextKey: "doc:c" });
    expect(localStorage.getItem(DISMISSALS_KEY)).not.toContain(TEXT);
    expect(shouldOffer(offers(), "Samye")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /^teh/ }));
    fireEvent.click(screen.getByRole("button", { name: "Wrong suggestion?" }));
    expect(offers().entries.find((e: { word: string }) => e.word === "teh")).toMatchObject({ count: 1 });
  });

  it("after 3 dismissals the card asks; Add adds it, Not now asks again later", async () => {
    for (const d of ["doc:a", "doc:b", "doc:c"]) noteDismissal("Samye", d);
    await showCards();
    fireEvent.click(screen.getByRole("button", { name: /^Samye/ }));
    expect(screen.getByText("You often keep “Samye”. Add it to your dictionary?")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByText(/You often keep/)).toBeNull();
    expect(screen.getByRole("button", { name: "Add to dictionary" })).toBeTruthy();

    for (const d of ["doc:d", "doc:e", "doc:f"]) act(() => noteDismissal("Samye", d));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(cardTitles()).toEqual(["teh"]);
    expect(JSON.parse(localStorage.getItem("yigly.dictionary")!).words).toEqual(["Samye"]);
  });

  it("Never for this word stops the question", async () => {
    for (const d of ["doc:a", "doc:b", "doc:c"]) noteDismissal("Samye", d);
    await showCards();
    fireEvent.click(screen.getByRole("button", { name: /^Samye/ }));
    fireEvent.click(screen.getByRole("button", { name: "Never for this word" }));
    expect(screen.queryByText(/You often keep/)).toBeNull();
    expect(offers().never).toEqual(["samye"]);
  });
});
