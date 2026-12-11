import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { SiteStructuredData } from "./StructuredData";
import { PLAY_STORE_URL } from "@/lib/config";

afterEach(cleanup);

function graph(el: React.ReactElement): Record<string, unknown>[] {
  const { container } = render(el);
  const script = container.querySelector('script[type="application/ld+json"]')!;
  return (JSON.parse(script.textContent!) as { "@graph": Record<string, unknown>[] })["@graph"];
}

describe("site structured data", () => {
  it("keeps Organization, WebSite, WebApplication and the Android app", () => {
    const types = graph(<SiteStructuredData windowsUrl="" />).map((n) => n["@type"]);
    expect(types).toEqual(["Organization", "WebSite", "WebApplication", "MobileApplication"]);
  });

  it("the Android app links its Play listing as sameAs and lists the keyboard", () => {
    const android = graph(<SiteStructuredData windowsUrl="" />).find((n) => n.operatingSystem === "Android")!;
    expect(android.sameAs).toEqual([PLAY_STORE_URL]);
    expect(String(android.featureList)).toMatch(/Tibetan keyboard/);
  });

  it("adds the Windows desktop app once its installer is published, with an absolute download URL", () => {
    const nodes = graph(
      <SiteStructuredData windowsUrl="/downloads/Yigly-Setup.exe" windowsInstaller={{ version: "0.3.1", size: 1000, sha256: "a".repeat(64) }} />,
    );
    const windows = nodes.find((n) => n["@type"] === "SoftwareApplication")!;
    expect(windows).toMatchObject({
      name: "Yigly Checker for Windows",
      operatingSystem: "Windows 10, Windows 11",
      downloadUrl: "https://yigly.app/downloads/Yigly-Setup.exe",
      softwareVersion: "0.3.1",
    });
  });

  it("is the site's one Windows entry, with the size from the deploy, and /download adds none", async () => {
    const nodes = graph(
      <SiteStructuredData windowsUrl="/downloads/Yigly-Setup.exe" windowsInstaller={{ version: "0.3.1", size: 12 * 1024 * 1024, sha256: "a".repeat(64) }} />,
    );
    const windows = nodes.filter((n) => n["@type"] === "SoftwareApplication");
    expect(windows).toHaveLength(1);
    expect(windows[0]).toMatchObject({ fileSize: "12MB", applicationCategory: "EducationalApplication", publisher: { "@id": "https://yigly.app/#organization" } });
    expect(windows[0]).not.toHaveProperty("@context");

    // /download (rendered inside the root layout, which already has the site graph) adds no JSON-LD
    // of its own for the apps.
    vi.resetModules();
    vi.doMock("@/lib/config", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/lib/config")>()),
      WINDOWS_DOWNLOAD_URL: "/downloads/Yigly-Setup.exe",
    }));
    vi.doMock("@/components/keyboard/InfoPageView", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
    const { default: DownloadPage } = await import("@/app/download/page");
    const { container } = render(<DownloadPage />);
    const ld = [...container.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join("");
    expect(ld).not.toMatch(/SoftwareApplication/);
    vi.doUnmock("@/lib/config");
    vi.doUnmock("@/components/keyboard/InfoPageView");
  });

  it("has no Windows app before the installer is published", () => {
    expect(graph(<SiteStructuredData windowsUrl="" />).some((n) => n["@type"] === "SoftwareApplication")).toBe(false);
  });

  it("claims no ratings or reviews, and marks the AI features beta", () => {
    const nodes = graph(<SiteStructuredData windowsUrl="https://example.com/Yigly.exe" />);
    const json = JSON.stringify(nodes);
    expect(json).not.toMatch(/aggregateRating|"review"|ratingValue/);
    const web = nodes.find((n) => n["@type"] === "WebApplication")!;
    const features = web.featureList as string[];
    expect(features).toContain("Tibetan grammar checker");
    for (const f of features.filter((x) => /translat|humanizer|writer|tone/i.test(x))) expect(f, f).toMatch(/\(beta\)$/);
  });
});
