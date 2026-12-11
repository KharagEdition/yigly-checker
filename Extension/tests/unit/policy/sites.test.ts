import { describe, expect, it } from "vitest";
import { BUILT_IN_SITES, blockedHost, blockedUrl } from "../../../src/policy/sites";

describe("blockedHost", () => {
  it("blocks payment, password, sign-in, health and government hosts and their subdomains", () => {
    expect(blockedHost("www.paypal.com")).toBe("payment");
    expect(blockedHost("checkout.stripe.com")).toBe("payment");
    expect(blockedHost("vault.bitwarden.com")).toBe("password");
    expect(blockedHost("accounts.google.com")).toBe("signin");
    expect(blockedHost("www.irs.gov")).toBe("government");
    expect(blockedHost("netbanking.example.in")).toBe("payment");
    expect(blockedHost("pay.example.com")).toBe("payment");
  });

  it("blocks the Yigly editor and unsupported editors", () => {
    expect(blockedHost("yigly.app")).toBe("yigly");
    expect(blockedHost("www.yigly.app")).toBe("yigly");
    expect(blockedHost("yiglychecker.kharagedition.com")).toBe("yigly");
    expect(blockedHost("notyigly.app")).toBeNull();
    expect(blockedHost("docs.google.com")).toBe("unsupported");
  });

  it("allows the tested sites", () => {
    for (const host of ["mail.google.com", "outlook.live.com", "app.slack.com", "web.whatsapp.com", "www.facebook.com", "www.linkedin.com", "x.com"]) {
      expect(blockedHost(host), host).toBeNull();
    }
  });

  it("does not match look-alike suffixes or words inside labels", () => {
    expect(blockedHost("notpaypal.com")).toBeNull();
    expect(blockedHost("paypal.com.evil.example")).toBeNull();
    expect(blockedHost("paytrail-blog.example")).toBeNull();
    expect(blockedHost("bankside-history.example")).toBeNull();
  });

  it("has well-formed entries", () => {
    for (const [host] of BUILT_IN_SITES) expect(host).toMatch(/^[a-z0-9.-]+$/);
  });
});

describe("blockedUrl", () => {
  it("only runs on http(s)", () => {
    expect(blockedUrl("file:///C:/x.html")).toBe("unsupported");
    expect(blockedUrl("chrome://settings")).toBe("unsupported");
    expect(blockedUrl("https://example.com/a")).toBeNull();
    expect(blockedUrl("not a url")).toBe("unsupported");
  });
});
