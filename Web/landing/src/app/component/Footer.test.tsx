import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Footer from "./Footer";
import { LocaleProvider } from "@/lib/i18n";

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
    expect(await findByText("མཐའ་མའི་གསར་བསྒྱུར། སྤྱི་ལོ་ 2026 ཟླ་ 11 ཚེས་ 30")).toBeTruthy();
  });

  it("shows no line when the build has no date", () => {
    const { queryByTestId } = render(<Footer buildDate="" />);
    expect(queryByTestId("last-updated")).toBeNull();
  });
});
