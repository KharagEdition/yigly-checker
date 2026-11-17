import { describe, expect, it } from "vitest";
import { frameBlocked } from "../../../src/content/controller";

function doc(href: string, ancestors?: string[]): Document {
  const list = ancestors && {
    length: ancestors.length,
    item: (i: number) => ancestors[i] ?? null,
    contains: (s: string) => ancestors.includes(s),
  };
  return { location: { href, ancestorOrigins: list } } as unknown as Document;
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

  it("stays off when an ancestor origin cannot be read", () => {
    expect(frameBlocked(doc("https://chat.example.com/widget", ["null"]))).toBe(true);
  });
});
