// What the popup needs to know about the tab's site (plan §7.5 "Off on this site").

import { blockedUrl, type BlockReason } from "../policy/sites";
import { normalizeHost } from "../settings";

export const SITE_QUERY = "yigly-site";

const REASONS: readonly BlockReason[] = ["payment", "password", "signin", "health", "government", "yigly", "unsupported"];

export interface SiteInfo {
  /** The host the switch turns off ("www." dropped). */
  host: string;
  /** Set when the site is on the built-in list: the switch is not offered. */
  blocked: BlockReason | null;
}

export function siteInfo(href: string): SiteInfo | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = normalizeHost(url.hostname);
  if (!host) return null;
  return { host, blocked: blockedUrl(href) };
}

/** Validates the content script's reply. */
export function parseSiteInfo(raw: unknown): SiteInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.host !== "string") return null;
  const host = normalizeHost(r.host);
  if (!host) return null;
  const blocked = typeof r.blocked === "string" && (REASONS as readonly string[]).includes(r.blocked) ? (r.blocked as BlockReason) : null;
  return { host, blocked };
}
