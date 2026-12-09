import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

// A production build must not need Google Fonts. On 2026-11-12 the Netlify build failed inside
// next/font/google: Google answered with a font file address that had no extension, and the loader
// crashed on it ("Cannot read properties of null (reading '1')"). The fonts are now files in
// src/app/fonts, loaded with next/font/local.

const SRC = resolve(__dirname, "..");
// An import of the Google loader, or an address on Google's font servers (a comment naming the loader is fine).
const GOOGLE_FONTS = /(from|import|require\()\s*["']next\/font\/google["']|fonts\.googleapis\.com|fonts\.gstatic\.com/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|css)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe("fonts", () => {
  it("no source file loads a font from Google", () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => GOOGLE_FONTS.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(SRC.length + 1));
    expect(offenders).toEqual([]);
  });

  it("every font file the layout names is in the repo and is a WOFF2 file", () => {
    const layout = readFileSync(join(SRC, "app/layout.tsx"), "utf8");
    const paths = [...new Set([...layout.matchAll(/["'](\.\/fonts\/[^"']+)["']/g)].map((m) => m[1]))];
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      const file = join(SRC, "app", path);
      expect(existsSync(file), path).toBe(true);
      expect(readFileSync(file).subarray(0, 4).toString("latin1"), path).toBe("wOF2");
    }
  });
});
