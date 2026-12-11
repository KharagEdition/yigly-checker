// @vitest-environment node
// Tests for the built-site link check (scripts/check-links.mjs), on a small fake `next build` output.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildResolver, checkSite, extractHrefs, extractSitemapLocs, internalPath } from "./check-links.mjs";

describe("extractHrefs", () => {
  it("reads double- and single-quoted hrefs of <a> tags and decodes entities", () => {
    const html = `<a class="x" href="/a?x=1&amp;y=2">A</a><A HREF='/b'>B</A><a\n href="/c">C</a>`;
    expect(extractHrefs(html)).toEqual(["/a?x=1&y=2", "/b", "/c"]);
  });
  it("ignores other tags, data-href and anchors without href", () => {
    expect(extractHrefs(`<link href="/x.css"><a data-href="/no" name="n">x</a><abbr href="/no">y</abbr>`)).toEqual([]);
  });
});

describe("internalPath", () => {
  it("keeps site paths, without query, fragment or trailing slash", () => {
    expect(internalPath("/writing/?a=1#top")).toBe("/writing");
    expect(internalPath("/")).toBe("/");
    expect(internalPath("/#pricing")).toBe("/");
  });
  it("resolves a relative link against the page that holds it", () => {
    expect(internalPath("tibetan", "/translate/english")).toBe("/translate/tibetan");
    expect(internalPath("?lang=bo", "/writing")).toBe("/writing");
  });
  it("treats an absolute link to a site host as internal", () => {
    expect(internalPath("https://yigly.app/translate/tibetan")).toBe("/translate/tibetan");
    expect(internalPath("https://yiglychecker.kharagedition.com/desktop-signin")).toBe("/desktop-signin");
  });
  it("skips other sites, other schemes, bare fragments and build files", () => {
    for (const href of ["https://example.com/x", "//example.com/x", "mailto:a@example.com", "tel:+1", "#top", "", "/_next/static/a.js"]) {
      expect(internalPath(href)).toBeNull();
    }
  });
  it("decodes percent-encoded paths", () => {
    expect(internalPath("/files/a%20b.pdf")).toBe("/files/a b.pdf");
  });
});

describe("extractSitemapLocs", () => {
  it("reads every <loc>", () => {
    expect(extractSitemapLocs("<urlset><url><loc>https://yigly.app/</loc></url><url><loc> https://yigly.app/a </loc></url></urlset>")).toEqual([
      "https://yigly.app/",
      "https://yigly.app/a",
    ]);
  });
});

const routes = {
  staticRoutes: [{ page: "/", regex: "^/(?:/)?$" }, { page: "/profile", regex: "^/profile(?:/)?$" }],
  dynamicRoutes: [
    { page: "/translate/[lang]", regex: "^/translate/([^/]+?)(?:/)?$" },
    { page: "/doc/[id]", regex: "^/doc/([^/]+?)(?:/)?$" },
  ],
  redirects: [
    { source: "/:path+/", regex: "^(?:/((?:[^/]+?)(?:/(?:[^/]+?))*))/$", internal: true },
    { source: "/privacy", regex: "^(?!/_next)/privacy(?:/)?$" },
    { source: "/:path(.*)", regex: "^(?!/_next)(?:/(.*))(?:/)?$", has: [{ type: "host", value: "old\\.example" }] },
  ],
  rewrites: { beforeFiles: [], afterFiles: [{ source: "/api/:p*", regex: "^/api(?:/(.*))?$" }], fallback: [] },
};
const prerender = {
  routes: { "/": {}, "/translate/tibetan": {} },
  dynamicRoutes: { "/translate/[lang]": { fallback: false }, "/doc/[id]": { fallback: null } },
};

describe("buildResolver", () => {
  const resolves = buildResolver({ routes, prerender, appPaths: ["/sitemap.xml", "/translate/[lang]"], publicFiles: ["/logo.png"] });
  it("accepts prerendered pages, static routes, route handlers and public files", () => {
    for (const p of ["/", "/translate/tibetan", "/profile", "/sitemap.xml", "/logo.png"]) expect(resolves(p), p).toBe(true);
  });
  it("accepts an open dynamic route for any value", () => {
    expect(resolves("/doc/anything")).toBe(true);
  });
  it("rejects a value a closed dynamic route did not prerender (dynamicParams = false)", () => {
    expect(resolves("/translate/klingon")).toBe(false);
  });
  it("accepts redirects and rewrites without conditions", () => {
    expect(resolves("/privacy")).toBe(true);
    expect(resolves("/api/x/y")).toBe(true);
  });
  it("ignores a redirect that only applies on another host, and Next's internal slash redirect", () => {
    expect(resolves("/nowhere")).toBe(false);
    expect(resolves("/nowhere/")).toBe(false);
  });
});

describe("checkSite", () => {
  let dir;
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));
  const put = (rel, text) => {
    const file = join(dir, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof text === "string" ? text : JSON.stringify(text));
  };
  const site = (indexHtml, sitemap) => {
    dir = mkdtempSync(join(tmpdir(), "links-"));
    put(".next/routes-manifest.json", routes);
    put(".next/prerender-manifest.json", prerender);
    put(".next/app-path-routes-manifest.json", { "/page": "/", "/sitemap.xml/route": "/sitemap.xml" });
    put(".next/server/app/index.html", indexHtml);
    put(".next/server/app/translate/tibetan.html", `<a href="/">home</a><a href="english">relative, missing</a>`);
    if (sitemap) put(".next/server/app/sitemap.xml.body", sitemap);
    put("public/logo.png", "x");
    return checkSite({ nextDir: join(dir, ".next"), publicDir: join(dir, "public") });
  };

  it("passes when every internal link resolves, and counts each link once per page", () => {
    const r = site(`<a href="/translate/tibetan">t</a><a href="/translate/tibetan">again</a><a href="/logo.png">l</a><a href="https://example.com">x</a>`);
    expect(r.pages).toBe(2);
    expect(r.broken).toEqual([{ page: "/translate/tibetan", href: "english", path: "/translate/english" }]);
    expect(r.links).toBe(4);
  });
  it("reports a link to a page that is not in this build, with the page it is on", () => {
    const r = site(`<a href="/translate/chinese">a page from another PR</a><a href="/missing.pdf">file</a>`);
    expect(r.broken).toContainEqual({ page: "/", href: "/translate/chinese", path: "/translate/chinese" });
    expect(r.broken).toContainEqual({ page: "/", href: "/missing.pdf", path: "/missing.pdf" });
  });
  it("checks the sitemap's addresses too", () => {
    const r = site(`<a href="/">home</a>`, "<urlset><url><loc>https://yigly.app/translate/tibetan</loc></url><url><loc>https://yigly.app/translate/french</loc></url></urlset>");
    expect(r.broken).toContainEqual({ page: "/sitemap.xml", href: "https://yigly.app/translate/french", path: "/translate/french" });
    expect(r.broken).not.toContainEqual(expect.objectContaining({ path: "/translate/tibetan" }));
  });
  it("refuses to pass when there is no build to check", () => {
    dir = mkdtempSync(join(tmpdir(), "links-"));
    expect(() => checkSite({ nextDir: join(dir, ".next"), publicDir: join(dir, "public") })).toThrow(/npm run build/);
  });
});
