import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import DesktopAppSection, { formatSize } from "./DesktopAppSection";
import { downloadUrlOrEmpty, httpsOrEmpty, installerInfo } from "@/lib/config";
import { LocaleProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const URL = "/downloads/Yigly-Setup-x64.exe";
const SHA = "a".repeat(64);
const INSTALLER = { version: "0.1.0", size: 10_485_760, sha256: SHA };

function renderIn(locale: "en" | "bo", props: Parameters<typeof DesktopAppSection>[0]) {
  localStorage.setItem("yigly.locale", locale);
  return render(
    <LocaleProvider>
      <DesktopAppSection {...props} />
    </LocaleProvider>,
  );
}

describe("DesktopAppSection", () => {
  it("English: Windows available with a download, version, size, SHA-256 and the SmartScreen tip; Mac coming soon", () => {
    renderIn("en", { href: URL, installer: INSTALLER, signed: false });
    const windows = screen.getByTestId("desktop-windows");
    const link = within(windows).getByRole("link", { name: "Download for Windows" });
    expect(link.getAttribute("href")).toBe(URL);
    expect(within(windows).getByText("Available now")).toBeTruthy();
    expect(within(windows).getByText("Version 0.1.0 · 10.0 MB")).toBeTruthy();
    expect(within(windows).getByText(SHA)).toBeTruthy();
    expect(within(windows).getByText(/More info.*Run anyway/)).toBeTruthy();
    const mac = screen.getByTestId("desktop-mac");
    expect(within(mac).getByText("Coming soon")).toBeTruthy();
  });

  it("Tibetan: the same section in Tibetan", async () => {
    renderIn("bo", { href: URL, installer: INSTALLER, signed: false });
    const windows = screen.getByTestId("desktop-windows");
    await waitFor(() => expect(within(windows).getByRole("link", { name: "Windows ཆེད་ཕབ་ལེན།" })).toBeTruthy());
    expect(within(windows).getByText("ད་ལྟ་ཡོད།")).toBeTruthy();
    expect(within(windows).getByText("པར་གཞི་ 0.1.0 · ༡༠.༠ MB")).toBeTruthy();
    // SmartScreen's buttons are English on the user's PC too, so they stay quoted in English.
    expect(within(windows).getByText(/“More info” དེ་ནས་ “Run anyway”/)).toBeTruthy();
    expect(within(screen.getByTestId("desktop-mac")).getByText("མྱུར་དུ་འབྱོར་རྒྱུ།")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("གློག་ཀླད་ཐོག་གི་ Yigly");
  });

  it("without a configured installer: still advertises the desktop app, Windows says coming soon, no dead link", () => {
    renderIn("en", { href: "", installer: null });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Yigly on your computer");
    expect(screen.queryByRole("link")).toBeNull();
    expect(within(screen.getByTestId("desktop-windows")).getByText("Coming soon")).toBeTruthy();
    expect(screen.getByText("The Windows download will be here soon.")).toBeTruthy();
  });

  it("drops the unknown-publisher tip once the installer is signed, and the details when unknown", () => {
    renderIn("en", { href: URL, installer: null, signed: true });
    expect(screen.queryByText(/Run anyway/)).toBeNull();
    expect(screen.queryByText(/^Version /)).toBeNull();
  });

  it("keeps the old #windows anchor working", () => {
    const { container } = renderIn("en", { href: URL });
    expect(container.querySelector("#desktop #windows")).not.toBeNull();
  });
});

describe("download config", () => {
  it("httpsOrEmpty keeps only https URLs", () => {
    expect(httpsOrEmpty(" https://example.com/a.exe ")).toBe("https://example.com/a.exe");
    expect(httpsOrEmpty("http://example.com/setup.exe")).toBe("");
    expect(httpsOrEmpty("javascript:alert(1)")).toBe("");
    expect(httpsOrEmpty(undefined)).toBe("");
  });

  it("downloadUrlOrEmpty also accepts a file in this site's /downloads/ folder, nothing else", () => {
    expect(downloadUrlOrEmpty("/downloads/Yigly-Setup-x64.exe")).toBe("/downloads/Yigly-Setup-x64.exe");
    expect(downloadUrlOrEmpty("https://example.com/a.exe")).toBe("https://example.com/a.exe");
    for (const bad of ["/downloads/../writing", "/downloads/", "//evil.example/a.exe", "/other/a.exe", "/downloads/a/b.exe", "downloads/a.exe"])
      expect(downloadUrlOrEmpty(bad)).toBe("");
  });

  it("installerInfo needs a version, a positive size and a 64-hex SHA-256", () => {
    expect(installerInfo("0.1.0", "10485760", SHA.toUpperCase())).toEqual(INSTALLER);
    expect(installerInfo("0.1.0-beta.2", "1", SHA)?.version).toBe("0.1.0-beta.2");
    expect(installerInfo("", "1", SHA)).toBeNull();
    expect(installerInfo("v1", "1", SHA)).toBeNull();
    expect(installerInfo("0.1.0", "-5", SHA)).toBeNull();
    expect(installerInfo("0.1.0", "abc", SHA)).toBeNull();
    expect(installerInfo("0.1.0", "1", "abc")).toBeNull();
  });

  it("formatSize", () => {
    expect(formatSize(10_485_760)).toBe("10.0 MB");
    expect(formatSize(10_700_000)).toBe("10.2 MB");
    expect(formatSize(2048)).toBe("2 KB");
  });
});
