import { afterEach, describe, expect, it } from "vitest";
import { render } from "preact";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { setLang } from "../../../src/i18n";
import { formatBuildDate, versionLine, VersionLine } from "../../../src/ui/version";
import { resolveBuildDate } from "../../../src/config-build";

afterEach(() => setLang("en"));

describe("version line (Options and popup)", () => {
  it("shows the version and the build date in English", () => {
    expect(versionLine("0.1.0", "2026-11-30T17:30:00.000Z", "en")).toBe("Version 0.1.0 · built 30 Nov 2026");
  });

  it("shows them in Tibetan, with no English month", () => {
    setLang("bo");
    expect(versionLine("0.1.0", "2026-11-30T17:30:00.000Z", "bo")).toBe("པར་གཞི་ 0.1.0 · སྤྱི་ལོ་ ༢༠༢༦ ཟླ་ ༡༡ ཚེས་ ༣༠ ལ་བཟོས།");
  });

  it("uses UTC, so the date is the same for every user", () => {
    expect(formatBuildDate("2026-11-30T23:30:00.000Z", "en")).toBe("30 Nov 2026");
    expect(formatBuildDate("2026-11-30T23:30:00.000Z", "bo")).toBe("སྤྱི་ལོ་ ༢༠༢༦ ཟླ་ ༡༡ ཚེས་ ༣༠");
  });

  it("shows only the version when the build has no date", () => {
    expect(versionLine("0.1.0", "", "en")).toBe("Version 0.1.0");
    expect(formatBuildDate("not a date", "en")).toBe("");
  });

  it("renders the manifest version with the injected build date", () => {
    fakeBrowser.runtime.getManifest = () => ({ manifest_version: 3, name: "Yigly Checker", version: "0.1.0" });
    const host = document.createElement("div");
    render(<VersionLine />, host);
    expect(host.querySelector('[data-testid="version"]')?.textContent).toBe("Version 0.1.0 · built 30 Nov 2026");
    render(null, host);
  });
});

describe("resolveBuildDate", () => {
  const now = () => new Date("2026-12-24T08:00:00Z");
  it("uses the commit date, YIGLY_BUILD_DATE first, and the build time without git", () => {
    expect(resolveBuildDate({}, () => "2026-11-30T21:15:00+05:30\n", now)).toBe("2026-11-30T15:45:00.000Z");
    expect(resolveBuildDate({ YIGLY_BUILD_DATE: "2026-11-29T10:00:00Z" }, () => "2026-11-30T00:00:00Z", now)).toBe("2026-11-29T10:00:00.000Z");
    expect(resolveBuildDate({}, () => { throw new Error("no git"); }, now)).toBe("2026-12-24T08:00:00.000Z");
  });
});
