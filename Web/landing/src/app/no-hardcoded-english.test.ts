// Visible English written straight into a component never switches to Tibetan. This scans every
// component for JSX text and user-facing attributes (placeholder, aria-label, title, alt, label)
// that are English words instead of t("...") calls. Fix a failure by adding a message key.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Tests run from Web/landing (npm test).
const SRC = join(process.cwd(), "src");

/** Files allowed to keep English, and why. */
const EXEMPT_FILES: Record<string, string> = {
  // Account deletion text: waiting for a native translator, like profile.del.* (Play Store page).
  "app/delete-account/page.tsx": "awaiting native translator",
  // Social share images are rendered once, in English, at build time.
  "app/opengraph-image.tsx": "share image",
  "app/twitter-image.tsx": "share image",
};

/** Text that is the same in both languages. */
const SAME_IN_BOTH = /^(Yigly( Checker| Desktop)?|Premium|Starter|Free|Enterprise|Google Play|App Store|Kharag Edition|EN|AI|Windows|Mac|Language \/ སྐད་ཡིག|English)$/;

const ATTRIBUTES = new Set(["placeholder", "aria-label", "title", "alt", "label"]);

function components(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) components(path, out);
    else if (name.endsWith(".tsx") && !name.includes(".test.")) out.push(path);
  }
  return out;
}

function hardCodedEnglish(file: string, code = readFileSync(file, "utf8")): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const report = (node: ts.Node, raw: string) => {
    const text = raw.replace(/\s+/g, " ").trim();
    if (!/[A-Za-z]{3,}/.test(text) || SAME_IN_BOTH.test(text)) return;
    found.push(`line ${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${text.slice(0, 80)}`);
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) report(node, node.text);
    else if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer) && ATTRIBUTES.has(node.name.getText()))
      report(node, node.initializer.text);
    else if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) {
      // {"Text"} and {cond ? "A" : "B"} written inside JSX.
      const e = node.expression;
      const literals = ts.isConditionalExpression(e) ? [e.whenTrue, e.whenFalse] : [e];
      for (const l of literals) if (ts.isStringLiteral(l) || ts.isNoSubstitutionTemplateLiteral(l)) report(l, l.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("components have no hard-coded English", () => {
  const files = components(SRC)
    .map((f) => relative(SRC, f).split(sep).join("/"))
    .filter((f) => !(f in EXEMPT_FILES));

  it("finds the components", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it.each(files)("%s", (file) => {
    expect(hardCodedEnglish(join(SRC, file))).toEqual([]);
  });

  it("catches English in JSX text, attributes and conditionals", () => {
    const sample = `export const A = (p: { x: boolean }) => <p title="Light mode">Hello there {p.x ? "Copied" : "Copy"} <b>Yigly</b>{t("k")}</p>;`;
    expect(hardCodedEnglish("sample.tsx", sample)).toEqual([
      "line 1: Light mode",
      "line 1: Hello there",
      "line 1: Copied",
      "line 1: Copy",
    ]);
  });
});
