// @vitest-environment node
// The in-page overlay (pill, card, selection popup) follows the shared Tibetan typography rule
// (docs/design/TIBETAN-TYPOGRAPHY.md), as Desktop's styles.css and the extension's own pages do.
import { describe, expect, it } from "vitest";
import { OVERLAY_CSS } from "../../../src/overlay/css";

/** The declarations of the first rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\n)${escaped} \\{([^}]*)\\}`).exec(OVERLAY_CSS)?.[2] ?? "";
}

describe("overlay Tibetan typography", () => {
  it("puts the bundled Tibetan face before system-ui, and Microsoft Himalaya last (§1)", () => {
    const stack = /\.root \{[^}]*font-family: ([^;]+);/.exec(OVERLAY_CSS)?.[1] ?? "";
    const face = stack.indexOf("var(--yigly-bo-face)");
    expect(face).toBeGreaterThan(-1);
    expect(face).toBeLessThan(stack.indexOf("system-ui"));
    const fonts = stack.split(",").map((f) => f.trim());
    expect(fonts.indexOf('"Microsoft Himalaya"')).toBe(fonts.length - 2); // then only the generic family
  });

  it("Tibetan runs at scale 1.0 with a 14 px floor and line height 1.7 (§2, §3)", () => {
    const bo = rule(".bo");
    expect(bo).not.toMatch(/font-size:\s*1\.\d+em/);
    expect(bo).toContain("line-height: 1.7");
    for (const m of OVERLAY_CSS.matchAll(/\.bo[^{]*\{[^}]*font-size:\s*([\d.]+)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(14);
  });

  it("a Tibetan interface gets the same line heights and no text under 14 px (§3)", () => {
    expect(rule(".root:lang(bo)")).toContain("line-height: 1.7");
    for (const m of OVERLAY_CSS.matchAll(/:lang\(bo\)[^{]*\{[^}]*font-size:\s*([\d.]+)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(14);
    expect(OVERLAY_CSS).toMatch(/\.root:lang\(bo\) \.(btn|chip-btn|tab)[^{]*\{[^}]*line-height: 1\.45/);
  });

  it("a tab name never breaks inside itself; the tabs wrap as whole names (§4)", () => {
    // Before: at the card's 380 px every Tibetan tab name (e.g. བསྐྱར་ཞིབ།) broke at its tsheg onto
    // two lines, because the flex row shrank each tab to its widest syllable. Checked in headless
    // Chromium: with these rules each name is one line and the last tab moves to a second row.
    expect(rule(".tab")).toContain("white-space: nowrap");
    expect(rule(".root:lang(bo) .tabs")).toContain("flex-wrap: wrap");
    expect(rule(".root:lang(bo) .tabs")).toContain("min-width: 0");
    // English keeps its one-row header (overlay/beta.test.tsx).
    expect(rule(".tabs")).not.toContain("flex-wrap");
  });
});
