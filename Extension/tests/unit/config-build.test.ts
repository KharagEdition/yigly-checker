import { describe, expect, it } from "vitest";
import {
  DEFAULT_API,
  DEFAULT_WEBSITE,
  OLD_WEBSITE,
  acceptOrigin,
  apiHostPermission,
  resolveApiBase,
  resolveWebsiteOrigin,
  websiteOrigins,
} from "../../src/config-build";

describe("website address", () => {
  it("is yigly.app, with the old host kept for sign-in", () => {
    expect(DEFAULT_WEBSITE).toBe("https://yigly.app");
    expect(OLD_WEBSITE).toBe("https://yiglychecker.kharagedition.com");
    expect(websiteOrigins(DEFAULT_WEBSITE)).toEqual(["https://yigly.app", "https://yiglychecker.kharagedition.com"]);
    expect(websiteOrigins(OLD_WEBSITE)).toEqual(["https://yiglychecker.kharagedition.com", "https://yigly.app"]);
  });

  it("gives a custom (dev, e2e) website only itself", () => {
    expect(websiteOrigins("http://127.0.0.1:4173")).toEqual(["http://127.0.0.1:4173"]);
    expect(websiteOrigins("https://yigly.app.evil.example")).toEqual(["https://yigly.app.evil.example"]);
  });
});

describe("build-time origins", () => {
  it("uses the defaults when nothing is set", () => {
    expect(resolveApiBase(undefined, true)).toBe(DEFAULT_API);
    expect(resolveWebsiteOrigin("  ", true)).toBe(DEFAULT_WEBSITE);
  });

  it("accepts a local backend in dev builds only", () => {
    expect(resolveApiBase("http://127.0.0.1:3000/", false)).toBe("http://127.0.0.1:3000");
    expect(resolveApiBase("http://127.0.0.1:3000/", true)).toBe(DEFAULT_API);
  });

  it("rejects private and non-https hosts in release builds", () => {
    for (const bad of [
      "http://api.example.com",
      "https://localhost:3000",
      "https://127.0.0.1",
      "https://10.0.0.2",
      "https://192.168.1.4",
      "https://172.20.0.1",
      "https://dev.test",
      "https://[::1]",
      "https://[fd00::1]",
      "https://100.64.0.1",
      "https://169.254.1.1",
      "https://[::ffff:7f00:1]",
      "https://[::ffff:127.0.0.1]",
      "https://[fe80::1]",
      "https://198.18.0.1",
      "https://239.1.1.1",
      "not a url",
      "javascript:alert(1)",
    ]) {
      expect(acceptOrigin(bad, true), bad).toBeNull();
    }
  });

  it("accepts public hosts, including names that start like IPv6 prefixes", () => {
    expect(acceptOrigin("https://fdapi.example.com", true)).toBe("https://fdapi.example.com");
    expect(acceptOrigin("https://fe80.example.com", true)).toBe("https://fe80.example.com");
    expect(acceptOrigin("https://[2001:4860:4860::8888]", true)).toBe("https://[2001:4860:4860::8888]");
  });

  it("keeps only the origin", () => {
    expect(acceptOrigin("https://staging.example.com/path?q=1", true)).toBe("https://staging.example.com");
  });

  it("asks for the API host only", () => {
    expect(apiHostPermission(DEFAULT_API)).toBe("https://yiglychecker-api-db06ea020fe1.herokuapp.com/*");
    expect(apiHostPermission("http://127.0.0.1:3000")).toBe("http://127.0.0.1/*");
  });
});

describe("dev extension ID", async () => {
  const { DEV_PUBLIC_KEY, DEV_EXTENSION_ID, extensionIdFromKey } = await import("../../src/config-build");
  it("the public key gives the ID the website allows", async () => {
    expect(await extensionIdFromKey(DEV_PUBLIC_KEY)).toBe(DEV_EXTENSION_ID);
  });
  it("matches the website's copy", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const site = readFileSync(resolve(process.cwd(), "../Web/landing/src/lib/extension-signin.ts"), "utf8");
    expect(site).toContain(`DEV_EXTENSION_ID = "${DEV_EXTENSION_ID}"`);
  });
});
