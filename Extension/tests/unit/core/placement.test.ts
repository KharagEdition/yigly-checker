// Ports of the #[test]s in Desktop/src-tauri/src/placement.rs (the docked-pill tests are not
// ported: docking is an OS-window feature the extension does not have).
import { describe, expect, it } from "vitest";
import { card, cardAtWord, contains, GAP, pill, type Rect } from "../../../src/core/placement";

const SCREEN: Rect = { x: 0, y: 0, width: 1920, height: 1040 };
const PILL = { width: 90, height: 32 };

describe("placement (port of placement.rs)", () => {
  it("one-line field gets the pill below its corner", () => {
    const field = { x: 100, y: 100, width: 400, height: 30 };
    expect(pill(field, null, PILL, SCREEN)).toEqual({ x: 500 - 90 - GAP, y: 130 + GAP });
  });

  it("text box gets the pill inside its corner", () => {
    const field = { x: 100, y: 100, width: 400, height: 200 };
    expect(pill(field, null, PILL, SCREEN)).toEqual({ x: 406, y: 300 - 32 - GAP });
  });

  it("document pill follows the caret line", () => {
    const field = { x: 0, y: 80, width: 1900, height: 900 };
    const caret = { x: 300, y: 400, width: 1, height: 20 };
    expect(pill(field, caret, PILL, SCREEN).y).toBe(420 + GAP);
  });

  it("pill stays on screen", () => {
    const field = { x: 1800, y: 1000, width: 400, height: 30 };
    const { x, y } = pill(field, null, PILL, SCREEN);
    expect(x + 90 <= 1920 && y + 32 <= 1040).toBe(true);
  });

  it("word card goes under the word or above near the bottom", () => {
    const size = { width: 380, height: 200 };
    const word = { x: 300, y: 400, width: 60, height: 20 };
    expect(cardAtWord(word, size, SCREEN)).toEqual({ x: 300, y: 420 + GAP });
    const low = { x: 1700, y: 950, width: 60, height: 20 };
    const { x, y } = cardAtWord(low, size, SCREEN);
    expect(y).toBe(950 - 200 - GAP);
    expect(x + 380).toBeLessThanOrEqual(1920);
    expect(contains(word, 299, 419, 2) && !contains(word, 290, 400, 2)).toBe(true);
  });

  it("card goes below when no room above", () => {
    const size = { width: 380, height: 480 };
    expect(card({ x: 500, y: 50, width: 90, height: 32 }, size, SCREEN)).toEqual({ x: 590 - 380, y: 82 + GAP });
    expect(card({ x: 500, y: 700, width: 90, height: 32 }, size, SCREEN)).toEqual({ x: 590 - 380, y: 700 - 480 - GAP });
  });
});
