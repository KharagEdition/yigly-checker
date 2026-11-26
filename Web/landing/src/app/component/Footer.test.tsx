import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Footer from "./Footer";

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
