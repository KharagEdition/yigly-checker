import { describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { render } from "@testing-library/react";

type Handler = (e: { payload: unknown }) => void;
const handlers: Handler[] = [];
vi.mock("@tauri-apps/api/event", () => ({
  listen: (_: string, h: Handler) => {
    handlers.push(h);
    return Promise.resolve(() => {});
  },
}));

const { Marks, markColor } = await import("./Marks");

describe("underline colours (docs/design/COLORS.md)", () => {
  it("red for mistakes, honorifics included; blue for style; never the old purple", () => {
    expect(markColor("spelling")).toBe("var(--mark-error)");
    expect(markColor("grammar")).toBe("var(--mark-error)");
    expect(markColor("honorific")).toBe("var(--mark-error)");
    expect(markColor("punctuation")).toBe("var(--mark-style)");
    expect(markColor("word_choice")).toBe("var(--mark-style)");
  });
});

describe("selection highlight", () => {
  it("draws the selection popup's range softly, beside the underlines", async () => {
    const { container } = render(createElement(Marks));
    await act(async () => {
      handlers.forEach((h) =>
        h({ payload: { marks: [], highlight: [{ x: 10, y: 20, width: 100, height: 18 }, { x: 0, y: 40, width: 50, height: 18 }] } }),
      );
    });
    const spans = container.querySelectorAll(".sel-highlight");
    expect(spans.length).toBe(2);
    expect((spans[0] as HTMLElement).style.width).toBe("100px");
    // An old core without the field: no highlight, no crash.
    await act(async () => handlers.forEach((h) => h({ payload: { marks: [] } })));
    expect(container.querySelectorAll(".sel-highlight").length).toBe(0);
  });
});
