import { describe, expect, it } from "vitest";
import { frameBlocked, frameOff } from "../../../src/content/controller";
import { DEFAULT_SETTINGS } from "../../../src/settings";

function doc(href: string, ancestors?: string[]): Document {
  const list = ancestors && {
    length: ancestors.length,
    item: (i: number) => ancestors[i] ?? null,
    contains: (s: string) => ancestors.includes(s),
  };
  return { location: { href, hostname: href.startsWith("about:") ? "" : new URL(href).hostname, ancestorOrigins: list } } as unknown as Document;
}

describe("frameBlocked", () => {
  it("runs in an ordinary page and in its ordinary iframes", () => {
    expect(frameBlocked(doc("https://mail.google.com/mail/u/0/"))).toBe(false);
    expect(frameBlocked(doc("https://chat.example.com/widget", ["https://www.linkedin.com"]))).toBe(false);
  });

  it("is off on a blocked site", () => {
    expect(frameBlocked(doc("https://www.paypal.com/"))).toBe(true);
  });

  it("is off in an iframe whose parent is a blocked site", () => {
    expect(frameBlocked(doc("https://chat.example.com/widget", ["https://www.paypal.com"]))).toBe(true);
    expect(frameBlocked(doc("https://chat.example.com/widget", ["https://example.org", "https://onlinebanking.example.in"]))).toBe(true);
  });

  it("runs in an about:blank or srcdoc editor frame, judged by the pages it is inside (EXT-6)", () => {
    expect(frameBlocked(doc("about:blank", ["https://mail.example.com"]))).toBe(false);
    expect(frameBlocked(doc("about:srcdoc", ["https://cms.example.org"]))).toBe(false);
    expect(frameBlocked(doc("about:blank", ["https://www.paypal.com"]))).toBe(true);
    expect(frameBlocked(doc("about:blank", ["https://example.org", "https://onlinebanking.example.in"]))).toBe(true);
    // Not inside any page: nothing to judge it by.
    expect(frameBlocked(doc("about:blank", []))).toBe(true);
    expect(frameBlocked(doc("about:blank"))).toBe(true);
  });

  it("stays off when an ancestor origin cannot be read", () => {
    expect(frameBlocked(doc("https://chat.example.com/widget", ["null"]))).toBe(true);
  });
});

describe("frameOff (sites the user turned off)", () => {
  const off = { ...DEFAULT_SETTINGS, offSites: ["example.com"] };
  it("is off on the site, its www and its subdomains", () => {
    expect(frameOff(doc("https://example.com/a"), off)).toBe(true);
    expect(frameOff(doc("https://www.example.com/a"), off)).toBe(true);
    expect(frameOff(doc("https://mail.example.com/a"), off)).toBe(true);
  });
  it("is not off on look-alike hosts or with an empty list", () => {
    expect(frameOff(doc("https://notexample.com/a"), off)).toBe(false);
    expect(frameOff(doc("https://example.com.evil.net/a"), off)).toBe(false);
    expect(frameOff(doc("https://example.com/a"), DEFAULT_SETTINGS)).toBe(false);
  });
  it("an about:blank editor frame inside a site that is off is off", () => {
    expect(frameOff(doc("about:blank", ["https://mail.example.com"]), off)).toBe(true);
    expect(frameOff(doc("about:blank", ["https://other.org"]), off)).toBe(false);
  });
  it("is off in an iframe of another site inside a site that is off", () => {
    expect(frameOff(doc("https://editor.cdn.net/frame", ["https://mail.example.com"]), off)).toBe(true);
    expect(frameOff(doc("https://editor.cdn.net/frame", ["https://other.org"]), off)).toBe(false);
  });
});
