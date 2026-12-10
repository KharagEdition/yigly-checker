// Premium's fair-use pause on a tool or ranged check (429 WORD_LIMIT_REACHED, scope "fair-use"):
// the time AI is back in the user's own clock, else the server's message.
import { afterEach, describe, expect, it } from "vitest";
import { fairUsePauseText, localTime } from "../../../src/core/fair-use";
import { setLang } from "../../../src/i18n";

const at = "2026-12-09T18:40:00.000Z";

describe("fair-use pause", () => {
  afterEach(() => setLang("en"));

  it("says when AI is back, in the user's own clock", () => {
    const time = new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    expect(fairUsePauseText({ message: "server words", resetAt: at })).toBe(`Fair-use limit for AI reached. AI is back at ${time}.`);
  });

  it("falls back to the server's message, then to our own, without a usable time", () => {
    expect(fairUsePauseText({ message: "Fair use, in about 2 h.", resetAt: "broken" })).toBe("Fair use, in about 2 h.");
    expect(fairUsePauseText({})).toBe("Fair-use limit for AI reached. Try again later.");
  });

  it("Tibetan: 24-hour clock in Tibetan digits", () => {
    setLang("bo");
    const time = localTime(at)!;
    expect(time).toMatch(/^[༠-༩]{2}:[༠-༩]{2}$/);
    expect(fairUsePauseText({ resetAt: at })).toContain(time);
  });

  it("no time for a missing or broken value", () => {
    expect(localTime(null)).toBeNull();
    expect(localTime(undefined)).toBeNull();
    expect(localTime("not a date")).toBeNull();
  });
});
