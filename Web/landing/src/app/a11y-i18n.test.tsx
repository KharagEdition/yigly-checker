import React from "react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { LocaleProvider } from "@/lib/i18n";
import { handoffMessages } from "@/lib/i18n/messages/handoff";
import { DesktopHandoff } from "@/components/DesktopHandoff";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const globals = read("./globals.css");
const editorCss = read("./writing/editor.css");

/** WCAG 2 contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Every value a CSS custom property gets in the file, in order (light first, then dark blocks). */
function values(css: string, name: string): string[] {
  return [...css.matchAll(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`, "g"))].map((m) => m[1]);
}

describe("WEB-16: secondary text is readable (4.5:1) in light and dark", () => {
  const blocks = (css: string, names: string[]) => names.map((n) => values(css, n));

  it.each(["--foreground-secondary", "--foreground-tertiary"])("site %s on every surface", (token) => {
    const [text, background, surface, elevated, hover] = blocks(globals, [token, "--background", "--surface", "--surface-elevated", "--surface-hover"]);
    expect(text.length).toBe(3); // light, dark (system), dark (picked)
    text.forEach((fg, theme) => {
      for (const bg of [background[theme], surface[theme], elevated[theme], hover[theme]]) {
        expect(contrast(fg, bg), `${token} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  });

  it.each(["--yg-ink-2", "--yg-ink-3"])("editor %s on paper, panel and hover", (token) => {
    const [text, paper, panel, hover] = blocks(editorCss, [token, "--yg-paper", "--yg-panel", "--yg-hover"]);
    expect(text.length).toBe(3);
    text.forEach((fg, theme) => {
      for (const bg of [paper[theme], panel[theme], hover[theme]]) {
        expect(contrast(fg, bg), `${token} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  });
});

describe("WEB-16: touch screens and language tags", () => {
  it("shows the document delete button where there is no hover", () => {
    expect(editorCss).toMatch(/@media\s*\(hover:\s*none\)\s*\{\s*\.yg-doc-del\s*\{\s*opacity:\s*1;?\s*\}/);
  });

  it("the editor sets no invalid lang tag", () => {
    const source = read("../components/editor/EditorApp.tsx");
    expect(source).not.toMatch(/lang:\s*"bo-en"/);
  });
});

describe("WEB-17: the sign-in handoff pages speak Tibetan", () => {
  it("every handoff string has a Tibetan version", () => {
    for (const [key, value] of Object.entries(handoffMessages.bo)) {
      expect(value, key).toMatch(/[ༀ-࿿]/);
    }
  });

  it("the Desktop confirm step is shown in Tibetan when Tibetan is chosen", async () => {
    localStorage.setItem("yigly.locale", "bo");
    render(
      <LocaleProvider>
        <DesktopHandoff target={{ port: 1234, state: "s".repeat(32) } as never} account="tashi@example.com" getToken={async () => "t"} onUseAnotherAccount={() => {}} submit={() => {}} />
      </LocaleProvider>,
    );
    await waitFor(() => expect(screen.getByRole("button", { name: handoffMessages.bo["handoff.desktop.button"] })).toBeTruthy());
    expect(screen.getByText("tashi@example.com").tagName).toBe("B");
  });
});
