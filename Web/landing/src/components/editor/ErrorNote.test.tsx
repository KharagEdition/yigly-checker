import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

// The editor's error line. Premium's fair-use pause (owner's request 2026-11-26) shows the server's
// message and the local time AI is back, and no "See plans" link: the user is already on the top plan.

// The real api-client loads Firebase; only its error class is needed here.
const api = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(message: string, public code: string, public status: number, public details?: Record<string, unknown>) {
      super(message);
    }
  }
  return { ApiError };
});
vi.mock("@/lib/api-client", () => ({ ApiError: api.ApiError }));
vi.mock("@/lib/i18n", () => ({ useT: () => (k: string) => k }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), markPaywallTrigger: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import { ApiError } from "@/lib/api-client";
import { ErrorNote, isFairUsePause, localTime } from "./common";

afterEach(cleanup);

const RESET = "2026-11-26T18:40:00.000Z";
const fairUse = () =>
  new ApiError("You have reached the 5-hour fair-use limit for AI. AI is back in about 2 h.", "WORD_LIMIT_REACHED", 429, {
    plan: "premium",
    scope: "fair-use",
    resetAt: RESET,
    windowHours: 5,
  });

describe("ErrorNote", () => {
  it("fair-use pause: the message and the local reset time, no upgrade link", () => {
    render(<ErrorNote error={fairUse()} />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("5-hour fair-use limit");
    expect(alert.textContent).toContain(`(${localTime(RESET)})`);
    expect(screen.queryByText("editor.seePlans")).toBeNull();
  });

  it("a plan's words used up still offers the plans", () => {
    render(<ErrorNote error={new ApiError("You have used all 5,000 words for today.", "WORD_LIMIT_REACHED", 429, { plan: "free", resetAt: RESET })} />);
    expect(screen.getByText("editor.seePlans")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).not.toContain(`(${localTime(RESET)})`);
  });
});

describe("isFairUsePause / localTime", () => {
  it("only the fair-use scope counts", () => {
    expect(isFairUsePause(fairUse())).toBe(true);
    expect(isFairUsePause(new ApiError("x", "WORD_LIMIT_REACHED", 429, { scope: "extras" }))).toBe(false);
    expect(isFairUsePause(null)).toBe(false);
  });

  it("an empty string for a missing or broken time", () => {
    expect(localTime(undefined)).toBe("");
    expect(localTime("not a date")).toBe("");
    expect(localTime(RESET)).toMatch(/\d/);
  });
});
