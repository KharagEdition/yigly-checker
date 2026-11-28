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
import { shouldOffer } from "../../../../shared/basic-check/dictionary";

/** A fake account list that applies add/remove like the server. */
function fakeServer(initial: string[] = []) {
  let words = [...initial];
  let version = 1;
  api.getDictionary.mockImplementation(async () => ({ words: [...words], version }));
  api.updateDictionary.mockImplementation(async (ops: { add?: string[]; remove?: string[] }) => {
    words = words.filter((w) => !(ops.remove ?? []).includes(w));
    for (const w of ops.add ?? []) if (!words.includes(w)) words.push(w);
    version++;
    return { words: [...words], version, rejected: [] };
  });
  return { words: () => words };
}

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

  it("says why a word is refused, and never grows past 1,000", () => {
    expect(addWords(["two words"])).toEqual([{ word: "two words", problem: "has_space" }]);
    addWords(Array.from({ length: 1000 }, (_, i) => `word${i}`));
    expect(addWords(["Samye"])).toEqual([{ word: "Samye", problem: "list_full" }]);
    expect(dictionaryWords()).toHaveLength(1000);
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
    expect(api.updateDictionary).toHaveBeenLastCalledWith({ add: [], remove: ["Lhasa"] });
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
    fakeServer();
    addWords(Array.from({ length: 250 }, (_, i) => `word${i}`));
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
