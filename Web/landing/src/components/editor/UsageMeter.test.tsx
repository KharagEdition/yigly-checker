import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// The top bar meter opens a usage popover on click; the AI tools notice shows when Free's
// daily AI words are used up. Real English messages, so the visible text is checked.
vi.mock("@/lib/i18n", async () => {
  const { editorMessages } = await import("@/lib/i18n/messages/editor");
  const t = (k: string, vars: Record<string, string | number> = {}) =>
    ((editorMessages.en as Record<string, string>)[k] ?? k).replace(/\{(\w+)\}/g, (_, v) => String(vars[v]));
  return { useT: () => t, useLocale: () => ({ t, locale: "en" }) };
});
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), markPaywallTrigger: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { AiToolsNotice, UsageMeter } from "./UsageMeter";
import type { WordUsage } from "@/lib/api-types";

afterEach(cleanup);

const FREE: WordUsage = {
  unit: "words",
  period: "day",
  used: 330,
  limit: 5000,
  remaining: 4670,
  maxChars: 500,
  resetAt: "2026-12-10T00:00:00.000Z",
  isExceeded: false,
  tibetanSyllableWeight: 3,
  extras: { used: 200, limit: 200, remaining: 0, isExceeded: true },
};

describe("UsageMeter", () => {
  it("shows the plan line and opens the breakdown on click; Escape closes it", () => {
    render(<UsageMeter plan="free" quota={null} usage={FREE} allowance={null} />);
    expect(screen.getByTestId("plan-left").textContent).toBe(" · 4,670 words left today");
    expect(screen.queryByTestId("usage-popover")).toBeNull();

    fireEvent.click(screen.getByRole("button", { expanded: false }));
    const pop = screen.getByTestId("usage-popover");
    expect(pop.textContent).toContain("English words today");
    expect(pop.textContent).toContain("Tibetan syllables today");
    expect(pop.textContent).toContain("AI tools");
    expect(pop.textContent).toContain("Used up");
    expect(pop.textContent).toMatch(/Daily limits reset at/);
    expect(screen.getByText("See plans").getAttribute("href")).toBe("/#pricing");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("usage-popover")).toBeNull();
  });

  it("closes on a click outside", () => {
    render(<UsageMeter plan="free" quota={null} usage={FREE} allowance={null} />);
    fireEvent.click(screen.getByRole("button"));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByTestId("usage-popover")).toBeNull();
  });
});

describe("AiToolsNotice", () => {
  it("says the AI tools are used up, with an Upgrade link", () => {
    render(<AiToolsNotice usage={FREE} />);
    expect(screen.getByTestId("ai-notice").textContent).toContain("AI tools used up today — upgrade, or keep using Review");
    expect(screen.getByText("Upgrade").getAttribute("href")).toBe("/#pricing");
  });

  it("is absent while the AI words last", () => {
    render(<AiToolsNotice usage={{ ...FREE, extras: { used: 40, limit: 200, remaining: 160, isExceeded: false } }} />);
    expect(screen.queryByTestId("ai-notice")).toBeNull();
  });
});
