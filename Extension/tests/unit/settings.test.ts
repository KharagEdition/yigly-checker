import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, MAX_OFF_SITES, hostOff, normalizeHost, parseSettings, withSite } from "../../src/settings";
import { memoryStorage } from "./helpers/settings";

describe("normalizeHost", () => {
  it("takes the host from an address or a typed name", () => {
    expect(normalizeHost("https://Mail.Google.com/mail/u/0")).toBe("mail.google.com");
    expect(normalizeHost("www.example.com")).toBe("example.com");
    expect(normalizeHost(" example.com/path?q#h ")).toBe("example.com");
    expect(normalizeHost("example.com:8080")).toBe("example.com");
    expect(normalizeHost("example.com.")).toBe("example.com");
    expect(normalizeHost("127.0.0.1")).toBe("127.0.0.1");
  });
  it("refuses what is not a host name", () => {
    for (const bad of ["", "  ", "exa mple.com", "-a.com", "a..b", "<script>", "javascript:alert(1)", "a".repeat(64) + ".com"]) {
      expect(normalizeHost(bad), bad).toBeNull();
    }
  });
});

describe("parseSettings", () => {
  it("gives the defaults for nothing or junk: auto-check off, nothing paused", () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("x")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ paused: "yes", autoCheck: 1, uiLang: "fr", translateTo: "xx", offSites: "a.com" })).toEqual(DEFAULT_SETTINGS);
  });
  it("basic check is on unless turned off", () => {
    expect(DEFAULT_SETTINGS.basicCheck).toBe(true);
    expect(parseSettings({ basicCheck: "no" }).basicCheck).toBe(true);
    expect(parseSettings({ basicCheck: false }).basicCheck).toBe(false);
  });
  it("keeps valid values, cleans and de-duplicates sites, and caps the list", () => {
    const s = parseSettings({ paused: true, autoCheck: true, uiLang: "bo", translateTo: "zh", offSites: ["WWW.A.com", "a.com", 5, "bad host", "b.org"] });
    expect(s).toEqual({ paused: true, autoCheck: true, basicCheck: true, uiLang: "bo", translateTo: "chinese", offSites: ["a.com", "b.org"], closeSelectionPopupOnOutsideClick: false });
    const many = Array.from({ length: MAX_OFF_SITES + 20 }, (_, i) => `s${i}.com`);
    expect(parseSettings({ offSites: many }).offSites).toHaveLength(MAX_OFF_SITES);
  });
});

describe("closeSelectionPopupOnOutsideClick (selection assist)", () => {
  it("is off by default and when missing", () => {
    expect(DEFAULT_SETTINGS.closeSelectionPopupOnOutsideClick).toBe(false);
    expect(parseSettings({}).closeSelectionPopupOnOutsideClick).toBe(false);
    expect(parseSettings({ paused: true }).closeSelectionPopupOnOutsideClick).toBe(false);
  });
  it("is on only for a real true; a wrong type is off", () => {
    expect(parseSettings({ closeSelectionPopupOnOutsideClick: true }).closeSelectionPopupOnOutsideClick).toBe(true);
    for (const bad of ["true", 1, "yes", {}, [], null]) {
      expect(parseSettings({ closeSelectionPopupOnOutsideClick: bad }).closeSelectionPopupOnOutsideClick, String(bad)).toBe(false);
    }
  });
  it("is kept through a store round trip", async () => {
    const { store } = memoryStorage();
    await store.update((cur) => ({ ...cur, closeSelectionPopupOnOutsideClick: true }));
    expect((await store.get()).closeSelectionPopupOnOutsideClick).toBe(true);
  });
});

describe("withSite / hostOff", () => {
  it("turns a site off and on again", () => {
    const off = withSite(DEFAULT_SETTINGS, "https://www.example.com/x", true);
    expect(off.offSites).toEqual(["example.com"]);
    expect(hostOff(off, "example.com")).toBe(true);
    expect(hostOff(off, "docs.example.com")).toBe(true);
    expect(hostOff(off, "example.org")).toBe(false);
    expect(withSite(off, "example.com", true)).toBe(off);
    expect(withSite(off, "example.com", false).offSites).toEqual([]);
  });
  it("turning a subdomain back on also clears a parent entry that covered it", () => {
    const s = { ...DEFAULT_SETTINGS, offSites: ["google.com", "other.net"] };
    expect(withSite(s, "mail.google.com", false).offSites).toEqual(["other.net"]);
  });
  it("ignores hosts it cannot read", () => {
    expect(withSite(DEFAULT_SETTINGS, "not a host", true)).toBe(DEFAULT_SETTINGS);
    expect(hostOff({ ...DEFAULT_SETTINGS, offSites: ["a.com"] }, "")).toBe(false);
  });
});

describe("settings store", () => {
  it("saves one object and tells watchers about changes", async () => {
    const mem = memoryStorage();
    const seen: boolean[] = [];
    const stop = mem.store.watch((s) => seen.push(s.paused));
    await mem.store.update((s) => ({ ...s, paused: true }));
    expect(mem.data.settings).toEqual({ ...DEFAULT_SETTINGS, paused: true });
    expect(await mem.store.get()).toMatchObject({ paused: true });
    stop();
    await mem.store.update((s) => ({ ...s, paused: false }));
    expect(seen).toEqual([true]);
  });
  it("cleans what it writes", async () => {
    const mem = memoryStorage();
    await mem.store.update((s) => ({ ...s, offSites: ["WWW.X.com", "nope nope"] }));
    expect((mem.data.settings as { offSites: string[] }).offSites).toEqual(["x.com"]);
  });
});
