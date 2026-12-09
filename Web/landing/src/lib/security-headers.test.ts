import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "./security-headers";

const prod = { apiBaseUrl: "https://api.example.com/", firebaseAuthDomain: "auth.example.com", firebaseProjectId: "yigly-x" };

function directive(csp: string, name: string): string[] {
  const d = csp.split("; ").find((x) => x.startsWith(`${name} `));
  return d ? d.split(" ").slice(1) : [];
}

describe("security headers", () => {
  it("sets CSP, framing, referrer, nosniff and HSTS on every page", () => {
    const keys = Object.fromEntries(securityHeaders(prod).map((h) => [h.key, h.value]));
    expect(keys["X-Frame-Options"]).toBe("DENY");
    expect(keys["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(keys["X-Content-Type-Options"]).toBe("nosniff");
    expect(keys["Strict-Transport-Security"]).toMatch(/^max-age=31536000/);
    const csp = keys["Content-Security-Policy"];
    expect(directive(csp, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(csp, "object-src")).toEqual(["'none'"]);
    expect(directive(csp, "default-src")).toEqual(["'self'"]);
  });

  it("allows what the site loads: the API, Firebase Auth, Google avatars", () => {
    const csp = contentSecurityPolicy(prod);
    expect(directive(csp, "connect-src")).toEqual(
      expect.arrayContaining(["https://api.example.com", "https://identitytoolkit.googleapis.com", "https://securetoken.googleapis.com"]),
    );
    expect(directive(csp, "script-src")).toContain("https://apis.google.com");
    expect(directive(csp, "frame-src")).toEqual(
      expect.arrayContaining(["https://auth.example.com", "https://yigly-x.firebaseapp.com", "https://accounts.google.com"]),
    );
    expect(directive(csp, "img-src")).toContain("https://*.googleusercontent.com");
    // Falls back to the built-in API URL, like src/lib/config.ts.
    expect(directive(contentSecurityPolicy({}), "connect-src")).toContain("https://yiglychecker-api-db06ea020fe1.herokuapp.com");
  });

  it("allows posting to 127.0.0.1 only on /desktop-signin", () => {
    expect(directive(contentSecurityPolicy(prod), "form-action")).toEqual(["'self'"]);
    expect(directive(contentSecurityPolicy(prod, true), "form-action")).toEqual(["'self'", "http://127.0.0.1:*"]);
    expect(contentSecurityPolicy(prod)).not.toContain("127.0.0.1");
    const desktop = Object.fromEntries(securityHeaders(prod, true).map((h) => [h.key, h.value]));
    // "origin" so the browser sends Origin on the POST to the app (strict-* would send null).
    expect(desktop["Referrer-Policy"]).toBe("origin");
    // It would rewrite the POST to http://127.0.0.1 as https and break desktop sign-in.
    expect(contentSecurityPolicy(prod, true)).not.toContain("upgrade-insecure-requests");
  });

  it("only local dev runs get 'unsafe-eval' (for HMR) and no HSTS", () => {
    expect(directive(contentSecurityPolicy(prod), "script-src")).not.toContain("'unsafe-eval'");
    expect(directive(contentSecurityPolicy({ ...prod, dev: true }), "script-src")).toContain("'unsafe-eval'");
    expect(securityHeaders({ ...prod, dev: true }).some((h) => h.key === "Strict-Transport-Security")).toBe(false);
  });

  it("allows WebAssembly (Harper) but not eval of strings", () => {
    const scripts = directive(contentSecurityPolicy(prod), "script-src");
    expect(scripts).toContain("'wasm-unsafe-eval'");
    expect(scripts).not.toContain("'unsafe-eval'");
    expect(scripts).not.toContain("*");
  });

  it("ignores odd values in the Firebase env", () => {
    const csp = contentSecurityPolicy({ firebaseAuthDomain: "x.com; script-src *", firebaseProjectId: "A B" });
    expect(directive(csp, "frame-src")).toEqual(["https://accounts.google.com"]);
  });
});
