// The personal dictionary on the worker's message wire and in its checks.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { ApiClient, ENDPOINTS } from "../../../src/bg/api";
import { createDictionary } from "../../../src/bg/dictionary";
import { tokens } from "../../../src/bg/tokens";
import { allowedSender, MAX_DICTIONARY_WORD, MAX_DISMISSED_SPAN, parseWorkerRequest } from "../../../src/bg/wire";
import { createWorker } from "../../../src/bg/worker";
import { DICTIONARY_KEY } from "../../../src/dictionary";

beforeEach(() => fakeBrowser.reset());

const BASE = "chrome-extension://abc/";

describe("dictionary messages", () => {
  it("accepts one word to add or remove, and nothing else", () => {
    expect(parseWorkerRequest({ action: "dictionaryAdd", word: "Samye", words: ["x"] })).toEqual({ action: "dictionaryAdd", word: "Samye" });
    expect(parseWorkerRequest({ action: "dictionaryRemove", word: "བསམ་ཡས" })).toEqual({ action: "dictionaryRemove", word: "བསམ་ཡས" });
    for (const bad of [
      { action: "dictionaryAdd" },
      { action: "dictionaryAdd", word: ["Samye"] },
      { action: "dictionaryAdd", word: "  " },
      { action: "dictionaryAdd", word: "x".repeat(MAX_DICTIONARY_WORD + 1) },
      { action: "dictionaryRemove", word: 5 },
      { action: "dictionarySet", words: ["a"] },
      { action: "dictionaryGet" },
    ]) {
      expect(parseWorkerRequest(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("accepts a dismissal with a text key, never the text", () => {
    expect(parseWorkerRequest({ action: "dictionaryDismissed", word: "Samye", textKey: "k3j2-f1", text: "the whole text" })).toEqual({
      action: "dictionaryDismissed",
      word: "Samye",
      textKey: "k3j2-f1",
    });
    for (const textKey of [undefined, "", "a b", "x".repeat(65), "a/b", 7]) {
      expect(parseWorkerRequest({ action: "dictionaryDismissed", word: "Samye", textKey })).toBeNull();
    }
    expect(parseWorkerRequest({ action: "dictionaryDismissed", word: "x".repeat(MAX_DISMISSED_SPAN + 1), textKey: "k" })).toBeNull();
  });

  it("accepts the three answers to the offer only", () => {
    for (const answer of ["add", "not_now", "never"]) expect(parseWorkerRequest({ action: "dictionaryOffer", word: "Samye", answer })).toEqual({ action: "dictionaryOffer", word: "Samye", answer });
    expect(parseWorkerRequest({ action: "dictionaryOffer", word: "Samye", answer: "later" })).toBeNull();
    expect(parseWorkerRequest({ action: "dictionaryOffer", word: "", answer: "add" })).toBeNull();
  });

  it("lets only the extension's pages ask for a sync; content scripts may add, remove and dismiss", () => {
    const sync = parseWorkerRequest({ action: "dictionarySync" })!;
    expect(sync).toEqual({ action: "dictionarySync" });
    expect(allowedSender(sync, { url: "https://evil.example/" }, BASE)).toBe(false);
    expect(allowedSender(sync, { url: `${BASE}options.html` }, BASE)).toBe(true);
    for (const req of [
      { action: "dictionaryAdd", word: "Samye" },
      { action: "dictionaryRemove", word: "Samye" },
      { action: "dictionaryDismissed", word: "Samye", textKey: "k" },
      { action: "dictionaryOffer", word: "Samye", answer: "never" },
    ]) {
      expect(allowedSender(parseWorkerRequest(req)!, { url: "https://mail.example/" }, BASE)).toBe(true);
    }
  });
});

function setup(stored: string[] = []) {
  const api = new ApiClient("https://api.test.invalid", tokens);
  const call = vi.spyOn(api, "call");
  const dictionary = createDictionary({ area: fakeBrowser.storage.local, api, store: tokens });
  let n = 0;
  const worker = createWorker({ api, store: tokens, dictionary, openTab: async () => {}, startSignIn: async () => "", newRequestId: () => `req-${++n}` });
  return { worker, call, dictionary, seed: () => fakeBrowser.storage.local.set({ [DICTIONARY_KEY]: { words: stored, syncedAt: Date.now() } }) };
}

describe("checks with the dictionary", () => {
  it("sends only the dictionary words that are in the text", async () => {
    const { worker, call, seed } = setup(["Samye", "momo", "བསམ་ཡས", "Lhasa"]);
    await seed();
    call.mockResolvedValue({ ok: true, data: { original: "x", corrections: [] } });
    await worker.handle({ action: "check", text: "We ate MOMO at Samye's gate." });
    expect(call).toHaveBeenCalledWith(ENDPOINTS.check, "POST", { text: "We ate MOMO at Samye's gate.", language: "auto", allowRulesFallback: true, dictionary: ["momo", "Samye"] }, "req-1", undefined, { key: expect.any(String), timeoutMs: 20_000 });
  });

  it("sends no dictionary field when no word is in the text (the body is as before)", async () => {
    const { worker, call, seed } = setup(["Samye"]);
    await seed();
    call.mockResolvedValue({ ok: true, data: { corrections: [] } });
    await worker.handle({ action: "check", text: "Hello wrld" });
    expect(call).toHaveBeenCalledWith(ENDPOINTS.check, "POST", { text: "Hello wrld", language: "auto", allowRulesFallback: true }, "req-1", undefined, { key: expect.any(String), timeoutMs: 20_000 });
  });

  it("drops what touches a dictionary word from the answer, including one served from the cache", async () => {
    const { worker, call, dictionary } = setup();
    const text = "Samye is teh place.";
    const answer = {
      original: text,
      corrections: [
        { original: "Samye", replacement: "Same", start_index: 0, end_index: 5 },
        { original: "teh", replacement: "the", start_index: 9, end_index: 12 },
      ],
      possibleIssues: [],
    };
    call.mockResolvedValue({ ok: true, data: answer });
    const first = (await worker.handle({ action: "check", text })) as { ok: true; data: { answer: typeof answer } };
    expect(first.data.answer.corrections).toHaveLength(2);
    // Added after the answer came: the cache key changes (the word is now sent), and the answer is filtered.
    await dictionary.add("Samye");
    const second = (await worker.handle({ action: "check", text })) as { ok: true; data: { answer: typeof answer } };
    expect(second.data.answer.corrections.map((c) => c.original)).toEqual(["teh"]);
    expect(call).toHaveBeenLastCalledWith(ENDPOINTS.check, "POST", expect.objectContaining({ dictionary: ["Samye"] }), "req-2", undefined, { key: expect.any(String), timeoutMs: 20_000 });
    // Same text again: from the cache, still filtered.
    const third = (await worker.handle({ action: "check", text })) as { ok: true; data: { answer: typeof answer } };
    expect(third.data.answer.corrections.map((c) => c.original)).toEqual(["teh"]);
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("answers dictionary actions; a refused word says why", async () => {
    const { worker } = setup();
    expect(await worker.handle({ action: "dictionaryAdd", word: "Samye" })).toEqual({ ok: true, data: { word: "Samye" } });
    expect(await worker.handle({ action: "dictionaryAdd", word: "two words" })).toEqual({ ok: false, error: { kind: "bad_request", code: "has_space" } });
    expect(await worker.handle({ action: "dictionaryRemove", word: "Samye" })).toEqual({ ok: true, data: { word: "Samye" } });
    expect(await worker.handle({ action: "dictionaryDismissed", word: "Samye", textKey: "a" })).toEqual({ ok: true, data: { offer: false } });
    expect(await worker.handle({ action: "dictionaryOffer", word: "Samye", answer: "never" })).toEqual({ ok: true, data: null });
    expect(await worker.handle({ action: "dictionarySync" })).toEqual({ ok: true, data: null });
  });

  it("refuses dictionary actions without a dictionary", async () => {
    const api = new ApiClient("https://api.test.invalid", tokens);
    const worker = createWorker({ api, store: tokens, openTab: async () => {}, startSignIn: async () => "" });
    expect(await worker.handle({ action: "dictionaryAdd", word: "Samye" })).toEqual({ ok: false, error: { kind: "bad_request" } });
  });

  it("forgets the words on sign-out", async () => {
    const { worker, dictionary, seed } = setup(["Samye"]);
    await seed();
    vi.spyOn(ApiClient.prototype, "logout").mockImplementation(async () => tokens.clear());
    await worker.handle({ action: "signOut" });
    await vi.waitFor(async () => expect((await fakeBrowser.storage.local.get(DICTIONARY_KEY))[DICTIONARY_KEY]).toBeUndefined());
    expect(await dictionary.words()).toEqual([]);
  });
});
