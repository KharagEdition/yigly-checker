import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import Footer from "./Footer";

afterEach(cleanup);

describe("Footer", () => {
  it("links to the delete-account page from every page", () => {
    const { container } = render(<Footer />);
    expect(container.querySelector('a[href="/delete-account"]')).not.toBeNull();
  });
});
