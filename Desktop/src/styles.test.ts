// The card's scrollbar look is plain CSS, which jsdom does not lay out: these tests read the
// stylesheet so the look cannot be undone by accident (a bar flush against the card's border,
// outside the column the content sits in, was the bug).

import { describe, expect, it } from "vitest";
import css from "./styles.css?raw";

/** The declarations of the first rule whose selector list contains `selector`. */
function rule(selector: string): string {
  for (let from = 0; ; ) {
    const at = css.indexOf(selector, from);
    expect(at, `no rule for ${selector}`).toBeGreaterThanOrEqual(0);
    const startsSelector = at === 0 || /[\s,]/.test(css[at - 1]);
    const endsSelector = /^\s*[,{]/.test(css.slice(at + selector.length));
    if (startsSelector && endsSelector) return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
    from = at + 1;
  }
}

describe("card scrollbar", () => {
  it("is always drawn, on the body and on the chosen version", () => {
    expect(rule(".panel-body::-webkit-scrollbar")).toMatch(/width:\s*12px/);
    expect(rule(".version::-webkit-scrollbar")).toMatch(/width:\s*12px/);
    expect(rule(".lang-list::-webkit-scrollbar")).toMatch(/width:\s*12px/);
  });

  it("gives the language list the same pill as the body, and about five rows", () => {
    expect(rule(".lang-list::-webkit-scrollbar-thumb")).toMatch(/border-width:\s*0 5px 0 3px/);
    expect(rule(".lang-list")).toMatch(/overflow-y:\s*auto/);
    expect(rule(".lang-list")).toMatch(/max-height:\s*160px/);
  });

  it("is a thin pill set in from the card's border (transparent edges, clipped to the padding)", () => {
    const thumb = rule(".panel-body::-webkit-scrollbar-thumb");
    expect(thumb).toMatch(/border:\s*solid transparent/);
    expect(thumb).toMatch(/border-width:\s*0 5px 0 3px/); // 5 px from the border, 3 px from the cards
    expect(thumb).toMatch(/background-clip:\s*padding-box/);
    expect(thumb).toMatch(/border-radius:/);
  });

  it("stops short of the tab and footer lines", () => {
    expect(rule(".panel-body::-webkit-scrollbar-track")).toMatch(/margin:\s*8px 0/);
  });

  it("leaves the body little right padding beside the bar, so the bar sits next to the cards", () => {
    expect(rule(".panel-body")).toMatch(/padding:\s*10px 2px 10px 10px/);
  });

  // The flicker: a body 8 px wider in one state wrapped a row of buttons in that state only.
  it("keeps the body's content width the same with and without `fits`", () => {
    expect(rule(".panel-body")).toMatch(/scrollbar-gutter:\s*stable/);
    // A word's card has no bar, so no gutter: the same padding on both sides.
    expect(rule(".panel.word .panel-body")).toMatch(/scrollbar-gutter:\s*auto/);
    expect(rule(".panel.word .panel-body")).toMatch(/padding-right:\s*10px/);
    // `fits` switches scrolling off, and nothing else.
    const fitsRules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]*\.fits\b[^{}]*){([^}]*)}/g)];
    expect(fitsRules.length).toBeGreaterThan(0);
    for (const m of fitsRules) expect(m[2].trim(), m[1].trim()).toMatch(/^overflow:\s*hidden;$/);
  });
});

// macOS (docs/design/MAC-PARITY.md §8): only under html[data-os="macos"], so Windows is unchanged.
describe("macOS look", () => {
  const macRule = 'html[data-os="macos"]';

  it("uses the system font at the macOS size, by token (Tibetan raises it to 14 px)", () => {
    const r = rule(macRule);
    expect(r).toMatch(/--font-ui:\s*-apple-system,/);
    expect(r).toMatch(/font-size:\s*var\(--fs-13\)/);
    // The Tibetan face first, macOS's Kailasa only as the last fallback (never before the UI font).
    expect(r).toMatch(/--font-bo:\s*"Yigly Tibetan",\s*var\(--font-ui\),\s*"Kailasa";/);
    // A font-family here would outrank html[lang="bo"]'s Tibetan stack.
    expect(r).not.toMatch(/(^|[\s;])font-family\s*:/);
  });

  it("keeps Windows' font and size in :root", () => {
    expect(css).toMatch(/--font-ui:\s*"Segoe UI Variable Text", "Segoe UI"/);
    expect(rule(":root")).toMatch(/font-size:\s*14px/);
  });

  it("scopes every macOS rule: html[data-os=\"macos\"] or the mac-only toolbar classes", () => {
    const start = css.indexOf("/* ── macOS");
    expect(start).toBeGreaterThan(0);
    const mac = css.slice(start).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of mac.matchAll(/([^{}]+){[^{}]*}/g)) {
      const selector = m[1].trim();
      if (selector.startsWith("@media")) continue;
      expect(selector).toMatch(/^(html\[data-os="macos"\]|\.mac-)/);
    }
  });
});

// Tibetan typography (docs/design/TIBETAN-TYPOGRAPHY.md): one face, one size, set by tokens.
describe("Tibetan typography", () => {
  it("has one Tibetan face, at the English size (no size-adjust)", () => {
    const faces = css.match(/@font-face\s*{[^}]*}/g) ?? [];
    expect(faces).toHaveLength(1);
    expect(faces[0]).toMatch(/font-family:\s*"Yigly Tibetan"/);
    expect(faces[0]).toMatch(/unicode-range:\s*U\+0F00-0FFF/);
    expect(faces[0]).not.toMatch(/size-adjust/);
  });

  it("keeps Latin in the UI font: Microsoft Himalaya (tiny Latin) only after it", () => {
    expect(css).toMatch(/--font-bo:\s*"Yigly Tibetan",\s*var\(--font-ui\),\s*"Microsoft Himalaya";/);
  });

  it("styles Tibetan with the tokens, on the element that carries it", () => {
    const r = rule('[lang="bo"]');
    expect(r).toMatch(/font-family:\s*var\(--font-bo\)/);
    expect(r).toMatch(/line-height:\s*var\(--bo-line\)/);
    expect(rule('[lang="bo"] *')).toMatch(/letter-spacing:\s*0/);
    expect(css).toMatch(/--bo-line:\s*1\.7;/);
  });

  it("never gives Tibetan its own font size or width (no per-component hacks)", () => {
    // Every rule whose selector mentions Tibetan.
    for (const m of css.matchAll(/([^{}]*(?:lang\(bo\)|lang="bo"|\.bo\b)[^{}]*){([^}]*)}/g)) {
      expect(m[2], m[1].trim()).not.toMatch(/(^|[\s;])(font-size|width|max-width|size-adjust)\s*:/);
    }
  });

  it("lets form controls take the page's font (a bare input would draw Tibetan tiny)", () => {
    expect(rule("textarea")).toMatch(/font:\s*inherit/);
  });

  it("puts link underlines below the stacks", () => {
    expect(css).toMatch(/:lang\(bo\) :is\(a, \.link\)[^{]*{[^}]*text-underline-offset:\s*var\(--bo-underline-offset\)/);
  });

  it("never shows Tibetan below 14 px: every small size is a token that Tibetan raises", () => {
    // The pill's count badge and Y logo are Latin / symbols, not Tibetan text.
    const symbols = [".pill-badge", ".selbtn .pill-y"];
    const small = [...css.matchAll(/([^{}]+){([^}]*)}/g)].flatMap((m) => {
      const selector = m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim();
      const px = /(?:^|[\s;])font-size:\s*([\d.]+)px/.exec(m[2]);
      return px && Number(px[1]) < 14 && !symbols.includes(selector) ? [`${selector}: ${px[1]}px`] : [];
    });
    expect(small).toEqual([]);
    const used = new Set([...css.matchAll(/font-size:\s*var\((--fs-[\w]+)\)/g)].map((m) => m[1]));
    expect(used.size).toBeGreaterThan(0);
    const tibetan = [...css.matchAll(/\[lang="bo"\],\s*\.bo\s*{([^}]*)}/g)].map((m) => m[1]).join("\n");
    for (const token of used) expect(tibetan, token).toContain(`${token}: 14px;`);
  });
});
