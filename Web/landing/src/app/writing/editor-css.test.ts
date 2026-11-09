// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Regression: Tibetan in the suggestion cards (side panel) was tiny because `.yg-bo` was only
// styled inside `.yg-editor`, so the cards fell back to the interface font at 13-15px.
const css = readFileSync(fileURLToPath(new URL("./editor.css", import.meta.url)), "utf8");

function ruleFor(selector: string): string | undefined {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(?:^|[},\\s])${escaped}\\s*(?:,[^{]*)?\\{([^}]*)\\}`, "m").exec(css);
  return m?.[1];
}

describe("editor.css Tibetan font", () => {
  it.each([".yg-editor .yg-bo", ".yg-side .yg-bo", ".yg-docs .yg-bo"])("%s uses the Tibetan font", (selector) => {
    const body = ruleFor(selector);
    expect(body, `${selector} has no rule`).toBeDefined();
    expect(body).toContain("var(--font-tibetan)");
    expect(body).toMatch(/font-size:\s*1\.\d+em/);
  });
});
