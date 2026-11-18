import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import DesktopAppSection from "./DesktopAppSection";
import { httpsOrEmpty } from "@/lib/config";

afterEach(cleanup);

const URL = "https://example.com/Yigly_0.1.0_x64-setup.exe";

describe("DesktopAppSection", () => {
  it("shows nothing until the installer URL is configured", () => {
    const { container } = render(<DesktopAppSection href="" />);
    expect(container.innerHTML).toBe("");
  });

  it("links the download button to the installer", () => {
    render(<DesktopAppSection href={URL} signed={false} />);
    const link = screen.getByRole("link", { name: "Download for Windows" });
    expect(link.getAttribute("href")).toBe(URL);
    expect(screen.getByText(/Run anyway/)).toBeTruthy();
  });

  it("drops the unknown-publisher tip once the installer is signed", () => {
    render(<DesktopAppSection href={URL} signed />);
    expect(screen.queryByText(/Run anyway/)).toBeNull();
  });
});

describe("httpsOrEmpty", () => {
  it("keeps only https URLs", () => {
    expect(httpsOrEmpty(` ${URL} `)).toBe(URL);
    expect(httpsOrEmpty("http://example.com/setup.exe")).toBe("");
    expect(httpsOrEmpty("javascript:alert(1)")).toBe("");
    expect(httpsOrEmpty(undefined)).toBe("");
  });
});
