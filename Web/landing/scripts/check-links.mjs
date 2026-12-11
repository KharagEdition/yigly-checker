// Broken internal link check on the BUILT site (run after `npm run build`; the gate does).
// Why: a PR once linked to pages that existed only in another PR; lint, the build and the unit tests
// all passed. This reads what `next build` wrote and fails when an internal link goes nowhere.
//
//   node scripts/check-links.mjs            (from Web/landing; reads .next and public)
//
// What it checks: every <a href> in every prerendered page (.next/server/app/**/*.html) and every
// <loc> of the prerendered sitemap, when it points at this site (a path, or a URL on a site host).
// A link is fine when its path is a prerendered page, a static or dynamic route, a route handler
// (sitemap.xml, robots.txt, ...), a redirect or rewrite without conditions, or a file in public/.
// A dynamic route with generateStaticParams and dynamicParams = false counts only for the paths
// it prerendered, so /translate/<unknown> is reported.
// What it does not check: #fragments, external sites, links built only in the browser, and links on
// pages that are rendered per request (they have no HTML at build time). No dependencies.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Hosts that mean "this site" in an absolute link. */
export const SITE_HOSTS = ["yigly.app", "www.yigly.app", "yiglychecker.kharagedition.com"];

const decodeEntities = (s) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** Every href of an <a> tag in the HTML, entities decoded, in document order. */
export function extractHrefs(html) {
  const out = [];
  const tag = /<a\b[^>]*>/gi;
  let m;
  while ((m = tag.exec(html))) {
    const href = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[0]);
    if (href) out.push(decodeEntities(href[1] ?? href[2]));
  }
  return out;
}

/** Every <loc> of a sitemap. */
export function extractSitemapLocs(xml) {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => decodeEntities(m[1]));
}

/**
 * The site path a link points at, or null when the link is not ours to check (another site, mailto:,
 * a bare #fragment, /_next/ build files). `from` is the path of the page that holds the link.
 */
export function internalPath(href, from = "/", hosts = SITE_HOSTS) {
  const h = href.trim();
  if (!h || h.startsWith("#")) return null;
  let url;
  try {
    url = new URL(h, `https://${hosts[0]}${from}`);
  } catch {
    return h; // not a URL at all: report it as written
  }
  if (!/^https?:$/.test(url.protocol) || !hosts.includes(url.hostname)) return null;
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    path = url.pathname;
  }
  if (path.startsWith("/_next/")) return null;
  return path.length > 1 ? path.replace(/\/+$/, "") || "/" : path;
}

const regexes = (list) => (list ?? []).filter((r) => r.regex && !r.has && !r.missing).map((r) => new RegExp(r.regex));

/**
 * Builds `(path) => boolean` from Next's manifests and the public file list.
 * routes: routes-manifest.json; prerender: prerender-manifest.json; appPaths: the values of
 * app-path-routes-manifest.json; publicFiles: paths such as "/logo.png".
 */
export function buildResolver({ routes = {}, prerender = {}, appPaths = [], publicFiles = [] }) {
  const exact = new Set([...publicFiles, ...Object.keys(prerender.routes ?? {})]);
  for (const p of appPaths) if (!p.includes("[")) exact.add(p);
  const statics = regexes(routes.staticRoutes);
  // fallback === false: only the prerendered paths exist (dynamicParams = false), the rest are 404.
  const closed = new Set(Object.entries(prerender.dynamicRoutes ?? {}).filter(([, v]) => v.fallback === false).map(([k]) => k));
  const dynamics = (routes.dynamicRoutes ?? []).filter((r) => r.regex && !closed.has(r.page)).map((r) => new RegExp(r.regex));
  const rw = routes.rewrites;
  const rewrites = Array.isArray(rw) ? rw : [...(rw?.beforeFiles ?? []), ...(rw?.afterFiles ?? []), ...(rw?.fallback ?? [])];
  const moved = [...regexes(routes.redirects?.filter((r) => !r.internal)), ...regexes(rewrites)];
  return (path) => exact.has(path) || [...statics, ...dynamics, ...moved].some((re) => re.test(path));
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}
const readJson = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {});

/** Checks a built site. Returns { pages, links, broken: [{ page, href, path }] }. */
export function checkSite({ nextDir, publicDir, hosts = SITE_HOSTS }) {
  const appDir = join(nextDir, "server", "app");
  if (!existsSync(join(nextDir, "routes-manifest.json")) || !existsSync(appDir)) {
    throw new Error(`no build in ${nextDir}: run "npm run build" first`);
  }
  const resolves = buildResolver({
    routes: readJson(join(nextDir, "routes-manifest.json")),
    prerender: readJson(join(nextDir, "prerender-manifest.json")),
    appPaths: Object.values(readJson(join(nextDir, "app-path-routes-manifest.json"))),
    publicFiles: walk(publicDir).map((f) => "/" + relative(publicDir, f).split(sep).join("/")),
  });
  const broken = [];
  let pages = 0;
  let links = 0;
  const check = (page, hrefs) => {
    for (const href of new Set(hrefs)) {
      const path = internalPath(href, page, hosts);
      if (path === null) continue;
      links += 1;
      if (!resolves(path)) broken.push({ page, href, path });
    }
  };
  for (const file of walk(appDir)) {
    const rel = relative(appDir, file).split(sep).join("/");
    if (rel.endsWith(".html")) {
      pages += 1;
      const route = "/" + rel.replace(/\.html$/, "").replace(/(^|\/)index$/, "");
      check(route.length > 1 ? route.replace(/\/$/, "") : "/", extractHrefs(readFileSync(file, "utf8")));
    } else if (rel === "sitemap.xml.body") {
      check("/sitemap.xml", extractSitemapLocs(readFileSync(file, "utf8")));
    }
  }
  if (pages === 0) throw new Error(`no prerendered pages in ${appDir}: the build layout changed, update scripts/check-links.mjs`);
  return { pages, links, broken };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  try {
    const { pages, links, broken } = checkSite({ nextDir: join(root, ".next"), publicDir: join(root, "public") });
    if (broken.length) {
      console.error(`Broken internal links (${broken.length}):`);
      for (const b of broken) console.error(`  on ${b.page}: href="${b.href}" -> ${b.path} is not a page, route or public file`);
      console.error("Fix: correct the link, or add the page it points at in the same PR (not in another one).");
      process.exit(1);
    }
    console.log(`links: ${links} internal links on ${pages} prerendered pages all resolve`);
  } catch (e) {
    console.error(`check-links: ${e.message}`);
    process.exit(2);
  }
}
