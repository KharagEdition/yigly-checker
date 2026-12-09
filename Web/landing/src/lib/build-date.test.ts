import { describe, expect, it } from "vitest";
import { resolveBuildDate } from "./build-date";

const now = () => new Date("2026-12-24T08:00:00Z");

describe("resolveBuildDate (footer \"Last updated\")", () => {
  it("uses the built commit's date", () => {
    expect(resolveBuildDate({}, () => "2026-11-30T21:15:00+05:30\n", now)).toBe("2026-11-30T15:45:00.000Z");
  });

  it("prefers YIGLY_BUILD_DATE when a deploy sets it", () => {
    expect(resolveBuildDate({ YIGLY_BUILD_DATE: "2026-11-29T10:00:00Z" }, () => "2026-11-30T00:00:00Z", now)).toBe("2026-11-29T10:00:00.000Z");
  });

  it("falls back to the build time without git, or when git prints something that is not a date", () => {
    expect(resolveBuildDate({}, () => { throw new Error("git: not found"); }, now)).toBe("2026-12-24T08:00:00.000Z");
    expect(resolveBuildDate({ YIGLY_BUILD_DATE: "soon" }, () => "fatal: not a git repository", now)).toBe("2026-12-24T08:00:00.000Z");
  });
});
