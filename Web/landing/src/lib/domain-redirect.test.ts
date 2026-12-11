// The old host redirects to yigly.app, except the sign-in hand-off pages installed apps still open
// there. Uses Next.js's own matchers so the test sees what the deployed router does.
import { describe, expect, it } from "vitest";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { matchHas, prepareDestination } from "next/dist/shared/lib/router/utils/prepare-destination";
import { oldHostRedirects } from "./domain-redirect";
import { OLD_HOST_KEEP_PATHS, OLD_SITE_HOST, SITE_URL } from "./site";

/** Where a request for `path?query` on `host` is redirected, or null when it is served as is. */
function redirectFor(host: string, path: string, query: Record<string, string> = {}, siteUrl = "https://yigly.app"): string | null {
  for (const r of oldHostRedirects(siteUrl)) {
    const params = getPathMatch(r.source, { strict: true, removeUnnamedParams: true })(path);
    if (!params) continue;
    // matchHas only reads req.headers (and cookies for cookie conditions); a stub is enough.
    const has = matchHas({ headers: { host } } as never, query, r.has, []);
    if (!has) continue;
    // As resolve-routes.js builds the Location header.
    const { parsedDestination: d } = prepareDestination({ appendParamsToQuery: false, destination: r.destination, params: { ...params, ...has }, query });
    const search = new URLSearchParams(d.query as Record<string, string>).toString();
    return `${d.protocol}//${d.hostname}${d.pathname}${search ? `?${search}` : ""}`;
  }
  return null;
}

describe("site address", () => {
  it("is yigly.app by default", () => {
    expect(SITE_URL).toBe("https://yigly.app");
  });
});

describe("old host redirect", () => {
  it("sends every page on the old host to the same path on yigly.app, query kept", () => {
    expect(redirectFor(OLD_SITE_HOST, "/")).toBe("https://yigly.app/");
    expect(redirectFor(OLD_SITE_HOST, "/writing")).toBe("https://yigly.app/writing");
    expect(redirectFor(OLD_SITE_HOST, "/writing/profile")).toBe("https://yigly.app/writing/profile");
    expect(redirectFor(OLD_SITE_HOST, "/tibetan-grammar-checker", { ref: "app" })).toBe("https://yigly.app/tibetan-grammar-checker?ref=app");
    expect(redirectFor(`${OLD_SITE_HOST}:443`, "/privacy")).toBe("https://yigly.app/privacy");
    expect(redirectFor(OLD_SITE_HOST.toUpperCase(), "/terms")).toBe("https://yigly.app/terms");
    // Look-alike page names are redirected: only the exact sign-in pages stay.
    expect(redirectFor(OLD_SITE_HOST, "/desktop-signin-help")).toBe("https://yigly.app/desktop-signin-help");
    expect(redirectFor(OLD_SITE_HOST, "/writing/extension-signin")).toBe("https://yigly.app/writing/extension-signin");
  });

  it("keeps the Desktop and extension sign-in pages on the old host (installed apps check their origin)", () => {
    expect(OLD_HOST_KEEP_PATHS).toEqual(["/desktop-signin", "/extension-signin"]);
    expect(redirectFor(OLD_SITE_HOST, "/desktop-signin", { port: "50000", state: "abc", client: "desktop" })).toBeNull();
    expect(redirectFor(OLD_SITE_HOST, "/extension-signin", { state: "abc" })).toBeNull();
  });

  it("never redirects yigly.app or any other host", () => {
    for (const host of ["yigly.app", "www.yigly.app", "localhost", "yiglycheckerXkharagedition.com", `evil.${OLD_SITE_HOST}`, `${OLD_SITE_HOST}.evil.example`]) {
      expect(redirectFor(host, "/writing")).toBeNull();
    }
  });

  it("is off when the build's site address is the old host (no redirect loop)", () => {
    expect(oldHostRedirects(`https://${OLD_SITE_HOST}`)).toEqual([]);
    expect(redirectFor(OLD_SITE_HOST, "/writing", {}, `https://${OLD_SITE_HOST}/`)).toBeNull();
  });
});
