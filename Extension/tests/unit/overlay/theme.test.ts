import { afterEach, describe, expect, it } from "vitest";
import { luminance, pageIsDark, parseColor } from "../../../src/overlay/theme";

afterEach(() => {
  document.body.replaceChildren();
});

describe("parseColor", () => {
  it("reads rgb and rgba", () => {
    expect(parseColor("rgb(1, 2, 3)")).toEqual([1, 2, 3, 1]);
    expect(parseColor("rgba(1, 2, 3, 0.5)")).toEqual([1, 2, 3, 0.5]);
    expect(parseColor("rgba(0, 0, 0, 0)")).toEqual([0, 0, 0, 0]);
    expect(parseColor("rgb(1 2 3 / 40%)")).toEqual([1, 2, 3, 0.4]);
    expect(parseColor("transparent")).toBeNull();
  });
  it("luminance runs from black to white", () => {
    expect(luminance(0, 0, 0)).toBe(0);
    expect(luminance(255, 255, 255)).toBeCloseTo(1);
  });
});

/** Nested divs with these backgrounds (outermost first), then the field inside. */
function field(backgrounds: (string | null)[], tag: "div" | "textarea" = "div"): HTMLElement {
  let parent: HTMLElement = document.body;
  for (const bg of backgrounds) {
    const d = document.createElement("div");
    if (bg) d.style.backgroundColor = bg;
    parent.appendChild(d);
    parent = d;
  }
  const f = document.createElement(tag);
  if (tag === "div") f.contentEditable = "true";
  parent.appendChild(f);
  return f;
}

describe("pageIsDark", () => {
  it("is light on a page with no background", () => {
    expect(pageIsDark(field([null]))).toBe(false);
  });
  it("follows the first solid background behind the field", () => {
    expect(pageIsDark(field(["rgb(20, 20, 24)", null]))).toBe(true);
    document.body.replaceChildren();
    expect(pageIsDark(field(["rgb(20, 20, 24)", "rgb(255, 255, 255)"]))).toBe(false);
  });
  it("a plain textarea is white, so the overlay over it is light", () => {
    expect(pageIsDark(field(["rgb(10, 10, 10)"], "textarea"))).toBe(false);
  });
  it("skips see-through backgrounds", () => {
    expect(pageIsDark(field(["rgb(10, 10, 10)", "rgba(255, 255, 255, 0.1)"]))).toBe(true);
  });
});
