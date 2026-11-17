import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

const { markColor } = await import("./Marks");

describe("underline colours (docs/design/COLORS.md)", () => {
  it("red for mistakes, honorifics included; blue for style; never the old purple", () => {
    expect(markColor("spelling")).toBe("var(--mark-error)");
    expect(markColor("grammar")).toBe("var(--mark-error)");
    expect(markColor("honorific")).toBe("var(--mark-error)");
    expect(markColor("punctuation")).toBe("var(--mark-style)");
    expect(markColor("word_choice")).toBe("var(--mark-style)");
  });
});
