// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Regression (2026-11-30): Options and the popup drew Tibetan in Windows' tiny Microsoft Himalaya and the
// bundled Noto Serif Tibetan was never loaded (document.fonts: "unloaded"): the stack was set on :root
// only, and Chrome gives extension pages its own body { font-family: "Segoe UI", Tahoma }.
const css = readFileSync(new URL("../../../src/ui/pages.css", import.meta.url), "utf8");

describe("extension pages font stack", () => {
  it("sets the stack on body, where Chrome's own extension-page font would otherwise win", () => {
    expect(css).toMatch(/(^|\n)body \{[^}]*font-family: var\(--font-ui\);/);
  });

  it("puts the bundled Tibetan font before system-ui", () => {
    const stack = /--font-ui:\s*([^;]+);/.exec(css)?.[1] ?? "";
    const noto = stack.indexOf('"Yigly Noto Serif Tibetan"');
    expect(noto).toBeGreaterThan(-1);
    expect(noto).toBeLessThan(stack.indexOf("system-ui"));
  });

  it("limits the bundled font to the Tibetan block, so Latin keeps the UI font", () => {
    expect(css).toMatch(/font-family: "Yigly Noto Serif Tibetan";[^}]*unicode-range: U\+0F00-0FFF;/);
  });

  it("never sets Tibetan text below 14 px (Chrome's extension body font is 75%)", () => {
    expect(css).toContain(":root:lang(bo) body { font-size: 15px; }");
    for (const m of css.matchAll(/:root:lang\(bo\)[^{]*\{[^}]*font-size:\s*(\d+)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(14);
  });

  it("gives Tibetan paragraphs a line height that fits stacked letters", () => {
    expect(css).toContain(":root:lang(bo) p { line-height: 1.75; }");
  });
});
