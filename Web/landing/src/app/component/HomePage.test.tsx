import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, within } from "@testing-library/react";

vi.mock("@/lib/analytics", () => ({ track: vi.fn(), trackPaywallViewed: vi.fn() }));
vi.mock("react-intersection-observer", () => ({ useInView: () => ({ ref: () => undefined, inView: false }) }));
vi.mock("@/components/AuthButton", () => ({ AuthButton: () => null }));
vi.mock("./MobileAssistantDemo", () => ({ default: () => null }));
vi.mock("./HeroProofreadDemo", () => ({ default: () => null }));
vi.mock("./AppFixDemo", () => ({ default: () => null }));

import HomePage from "./HomePage";
import NavBar from "./NavBar";
import { AI_TOOLS, CHECK_TOOLS, NAV_TOOLS } from "@/data/site-nav";

afterEach(cleanup);

const hrefs = (root: ParentNode) => [...root.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")!);

describe("home page structure", () => {
  it("is a server component (no 'use client'), so its text is in the server HTML", () => {
    const source = readFileSync(resolve(__dirname, "HomePage.tsx"), "utf8");
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    // No section waits for a scroll animation before it shows.
    expect(source).not.toMatch(/initial="hidden"|framer-motion/);
  });

  it("has one H1 with the main search phrase", () => {
    const { container } = render(<HomePage />);
    const h1s = container.querySelectorAll("h1");
    expect(h1s).toHaveLength(1);
    expect(h1s[0].textContent).toBe("Tibetan grammar checker, translator and keyboard");
  });

  it("shows nothing hidden on first paint", () => {
    const { container } = render(<HomePage />);
    expect(container.querySelector('[style*="opacity: 0"]')).toBeNull();
  });

  it("orders the sections Check → AI tools → Translate → Keyboard → Apps → Pricing → FAQ", () => {
    const { container } = render(<HomePage />);
    const ids = [...container.querySelectorAll("section[id]")].map((s) => s.id);
    const order = ["check", "ai-tools", "translate", "keyboard", "apps", "pricing"];
    const positions = order.map((id) => ids.indexOf(id));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    const faq = [...container.querySelectorAll("h2")].findIndex((h) => h.textContent === "Frequently Asked Questions");
    const pricing = [...container.querySelectorAll("section")].findIndex((s) => s.id === "pricing");
    expect(faq).toBeGreaterThan(-1);
    expect(container.querySelectorAll("section")[pricing].compareDocumentPosition(container.querySelectorAll("h2")[faq]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps the old #features, #how-it-works, #mobile and #desktop anchors", () => {
    const { container } = render(<HomePage />);
    for (const id of ["features", "how-it-works", "mobile", "desktop", "pricing", "contact"]) {
      expect(container.querySelector(`#${id}`), id).not.toBeNull();
    }
  });

  it("links to the agreed pages", () => {
    const { container } = render(<HomePage />);
    const links = hrefs(container);
    for (const path of [
      "/writing",
      "/translate",
      "/translate/tibetan-to-hindi",
      "/translate/hindi-to-tibetan",
      "/translate/tibetan-to-chinese",
      "/translate/japanese-to-tibetan",
      "/tibetan-keyboard",
      "/tibetan-keyboard-android",
      "/tibetan-keyboard-iphone",
      "/wylie-keyboard",
      "/wylie-to-tibetan",
      "/download",
      "/tibetan-grammar-checker",
      "/tibetan-spell-checker",
      "/english-grammar-checker",
      "/english-to-tibetan-translation",
      "/tibetan-to-english-translation",
      "/tibetan-honorific-converter",
      "/tibetan-paraphrasing-tool",
      "/ai-rewriter",
      "/ai-tone-changer",
      "/ai-humanizer",
      "/tibetan-humanizer",
      "/tibetan-ai-writer",
      "/tibetan-grammar-app",
      "/grammarly-alternative-for-tibetan",
    ]) {
      expect(links, path).toContain(path);
    }
  });

  it("grammar checks carry no Beta badge; the AI tools, translation and their sections do", () => {
    const { container } = render(<HomePage />);
    const check = container.querySelector("#check")!;
    expect(check.querySelector('[data-badge="beta"]')).toBeNull();
    for (const l of CHECK_TOOLS) expect(check.querySelector(`a[href="${l.href}"]`), l.href).not.toBeNull();

    const ai = container.querySelector("#ai-tools")!;
    expect(ai.querySelector("h2 [data-badge='beta']")?.textContent).toBe("Beta");
    for (const l of AI_TOOLS) expect(ai.querySelector(`a[href="${l.href}"] [data-badge="beta"]`), l.href).not.toBeNull();

    const translate = container.querySelector("#translate")!;
    // Same count wording as the rest of the site ("more than 90" / "90+"); the 95 in the language list
    // includes Tibetan and English.
    expect(translate.querySelector("h2")?.textContent).toMatch(/90\+ languages/);
    expect(translate.querySelector("h2 [data-badge='beta']")).not.toBeNull();
  });

  it("shows the proofreading preview in the Check section, never under the AI tools' Beta heading", () => {
    const { container } = render(<HomePage />);
    const features = (id: string) => [...container.querySelectorAll(`#${id} [data-feature]`)].map((e) => e.getAttribute("data-feature"));
    expect(features("check")).toEqual(["proof"]);
    expect(features("ai-tools")).toEqual(["rewrite", "tone", "humanizer"]);
    // No section with a Beta heading mentions the grammar and spelling check as one of its cards.
    for (const section of container.querySelectorAll("section")) {
      if (!section.querySelector("h2 [data-badge='beta']")) continue;
      expect(section.querySelector('[data-feature="proof"]'), section.id).toBeNull();
    }
  });

  it("without a published Windows installer, the hero and the FAQ both say Windows is not out yet", () => {
    const { container, getByTestId } = render(<HomePage />);
    const hero = getByTestId("hero-platforms");
    expect(hero.textContent).toMatch(/Coming soon.*Windows/);
    const faq = [...container.querySelectorAll("h2")].find((h) => h.textContent === "Frequently Asked Questions")!.closest("section")!;
    expect(faq.textContent).not.toMatch(/on Windows|Android \(Google Play\) and on Windows/);
    expect(faq.textContent).toMatch(/The Windows app, the iPhone app, the Mac app and the Chrome extension are coming soon/);
  });

  it("says the keyboard is on Android now and iPhone is coming soon", () => {
    const { getByTestId } = render(<HomePage />);
    const status = getByTestId("keyboard-status");
    expect(status.textContent).toBe("AndroidAvailable nowiPhoneComing soon");
  });
});

describe("navigation bar", () => {
  it("has Tools, Keyboard, Apps and Pricing", () => {
    const { container, getByRole } = render(<NavBar />);
    expect(getByRole("button", { name: "Tools" })).toBeTruthy();
    const links = hrefs(container);
    expect(links).toEqual(expect.arrayContaining(["/tibetan-keyboard", "/download", "/#pricing", "/writing"]));
  });

  it("the Tools menu lists the tools, with Beta on the AI ones, and closes on Escape", () => {
    const { getByRole, container } = render(<NavBar />);
    const button = getByRole("button", { name: "Tools" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const menu = container.querySelector("#nav-tools-menu") as HTMLElement;
    for (const l of NAV_TOOLS) {
      const a = menu.querySelector(`a[href="${l.href}"]`);
      expect(a, l.href).not.toBeNull();
      expect(Boolean(a!.querySelector('[data-badge="beta"]')), l.href).toBe(Boolean(l.beta));
    }
    expect(within(menu).getByText("Tibetan Grammar Checker")).toBeTruthy();
    expect(menu.querySelector('a[href="/translate"]')?.textContent).toBe("TranslatorBeta");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(container.querySelector("#nav-tools-menu")).toBeNull();
  });

  it("the Tools menu closes when keyboard focus moves out of it", () => {
    const { getByRole, container } = render(<NavBar />);
    fireEvent.click(getByRole("button", { name: "Tools" }));
    const lastItem = [...container.querySelectorAll("#nav-tools-menu a")].pop()!;
    // Focus moving inside the menu keeps it open.
    fireEvent.blur(getByRole("button", { name: "Tools" }), { relatedTarget: lastItem });
    expect(container.querySelector("#nav-tools-menu")).not.toBeNull();
    // Tab from the last item to the next link in the bar closes it.
    fireEvent.blur(lastItem, { relatedTarget: container.querySelector('a[href="/download"]') });
    expect(container.querySelector("#nav-tools-menu")).toBeNull();
  });

  it("the mobile menu has the same tools and pages", () => {
    const { getByRole, getByTestId, container } = render(<NavBar />);
    fireEvent.click(getByRole("button", { name: "Toggle menu" }));
    const tools = getByTestId("mobile-tools");
    expect(hrefs(tools)).toEqual(NAV_TOOLS.map((l) => l.href));
    expect(hrefs(container)).toEqual(expect.arrayContaining(["/tibetan-keyboard", "/download", "/#pricing"]));
  });
});
