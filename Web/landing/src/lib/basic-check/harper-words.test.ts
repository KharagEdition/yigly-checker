import { describe, expect, it, vi } from "vitest";
import { harperWordSync } from "./index";

// Harper learns the user's personal dictionary (plan §3.3): added words are imported; a removal clears
// Harper's added words and imports the Himalayan list and the user's words again (harper.js cannot
// remove one word). Changes run one at a time.

function fakeHarper() {
  let known = new Set<string>();
  return {
    importWords: vi.fn(async (words: string[]) => words.forEach((w) => known.add(w))),
    clearWords: vi.fn(async () => {
      known = new Set();
    }),
    known: () => known,
  };
}

describe("harperWordSync", () => {
  it("imports new words once, and re-imports after a removal", async () => {
    const harper = fakeHarper();
    let words: string[] = ["Samye"];
    const sync = harperWordSync(harper, () => words);

    await sync();
    expect(harper.known().has("Samye")).toBe(true);
    expect(harper.known().has("Samye's")).toBe(true);
    await sync(); // unchanged: no call
    expect(harper.importWords).toHaveBeenCalledTimes(1);

    words = ["Samye", "Tenzin", "བསམ་ཡས"];
    await sync();
    expect(harper.importWords).toHaveBeenLastCalledWith(expect.arrayContaining(["Tenzin"]));
    expect(harper.known().has("བསམ་ཡས")).toBe(false); // Harper never reads Tibetan
    expect(harper.clearWords).not.toHaveBeenCalled();

    words = ["Tenzin"];
    await sync();
    expect(harper.clearWords).toHaveBeenCalledTimes(1);
    expect(harper.known().has("Samye")).toBe(false);
    expect(harper.known().has("Tenzin")).toBe(true);
    expect(harper.known().has("Lhasa")).toBe(true); // the Himalayan list is back
  });

  it("a failed import is tried again on the next sync", async () => {
    const harper = fakeHarper();
    harper.importWords.mockRejectedValueOnce(new Error("busy"));
    const sync = harperWordSync(harper, () => ["Samye"]);
    await sync();
    expect(harper.known().has("Samye")).toBe(false);
    await sync();
    expect(harper.known().has("Samye")).toBe(true);
  });
});
