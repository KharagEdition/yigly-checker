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
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+|[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const px = (v: string) => parseFloat(v.replace(/px$/, ""));
const rem = (v: string) => parseFloat(v) * (v.endsWith("rem") ? 16 : 1);

describe("Tibetan type tokens", () => {
  const en = block(tokens, ":root");
  const bo = block(tokens, '[lang="bo"]');

  it("every interface size is at least 14 px in Tibetan and never smaller than in English", () => {
    for (const k of Object.keys(en).filter((k) => k.startsWith("--ui-fs-"))) {
      expect(bo[k], `${k} has no Tibetan value`).toBeDefined();
      expect(px(bo[k]), k).toBeGreaterThanOrEqual(14);
      expect(px(bo[k]), k).toBeGreaterThanOrEqual(px(en[k]));
    }
  });

  it("line heights leave room for stacked letters (body 1.75, controls 1.6, headings 1.5)", () => {
    expect(Number(bo["--ui-lh"])).toBeGreaterThanOrEqual(1.7);
    expect(Number(bo["--ui-lh-control"])).toBeGreaterThanOrEqual(1.6);
    expect(Number(bo["--ui-lh-heading"])).toBeGreaterThanOrEqual(1.5);
  });

  it("controls and chips are taller in Tibetan, and nothing is letter-spaced", () => {
    expect(px(bo["--ui-control-min-h"])).toBeGreaterThanOrEqual(40);
    expect(px(bo["--ui-chip-min-h"])).toBeGreaterThanOrEqual(34);
    expect(bo["letter-spacing"]).toBe("0");
    expect(bo["--ui-caps-tracking"]).toBe("0");
    for (const k of Object.keys(bo).filter((k) => k.startsWith("--tracking-"))) expect(bo[k], k).toBe("0");
  });

  it("overrides every Tailwind text size the site uses: at least 14 px, line height 1.4 or more", () => {
    for (const size of ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl"]) {
      const lh = bo[`--text-${size}--line-height`];
      expect(lh, `--text-${size}--line-height`).toBeDefined();
      expect(Number(lh), size).toBeGreaterThanOrEqual(1.4);
      if (bo[`--text-${size}`]) expect(rem(bo[`--text-${size}`]), size).toBeGreaterThanOrEqual(14);
    }
    expect(rem(bo["--text-xs"])).toBeGreaterThanOrEqual(14);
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
