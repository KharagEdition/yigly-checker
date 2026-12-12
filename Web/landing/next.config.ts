import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";
import pkg from "./package.json";
import { securityHeaders, type HeaderEnv } from "./src/lib/security-headers";
import { PRIVACY_URL, TERMS_URL } from "./src/lib/site";
import { oldHostRedirects } from "./src/lib/domain-redirect";
import { resolveBuildDate } from "./src/lib/build-date";

const headerEnv: HeaderEnv = {
  apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
  firebaseAuthDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  firebaseProjectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  dev: process.env.NODE_ENV !== "production",
};

/** The installed harper.js: its WebAssembly is served from /harper/<version>/ (scripts/copy-harper.mjs). */
const harperVersion: string = JSON.parse(readFileSync(resolve(__dirname, "node_modules/harper.js/package.json"), "utf8")).version;

/** The built commit's date, for the footer's "Last updated" line (src/lib/build-date.ts). */
const buildDate = resolveBuildDate(process.env, () =>
  execFileSync("git", ["log", "-1", "--format=%cI"], { cwd: __dirname, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }),
);

const nextConfig: NextConfig = {
  // The instant check (src/lib/basic-check) imports the shared rule code from ../../shared and the backend's
  // Tibetan engine from ../../backend, outside this folder. Netlify checks out the whole repo.
  experimental: { externalDir: true },
  // CSP, frame-ancestors, Referrer-Policy, HSTS (src/lib/security-headers.ts). For the same key
  // the later entry wins, so /desktop-signin gets its own CSP and Referrer-Policy.
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders(headerEnv) },
      { source: "/desktop-signin", headers: securityHeaders(headerEnv, true) },
      // Harper's WebAssembly (20 MB, copied by scripts/copy-harper.mjs). The path has the harper.js
      // version, so a file never changes at its URL and can be kept for good.
      { source: "/harper/:version/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // The Windows installer (copied in at deploy time, scripts/deploy-local/deploy-web.ps1) keeps one
      // URL across versions, so browsers and the CDN must re-check it instead of keeping an old one.
      {
        source: "/downloads/:file*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
          { key: "Content-Disposition", value: "attachment" },
        ],
      },
    ];
  },
  // Short, stable links for the apps (the browser extension links <site>/privacy): the policies live
  // on GitHub Pages. Permanent, so they can be cached.
  // The old address yiglychecker.kharagedition.com goes to yigly.app (src/lib/domain-redirect.ts),
  // except the Desktop and extension sign-in pages. First, so /privacy on the old host goes to yigly.app.
  async redirects() {
    return [
      ...oldHostRedirects(),
      { source: "/privacy", destination: PRIVACY_URL, permanent: true },
      { source: "/terms", destination: TERMS_URL, permanent: true },
    ];
  },
  // Sent with analytics events and feedback; "-dev" lets the dashboard leave out local runs.
  env: {
    NEXT_PUBLIC_APP_VERSION: process.env.NODE_ENV === "production" ? pkg.version : `${pkg.version}-dev`,
    // Where the instant check loads Harper's WebAssembly (src/lib/basic-check harperWasmUrl).
    NEXT_PUBLIC_HARPER_VERSION: harperVersion,
    // "Last updated" in the footer: the built commit's date, not the visitor's clock.
    NEXT_PUBLIC_BUILD_DATE: buildDate,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "**.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "**.google.com",
      },
    ],
  },
};

export default nextConfig;
