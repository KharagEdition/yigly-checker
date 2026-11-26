// The cards' dictionary actions: "Add to dictionary", and the offer after repeated Dismiss.
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { PossibleCard, SuggestionCard } from "../../../src/overlay/Cards";
import type { Card } from "../../../src/core/types";
import { setLang } from "../../../src/i18n";

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
  setLang("en");
});

const CARD: Card = { id: 1, type: "spelling", original: "Samye", replacement: "Same", explanation: "", word: { before: "Samye", after: "Same", start: 0, end: 5 } };

async function mount(node: preact.ComponentChild) {
  host = document.createElement("div");
  document.body.appendChild(host);
  await act(async () => render(node, host));
}

const button = (name: string) => Array.from(host.querySelectorAll("button")).find((b) => b.textContent === name);

describe("dictionary actions on a card", () => {
  it("shows 'Add to dictionary' when the card's words are one entry", async () => {
    const onAddWord = vi.fn();
    await mount(<SuggestionCard card={{ ...CARD, dictWord: "Samye" }} busy={false} onAccept={() => {}} onDismiss={() => {}} words={{ onAddWord, onOffer: () => {} }} />);
    await act(async () => button("Add to dictionary")!.click());
    expect(onAddWord).toHaveBeenCalledTimes(1);
    expect(host.textContent).not.toContain("You often keep");
  });

  it("shows nothing when the card is not on one word", async () => {
    await mount(<SuggestionCard card={CARD} busy={false} onAccept={() => {}} onDismiss={() => {}} words={{ onAddWord: () => {}, onOffer: () => {} }} />);
    expect(button("Add to dictionary")).toBeUndefined();
  });

  it("asks 'You often keep X' with Add / Not now / Never", async () => {
    const onOffer = vi.fn();
    await mount(<SuggestionCard card={{ ...CARD, dictWord: "Samye", offer: true }} busy={false} onAccept={() => {}} onDismiss={() => {}} words={{ onAddWord: () => {}, onOffer }} />);
    expect(host.textContent).toContain("You often keep “Samye”. Add it to your dictionary?");
    expect(button("Add to dictionary")).toBeUndefined();
    await act(async () => button("Add")!.click());
    await act(async () => button("Not now")!.click());
    await act(async () => button("Never for this word")!.click());
    expect(onOffer.mock.calls.map((c) => c[1])).toEqual(["add", "not_now", "never"]);
  });

  it("works on a possible issue, in Tibetan", async () => {
    setLang("bo");
    const onAddWord = vi.fn();
    const card: Card = { ...CARD, original: "བསམ་ཡས", options: ["བསམ་ཡང"], dictWord: "བསམ་ཡས", word: { before: "བསམ་ཡས", after: "བསམ་ཡང", start: 0, end: 6 } };
    await mount(<PossibleCard card={card} busy={false} onPick={() => {}} onKeep={() => {}} words={{ onAddWord }} />);
    await act(async () => button("ཚིག་མཛོད་དུ་སྣོན།")!.click());
    expect(onAddWord).toHaveBeenCalledTimes(1);
  });
});
