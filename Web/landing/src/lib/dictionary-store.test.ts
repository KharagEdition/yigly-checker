import { beforeEach, describe, expect, it, vi } from "vitest";

// The personal dictionary's copy on this browser and its sync with the account
// (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.1, §3.4). The API is mocked: no request leaves the test.

const api = vi.hoisted(() => ({ getDictionary: vi.fn(), updateDictionary: vi.fn() }));
vi.mock("./api-client", () => ({ apiClient: api }));

import {
  addWords,
  answerOffer,
  DICTIONARY_KEY,
  DICTIONARY_REFRESH_MS,
  dictionaryState,
  dictionaryWords,
  DISMISSALS_KEY,
  noteDismissal,
  reloadDictionaryForTests,
  removeWords,
  setDictionaryAccount,
  syncDictionary,
  syncIfStale,
} from "./dictionary-store";
import { clearLocalUserData } from "./local-user-data";
import { applyListOps, DICTIONARY_LIMITS, DICTIONARY_WORDS_BY_PLAN, shouldOffer } from "../../../../shared/basic-check/dictionary";

type Ops = { add?: string[]; remove?: string[]; since?: number };

/**
 * A fake account list that behaves like the server: the plan's limit (`list_full`), a change log so a
 * request with `since` gets only the changes (or the whole list when `since` is older than the log),
 * and `limit`/`count` in every answer.
 */
function fakeServer(initial: string[] = [], opts: { limit?: number; logFrom?: number } = {}) {
  let words = [...initial];
  let version = 1;
  let limit = opts.limit ?? DICTIONARY_WORDS_BY_PLAN.free;
  const log: { version: number; add: string[]; remove: string[] }[] = [];
  const logFrom = opts.logFrom ?? 1; // the oldest `since` the log can answer
  const answer = (since?: number) => {
    if (!since || since < logFrom || since > version) return { full: true, words: [...words], version, count: words.length, limit };
    const add = new Set<string>();
    const remove = new Set<string>();
    for (const e of log.filter((e) => e.version > since)) {
      for (const w of e.remove) {
        add.delete(w);
        remove.add(w);
      }
      for (const w of e.add) {
        remove.delete(w);
        add.add(w);
      }
    }
    return { full: false, changes: { add: [...add], remove: [...remove] }, version, count: words.length, limit };
  };
  /** Another device changes the list (the server's log records it). */
  const change = (ops: Ops) => {
    const before = words;
    const result = applyListOps(words, ops, limit);
    words = result.words;
    const add = words.filter((w) => !before.includes(w));
    const remove = before.filter((w) => !words.includes(w));
    if (add.length || remove.length) log.push({ version: ++version, add, remove });
    return result.rejected;
  };
  api.getDictionary.mockImplementation(async (since?: number) => answer(since));
  api.updateDictionary.mockImplementation(async (ops: Ops) => {
    const rejected = change(ops);
    return { ...answer(ops.since), rejected };
  });
  return {
    words: () => words,
    change,
    setLimit: (n: number) => (limit = n),
  };
}

const many = (n: number, prefix = "word") => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

beforeEach(() => {
  localStorage.clear();
  api.getDictionary.mockReset();
  api.updateDictionary.mockReset();
  reloadDictionaryForTests();
});

describe("the copy on this browser", () => {
  it("adds and removes at once, keeps the changes pending and survives a reload", () => {
    expect(addWords(["Samye", "momo"])).toEqual([]);
    removeWords(["momo"]);
    expect(dictionaryWords()).toEqual(["Samye"]);
    expect(dictionaryState().pending).toEqual({ add: ["Samye"], remove: ["momo"] });

    reloadDictionaryForTests();
    expect(dictionaryWords()).toEqual(["Samye"]);
    expect(JSON.parse(localStorage.getItem(DICTIONARY_KEY)!).owner).toBeNull();
  });

  it("says why a word is refused, and signed out never grows past Free's limit (100)", () => {
    expect(dictionaryState().limit).toBe(DICTIONARY_LIMITS.defaultMaxWords);
    expect(addWords(["two words"])).toEqual([{ word: "two words", problem: "has_space" }]);
    expect(addWords(many(100))).toEqual([]);
    expect(addWords(["Samye"])).toEqual([{ word: "Samye", problem: "list_full" }]);
    expect(dictionaryWords()).toHaveLength(100);
  });

  it("loads a copy stored before limits existed (no limit: Free's until the server says)", () => {
    localStorage.setItem(DICTIONARY_KEY, JSON.stringify({ owner: "u1", words: many(150), version: 4, pending: { add: [], remove: [] }, syncedAt: 1 }));
    reloadDictionaryForTests();
    expect(dictionaryState()).toMatchObject({ owner: "u1", version: 4, limit: 100 });
    expect(dictionaryWords()).toHaveLength(150); // every word kept
    expect(addWords(["Samye"])).toEqual([{ word: "Samye", problem: "list_full" }]);
  });

  it("does not ask the server while signed out", async () => {
    addWords(["Samye"]);
    await syncDictionary();
    expect(api.updateDictionary).not.toHaveBeenCalled();
    expect(api.getDictionary).not.toHaveBeenCalled();
  });
});

describe("sync with the account", () => {
  it("on sign-in the device's words are added to the account's list (a union)", async () => {
    const server = fakeServer(["momo"]);
    addWords(["Samye"]);
    await setDictionaryAccount("u1");

    expect(api.updateDictionary).toHaveBeenCalledWith({ add: ["Samye"], remove: [] });
    expect(server.words()).toEqual(["momo", "Samye"]);
    expect(dictionaryWords().sort()).toEqual(["Samye", "momo"]);
    expect(dictionaryState()).toMatchObject({ owner: "u1", pending: { add: [], remove: [] } });
  });

  it("sends changes as operations, never the whole list", async () => {
    fakeServer(["momo", "Lhasa"]);
    await setDictionaryAccount("u1");
    removeWords(["Lhasa"]);
    await syncDictionary();
    expect(api.updateDictionary).toHaveBeenLastCalledWith({ add: [], remove: ["Lhasa"], since: 1 });
    expect(dictionaryWords()).toEqual(["momo"]);
  });

  it("keeps a change pending when the request fails, and sends it on the next sync", async () => {
    const server = fakeServer();
    await setDictionaryAccount("u1");
    api.updateDictionary.mockRejectedValueOnce(new Error("offline"));
    addWords(["Samye"]);
    await syncDictionary();
    expect(dictionaryState().pending.add).toEqual(["Samye"]);
    expect(dictionaryWords()).toEqual(["Samye"]); // still used by the checks meanwhile

    await syncIfStale(); // window focus: changes are waiting, so it syncs whatever the age
    expect(server.words()).toEqual(["Samye"]);
    expect(dictionaryState().pending.add).toEqual([]);
  });

  it("a change made while a request is in flight is not lost", async () => {
    fakeServer();
    await setDictionaryAccount("u1");
    let release!: () => void;
    const real = api.updateDictionary.getMockImplementation()!;
    api.updateDictionary.mockImplementationOnce((ops: { add?: string[] }) => new Promise((r) => (release = () => r(real(ops)))));
    addWords(["Samye"]); // starts a sync
    await vi.waitFor(() => expect(api.updateDictionary).toHaveBeenCalledTimes(1));
    addWords(["momo"]); // made while that request is in flight
    release();
    await vi.waitFor(() => expect(dictionaryState().pending).toEqual({ add: [], remove: [] }));
    await syncDictionary();
    expect(dictionaryWords().sort()).toEqual(["Samye", "momo"]);
    expect(dictionaryState().pending).toEqual({ add: [], remove: [] });
  });

  it("sends more than 100 adds in batches of 100", async () => {
    fakeServer([], { limit: DICTIONARY_WORDS_BY_PLAN.starter });
    const words = many(250);
    localStorage.setItem(DICTIONARY_KEY, JSON.stringify({ owner: "u1", words, version: 1, pending: { add: words, remove: [] }, syncedAt: 1, limit: 5000 }));
    reloadDictionaryForTests();
    await setDictionaryAccount("u1");
    expect(api.updateDictionary.mock.calls.map((c) => c[0].add.length)).toEqual([100, 100, 50]);
    expect(dictionaryWords()).toHaveLength(250);
  });

  it("on focus, fetches again only when the copy is older than 10 minutes", async () => {
    fakeServer(["momo"]);
    await setDictionaryAccount("u1");
    api.getDictionary.mockClear();
    await syncIfStale(Date.now() + 60_000);
    expect(api.getDictionary).not.toHaveBeenCalled();
    await syncIfStale(Date.now() + DICTIONARY_REFRESH_MS + 1);
    expect(api.getDictionary).toHaveBeenCalledTimes(1);
  });

  it("another account's copy is never sent to this account", async () => {
    fakeServer();
    localStorage.setItem(DICTIONARY_KEY, JSON.stringify({ owner: "someone-else", words: ["Secret"], version: 3, pending: { add: ["Secret"], remove: [] }, syncedAt: 1 }));
    reloadDictionaryForTests();
    await setDictionaryAccount("u1");
    expect(api.updateDictionary).not.toHaveBeenCalled();
    expect(dictionaryWords()).toEqual([]);
  });
});

describe("the plan's limit", () => {
  it("comes from the server: Free refuses the 101st word", async () => {
    fakeServer(many(99), { limit: DICTIONARY_WORDS_BY_PLAN.free });
    await setDictionaryAccount("u1");
    expect(dictionaryState().limit).toBe(100);
    expect(addWords(["Samye"])).toEqual([]);
    expect(addWords(["momo"])).toEqual([{ word: "momo", problem: "list_full" }]);
    await syncDictionary();
    expect(dictionaryWords()).toHaveLength(100);
  });

  it("Premium takes more than 1,000 words", async () => {
    const server = fakeServer([], { limit: DICTIONARY_WORDS_BY_PLAN.premium });
    await setDictionaryAccount("u1");
    expect(dictionaryState().limit).toBe(50_000);
    expect(addWords(many(1500))).toEqual([]);
    await syncDictionary();
    expect(dictionaryWords()).toHaveLength(1500);
    expect(server.words()).toHaveLength(1500);
  });

  it("after a downgrade keeps every word, refuses adds, and removes still work", async () => {
    const server = fakeServer(many(120), { limit: DICTIONARY_WORDS_BY_PLAN.starter });
    await setDictionaryAccount("u1");
    server.setLimit(DICTIONARY_WORDS_BY_PLAN.free);
    await syncIfStale(Date.now() + DICTIONARY_REFRESH_MS + 1);
    expect(dictionaryState().limit).toBe(100);
    expect(dictionaryWords()).toHaveLength(120);
    expect(addWords(["Samye"])).toEqual([{ word: "Samye", problem: "list_full" }]);
    removeWords(["word0"]);
    await syncDictionary();
    expect(server.words()).toHaveLength(119);
    expect(dictionaryWords()).toHaveLength(119);
  });

  it("an older server that sends no limit keeps the one stored", async () => {
    localStorage.setItem(DICTIONARY_KEY, JSON.stringify({ owner: "u1", words: ["momo"], version: 2, pending: { add: [], remove: [] }, syncedAt: 1, limit: 5000 }));
    reloadDictionaryForTests();
    api.getDictionary.mockResolvedValue({ words: ["momo", "Lhasa"], version: 3 });
    await setDictionaryAccount("u1");
    expect(dictionaryWords()).toEqual(["momo", "Lhasa"]);
    expect(dictionaryState()).toMatchObject({ version: 3, limit: 5000 });
  });

  it("sign-out forgets the limit", async () => {
    fakeServer([], { limit: DICTIONARY_WORDS_BY_PLAN.premium });
    await setDictionaryAccount("u1");
    expect(dictionaryState().limit).toBe(50_000);
    clearLocalUserData();
    expect(dictionaryState().limit).toBe(DICTIONARY_LIMITS.defaultMaxWords);
  });
});

describe("incremental sync (since)", () => {
  it("the first sync asks for the whole list; later ones only for the changes since the copy's version", async () => {
    const server = fakeServer(["momo", "Lhasa"], { limit: 5000 });
    await setDictionaryAccount("u1");
    expect(api.getDictionary).toHaveBeenLastCalledWith(undefined);
    expect(dictionaryState().version).toBe(1);

    server.change({ add: ["Samye"], remove: ["Lhasa"] }); // another device
    await syncIfStale(Date.now() + DICTIONARY_REFRESH_MS + 1);
    expect(api.getDictionary).toHaveBeenLastCalledWith(1);
    expect(await api.getDictionary.mock.results.at(-1)!.value).toMatchObject({ full: false });
    expect(dictionaryWords()).toEqual(["momo", "Samye"]);
    expect(dictionaryState().version).toBe(2);
  });

  it("sends since with changes, and applies the changes other devices made meanwhile", async () => {
    const server = fakeServer(["momo"], { limit: 5000 });
    await setDictionaryAccount("u1");
    server.change({ add: ["Thimphu"] }); // another device
    addWords(["Samye"]);
    await syncDictionary();
    expect(api.updateDictionary).toHaveBeenLastCalledWith({ add: ["Samye"], remove: [], since: 1 });
    expect(dictionaryWords().sort()).toEqual(["Samye", "Thimphu", "momo"]);
    expect(dictionaryState()).toMatchObject({ version: 3, pending: { add: [], remove: [] } });
  });

  it("drops an add the server refused (the change log never mentions it)", async () => {
    const server = fakeServer(["momo"], { limit: 5000 });
    await setDictionaryAccount("u1");
    server.change({ add: many(4999) }); // the list fills up on another device
    addWords(["Samye"]); // added here at once: this copy does not know yet
    expect(dictionaryWords()).toContain("Samye");
    await syncDictionary();
    expect(await api.updateDictionary.mock.results.at(-1)!.value).toMatchObject({ full: false, rejected: [{ word: "Samye", problem: "list_full" }] });
    expect(dictionaryWords()).not.toContain("Samye");
    expect(dictionaryWords()).toHaveLength(5000);
    expect(dictionaryState().pending).toEqual({ add: [], remove: [] });
  });

  it("a full answer replaces the copy (the server no longer has the changes since its version)", async () => {
    localStorage.setItem(DICTIONARY_KEY, JSON.stringify({ owner: "u1", words: ["old", "momo"], version: 1, pending: { add: ["Samye"], remove: [] }, syncedAt: 1, limit: 5000 }));
    reloadDictionaryForTests();
    const server = fakeServer(["momo", "Lhasa"], { limit: 5000, logFrom: 5 });
    await setDictionaryAccount("u1");
    expect(api.updateDictionary).toHaveBeenCalledWith({ add: ["Samye"], remove: [], since: 1 });
    expect(server.words()).toEqual(["momo", "Lhasa", "Samye"]);
    expect(dictionaryWords()).toEqual(["momo", "Lhasa", "Samye"]); // "old" is gone
  });
});

describe("offer to add after repeated Dismiss (device only)", () => {
  it("offers after 3 dismissals in different documents, not 3 in the same one", () => {
    noteDismissal("Samye", "doc:a");
    noteDismissal("Samye", "doc:a");
    noteDismissal("Samye", "doc:b");
    expect(shouldOffer(JSON.parse(localStorage.getItem(DISMISSALS_KEY)!), "Samye")).toBe(false);
    noteDismissal("Samye's", "doc:c"); // possessive: the same word
    expect(shouldOffer(JSON.parse(localStorage.getItem(DISMISSALS_KEY)!), "Samye")).toBe(true);
  });

  it("Add adds the word; Never stops the question", () => {
    for (const d of ["a", "b", "c"]) noteDismissal("Samye", d);
    answerOffer("Samye", "add");
    expect(dictionaryWords()).toEqual(["Samye"]);

    for (const d of ["a", "b", "c"]) noteDismissal("Tenzin", d);
    answerOffer("Tenzin", "never");
    for (const d of ["d", "e", "f"]) noteDismissal("Tenzin", d);
    expect(shouldOffer(JSON.parse(localStorage.getItem(DISMISSALS_KEY)!), "Tenzin")).toBe(false);
  });

  it("sign-out forgets the dictionary copy and the counts", () => {
    addWords(["Samye"]);
    noteDismissal("Tenzin", "doc:a");
    clearLocalUserData();
    expect(localStorage.getItem(DICTIONARY_KEY)).toBeNull();
    expect(localStorage.getItem(DISMISSALS_KEY)).toBeNull();
    expect(dictionaryWords()).toEqual([]);
  });
});
