import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Profile → "Your dictionary" (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.4): add by typing, why a
// word is refused, search, remove, and the count n / 1,000. Signed out here, so nothing is sent.

vi.mock("@/lib/api-client", () => ({ apiClient: { getDictionary: vi.fn(), updateDictionary: vi.fn() } }));

import { addWords, reloadDictionaryForTests, useDictionary } from "@/lib/dictionary-store";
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
    expect(screen.getByText("0 / 1,000")).toBeTruthy();
    typeAndAdd("  Samye ");
    typeAndAdd("བསམ་ཡས");
    expect(listed().sort()).toEqual(["Samye", "བསམ་ཡས"].sort());
    expect(screen.getByText("2 / 1,000")).toBeTruthy();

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

  it("says when the list is full", () => {
    addWords(Array.from({ length: 1000 }, (_, i) => `word${i}`));
    render(<Harness />);
    typeAndAdd("Samye");
    expect(screen.getByRole("alert").textContent).toContain("your dictionary is full (1,000 words)");
    expect(screen.getByText("1,000 / 1,000")).toBeTruthy();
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
