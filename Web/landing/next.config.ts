import type { NextConfig } from "next";
import pkg from "./package.json";
import { securityHeaders, type HeaderEnv } from "./src/lib/security-headers";

const headerEnv: HeaderEnv = {
  apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
  firebaseAuthDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  firebaseProjectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  dev: process.env.NODE_ENV !== "production",
};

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
      // Harper's WebAssembly (20 MB, copied by scripts/copy-harper.mjs): kept a day, then revalidated.
      { source: "/harper/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
  // Sent with analytics events and feedback; "-dev" lets the dashboard leave out local runs.
  env: {
    NEXT_PUBLIC_APP_VERSION: process.env.NODE_ENV === "production" ? pkg.version : `${pkg.version}-dev`,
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
