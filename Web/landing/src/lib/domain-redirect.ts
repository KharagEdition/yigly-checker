// The move from yiglychecker.kharagedition.com to yigly.app (2026-12). Used by next.config.ts.
import { OLD_HOST_KEEP_PATHS, OLD_SITE_HOST, SITE_URL } from "./site";

export interface HostRedirect {
  source: string;
  has: { type: "host"; value: string }[];
  destination: string;
  permanent: boolean;
}

/** Next.js matches `has.value` as the regular expression `^value$`, so the dots must be escaped. */
function exactHost(host: string): string {
  return host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Permanent redirect of every page on the old host to the same path on SITE_URL, query string kept,
 * except OLD_HOST_KEEP_PATHS (sign-in hand-off pages that installed Desktop and extension builds open
 * on the old host and check by origin). Nothing when the build's SITE_URL is the old host itself.
 * Files Netlify may serve straight from its CDN (public/, /_next/static) can answer on both hosts.
 */
export function oldHostRedirects(siteUrl: string = SITE_URL): HostRedirect[] {
  const target = new URL(siteUrl);
  if (target.host === OLD_SITE_HOST) return [];
  const keep = OLD_HOST_KEEP_PATHS.map((p) => `${p.slice(1)}$`).join("|");
  return [
    {
      source: `/:path((?!${keep}).*)`,
      has: [{ type: "host", value: exactHost(OLD_SITE_HOST) }],
      destination: `${target.origin}/:path`,
      permanent: true,
    },
  ];
}
