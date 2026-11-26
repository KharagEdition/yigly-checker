// "Your dictionary" on the options page: the list from storage, search, add (with the reason a word
// is refused), remove, and the count.
import { afterEach, describe, expect, it } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { Options } from "../../../src/ui/Options";
import { localProblem, searchWords } from "../../../src/ui/DictionarySection";
import { createDictionaryAccess, createDictionaryReader, DICTIONARY_KEY } from "../../../src/dictionary";
import type { WorkerRequest, WorkerResult } from "../../../src/bg/wire";
import type { Ask } from "../../../src/ui/ask";
import { memoryStorage } from "../helpers/settings";

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

/** Options with a fake worker that changes the stored list as the real one does. */
async function mount(words: string[], refuse?: string) {
  const mem = memoryStorage({ [DICTIONARY_KEY]: { words } });
  const asks: WorkerRequest[] = [];
  const ask = (async (req: WorkerRequest): Promise<WorkerResult<unknown>> => {
    asks.push(req);
    const list = (mem.data[DICTIONARY_KEY] as { words: string[] }).words;
    if (req.action === "dictionaryAdd") {
      if (refuse) return { ok: false, error: { kind: "bad_request", code: refuse } };
      await mem.area.set({ [DICTIONARY_KEY]: { words: [...list, req.word] } });
      return { ok: true, data: { word: req.word } };
    }
    if (req.action === "dictionaryRemove") {
      await mem.area.set({ [DICTIONARY_KEY]: { words: list.filter((w) => w !== req.word) } });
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
    const { asks } = await mount(["Samye", "བསམ་ཡས"]);
    expect(listed()).toEqual(["Samye", "བསམ་ཡས"]);
    expect(section().querySelector("h2")!.textContent).toContain("2 / 1,000");
    expect(asks).toContainEqual({ action: "dictionarySync" });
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

  it("says the list is full", async () => {
    await mount(Array.from({ length: 1000 }, (_, i) => `w${i}x`));
    await typeWord("Samye");
    expect(section().querySelector('[role="alert"]')!.textContent).toContain("Your dictionary is full (1,000 words)");
  });

  it("shows the worker's reason when it refuses", async () => {
    await mount([], "list_full");
    await typeWord("Samye");
    expect(section().querySelector('[role="alert"]')!.textContent).toContain("is full");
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
    expect(localProblem([], "Samye")).toBeNull();
    expect(localProblem([], " ")).toBe("empty");
    expect(searchWords(["Samye", "momo"], " mo ")).toEqual(["momo"]);
    expect(searchWords(["Samye"], "")).toEqual(["Samye"]);
  });
});

