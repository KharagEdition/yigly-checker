import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Profile → "Your dictionary" (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.4): add by typing, why a
// word is refused, search, remove, and the count n / the plan's limit. Signed out here, so nothing is sent.

vi.mock("@/lib/api-client", () => ({ apiClient: { getDictionary: vi.fn(), updateDictionary: vi.fn() } }));

import { addWords, DICTIONARY_KEY, reloadDictionaryForTests, useDictionary } from "@/lib/dictionary-store";

/** A copy as a sync with the server left it: `limit` is the account's plan's. */
const stored = (words: string[], limit: number) => {
  localStorage.setItem(DICTIONARY_KEY, JSON.stringify({ owner: null, words, version: 0, pending: { add: [], remove: [] }, syncedAt: 0, limit }));
  reloadDictionaryForTests();
};
const many = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`);
import { DictionarySection } from "./DictionarySection";

function Harness() {
  return <DictionarySection dictionary={useDictionary(null)} />;
}

const typeAndAdd = (word: string) => {
  fireEvent.change(screen.getByLabelText("Add a word"), { target: { value: word } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
};
const listed = () => {
  const list = screen.queryByRole("list", { name: "Your dictionary" });
  return list ? within(list).getAllByRole("listitem").map((li) => li.textContent) : [];
};

beforeEach(() => {
  localStorage.clear();
  reloadDictionaryForTests();
});
afterEach(cleanup);

describe("Your dictionary", () => {
  it("adds a typed word, shows it with the count, and removes it", () => {
    render(<Harness />);
    expect(screen.getByText("0 / 100")).toBeTruthy(); // Free's until the server says
    typeAndAdd("  Samye ");
    typeAndAdd("བསམ་ཡས");
    expect(listed().sort()).toEqual(["Samye", "བསམ་ཡས"].sort());
    expect(screen.getByText("2 / 100")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Remove “Samye”" }));
    expect(listed()).toEqual(["བསམ་ཡས"]);
  });

  it("says why a word is refused", () => {
    render(<Harness />);
    typeAndAdd("Dalai Lama");
    expect(screen.getByRole("alert").textContent).toBe("“Dalai Lama” was not added: one word only, without spaces");
    typeAndAdd("Samyeབསམ");
    expect(screen.getByRole("alert").textContent).toContain("use either Tibetan or English letters, not both");
    typeAndAdd("momo");
    typeAndAdd("momo");
    expect(screen.getByRole("alert").textContent).toBe("“momo” is already in your dictionary.");
    expect(listed()).toEqual(["momo"]);
  });

  it("says when the list is full, naming the plan's limit", () => {
    addWords(many(100));
    render(<Harness />);
    typeAndAdd("Samye");
    expect(screen.getByRole("alert").textContent).toBe("“Samye” was not added: your dictionary is full (100 words on your plan). Remove a word first.");
    expect(screen.getByText("100 / 100")).toBeTruthy();
  });

  it("shows the server's limit, and takes more than 1,000 words on a bigger plan", () => {
    stored(many(1000), 5000);
    render(<Harness />);
    expect(screen.getByText("1,000 / 5,000")).toBeTruthy();
    typeAndAdd("Samye");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("1,001 / 5,000")).toBeTruthy();
  });

  it("over the limit after a downgrade: shows the count past it and refuses adds", () => {
    stored(many(120), 100);
    render(<Harness />);
    expect(screen.getByText("120 / 100")).toBeTruthy();
    typeAndAdd("Samye");
    expect(screen.getByRole("alert").textContent).toContain("your dictionary is full (100 words on your plan)");
    fireEvent.click(screen.getByRole("button", { name: "Remove “word0”" }));
    expect(screen.getByText("119 / 100")).toBeTruthy();
  });

  it("searches without case or accents", () => {
    addWords(["Samye", "Thimphu", "café"]);
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("Search your words"), { target: { value: "CAFE" } });
    expect(listed()).toEqual(["café"]);
    fireEvent.change(screen.getByLabelText("Search your words"), { target: { value: "zzz" } });
    expect(screen.getByText("No words match your search.")).toBeTruthy();
  });

  it("shows a word as text, never as markup", () => {
    // validateWord refuses < and >, so markup cannot get in; if it did, React prints it as text.
    render(<Harness />);
    typeAndAdd("<img>");
    expect(document.querySelector("img")).toBeNull();
    expect(listed()).toEqual([]);
  });
});
