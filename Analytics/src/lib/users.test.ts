import { describe, expect, it } from "vitest";
import type { TimelineItem } from "../../../shared/analytics-contract";
import { describeProps, groupByDay, locationNote, segmentText, validateReason } from "./users";

describe("validateReason", () => {
  it("needs a real reason, within bounds", () => {
    expect(validateReason("")).toMatch(/at least 10/);
    expect(validateReason("   short   ")).toMatch(/at least 10/);
    expect(validateReason("ticket 1234: wrong fix")).toBeNull();
    expect(validateReason("x".repeat(501))).toMatch(/under 500/);
  });
});

describe("segmentText", () => {
  const fix = (start: number, end: number, replacement = "X") => ({ start, end, replacement, source: "ai" as const });

  it("splits plain and fixed runs in order", () => {
    const s = segmentText("She dont like it", [fix(4, 8, "doesn't")]);
    expect(s).toEqual([
      { kind: "plain", text: "She " },
      { kind: "fix", text: "dont", fix: fix(4, 8, "doesn't") },
      { kind: "plain", text: " like it" },
    ]);
  });

  it("sorts fixes, drops overlaps and out-of-range ones, never loses text", () => {
    const input = "abcdefghij";
    const s = segmentText(input, [fix(6, 8), fix(1, 3), fix(2, 5), fix(8, 99), fix(-1, 2), fix(4, 3)]);
    expect(s.map((x) => x.text).join("")).toBe(input);
    expect(s.filter((x) => x.kind === "fix").map((x) => x.text)).toEqual(["bc", "gh"]);
  });

  it("handles Tibetan (offsets are JS string indexes)", () => {
    const input = "ང་ཚོས་བོད་ཡིག";
    const s = segmentText(input, [fix(3, 6, "Y")]);
    expect(s.map((x) => x.text).join("")).toBe(input);
    expect(s[1]).toMatchObject({ kind: "fix", text: input.slice(3, 6) });
  });

  it("no fixes → one plain run; empty text → nothing", () => {
    expect(segmentText("hello", [])).toEqual([{ kind: "plain", text: "hello" }]);
    expect(segmentText("", [])).toEqual([]);
  });
});

describe("groupByDay", () => {
  it("groups consecutive items by UTC day", () => {
    const it = (ts: string): TimelineItem => ({ ts, kind: "event", name: "x", platform: null, props: {} });
    const g = groupByDay([it("2026-11-27T10:00:00Z"), it("2026-11-27T01:00:00Z"), it("2026-11-25T23:00:00Z")]);
    expect(g.map((x) => [x.day, x.items.length])).toEqual([
      ["2026-11-27", 2],
      ["2026-11-25", 1],
    ]);
  });
});

describe("describeProps", () => {
  it("shows short codes, skips empty values", () => {
    expect(describeProps({ language: "bo", words: 120, rule_id: null, engine: "" })).toBe("language bo · words 120");
  });
});

describe("locationNote", () => {
  const ip = (country: string | null, lastSeen: string, isDatacenter = false) => ({
    ip: "192.0.2.1", country, region: null, city: null, asnOrg: null, isDatacenter, firstSeen: lastSeen, lastSeen, requests: 1,
  });
  const profile = (country: string | null) => ({
    ageGroup: null, gender: null, country, occupation: null, tibetanLevel: null, consent: { analytics: true, marketing: false, research: false },
  });

  it("flags stated vs most recent IP country", () => {
    expect(locationNote({ profile: profile("IN"), ipHistory: [ip("IN", "2026-11-01T00:00:00Z"), ip("US", "2026-11-20T00:00:00Z", true)] })).toBe(
      "Says IN, most recently connects from US (data-centre network).",
    );
  });
  it("is quiet when they match or nothing is known", () => {
    expect(locationNote({ profile: profile("IN"), ipHistory: [ip("IN", "2026-11-20T00:00:00Z")] })).toBeNull();
    expect(locationNote({ profile: profile("IN"), ipHistory: [] })).toBeNull();
    expect(locationNote({ profile: profile(null), ipHistory: [ip("NP", "2026-11-20T00:00:00Z")] })).toMatch(/No stated country/);
  });
});
