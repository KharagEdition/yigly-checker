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

type Body = { add?: string[]; remove?: string[]; since?: number };

/**
 * A mock account: GET and POST /v1/user/dictionary as the backend contract says. `limit` is the
 * plan's (null: an older server that answers `{ words, version }` only). With `since` it answers
 * with the changes since then while its log covers that version (`logFrom`), else the whole list.
 */
function account(words: string[] = [], opts: { signedIn?: boolean; limit?: number | null } = {}) {
  const state = {
    words: [...words],
    version: 1,
    limit: opts.limit === undefined ? 50_000 : opts.limit,
    signedIn: opts.signedIn ?? true,
    fail: null as null | "network" | { kind: "bad_request"; code: string },
    /** The oldest version the change log still covers. */
    logFrom: 1,
  };
  /** The list at each version (the change log). */
  const history = new Map<number, string[]>([[1, [...words]]]);
  const calls: { method: string; body?: Body; query?: { since: number } }[] = [];
  /** What each answer was: the whole list or the changes. */
  const answers: ("full" | "changes")[] = [];
  /** Another device changes the list. */
  const elsewhere = (add: string[], remove: string[] = []) => {
    state.words = state.words.filter((w) => !remove.includes(w));
    for (const w of add) if (!state.words.includes(w)) state.words.push(w);
    state.version++;
    history.set(state.version, [...state.words]);
  };
  const answer = (since: number | undefined, rejected?: { word: string; problem: string }[]) => {
    const extra = rejected ? { rejected } : {};
    if (state.limit === null) return { words: [...state.words], version: state.version, ...extra };
    const old = since === undefined || since < state.logFrom ? undefined : history.get(since);
    const base = { version: state.version, count: state.words.length, limit: state.limit, ...extra };
    if (!old) {
      answers.push("full");
      return { full: true, words: [...state.words], ...base };
    }
    answers.push("changes");
    return { full: false, changes: { add: state.words.filter((w) => !old.includes(w)), remove: old.filter((w) => !state.words.includes(w)) }, ...base };
  };
  const call = vi.fn(async (path: string, method: "GET" | "POST", body?: unknown, _id?: string, query?: { since: number }): Promise<WorkerResult<unknown>> => {
    expect(path).toBe(ENDPOINTS.dictionary);
    calls.push({ method, body: body as Body, ...(query ? { query } : {}) });
    if (!state.signedIn) return { ok: false, error: { kind: "signed_out" } };
    if (state.fail) return { ok: false, error: typeof state.fail === "string" ? { kind: state.fail } : state.fail };
    if (method === "POST") {
      const b = body as Body;
      expect((b.add ?? []).length).toBeLessThanOrEqual(100);
      expect((b.remove ?? []).length).toBeLessThanOrEqual(100);
      const before = [...state.words];
      state.words = state.words.filter((w) => !(b.remove ?? []).includes(w));
      const rejected: { word: string; problem: string }[] = [];
      for (const w of b.add ?? []) {
        if (state.words.includes(w)) continue;
        if (state.limit !== null && state.words.length >= state.limit) rejected.push({ word: w, problem: "list_full" });
        else state.words.push(w);
      }
      if (before.join() !== state.words.join()) {
        state.version++;
        history.set(state.version, [...state.words]);
      }
      return { ok: true, data: answer(b.since, rejected) };
    }
    return { ok: true, data: answer(query?.since) };
  });
  const store = {
    refresh: async () => (state.signedIn ? "refresh-1" : null),
    access: async () => (state.signedIn ? "access-1" : null),
  };
  return { state, calls, answers, elsewhere, api: { call } as never, store };
}

function setup(opts: { words?: string[]; signedIn?: boolean; limit?: number | null; stored?: Record<string, unknown> } = {}) {
  const storage = area(opts.stored);
  const acct = account(opts.words, { signedIn: opts.signedIn, limit: opts.limit });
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
      limit: 100,
      version: 0,
      pending: { add: [], remove: [] },
      syncedAt: 0,
    });
    expect(parseDictionary(null).words).toEqual([]);
  });

  it("loads a copy stored before limits (no limit) with the default limit", () => {
    expect(parseDictionary({ words: ["Samye"], version: 3, pending: { add: [], remove: [] }, syncedAt: 5 })).toEqual({
      words: ["Samye"],
      limit: 100,
      version: 3,
      pending: { add: [], remove: [] },
      syncedAt: 5,
    });
    expect(parseDictionary({ words: [], limit: 5000 }).limit).toBe(5000);
    for (const bad of [0, -1, 1.5, "5000", null]) expect(parseDictionary({ words: [], limit: bad }).limit).toBe(100);
  });

  it("reads the account's answer strictly", () => {
    // An older server: no `full`, no `limit`.
    expect(parseServerList({ words: ["Samye", "a b"], version: 3 })).toEqual({ full: true, words: ["Samye"], version: 3, limit: null, rejected: [] });
    expect(parseServerList({ full: true, words: ["Samye"], version: 3, count: 1, limit: 5000, rejected: [{ word: " momo ", problem: "list_full" }, 7] })).toEqual({
      full: true,
      words: ["Samye"],
      version: 3,
      limit: 5000,
      rejected: ["momo"],
    });
    const changes = { full: false, changes: { add: ["Samye", "a b"], remove: ["momo"] }, version: 4, count: 9, limit: 100 };
    expect(parseServerList(changes, true)).toEqual({ full: false, changes: { add: ["Samye"], remove: ["momo"] }, version: 4, limit: 100, rejected: [] });
    // Changes are taken only as the answer to a request that sent `since`.
    expect(parseServerList(changes)).toBeNull();
    expect(parseServerList({ full: false, changes: { add: [] }, version: 4 }, true)).toBeNull();
    expect(parseServerList({ full: true, version: 3 })).toBeNull();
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

  it("refuses a word with the reason, and a full list (100 words until an account says more)", async () => {
    const { dict } = setup({ signedIn: false, stored: { [DICTIONARY_KEY]: { words: Array.from({ length: 100 }, (_, i) => `word${i}x`) } } });
    expect(await dict.add("two words")).toEqual({ ok: false, error: { kind: "bad_request", code: "has_space" } });
    expect(await dict.add("x".repeat(41))).toEqual({ ok: false, error: { kind: "bad_request", code: "too_long" } });
    expect(await dict.add("Samyeབསམ")).toEqual({ ok: false, error: { kind: "bad_request", code: "mixed_script" } });
    expect(await dict.add("Samye")).toEqual({ ok: false, error: { kind: "bad_request", code: "list_full" } });
    // A word that is there already is fine.
    expect(await dict.add("word5x")).toEqual({ ok: true, data: { word: "word5x" } });
    // With room again it takes one more.
    await dict.remove("word5x");
    expect(await dict.add("Samye")).toEqual({ ok: true, data: { word: "Samye" } });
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
    expect(acct.calls.at(-1)).toEqual({ method: "GET", body: undefined, query: { since: 2 } });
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

const many = (n: number, tag = "w") => Array.from({ length: n }, (_, i) => `${tag}${i}x`);

describe("the plan's limit comes from the account", () => {
  it("free (100): the 101st word is refused as list_full", async () => {
    const { dict, stored } = setup({ words: many(100), limit: 100, stored: { [DICTIONARY_KEY]: { words: [], limit: 5000 } } });
    await dict.refresh(true);
    expect(stored()).toMatchObject({ limit: 100 });
    expect(stored().words).toHaveLength(100);
    expect(await dict.add("Samye")).toEqual({ ok: false, error: { kind: "bad_request", code: "list_full" } });
  });

  it("premium (50,000): takes more than 1,000 words", async () => {
    const { dict, acct, stored, settle } = setup({ words: many(1000), limit: 50_000 });
    await dict.refresh(true);
    expect(stored().limit).toBe(50_000);
    expect(await dict.add("Samye")).toEqual({ ok: true, data: { word: "Samye" } });
    await settle();
    expect(acct.state.words).toHaveLength(1001);
    expect(stored().words).toHaveLength(1001);
  });

  it("after a downgrade a list over the limit keeps every word: removes work, adds are refused", async () => {
    const { dict, acct, stored, settle } = setup({ words: many(120), limit: 100 });
    await dict.refresh(true);
    expect(stored()).toMatchObject({ limit: 100 });
    expect(stored().words).toHaveLength(120);
    expect(await dict.add("Samye")).toEqual({ ok: false, error: { kind: "bad_request", code: "list_full" } });
    expect(await dict.remove("w0x")).toEqual({ ok: true, data: { word: "w0x" } });
    await settle();
    expect(acct.state.words).toHaveLength(119);
    expect(stored().words).toHaveLength(119);
  });

  it("keeps the stored limit when an older server does not send one", async () => {
    const { dict, stored } = setup({ words: ["Lhasa"], limit: null, stored: { [DICTIONARY_KEY]: { words: [], limit: 5000 } } });
    await dict.refresh(true);
    expect(stored()).toMatchObject({ words: ["Lhasa"], limit: 5000, version: 1 });
  });

  it("goes back to the default limit on sign-out", async () => {
    const { dict, acct, stored } = setup({ words: ["Lhasa"], limit: 50_000 });
    await dict.refresh(true);
    expect(stored().limit).toBe(50_000);
    acct.state.signedIn = false;
    await dict.signedOut();
    expect(await dict.words()).toEqual([]);
    for (const w of many(100)) await dict.add(w);
    expect(await dict.add("Samye")).toMatchObject({ ok: false, error: { code: "list_full" } });
  });
});

describe("incremental sync (since)", () => {
  it("reads only the changes since the copy's version and applies them", async () => {
    const { dict, acct, stored } = setup({ words: ["Lhasa", "momo"] });
    await dict.refresh(true);
    // The first read has no version to build on: the whole list.
    expect(acct.calls[0]).toEqual({ method: "GET", body: undefined });
    expect(acct.answers).toEqual(["full"]);
    acct.elsewhere(["Samye"], ["momo"]);
    await dict.refresh(true);
    expect(acct.calls.at(-1)).toEqual({ method: "GET", body: undefined, query: { since: 1 } });
    expect(acct.answers.at(-1)).toBe("changes");
    expect(stored()).toMatchObject({ words: ["Lhasa", "Samye"], version: 2 });
  });

  it("sends since with a change and applies the changes it gets back (with others' changes)", async () => {
    const { dict, acct, stored, settle } = setup({ words: ["Lhasa"] });
    await dict.refresh(true);
    acct.elsewhere(["Tashi"]);
    await dict.add("Samye");
    await settle();
    expect(acct.calls.at(-1)).toEqual({ method: "POST", body: { add: ["Samye"], since: 1 } });
    expect(acct.answers.at(-1)).toBe("changes");
    expect([...stored().words].sort()).toEqual(["Lhasa", "Samye", "Tashi"]);
    expect(stored()).toMatchObject({ version: 3, pending: { add: [], remove: [] } });
  });

  it("drops a sent add the account refused (the plan went down): the change log never has it", async () => {
    const { dict, acct, stored, settle } = setup({ words: many(100), limit: 5000 });
    await dict.refresh(true);
    acct.state.limit = 100; // downgraded on another device
    // The copy still says 5,000: the add is taken here at once...
    expect(await dict.add("Samye")).toEqual({ ok: true, data: { word: "Samye" } });
    expect(stored().words).toContain("Samye");
    await settle();
    // ...and refused by the account, which answers with (no) changes since the copy's version.
    expect(acct.calls.at(-1)).toEqual({ method: "POST", body: { add: ["Samye"], since: 1 } });
    expect(acct.answers.at(-1)).toBe("changes");
    expect(stored().words).not.toContain("Samye");
    expect(stored()).toMatchObject({ limit: 100, pending: { add: [], remove: [] } });
    expect(stored().words).toHaveLength(100);
  });

  it("a whole-list answer replaces the account's part, with queued changes on top", async () => {
    const { dict, acct, stored, settle } = setup({ words: ["Lhasa", "momo"] });
    await dict.refresh(true);
    acct.elsewhere(["Samye"], ["momo"]);
    acct.state.logFrom = 99; // the server's log no longer covers the copy's version
    acct.state.fail = "network";
    await dict.add("Tashi");
    await settle();
    acct.state.fail = null;
    await dict.refresh(true);
    expect(acct.calls.filter((c) => c.method === "POST").at(-1)).toEqual({ method: "POST", body: { add: ["Tashi"], since: 1 } });
    expect(acct.answers.at(-1)).toBe("full");
    expect([...stored().words].sort()).toEqual(["Lhasa", "Samye", "Tashi"]);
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
