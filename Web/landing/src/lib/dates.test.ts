import { describe, expect, it } from "vitest";
import { formatDate } from "./dates";

const NOV30 = "2026-11-30T12:00:00Z";
const ENGLISH_MONTH = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b/;

describe("formatDate", () => {
  it("writes Tibetan dates with Tibetan words and Western digits, never an English month", () => {
    expect(formatDate(NOV30, "bo", "day", { timeZone: "UTC" })).toBe("ཟླ་ 11 ཚེས་ 30");
    expect(formatDate(NOV30, "bo", "month", { timeZone: "UTC" })).toBe("སྤྱི་ལོ་ 2026 ཟླ་ 11");
    expect(formatDate(NOV30, "bo", "full", { timeZone: "UTC" })).toBe("སྤྱི་ལོ་ 2026 ཟླ་ 11 ཚེས་ 30");
    // Profile showed "April 2026" in Tibetan before (member since).
    for (const m of ["2026-04-03T00:00:00Z", "2026-01-15T00:00:00Z", "2026-09-09T00:00:00Z"])
      for (const style of ["day", "month", "full"] as const) expect(formatDate(m, "bo", style, { timeZone: "UTC" })).not.toMatch(ENGLISH_MONTH);
  });

  it('writes the full English date as "30 Nov 2026"', () => {
    expect(formatDate(NOV30, "en", "full", { timeZone: "UTC" })).toBe("30 Nov 2026");
  });

  it("uses the given time zone, so a build date is the same day for every visitor", () => {
    const late = "2026-11-30T23:30:00Z";
    expect(formatDate(late, "en", "full", { timeZone: "UTC" })).toBe("30 Nov 2026");
    expect(formatDate(late, "bo", "day", { timeZone: "UTC" })).toBe("ཟླ་ 11 ཚེས་ 30");
    expect(formatDate(late, "bo", "day", { timeZone: "Asia/Kolkata" })).toBe("ཟླ་ 12 ཚེས་ 1");
  });

  it("accepts a Date or a timestamp and returns an empty string for a broken date", () => {
    expect(formatDate(new Date(NOV30), "bo", "day", { timeZone: "UTC" })).toBe("ཟླ་ 11 ཚེས་ 30");
    expect(formatDate(Date.parse(NOV30), "bo", "day", { timeZone: "UTC" })).toBe("ཟླ་ 11 ཚེས་ 30");
    expect(formatDate("not a date", "bo", "full")).toBe("");
  });
});
