import { describe, expect, it } from "vitest";
import { AI_TOOLS, CHECK_TOOLS, NAV_TOOLS, TOP_TRANSLATE_LANGUAGES, TRANSLATE_ENGLISH, pairHref } from "./site-nav";
import { TOOLS } from "./tools";
import { PAIR_LANGUAGES, pairPath } from "./translate-pairs";

const toolPaths = new Set(TOOLS.map((t) => `/${t.slug}`));

describe("site navigation data", () => {
  it("every tool link is a real tool page", () => {
    for (const l of [...CHECK_TOOLS, ...AI_TOOLS, ...TRANSLATE_ENGLISH, ...NAV_TOOLS].filter((x) => x.href !== "/translate")) {
      expect(toolPaths.has(l.href), l.href).toBe(true);
    }
  });

  it("grammar checks are not beta; AI tools and translation are", () => {
    expect(CHECK_TOOLS.some((l) => l.beta)).toBe(false);
    expect(AI_TOOLS.every((l) => l.beta)).toBe(true);
    expect(TRANSLATE_ENGLISH.every((l) => l.beta)).toBe(true);
    expect(NAV_TOOLS.find((l) => l.href === "/translate")?.beta).toBe(true);
  });

  it("top translator languages have pair pages at the same addresses", () => {
    for (const code of TOP_TRANSLATE_LANGUAGES) {
      const lang = PAIR_LANGUAGES.find((l) => l.code === code);
      expect(lang, code).toBeDefined();
      expect(pairHref(code, "from-tibetan")).toBe(pairPath(lang!, "from-tibetan"));
      expect(pairHref(code, "to-tibetan")).toBe(pairPath(lang!, "to-tibetan"));
    }
  });
});
