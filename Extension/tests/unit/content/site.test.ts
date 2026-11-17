import { describe, expect, it } from "vitest";
import { parseSiteInfo, siteInfo } from "../../../src/content/site";

describe("siteInfo", () => {
  it("gives the host and whether it is on the built-in list", () => {
    expect(siteInfo("https://www.example.com/a?b")).toEqual({ host: "example.com", blocked: null });
    expect(siteInfo("https://www.paypal.com/x")).toEqual({ host: "paypal.com", blocked: "payment" });
    expect(siteInfo("chrome://settings")).toBeNull();
    expect(siteInfo("not a url")).toBeNull();
  });
});

describe("parseSiteInfo", () => {
  it("accepts only a clean host and a known reason", () => {
    expect(parseSiteInfo({ host: "Example.com", blocked: null })).toEqual({ host: "example.com", blocked: null });
    expect(parseSiteInfo({ host: "a.com", blocked: "payment" })).toEqual({ host: "a.com", blocked: "payment" });
    expect(parseSiteInfo({ host: "a.com", blocked: "<x>" })).toEqual({ host: "a.com", blocked: null });
    expect(parseSiteInfo({ host: "bad host" })).toBeNull();
    expect(parseSiteInfo(null)).toBeNull();
  });
});
