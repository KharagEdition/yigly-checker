// The "Updated …" date comes from the build (scripts/build-date.mjs), never the user's clock.

import { describe, expect, it } from "vitest";
import { buildDate } from "../../scripts/build-date.mjs";

describe("buildDate", () => {
  it("takes the commit's own day from git", () => {
    expect(buildDate({}, () => "2026-11-30T23:10:00+05:30")).toBe("2026-11-30");
  });

  it("prefers YIGLY_BUILD_DATE when it is a date", () => {
    expect(buildDate({ YIGLY_BUILD_DATE: "2026-12-01" }, () => "2026-11-30T10:00:00Z")).toBe("2026-12-01");
    expect(buildDate({ YIGLY_BUILD_DATE: "tomorrow" }, () => "2026-11-30T10:00:00Z")).toBe("2026-11-30");
  });

  it("falls back to today's date when there is no git", () => {
    const today = new Date().toISOString().slice(0, 10);
    expect(
      buildDate({}, () => {
        throw new Error("no git");
      }),
    ).toBe(today);
    expect(buildDate({}, () => "")).toBe(today);
  });
});
