import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

// The free try shows a Beta label for translate and tone, and none for the grammar check
// (owner decision 2026-12-11). Real English messages, so the visible text is checked.
vi.mock("@/lib/i18n", async () => {
  const { editorMessages } = await import("@/lib/i18n/messages/editor");
  const { toolMessages } = await import("@/lib/i18n/messages/tools");
  const all = { ...editorMessages.en, ...toolMessages.en } as Record<string, string>;
  const t = (k: string, vars: Record<string, string | number> = {}) => (all[k] ?? k).replace(/\{(\w+)\}/g, (_, v) => String(vars[v]));
  return { useT: () => t, useLocale: () => ({ t, locale: "en" }) };
});
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/free-try", () => ({ freeTry: {}, FreeTryError: class extends Error {}, FREE_TRY_MAX_CHARS: 300 }));
vi.mock("@/components/feedback/FeedbackThumbs", () => ({ FeedbackThumbs: () => null }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import FreeTryWidget from "./FreeTryWidget";

afterEach(cleanup);

describe("FreeTryWidget beta label", () => {
  it("shows Beta on translation", () => {
    render(<FreeTryWidget slug="tibetan-to-hindi" widget={{ kind: "translate", source: "bo", target: "hindi", placeholder: "p", sample: "s" }} />);
    expect(screen.getByText("Beta")).toBeTruthy();
  });

  it("shows Beta on a tone rewrite", () => {
    render(<FreeTryWidget slug="ai-rewriter" widget={{ kind: "tone", tone: "standard", actionLabel: "try.check", placeholder: "p", sample: "s" }} />);
    expect(screen.getByText("Beta")).toBeTruthy();
  });

  it("lets the browser pick the direction of the text box, so Arabic or Urdu runs right to left", () => {
    // The translator pages for right-to-left languages say the page shows them in the right direction.
    render(<FreeTryWidget slug="arabic-to-tibetan" widget={{ kind: "translate", source: "arabic", target: "bo", placeholder: "p", sample: "s" }} />);
    expect(screen.getByLabelText("Your text").getAttribute("dir")).toBe("auto");
  });

  it("shows no label on the grammar check", () => {
    render(<FreeTryWidget slug="tibetan-grammar-checker" widget={{ kind: "grammar", placeholder: "p", sample: "s" }} />);
    expect(screen.queryByText("Beta")).toBeNull();
  });
});
