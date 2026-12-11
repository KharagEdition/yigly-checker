import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Footer from "./Footer";
import { LocaleProvider } from "@/lib/i18n";
import { AI_TOOLS, CHECK_TOOLS } from "@/data/site-nav";

afterEach(cleanup);

describe("Footer", () => {
  it("links to the delete-account page from every page", () => {
    const { container } = render(<Footer />);
    expect(container.querySelector('a[href="/delete-account"]')).not.toBeNull();
  });

  // GeoNames place names (CC BY 4.0) are in the editor's word list: the credit must be reachable.
  it("links to the third-party notices, which credit GeoNames", () => {
    const { container } = render(<Footer />);
    expect(container.querySelector('a[href="/THIRD-PARTY-NOTICES.txt"]')).not.toBeNull();
    const notices = readFileSync(resolve(__dirname, "../../../public/THIRD-PARTY-NOTICES.txt"), "utf8");
    for (const s of ["GeoNames", "https://www.geonames.org", "CC BY 4.0", "filtered and modified", "Wikidata", "CC0", "Harper", "Apache License 2.0"]) expect(notices).toContain(s);
  });
});

describe("Footer columns", () => {
  const column = (container: HTMLElement, id: string) => container.querySelector(`[data-testid="footer-${id}"]`) as HTMLElement;
  const hrefs = (el: HTMLElement) => [...el.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));

  it("has Tools, Translate, Keyboard, Apps and Company & legal", () => {
    const { container } = render(<Footer />);
    const headings = [...container.querySelectorAll("h3")].map((h) => h.textContent);
    expect(headings).toEqual(["Tools", "TranslateBeta", "Keyboard", "Apps", "Company & legal"]);
  });

  it("grammar tools have no badge; AI tools say Beta", () => {
    const { container } = render(<Footer />);
    const tools = column(container, "tools");
    for (const l of CHECK_TOOLS) expect(tools.querySelector(`a[href="${l.href}"]`)!.parentElement!.querySelector('[data-badge="beta"]'), l.href).toBeNull();
    for (const l of AI_TOOLS) expect(tools.querySelector(`a[href="${l.href}"]`)!.parentElement!.querySelector('[data-badge="beta"]')?.textContent, l.href).toBe("Beta");
  });

  it("every translator link is under a Beta label: the Translate heading carries it", () => {
    const { container } = render(<Footer />);
    const translate = column(container, "translate");
    const heading = translate.parentElement!.querySelector("h3")!;
    expect(heading.querySelector('[data-badge="beta"]')?.textContent).toBe("Beta");
    // One label for the column, not a badge on two of its eight links.
    expect(translate.querySelector('[data-badge="beta"]')).toBeNull();
  });

  it("Translate lists the English tools, top languages and All languages → /translate", () => {
    const { container } = render(<Footer />);
    const translate = column(container, "translate");
    expect(hrefs(translate)).toEqual([
      "/tibetan-to-english-translation",
      "/english-to-tibetan-translation",
      "/translate/tibetan-to-hindi",
      "/translate/tibetan-to-chinese",
      "/translate/tibetan-to-nepali",
      "/translate/tibetan-to-japanese",
      "/translate/tibetan-to-french",
      "/translate/tibetan-to-german",
      "/translate",
    ]);
    expect(translate.textContent).toContain("Tibetan to Hindi");
    expect(translate.querySelector('a[href="/translate"]')!.textContent).toBe("All languages");
  });

  it("Keyboard and Apps link to the keyboard and download pages", () => {
    const { container } = render(<Footer />);
    expect(hrefs(column(container, "keyboard"))).toEqual(["/tibetan-keyboard", "/tibetan-keyboard-android", "/tibetan-keyboard-iphone", "/wylie-keyboard", "/wylie-to-tibetan"]);
    expect(hrefs(column(container, "apps"))).toContain("/download");
    expect(hrefs(column(container, "apps"))).toContain("/writing");
  });

  it("names the translator languages in Tibetan in the Tibetan interface", async () => {
    localStorage.setItem("yigly.locale", "bo");
    const { findByText } = render(
      <LocaleProvider>
        <Footer />
      </LocaleProvider>,
    );
    expect(await findByText("བོད་ཡིག → ཧིན་དི།")).toBeTruthy();
    localStorage.clear();
  });
});

describe("Footer: Last updated", () => {
  afterEach(() => localStorage.clear());
  const BUILT = "2026-11-30T17:30:00Z";

  it("shows the build's date in English, not the visitor's clock", () => {
    const { getByTestId } = render(<Footer buildDate={BUILT} />);
    expect(getByTestId("last-updated").textContent).toBe("Last updated 30 Nov 2026");
    expect(getByTestId("last-updated").querySelector("time")?.getAttribute("datetime")).toBe(BUILT);
  });

  it("shows it in Tibetan in the Tibetan interface", async () => {
    localStorage.setItem("yigly.locale", "bo");
    const { findByText } = render(
      <LocaleProvider>
        <Footer buildDate={BUILT} />
      </LocaleProvider>,
    );
    expect(await findByText("མཐའ་མའི་གསར་བསྒྱུར། སྤྱི་ལོ་ ༢༠༢༦ ཟླ་ ༡༡ ཚེས་ ༣༠")).toBeTruthy();
  });

  it("shows no line when the build has no date", () => {
    const { queryByTestId } = render(<Footer buildDate="" />);
    expect(queryByTestId("last-updated")).toBeNull();
  });
});
