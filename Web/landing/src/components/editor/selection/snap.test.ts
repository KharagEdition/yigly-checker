// @vitest-environment node
import { describe, expect, it } from "vitest";
import { loadFixtures, type SnapCase } from "./fixtures";
import { isValidRange, snapSelection } from "./snap";

describe("snapSelection port matches the server (shared/selection-fixtures/snap.json)", () => {
  const cases = loadFixtures<SnapCase>("snap");
  it("has the cases", () => expect(cases.length).toBeGreaterThan(15));
  it.each(cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(isValidRange(c.input.text, c.input.selection)).toBe(true);
    const got = snapSelection(c.input.text, c.input.selection);
    expect({ start: got.start, end: got.end }).toEqual(c.expected);
    // It never shrinks, and the inner range only drops whitespace.
    expect(got.start).toBeLessThanOrEqual(c.input.selection.start);
    expect(got.end).toBeGreaterThanOrEqual(c.input.selection.end);
    expect(c.input.text.slice(got.start, got.end).trim()).toBe(c.input.text.slice(got.innerStart, got.innerEnd));
  });
});
