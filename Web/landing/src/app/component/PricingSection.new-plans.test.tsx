import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), trackPaywallViewed: vi.fn() }));
vi.mock("react-intersection-observer", () => ({ useInView: () => ({ ref: () => undefined, inView: false }) }));

import PricingSection from "./PricingSection";
import { LocaleProvider } from "@/lib/i18n";
import { formatMoney } from "@/lib/new-plans";

// The answer of GET /v1/pricing for India at the default allowance (backend/src/domain/pricing.ts).
const INDIA = {
  country: "IN",
  countrySource: "header",
  tier: "2",
  currency: "INR",
  minorUnit: 100,
  taxIncluded: false,
  billing: { monthly: { months: 1, discountPercent: 0 }, quarterly: { months: 3, discountPercent: 20 }, yearly: { months: 12, discountPercent: 50 } },
  plans: {
    starter: { monthly: { perMonth: 14900, total: 14900 }, quarterly: { perMonth: 11900, total: 35700 }, yearly: { perMonth: 7500, total: 89900 } },
    premium: { monthly: { perMonth: 34900, total: 34900 }, quarterly: { perMonth: 27900, total: 83700 }, yearly: { perMonth: 17500, total: 209900 } },
  },
  sizes: {
    free: { period: "day", shared: false, englishWords: 5000, tibetanSyllables: 1000, a4Pages: { english: 10, tibetan: 3 } },
    starter: { period: "month", shared: true, englishWords: 3000000, tibetanSyllables: 250000, a4Pages: { english: 6000, tibetan: 833 }, perDay: { englishWords: 200000, tibetanSyllables: 16666 } },
    premium: { shared: false, unlimited: true, englishWordsPerDay: 500000, tibetanSyllablesPerMonth: 666667, a4Pages: { englishPerDay: 1000, tibetanPerMonth: 2222 } },
  },
};

const fetchMock = vi.fn();

function renderIn(locale: "en" | "bo" = "en") {
  localStorage.setItem("yigly.locale", locale);
  return render(
    <LocaleProvider>
      <PricingSection />
    </LocaleProvider>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("PricingSection with the web flag off", () => {
  it("shows today's plans and never asks for prices", () => {
    vi.stubEnv("NEXT_PUBLIC_NEW_PLANS_ENABLED", "");
    renderIn();
    expect(screen.queryByTestId("new-plans")).toBeNull();
    expect(screen.getByText("$5")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("PricingSection with NEXT_PUBLIC_NEW_PLANS_ENABLED=true", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_NEW_PLANS_ENABLED", "true");
  });

  it("shows the country's prices, sizes in A4 pages and tax at checkout", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: true, data: INDIA }) });
    renderIn();
    await waitFor(() => expect(screen.getByTestId("price-premium").textContent).toBe("₹349"));
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/v1\/pricing$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: "omit" });
    expect(screen.getByTestId("price-starter").textContent).toBe("₹149");
    expect(screen.getByText("5,000 English words a day (≈ 10 A4 pages)")).toBeTruthy();
    expect(screen.getByText("+ 1,000 Tibetan syllables a day (≈ 3 A4 pages)")).toBeTruthy();
    expect(screen.getByText(/or 250,000 Tibetan syllables \(≈ 833 A4 pages\)/)).toBeTruthy();
    expect(screen.getByText("Unlimited: up to 500,000 English words a day (≈ 1,000 A4 pages)")).toBeTruthy();
    expect(screen.getAllByText(/\+ tax at checkout/).length).toBe(2);
  });

  it("switches between monthly, 3 months and yearly", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: INDIA }) });
    renderIn();
    await waitFor(() => screen.getByTestId("price-premium"));
    fireEvent.click(screen.getByRole("button", { name: /3 months/ }));
    expect(screen.getByTestId("price-premium").textContent).toBe("₹279");
    expect(screen.getByText(/₹837 every 3 months/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Yearly/ }));
    expect(screen.getByTestId("price-premium").textContent).toBe("₹175");
    expect(screen.getByText(/₹2,099 a year/)).toBeTruthy();
  });

  it("keeps upgrading by email until web checkout exists", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: INDIA }) });
    renderIn();
    await waitFor(() => screen.getByTestId("price-premium"));
    const upgrade = screen.getAllByRole("link", { name: "Email us to upgrade" });
    expect(upgrade).toHaveLength(2);
    for (const a of upgrade) expect(a.getAttribute("href")).toMatch(/^mailto:/);
  });

  it("falls back to today's plans when the prices can't be loaded (server flag off: 404)", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
    renderIn();
    await waitFor(() => expect(screen.queryByTestId("new-plans")).toBeNull());
    expect(screen.getByText("$5")).toBeTruthy();
  });

  it("falls back on a network error or an answer of the wrong shape", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    renderIn();
    await waitFor(() => expect(screen.queryByTestId("new-plans")).toBeNull());
    cleanup();
    fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ data: { currency: "<b>" } }) });
    renderIn();
    await waitFor(() => expect(screen.queryByTestId("new-plans")).toBeNull());
  });

  it("Tibetan: Tibetan digits in prices and sizes", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: INDIA }) });
    renderIn("bo");
    await waitFor(() => expect(screen.getByTestId("price-premium").textContent).toBe("₹༣༤༩"));
    expect(screen.getByText("ཉིན་རེར་དབྱིན་ཡིག་ཚིག་ ༥༠༠༠ (A4 ཤོག་ངོས་ ༡༠ ཙམ།)")).toBeTruthy();
  });
});

describe("formatMoney", () => {
  it("whole amounts without decimals, cents when needed", () => {
    expect(formatMoney(400, "USD", 100, "en")).toBe("$4");
    expect(formatMoney(320, "USD", 100, "en")).toBe("$3.20");
    expect(formatMoney(209900, "INR", 100, "en")).toBe("₹2,099");
    expect(formatMoney(209900, "INR", 100, "bo")).toBe("₹༢༠༩༩");
  });
});
