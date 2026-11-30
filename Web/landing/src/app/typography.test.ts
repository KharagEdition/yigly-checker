// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Tibetan typography rule (docs/design/TIBETAN-TYPOGRAPHY.md). Before 2026-11-30 the Tibetan site was
// hard to read: Tailwind's text-* utilities set line heights of 1.0–1.43 (the body's 1.7 never reached
// the text), hints were 12–13 px, and the editor's font stack had no Tibetan font, so Tibetan fell back
// to a tiny system font while Latin was 19 px.

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const tokens = read("./typography.css");
const globals = read("./globals.css");
const COMPONENT_CSS = {
  "profile.css": read("./writing/profile/profile.css"),
  "editor.css": read("./writing/editor.css"),
  "feedback.css": read("../components/feedback/feedback.css"),
};

/** The declarations of the first rule whose selector is exactly `selector`. */
function block(css: string, selector: string): Record<string, string> {
  const at = css.indexOf(`${selector} {`);
  expect(at, `no "${selector}" rule`).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at)).replace(/\/\*[\s\S]*?\*\//g, "");
  return Object.fromEntries([...body.matchAll(/(--[\w-]+|[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const px = (v: string) => parseFloat(v.replace(/px$/, ""));
const rem = (v: string) => parseFloat(v) * (v.endsWith("rem") ? 16 : 1);

describe("Tibetan type tokens", () => {
  const en = block(tokens, ":root");
  const bo = block(tokens, '[lang="bo"]');

  it("keeps the English size (scale 1.0) but never goes below 14 px", () => {
    for (const k of Object.keys(en).filter((k) => k.startsWith("--ui-fs-"))) {
      const tibetan = px(bo[k] ?? en[k]);
      expect(tibetan, k).toBe(Math.max(14, px(en[k])));
    }
  });

  it("uses the measured line heights: 1.7 text, 1.45 one-line controls, 1.4 headings", () => {
    expect(Number(bo["--ui-lh"])).toBe(1.7);
    expect(Number(bo["--ui-lh-control"])).toBe(1.45);
    expect(Number(bo["--ui-lh-heading"])).toBe(1.4);
  });

  it("never makes a control shorter than in English, and spaces nothing out", () => {
    expect(px(bo["--ui-control-min-h"])).toBeGreaterThan(px(en["--ui-control-min-h"]));
    expect(px(bo["--ui-chip-min-h"])).toBeGreaterThan(px(en["--ui-chip-min-h"]));
    expect(bo["letter-spacing"]).toBe("0");
    expect(bo["--ui-caps-tracking"]).toBe("0");
    for (const k of Object.keys(bo).filter((k) => k.startsWith("--tracking-"))) expect(bo[k], k).toBe("0");
  });

  it("gives every Tailwind text size a Tibetan line height and changes no size but text-xs (to 14 px)", () => {
    for (const size of ["xs", "sm", "base", "lg", "xl"]) expect(Number(bo[`--text-${size}--line-height`]), size).toBe(1.7);
    for (const size of ["2xl", "3xl", "4xl", "5xl", "6xl"]) expect(Number(bo[`--text-${size}--line-height`]), size).toBe(1.4);
    expect(rem(bo["--text-xs"])).toBe(14);
    expect(Object.keys(bo).filter((k) => /^--text-[\w]+$/.test(k))).toEqual(["--text-xs"]);
  });

  it("puts link underlines below the stacks", () => {
    expect(bo["--bo-underline-offset"]).toBe("0.62em");
    expect(tokens).toMatch(/\[lang="bo"\] a \{[^}]*text-underline-offset: var\(--bo-underline-offset\);/);
  });

  it("is loaded by the site's global CSS, and the Tibetan body uses it", () => {
    expect(globals).toMatch(/@import\s+"\.\/typography\.css";/);
    expect(globals).toContain(':root[lang="bo"] body { font-size: var(--text-base); line-height: var(--ui-lh); }');
  });
});

describe("app screens use the tokens, not their own Tibetan rules", () => {
  it.each(Object.entries(COMPONENT_CSS))("%s has no per-component [lang=bo] size rules", (_name, css) => {
    expect(css).not.toMatch(/:root\[lang="bo"\]/);
  });

  it.each(Object.entries(COMPONENT_CSS))("%s sets no interface text below 14 px except through a token", (_name, css) => {
    // 10–13 px literals are the English values of the tokens; Tibetan text must not get them.
    const small = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .filter((m) => /font(?:-size)?:\s*(?:\d00\s+)?1[0-3]px/.test(m[2]))
      .map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim());
    // Allowed: the "YC" logos and the selection-assist button and its crown (a letter and a symbol).
    const allowed = small.filter((sel) => !/^\.(pf|yg)-logo$|^\.yg-sa-(btn|crown)$/.test(sel));
    expect(allowed).toEqual([]);
  });

  it("the editor and profile font stacks include the Tibetan font after the Latin one", () => {
    expect(COMPONENT_CSS["editor.css"]).toContain("font-family: var(--font-ui), var(--font-tibetan), system-ui, sans-serif;");
    expect(COMPONENT_CSS["profile.css"]).toContain("font-family: var(--font-ui), var(--font-tibetan), system-ui, sans-serif;");
  });
});
