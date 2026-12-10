import { beforeEach, describe, expect, it } from "vitest";
import { clearLocalUserData } from "./local-user-data";

beforeEach(() => localStorage.clear());

describe("WEB-1/WEB-9: clearLocalUserData forgets every local copy of the user's text", () => {
  it("removes drafts, the review cache (any version), the voice sample, recent languages, kept AI results and the dictionary", () => {
    const userText = {
      "yigly.dictionary": JSON.stringify({ owner: "a", words: ["Samye"], version: 1, pending: { add: [], remove: [] }, syncedAt: 1 }),
      "yigly.dictionaryOffers": JSON.stringify({ entries: [{ word: "tenzin", count: 1, lastTextKey: "doc:1", lastSeen: 1 }], never: [] }),
      "yigly.draft": JSON.stringify({ uid: "a", id: null, title: "t", doc: { type: "doc" } }),
      "yigly.currentDocument": "doc-1",
      "yigly.reviewCache.v1": "[]",
      "yigly.reviewCache.v2": "{}",
      "yigly.voiceSample": "my own writing",
      "yigly.recentLanguages": '["fr"]',
      "yigly.deviceAiQueue": JSON.stringify({ u: "a", items: [{ text: "i wnat" }] }),
      "yg-ai:abc": "{}",
      "yg-ai-ver:/v1/grammar/check-v2": "v1",
    };
    for (const [k, v] of Object.entries(userText)) localStorage.setItem(k, v);
    localStorage.setItem("yigly.locale", "bo");
    localStorage.setItem("yigly.docsOpen", "1");

    clearLocalUserData();

    for (const k of Object.keys(userText)) expect(localStorage.getItem(k), k).toBeNull();
    // Settings that are not user text stay.
    expect(localStorage.getItem("yigly.locale")).toBe("bo");
    expect(localStorage.getItem("yigly.docsOpen")).toBe("1");
  });
});
