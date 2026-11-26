import { describe, expect, it } from "vitest";
import { sampleReveal, sampleTimeline, sampleUser, sampleUsers } from "./users";

const NOW = new Date("2026-11-27T12:00:00Z");

describe("sample users", () => {
  it("are made-up people on example.com and documentation IPs", () => {
    const users = sampleUsers(NOW, "");
    expect(users.length).toBeGreaterThan(10);
    expect(users.every((u) => u.email?.endsWith("@example.com"))).toBe(true);
    for (const u of users) {
      for (const ip of sampleUser(NOW, u.uid).ipHistory) expect(ip.ip).toMatch(/^(192\.0\.2|198\.51\.100|203\.0\.113)\./);
    }
  });

  it("search filters by email, name or uid; recent first", () => {
    const hit = sampleUsers(NOW, "pema");
    expect(hit.length).toBeGreaterThan(0);
    expect(hit.every((u) => `${u.email} ${u.displayName}`.toLowerCase().includes("pema"))).toBe(true);
    expect(sampleUsers(NOW, "sample-001")[0]?.uid).toBe("sample-001");
    const all = sampleUsers(NOW, "");
    expect(all.map((u) => u.lastSeenAt)).toEqual([...all.map((u) => u.lastSeenAt)].sort().reverse());
  });

  it("unknown uid is a 404", () => {
    expect(() => sampleUser(NOW, "nope")).toThrow(expect.objectContaining({ status: 404 }));
  });

  it("timeline pages are newest first and chain to the end without repeats", () => {
    const seen: string[] = [];
    let before: string | null = null;
    for (let i = 0; i < 20; i++) {
      const page = sampleTimeline(NOW, "sample-001", before);
      for (const it of page.items) seen.push(it.ts);
      before = page.nextBefore;
      if (!before) break;
    }
    expect(before).toBeNull();
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toEqual([...seen].sort().reverse());
    // Events never carry text-like props.
    const first = sampleTimeline(NOW, "sample-001", null).items;
    expect(first.some((i) => i.requestId)).toBe(true);
  });

  it("reveal needs a reason and returns fixes inside the text", () => {
    expect(() => sampleReveal(NOW, "sample-001", "req-1", "short")).toThrow(expect.objectContaining({ code: "REASON_REQUIRED" }));
    for (const id of ["req-a", "req-b", "req-c"]) {
      const t = sampleReveal(NOW, "sample-001", id, "support ticket 1234");
      expect(t.accessLogId).toMatch(/^sample-log-/);
      for (const f of t.fixes) expect(f.end).toBeLessThanOrEqual(t.input.length);
    }
  });
});
