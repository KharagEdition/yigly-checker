// The card's note when the rules answered because Premium's fair-use limit is reached
// (owner's request 2026-11-26): the time AI is back, never "AI unavailable".
import { describe, expect, it } from "vitest";
import { fairUseNote } from "../../../src/content/controller";

describe("fairUseNote", () => {
  it("says when AI is back, in the user's own clock", () => {
    const at = "2026-11-30T18:40:00.000Z";
    const time = new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    expect(fairUseNote(at)).toBe(`Fair-use limit for AI reached — basic fixes until ${time}.`);
  });

  it("nothing for a missing or broken time (the plain 'AI unavailable' note shows)", () => {
    expect(fairUseNote(null)).toBeNull();
    expect(fairUseNote("not a date")).toBeNull();
  });
});
