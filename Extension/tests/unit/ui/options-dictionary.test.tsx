// "Your dictionary" on the options page: the list from storage, search, add (with the reason a word
// is refused), remove, and the count.
import { afterEach, describe, expect, it } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { Options } from "../../../src/ui/Options";
import { localProblem, searchWords } from "../../../src/ui/DictionarySection";
import { createDictionaryAccess, createDictionaryReader, DICTIONARY_KEY, problemText } from "../../../src/dictionary";
import type { WorkerRequest, WorkerResult } from "../../../src/bg/wire";
import type { Ask } from "../../../src/ui/ask";
import { memoryStorage } from "../helpers/settings";

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

/** Options with a fake worker that changes the stored list as the real one does. */
async function mount(words: string[], refuse?: string, limit?: number) {
  const mem = memoryStorage({ [DICTIONARY_KEY]: { words, ...(limit === undefined ? {} : { limit }) } });
  const asks: WorkerRequest[] = [];
  const ask = (async (req: WorkerRequest): Promise<WorkerResult<unknown>> => {
    asks.push(req);
    const stored = mem.data[DICTIONARY_KEY] as { words: string[] };
    const list = stored.words;
    if (req.action === "dictionaryAdd") {
      if (refuse) return { ok: false, error: { kind: "bad_request", code: refuse } };
      await mem.area.set({ [DICTIONARY_KEY]: { ...stored, words: [...list, req.word] } });
      return { ok: true, data: { word: req.word } };
    }
    if (req.action === "dictionaryRemove") {
      await mem.area.set({ [DICTIONARY_KEY]: { ...stored, words: list.filter((w) => w !== req.word) } });
      return { ok: true, data: { word: req.word } };
    }
    return { ok: true, data: null };
  }) as Ask;
  const dictionary = createDictionaryAccess(ask, createDictionaryReader(mem.area, mem.changed));
  host = document.createElement("div");
  document.body.appendChild(host);
  await act(async () => render(<Options settings={mem.store} dictionary={dictionary} />, host));
  await act(async () => {});
  await act(async () => {});
  return { asks, mem };
}

const section = () => host.querySelector<HTMLElement>("section.dictionary")!;
const listed = () => Array.from(section().querySelectorAll(".words li span")).map((s) => s.textContent);

async function typeWord(value: string) {
  const input = section().querySelector<HTMLInputElement>(".add-word input")!;
  await act(async () => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => section().querySelector<HTMLFormElement>(".add-word")!.requestSubmit());
  await act(async () => {});
}

describe("Your dictionary", () => {
  it("lists the words with the count and asks the worker to sync", async () => {
    const { asks } = await mount(["Samye", "བསམ་ཡས"], undefined, 5000);
    expect(listed()).toEqual(["Samye", "བསམ་ཡས"]);
    // The account's limit, as the worker stored it.
    expect(section().querySelector("h2")!.textContent).toContain("2 / 5,000");
    expect(asks).toContainEqual({ action: "dictionarySync" });
  });

  it("counts against 100 before the account has said (a copy stored without a limit)", async () => {
    await mount(["Samye"]);
    expect(section().querySelector("h2")!.textContent).toContain("1 / 100");
  });

  it("follows the limit when the worker stores a new one", async () => {
    const { mem } = await mount(["Samye"], undefined, 100);
    await act(async () => mem.area.set({ [DICTIONARY_KEY]: { words: ["Samye"], limit: 50_000 } }));
    expect(section().querySelector("h2")!.textContent).toContain("1 / 50,000");
  });

  it("says when the list is empty", async () => {
    await mount([]);
    expect(section().textContent).toContain("No words yet.");
  });

  it("adds a typed word through the worker", async () => {
    const { asks } = await mount(["Samye"]);
    await typeWord("momo");
    expect(asks).toContainEqual({ action: "dictionaryAdd", word: "momo" });
    expect(listed()).toEqual(["Samye", "momo"]);
    expect(section().querySelector<HTMLInputElement>(".add-word input")!.value).toBe("");
  });

  it("shows why a word is refused, without asking the worker", async () => {
    const { asks } = await mount([]);
    const refused: [string, string][] = [
      ["two words", "without spaces"],
      ["x".repeat(41), "too long"],
      ["Samyeབསམ", "one script"],
      ["a/b", "a character"],
      ["བ་བ་བ་བ་བ་བ་བ་བ་བ", "8 syllables"],
    ];
    for (const [word, text] of refused) {
      await typeWord(word);
      expect(section().querySelector('[role="alert"]')!.textContent, word).toContain(text);
    }
    expect(asks.filter((a) => a.action === "dictionaryAdd")).toEqual([]);
  });

  it("says the list is full at the plan's limit (free: 100)", async () => {
    const { asks } = await mount(Array.from({ length: 100 }, (_, i) => `w${i}x`), undefined, 100);
    await typeWord("Samye");
    expect(section().querySelector('[role="alert"]')!.textContent).toContain("Your dictionary is full (100 words on your plan)");
    expect(asks.filter((a) => a.action === "dictionaryAdd")).toEqual([]);
  });

  it("takes more than 1,000 words on premium", async () => {
    const { asks } = await mount(Array.from({ length: 1000 }, (_, i) => `w${i}x`), undefined, 50_000);
    await typeWord("Samye");
    expect(section().querySelector('[role="alert"]')).toBeNull();
    expect(asks).toContainEqual({ action: "dictionaryAdd", word: "Samye" });
    expect(section().querySelector("h2")!.textContent).toContain("1,001 / 50,000");
  });

  it("over the limit after a downgrade: shows 120 / 100 and refuses adds", async () => {
    await mount(Array.from({ length: 120 }, (_, i) => `w${i}x`), undefined, 100);
    expect(section().querySelector("h2")!.textContent).toContain("120 / 100");
    await typeWord("Samye");
    expect(section().querySelector('[role="alert"]')!.textContent).toContain("Your dictionary is full (100 words on your plan)");
  });

  it("shows the worker's reason when it refuses", async () => {
    await mount([], "list_full", 5000);
    await typeWord("Samye");
    expect(section().querySelector('[role="alert"]')!.textContent).toContain("is full (5,000 words on your plan)");
  });

  it("removes a word with ×", async () => {
    const { asks } = await mount(["Samye", "momo"]);
    await act(async () => section().querySelector<HTMLButtonElement>('button[aria-label="Remove Samye from your dictionary"]')!.click());
    await act(async () => {});
    expect(asks).toContainEqual({ action: "dictionaryRemove", word: "Samye" });
    expect(listed()).toEqual(["momo"]);
  });

  it("searches the list", async () => {
    await mount(["Samye", "momo", "Lhasa"]);
    const search = section().querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => {
      search.value = "SA";
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(listed()).toEqual(["Samye", "Lhasa"]);
    await act(async () => {
      search.value = "zz";
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(section().textContent).toContain("No words match.");
  });
});

describe("helpers", () => {
  it("localProblem and searchWords", () => {
    expect(localProblem([], "Samye", 100)).toBeNull();
    expect(localProblem([], " ", 100)).toBe("empty");
    expect(localProblem(["a"], "Samye", 1)).toBe("list_full");
    expect(localProblem(["a"], "a", 1)).toBeNull();
    expect(searchWords(["Samye", "momo"], " mo ")).toEqual(["momo"]);
    expect(searchWords(["Samye"], "")).toEqual(["Samye"]);
  });

  it("problemText shows the limit it is given (the card and the options page pass the account's)", () => {
    expect(problemText("list_full", 100)).toBe("Your dictionary is full (100 words on your plan). Remove a word to add another.");
    expect(problemText("list_full", 50_000)).toContain("50,000 words");
  });

  it("the reader gives the stored limit, and the default for a copy without one", async () => {
    const mem = memoryStorage({ [DICTIONARY_KEY]: { words: ["Samye"] } });
    const reader = createDictionaryReader(mem.area, mem.changed);
    expect((await reader.get()).limit).toBe(100);
    const seen: number[] = [];
    reader.watch((v) => seen.push(v.limit));
    await mem.area.set({ [DICTIONARY_KEY]: { words: ["Samye"], limit: 5000 } });
    expect(seen).toEqual([5000]);
  });
});

