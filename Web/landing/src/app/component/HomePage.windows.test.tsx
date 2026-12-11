// The home page once the Windows installer is published: the hero, the app cards and the FAQ all say
// Windows is available, from the same check. (A separate file: the config mock applies to every
// import in it.)
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("@/lib/analytics", () => ({ track: vi.fn(), trackPaywallViewed: vi.fn() }));
vi.mock("react-intersection-observer", () => ({ useInView: () => ({ ref: () => undefined, inView: false }) }));
vi.mock("@/components/AuthButton", () => ({ AuthButton: () => null }));
vi.mock("./MobileAssistantDemo", () => ({ default: () => null }));
vi.mock("./HeroProofreadDemo", () => ({ default: () => null }));
vi.mock("./AppFixDemo", () => ({ default: () => null }));
vi.mock("@/lib/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/config")>()),
  WINDOWS_DOWNLOAD_URL: "/downloads/Yigly-Setup-x64.exe",
}));

import HomePage from "./HomePage";
import { FAQ } from "@/data/faq";

afterEach(cleanup);

describe("home page with the Windows installer published", () => {
  it("lists Windows as available in the hero and says it works on Windows in the FAQ", () => {
    const { container, getByTestId } = render(<HomePage />);
    const [liveRow, soonRow] = [...getByTestId("hero-platforms").children];
    expect(liveRow.textContent).toMatch(/Windows/);
    expect(soonRow?.textContent ?? "").not.toMatch(/Windows/);
    expect(container.querySelector('[data-platform="windows"]')?.getAttribute("href")).toBe("/download");
    const faq = [...container.querySelectorAll("h2")].find((h) => h.textContent === "Frequently Asked Questions")!.closest("section")!;
    expect(faq.textContent).toContain(FAQ.devices.answer);
    expect(faq.textContent).toContain(FAQ.whatIs.answer);
  });
});
