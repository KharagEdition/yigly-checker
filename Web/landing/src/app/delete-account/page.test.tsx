import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

// /delete-account is the "Delete account URL" given to Google Play. Play requires the page to name
// the app and the developer and to show how to ask for deletion; "#delete-some-data" is the
// "Delete data URL". These tests keep those in place.

vi.mock("../component/NavBar", () => ({ default: () => null }));
vi.mock("../component/Footer", () => ({ default: () => null }));
vi.mock("@/components/account/DeleteAccountPanel", () => ({ DeleteAccountPanel: () => null }));

import DeleteAccountPage, { metadata } from "./page";

afterEach(cleanup);

describe("/delete-account", () => {
  it("names the app and the developer", () => {
    render(<DeleteAccountPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Yigly Checker");
    expect(document.body.textContent).toContain("Kharag Edition");
  });

  it("gives the support address to email a deletion request to", () => {
    render(<DeleteAccountPage />);
    const mail = screen.getAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("mailto:support@kharagedition.com"));
    expect(mail.length).toBeGreaterThan(0);
    expect(mail[0].getAttribute("href")).toContain("Account%20deletion%20request");
  });

  it("has the section for deleting some data without deleting the account", () => {
    render(<DeleteAccountPage />);
    const section = document.getElementById("delete-some-data");
    expect(section).not.toBeNull();
    expect(section!.querySelector("h2")).not.toBeNull();
  });

  it("is the canonical /delete-account page", () => {
    expect(metadata.alternates?.canonical).toBe("/delete-account");
  });
});
