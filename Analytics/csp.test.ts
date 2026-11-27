import { describe, expect, it } from "vitest";
import { buildCsp, buildHeadersFile, productionProblem, safeHost, safeOrigin } from "./csp";

const inputs = { apiBaseUrl: "https://api.example.com/base/", firebaseAuthDomain: "proj.firebaseapp.com" };

describe("security headers", () => {
  it("allows exactly the API origin and Firebase sign-in hosts", () => {
    const csp = buildCsp(inputs);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'self' https://api.example.com https://identitytoolkit.googleapis.com");
    expect(csp).toContain("frame-src https://proj.firebaseapp.com https://accounts.google.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("script-src 'self' https://apis.google.com");
    expect(csp).not.toMatch(/unsafe-(inline|eval)/);
    expect(csp).not.toContain("*");
  });

  it("refuses insecure or malformed inputs", () => {
    expect(() => safeOrigin("http://api.example.com")).toThrow();
    expect(safeOrigin("http://localhost:3000/x")).toBe("http://localhost:3000");
    expect(() => safeHost("evil.com; script-src *")).toThrow();
    expect(() => safeHost("*.firebaseapp.com")).toThrow();
  });

  it("writes noindex and anti-framing headers for every path", () => {
    const h = buildHeadersFile(inputs);
    expect(h.startsWith("/*\n")).toBe(true);
    expect(h).toContain("X-Robots-Tag: noindex, nofollow, noarchive");
    expect(h).toContain("X-Frame-Options: DENY");
    expect(h).toContain("Referrer-Policy: no-referrer");
  });
});

describe("productionProblem", () => {
  const good = { VITE_DATA_SOURCE: "api", VITE_API_BASE_URL: "https://api.example.com" };
  it("only applies to Netlify's production context", () => {
    expect(productionProblem(undefined, { VITE_DATA_SOURCE: "sample" })).toBeNull();
    expect(productionProblem("deploy-preview", { VITE_DATA_SOURCE: "sample" })).toBeNull();
  });
  it("refuses sample data and localhost in production", () => {
    expect(productionProblem("production", good)).toBeNull();
    expect(productionProblem("production", { ...good, VITE_DATA_SOURCE: "sample" })).toMatch(/VITE_DATA_SOURCE=api/);
    expect(productionProblem("production", { ...good, VITE_API_BASE_URL: "http://localhost:3000" })).toMatch(/not localhost/);
    expect(productionProblem("production", { ...good, VITE_API_BASE_URL: "" })).toMatch(/not localhost/);
  });
});
