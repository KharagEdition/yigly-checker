// The personal dictionary in the service worker: the stored copy, the op queue and its sync with the
// account (mocked), the union on sign-in, sign-out, the dismissal counts, and Harper's word list.
import { describe, expect, it, vi } from "vitest";
import { ENDPOINTS } from "../../../src/bg/api";
import { createDictionary, parseServerList, RETRY_AFTER_MS, SYNC_TTL_MS, withUserWords } from "../../../src/bg/dictionary";
import type { WorkerResult } from "../../../src/bg/wire";
import { DICTIONARY_KEY, DISMISSALS_KEY, parseDictionary, parseDismissals } from "../../../src/dictionary";
import { himalayanWords } from "../../../../shared/basic-check/words";

/** An in-memory storage.local. */
function area(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = structuredClone(initial);
  return {
    data,
    async get(key: string) {
      return key in data ? { [key]: structuredClone(data[key]) } : {};
    },
    async set(items: Record<string, unknown>) {
      for (const [k, v] of Object.entries(items)) data[k] = structuredClone(v);
    },
    async remove(keys: string | string[]) {
      for (const k of Array.isArray(keys) ? keys : [keys]) delete data[k];
    },
  };
}

/** A mock account: GET and POST /v1/user/dictionary as the backend contract says. */
function account(words: string[] = [], opts: { signedIn?: boolean } = {}) {
  const state = { words: [...words], version: 1, signedIn: opts.signedIn ?? true, fail: null as null | "network" | { kind: "bad_request"; code: string } };
  const calls: { method: string; body?: { add?: string[]; remove?: string[] } }[] = [];
  const call = vi.fn(async (path: string, method: "GET" | "POST", body?: unknown): Promise<WorkerResult<unknown>> => {
    expect(path).toBe(ENDPOINTS.dictionary);
    calls.push({ method, body: body as { add?: string[]; remove?: string[] } });
    if (!state.signedIn) return { ok: false, error: { kind: "signed_out" } };
    if (state.fail) return { ok: false, error: typeof state.fail === "string" ? { kind: state.fail } : state.fail };
    if (method === "POST") {
      const b = body as { add?: string[]; remove?: string[] };
      expect((b.add ?? []).length).toBeLessThanOrEqual(100);
      expect((b.remove ?? []).length).toBeLessThanOrEqual(100);
      state.words = state.words.filter((w) => !(b.remove ?? []).includes(w));
      for (const w of b.add ?? []) if (!state.words.includes(w)) state.words.push(w);
      state.version++;
      return { ok: true, data: { words: [...state.words], version: state.version, rejected: [] } };
    }
    return { ok: true, data: { words: [...state.words], version: state.version } };
  });
  const store = {
    refresh: async () => (state.signedIn ? "refresh-1" : null),
    access: async () => (state.signedIn ? "access-1" : null),
  };
  return { state, calls, api: { call } as never, store };
}

function setup(opts: { words?: string[]; signedIn?: boolean; stored?: Record<string, unknown> } = {}) {
  const storage = area(opts.stored);
  const acct = account(opts.words, { signedIn: opts.signedIn });
  let t = 1_000_000;
  const dict = createDictionary({ area: storage, api: acct.api, store: acct.store, now: () => t });
  const stored = () => parseDictionary(storage.data[DICTIONARY_KEY]);
  /** Lets the background sync (flushSoon) finish. */
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return { dict, storage, acct, stored, settle, tick: (ms: number) => (t += ms) };
}

describe("the stored dictionary", () => {
  it("keeps only valid, unique words and a sane queue", () => {
    expect(parseDictionary({ words: ["Samye", "Samye", "two words", 5, "བསམ་ཡས།"], version: -1, pending: { add: ["x y"], remove: "no" }, syncedAt: "x" })).toEqual({
      words: ["Samye", "བསམ་ཡས"],
      version: 0,
      pending: { add: [], remove: [] },
      syncedAt: 0,
    });
    expect(parseDictionary(null).words).toEqual([]);
  });

  it("reads the account's answer strictly", () => {
    expect(parseServerList({ words: ["Samye", "a b"], version: 3 })).toEqual({ words: ["Samye"], version: 3 });
    expect(parseServerList({ words: "Samye", version: 3 })).toBeNull();
    expect(parseServerList({ words: [], version: "3" })).toBeNull();
    expect(parseServerList(null)).toBeNull();
  });
});

describe("signed out: a list on this device only", () => {
  it("adds and removes with no request and no queue", async () => {
    const { dict, acct, stored, settle } = setup({ signedIn: false });
    expect(await dict.add(" Samye ")).toEqual({ ok: true, data: { word: "Samye" } });
    expect(await dict.add("momo")).toEqual({ ok: true, data: { word: "momo" } });
    expect(await dict.remove("momo")).toEqual({ ok: true, data: { word: "momo" } });
    await settle();
    expect(stored().words).toEqual(["Samye"]);
    expect(stored().pending).toEqual({ add: [], remove: [] });
    expect(acct.calls).toEqual([]);
  });

  it("refuses a word with the reason, and a full list", async () => {
    const { dict } = setup({ signedIn: false, stored: { [DICTIONARY_KEY]: { words: Array.from({ length: 1000 }, (_, i) => `word${i}x`) } } });
    expect(await dict.add("two words")).toEqual({ ok: false, error: { kind: "bad_request", code: "has_space" } });
    expect(await dict.add("x".repeat(41))).toEqual({ ok: false, error: { kind: "bad_request", code: "too_long" } });
    expect(await dict.add("Samyeབསམ")).toEqual({ ok: false, error: { kind: "bad_request", code: "mixed_script" } });
    expect(await dict.add("Samye")).toEqual({ ok: false, error: { kind: "bad_request", code: "list_full" } });
    // A word that is there already is fine.
    expect(await dict.add("word5x")).toEqual({ ok: true, data: { word: "word5x" } });
  });
});

describe("signed in: operations synced with the account", () => {
  it("applies a change at once, then sends it and takes the account's list", async () => {
    const { dict, acct, stored, settle } = setup({ words: ["Lhasa"] });
    await dict.add("Samye");
    // Optimistic: the copy has it before the account answered.
    expect(stored().words).toEqual(["Samye"]);
    await settle();
    expect(acct.calls).toEqual([{ method: "POST", body: { add: ["Samye"] } }]);
    expect(stored()).toMatchObject({ words: ["Lhasa", "Samye"], version: 2, pending: { add: [], remove: [] } });
  });

  it("keeps the queue while offline and sends it later, in order", async () => {
    const { dict, acct, stored, settle } = setup({ words: ["Lhasa"] });
    acct.state.fail = "network";
    await dict.add("Samye");
    await dict.remove("Lhasa");
    await settle();
    expect(stored().pending).toEqual({ add: ["Samye"], remove: ["Lhasa"] });
    expect(stored().words).toEqual(["Samye"]);
    acct.state.fail = null;
    await dict.refresh(true);
    expect(acct.calls.at(-2)).toEqual({ method: "POST", body: { add: ["Samye"], remove: ["Lhasa"] } });
    expect(acct.calls.at(-1)).toEqual({ method: "GET", body: undefined });
    expect(stored()).toMatchObject({ words: ["Samye"], pending: { add: [], remove: [] } });
  });

  it("an add then a remove of the same word leaves only the remove queued", async () => {
    const { dict, acct, stored, settle } = setup();
    acct.state.fail = "network";
    await dict.add("Samye");
    await dict.remove("Samye");
    await settle();
    expect(stored().pending).toEqual({ add: [], remove: ["Samye"] });
  });

  it("drops a batch the account refuses as invalid instead of retrying it for ever", async () => {
    const { dict, acct, stored, settle } = setup();
    acct.state.fail = { kind: "bad_request", code: "VALIDATION_ERROR" };
    await dict.add("Samye");
    await settle();
    expect(stored().pending).toEqual({ add: [], remove: [] });
  });

  it("keeps the batch when the server has no dictionary yet (404) or another 4xx", async () => {
    const { dict, acct, stored, settle } = setup();
    acct.state.fail = { kind: "bad_request", code: "NOT_FOUND" };
    await dict.add("Samye");
    await settle();
    expect(stored().pending).toEqual({ add: ["Samye"], remove: [] });
    expect(stored().words).toEqual(["Samye"]);
  });

  it("reads the account again only when the copy is older than 10 minutes", async () => {
    const { dict, acct, tick } = setup({ words: ["Lhasa"] });
    await dict.refresh();
    expect(acct.calls.map((c) => c.method)).toEqual(["GET"]);
    await dict.refresh();
    expect(acct.calls).toHaveLength(1);
    tick(SYNC_TTL_MS + 1);
    await dict.refresh();
    expect(acct.calls).toHaveLength(2);
  });

  it("does not ask again before every check while the account fails", async () => {
    const { dict, acct, tick } = setup();
    acct.state.fail = "network";
    await dict.refresh();
    await dict.refresh();
    expect(acct.calls).toHaveLength(1);
    tick(RETRY_AFTER_MS + 1);
    await dict.refresh();
    expect(acct.calls).toHaveLength(2);
  });

  it("sends a long queue in batches of 100", async () => {
    const words = Array.from({ length: 250 }, (_, i) => `name${i}x`);
    const { dict, acct, stored } = setup({ stored: { [DICTIONARY_KEY]: { words, pending: { add: words, remove: [] } } } });
    await dict.refresh(true);
    expect(acct.calls.filter((c) => c.method === "POST").map((c) => c.body?.add?.length)).toEqual([100, 100, 50]);
    expect(stored().words).toHaveLength(250);
    expect(stored().pending.add).toEqual([]);
  });
});

describe("sign-in and sign-out", () => {
  it("adds the device's words to the account on sign-in: a union, nothing removed", async () => {
    const { dict, acct, stored } = setup({ words: ["Lhasa", "momo"], stored: { [DICTIONARY_KEY]: { words: ["Samye", "momo"] } } });
    await dict.signedIn();
    expect(acct.calls[0]).toEqual({ method: "POST", body: { add: ["Samye", "momo"] } });
    expect(acct.calls.at(-1)?.method).toBe("GET");
    expect([...stored().words].sort()).toEqual(["Lhasa", "Samye", "momo"]);
    expect(acct.state.words.sort()).toEqual(["Lhasa", "Samye", "momo"]);
  });

  it("clears the copy and the dismissal counts on sign-out", async () => {
    const { dict, storage } = setup({ words: ["Lhasa"] });
    await dict.refresh(true);
    await dict.noteDismissal("Samye", "page-f1");
    expect(storage.data[DICTIONARY_KEY]).toBeDefined();
    expect(storage.data[DISMISSALS_KEY]).toBeDefined();
    await dict.signedOut();
    expect(storage.data[DICTIONARY_KEY]).toBeUndefined();
    expect(storage.data[DISMISSALS_KEY]).toBeUndefined();
    expect(await dict.words()).toEqual([]);
  });
});

describe("offer to add after repeated Dismiss (device only)", () => {
  it("offers after 3 dismissals in different texts, not in the same one", async () => {
    const { dict, acct, storage } = setup({ signedIn: false });
    expect(await dict.noteDismissal("Samye", "p1-f1")).toEqual({ ok: true, data: { offer: false } });
    expect(await dict.noteDismissal("Samye", "p1-f1")).toEqual({ ok: true, data: { offer: false } });
    expect(await dict.noteDismissal("SAMYE", "p1-f1")).toEqual({ ok: true, data: { offer: false } });
    expect(await dict.noteDismissal("Samye", "p2-f1")).toEqual({ ok: true, data: { offer: false } });
    expect(await dict.noteDismissal("Samye", "p3-f4")).toEqual({ ok: true, data: { offer: true } });
    // The counts stay on this device: no request.
    expect(acct.calls).toEqual([]);
    const saved = parseDismissals(storage.data[DISMISSALS_KEY]);
    expect(saved.entries[0]).toMatchObject({ word: "samye", count: 3 });
  });

  it("Add adds the word and stops counting; Not now starts again; Never stops asking", async () => {
    const { dict, storage } = setup({ signedIn: false });
    for (const k of ["a", "b", "c"]) await dict.noteDismissal("Samye", k);
    expect(await dict.answerOffer("Samye", "not_now")).toEqual({ ok: true, data: null });
    expect(await dict.noteDismissal("Samye", "d")).toEqual({ ok: true, data: { offer: false } });
    expect(await dict.noteDismissal("Samye", "e")).toEqual({ ok: true, data: { offer: false } });
    expect(await dict.noteDismissal("Samye", "f")).toEqual({ ok: true, data: { offer: true } });
    expect(await dict.answerOffer("Samye", "add")).toEqual({ ok: true, data: { word: "Samye" } });
    expect(await dict.words()).toEqual(["Samye"]);
    for (const k of ["a", "b", "c"]) await dict.noteDismissal("Tashi", k);
    await dict.answerOffer("Tashi", "never");
    for (const k of ["d", "e", "f"]) expect(await dict.noteDismissal("Tashi", k)).toEqual({ ok: true, data: { offer: false } });
    expect(parseDismissals(storage.data[DISMISSALS_KEY]).never).toEqual(["tashi"]);
  });

  it("does not count a span that is not one word", async () => {
    const { dict, storage } = setup({ signedIn: false });
    await dict.noteDismissal("is are", "a");
    expect(parseDismissals(storage.data[DISMISSALS_KEY]).entries).toEqual([]);
  });
});

describe("Harper gets the user's words", () => {
  it("imports added words, and re-imports everything when one is removed", async () => {
    const harper = { importWords: vi.fn(async (_w: string[]) => {}), clearWords: vi.fn(async () => {}) };
    let words = ["Samye"];
    const sync = withUserWords(harper, async () => words);
    await sync();
    expect(harper.importWords).toHaveBeenLastCalledWith(["Samye", "Samye's", "Samye’s"]);
    await sync(); // no change: nothing to do
    expect(harper.importWords).toHaveBeenCalledTimes(1);
    words = ["Samye", "momo"];
    await sync();
    expect(harper.importWords).toHaveBeenLastCalledWith(["momo", "momo's", "momo’s"]);
    words = ["momo"];
    await sync();
    expect(harper.clearWords).toHaveBeenCalledTimes(1);
    const last = harper.importWords.mock.calls.at(-1)![0];
    expect(last).toContain("momo");
    expect(last).not.toContain("Samye");
    expect(last.length).toBe(himalayanWords().length + 3);
  });
});
